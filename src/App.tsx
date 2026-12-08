import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AiDifficulty,
  GameMode,
  MatchLiveHud,
  OnlineRoomSnapshot,
} from './types/hockey';
import { useHockeyStore } from './store/useHockeyStore';
import { AirHockeyAudio } from './game/AirHockeyAudio';
import { AirHockeyScene } from './game/AirHockeyScene';
import { HybridOnlineClient } from './game/OnlineClient';
import { MainMenu } from './components/MainMenu';
import { ModeSelectModal } from './components/ModeSelectModal';
import { OnlineRoomModal } from './components/OnlineRoomModal';
import { MatchHUD } from './components/MatchHUD';
import { CustomizeModal } from './components/CustomizeModal';
import { SettingsModal } from './components/SettingsModal';

type OverlayState =
  | 'none'
  | 'mode_all'
  | 'mode_friends'
  | 'online_lobby'
  | 'customize'
  | 'settings';

const INITIAL_HUD: MatchLiveHud = {
  scoreP1: 0,
  scoreP2: 0,
  targetScore: 7,
  remainingSeconds: null,
  puckSpeed: 0,
  goalBanner: null,
  matchWinner: null,
  isPaused: false,
  countdownSeconds: 0,
};

export default function App() {
  const { save, updateSettings, updateCustomization, recordMatchResult } = useHockeyStore();

  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<AirHockeyScene | null>(null);
  const audioRef = useRef<AirHockeyAudio | null>(null);
  const onlineClientRef = useRef<HybridOnlineClient | null>(null);
  const prevOnlineStatusRef = useRef<OnlineRoomSnapshot['status'] | null>(null);

  const [inMatch, setInMatch] = useState(false);
  const [overlay, setOverlay] = useState<OverlayState>('none');
  const [activeMode, setActiveMode] = useState<GameMode>('vs_ai');
  const [activeDifficulty, setActiveDifficulty] = useState<AiDifficulty>('medium');
  const [hud, setHud] = useState<MatchLiveHud>(INITIAL_HUD);
  const [webglError, setWebglError] = useState(false);

  // Online Room State
  const [onlineRoom, setOnlineRoom] = useState<OnlineRoomSnapshot | null>(null);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [onlineConnecting, setOnlineConnecting] = useState(false);

  const matchContextRef = useRef({
    activeMode: 'vs_ai' as GameMode,
    activeDifficulty: 'medium' as AiDifficulty,
    onlineRole: 1 as 1 | 2,
    recordMatchResult,
  });
  matchContextRef.current = {
    activeMode,
    activeDifficulty,
    onlineRole: onlineRoom?.playerRole ?? 1,
    recordMatchResult,
  };

  // Mount 3D Scene & Procedural Audio Once
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const audio = new AirHockeyAudio();
    audio.setConfig(
      save.settings.soundEnabled,
      save.settings.musicEnabled,
      save.settings.sfxVolume,
      save.settings.musicVolume
    );
    audioRef.current = audio;

    try {
      const engine = new AirHockeyScene(mount, save.settings, save.customization, audio, {
        onHudUpdate: (nextHud) => setHud(nextHud),
        onGoal: () => {},
        onMatchFinish: (winner, p1, p2) => {
          const ctx = matchContextRef.current;
          ctx.recordMatchResult({
            p1Score: p1,
            p2Score: p2,
            won: winner === 1,
            difficulty: ctx.activeMode === 'vs_ai' ? ctx.activeDifficulty : undefined,
          });
        },
        onOnlineInput: (x, z) => {
          onlineClientRef.current?.sendInput(x, z);
        },
        onContextLost: () => setWebglError(true),
      });
      sceneRef.current = engine;
    } catch {
      setWebglError(true);
    }

    return () => {
      onlineClientRef.current?.dispose();
      onlineClientRef.current = null;
      sceneRef.current?.dispose();
      sceneRef.current = null;
      audioRef.current?.dispose();
      audioRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Live Sync Settings & Customization to Engine & Audio
  useEffect(() => {
    sceneRef.current?.applySettings(save.settings);
    audioRef.current?.setConfig(
      save.settings.soundEnabled,
      save.settings.musicEnabled,
      save.settings.sfxVolume,
      save.settings.musicVolume
    );
  }, [save.settings]);

  useEffect(() => {
    sceneRef.current?.applyCustomization(save.customization);
  }, [save.customization]);

  const closeOnlineClient = useCallback(() => {
    if (onlineClientRef.current) {
      onlineClientRef.current.dispose();
      onlineClientRef.current = null;
    }
    prevOnlineStatusRef.current = null;
    setOnlineRoom(null);
    setOnlineError(null);
    setOnlineConnecting(false);
  }, []);

  const createOnlineClient = useCallback(() => {
    closeOnlineClient();
    setOnlineConnecting(true);
    setOnlineError(null);

    const client = new HybridOnlineClient({
      onJoined: (snap) => {
        setOnlineConnecting(false);
        prevOnlineStatusRef.current = snap.status;
        setOnlineRoom(snap);
      },
      onGoal: (scorer, scoreP1, scoreP2) => {
        sceneRef.current?.notifyOnlineGoal(scorer, scoreP1, scoreP2);
      },
      onState: (snap, payload) => {
        setOnlineConnecting(false);
        const prevStatus = prevOnlineStatusRef.current;
        const isStarting =
          prevStatus === null || prevStatus === 'waiting' || prevStatus === 'finished';

        if (isStarting && (snap.status === 'countdown' || snap.status === 'playing')) {
          setActiveMode('online_2p');
          setOverlay('none');
          setInMatch(true);
          sceneRef.current?.startOnlineMatch(snap.playerRole);
          audioRef.current?.playMatchStart();
        }

        prevOnlineStatusRef.current = snap.status;
        setOnlineRoom(snap);

        sceneRef.current?.applyOnlineSnapshot({
          scoreP1: snap.scoreP1,
          scoreP2: snap.scoreP2,
          targetScore: snap.targetScore,
          remainingSeconds: snap.remainingSeconds,
          countdownSeconds: payload.countdownSeconds,
          status: snap.status,
          winner: snap.winner,
          puck: payload.puck,
          m1: payload.m1,
          m2: payload.m2,
          hits: payload.hits,
        });
      },
      onError: (message) => {
        setOnlineConnecting(false);
        setOnlineError(message);
      },
    });

    onlineClientRef.current = client;
    return client;
  }, [closeOnlineClient]);

  const handleCreateRoom = useCallback(() => {
    const client = createOnlineClient();
    void client.createRoom(save.settings.targetScore, save.settings.matchTimerSeconds);
  }, [createOnlineClient, save.settings.matchTimerSeconds, save.settings.targetScore]);

  const handleJoinRoom = useCallback(
    (code: string) => {
      const client = createOnlineClient();
      void client.joinRoom(code);
    },
    [createOnlineClient]
  );

  const handleStartVsAi = (difficulty: AiDifficulty) => {
    closeOnlineClient();
    setActiveMode('vs_ai');
    setActiveDifficulty(difficulty);
    setOverlay('none');
    setInMatch(true);
    sceneRef.current?.startLocalMatch({ mode: 'vs_ai', aiDifficulty: difficulty });
  };

  const handleStartLocal2P = () => {
    closeOnlineClient();
    setActiveMode('local_2p');
    setOverlay('none');
    setInMatch(true);
    sceneRef.current?.startLocalMatch({ mode: 'local_2p', aiDifficulty: activeDifficulty });
  };

  const handleRematch = () => {
    if (activeMode === 'online_2p') {
      onlineClientRef.current?.sendRematch();
      return;
    }
    sceneRef.current?.startLocalMatch({
      mode: activeMode === 'local_2p' ? 'local_2p' : 'vs_ai',
      aiDifficulty: activeDifficulty,
    });
  };

  const handleExitToMenu = () => {
    closeOnlineClient();
    setInMatch(false);
    setOverlay('none');
    setHud(INITIAL_HUD);
    sceneRef.current?.startShowcase();
  };

  return (
    <div className="relative w-full h-dvh overflow-hidden bg-[#040712] select-none">
      {/* Persistent Full-Viewport 3D WebGL Arena */}
      <div ref={canvasMountRef} className="fixed inset-0 z-0" />

      {webglError && (
        <div dir="rtl" className="fixed inset-0 z-50 flex items-center justify-center bg-[#040712] p-6 text-center">
          <div className="max-w-md space-y-3 bg-[#070D1D] border border-cyan-400/30 rounded-2xl p-6">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">AIR HOCKEY 3D</h1>
            <p className="text-sm text-slate-300">
              تعذر تشغيل محرك الرسوم ثلاثي الأبعاد WebGL على هذا المتصفح. يرجى تفعيل تسريع العتاد وإعادة المحاولة.
            </p>
          </div>
        </div>
      )}

      {!inMatch && !webglError && (
        <MainMenu
          stats={save.stats}
          onPlayClick={() => setOverlay('mode_all')}
          onPlayFriendClick={() => setOverlay('mode_friends')}
          onCustomizeClick={() => setOverlay('customize')}
          onSettingsClick={() => setOverlay('settings')}
        />
      )}

      {inMatch && !webglError && (
        <MatchHUD
          mode={activeMode}
          onlineRole={onlineRoom?.playerRole}
          onlineDisconnected={activeMode === 'online_2p' && onlineRoom?.status === 'paused_disconnect'}
          hud={hud}
          onTogglePause={() => sceneRef.current?.setPaused(!hud.isPaused)}
          onRematch={handleRematch}
          onExitConfirmed={handleExitToMenu}
        />
      )}

      {(overlay === 'mode_all' || overlay === 'mode_friends') && (
        <ModeSelectModal
          initialFocus={overlay === 'mode_friends' ? 'friends' : 'all'}
          onStartVsAi={handleStartVsAi}
          onStartLocal2P={handleStartLocal2P}
          onOpenOnline={() => setOverlay('online_lobby')}
          onClose={() => setOverlay('none')}
        />
      )}

      {overlay === 'online_lobby' && (
        <OnlineRoomModal
          room={onlineRoom}
          errorMsg={onlineError}
          connecting={onlineConnecting}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
          onLeaveRoom={closeOnlineClient}
          onClose={() => setOverlay('none')}
        />
      )}

      {overlay === 'customize' && (
        <CustomizeModal
          customization={save.customization}
          stats={save.stats}
          onChange={updateCustomization}
          onClose={() => setOverlay('none')}
        />
      )}

      {overlay === 'settings' && (
        <SettingsModal
          settings={save.settings}
          onChange={updateSettings}
          onClose={() => setOverlay('none')}
        />
      )}
    </div>
  );
}
