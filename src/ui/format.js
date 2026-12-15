// @ts-check

/** Race clock text, e.g. 69.904 -> "1:09.904". @param {number} seconds @param {number} [decimals] */
export function formatTime(seconds, decimals = 3) {
  const scale = 10 ** decimals;
  const units = Math.floor(Math.max(0, seconds) * scale + 1e-6);
  const whole = Math.floor(units / scale);
  const fraction = String(units % scale).padStart(decimals, '0');
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}.${fraction}`;
}
