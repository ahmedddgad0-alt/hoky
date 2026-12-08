import { AiDifficulty } from '../types/hockey';
import {
  MALLET_RADIUS,
  PhysicsState,
  TABLE_HALF_X,
  TABLE_HALF_Z,
  clampMalletPosition,
} from './physics';

export interface AiControllerState {
  targetX: number;
  targetZ: number;
  errorOffsetZ: number;
  errorTimer: number;
  stuckTimer: number;
}

export function createAiState(): AiControllerState {
  return {
    targetX: 6.4,
    targetZ: 0,
    errorOffsetZ: 0,
    errorTimer: 0,
    stuckTimer: 0,
  };
}

function predictPuckZAtX(puckX: number, puckZ: number, puckVx: number, puckVz: number, targetX: number): number {
  if (puckVx <= 0.35) return puckZ;
  const timeToReach = Math.min(0.85, Math.max(0, (targetX - puckX) / puckVx));
  let predictedZ = puckZ + puckVz * timeToReach;
  const maxZ = TABLE_HALF_Z - 0.5;
  // Reflect once off side rails for realistic bank anticipation
  if (predictedZ > maxZ) predictedZ = maxZ - (predictedZ - maxZ);
  if (predictedZ < -maxZ) predictedZ = -maxZ - (predictedZ + maxZ);
  return Math.max(-maxZ, Math.min(maxZ, predictedZ));
}

export function computeAiMalletTarget(
  physics: PhysicsState,
  ai: AiControllerState,
  difficulty: AiDifficulty,
  dt: number
): { x: number; z: number } {
  const { puck, mallet2 } = physics;

  const cfg =
    difficulty === 'easy'
      ? { maxSpeed: 9.2, noiseAmp: 0.72, reactionBias: 0.35, attackAggression: 0.35 }
      : difficulty === 'medium'
        ? { maxSpeed: 14.8, noiseAmp: 0.28, reactionBias: 0.72, attackAggression: 0.7 }
        : { maxSpeed: 20.5, noiseAmp: 0.08, reactionBias: 0.96, attackAggression: 0.95 };

  ai.errorTimer -= dt;
  if (ai.errorTimer <= 0) {
    ai.errorTimer = difficulty === 'easy' ? 0.55 : difficulty === 'medium' ? 0.42 : 0.3;
    ai.errorOffsetZ = (Math.random() - 0.5) * 2 * cfg.noiseAmp;
  }

  const homeX = difficulty === 'easy' ? 7.35 : 6.95;
  let desiredX = homeX;
  let desiredZ = 0;

  const puckInAiHalf = puck.x > 0.15;
  const puckSlow = Math.hypot(puck.vx, puck.vz) < 4.5;
  const puckBehindMallet = puck.x > mallet2.x + 0.15;

  if (puckBehindMallet) {
    // Puck slipped behind AI mallet — circle around cleanly instead of own-goaling!
    desiredX = Math.min(TABLE_HALF_X - MALLET_RADIUS - 0.15, puck.x + 1.15);
    const sideSign = puck.z >= 0 ? -1 : 1;
    desiredZ = puck.z + sideSign * (MALLET_RADIUS + 0.75);
  } else if (puckInAiHalf && (puckSlow || puck.vx > -2.5)) {
    // Offensive strike toward Player 1's left goal (or angled bank shot on Hard)
    const aimOffsetZ = difficulty === 'hard' ? (puck.z > 0 ? 0.32 : -0.32) : 0;
    desiredX = Math.max(MALLET_RADIUS + 0.25, puck.x - (0.35 + 0.35 * (1 - cfg.attackAggression)));
    desiredZ = puck.z + aimOffsetZ + ai.errorOffsetZ * 0.5;
  } else if (puck.vx > 0.4) {
    // Defend and intercept incoming shot along predicted trajectory
    const interceptX = difficulty === 'hard' ? 5.6 : 6.7;
    const predZ = predictPuckZAtX(puck.x, puck.z, puck.vx, puck.vz, interceptX);
    desiredX = interceptX;
    desiredZ = predZ * cfg.reactionBias + puck.z * (1 - cfg.reactionBias) + ai.errorOffsetZ;
  } else {
    // Recover gracefully to goal-mouth defense line
    desiredX = homeX;
    desiredZ = Math.max(-1.6, Math.min(1.6, puck.z * 0.45)) + ai.errorOffsetZ * 0.4;
  }

  const clampedTarget = clampMalletPosition(2, desiredX, desiredZ);

  // Move AI mallet smoothly at calibrated physical maxSpeed (never teleports!)
  const dx = clampedTarget.x - mallet2.x;
  const dz = clampedTarget.z - mallet2.z;
  const dist = Math.hypot(dx, dz);
  const maxStep = cfg.maxSpeed * dt;

  let nextX = clampedTarget.x;
  let nextZ = clampedTarget.z;
  if (dist > maxStep && dist > 1e-6) {
    nextX = mallet2.x + (dx / dist) * maxStep;
    nextZ = mallet2.z + (dz / dist) * maxStep;
  }

  // Smooth exponential filter so AI never jitters
  const alpha = 1 - Math.exp(-18 * dt);
  ai.targetX = mallet2.x + (nextX - mallet2.x) * alpha;
  ai.targetZ = mallet2.z + (nextZ - mallet2.z) * alpha;

  return clampMalletPosition(2, ai.targetX, ai.targetZ);
}
