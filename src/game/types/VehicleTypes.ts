export interface VehicleSpecialAbility { readonly id: string; readonly label: string; readonly description: string; }
export interface VehicleDefinition {
  readonly id: string; readonly name: string; readonly className: string; readonly desc: string;
  readonly color: number; readonly accent: number; readonly glass: number;
  readonly width: number; readonly length: number; readonly cabinW: number; readonly cabinL: number; readonly roofH: number;
  readonly wing: number; readonly kit: string; readonly pitch: number; readonly wave: OscillatorType;
  readonly price?: number; readonly specialAbility?: VehicleSpecialAbility;
}
export interface VehiclePerformanceProfile {
  readonly label: string; readonly description: string; readonly maxSpeed: number; readonly acceleration: number;
  readonly handling: number; readonly drift: number; readonly braking: number; readonly grip: number; readonly nitro: number;
  readonly charge: number; readonly special?: string;
}
export interface VehicleBasePerformance {
  readonly maxSpeed: number; readonly acceleration: number; readonly braking: number; readonly handling: number;
  readonly driftHandling: number; readonly nitroPower: number; readonly nitroAcceleration: number;
  readonly offRoadSpeedLoss: number; readonly driftSpeedLoss: number; readonly driftChargeRate: number;
}
export interface VehiclePerformance extends VehicleBasePerformance { readonly grip: number; readonly special: string; }

/** Independent longitudinal, steering, drift and boost controls for one simulation step. */
export interface VehicleInput {
  readonly throttle: boolean;
  readonly brake: boolean;
  readonly hardBrake: boolean;
  readonly steering: -1 | 0 | 1;
  readonly drift: boolean;
  readonly nitro: boolean;
}
