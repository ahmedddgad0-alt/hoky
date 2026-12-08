import React from 'react';
import { Palette, Play, Settings, Users } from 'lucide-react';
import { HockeyStats } from '../types/hockey';

interface MainMenuProps {
  stats: HockeyStats;
  onPlayClick: () => void;
  onPlayFriendClick: () => void;
  onCustomizeClick: () => void;
  onSettingsClick: () => void;
}

export const MainMenu: React.FC<MainMenuProps> = ({
  stats,
  onPlayClick,
  onPlayFriendClick,
  onCustomizeClick,
  onSettingsClick,
}) => {
  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-6 lg:p-10 bg-gradient-to-l from-[#040712]/88 via-[#040712]/45 to-transparent pointer-events-none overflow-y-auto"
    >
      {/* Top Minimal Header */}
      <header className="pointer-events-auto flex items-center justify-between gap-4 border-b border-cyan-400/15 pb-3 shrink-0">
        <div className="font-display text-lg sm:text-2xl lg:text-3xl font-bold tracking-wider text-white whitespace-nowrap shrink-0">
          AIR HOCKEY 3D
        </div>

        <div className="flex items-center gap-2 sm:gap-3 text-[11px] sm:text-xs text-slate-300 font-mono-tabular whitespace-nowrap shrink-0">
          <span>المباريات: {stats.matchesPlayed}</span>
          <span aria-hidden="true">·</span>
          <span className="text-cyan-300">الفوز: {stats.wins}</span>
          <span className="hidden sm:inline" aria-hidden="true">·</span>
          <span className="hidden sm:inline text-fuchsia-300">الأهداف: {stats.goalsScored}</span>
        </div>
      </header>

      {/* Main Futuristic Glass Menu Card */}
      <main className="pointer-events-auto max-w-md w-full my-auto space-y-4 sm:space-y-5 bg-[#060B18]/86 border border-cyan-400/25 rounded-2xl p-4 sm:p-6 shadow-2xl">
        <div>
          <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-wide text-white leading-tight text-balance">
            AIR HOCKEY 3D
          </h1>
          <p className="text-xs sm:text-sm text-cyan-300 font-semibold mt-1">
            الإصدار المستقبلي المضيء · Neon Edition
          </p>
        </div>

        <div className="space-y-2.5 sm:space-y-3">
          <button
            onClick={onPlayClick}
            className="w-full min-h-[52px] flex items-center justify-between px-5 sm:px-6 py-3.5 sm:py-4 rounded-xl bg-gradient-to-l from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-slate-950 font-bold shadow-lg transition-transform active:scale-[0.98] whitespace-nowrap"
          >
            <span className="font-display text-lg sm:text-xl tracking-wider">PLAY · ابدأ اللعب</span>
            <Play className="w-5 h-5 sm:w-6 sm:h-6 fill-current" />
          </button>

          <button
            onClick={onPlayFriendClick}
            className="w-full min-h-[48px] flex items-center justify-between px-4 sm:px-5 py-3 rounded-xl bg-[#0B1328]/95 hover:bg-[#132042] border border-fuchsia-400/35 text-white font-bold transition-colors active:scale-[0.98] whitespace-nowrap"
          >
            <span className="font-display text-sm sm:text-base tracking-wide">PLAY WITH FRIEND · العب مع صديق</span>
            <Users className="w-5 h-5 text-fuchsia-400" />
          </button>

          <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
            <button
              onClick={onCustomizeClick}
              className="min-h-[46px] flex items-center justify-center gap-2 px-3 sm:px-4 py-3 rounded-xl bg-[#0B1328]/95 hover:bg-[#132042] border border-cyan-400/25 text-slate-100 text-xs sm:text-sm font-bold transition-colors whitespace-nowrap"
            >
              <Palette className="w-4 h-4 text-cyan-300" />
              <span>CUSTOMIZE</span>
            </button>

            <button
              onClick={onSettingsClick}
              className="min-h-[46px] flex items-center justify-center gap-2 px-3 sm:px-4 py-3 rounded-xl bg-[#0B1328]/95 hover:bg-[#132042] border border-white/15 text-slate-100 text-xs sm:text-sm font-bold transition-colors whitespace-nowrap"
            >
              <Settings className="w-4 h-4 text-slate-300" />
              <span>SETTINGS</span>
            </button>
          </div>
        </div>
      </main>

      {/* Quiet Bottom Controls Bar */}
      <footer className="pointer-events-auto flex flex-wrap items-center justify-between gap-2 sm:gap-4 pt-3 border-t border-white/10 text-[11px] sm:text-xs text-slate-400 shrink-0">
        <span>تحكم فوري باللمس أو الماوس أو لوحة المفاتيح</span>
        <span className="font-mono-tabular hidden sm:inline">WASD / Arrows · Multi-Touch 2P · Online P2P</span>
      </footer>
    </div>
  );
};
