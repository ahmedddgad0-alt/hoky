import React from 'react';
import { Camera, Monitor, Settings, Volume2, VolumeX, X } from 'lucide-react';
import { HockeySettings } from '../types/hockey';

interface SettingsModalProps {
  settings: HockeySettings;
  onChange: (patch: Partial<HockeySettings>) => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  onChange,
  onClose,
}) => {
  return (
    <div dir="rtl" className="fixed inset-0 z-40 bg-[#040712]/85 flex items-center justify-center p-3 sm:p-4">
      <div className="bg-[#070D1D] border border-cyan-400/30 rounded-2xl max-w-xl w-full max-h-[92dvh] overflow-y-auto p-4 sm:p-6 space-y-4 sm:space-y-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2.5">
            <Settings className="w-5 h-5 text-cyan-400" />
            <h2 className="font-display text-lg sm:text-2xl font-bold text-white">الإعدادات — SETTINGS</h2>
          </div>
          <button
            onClick={onClose}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center bg-slate-800 hover:bg-slate-700 rounded-lg text-slate-200"
            aria-label="إغلاق"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Graphics Quality */}
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-300">
            <Monitor className="w-4 h-4 text-cyan-400" />
            <span>جودة الرسوميات والأداء</span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {([
              { id: 'low', label: 'منخفضة · Low' },
              { id: 'medium', label: 'متوسطة · Medium' },
              { id: 'high', label: 'عالية · High' },
            ] as const).map((q) => (
              <button
                key={q.id}
                onClick={() => onChange({ graphicsQuality: q.id })}
                className={`py-2 px-3 rounded-lg border text-xs font-bold ${
                  settings.graphicsQuality === q.id
                    ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300'
                    : 'bg-[#0B142A] border-white/10 text-slate-300'
                }`}
              >
                {q.label}
              </button>
            ))}
          </div>
        </div>

        {/* Camera Angle */}
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-300">
            <Camera className="w-4 h-4 text-fuchsia-400" />
            <span>زاوية الكاميرا</span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {([
              { id: 'broadcast', label: 'مائلة متوازنة' },
              { id: 'angled', label: 'ثلاثية الأبعاد' },
              { id: 'top_down', label: 'علوية تنافسية' },
            ] as const).map((cam) => (
              <button
                key={cam.id}
                onClick={() => onChange({ cameraAngle: cam.id })}
                className={`py-2 px-3 rounded-lg border text-xs font-bold ${
                  settings.cameraAngle === cam.id
                    ? 'bg-fuchsia-500/20 border-fuchsia-400 text-fuchsia-300'
                    : 'bg-[#0B142A] border-white/10 text-slate-300'
                }`}
              >
                {cam.label}
              </button>
            ))}
          </div>
        </div>

        {/* Match Rules */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <div className="text-xs font-bold text-slate-300">نقاط الفوز</div>
            <div className="grid grid-cols-3 gap-2">
              {([5, 7, 10] as const).map((pts) => (
                <button
                  key={pts}
                  onClick={() => onChange({ targetScore: pts })}
                  className={`py-2 rounded-lg border font-mono-tabular text-xs font-bold ${
                    settings.targetScore === pts
                      ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300'
                      : 'bg-[#0B142A] border-white/10 text-slate-300'
                  }`}
                >
                  {pts}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-bold text-slate-300">مؤقت المباراة</div>
            <div className="grid grid-cols-4 gap-1.5">
              {([
                { v: 0, label: 'بلا' },
                { v: 90, label: '90ث' },
                { v: 120, label: '2د' },
                { v: 180, label: '3د' },
              ] as const).map((tm) => (
                <button
                  key={tm.v}
                  onClick={() => onChange({ matchTimerSeconds: tm.v })}
                  className={`py-2 rounded-lg border text-xs font-bold ${
                    settings.matchTimerSeconds === tm.v
                      ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300'
                      : 'bg-[#0B142A] border-white/10 text-slate-300'
                  }`}
                >
                  {tm.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Sound & Music */}
        <div className="space-y-3 border-t border-white/10 pt-4">
          <div className="flex items-center justify-between gap-4">
            <button
              onClick={() => onChange({ soundEnabled: !settings.soundEnabled })}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg border text-xs font-bold ${
                settings.soundEnabled
                  ? 'bg-cyan-500/20 border-cyan-400 text-cyan-300'
                  : 'bg-[#0B142A] border-white/10 text-slate-400'
              }`}
            >
              {settings.soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              <span>المؤثرات الصوتية</span>
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.sfxVolume}
              onChange={(e) => onChange({ sfxVolume: Number(e.target.value) })}
              className="flex-1 accent-cyan-400"
            />
          </div>

          <div className="flex items-center justify-between gap-4">
            <button
              onClick={() => onChange({ musicEnabled: !settings.musicEnabled })}
              className={`flex items-center gap-2 px-4 py-2 rounded-lg border text-xs font-bold ${
                settings.musicEnabled
                  ? 'bg-fuchsia-500/20 border-fuchsia-400 text-fuchsia-300'
                  : 'bg-[#0B142A] border-white/10 text-slate-400'
              }`}
            >
              {settings.musicEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              <span>الموسيقى الخلفية</span>
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.musicVolume}
              onChange={(e) => onChange({ musicVolume: Number(e.target.value) })}
              className="flex-1 accent-fuchsia-400"
            />
          </div>
        </div>
      </div>
    </div>
  );
};
