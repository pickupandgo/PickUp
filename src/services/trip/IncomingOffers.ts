import type { ActiveTrip, TripOffer } from '../../types/trip';

export interface OfferDependencies {
  uid(): string | null;
  fetch(uid: string): Promise<readonly TripOffer[]>;
  availability(uid: string, available: boolean): Promise<void>;
  accept(id: string): Promise<ActiveTrip>;
  decline(id: string): Promise<void>;
  now(): number;
}
export interface OfferSnapshot {
  offer: TripOffer | null;
  collapsed: boolean;
  busy: boolean;
  error: string | null;
}

function isLive(offer: TripOffer, now: number) {
  return Number.isFinite(offer.expiresAt) && offer.expiresAt > now;
}

function sameDispatchAttempt(previous: TripOffer, current: TripOffer) {
  if (previous.id !== current.id) return false;
  const previousId = previous.dispatchOfferId ?? previous.offerId;
  const currentId = current.dispatchOfferId ?? current.offerId;
  return previousId || currentId ? previousId === currentId : previous.expiresAt === current.expiresAt;
}

/** One authenticated offer inbox. Push is only a refresh hint; the engine decides validity. */
export class IncomingOffers {
  private state: OfferSnapshot = { offer: null, collapsed: false, busy: false, error: null };
  private listeners = new Set<() => void>();
  private owner: string | null = null;
  private epoch = 0;
  private searching = false;
  private pollRevision = 0;
  private polling: Promise<void> | null = null;
  private action: Promise<ActiveTrip | null> | null = null;
  constructor(private readonly deps: OfferDependencies) {}
  getSnapshot = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  private update(value: Partial<OfferSnapshot>) {
    this.state = { ...this.state, ...value };
    this.listeners.forEach(listener => listener());
  }
  private sameSession(uid: string, epoch: number) {
    return this.owner === uid && this.deps.uid() === uid && this.epoch === epoch;
  }
  start(uid: string) {
    if (this.owner !== uid) this.reset();
    this.owner = uid;
    this.searching = true;
  }
  stop() {
    ++this.pollRevision;
    this.polling = null;
    this.searching = false;
    this.update({ offer: null, error: null, collapsed: false });
    // Screen/session cleanup is not an explicit Offline transition.
  }
  reset() {
    ++this.epoch;
    this.owner = null;
    this.searching = false;
    this.polling = null;
    this.action = null;
    this.update({ offer: null, collapsed: false, busy: false, error: null });
  }
  collapse = () => this.update({ collapsed: !this.state.collapsed });
  expire = () => {
    if (this.state.offer && !isLive(this.state.offer, this.deps.now()) && !this.state.busy) {
      this.update({ offer: null, error: null });
    }
  };
  refresh = (): Promise<void> => {
    if (this.polling) return this.polling;
    const uid = this.owner, epoch = this.epoch, revision = this.pollRevision;
    if (!uid || !this.searching || this.state.busy || !this.sameSession(uid, epoch)) return Promise.resolve();
    const work = (async () => {
      try {
        // Await presence before fetching. Never reassert availability during acceptance.
        await this.deps.availability(uid, true);
        if (revision !== this.pollRevision || !this.searching || !this.sameSession(uid, epoch) || this.state.busy) return;
        const offers = await this.deps.fetch(uid);
        if (revision !== this.pollRevision || !this.searching || !this.sameSession(uid, epoch) || this.state.busy) return;
        const offer = offers.find(candidate => isLive(candidate, this.deps.now())) ?? null;
        const previous = this.state.offer;
        const same = !!offer && !!previous && sameDispatchAttempt(previous, offer);
        this.update({ offer, collapsed: same && this.state.collapsed, error: same ? this.state.error : null });
      } catch {
        if (revision === this.pollRevision && this.sameSession(uid, epoch) && this.searching && !this.state.busy) {
          this.update({ error: 'Connection unavailable. Request will be rechecked before any action.' });
          this.expire();
        }
      }
    })();
    this.polling = work;
    work.finally(() => { if (this.polling === work) this.polling = null; });
    return work;
  };
  respond(accept: boolean, displayedOffer?: TripOffer): Promise<ActiveTrip | null> {
    const offer = this.state.offer, uid = this.owner, epoch = this.epoch, revision = this.pollRevision;
    if (!offer || !uid || !this.searching || !this.sameSession(uid, epoch)) return Promise.resolve(null);
    if (displayedOffer && !sameDispatchAttempt(displayedOffer, offer)) return Promise.resolve(null);
    if (this.action) return this.action;
    if (!isLive(offer, this.deps.now())) {
      this.expire();
      return Promise.resolve(null);
    }
    this.update({ busy: true, error: null });
    const work = (async () => {
      try {
        // Let a pending presence write settle before the backend can mark the driver busy.
        await this.polling;
        if (revision !== this.pollRevision || !this.searching || !this.sameSession(uid, epoch)) return null;
        const current = (await this.deps.fetch(uid)).find(candidate => sameDispatchAttempt(offer, candidate));
        if (revision !== this.pollRevision || !this.searching || !this.sameSession(uid, epoch)) return null;
        if (!current || !isLive(offer, this.deps.now()) || !isLive(current, this.deps.now())) {
          this.update({ offer: null, error: null });
          return null;
        }
        const trip = accept ? await this.deps.accept(offer.id) : (await this.deps.decline(offer.id), null);
        if (!this.sameSession(uid, epoch)) return null;
        this.update({ offer: null, error: null });
        if (trip) this.searching = false;
        return trip;
      } catch {
        if (this.sameSession(uid, epoch)) this.update({ error: 'Unable to confirm this action. Check the request and try again.' });
        return null;
      } finally {
        if (this.sameSession(uid, epoch)) {
          this.update({ busy: false });
          this.expire();
        }
      }
    })();
    this.action = work;
    work.finally(() => { if (this.action === work) this.action = null; });
    return work;
  }
}
