// Home's cards on 12 columns (components/HomeView.tsx).

/**
 * The widths cards show at: what the screen does to them (below 1180 px a quarter or third takes half, two thirds or
 * three quarters takes the row; below 768 px every card is full), then a row with room left over gives it to its last
 * card, so no card sits next to empty space. The saved widths don't change; Customise shows those.
 */
export function shownWidths(saved: number[], screen: 'wide' | 'mid' | 'narrow'): number[] {
  const out = saved.map((w) => (screen === 'narrow' ? 12 : screen === 'mid' ? (w <= 4 ? 6 : w >= 8 ? 12 : w) : w));
  let used = 0;
  out.forEach((w, i) => {
    if (used + w > 12) (out[i - 1] += 12 - used), (used = 0);
    used += w;
  });
  if (out.length && used < 12) out[out.length - 1] += 12 - used;
  return out;
}
