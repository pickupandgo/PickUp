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

function sameOffer(a: TripOffer | null | undefined, b: TripOffer | null | undefined) {
  return a?.id === b?.id && a?.offerId === b?.offerId && a?.expiresAt === b?.expiresAt;
}

/** One authenticated offer inbox. Push is only a refresh hint; the engine decides validity. */
export class IncomingOffers {
  private state: OfferSnapshot = { offer: null, collapsed: false, busy: false, error: null };
  private listeners = new Set<() => void>();
  private owner: string | null = null;
  private epoch = 0;
  private searching = false;
  private foreground = true;
  private readWindow = 0;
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
  private canRead(uid: string, epoch: number, window: number) {
    return this.searching && this.foreground && this.readWindow === window && this.sameSession(uid, epoch);
  }
  private closeReadWindow() {
    ++this.readWindow;
    this.polling = null;
    this.update({ offer: null, error: null, collapsed: false });
  }
  setForeground(active: boolean) {
    if (this.foreground === active) return;
    this.foreground = active;
    if (!active) this.closeReadWindow();
  }
  start(uid: string) {
    if (this.owner !== uid) this.reset();
    this.owner = uid;
    this.searching = true;
  }
  stop() {
    this.searching = false;
    this.closeReadWindow();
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
    if (this.state.offer && this.state.offer.expiresAt <= this.deps.now() && !this.state.busy) {
      this.update({ offer: null, error: null });
    }
  };
  refresh = (): Promise<void> => {
    if (this.polling) return this.polling;
    const uid = this.owner, epoch = this.epoch, window = this.readWindow;
    if (!uid || !this.canRead(uid, epoch, window) || this.state.busy) return Promise.resolve();
    const work = (async () => {
      try {
        // Await presence before fetching. Never reassert availability during acceptance.
        await this.deps.availability(uid, true);
        if (!this.canRead(uid, epoch, window) || this.state.busy) return;
        const offers = await this.deps.fetch(uid);
        if (!this.canRead(uid, epoch, window) || this.state.busy) return;
        const offer = offers.find(candidate => Number.isFinite(candidate.expiresAt) && candidate.expiresAt > this.deps.now()) ?? null;
        const same = sameOffer(offer, this.state.offer);
        this.update({ offer, collapsed: same && this.state.collapsed, error: same ? this.state.error : null });
      } catch {
        if (this.canRead(uid, epoch, window) && !this.state.busy) {
          this.update({ error: 'Connection unavailable. Request will be rechecked before any action.' });
          this.expire();
        }
      }
    })();
    this.polling = work;
    work.finally(() => { if (this.polling === work) this.polling = null; });
    return work;
  };
  respond(accept: boolean, renderedOffer?: TripOffer): Promise<ActiveTrip | null> {
    if (renderedOffer && !sameOffer(renderedOffer, this.state.offer)) return Promise.resolve(null);
    if (this.action) return this.action;
    const offer = this.state.offer, uid = this.owner, epoch = this.epoch, window = this.readWindow;
    if (!offer || !uid || !this.canRead(uid, epoch, window)) return Promise.resolve(null);
    this.update({ busy: true, error: null });
    const work = (async () => {
      try {
        // Let a pending presence write settle before the backend can mark the driver busy.
        await this.polling;
        if (!this.canRead(uid, epoch, window)) return null;
        const current = (await this.deps.fetch(uid)).find(candidate => sameOffer(candidate, offer));
        if (!this.canRead(uid, epoch, window)) return null;
        if (!current || !Number.isFinite(current.expiresAt) || current.expiresAt <= this.deps.now()) {
          this.update({ offer: null, error: null });
          return null;
        }
        const trip = accept ? await this.deps.accept(offer.id) : (await this.deps.decline(offer.id), null);
        if (!this.sameSession(uid, epoch)) return null;
        this.update({ offer: null, error: null });
        if (trip) this.searching = false;
        return trip;
      } catch {
        if (this.canRead(uid, epoch, window)) this.update({ error: 'Unable to confirm this action. Check the request and try again.' });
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
