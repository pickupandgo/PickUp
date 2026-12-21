type Listener = (tapped: boolean) => void;
let current: Listener | undefined;
// Only invoked by PushSession after recipient, role and duplicate checks.
export const verificationSignals = {
  subscribe(listener: Listener) {
    current = listener;
    return () => { if (current === listener) current = undefined; };
  },
  publish(tapped: boolean) {
    if (!current) return false;
    current(tapped);
    return true;
  },
};