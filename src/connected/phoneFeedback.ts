export function vibratePhone(pattern: number | number[]) {
  try {
    return (
      typeof navigator.vibrate === "function" && navigator.vibrate(pattern)
    );
  } catch {
    return false;
  }
}
export function alertTone(context: AudioContext | null, urgent = false) {
  if (!context || context.state !== "running" || document.hidden) return;
  for (let i = 0; i < 2; i++) {
    const oscillator = context.createOscillator(),
      gain = context.createGain(),
      at = context.currentTime + i * 0.21;
    oscillator.type = "sine";
    oscillator.frequency.value = urgent ? 660 : i ? 740 : 880;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(urgent ? 0.075 : 0.045, at + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.19);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(at);
    oscillator.stop(at + 0.2);
  }
}
