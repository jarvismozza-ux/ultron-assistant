import React from 'react';
import { Mic } from 'lucide-react';

interface OrbViewProps {
  isThinking: boolean;
  isListening: boolean;
  isSpeaking: boolean;
  isGptCallActive?: boolean;
  ollamaOnline: boolean;
  onExpand: () => void;
  onQuickVoice: () => void;
}

export const OrbView: React.FC<OrbViewProps> = ({
  isThinking,
  isListening,
  isSpeaking,
  isGptCallActive = false,
  ollamaOnline,
  onExpand,
  onQuickVoice,
}) => {
  const ringColor = isGptCallActive
    ? 'border-emerald-400/90'
    : isListening
      ? 'border-cyan-300/90'
      : isThinking
        ? 'border-violet-400/85'
        : 'border-sky-400/70';

  return (
    <div className="w-full h-full flex items-center justify-center drag-region relative orb-scene">
      {/* 3D Floating Container */}
      <div
        className={`relative w-24 h-24 rounded-full flex items-center justify-center orb-3d-space animate-float-3d transition-all duration-300 ${
          isGptCallActive
            ? 'drop-shadow-[0_0_22px_rgba(16,185,129,0.8)]'
            : isListening
              ? 'drop-shadow-[0_0_22px_rgba(34,211,238,0.85)]'
              : isThinking
                ? 'drop-shadow-[0_0_22px_rgba(167,139,250,0.8)]'
                : isSpeaking
                  ? 'drop-shadow-[0_0_24px_rgba(56,189,248,0.85)]'
                  : 'drop-shadow-[0_10px_18px_rgba(14,165,233,0.45)]'
        }`}
      >
        {/* 3D Tilted Gyroscope Ring 1 */}
        <div
          className={`absolute inset-0 rounded-full border-2 ${ringColor} animate-orbit-1 pointer-events-none`}
          style={{ boxShadow: '0 0 12px rgba(56,189,248,0.45)' }}
        />

        {/* 3D Tilted Gyroscope Ring 2 */}
        <div
          className={`absolute inset-1 rounded-full border border-dashed ${
            isGptCallActive
              ? 'border-emerald-200/80'
              : isListening
                ? 'border-cyan-200/80'
                : 'border-indigo-300/60'
          } animate-orbit-2 pointer-events-none`}
        />

        {/* 3D Tilted Gyroscope Ring 3 */}
        <div
          className="absolute inset-1.5 rounded-full border border-sky-300/40 animate-orbit-3 pointer-events-none"
        />

        {/* 3D Glassmorphic Sphere Core */}
        <button
          onClick={onExpand}
          title={
            isGptCallActive
              ? 'Mode Telpon ChatGPT Aktif (klik untuk buka HUD / Matikan)'
              : 'Klik untuk buka ULTRON (Alt+U)'
          }
          className="no-drag relative w-16 h-16 rounded-full flex flex-col items-center justify-center cursor-pointer hover:scale-110 active:scale-95 transition-transform overflow-hidden border border-sky-300/50"
          style={{
            background:
              'radial-gradient(circle at 32% 28%, rgba(186,230,253,0.35) 0%, rgba(14,165,233,0.22) 25%, rgba(15,23,42,0.92) 68%, rgba(2,6,23,0.98) 100%)',
            boxShadow:
              'inset -6px -8px 16px rgba(2,6,23,0.9), inset 4px 4px 10px rgba(186,230,253,0.35), 0 0 22px rgba(56,189,248,0.45)',
          }}
        >
          {/* Glossy 3D Specular Highlight */}
          <div
            className="absolute top-1.5 left-2.5 w-5 h-2.5 rounded-full bg-white/45 blur-[1px] -rotate-25 pointer-events-none"
          />

          {/* Inner Glowing Core */}
          <div
            className={`w-5 h-5 rounded-full transition-all ${
              isGptCallActive
                ? 'bg-emerald-400 shadow-[0_0_18px_#34d399] animate-pulse'
                : isListening
                  ? 'bg-cyan-300 shadow-[0_0_18px_#22d3ee] animate-ping'
                  : isThinking
                    ? 'bg-violet-400 shadow-[0_0_18px_#a78bfa] animate-pulse'
                    : isSpeaking
                      ? 'bg-sky-300 shadow-[0_0_20px_#38bdf8] animate-pulse'
                      : 'bg-gradient-to-tr from-sky-500 via-cyan-300 to-white shadow-[0_0_14px_rgba(56,189,248,0.9)]'
            }`}
          />
          <span className="mt-1 text-[7.5px] font-bold tracking-[0.22em] text-sky-100 drop-shadow">
            {isGptCallActive ? 'GPT CALL' : 'ULTRON'}
          </span>

          {/* Status LED */}
          <span
            className={`absolute top-2 right-2 w-2 h-2 rounded-full border border-slate-950 ${
              isGptCallActive
                ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
                : ollamaOnline
                  ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
                  : 'bg-slate-500'
            }`}
          />
        </button>

        {/* 3D Floating Voice Button */}
        <button
          onClick={(e) => {
            e.stopPropagation();
            onQuickVoice();
          }}
          title="Perintah Suara Cepat"
          className={`no-drag absolute -bottom-0.5 -right-0.5 w-7 h-7 rounded-full border flex items-center justify-center shadow-[0_4px_12px_rgba(0,0,0,0.6)] transition-all cursor-pointer ${
            isListening
              ? 'bg-cyan-400 border-cyan-200 text-slate-950 animate-pulse'
              : 'bg-slate-900/95 border-sky-400/60 text-sky-300 hover:bg-sky-500 hover:text-white hover:scale-110'
          }`}
        >
          <Mic className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
