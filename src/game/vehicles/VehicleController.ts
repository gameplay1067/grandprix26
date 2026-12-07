import type { InputState } from '../types/GameTypes.js';
import type { VehicleInput } from '../types/VehicleTypes.js';

/**
 * Converts independent keyboard action states into orthogonal vehicle controls.
 * Longitudinal and steering axes are never combined or vector-normalized.
 */
export function resolveVehicleInput(input: Readonly<InputState>): VehicleInput {
  const hardBrake = input.accelerate && input.brake;
  const steering: -1 | 0 | 1 = input.left === input.right
    ? 0
    : input.left
      ? -1
      : 1;

  return {
    throttle: input.accelerate && !input.brake,
    brake: input.brake,
    hardBrake,
    steering,
    drift: input.drift,
    nitro: input.nitro,
  };
}
