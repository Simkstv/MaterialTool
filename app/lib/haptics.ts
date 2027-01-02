/** Kurzer haptischer Impuls; ohne Wirkung, wo der Browser keine Vibration anbietet (z. B. iOS). */
export function triggerHapticTap() {
  if (typeof navigator === 'undefined') return
  navigator.vibrate?.(10)
}
