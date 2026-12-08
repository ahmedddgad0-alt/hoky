import React, { useState } from 'react';
import { Bot, Globe, Users, X } from 'lucide-react';
import { AiDifficulty } from '../types/hockey';

interface ModeSelectModalProps {
  initialFocus?: 'all' | 'friends';
  onStartVsAi: (difficulty: AiDifficulty) => void;
  onStartLocal2P: () => void;
  onOpenOnline: () => void;
  onClose: () => void;
}

export const ModeSelectModal: React.FC<ModeSelectModalProps> = ({
  initialFocus = 'all',
  onStartVsAi,
  onStartLocal2P,
  onOpenOnline,
  onClose,
}) => {
  const [difficulty, setDifficulty] = useState<AiDifficulty>('medium');

  return (
    <div dir="rtl" className="fixed inset-0 z-40 bg-[#040712]/82 flex items-center justify-center p-3 sm:p-4">
      <div className="bg-[#070D1D] border border-cyan-400/30 rounded-2xl max-w-2xl w-full max-h-[92dvh] overflow-y-auto p-4 sm:p-6 space-y-4 sm:space-y-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <h2 className="font-display text-xl sm:text-2xl font-bold text-white">اختر نمط اللعب</h2>
          <button
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center bg-slate-800/80 hover:bg-slate-700 rounded-lg text-slate-200 transition-colors"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-4">
          {initialFocus === 'all' && (
            <div className="bg-[#0B142A] border border-cyan-400/30 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <Bot className="w-5 h-5 text-cyan-400 shrink-0" />
                  <div>
                    <div className="font-display text-base sm:text-lg font-bold text-white">VS COMPUTER · ضد الكمبيوتر</div>
                    <div className="text-xs text-slate-400">مباراة سريعة ضد ذكاء اصطناعي متوازن</div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {([
                  { id: 'easy', label: 'سهل · Easy' },
                  { id: 'medium', label: 'متوسط · Medium' },
                  { id: 'hard', label: 'صعب · Hard' },
                ] as const).map((d) => (
                  <button
                    key={d.id}
                    onClick={() => setDifficulty(d.id)}
                    className={`min-h-[42px] py-2 px-2 sm:px-3 rounded-lg text-[11px] sm:text-xs font-bold border transition-colors whitespace-nowrap ${
                      difficulty === d.id
                        ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300'
                        : 'bg-[#060B18] border-white/10 text-slate-300 hover:border-white/25'
                    }`}
                  >
                    {d.label}
                  </button>
                ))}
              </div>

              <button
                onClick={() => onStartVsAi(difficulty)}
                className="w-full min-h-[44px] py-2.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-sm transition-colors whitespace-nowrap"
              >
                بدء المباراة الآن
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
            <button
              onClick={onStartLocal2P}
              className="bg-[#0B142A] hover:bg-[#111E3D] border border-fuchsia-400/30 rounded-xl p-4 text-right transition-colors space-y-2"
            >
              <Users className="w-6 h-6 text-fuchsia-400" />
              <div className="font-display text-base sm:text-lg font-bold text-white">LOCAL MULTIPLAYER</div>
              <div className="text-xs text-slate-300">لاعبان على نفس الجهاز</div>
              <div className="text-[11px] text-slate-400">
                دعم كامل للمس المتعدد على كل نصف ملعب أو WASD ضد الأسهم
              </div>
            </button>

            <button
              onClick={onOpenOnline}
              className="bg-[#0B142A] hover:bg-[#111E3D] border border-cyan-400/30 rounded-xl p-4 text-right transition-colors space-y-2"
            >
              <Globe className="w-6 h-6 text-cyan-400" />
              <div className="font-display text-base sm:text-lg font-bold text-white">ONLINE MULTIPLAYER</div>
              <div className="text-xs text-slate-300">اللعب مع صديق عبر الإنترنت</div>
              <div className="text-[11px] text-slate-400">
                أنشئ غرفة وشارك الكود مع صديقك لمنافسة مباشرة ومتزامنة
              </div>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
