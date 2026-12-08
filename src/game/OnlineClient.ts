import Peer, { DataConnection } from 'peerjs';
import { OnlineRoomSnapshot } from '../types/hockey';
import {
  PhysicsState,
  clampMalletPosition,
  createInitialPhysicsState,
  stepHockeyPhysics,
} from './physics';

export interface OnlineClientCallbacks {
  onJoined: (snap: OnlineRoomSnapshot) => void;
  onState: (snap: OnlineRoomSnapshot, payload: {
    countdownSeconds: number;
    puck: { x: number; z: number; vx: number; vz: number };
    m1: { x: number; z: number };
    m2: { x: number; z: number };
    hits?: { wall: number; mallet: number };
  }) => void;
  onGoal: (scorer: 1 | 2, scoreP1: number, scoreP2: number) => void;
  onError: (message: string) => void;
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const PEER_PREFIX = 'airhockey3d-neon-';

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
];

function makeRoomCode(): string {
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return code;
}

async function detectWebSocketEndpoint(): Promise<string | null> {
  const customWs = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_WS_URL;
  if (customWs && customWs.trim().length > 0) {
    return customWs.trim();
  }

  // Probe local /api/health to see if Express + WebSocket server.ts is actually running.
  // Static hosts like GitHub Pages or Firebase Hosting will return 404/HTML instead of JSON { ok: true }.
  try {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 1100);
    const res = await fetch('/api/health', { signal: ctrl.signal, cache: 'no-store' });
    window.clearTimeout(timer);
    if (!res.ok) return null;
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) return null;
    const data = (await res.json()) as { ok?: boolean };
    if (!data?.ok) return null;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws`;
  } catch {
    return null;
  }
}

export class HybridOnlineClient {
  private callbacks: OnlineClientCallbacks;
  private ws: WebSocket | null = null;
  private peer: Peer | null = null;
  private conn: DataConnection | null = null;
  private hostLoopId = 0;
  private joinTimeoutId = 0;
  private seq = 0;
  private closed = false;

  // P2P Host-Authoritative State
  private role: 1 | 2 = 1;
  private roomCode = '';
  private hostState: {
    physics: PhysicsState;
    p1Target: { x: number; z: number };
    p2Target: { x: number; z: number };
    p2LastSeq: number;
    scoreP1: number;
    scoreP2: number;
    targetScore: number;
    remainingSeconds: number | null;
    initialTimerSeconds: number;
    status: OnlineRoomSnapshot['status'];
    countdownTimer: number;
    goalResetTimer: number;
    lastScoredBy: 1 | 2 | null;
    winner: 1 | 2 | 'draw' | null;
  } | null = null;

  constructor(callbacks: OnlineClientCallbacks) {
    this.callbacks = callbacks;
  }

  public async createRoom(targetScore: number, matchTimerSeconds: number) {
    this.closed = false;
    const wsUrl = await detectWebSocketEndpoint();
    if (this.closed) return;

    if (wsUrl) {
      this.connectViaWebSocket(wsUrl, {
        type: 'create_room',
        targetScore,
        matchTimerSeconds,
      });
    } else {
      this.createViaPeerJs(targetScore, matchTimerSeconds);
    }
  }

  public async joinRoom(rawCode: string) {
    this.closed = false;
    const code = rawCode.trim().toUpperCase();
    const wsUrl = await detectWebSocketEndpoint();
    if (this.closed) return;

    if (wsUrl) {
      this.connectViaWebSocket(wsUrl, {
        type: 'join_room',
        roomCode: code,
      });
    } else {
      this.joinViaPeerJs(code);
    }
  }

  public sendInput(x: number, z: number) {
    this.seq += 1;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'input', x, z, seq: this.seq }));
      return;
    }

    if (this.hostState && this.role === 1) {
      this.hostState.p1Target = clampMalletPosition(1, x, z);
      return;
    }

    if (this.conn && this.conn.open && this.role === 2) {
      this.conn.send({ type: 'input', x, z, seq: this.seq });
    }
  }

  public sendRematch() {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'rematch' }));
      return;
    }

    if (this.role === 1 && this.hostState) {
      this.resetHostMatch();
    } else if (this.role === 2 && this.conn && this.conn.open) {
      this.conn.send({ type: 'rematch' });
    }
  }

  public dispose() {
    this.closed = true;
    clearInterval(this.hostLoopId);
    clearTimeout(this.joinTimeoutId);

    if (this.ws) {
      try {
        if (this.ws.readyState === WebSocket.OPEN) {
          this.ws.send(JSON.stringify({ type: 'leave_room' }));
        }
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }

    if (this.conn) {
      try {
        this.conn.close();
      } catch {
        // ignore
      }
      this.conn = null;
    }

    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // ignore
      }
      this.peer = null;
    }
  }

  // --- Transport A: WebSocket Server ---
  private connectViaWebSocket(url: string, initialMsg: Record<string, unknown>) {
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      if (this.closed) return;
      ws.send(JSON.stringify(initialMsg));
    };

    ws.onerror = () => {
      if (this.closed) return;
      this.callbacks.onError('تعذر الاتصال بخادم اللعب الجماعي.');
    };

    ws.onmessage = (evt) => {
      if (this.closed) return;
      let data: Record<string, unknown>;
      try {
        data = JSON.parse(String(evt.data));
      } catch {
        return;
      }

      if (data.type === 'room_error') {
        this.callbacks.onError(String(data.message ?? 'حدث خطأ في الغرفة.'));
        return;
      }

      if (data.type === 'room_joined') {
        const role = (Number(data.playerRole) === 2 ? 2 : 1) as 1 | 2;
        this.role = role;
        this.roomCode = String(data.roomCode);
        this.callbacks.onJoined({
          roomCode: this.roomCode,
          playerRole: role,
          connectedPlayers: 1,
          opponentConnected: false,
          status: 'waiting',
          scoreP1: 0,
          scoreP2: 0,
          targetScore: Number(initialMsg.targetScore ?? 7),
          remainingSeconds: Number(initialMsg.matchTimerSeconds ?? 0) || null,
          winner: null,
          transportMode: 'websocket',
        });
        return;
      }

      if (data.type === 'goal') {
        this.callbacks.onGoal(
          (Number(data.scorer) === 2 ? 2 : 1) as 1 | 2,
          Number(data.scoreP1 ?? 0),
          Number(data.scoreP2 ?? 0)
        );
        return;
      }

      if (data.type === 'state') {
        const snap: OnlineRoomSnapshot = {
          roomCode: String(data.roomCode),
          playerRole: (Number(data.playerRole) === 2 ? 2 : 1) as 1 | 2,
          connectedPlayers: Number(data.connectedPlayers ?? 1),
          opponentConnected: Boolean(data.opponentConnected),
          status: String(data.status) as OnlineRoomSnapshot['status'],
          scoreP1: Number(data.scoreP1 ?? 0),
          scoreP2: Number(data.scoreP2 ?? 0),
          targetScore: Number(data.targetScore ?? 7),
          remainingSeconds:
            data.remainingSeconds !== null && data.remainingSeconds !== undefined
              ? Number(data.remainingSeconds)
              : null,
          winner: (data.winner as 1 | 2 | 'draw' | null) ?? null,
          transportMode: 'websocket',
        };
        this.callbacks.onState(snap, {
          countdownSeconds: Number(data.countdownSeconds ?? 0),
          puck: data.puck as { x: number; z: number; vx: number; vz: number },
          m1: data.m1 as { x: number; z: number },
          m2: data.m2 as { x: number; z: number },
          hits: data.hits as { wall: number; mallet: number },
        });
      }
    };
  }

  // --- Transport B: Serverless WebRTC PeerJS (GitHub Pages / Firebase Hosting) ---
  private createViaPeerJs(targetScore: number, matchTimerSeconds: number, retries = 0) {
    const code = makeRoomCode();
    const peer = new Peer(`${PEER_PREFIX}${code}`, {
      debug: 0,
      config: { iceServers: ICE_SERVERS },
    });
    this.peer = peer;
    this.role = 1;
    this.roomCode = code;

    this.hostState = {
      physics: createInitialPhysicsState(0),
      p1Target: { x: -6.2, z: 0 },
      p2Target: { x: 6.2, z: 0 },
      p2LastSeq: 0,
      scoreP1: 0,
      scoreP2: 0,
      targetScore,
      remainingSeconds: matchTimerSeconds > 0 ? matchTimerSeconds : null,
      initialTimerSeconds: matchTimerSeconds,
      status: 'waiting',
      countdownTimer: 3,
      goalResetTimer: 0,
      lastScoredBy: null,
      winner: null,
    };

    peer.on('open', () => {
      if (this.closed) return;
      this.callbacks.onJoined({
        roomCode: code,
        playerRole: 1,
        connectedPlayers: 1,
        opponentConnected: false,
        status: 'waiting',
        scoreP1: 0,
        scoreP2: 0,
        targetScore,
        remainingSeconds: matchTimerSeconds > 0 ? matchTimerSeconds : null,
        winner: null,
        transportMode: 'p2p',
      });
    });

    peer.on('error', (err: { type?: string }) => {
      if (this.closed) return;
      if (err?.type === 'unavailable-id' && retries < 4) {
        peer.destroy();
        this.createViaPeerJs(targetScore, matchTimerSeconds, retries + 1);
        return;
      }
      this.callbacks.onError('تعذر إنشاء غرفة اللعب المباشر عبر الإنترنت.');
    });

    peer.on('connection', (connection) => {
      if (this.closed || !this.hostState) return;
      if (this.conn && this.conn.open) {
        connection.on('open', () => {
          connection.send({ type: 'room_error', message: 'الغرفة ممتلئة بالفعل.' });
          window.setTimeout(() => connection.close(), 150);
        });
        return;
      }

      this.conn = connection;
      connection.on('open', () => {
        if (!this.hostState || this.closed) return;
        this.hostState.status = 'countdown';
        this.hostState.countdownTimer = 2.5;
        this.startHostSimulationLoop();
      });

      connection.on('data', (raw) => {
        if (!this.hostState || this.closed) return;
        const msg = raw as Record<string, unknown>;
        if (msg.type === 'input') {
          const seq = Number(msg.seq ?? 0);
          if (!Number.isFinite(seq) || seq <= this.hostState.p2LastSeq) return;
          this.hostState.p2LastSeq = seq;
          const x = Number(msg.x);
          const z = Number(msg.z);
          if (Number.isFinite(x) && Number.isFinite(z)) {
            this.hostState.p2Target = clampMalletPosition(2, x, z);
          }
        } else if (msg.type === 'rematch') {
          this.resetHostMatch();
        }
      });

      connection.on('close', () => {
        if (!this.hostState || this.closed) return;
        this.conn = null;
        if (this.hostState.status === 'playing' || this.hostState.status === 'countdown') {
          this.hostState.status = 'paused_disconnect';
        }
        this.emitHostSnapshot({ wall: 0, mallet: 0 });
      });
    });
  }

  private resetHostMatch() {
    if (!this.hostState || !this.conn?.open) return;
    this.hostState.physics = createInitialPhysicsState(0);
    this.hostState.p1Target = { x: -6.2, z: 0 };
    this.hostState.p2Target = { x: 6.2, z: 0 };
    this.hostState.scoreP1 = 0;
    this.hostState.scoreP2 = 0;
    this.hostState.remainingSeconds =
      this.hostState.initialTimerSeconds > 0 ? this.hostState.initialTimerSeconds : null;
    this.hostState.winner = null;
    this.hostState.lastScoredBy = null;
    this.hostState.goalResetTimer = 0;
    this.hostState.status = 'countdown';
    this.hostState.countdownTimer = 2.5;
    this.emitHostSnapshot({ wall: 0, mallet: 0 });
  }

  private startHostSimulationLoop() {
    clearInterval(this.hostLoopId);
    let lastMs = performance.now();
    this.emitHostSnapshot({ wall: 0, mallet: 0 });

    this.hostLoopId = window.setInterval(() => {
      if (this.closed || !this.hostState) return;
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.004, (now - lastMs) / 1000));
      lastMs = now;

      const hs = this.hostState;
      if (hs.status === 'countdown') {
        hs.countdownTimer -= dt;
        if (hs.countdownTimer <= 0) {
          hs.countdownTimer = 0;
          hs.status = 'playing';
        }
        this.emitHostSnapshot({ wall: 0, mallet: 0 });
        return;
      }

      if (hs.status !== 'playing') return;

      if (hs.remainingSeconds !== null && hs.goalResetTimer <= 0) {
        hs.remainingSeconds = Math.max(0, hs.remainingSeconds - dt);
        if (hs.remainingSeconds <= 0) {
          hs.status = 'finished';
          hs.winner = hs.scoreP1 > hs.scoreP2 ? 1 : hs.scoreP2 > hs.scoreP1 ? 2 : 'draw';
          this.emitHostSnapshot({ wall: 0, mallet: 0 });
          return;
        }
      }

      if (hs.goalResetTimer > 0) {
        hs.goalResetTimer -= dt;
        if (hs.goalResetTimer <= 0) {
          const serveTo: 1 | 2 = hs.lastScoredBy === 1 ? 2 : 1;
          hs.physics = createInitialPhysicsState(serveTo);
          hs.p1Target = { x: -6.2, z: 0 };
          hs.p2Target = { x: 6.2, z: 0 };
        }
        this.emitHostSnapshot({ wall: 0, mallet: 0 });
        return;
      }

      const ev = stepHockeyPhysics(hs.physics, hs.p1Target, hs.p2Target, dt);
      if (ev.goalScoredBy !== null) {
        const scorer = ev.goalScoredBy;
        if (scorer === 1) hs.scoreP1 += 1;
        else hs.scoreP2 += 1;
        hs.lastScoredBy = scorer;

        this.callbacks.onGoal(scorer, hs.scoreP1, hs.scoreP2);
        if (this.conn?.open) {
          this.conn.send({ type: 'goal', scorer, scoreP1: hs.scoreP1, scoreP2: hs.scoreP2 });
        }

        if (hs.scoreP1 >= hs.targetScore || hs.scoreP2 >= hs.targetScore) {
          hs.status = 'finished';
          hs.winner = hs.scoreP1 >= hs.targetScore ? 1 : 2;
        } else {
          hs.goalResetTimer = 1.6;
        }
      }

      this.emitHostSnapshot({ wall: ev.wallHits.length, mallet: ev.malletHits.length });
    }, 1000 / 60);
  }

  private emitHostSnapshot(hits: { wall: number; mallet: number }) {
    const hs = this.hostState;
    if (!hs) return;
    const oppConnected = Boolean(this.conn?.open);
    const payload = {
      type: 'state',
      roomCode: this.roomCode,
      connectedPlayers: oppConnected ? 2 : 1,
      opponentConnected: oppConnected,
      status: hs.status,
      scoreP1: hs.scoreP1,
      scoreP2: hs.scoreP2,
      targetScore: hs.targetScore,
      remainingSeconds: hs.remainingSeconds !== null ? Math.ceil(hs.remainingSeconds) : null,
      countdownSeconds: Math.ceil(hs.countdownTimer),
      winner: hs.winner,
      puck: {
        x: Number(hs.physics.puck.x.toFixed(3)),
        z: Number(hs.physics.puck.z.toFixed(3)),
        vx: Number(hs.physics.puck.vx.toFixed(2)),
        vz: Number(hs.physics.puck.vz.toFixed(2)),
      },
      m1: {
        x: Number(hs.physics.mallet1.x.toFixed(3)),
        z: Number(hs.physics.mallet1.z.toFixed(3)),
      },
      m2: {
        x: Number(hs.physics.mallet2.x.toFixed(3)),
        z: Number(hs.physics.mallet2.z.toFixed(3)),
      },
      hits,
    };

    this.callbacks.onState(
      {
        roomCode: this.roomCode,
        playerRole: 1,
        connectedPlayers: payload.connectedPlayers,
        opponentConnected: oppConnected,
        status: hs.status,
        scoreP1: hs.scoreP1,
        scoreP2: hs.scoreP2,
        targetScore: hs.targetScore,
        remainingSeconds: payload.remainingSeconds,
        winner: hs.winner,
        transportMode: 'p2p',
      },
      {
        countdownSeconds: payload.countdownSeconds,
        puck: payload.puck,
        m1: payload.m1,
        m2: payload.m2,
        hits,
      }
    );

    if (this.conn?.open) {
      this.conn.send(payload);
    }
  }

  private joinViaPeerJs(code: string) {
    const peer = new Peer({
      debug: 0,
      config: { iceServers: ICE_SERVERS },
    });
    this.peer = peer;
    this.role = 2;
    this.roomCode = code;

    this.joinTimeoutId = window.setTimeout(() => {
      if (!this.conn?.open && !this.closed) {
        this.callbacks.onError('لم يتم العثور على الغرفة أو تعذر الاتصال بالمضيف.');
      }
    }, 10000);

    peer.on('open', () => {
      if (this.closed) return;
      const connection = peer.connect(`${PEER_PREFIX}${code}`, {
        reliable: true,
        serialization: 'json',
      });
      this.conn = connection;

      connection.on('open', () => {
        clearTimeout(this.joinTimeoutId);
        if (this.closed) return;
        this.callbacks.onJoined({
          roomCode: code,
          playerRole: 2,
          connectedPlayers: 2,
          opponentConnected: true,
          status: 'countdown',
          scoreP1: 0,
          scoreP2: 0,
          targetScore: 7,
          remainingSeconds: null,
          winner: null,
          transportMode: 'p2p',
        });
      });

      connection.on('data', (raw) => {
        if (this.closed) return;
        const msg = raw as Record<string, unknown>;
        if (msg.type === 'room_error') {
          clearTimeout(this.joinTimeoutId);
          this.callbacks.onError(String(msg.message ?? 'تعذر الانضمام للغرفة.'));
          return;
        }
        if (msg.type === 'goal') {
          this.callbacks.onGoal(
            (Number(msg.scorer) === 2 ? 2 : 1) as 1 | 2,
            Number(msg.scoreP1 ?? 0),
            Number(msg.scoreP2 ?? 0)
          );
          return;
        }
        if (msg.type === 'state') {
          const snap: OnlineRoomSnapshot = {
            roomCode: String(msg.roomCode ?? code),
            playerRole: 2,
            connectedPlayers: Number(msg.connectedPlayers ?? 2),
            opponentConnected: true,
            status: String(msg.status) as OnlineRoomSnapshot['status'],
            scoreP1: Number(msg.scoreP1 ?? 0),
            scoreP2: Number(msg.scoreP2 ?? 0),
            targetScore: Number(msg.targetScore ?? 7),
            remainingSeconds:
              msg.remainingSeconds !== null && msg.remainingSeconds !== undefined
                ? Number(msg.remainingSeconds)
                : null,
            winner: (msg.winner as 1 | 2 | 'draw' | null) ?? null,
            transportMode: 'p2p',
          };
          this.callbacks.onState(snap, {
            countdownSeconds: Number(msg.countdownSeconds ?? 0),
            puck: msg.puck as { x: number; z: number; vx: number; vz: number },
            m1: msg.m1 as { x: number; z: number },
            m2: msg.m2 as { x: number; z: number },
            hits: msg.hits as { wall: number; mallet: number },
          });
        }
      });

      connection.on('close', () => {
        clearTimeout(this.joinTimeoutId);
        if (this.closed) return;
        this.callbacks.onError('انقطع الاتصال بمضيف الغرفة.');
      });
    });

    peer.on('error', (err: { type?: string }) => {
      clearTimeout(this.joinTimeoutId);
      if (this.closed) return;
      if (err?.type === 'peer-unavailable') {
        this.callbacks.onError('رمز الغرفة غير صحيح أو الغرفة غير متاحة.');
      } else {
        this.callbacks.onError('تعذر الاتصال بخدمة اللعب عبر الإنترنت.');
      }
    });
  }
}
