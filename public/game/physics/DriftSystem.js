import { clamp, smoothStep01 } from '../utils/math.js';
export const wrapAngle = value => Math.atan2(Math.sin(value), Math.cos(value));
export function driftBodyAngleTarget(steer, active, driftHandlingRatio, quality) {
    if (!active || Math.abs(steer) < .01)
        return 0;
    const handlingScale = clamp(driftHandlingRatio, .88, 1.12);
    const qualityScale = .94 + .06 * clamp(quality, 0, 1);
    return -Math.sign(steer) * clamp(.38 * handlingScale * qualityScale, .34, .43);
}
export function playerBodyYaw(baseYaw, angle) { return wrapAngle(baseYaw + angle); }
export function cornerTractionState(currentSpeed, cornerSkill, grip = 1, drifting = false) {
    const curvature = clamp((1 - clamp(cornerSkill, .70, 1.04)) * .0105, 0, .00335);
    const maxLateralAccel = 31.5 * clamp(grip, .88, 1.14) * (drifting ? .96 : 1);
    const lateralDemand = currentSpeed * currentSpeed * curvature;
    const utilization = lateralDemand / Math.max(1, maxLateralAccel);
    const excess = Math.max(0, utilization - .92);
    return { curvature, lateralDemand, maxLateralAccel, utilization, longitudinalGrip: clamp(1 - excess * .12, .97, 1), tireScrub: 0 };
}
/** Full-lock yaw rate (rad/s) at a given travel speed, before per-car handling scaling. */
export const STEERING_YAW_RATE_CURVE = Object.freeze([
    [0, 0], [3, .55], [8, .91], [14, .96], [24, .83], [38, .63], [55, .48], [75, .39], [100, .375], [130, .375],
]);
/** Yaw-rate response time constant (s): very short at low speed, smoother at high speed. */
export const STEERING_RESPONSE_CURVE = Object.freeze([
    [0, .065], [14, .075], [38, .10], [70, .14], [100, .17],
]);
/** Existing AI chassis angle limit (rad) relative to the travel heading. */
export const DRIFT_ANGLE_CURVE = Object.freeze([
    [0, .06], [10, .10], [24, .22], [42, .36], [65, .46], [90, .53], [110, .56],
]);
/** Scale for the sideways travel slip while drifting (prevents crab-walking at low speed). */
export const DRIFT_SLIP_CURVE = Object.freeze([
    [0, .25], [12, .42], [30, .78], [55, 1], [90, 1.06], [110, 1.08],
]);
export function sampleSpeedCurve(curve, speed) {
    const s = Number.isFinite(speed) ? Math.max(0, speed) : 0;
    if (curve.length === 0)
        return 0;
    if (s <= curve[0][0])
        return curve[0][1];
    for (let i = 1; i < curve.length; i++) {
        const [x1, y1] = curve[i];
        if (s <= x1) {
            const [x0, y0] = curve[i - 1];
            const t = clamp((s - x0) / Math.max(1e-6, x1 - x0), 0, 1);
            const k = t * t * (3 - 2 * t);
            return y0 + (y1 - y0) * k;
        }
    }
    return curve[curve.length - 1][1];
}
export function steeringYawRateForSpeed(speed) { return sampleSpeedCurve(STEERING_YAW_RATE_CURVE, speed); }
export function steeringResponseForSpeed(speed, drifting, braking = false) {
    return sampleSpeedCurve(STEERING_RESPONSE_CURVE, speed) * (drifting ? 1.45 : braking ? .82 : 1);
}
export function driftAngleLimitForSpeed(speed) { return sampleSpeedCurve(DRIFT_ANGLE_CURVE, speed); }
export function driftSlipScaleForSpeed(speed) { return sampleSpeedCurve(DRIFT_SLIP_CURVE, speed); }
/**
 * Let the drift saturate near 18 km/h. Fade authority smoothly below that
 * speed, where a full yaw rate would let the car spin with barely any travel.
 */
export function driftMotionFactor(speed) {
    return smoothStep01(Number.isFinite(speed) ? speed / 5 : 0);
}
function driftResponsiveness(speed) {
    return 1 / (1 + (speed / 38) ** 2);
}
/** Full-lock rotation of the player's actual travel heading in rad/s. */
export function driftYawRateForSpeed(speed) {
    if (!Number.isFinite(speed) || speed <= 0)
        return 0;
    return driftMotionFactor(speed) * (.55 + .93 * driftResponsiveness(speed));
}
/** Chassis yaw relative to travel, with the same continuous low-speed gain. */
export function speedDriftBodyAngleTarget(steer, active, speed, driftHandlingRatio, quality) {
    if (!active || Math.abs(steer) < .01 || !Number.isFinite(speed) || speed <= 0)
        return 0;
    const handlingScale = clamp(driftHandlingRatio, .88, 1.12);
    const qualityScale = .94 + .06 * clamp(quality, 0, 1);
    const limit = driftMotionFactor(speed) * (.30 + .30 * driftResponsiveness(speed));
    return -clamp(steer, -1, 1) * limit * handlingScale * qualityScale;
}
/** Cap the change of an angle per step so a drift never snaps around, independent of the frame rate. */
export function approachAngle(current, target, maxRatePerSecond, dt) {
    const step = Math.max(0, maxRatePerSecond) * Math.max(0, dt);
    const delta = target - current;
    return Math.abs(delta) <= step ? target : current + Math.sign(delta) * step;
}
//# sourceMappingURL=DriftSystem.js.map