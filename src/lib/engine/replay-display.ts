import { displayedDifference, signedShock } from "./custom-stress";
import type { buildReplay } from "./replay";

type Points = ReturnType<typeof buildReplay>["points"];

export function describePoint(point: Points[number]) {
  return {
    original: signedShock(point.original * 100) + "%",
    trial: signedShock(point.trial * 100) + "%",
    difference: displayedDifference(point.original * 100, point.trial * 100) + " 个百分点",
    originalDrawdown: (point.originalDrawdown * 100).toFixed(2) + "%",
    trialDrawdown: (point.trialDrawdown * 100).toFixed(2) + "%",
  };
}

// A common linear scale including the starting value. Keep it fixed while playing.
export function chartSeries(points: Points) {
  const values = points.flatMap(p => [p.original, p.trial]);
  const high = Math.ceil(Math.max(0, ...values) * 10) / 10;
  const low = Math.floor(Math.min(0, ...values) * 10) / 10;
  const top = high || (low === 0 ? 0.1 : 0);
  const bottom = low || (high === 0 ? -0.1 : 0);
  const y = (value: number) => 100 * (top - value) / (top - bottom);
  const x = (i: number) => 100 * i / Math.max(1, points.length - 1);
  const path = (key: "original" | "trial") => points.map((p,i) =>
    (x(i) * 8).toFixed(2) + "," + (y(p[key]) * 2).toFixed(2)).join(" ");
  const peakLoss = points.reduce((worst,p,i) =>
    p.trialDrawdown > points[worst].trialDrawdown ? i : worst, 0);
  const ticks = [top, (top + bottom) / 2, bottom].map(value => ({
    position: y(value), label: Math.round(value * 100) + "%",
  }));
  return { original: path("original"), trial: path("trial"), x, y, ticks, peakLoss };
}
