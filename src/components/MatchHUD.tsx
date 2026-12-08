import React, { useState } from 'react';
import { Home, Pause, Play, RotateCcw } from 'lucide-react';
import { GameMode, MatchLiveHud } from '../types/hockey';

interface MatchHUDProps {
  mode: GameMode;
  onlineRole?: 1 | 2;
  onlineDisconnected?: boolean;
  hud: MatchLiveHud;
  onTogglePause: () => void;
  onRematch: () => void;
  onExitConfirmed: () => void;
}

export const MatchHUD: React.FC<MatchHUDProps> = ({
  mode,
  onlineRole,
  onlineDisconnected,
  hud,
  onTogglePause,
  onRematch,
  onExitConfirmed,
}) => {
  const [confirmExit, setConfirmExit] = useState(false);

  const p2Label = mode === 'vs_ai' ? 'الكمبيوتر' : mode === 'online_2p' && onlineRole === 2 ? 'أنت' : 'اللاعب 2';
  const p1Label = mode === 'online_2p' && onlineRole === 2 ? 'الخصم' : 'اللاعب 1';

  const formatTimer = (sec: number | null) => {
    if (sec === null) return `الهدف ${hud.targetScore}`;
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div dir="rtl" className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-2.5 sm:p-4">
      {/* Compact Top-Center Scoreboard Strip (Leaves 90%+ Arena Unobstructed) */}
      <div className="flex items-center justify-between gap-2 sm:gap-3">
        <div className="pointer-events-auto flex items-center gap-1.5 sm:gap-2">
          <button
            onClick={() => setConfirmExit(true)}
            className="min-w-[42px] min-h-[42px] flex items-center justify-center rounded-lg bg-[#060B18]/88 hover:bg-[#111C38] border border-white/15 text-slate-200 transition-colors"
            title="القائمة الرئيسية"
            aria-label="القائمة الرئيسية"
          >
            <Home className="w-4 h-4" />
          </button>
          {mode !== 'online_2p' && (
            <button
              onClick={onTogglePause}
              className="min-w-[42px] min-h-[42px] flex items-center justify-center rounded-lg bg-[#060B18]/88 hover:bg-[#111C38] border border-white/15 text-slate-200 transition-colors"
              title={hud.isPaused ? 'استئناف' : 'إيقاف مؤقت'}
              aria-label={hud.isPaused ? 'استئناف' : 'إيقاف مؤقت'}
            >
              {hud.isPaused ? <Play className="w-4 h-4 text-cyan-400" /> : <Pause className="w-4 h-4" />}
            </button>
          )}
        </div>

        {/* Center Scoreboard */}
        <div className="pointer-events-auto flex items-center gap-3 sm:gap-6 px-3.5 sm:px-5 py-1.5 sm:py-2 rounded-xl bg-[#060B18]/88 border border-cyan-400/25 shadow-xl">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-cyan-300 hidden sm:inline">{p1Label}</span>
            <span className="font-mono-tabular text-xl sm:text-3xl font-bold text-cyan-400">
              {hud.scoreP1}
            </span>
          </div>

          <div className="flex flex-col items-center px-2.5 sm:px-3 border-x border-white/10">
            <span className="font-mono-tabular text-[11px] sm:text-xs font-bold text-white whitespace-nowrap">
              {formatTimer(hud.remainingSeconds)}
            </span>
            <span className="font-mono-tabular text-[10px] text-slate-400 whitespace-nowrap">
              {hud.puckSpeed.toFixed(0)} m/s
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="font-mono-tabular text-xl sm:text-3xl font-bold text-fuchsia-400">
              {hud.scoreP2}
            </span>
            <span className="text-xs font-bold text-fuchsia-300 hidden sm:inline">{p2Label}</span>
          </div>
        </div>

        <button
          onClick={onRematch}
          disabled={mode === 'online_2p' && !hud.matchWinner}
          className="pointer-events-auto min-w-[42px] min-h-[42px] flex items-center justify-center rounded-lg bg-[#060B18]/88 hover:bg-[#111C38] disabled:opacity-40 border border-white/15 text-slate-200 transition-colors"
          title="إعادة المباراة"
          aria-label="إعادة المباراة"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      </div>

      {/* Center Banners: Countdown, GOAL!, Pause, Disconnect, Winner */}
      <div className="flex flex-col items-center justify-center my-auto px-2">
        {hud.countdownSeconds > 0 && !hud.matchWinner && (
          <div className="font-display text-5xl sm:text-6xl font-bold text-cyan-300 drop-shadow-lg">
            {hud.countdownSeconds}
          </div>
        )}

        {hud.goalBanner && !hud.matchWinner && (
          <div
            className={`px-6 sm:px-8 py-3 sm:py-4 rounded-2xl border-2 text-center shadow-2xl bg-[#040712]/92 ${
              hud.goalBanner.scorer === 1
                ? 'border-cyan-400 text-cyan-300'
                : 'border-fuchsia-400 text-fuchsia-300'
            }`}
          >
            <div className="font-display text-4xl sm:text-5xl font-bold tracking-widest">GOAL!</div>
            <div className="text-xs sm:text-sm font-bold text-white mt-1">
              {hud.goalBanner.scorer === 1 ? 'هدف لصالح الأزرق السماوي' : 'هدف لصالح البنفسجي النيون'}
            </div>
          </div>
        )}

        {onlineDisconnected && !hud.matchWinner && (
          <div className="pointer-events-auto bg-[#070D1D]/95 border border-amber-400/50 rounded-2xl p-5 text-center max-w-sm space-y-3 shadow-2xl">
            <div className="text-base font-bold text-amber-300">انقطع اتصال الخصم</div>
            <p className="text-xs text-slate-300">تم إيقاف المباراة مؤقتاً لحين عودة اللاعب الآخر أو مغادرتك.</p>
            <button
              onClick={onExitConfirmed}
              className="min-h-[42px] px-5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white"
            >
              العودة للقائمة
            </button>
          </div>
        )}

        {hud.isPaused && !onlineDisconnected && !hud.matchWinner && !confirmExit && (
          <div className="pointer-events-auto bg-[#070D1D]/95 border border-cyan-400/35 rounded-2xl p-5 sm:p-6 text-center max-w-xs w-full space-y-3.5 shadow-2xl">
            <h3 className="font-display text-xl sm:text-2xl font-bold text-white">إيقاف مؤقت</h3>
            <div className="space-y-2.5">
              <button
                onClick={onTogglePause}
                className="w-full min-h-[44px] py-2.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-sm"
              >
                متابعة اللعب
              </button>
              <button
                onClick={onRematch}
                className="w-full min-h-[44px] py-2.5 rounded-lg bg-[#0B142A] hover:bg-[#142347] border border-white/15 text-white font-bold text-sm"
              >
                إعادة المباراة
              </button>
              <button
                onClick={() => setConfirmExit(true)}
                className="w-full min-h-[44px] py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-sm"
              >
                العودة للقائمة
              </button>
            </div>
          </div>
        )}

        {confirmExit && (
          <div className="pointer-events-auto bg-[#070D1D]/96 border border-rose-400/40 rounded-2xl p-5 sm:p-6 text-center max-w-xs w-full space-y-4 shadow-2xl">
            <h3 className="text-lg font-bold text-white">تأكيد الخروج</h3>
            <p className="text-xs text-slate-300">هل تريد إنهاء المباراة الحالية والعودة إلى القائمة الرئيسية؟</p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                onClick={onExitConfirmed}
                className="min-h-[42px] py-2 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs"
              >
                نعم، خروج
              </button>
              <button
                onClick={() => setConfirmExit(false)}
                className="min-h-[42px] py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs"
              >
                إلغاء
              </button>
            </div>
          </div>
        )}

        {hud.matchWinner && (
          <div className="pointer-events-auto bg-[#070D1D]/96 border border-cyan-400/45 rounded-2xl p-5 sm:p-6 text-center max-w-sm w-full space-y-4 shadow-2xl">
            <div className="font-display text-2xl sm:text-3xl font-bold text-white">
              {hud.matchWinner === 'draw'
                ? 'تعادل!'
                : hud.matchWinner === 1
                  ? 'فوز اللاعب الأول!'
                  : mode === 'vs_ai'
                    ? 'فوز الكمبيوتر!'
                    : 'فوز اللاعب الثاني!'}
            </div>
            <div className="font-mono-tabular text-3xl font-bold flex items-center justify-center gap-4">
              <span className="text-cyan-400">{hud.scoreP1}</span>
              <span className="text-slate-500">-</span>
              <span className="text-fuchsia-400">{hud.scoreP2}</span>
            </div>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                onClick={onRematch}
                className="min-h-[44px] py-2.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-sm"
              >
                إعادة المباراة
              </button>
              <button
                onClick={onExitConfirmed}
                className="min-h-[44px] py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-white font-bold text-sm"
              >
                القائمة الرئيسية
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Subtle Bottom Control Hint */}
      <div className="text-center text-[10px] sm:text-[11px] text-slate-400/80">
        {mode === 'local_2p'
          ? 'اللاعب 1 (يسار): لمس أو WASD · اللاعب 2 (يمين): لمس أو الأسهم'
          : 'حرّك المضرب باللمس مباشرة على الشاشة'}
      </div>
    </div>
  );
};
