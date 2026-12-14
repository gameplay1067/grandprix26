import type { TrackDefinition } from '../types/TrackTypes.js';

/** Returns a bounded, duplicate-free route of track indexes. */
export function pickUniqueTrackIndices(
  trackCount: number,
  requestedCount: number,
  random: () => number = Math.random,
): number[] {
  if (!Number.isInteger(trackCount) || trackCount < 1) {
    throw new RangeError('trackCount must be a positive integer');
  }
  const count = Math.max(1, Math.min(trackCount, Math.round(requestedCount)));
  const pool = Array.from({ length: trackCount }, (_, index) => index);
  for (let index = pool.length - 1; index > 0; index -= 1) {
    const sample = Math.max(0, Math.min(0.999999999, random()));
    const swapIndex = Math.floor(sample * (index + 1));
    [pool[index], pool[swapIndex]] = [pool[swapIndex], pool[index]];
  }
  return pool.slice(0, count);
}

export function getTrackAt(tracks: readonly TrackDefinition[], index: number): TrackDefinition {
  const track = tracks[index];
  if (!track) throw new RangeError(`Track index ${index} is outside the track catalog`);
  return track;
}

export function clampTrackIndex(index: number, trackCount: number): number {
  if (trackCount < 1) throw new RangeError('trackCount must be positive');
  return Math.max(0, Math.min(trackCount - 1, Math.trunc(Number.isFinite(index) ? index : 0)));
}

interface PlanarPoint {
  readonly x: number;
  readonly z: number;
}

/** Measure past the nearest segment, including the closing seam of the circuit. */
export function distanceToTrack(point: PlanarPoint, centerline: readonly PlanarPoint[]): number {
  let closest = Infinity;
  for (let i = 0; i < centerline.length; i++) {
    const start = centerline[i], end = centerline[(i + 1) % centerline.length];
    const dx = end.x - start.x, dz = end.z - start.z;
    const px = point.x - start.x, pz = point.z - start.z;
    const lengthSq = dx * dx + dz * dz;
    const t = lengthSq > 0 ? Math.max(0, Math.min(1, (px * dx + pz * dz) / lengthSq)) : 0;
    closest = Math.min(closest, (px - t * dx) ** 2 + (pz - t * dz) ** 2);
  }
  return Math.sqrt(closest);
}

/** Replace one stretch of the circuit with a continuous flyover ramp.
 * Both visits use the same distance-ordered route, with separate heights at the crossing. */
export function insertInterchange(
  THREE: typeof import('three'),
  base: import('three').CatmullRomCurve3,
  [fraction, side, scale]: readonly [number, -1 | 1, number],
): import('three').Vector3[] {
  const length = base.getLength();
  const anchor = length * fraction;
  const frame = (distance: number) => base.getPointAt(distance / length);
  const center = frame(anchor);
  const forward = base.getTangentAt(fraction).setY(0).normalize();
  const across = new THREE.Vector3(-forward.z, 0, forward.x).multiplyScalar(side);
  const begin = anchor + 114 * scale, end = anchor + 540 * scale;
  const entry = frame(begin), exit = frame(end);
  const enterDirection = base.getTangentAt(begin / length).setY(0).normalize();
  const exitDirection = base.getTangentAt(end / length).setY(0).normalize();
  const entrySide = new THREE.Vector3(-enterDirection.z, 0, enterDirection.x).multiplyScalar(side);
  const points = [
    entry.clone().addScaledVector(enterDirection, -80),
    entry,
    entry.clone().addScaledVector(enterDirection, 100 * scale),
    entry.clone().addScaledVector(enterDirection, 152 * scale).addScaledVector(entrySide, 83 * scale),
    center.clone().addScaledVector(forward, 176 * scale).addScaledVector(across, 193 * scale),
    center.clone().addScaledVector(forward, 42 * scale).addScaledVector(across, 163 * scale),
    center.clone(),
    center.clone().addScaledVector(forward, 43 * scale).addScaledVector(across, -151 * scale),
    center.clone().addScaledVector(forward, 205 * scale).addScaledVector(across, -196 * scale),
    exit.clone().addScaledVector(exitDirection, -138 * scale),
    exit,
    exit.clone().addScaledVector(exitDirection, 80),
  ];
  const flatPoints = points.map(point => point.clone().setY(0));
  const guide = new THREE.CatmullRomCurve3(flatPoints, false, 'centripetal');
  const stepsPerGuideSpan = 400;
  guide.arcLengthDivisions = (points.length - 1) * stepsPerGuideSpan;
  const sums = guide.getLengths();
  const guideLength = guide.getLength();
  const at = (control: number) => sums[control * stepsPerGuideSpan];
  const lift = 31;
  const slope = (distance: number) => {
    const tangent = base.getTangentAt(distance / length);
    return tangent.y / Math.hypot(tangent.x, tangent.z);
  };
  const interpolate = (y0: number, y1: number, grade0: number, grade1: number, t: number) =>
    y0 + (y1 - y0) * t * t * (3 - 2 * t) + t * (1 - t) * ((1 - t) * grade0 - t * grade1);
  const rise = at(6) - at(1), descent = at(10) - at(6);
  const upper = center.y + lift;
  const controls: import('three').Vector3[] = [];
  const pushBase = (start: number, finish: number) => {
    const count = Math.ceil((finish - start) / 3.75);
    for (let i = 0; i < count; i++) controls.push(frame(start + (finish - start) * i / count));
  };
  pushBase(0, begin);
  const count = Math.ceil((rise + descent) / 3.75);
  for (let i = 0; i < count; i++) {
    const d = (rise + descent) * i / count;
    const point = guide.getPointAt((at(1) + d) / guideLength);
    point.y = d <= rise
      ? interpolate(entry.y, upper, slope(begin) * rise, 0, d / rise)
      : interpolate(upper, exit.y, 0, slope(end) * descent, (d - rise) / descent);
    controls.push(point);
  }
  pushBase(end, length);
  return controls;
}

interface RoadPoint extends PlanarPoint { readonly y: number }
interface RoadSegment { readonly start: RoadPoint; readonly end: RoadPoint; readonly index: number }

export interface RoadCrossing {
  readonly lower: number;
  readonly upper: number;
  readonly separation: number;
}

/** Index the actual closed road, so a support is tested against both decks at a crossing. */
export function indexRoadSpace(points: readonly RoadPoint[], length: number, roadWidth: number) {
  const cellSize = 48;
  const step = length / points.length;
  const half = roadWidth / 2;
  const cells = new Map<string, RoadSegment[]>();
  const crossings: RoadCrossing[] = [];
  const uniqueCrossings = new Set<string>();
  function cellKeys(x0: number, z0: number, x1: number, z1: number) {
    const keys: string[] = [];
    for (let x = Math.floor(x0 / cellSize); x <= Math.floor(x1 / cellSize); x++) {
      for (let z = Math.floor(z0 / cellSize); z <= Math.floor(z1 / cellSize); z++) keys.push(`${x},${z}`);
    }
    return keys;
  }
  for (const [index, start] of points.entries()) {
    const end = points[(index + 1) % points.length];
    const extent = [Math.min(start.x,end.x), Math.min(start.z,end.z), Math.max(start.x,end.x), Math.max(start.z,end.z)] as const;
    const segment = {start,end,index};
    const compared = new Set<number>();
    for (const key of cellKeys(...extent)) {
      const cell = cells.get(key) ?? [];
      for (const other of cell) {
        if (compared.has(other.index)) continue;
        compared.add(other.index);
        const delta = index - other.index;
        if (Math.min(delta, points.length - delta) * step < 55) continue;
        const a = other.start, b = other.end;
        const dx = end.x - start.x, dz = end.z - start.z, ex = b.x - a.x, ez = b.z - a.z;
        const det = dx * ez - dz * ex;
        if (Math.abs(det) < 1e-8) continue;
        const x = a.x - start.x, z = a.z - start.z;
        const t = (x * ez - z * ex) / det, u = (x * dz - z * dx) / det;
        if (t < 0 || t >= 1 || u < 0 || u >= 1) continue;
        const current = (index + t) * step, earlier = (other.index + u) * step;
        const height = start.y + (end.y - start.y) * t - a.y - (b.y - a.y) * u;
        const pair = `${Math.round(current / 4)},${Math.round(earlier / 4)}`;
        if (uniqueCrossings.has(pair)) continue;
        uniqueCrossings.add(pair);
        crossings.push({lower: height >= 0 ? earlier : current, upper: height >= 0 ? current : earlier, separation: Math.abs(height)});
      }
      cell.push(segment);
      cells.set(key, cell);
    }
  }
  function clearance(point: PlanarPoint, radius: number, bottom: number, top: number, ignoreAlong?: number): number {
    // The protected volume includes the roadway, barriers, car body and the tallest chase camera.
    const reach = radius + half + 2.1;
    let nearest = Infinity;
    for (const key of cellKeys(point.x - reach, point.z - reach, point.x + reach, point.z + reach)) {
      for (const {start, end, index} of cells.get(key) ?? []) {
        const delta = ignoreAlong === undefined ? Infinity : Math.abs(((ignoreAlong % length + length) % length) - index * step);
        if (Math.min(delta, Math.abs(length - delta)) < 45) continue;
        if (top < Math.min(start.y,end.y) - .36 || bottom > Math.max(start.y,end.y) + 10.5) continue;
        const dx = end.x - start.x, dz = end.z - start.z;
        const x = point.x - start.x, z = point.z - start.z;
        const squared = dx * dx + dz * dz;
        const t = squared > 0 ? Math.max(0, Math.min(1, (x * dx + z * dz) / squared)) : 0;
        nearest = Math.min(nearest, Math.hypot(x - dx * t, z - dz * t) - reach);
      }
    }
    return nearest;
  }
  return {crossings, clearance};
}
