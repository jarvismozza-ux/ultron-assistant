import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Clipboard,
  Cpu,
  HelpCircle,
  Mic,
  MicOff,
  Minimize2,
  Music,
  PhoneCall,
  Pin,
  PinOff,
  RefreshCw,
  Send,
  Settings,
  Terminal,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import type { ChatMessage, ToolEvent, UltronSettings } from '../types';

interface HudPanelProps {
  messages: ChatMessage[];
  settings: UltronSettings;
  ollamaOnline: boolean;
  ollamaModels: string[];
  isThinking: boolean;
  streamingText: string;
  liveToolEvents: ToolEvent[];
  isListening: boolean;
  isTranscribing: boolean;
  isSpeaking: boolean;
  interimTranscript: string;
  voiceError: string | null;
  onUpdateSettings: (patch: Partial<UltronSettings>) => void;
  onRefreshOllama: () => void;
  onSendMessage: (text: string) => void;
  onToggleVoice: () => void;
  onStopSpeaking: () => void;
  onCollapseToOrb: () => void;
  onHideWindow: () => void;
  onClearChat: () => void;
}

export const HudPanel: React.FC<HudPanelProps> = ({
  messages,
  settings,
  ollamaOnline,
  ollamaModels,
  isThinking,
  streamingText,
  liveToolEvents,
  isListening,
  isTranscribing,
  isSpeaking,
  interimTranscript,
  voiceError,
  onUpdateSettings,
  onRefreshOllama,
  onSendMessage,
  onToggleVoice,
  onStopSpeaking,
  onCollapseToOrb,
  onHideWindow,
  onClearChat,
}) => {
  const [input, setInput] = useState('');
  const [showSettings, setShowSettings] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isThinking, streamingText, liveToolEvents]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim()) return;
    onSendMessage(input.trim());
    setInput('');
  };

  return (
    <div className="w-full h-full rounded-2xl bg-zinc-950/92 backdrop-blur-xl border border-red-500/40 shadow-[0_0_35px_rgba(220,38,38,0.25)] flex flex-col overflow-hidden text-zinc-100">
      {/* Header (Draggable) */}
      <div className="drag-region px-3.5 py-2.5 bg-gradient-to-r from-red-950/80 via-zinc-900/90 to-zinc-950 border-b border-red-500/25 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="relative w-7 h-7 rounded-full bg-red-950 border border-red-500/70 flex items-center justify-center">
            <div
              className={`w-2.5 h-2.5 rounded-full ${
                isThinking
                  ? 'bg-amber-400 animate-ping'
                  : 'bg-red-500 shadow-[0_0_8px_#ef4444]'
              }`}
            />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold tracking-[0.2em] text-red-100">ULTRON</span>
              <span className="text-[9px] px-1.5 py-0.5 rounded-full font-medium bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                {settings.enableLocalAiChat && ollamaOnline ? 'HYBRID LOKAL' : 'BOT SIAP'}
              </span>
            </div>
            <p className="text-[10px] text-zinc-400 truncate max-w-[180px]">
              {settings.enableLocalAiChat && ollamaOnline
                ? `Bot Cepat + ${settings.ollamaModel}`
                : 'Bot Cepat • Kontrol PC & Suara'}
            </p>
          </div>
        </div>

        <div className="no-drag flex items-center gap-1">
          {isSpeaking && (
            <button
              onClick={onStopSpeaking}
              title="Hentikan Suara"
              className="p-1.5 rounded-lg bg-red-500/20 text-red-300 hover:bg-red-500/30 transition-colors"
            >
              <VolumeX className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            onClick={() => onUpdateSettings({ alwaysOnTop: !settings.alwaysOnTop })}
            title={settings.alwaysOnTop ? 'Always on Top: Aktif' : 'Always on Top: Nonaktif'}
            className={`p-1.5 rounded-lg transition-colors ${
              settings.alwaysOnTop
                ? 'text-red-400 bg-red-500/15'
                : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800'
            }`}
          >
            {settings.alwaysOnTop ? <Pin className="w-3.5 h-3.5" /> : <PinOff className="w-3.5 h-3.5" />}
          </button>
          <button
            onClick={() => setShowSettings((s) => !s)}
            title="Pengaturan ULTRON"
            className={`p-1.5 rounded-lg transition-colors ${
              showSettings
                ? 'text-red-400 bg-red-500/15'
                : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800'
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onCollapseToOrb}
            title="Perkecil ke Floating Orb"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800 transition-colors"
          >
            <Minimize2 className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onHideWindow}
            title="Sembunyikan ke Tray (Alt+U untuk buka)"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-red-400 hover:bg-zinc-800 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Collapsible Settings Drawer */}
      {showSettings && (
        <div className="p-3 bg-zinc-900/95 border-b border-red-500/20 space-y-2.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-red-300">Pengaturan ULTRON</span>
            <button
              onClick={onClearChat}
              className="text-[10px] text-zinc-400 hover:text-red-400 underline"
            >
              Reset Chat
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.enableLocalAiChat}
                onChange={(e) => onUpdateSettings({ enableLocalAiChat: e.target.checked })}
                className="accent-red-500"
              />
              <span>Ngobrol Bebas (Ollama Lokal)</span>
            </label>

            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.ttsEnabled}
                onChange={(e) => onUpdateSettings({ ttsEnabled: e.target.checked })}
                className="accent-red-500"
              />
              <span>Suara TTS</span>
            </label>

            <select
              value={settings.voiceLang}
              onChange={(e) =>
                onUpdateSettings({ voiceLang: e.target.value as 'id-ID' | 'en-US' })
              }
              className="ml-auto bg-zinc-950 border border-zinc-700 rounded px-1.5 py-0.5 text-[11px]"
            >
              <option value="id-ID">Bahasa: ID</option>
              <option value="en-US">Language: EN</option>
            </select>
          </div>

          {settings.enableLocalAiChat && (
            <div className="grid grid-cols-1 gap-1.5 pt-1 border-t border-zinc-800">
              <div className="flex items-center justify-between text-[10px] text-zinc-400">
                <span>Model Ngobrol Lokal (Tanpa Tool/Vision)</span>
                <span className={ollamaOnline ? 'text-emerald-400' : 'text-amber-400'}>
                  {ollamaOnline ? '● Ollama Nyala' : '○ Ollama Mati'}
                </span>
              </div>
              <div className="flex gap-1.5">
                <select
                  value={settings.ollamaModel}
                  onChange={(e) => onUpdateSettings({ ollamaModel: e.target.value })}
                  className="flex-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1 text-xs focus:outline-none focus:border-red-500"
                >
                  {ollamaModels.length === 0 ? (
                    <option value={settings.ollamaModel}>
                      {settings.ollamaModel || 'qwen2.5:3b'}
                    </option>
                  ) : (
                    ollamaModels.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))
                  )}
                </select>
                <button
                  type="button"
                  onClick={onRefreshOllama}
                  title="Cek model Ollama"
                  className="px-2 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Quick Action Chips */}
      <div className="px-3 py-2 border-b border-zinc-800/80 flex items-center gap-1.5 overflow-x-auto">
        <button
          onClick={() => onSendMessage('Telepon ChatGPT')}
          disabled={isThinking}
          className="shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-[11px] text-emerald-300 transition-colors"
        >
          <PhoneCall className="w-3 h-3" />
          <span>Call GPT</span>
        </button>
        <button
          onClick={() => onSendMessage('Putar lagu santai')}
          disabled={isThinking}
          className="shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-full bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 text-[11px] text-zinc-300 transition-colors"
        >
          <Music className="w-3 h-3 text-red-400" />
          <span>Putar Musik</span>
        </button>
        <button
          onClick={() => onSendMessage('Cek status PC')}
          disabled={isThinking}
          className="shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-full bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 text-[11px] text-zinc-300 transition-colors"
        >
          <Cpu className="w-3 h-3 text-amber-400" />
          <span>Status PC</span>
        </button>
        <button
          onClick={() => onSendMessage('Baca clipboard')}
          disabled={isThinking}
          className="shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-full bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 text-[11px] text-zinc-300 transition-colors"
        >
          <Clipboard className="w-3 h-3 text-cyan-400" />
          <span>Clipboard</span>
        </button>
        <button
          onClick={() => onSendMessage('skill')}
          disabled={isThinking}
          className="shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-full bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 text-[11px] text-zinc-300 transition-colors"
        >
          <HelpCircle className="w-3 h-3 text-red-300" />
          <span>Skill</span>
        </button>
      </div>

      {/* Chat Messages Area */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
        {messages.length === 0 && (
          <div className="h-full flex flex-col items-center justify-center text-center px-4">
            <div className="w-14 h-14 rounded-full bg-red-950/60 border border-red-500/40 flex items-center justify-center mb-3 shadow-[0_0_24px_rgba(239,68,68,0.2)]">
              <Zap className="w-6 h-6 text-red-400" />
            </div>
            <h3 className="text-sm font-semibold text-zinc-100">ULTRON Siap Bos!</h3>
            <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
              Bisa ngobrol bebas atau langsung kasih perintah PC: <br />
              <span className="text-red-300">"Lagi pengen dengerin lagu nih"</span>,{' '}
              <span className="text-red-300">"Bukain Chrome"</span>,{' '}
              <span className="text-emerald-300">"Telepon ChatGPT"</span>.
            </p>
          </div>
        )}

        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                msg.role === 'user'
                  ? 'bg-red-600/90 text-white rounded-br-sm'
                  : 'bg-zinc-900/95 border border-zinc-800 text-zinc-100 rounded-bl-sm'
              }`}
            >
              {msg.tools && msg.tools.length > 0 && (
                <div className="mb-2 space-y-1">
                  {msg.tools.map((t, idx) => (
                    <div
                      key={idx}
                      className="flex items-start gap-1.5 px-2 py-1 rounded-lg bg-zinc-950/80 border border-red-500/20 text-[10px] text-zinc-300"
                    >
                      <Terminal className="w-3 h-3 text-red-400 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <span className="font-mono text-red-300">{t.name}</span>
                        {Object.keys(t.args).length > 0 && (
                          <span className="text-zinc-500 ml-1 truncate">
                            ({JSON.stringify(t.args)})
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="whitespace-pre-wrap break-words">{msg.content}</div>
            </div>
            <span className="text-[9px] text-zinc-500 mt-1 px-1">{msg.timestamp}</span>
          </div>
        ))}

        {isThinking && (
          <div className="flex flex-col items-start gap-1.5">
            {liveToolEvents.map((t, idx) => (
              <div
                key={idx}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-red-950/40 border border-red-500/30 text-[11px] text-red-200"
              >
                <Activity className="w-3 h-3 text-amber-400 animate-pulse" />
                <span>Menjalankan {t.name}...</span>
              </div>
            ))}
            <div className="max-w-[88%] px-3.5 py-2.5 rounded-2xl rounded-bl-sm bg-zinc-900 border border-zinc-800 text-xs text-zinc-100">
              {streamingText ? (
                <div className="whitespace-pre-wrap break-words">{streamingText}</div>
              ) : (
                <div className="flex items-center gap-2 text-zinc-400">
                  <span className="w-2 h-2 rounded-full bg-red-500 animate-ping" />
                  <span>ULTRON sedang membalas...</span>
                </div>
              )}
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
      </div>

      {/* Voice / Interim Status Bar */}
      {(isListening || isTranscribing || voiceError) && (
        <div
          className={`px-3.5 py-1.5 text-[11px] border-t flex items-center justify-between ${
            voiceError
              ? 'bg-red-950/70 border-red-500/40 text-red-200'
              : 'bg-cyan-950/60 border-cyan-500/30 text-cyan-200'
          }`}
        >
          <span className="truncate">
            {voiceError ||
              (interimTranscript
                ? `🎙️ ${interimTranscript}`
                : '🎙️ Merekam suara... klik mic lagi untuk kirim')}
          </span>
        </div>
      )}

      {/* Input Bar */}
      <form
        onSubmit={handleSubmit}
        className="p-2.5 bg-zinc-900/90 border-t border-red-500/20 flex items-center gap-1.5"
      >
        <button
          type="button"
          onClick={onToggleVoice}
          title={isListening ? 'Stop & kirim suara' : 'Bicara ke ULTRON'}
          className={`p-2 rounded-xl border transition-all ${
            isListening
              ? 'bg-cyan-500 border-cyan-300 text-black animate-pulse'
              : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-red-400'
          }`}
        >
          {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
        </button>

        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ngobrol atau kasih perintah ke ULTRON..."
          className="flex-1 bg-zinc-950 border border-zinc-800 rounded-xl px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-red-500/70"
        />

        <button
          type="button"
          onClick={() => onUpdateSettings({ ttsEnabled: !settings.ttsEnabled })}
          title={settings.ttsEnabled ? 'Suara aktif' : 'Suara dibisukan'}
          className="p-2 rounded-xl bg-zinc-950 border border-zinc-800 text-zinc-400 hover:text-zinc-200"
        >
          {settings.ttsEnabled ? (
            <Volume2 className="w-4 h-4 text-red-400" />
          ) : (
            <VolumeX className="w-4 h-4" />
          )}
        </button>

        <button
          type="submit"
          disabled={isThinking || !input.trim()}
          className="p-2 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-40 text-white transition-colors"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
};
