// Consent belongs to this device, never to the shared group or backup.
export const CLOUD_KEY = 'sangha-cloud-consent-v1';
export function createCloudConsent(storage, events) {
  let enabled = false, deniedAfterWriteFailure = false;
  let lifetime = new AbortController();
  const listeners = new Set();
  const apply = next => {
    if (enabled === next) return;
    lifetime.abort();
    lifetime = new AbortController();
    enabled = next;
    for (const listener of listeners) listener();
  };
  const refresh = () => {
    try { apply(!deniedAfterWriteFailure && storage()?.getItem(CLOUD_KEY) === 'yes'); }
    catch { apply(false); }
  };
  refresh();
  events?.addEventListener?.('storage', event => {
    if (event.key === CLOUD_KEY || event.key === null) refresh();
  });
  return {
    allowed: () => enabled,
    set(next) {
      try {
        const store = storage();
        if (!store) throw new Error('Storage unavailable');
        store.setItem(CLOUD_KEY, next ? 'yes' : 'no');
        deniedAfterWriteFailure = false;
        apply(!!next);
      } catch { deniedAfterWriteFailure = true; apply(false); }
      return enabled;
    },
    signal() {
      // Refresh just before sending, even when a storage event has not arrived.
      refresh();
      if (!enabled) throw new DOMException('Cloud speech is not enabled', 'AbortError');
      return lifetime.signal;
    },
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
  };
}
const consent = createCloudConsent(() => globalThis.localStorage, globalThis);
export const cloudAllowed = consent.allowed;
export const setCloudAllowed = consent.set;
export const cloudSignal = consent.signal;
export const onCloudConsent = consent.subscribe;
