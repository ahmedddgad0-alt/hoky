import React from 'react';
import { Lock, Palette, X } from 'lucide-react';
import { HockeyCustomization, HockeyStats } from '../types/hockey';
import {
  ARENA_BACKDROPS,
  MALLET_STYLES,
  PUCK_COLORS,
  TABLE_THEMES,
} from '../data/hockeyThemes';

interface CustomizeModalProps {
  customization: HockeyCustomization;
  stats: HockeyStats;
  onChange: (patch: Partial<HockeyCustomization>) => void;
  onClose: () => void;
}

export const CustomizeModal: React.FC<CustomizeModalProps> = ({
  customization,
  stats,
  onChange,
  onClose,
}) => {
  const isUnlocked = (req?: string) => !req || stats.unlockedItems.includes(req);

  return (
    <div dir="rtl" className="fixed inset-0 z-40 bg-[#040712]/85 flex items-center justify-center p-3 sm:p-4">
      <div className="bg-[#070D1D] border border-cyan-400/30 rounded-2xl max-w-3xl w-full max-h-[92dvh] overflow-y-auto p-4 sm:p-6 space-y-5 sm:space-y-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2.5">
            <Palette className="w-5 h-5 text-cyan-400" />
            <h2 className="font-display text-lg sm:text-2xl font-bold text-white">تخصيص الملعب والمضارب</h2>
          </div>
          <button
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center bg-slate-800 hover:bg-slate-700 rounded-lg text-slate-200"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Table Themes */}
        <div className="space-y-2.5">
          <div className="text-xs font-bold text-slate-300">تصميم وألوان الملعب</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {TABLE_THEMES.map((t) => {
              const unlocked = isUnlocked(t.unlockRequirement);
              const active = customization.tableTheme === t.id;
              return (
                <button
                  key={t.id}
                  disabled={!unlocked}
                  onClick={() => onChange({ tableTheme: t.id })}
                  className={`flex items-center justify-between p-3.5 rounded-xl border text-right transition-colors ${
                    active
                      ? 'bg-cyan-500/15 border-cyan-400 text-white'
                      : unlocked
                        ? 'bg-[#0B142A] border-white/10 hover:border-white/25 text-slate-200'
                        : 'bg-[#050914] border-white/5 text-slate-500'
                  }`}
                >
                  <div>
                    <div className="text-sm font-bold">{t.nameAr}</div>
                    {!unlocked && t.unlockLabelAr && (
                      <div className="text-[11px] text-amber-400/80 mt-0.5 flex items-center gap-1">
                        <Lock className="w-3 h-3" />
                        <span>{t.unlockLabelAr}</span>
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="w-5 h-5 rounded-full border border-white/20" style={{ backgroundColor: t.surfaceCenter }} />
                    <span className="w-5 h-5 rounded-full border border-white/20" style={{ backgroundColor: t.railNeon }} />
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Puck Glow Color */}
        <div className="space-y-2.5">
          <div className="text-xs font-bold text-slate-300">لون توهج القرص (Puck)</div>
          <div className="flex flex-wrap gap-2.5">
            {PUCK_COLORS.map((c) => {
              const unlocked = isUnlocked(c.unlockRequirement);
              const active = customization.puckColor === c.hex;
              return (
                <button
                  key={c.hex}
                  disabled={!unlocked}
                  onClick={() => onChange({ puckColor: c.hex })}
                  className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-bold transition-colors ${
                    active
                      ? 'bg-cyan-500/20 border-cyan-400 text-white'
                      : unlocked
                        ? 'bg-[#0B142A] border-white/10 text-slate-200'
                        : 'bg-[#050914] border-white/5 text-slate-500'
                  }`}
                >
                  <span className="w-4 h-4 rounded-full border border-white/30" style={{ backgroundColor: c.hex }} />
                  <span>{c.nameAr}</span>
                  {!unlocked && <Lock className="w-3 h-3 text-amber-400" />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Mallet Styles */}
        <div className="space-y-2.5">
          <div className="text-xs font-bold text-slate-300">شكل المضارب</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {MALLET_STYLES.map((st) => {
              const unlocked = isUnlocked(st.unlockRequirement);
              const active = customization.malletStyle === st.id;
              return (
                <button
                  key={st.id}
                  disabled={!unlocked}
                  onClick={() => onChange({ malletStyle: st.id })}
                  className={`p-3.5 rounded-xl border text-right transition-colors ${
                    active
                      ? 'bg-fuchsia-500/15 border-fuchsia-400 text-white'
                      : unlocked
                        ? 'bg-[#0B142A] border-white/10 text-slate-200'
                        : 'bg-[#050914] border-white/5 text-slate-500'
                  }`}
                >
                  <div className="text-xs font-bold">{st.nameAr}</div>
                  <div className="text-[11px] opacity-75 mt-1">{st.descAr}</div>
                  {!unlocked && st.unlockLabelAr && (
                    <div className="text-[11px] text-amber-400/80 mt-1.5 flex items-center gap-1">
                      <Lock className="w-3 h-3" />
                      <span>{st.unlockLabelAr}</span>
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Glow & Arena Backdrop */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <div className="text-xs font-bold text-slate-300">شدة الإضاءة النيونية</div>
            <div className="grid grid-cols-2 gap-2">
              {([
                { id: 'balanced', label: 'متوازنة مريحة' },
                { id: 'vivid', label: 'ساطعة ومضيئة' },
              ] as const).map((g) => (
                <button
                  key={g.id}
                  onClick={() => onChange({ glowIntensity: g.id })}
                  className={`py-2 px-3 rounded-lg border text-xs font-bold ${
                    customization.glowIntensity === g.id
                      ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300'
                      : 'bg-[#0B142A] border-white/10 text-slate-300'
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-bold text-slate-300">خلفية الصالة المستقبلية</div>
            <div className="grid grid-cols-3 gap-2">
              {ARENA_BACKDROPS.map((b) => (
                <button
                  key={b.id}
                  onClick={() => onChange({ arenaBackdrop: b.id })}
                  className={`py-2 px-2 rounded-lg border text-[11px] font-bold truncate ${
                    customization.arenaBackdrop === b.id
                      ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300'
                      : 'bg-[#0B142A] border-white/10 text-slate-300'
                  }`}
                >
                  {b.nameAr}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
