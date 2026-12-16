// Keep the middle of a short track clear of its incoming and outgoing fades.
export function overlapSeconds(requested: number, from: number, to: number) {
  if (!Number.isFinite(from) || !Number.isFinite(to) || Math.min(from, to) < 1) return 0;
  return Math.max(0, Math.min(requested, from / 3, to / 3));
}

export function gainsAt(progress: number): [number, number] {
  if (progress <= 0) return [1, 0];
  if (progress >= 1) return [0, 1];
  const angle = progress * Math.PI / 2;
  return [Math.cos(angle), Math.sin(angle)];
}

// Schedule both channels on the same audio clock. Piecewise ramps allow a
// seek or skip to cancel the remaining automation in older Safari versions.
export function scheduleFade(
  outgoing: AudioParam, incoming: AudioParam, now: number, seconds: number
) {
  outgoing.cancelScheduledValues(now);
  incoming.cancelScheduledValues(now);
  outgoing.setValueAtTime(1, now);
  incoming.setValueAtTime(0, now);
  for (let i = 1; i <= 64; i++) {
    const t = i / 64;
    const time = now + t * seconds;
    const [outGain, inGain] = gainsAt(t);
    outgoing.linearRampToValueAtTime(outGain, time);
    incoming.linearRampToValueAtTime(inGain, time);
  }
}
