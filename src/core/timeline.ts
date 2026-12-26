/** Maps a scroll position to a chapter, the progress inside it, and the strength of the jump between chapters. */
export interface Span {
  start: number;
  end: number;
}

export interface Location {
  index: number;
  local: number;
  /** 0 inside a chapter, 1 exactly on the join between two chapters. */
  warp: number;
}

export function locate(spans: readonly Span[], y: number, reach: number): Location {
  const last = spans.length - 1;
  let index = spans.findIndex((s) => y < s.end);
  if (index < 0) index = last;
  const span = spans[index]!;
  const local = Math.min(1, Math.max(0, (y - span.start) / (span.end - span.start || 1)));
  let gap = Infinity;
  if (index > 0) gap = Math.min(gap, Math.abs(y - span.start));
  if (index < last) gap = Math.min(gap, Math.abs(span.end - y));
  const k = Math.max(0, 1 - gap / reach);
  return { index, local, warp: k * k * (3 - 2 * k) };
}
