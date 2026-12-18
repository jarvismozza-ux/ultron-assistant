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
      {/* Outer luminous aura */}
      <div
        className={`relative w-24 h-24 rounded-full flex items-center justify-center transition-all duration-300 ${
          isListening
            ? 'shadow-[0_0_30px_rgba(34,211,238,0.75)]'
            : isThinking
              ? 'shadow-[0_0_30px_rgba(167,139,250,0.7)]'
              : isSpeaking
                ? 'shadow-[0_0_32px_rgba(56,189,248,0.8)]'
                : 'shadow-[0_0_24px_rgba(14,165,233,0.4)]'
        }`}
      >
        {/* Rotating outer arc-reactor ring */}
        <div
          className={`absolute inset-0 rounded-full border-2 border-dashed ${
            isListening
              ? 'border-cyan-300/90 animate-spin'
              : isThinking
                ? 'border-violet-400/80 animate-spin'
                : 'border-sky-400/60 animate-spin-slow'
          }`}
        />

        {/* Counter-rotating inner ring */}
        <div
          className={`absolute inset-2 rounded-full border ${
            isListening
              ? 'border-cyan-200/70'
              : isThinking
                ? 'border-indigo-300/60'
                : 'border-sky-300/35'
          } animate-spin-reverse`}
        />

        {/* Clickable Obsidian Glass Core */}
        <button
          onClick={onExpand}
          title="Klik untuk buka ULTRON (Alt+U)"
          className="no-drag relative w-16 h-16 rounded-full bg-gradient-to-br from-slate-800 via-slate-950 to-black border border-sky-400/50 backdrop-blur-xl flex flex-col items-center justify-center cursor-pointer hover:scale-105 hover:border-sky-300/80 active:scale-95 transition-all"
        >
          {/* Inner Arc-Reactor Core */}
          <div
            className={`w-6 h-6 rounded-full transition-all ${
              isListening
                ? 'bg-cyan-300 shadow-[0_0_18px_#22d3ee] animate-ping'
                : isThinking
                  ? 'bg-violet-400 shadow-[0_0_18px_#a78bfa] animate-pulse'
                  : isSpeaking
                    ? 'bg-sky-300 shadow-[0_0_20px_#38bdf8] animate-pulse'
                    : 'bg-gradient-to-tr from-sky-500 to-cyan-300 shadow-[0_0_14px_rgba(56,189,248,0.85)]'
            }`}
          />
          <span className="mt-1 text-[8px] font-semibold tracking-[0.22em] text-sky-100/90">
            ULTRON
          </span>

          {/* Status dot */}
          <span
            className={`absolute top-1.5 right-1.5 w-2 h-2 rounded-full border border-slate-950 ${
              ollamaOnline ? 'bg-emerald-400 shadow-[0_0_6px_#34d399]' : 'bg-slate-500'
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
          className={`no-drag absolute -bottom-1 -right-1 w-7 h-7 rounded-full border flex items-center justify-center shadow-lg transition-all cursor-pointer ${
            isListening
              ? 'bg-cyan-400 border-cyan-200 text-slate-950 animate-pulse'
              : 'bg-slate-900/95 border-sky-400/50 text-sky-300 hover:bg-sky-500 hover:text-white hover:border-sky-300'
          }`}
        >
          <Mic className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
