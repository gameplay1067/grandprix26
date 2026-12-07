import { clamp } from '../utils/math.js';
import type { VehicleInput } from '../types/VehicleTypes.js';

export function speedKmhText(value: number): string{const mps=Number.isFinite(value)?Math.max(0,value):0;const kmh=mps<.05?0:Math.round(mps*3.6);return String(clamp(kmh,0,999)).padStart(3,'0')}

const HARD_BRAKE_MULTIPLIER = 1.65;
export const REVERSE_SPEED_LIMIT = 10;

/**
 * Speed is signed here. Service braking finishes the current forward step at
 * zero, and only a subsequent brake-only step can engage reverse.
 */
export function stepLongitudinalSpeed(
  speed: number, input: Pick<VehicleInput, 'throttle' | 'brake' | 'hardBrake'>,
  acceleration: number, braking: number, coast: number, dt: number,
): number {
  if (input.hardBrake) {
    const remaining = Math.max(0, Math.abs(speed) - (braking * HARD_BRAKE_MULTIPLIER + coast) * dt);
    return remaining === 0 ? 0 : Math.sign(speed) * remaining;
  }
  if (input.brake) {
    if (speed > 0) return Math.max(0, speed - (braking + coast) * dt);
    return Math.max(-REVERSE_SPEED_LIMIT, speed - acceleration * .30 * dt);
  }
  if (input.throttle) {
    if (speed < 0) return Math.min(0, speed + (braking + coast) * dt);
    return speed + acceleration * dt;
  }
  const remaining = Math.max(0, Math.abs(speed) - coast * dt);
  return remaining === 0 ? 0 : Math.sign(speed) * remaining;
}
