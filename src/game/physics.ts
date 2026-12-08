export const TABLE_HALF_X = 9.0;
export const TABLE_HALF_Z = 5.0;
export const CORNER_RADIUS = 1.35;
export const GOAL_HALF_Z = 1.68;
export const GOAL_DEPTH = 1.05;

export const PUCK_RADIUS = 0.44;
export const PUCK_HEIGHT = 0.16;
export const MALLET_RADIUS = 0.72;
export const MALLET_HEIGHT = 0.34;

export const MAX_PUCK_SPEED = 29.5;
export const MAX_MALLET_SPEED = 26.0;

export interface Body2D {
  x: number;
  z: number;
  vx: number;
  vz: number;
}

export interface PhysicsState {
  puck: Body2D;
  mallet1: Body2D;
  mallet2: Body2D;
  rallySpeedMultiplier: number;
  goalLockTimer: number;
}

export interface PhysicsStepEvents {
  wallHits: Array<{ x: number; z: number; speed: number }>;
  malletHits: Array<{ player: 1 | 2; x: number; z: number; speed: number }>;
  goalScoredBy: 1 | 2 | null;
}

export function createInitialPhysicsState(serveToPlayer: 1 | 2 | 0 = 0): PhysicsState {
  const serveX = serveToPlayer === 1 ? -2.2 : serveToPlayer === 2 ? 2.2 : 0;
  return {
    puck: { x: serveX, z: 0, vx: 0, vz: 0 },
    mallet1: { x: -6.2, z: 0, vx: 0, vz: 0 },
    mallet2: { x: 6.2, z: 0, vx: 0, vz: 0 },
    rallySpeedMultiplier: 1.0,
    goalLockTimer: 0,
  };
}

export function clampMalletPosition(player: 1 | 2, x: number, z: number): { x: number; z: number } {
  const minX = player === 1 ? -TABLE_HALF_X + MALLET_RADIUS : MALLET_RADIUS + 0.04;
  const maxX = player === 1 ? -MALLET_RADIUS - 0.04 : TABLE_HALF_X - MALLET_RADIUS;
  const maxZ = TABLE_HALF_Z - MALLET_RADIUS;

  let cx = Math.max(minX, Math.min(maxX, x));
  let cz = Math.max(-maxZ, Math.min(maxZ, z));

  // Clamp inside rounded table corners
  const innerX = TABLE_HALF_X - CORNER_RADIUS;
  const innerZ = TABLE_HALF_Z - CORNER_RADIUS;
  if (Math.abs(cx) > innerX && Math.abs(cz) > innerZ) {
    const cornerX = Math.sign(cx) * innerX;
    const cornerZ = Math.sign(cz) * innerZ;
    const dx = cx - cornerX;
    const dz = cz - cornerZ;
    const dist = Math.hypot(dx, dz);
    const maxCornerDist = CORNER_RADIUS - MALLET_RADIUS;
    if (dist > maxCornerDist && dist > 1e-6) {
      cx = cornerX + (dx / dist) * maxCornerDist;
      cz = cornerZ + (dz / dist) * maxCornerDist;
    }
  }

  return { x: cx, z: cz };
}

function resolveMalletVsPuck(
  puck: Body2D,
  mallet: Body2D,
  player: 1 | 2,
  rallyBoost: number,
  events: PhysicsStepEvents
): number {
  const dx = puck.x - mallet.x;
  const dz = puck.z - mallet.z;
  const dist = Math.hypot(dx, dz);
  const minDist = PUCK_RADIUS + MALLET_RADIUS;

  if (dist >= minDist) return rallyBoost;

  const nx = dist > 1e-5 ? dx / dist : player === 1 ? 1 : -1;
  const nz = dist > 1e-5 ? dz / dist : 0;

  // Separate puck completely outside mallet radius
  const overlap = minDist - dist;
  puck.x += nx * (overlap + 0.004);
  puck.z += nz * (overlap + 0.004);

  // Relative velocity along collision normal
  const rvx = puck.vx - mallet.vx;
  const rvz = puck.vz - mallet.vz;
  const relNormal = rvx * nx + rvz * nz;

  if (relNormal < 0) {
    const restitution = 0.88;
    const j = -(1 + restitution) * relNormal;
    puck.vx += j * nx;
    puck.vz += j * nz;

    // Slight tangential spin/deflection from mallet lateral swipe
    const tx = -nz;
    const tz = nx;
    const malletTan = mallet.vx * tx + mallet.vz * tz;
    puck.vx += malletTan * 0.14 * tx;
    puck.vz += malletTan * 0.14 * tz;

    // Ensure lively minimum pop when struck firmly
    const malletSpeed = Math.hypot(mallet.vx, mallet.vz);
    const nextRally = Math.min(1.22, rallyBoost + 0.025);
    if (malletSpeed > 1.5) {
      const boostFactor = 1.0 + Math.min(0.18, (nextRally - 1.0) * 0.6);
      puck.vx *= boostFactor;
      puck.vz *= boostFactor;
    }

    // Clamp max puck speed
    const spd = Math.hypot(puck.vx, puck.vz);
    if (spd > MAX_PUCK_SPEED) {
      const s = MAX_PUCK_SPEED / spd;
      puck.vx *= s;
      puck.vz *= s;
    }

    events.malletHits.push({
      player,
      x: puck.x - nx * PUCK_RADIUS,
      z: puck.z - nz * PUCK_RADIUS,
      speed: Math.min(MAX_PUCK_SPEED, spd),
    });
    return nextRally;
  }

  return rallyBoost;
}

function resolvePuckWallsAndGoals(puck: Body2D, events: PhysicsStepEvents): 1 | 2 | null {
  const wallRestitution = 0.9;
  let hitSpeed = 0;

  // 1. Top / Bottom rails along Z
  const maxZWall = TABLE_HALF_Z - PUCK_RADIUS;
  if (Math.abs(puck.x) <= TABLE_HALF_X - CORNER_RADIUS) {
    if (puck.z > maxZWall) {
      puck.z = maxZWall;
      if (puck.vz > 0) {
        hitSpeed = Math.abs(puck.vz);
        puck.vz = -puck.vz * wallRestitution;
      }
    } else if (puck.z < -maxZWall) {
      puck.z = -maxZWall;
      if (puck.vz < 0) {
        hitSpeed = Math.abs(puck.vz);
        puck.vz = -puck.vz * wallRestitution;
      }
    }
  }

  // 2. Four Rounded Corners
  const innerX = TABLE_HALF_X - CORNER_RADIUS;
  const innerZ = TABLE_HALF_Z - CORNER_RADIUS;
  if (Math.abs(puck.x) > innerX && Math.abs(puck.z) > innerZ) {
    const cx = Math.sign(puck.x) * innerX;
    const cz = Math.sign(puck.z) * innerZ;
    const dx = puck.x - cx;
    const dz = puck.z - cz;
    const dist = Math.hypot(dx, dz);
    const maxR = CORNER_RADIUS - PUCK_RADIUS;
    if (dist > maxR && dist > 1e-6) {
      const nx = dx / dist;
      const nz = dz / dist;
      puck.x = cx + nx * maxR;
      puck.z = cz + nz * maxR;
      const vn = puck.vx * nx + puck.vz * nz;
      if (vn > 0) {
        hitSpeed = Math.max(hitSpeed, vn);
        puck.vx -= (1 + wallRestitution) * vn * nx;
        puck.vz -= (1 + wallRestitution) * vn * nz;
      }
    }
  }

  // 3. Goal Posts & End Walls at X = +-TABLE_HALF_X
  const inGoalMouthZ = Math.abs(puck.z) < GOAL_HALF_Z - PUCK_RADIUS * 0.25;

  if (!inGoalMouthZ) {
    // Solid end-board bounce
    const maxXWall = TABLE_HALF_X - PUCK_RADIUS;
    if (puck.x > maxXWall) {
      puck.x = maxXWall;
      if (puck.vx > 0) {
        hitSpeed = Math.max(hitSpeed, Math.abs(puck.vx));
        puck.vx = -puck.vx * wallRestitution;
      }
    } else if (puck.x < -maxXWall) {
      puck.x = -maxXWall;
      if (puck.vx < 0) {
        hitSpeed = Math.max(hitSpeed, Math.abs(puck.vx));
        puck.vx = -puck.vx * wallRestitution;
      }
    }

    // Rounded Goal Post Corners at (+-TABLE_HALF_X, +-GOAL_HALF_Z)
    const postSides: Array<[number, number]> = [
      [-TABLE_HALF_X, -GOAL_HALF_Z],
      [-TABLE_HALF_X, GOAL_HALF_Z],
      [TABLE_HALF_X, -GOAL_HALF_Z],
      [TABLE_HALF_X, GOAL_HALF_Z],
    ];
    const postRadius = 0.14;
    for (const [px, pz] of postSides) {
      const dx = puck.x - px;
      const dz = puck.z - pz;
      const d = Math.hypot(dx, dz);
      const minD = PUCK_RADIUS + postRadius;
      if (d < minD && d > 1e-6) {
        const nx = dx / d;
        const nz = dz / d;
        puck.x = px + nx * minD;
        puck.z = pz + nz * minD;
        const vn = puck.vx * nx + puck.vz * nz;
        if (vn < 0) {
          hitSpeed = Math.max(hitSpeed, Math.abs(vn));
          puck.vx -= (1 + wallRestitution) * vn * nx;
          puck.vz -= (1 + wallRestitution) * vn * nz;
        }
      }
    }
  } else {
    // Inside the Goal Channel: keep puck inside side goal walls
    const channelMaxZ = GOAL_HALF_Z - PUCK_RADIUS;
    if (Math.abs(puck.x) > TABLE_HALF_X - PUCK_RADIUS * 0.5) {
      if (puck.z > channelMaxZ) {
        puck.z = channelMaxZ;
        if (puck.vz > 0) puck.vz = -puck.vz * 0.7;
      } else if (puck.z < -channelMaxZ) {
        puck.z = -channelMaxZ;
        if (puck.vz < 0) puck.vz = -puck.vz * 0.7;
      }
    }

    // Trigger Goal once puck center crosses past goal line by 0.65 * PUCK_RADIUS
    if (puck.x < -TABLE_HALF_X - PUCK_RADIUS * 0.65) {
      puck.x = Math.max(-TABLE_HALF_X - GOAL_DEPTH + PUCK_RADIUS, puck.x);
      return 2; // Player 2 scored into Player 1's left goal
    }
    if (puck.x > TABLE_HALF_X + PUCK_RADIUS * 0.65) {
      puck.x = Math.min(TABLE_HALF_X + GOAL_DEPTH - PUCK_RADIUS, puck.x);
      return 1; // Player 1 scored into Player 2's right goal
    }
  }

  if (hitSpeed > 1.2) {
    events.wallHits.push({ x: puck.x, z: puck.z, speed: hitSpeed });
  }

  return null;
}

export function stepHockeyPhysics(
  state: PhysicsState,
  targetM1: { x: number; z: number },
  targetM2: { x: number; z: number },
  dt: number
): PhysicsStepEvents {
  const events: PhysicsStepEvents = {
    wallHits: [],
    malletHits: [],
    goalScoredBy: null,
  };

  if (state.goalLockTimer > 0) {
    state.goalLockTimer = Math.max(0, state.goalLockTimer - dt);
    return events;
  }

  const clampedM1 = clampMalletPosition(1, targetM1.x, targetM1.z);
  const clampedM2 = clampMalletPosition(2, targetM2.x, targetM2.z);

  const safeDt = Math.min(0.05, Math.max(0.001, dt));
  const subSteps = 4;
  const subDt = safeDt / subSteps;

  // Compute clamped mallet velocities for accurate energy transfer
  const m1VxRaw = (clampedM1.x - state.mallet1.x) / safeDt;
  const m1VzRaw = (clampedM1.z - state.mallet1.z) / safeDt;
  const m1Spd = Math.hypot(m1VxRaw, m1VzRaw);
  const m1Scale = m1Spd > MAX_MALLET_SPEED ? MAX_MALLET_SPEED / m1Spd : 1;
  state.mallet1.vx = m1VxRaw * m1Scale;
  state.mallet1.vz = m1VzRaw * m1Scale;

  const m2VxRaw = (clampedM2.x - state.mallet2.x) / safeDt;
  const m2VzRaw = (clampedM2.z - state.mallet2.z) / safeDt;
  const m2Spd = Math.hypot(m2VxRaw, m2VzRaw);
  const m2Scale = m2Spd > MAX_MALLET_SPEED ? MAX_MALLET_SPEED / m2Spd : 1;
  state.mallet2.vx = m2VxRaw * m2Scale;
  state.mallet2.vz = m2VzRaw * m2Scale;

  const startM1X = state.mallet1.x;
  const startM1Z = state.mallet1.z;
  const startM2X = state.mallet2.x;
  const startM2Z = state.mallet2.z;

  for (let s = 1; s <= subSteps; s++) {
    const t = s / subSteps;
    state.mallet1.x = startM1X + (clampedM1.x - startM1X) * t;
    state.mallet1.z = startM1Z + (clampedM1.z - startM1Z) * t;
    state.mallet2.x = startM2X + (clampedM2.x - startM2X) * t;
    state.mallet2.z = startM2Z + (clampedM2.z - startM2Z) * t;

    // Integrate puck
    state.puck.x += state.puck.vx * subDt;
    state.puck.z += state.puck.vz * subDt;

    // Mallet collisions
    state.rallySpeedMultiplier = resolveMalletVsPuck(
      state.puck,
      state.mallet1,
      1,
      state.rallySpeedMultiplier,
      events
    );
    state.rallySpeedMultiplier = resolveMalletVsPuck(
      state.puck,
      state.mallet2,
      2,
      state.rallySpeedMultiplier,
      events
    );

    // Wall & Goal resolution
    const scorer = resolvePuckWallsAndGoals(state.puck, events);
    if (scorer !== null) {
      events.goalScoredBy = scorer;
      state.goalLockTimer = 1.6;
      state.puck.vx = 0;
      state.puck.vz = 0;
      state.rallySpeedMultiplier = 1.0;
      break;
    }
  }

  // Smooth air-cushion table friction
  const damping = Math.exp(-0.26 * safeDt);
  state.puck.vx *= damping;
  state.puck.vz *= damping;

  // Gently decay rally speed multiplier when idle
  if (Math.hypot(state.puck.vx, state.puck.vz) < 2.0) {
    state.rallySpeedMultiplier = Math.max(1.0, state.rallySpeedMultiplier - safeDt * 0.2);
  }

  return events;
}
