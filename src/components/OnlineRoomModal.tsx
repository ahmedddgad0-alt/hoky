import React, { useState } from 'react';
import { Check, Copy, Globe, KeyRound, PlusCircle, X } from 'lucide-react';
import { OnlineRoomSnapshot } from '../types/hockey';

interface OnlineRoomModalProps {
  room: OnlineRoomSnapshot | null;
  errorMsg: string | null;
  connecting: boolean;
  onCreateRoom: () => void;
  onJoinRoom: (code: string) => void;
  onLeaveRoom: () => void;
  onClose: () => void;
}

export const OnlineRoomModal: React.FC<OnlineRoomModalProps> = ({
  room,
  errorMsg,
  connecting,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onClose,
}) => {
  const [joinCode, setJoinCode] = useState('');
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    if (!room?.roomCode) return;
    navigator.clipboard?.writeText(room.roomCode).catch(() => {});
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div dir="rtl" className="fixed inset-0 z-40 bg-[#040712]/85 flex items-center justify-center p-3 sm:p-4">
      <div className="bg-[#070D1D] border border-cyan-400/35 rounded-2xl max-w-md w-full max-h-[92dvh] overflow-y-auto p-4 sm:p-6 space-y-4 sm:space-y-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <Globe className="w-5 h-5 text-cyan-400" />
            <h2 className="font-display text-lg sm:text-xl font-bold text-white">اللعب عبر الإنترنت</h2>
          </div>
          <button
            onClick={() => {
              onLeaveRoom();
              onClose();
            }}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center bg-slate-800 hover:bg-slate-700 rounded-lg text-slate-200"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {errorMsg && (
          <div className="bg-rose-950/80 border border-rose-400/40 rounded-lg px-3.5 py-2.5 text-xs text-rose-200">
            {errorMsg}
          </div>
        )}

        {!room ? (
          <div className="space-y-4">
            <p className="text-[11px] text-slate-400 leading-relaxed">
              يعمل تلقائياً عبر خادم اللعب أو الاتصال المباشر P2P حتى عند الاستضافة على GitHub Pages و Firebase.
            </p>
            <button
              onClick={onCreateRoom}
              disabled={connecting}
              className="w-full min-h-[46px] flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-slate-950 font-bold text-sm transition-colors whitespace-nowrap"
            >
              <PlusCircle className="w-4 h-4" />
              <span>{connecting ? 'جاري إنشاء الغرفة...' : 'إنشاء غرفة جديدة'}</span>
            </button>

            <div className="border-t border-white/10 pt-4 space-y-2.5">
              <label className="block text-xs text-slate-300 font-semibold">
                أو أدخل كود الغرفة للانضمام
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={8}
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="مثال: A7K9P2"
                  className="flex-1 min-w-0 min-h-[44px] bg-[#040712] border border-white/15 rounded-lg px-3 py-2 text-sm font-mono-tabular text-white tracking-widest uppercase focus:outline-none focus:border-cyan-400"
                />
                <button
                  onClick={() => joinCode.trim().length >= 4 && onJoinRoom(joinCode.trim())}
                  disabled={connecting || joinCode.trim().length < 4}
                  className="min-h-[44px] flex items-center gap-1.5 px-4 py-2 rounded-lg bg-fuchsia-600 hover:bg-fuchsia-500 disabled:opacity-40 text-white text-xs font-bold whitespace-nowrap"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>انضمام</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-4 text-center">
            <div className="text-xs text-slate-300">
              أنت اللاعب {room.playerRole === 1 ? 'الأول (السماوي)' : 'الثاني (البنفسجي)'}
            </div>

            <div className="bg-[#040712] border border-cyan-400/35 rounded-xl p-4 space-y-2">
              <div className="text-[11px] text-slate-400">شارك هذا الكود مع صديقك</div>
              <div className="flex items-center justify-center gap-3">
                <span className="font-mono-tabular text-2xl sm:text-3xl font-bold tracking-[0.22em] text-cyan-300">
                  {room.roomCode}
                </span>
                <button
                  onClick={handleCopy}
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200"
                  title="نسخ الكود"
                >
                  {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                </button>
              </div>
              <div className="text-[11px] text-cyan-300/75">
                {room.transportMode === 'p2p'
                  ? 'اتصال مباشر P2P — يعمل على GitHub Pages و Firebase'
                  : 'متصل عبر خادم الغرف السريع'}
              </div>
            </div>

            <div className="text-sm text-amber-300 font-semibold">
              {room.opponentConnected
                ? 'تم اتصال الصديق! تبدأ المباراة الآن...'
                : 'في انتظار انضمام صديقك إلى الغرفة...'}
            </div>

            <button
              onClick={onLeaveRoom}
              className="min-h-[44px] px-5 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200"
            >
              إلغاء ومغادرة الغرفة
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
