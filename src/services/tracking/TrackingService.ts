import { isTerminalTrip } from '../trip/tripLifecycle';
import { AppState } from 'react-native';
import { TripController } from '../trip/TripController';
import { TripService } from '../trip/TripService';
import { TrackingAdapter } from './TrackingAdapter';
import type { ActiveTrip } from '../../types/trip';
import { getCurrentDriverId, readDriverAvailability, setDriverAvailability } from '../engine/dispatch';

export interface TrackingDependencies {
  configure(enabled: boolean, tripId: string | null): Promise<void>;
  recover(): Promise<ActiveTrip | null>;
  apply(trip: ActiveTrip | null): void;
  identity?(): string | null;
  subscribe(listener: (trip: ActiveTrip | null) => void): () => void;
  hasPreciseLocation?(): Promise<boolean>;
  loadOnline?(): Promise<boolean>;
  saveOnline?(online: boolean): Promise<void>;
  readAvailability?(uid: string): Promise<boolean>;
  availability?(online: boolean): Promise<void>;
}

/** An empty active index can mean cancellation/completion. Read the known trip to
 * learn that terminal state instead of leaving an actionable stale trip on screen.
 */
export async function recoverTrackedTrip(
  service: Pick<ReturnType<typeof TripService.getInstance>, 'getActiveTrip' | 'getTripById'>,
  cached: () => ActiveTrip | null,
): Promise<ActiveTrip | null> {
  const active = await service.getActiveTrip();
  if (active) return active;
  const previous = cached();
  if (!previous || ['completed', 'cancelled', 'expired'].includes(previous.status)) return null;
  return service.getTripById(previous.id);
}

/** One authenticated-session coordinator, independent of screen focus and dispatch. */
export class TrackingService {
  private static instance: TrackingService;
  private online = false;
  private offlinePending = false;
  getOfflinePending = () => this.offlinePending;
  private uncertain = false;
  private writes = 0;
  getUnconfirmed = () => this.uncertain;
  private confirmedOnline = false;
  private session = false;
  private tripId: string | null = null;
  private applied = '';
  private generation = 0;
  private revision = 0;
  private recovery: Promise<void> | null = null;
  private configuring: Promise<void> = Promise.resolve();
  private unsubscribe?: () => void;
  private timer?: ReturnType<typeof setInterval>;
  private foreground?: { remove(): void };
  private owner: string | null | undefined;
  private ready = false;
  private availabilityWork: Promise<void> = Promise.resolve();
  private preferenceRevision = 0;
  private onlineListeners = new Set<() => void>();
  getOnline = () => this.confirmedOnline;
  subscribeOnline = (listener: () => void) => { this.onlineListeners.add(listener); return () => { this.onlineListeners.delete(listener); }; };
  private publishOnline() {
    this.confirmedOnline = this.online;
    this.onlineListeners.forEach(listener => listener());
  }

  constructor(private readonly deps: TrackingDependencies) {}

  static getInstance() {
    if (!this.instance) {
      const controller = TripController.getInstance();
      this.instance = new TrackingService({
        configure: TrackingAdapter.configure,
        recover: () => controller.loadInitialTrip(),
        apply: trip => controller.setTrip(trip),
        identity: () => controller.getSessionUid(),
        subscribe: listener => controller.subscribe(listener),
        readAvailability: readDriverAvailability,
        loadOnline: TrackingAdapter.loadOnline,
        hasPreciseLocation: TrackingAdapter.hasPreciseLocation,
        saveOnline: TrackingAdapter.saveOnline,
        availability: async online => {
          const uid = getCurrentDriverId();
          if (!uid) throw new Error('Sign in to change availability.');
          await setDriverAvailability(uid, online);
        },
      });
    }
    return this.instance;
  }

  startSession() {
    if (this.session) return;
    this.session = true;
    this.offlinePending = false;
    this.recovery = null;
    this.tripId = null;
    this.online = false;
    this.uncertain = false;
    this.publishOnline();
    this.owner = this.deps.identity?.();
    this.applied = '';
    this.ready = !this.deps.loadOnline;
    ++this.generation;
    const generation = this.generation;
    const preferenceRevision = this.preferenceRevision;
    if (this.deps.loadOnline) this.deps.loadOnline().then(online => {
      if (!this.session || generation !== this.generation || preferenceRevision !== this.preferenceRevision) return;
      this.online = online;
      this.uncertain = online && !!this.deps.readAvailability;
      this.ready = true; this.publishOnline();
      this.sync(true).catch(() => {});
      this.recover().catch(() => {});
    }).catch(() => {
      if (generation !== this.generation || preferenceRevision !== this.preferenceRevision) return;
      this.ready = true;
      this.sync(true).catch(() => {});
    });
    this.unsubscribe = this.deps.subscribe(trip => {
      if (this.deps.identity && this.deps.identity() !== this.owner) {
        this.stopSession().catch(() => {}); return;
      }
      ++this.revision;
      this.tripId = trip && !isTerminalTrip(trip) ? trip.id : null;
      this.sync().catch(() => { /* Recovery retries; native errors remain visible. */ });
    });
    this.foreground = AppState.addEventListener('change', state => {
      if (state === 'active') { this.applied = ''; this.recover().catch(() => {}); }
    });
    this.timer = setInterval(() => {
      if (AppState.currentState !== 'background' && AppState.currentState !== 'inactive') {
        this.recover().catch(() => {});
      }
    }, 15_000);
    this.recover().catch(() => {});
  }

  setOnline(online: boolean): Promise<void> {
    ++this.preferenceRevision;
    const generation = this.generation;
    ++this.writes;
    const work = this.availabilityWork.catch(() => {}).then(async () => {
      if (!this.owns(generation)) throw new Error('Driver session changed.');
      await this.changeOnline(online);
    }).finally(() => { --this.writes; });
    this.availabilityWork = work;
    return work;
  }
  private owns(generation: number) {
    return this.session && generation === this.generation &&
      (!this.deps.identity || this.deps.identity() === this.owner);
  }

  private async reconcile(generation: number) {
    if (!this.online || this.tripId || !this.deps.readAvailability || !this.owner || this.writes) return;
    const revision = this.preferenceRevision;
    const current = () => this.owns(generation) && revision === this.preferenceRevision &&
      !this.writes && !this.tripId && this.online;
    try {
      const available = await this.deps.readAvailability(this.owner);
      if (!current()) return;
      if (!available) {
        // The engine may have restarted, or another device explicitly went offline.
        this.online = false;
        this.uncertain = false;
        this.publishOnline();
        await this.sync(true);
        if (this.owns(generation) && revision === this.preferenceRevision)
          await this.deps.saveOnline?.(false);
      } else if (this.uncertain) {
        this.uncertain = false;
        this.publishOnline();
      }
    } catch {
      if (current()) this.markUncertain();
    }
  }

  private markUncertain() {
    if (!this.online || this.uncertain || !this.deps.readAvailability) return;
    this.uncertain = true;
    this.publishOnline();
  }

  private async changeOnline(online: boolean) {
    if (!this.session) throw new Error('Sign in to change availability.');
    const generation = this.generation;
    const before = this.online;
    try { await this.deps.availability?.(online); }
    catch (error) {
      if (this.owns(generation)) {
        this.ready = true;
        if (!online) {
          // Retain the last acknowledgement, but stop idle GPS and offer polling
          // immediately. The next successful foreground recovery retries Offline.
          this.offlinePending = true;
          this.uncertain = true;
          this.publishOnline();
          await this.sync().catch(() => {});
          if (this.owns(generation)) await this.deps.saveOnline?.(false).catch(() => {});
        } else this.markUncertain();
        await this.sync().catch(() => {});
      }
      throw error;
    }
    if (!this.owns(generation)) return;
    try {
      await this.deps.saveOnline?.(online);
      if (!this.owns(generation)) return;
      this.online = online;
      this.offlinePending = false;
      this.ready = true;
      await this.sync();
    }
    catch (error) {
      if (this.session && generation === this.generation) {
        // A local persistence error must never advertise the driver again after Offline.
        this.online = online && before;
        this.offlinePending = !online;
        this.uncertain = !online;
        this.publishOnline();
        await this.deps.saveOnline?.(this.online).catch(() => {});
        if (online && this.owns(generation)) await this.deps.availability?.(before).catch(() => {});
        await this.sync(true).catch(() => {});
      }
      throw error;
    }
    if (this.owns(generation)) {
      this.uncertain = false;
      this.publishOnline();
    }
  }

  async recover() {
    if (!this.session || this.recovery) return this.recovery;
    const generation = this.generation, revision = this.revision, preference = this.preferenceRevision;
    const pending = (async () => {
      try {
        const trip = await this.deps.recover();
        if (!this.session || generation !== this.generation) return;
        const fresh = revision === this.revision;
        if (fresh) {
          this.deps.apply(trip);
          if (!trip) this.tripId = null;
        }
        await this.sync(true);
        if (this.owns(generation) && preference === this.preferenceRevision && !this.writes) {
          if (this.offlinePending) await this.setOnline(false);
          else if (!trip && !this.tripId) await this.reconcile(generation);
        }
      } catch {
        if (this.owns(generation) && !this.tripId && !this.writes && preference === this.preferenceRevision) this.markUncertain();
      }
    })();
    this.recovery = pending;
    try { await pending; } finally { if (this.recovery === pending) this.recovery = null; }
  }

  async stopSession() {
    this.session = false; this.offlinePending = false; this.uncertain = false; this.online = false; this.tripId = null;
    ++this.generation;
    this.recovery = null;
    this.unsubscribe?.(); this.unsubscribe = undefined;
    this.foreground?.remove(); this.foreground = undefined;
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    await this.sync();
    this.publishOnline();
  }

  /** Activity/React teardown detaches JS only; the user-started native session continues. */
  detachSession() {
    this.session = false; ++this.generation;
    this.recovery = null;
    this.confirmedOnline = false;
    this.uncertain = false;
    this.unsubscribe?.(); this.unsubscribe = undefined;
    this.foreground?.remove(); this.foreground = undefined;
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }

  async logout() {
    ++this.preferenceRevision;
    await this.availabilityWork.catch(() => {});
    try { await this.deps.availability?.(false); }
    finally {
      try { await this.deps.saveOnline?.(false); }
      finally { await this.stopSession(); }
    }
  }

  private sync(recoverNative = false): Promise<void> {
    const generation = this.generation;
    const work = this.configuring.catch(() => {}).then(async () => {
      if (generation !== this.generation || (this.session && !this.ready)) return;
      const tripId = this.tripId;
      const enabled = this.session && ((this.online && !this.offlinePending) || tripId !== null);
      const key = `${enabled}:${tripId ?? ''}`;
      if (key === this.applied && (!recoverNative || !enabled)) return;
      // Android can restart the process with Online persisted but precise access revoked.
      // Stop GPS and suppress new offers before reconciling idle availability in recover().
      if (enabled && this.deps.hasPreciseLocation && !await this.deps.hasPreciseLocation()) {
        if (!this.owns(generation) || tripId !== this.tripId) return;
        if (this.online && !tripId) {
          this.offlinePending = true;
          this.uncertain = true;
          this.publishOnline();
        }
        await this.deps.configure(false, null);
        this.applied = 'false:';
        if (this.writes && this.online && !tripId) {
          throw new Error('Precise location permission is required to go online.');
        }
        return;
      }
      if (generation !== this.generation || tripId !== this.tripId) return;
      await this.deps.configure(enabled, tripId);
      this.applied = key;
    });
    this.configuring = work;
    return work;
  }
}
