import http from 'http';
import path from 'path';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import {
  PhysicsState,
  clampMalletPosition,
  createInitialPhysicsState,
  stepHockeyPhysics,
} from './src/game/physics';

interface RoomPlayer {
  ws: WebSocket | null;
  role: 1 | 2;
  targetX: number;
  targetZ: number;
  lastSeq: number;
  connected: boolean;
}

interface HockeyRoom {
  code: string;
  p1: RoomPlayer;
  p2: RoomPlayer | null;
  physics: PhysicsState;
  status: 'waiting' | 'countdown' | 'playing' | 'paused_disconnect' | 'finished';
  scoreP1: number;
  scoreP2: number;
  targetScore: number;
  remainingSeconds: number | null;
  countdownTimer: number;
  goalResetTimer: number;
  lastScoredBy: 1 | 2 | null;
  winner: 1 | 2 | 'draw' | null;
  roundCounter: number;
  lastActivityMs: number;
}

const rooms = new Map<string, HockeyRoom>();

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function generateRoomCode(): string {
  for (let attempt = 0; attempt < 25; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return `NH${Date.now().toString().slice(-4)}`;
}

function sendJson(ws: WebSocket | null | undefined, payload: unknown) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(JSON.stringify(payload));
}

function broadcastRoom(room: HockeyRoom, payload: unknown) {
  sendJson(room.p1.ws, payload);
  sendJson(room.p2?.ws, payload);
}

function broadcastRoomState(room: HockeyRoom, hits?: { wall: number; mallet: number }) {
  const connectedPlayers = (room.p1.connected ? 1 : 0) + (room.p2?.connected ? 1 : 0);
  const base = {
    type: 'state',
    roomCode: room.code,
    connectedPlayers,
    status: room.status,
    scoreP1: room.scoreP1,
    scoreP2: room.scoreP2,
    targetScore: room.targetScore,
    remainingSeconds: room.remainingSeconds !== null ? Math.ceil(room.remainingSeconds) : null,
    countdownSeconds: Math.ceil(room.countdownTimer),
    winner: room.winner,
    puck: {
      x: Number(room.physics.puck.x.toFixed(3)),
      z: Number(room.physics.puck.z.toFixed(3)),
      vx: Number(room.physics.puck.vx.toFixed(2)),
      vz: Number(room.physics.puck.vz.toFixed(2)),
    },
    m1: {
      x: Number(room.physics.mallet1.x.toFixed(3)),
      z: Number(room.physics.mallet1.z.toFixed(3)),
    },
    m2: {
      x: Number(room.physics.mallet2.x.toFixed(3)),
      z: Number(room.physics.mallet2.z.toFixed(3)),
    },
    hits: hits ?? { wall: 0, mallet: 0 },
  };

  if (room.p1.ws && room.p1.connected) {
    sendJson(room.p1.ws, {
      ...base,
      playerRole: 1,
      opponentConnected: Boolean(room.p2?.connected),
    });
  }
  if (room.p2?.ws && room.p2.connected) {
    sendJson(room.p2.ws, {
      ...base,
      playerRole: 2,
      opponentConnected: room.p1.connected,
    });
  }
}

async function startServer() {
  const app = express();
  const server = http.createServer(app);

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, activeRooms: rooms.size });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const wss = new WebSocketServer({ server, path: '/ws' });
  const socketToRoom = new Map<WebSocket, { roomCode: string; role: 1 | 2 }>();

  wss.on('connection', (ws) => {
    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }

      const type = String(msg.type ?? '');

      if (type === 'create_room') {
        const targetScoreRaw = Number(msg.targetScore ?? 7);
        const targetScore = [5, 7, 10].includes(targetScoreRaw) ? targetScoreRaw : 7;
        const timerRaw = Number(msg.matchTimerSeconds ?? 0);
        const remainingSeconds = [0, 90, 120, 180].includes(timerRaw) && timerRaw > 0 ? timerRaw : null;

        const code = generateRoomCode();
        const room: HockeyRoom = {
          code,
          p1: { ws, role: 1, targetX: -6.2, targetZ: 0, lastSeq: 0, connected: true },
          p2: null,
          physics: createInitialPhysicsState(0),
          status: 'waiting',
          scoreP1: 0,
          scoreP2: 0,
          targetScore,
          remainingSeconds,
          countdownTimer: 3,
          goalResetTimer: 0,
          lastScoredBy: null,
          winner: null,
          roundCounter: 1,
          lastActivityMs: Date.now(),
        };
        rooms.set(code, room);
        socketToRoom.set(ws, { roomCode: code, role: 1 });
        sendJson(ws, { type: 'room_joined', roomCode: code, playerRole: 1 });
        broadcastRoomState(room);
        return;
      }

      if (type === 'join_room') {
        const code = String(msg.roomCode ?? '').trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) {
          sendJson(ws, { type: 'room_error', message: 'رمز الغرفة غير موجود أو انتهت الجلسة.' });
          return;
        }
        room.lastActivityMs = Date.now();

        // Allow reconnect to slot 1 or slot 2 if disconnected, or join open slot 2
        if (!room.p1.connected) {
          room.p1.ws = ws;
          room.p1.connected = true;
          socketToRoom.set(ws, { roomCode: code, role: 1 });
          if (room.p2?.connected && room.status === 'paused_disconnect') {
            room.status = 'countdown';
            room.countdownTimer = 2.0;
          }
          sendJson(ws, { type: 'room_joined', roomCode: code, playerRole: 1 });
          broadcastRoomState(room);
          return;
        }

        if (!room.p2) {
          room.p2 = { ws, role: 2, targetX: 6.2, targetZ: 0, lastSeq: 0, connected: true };
          room.status = 'countdown';
          room.countdownTimer = 3.0;
          socketToRoom.set(ws, { roomCode: code, role: 2 });
          sendJson(ws, { type: 'room_joined', roomCode: code, playerRole: 2 });
          broadcastRoomState(room);
          return;
        }

        if (!room.p2.connected) {
          room.p2.ws = ws;
          room.p2.connected = true;
          socketToRoom.set(ws, { roomCode: code, role: 2 });
          if (room.p1.connected && room.status === 'paused_disconnect') {
            room.status = 'countdown';
            room.countdownTimer = 2.0;
          }
          sendJson(ws, { type: 'room_joined', roomCode: code, playerRole: 2 });
          broadcastRoomState(room);
          return;
        }

        sendJson(ws, { type: 'room_error', message: 'الغرفة ممتلئة بالفعل (لاعبان متصلان).' });
        return;
      }

      const ref = socketToRoom.get(ws);
      if (!ref) return;
      const room = rooms.get(ref.roomCode);
      if (!room) return;
      room.lastActivityMs = Date.now();

      if (type === 'input') {
        const player = ref.role === 1 ? room.p1 : room.p2;
        if (!player) return;
        const seq = Number(msg.seq ?? 0);
        if (!Number.isFinite(seq) || seq <= player.lastSeq) return;
        player.lastSeq = seq;

        const rawX = Number(msg.x);
        const rawZ = Number(msg.z);
        if (!Number.isFinite(rawX) || !Number.isFinite(rawZ)) return;

        // Server-side anti-cheat boundary clamp to player's own half
        const clamped = clampMalletPosition(ref.role, rawX, rawZ);
        player.targetX = clamped.x;
        player.targetZ = clamped.z;
        return;
      }

      if (type === 'rematch') {
        if (!room.p1.connected || !room.p2?.connected) return;
        room.scoreP1 = 0;
        room.scoreP2 = 0;
        room.winner = null;
        room.lastScoredBy = null;
        room.goalResetTimer = 0;
        room.roundCounter += 1;
        room.physics = createInitialPhysicsState(0);
        room.p1.targetX = -6.2;
        room.p1.targetZ = 0;
        room.p2.targetX = 6.2;
        room.p2.targetZ = 0;
        room.status = 'countdown';
        room.countdownTimer = 2.5;
        broadcastRoomState(room);
        return;
      }

      if (type === 'leave_room') {
        handleSocketDisconnect(ws);
      }
    });

    const handleSocketDisconnect = (sock: WebSocket) => {
      const ref = socketToRoom.get(sock);
      if (!ref) return;
      socketToRoom.delete(sock);
      const room = rooms.get(ref.roomCode);
      if (!room) return;

      if (ref.role === 1) {
        room.p1.connected = false;
        room.p1.ws = null;
      } else if (room.p2) {
        room.p2.connected = false;
        room.p2.ws = null;
      }

      if (!room.p1.connected && !room.p2?.connected) {
        rooms.delete(room.code);
        return;
      }

      if (room.status === 'playing' || room.status === 'countdown') {
        room.status = 'paused_disconnect';
      }
      broadcastRoomState(room);
    };

    ws.on('close', () => handleSocketDisconnect(ws));
  });

  // Authoritative 60Hz Server Simulation Loop
  const TICK_MS = 1000 / 60;
  let lastTick = Date.now();
  setInterval(() => {
    const now = Date.now();
    const dt = Math.min(0.05, (now - lastTick) / 1000);
    lastTick = now;

    for (const [code, room] of rooms.entries()) {
      // Cleanup stale rooms after 15 minutes
      if (now - room.lastActivityMs > 15 * 60 * 1000) {
        rooms.delete(code);
        continue;
      }

      if (room.status === 'countdown') {
        room.countdownTimer -= dt;
        if (room.countdownTimer <= 0) {
          room.countdownTimer = 0;
          room.status = 'playing';
        }
        broadcastRoomState(room);
        continue;
      }

      if (room.status !== 'playing') continue;

      if (room.remainingSeconds !== null && room.goalResetTimer <= 0) {
        room.remainingSeconds = Math.max(0, room.remainingSeconds - dt);
        if (room.remainingSeconds <= 0) {
          room.status = 'finished';
          room.winner =
            room.scoreP1 > room.scoreP2 ? 1 : room.scoreP2 > room.scoreP1 ? 2 : 'draw';
          broadcastRoomState(room);
          continue;
        }
      }

      if (room.goalResetTimer > 0) {
        room.goalResetTimer -= dt;
        if (room.goalResetTimer <= 0) {
          const serveTo: 1 | 2 = room.lastScoredBy === 1 ? 2 : 1;
          room.physics = createInitialPhysicsState(serveTo);
          room.p1.targetX = -6.2;
          room.p1.targetZ = 0;
          if (room.p2) {
            room.p2.targetX = 6.2;
            room.p2.targetZ = 0;
          }
          room.roundCounter += 1;
        }
        broadcastRoomState(room);
        continue;
      }

      const m1Target = { x: room.p1.targetX, z: room.p1.targetZ };
      const m2Target = room.p2 ? { x: room.p2.targetX, z: room.p2.targetZ } : { x: 6.2, z: 0 };
      const events = stepHockeyPhysics(room.physics, m1Target, m2Target, dt);

      if (events.goalScoredBy !== null) {
        const scorer = events.goalScoredBy;
        if (scorer === 1) room.scoreP1 += 1;
        else room.scoreP2 += 1;

        room.lastScoredBy = scorer;
        broadcastRoom(room, {
          type: 'goal',
          scorer,
          scoreP1: room.scoreP1,
          scoreP2: room.scoreP2,
          round: room.roundCounter,
        });

        if (room.scoreP1 >= room.targetScore || room.scoreP2 >= room.targetScore) {
          room.status = 'finished';
          room.winner = room.scoreP1 >= room.targetScore ? 1 : 2;
        } else {
          room.goalResetTimer = 1.6;
        }
      }

      broadcastRoomState(room, {
        wall: events.wallHits.length,
        mallet: events.malletHits.length,
      });
    }
  }, TICK_MS);

  const PORT = Number(process.env.PORT ?? 3000);
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`AIR HOCKEY 3D server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
