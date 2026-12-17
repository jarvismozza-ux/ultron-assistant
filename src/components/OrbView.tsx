import React from 'react';
import { Mic } from 'lucide-react';

interface OrbViewProps {
  isThinking: boolean;
  isListening: boolean;
  isSpeaking: boolean;
  ollamaOnline: boolean;
  onExpand: () => void;
  onQuickVoice: () => void;
}

export const OrbView: React.FC<OrbViewProps> = ({
  isThinking,
  isListening,
  isSpeaking,
  ollamaOnline,
  onExpand,
  onQuickVoice,
}) => {
  return (
    <div className="w-full h-full flex items-center justify-center drag-region relative">
      {/* Outer glowing aura */}
      <div
        className={`relative w-24 h-24 rounded-full flex items-center justify-center transition-all duration-300 ${
          isListening
            ? 'shadow-[0_0_28px_rgba(34,211,238,0.75)]'
            : isThinking || isSpeaking
              ? 'shadow-[0_0_32px_rgba(239,68,68,0.85)]'
              : 'shadow-[0_0_20px_rgba(220,38,38,0.55)]'
        }`}
      >
        {/* Rotating outer HUD ring */}
        <div
          className={`absolute inset-0 rounded-full border-2 border-dashed ${
            isListening
              ? 'border-cyan-400/80 animate-spin'
              : 'border-red-500/70 animate-spin-slow'
          }`}
        />

        {/* Counter-rotating inner ring */}
        <div
          className={`absolute inset-2 rounded-full border ${
            isListening ? 'border-cyan-300/60' : 'border-orange-500/50'
          } animate-spin-reverse`}
        />

        {/* Clickable Core */}
        <button
          onClick={onExpand}
          title="Klik untuk buka ULTRON HUD (Alt+U)"
          className="no-drag relative w-16 h-16 rounded-full bg-gradient-to-br from-zinc-900 via-red-950 to-black border border-red-500/80 flex flex-col items-center justify-center cursor-pointer hover:scale-105 active:scale-95 transition-transform"
        >
          {/* Inner core eye */}
          <div
            className={`w-6 h-6 rounded-full transition-all ${
              isListening
                ? 'bg-cyan-400 shadow-[0_0_16px_#22d3ee] animate-ping'
                : isThinking
                  ? 'bg-amber-400 shadow-[0_0_16px_#fbbf24] animate-pulse'
                  : isSpeaking
                    ? 'bg-red-400 shadow-[0_0_18px_#f87171] animate-pulse'
                    : 'bg-red-600 shadow-[0_0_12px_#dc2626]'
            }`}
          />
          <span className="mt-1 text-[8px] font-bold tracking-[0.2em] text-red-200/90">
            ULTRON
          </span>

          {/* Online/Offline dot */}
          <span
            className={`absolute top-1.5 right-1.5 w-2 h-2 rounded-full border border-black ${
              ollamaOnline ? 'bg-emerald-400' : 'bg-zinc-500'
            }`}
          />
        </button>

        {/* Quick Voice Button on Orb */}
        <button
          onClick={(e) => {
            e.stopPropagation();
            onQuickVoice();
          }}
          title="Perintah Suara Cepat"
          className={`no-drag absolute -bottom-1 -right-1 w-7 h-7 rounded-full border flex items-center justify-center shadow-lg transition-colors cursor-pointer ${
            isListening
              ? 'bg-cyan-500 border-cyan-300 text-black animate-pulse'
              : 'bg-zinc-900/95 border-red-500/60 text-red-400 hover:bg-red-600 hover:text-white'
          }`}
        >
          <Mic className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
