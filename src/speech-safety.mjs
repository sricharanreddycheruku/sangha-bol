// Measure the physical noise floor separately from the conservative speech trigger.
// A speaker who starts immediately must not raise the speech trigger indefinitely.
export const NOISY_FLOOR = 0.04;
export const SOFT_PEAK = 0.03;
export const ROOM_CAP = 0.02;
export const speechLevel = floor => Math.max(0.015, floor * 2.5);
export function quietTake(floor, peak) {
  if (floor >= NOISY_FLOOR) return 'noisy';
  if (peak > speechLevel(floor) && peak < Math.max(SOFT_PEAK, floor * 4)) return 'quiet';
  return 'ok';
}
export function roomProfile(samples) {
  const sorted = samples.filter(x => Number.isFinite(x) && x >= 0 && x <= 1).sort((a,b) => a-b);
  // Lower quartile reduces contamination by an immediate loud voice. With no quiet
  // sample the result is intentionally conservative, not a claim of noise separation.
  const floor = sorted.length ? sorted[Math.floor((sorted.length-1)*0.25)] : 0;
  return { floor, trigger: speechLevel(Math.min(ROOM_CAP, floor)) };
}

/** All final alternatives must belong to nonempty transcript segments. */
export function joinFinals(results) {
  const parts = results.map(r => [...new Set(r.filter(a => typeof a === 'string').map(a => a.trim()).filter(Boolean))]).filter(r => r.length);
  if (!parts.length) return [];
  const primary = parts.map(r => r[0]);
  const out = new Set([primary.join(' , ')]);
  for (let i = 0; i < parts.length; i++) for (const alt of parts[i].slice(1)) {
    const candidate = primary.slice(); candidate[i] = alt;
    out.add(candidate.join(' , '));
  }
  return [...out];
}

/** An async audio request owns its playback only until cancellation or completion. */
export function playbackLease() {
  const controller = new AbortController();
  let live = true;
  return {
    signal: controller.signal,
    active: () => live,
    close() { if (!live) return false; live = false; controller.abort(); return true; }
  };
}
