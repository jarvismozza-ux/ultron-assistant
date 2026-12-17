import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Clipboard,
  Cpu,
  Eye,
  Mic,
  MicOff,
  Minimize2,
  Music,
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
  models: string[];
  geminiModels: string[];
  isThinking: boolean;
  streamingText: string;
  liveToolEvents: ToolEvent[];
  isListening: boolean;
  isTranscribing: boolean;
  isSpeaking: boolean;
  interimTranscript: string;
  voiceError: string | null;
  attachScreen: boolean;
  liveScreen: boolean;
  onToggleAttachScreen: () => void;
  onToggleLiveScreen: () => void;
  onUpdateSettings: (patch: Partial<UltronSettings>) => void;
  onRefreshModels: () => void;
  onRefreshGeminiModels: () => void;
  onSendMessage: (text: string, forceAttachScreen?: boolean) => void;
  onAbortChat: () => void;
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
  models,
  geminiModels,
  isThinking,
  streamingText,
  liveToolEvents,
  isListening,
  isTranscribing,
  isSpeaking,
  interimTranscript,
  voiceError,
  attachScreen,
  liveScreen,
  onToggleAttachScreen,
  onToggleLiveScreen,
  onUpdateSettings,
  onRefreshModels,
  onRefreshGeminiModels,
  onSendMessage,
  onAbortChat,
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
  }, [messages, isThinking, liveToolEvents]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() && !attachScreen) return;
    onSendMessage(input.trim() || 'Tolong baca dan jelaskan apa yang ada di layar saya saat ini.');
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
                  : ollamaOnline
                    ? 'bg-red-500 shadow-[0_0_8px_#ef4444]'
                    : 'bg-zinc-500'
              }`}
            />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold tracking-[0.2em] text-red-100">ULTRON</span>
              <span
                className={`text-[9px] px-1.5 py-0.5 rounded-full font-medium ${
                  settings.provider === 'bot'
                    ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                    : settings.provider === 'openai'
                      ? settings.openaiApiKey
                        ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                        : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                      : settings.provider === 'gemini'
                        ? settings.geminiApiKey
                          ? 'bg-blue-500/15 text-blue-300 border border-blue-500/30'
                          : 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                        : ollamaOnline
                          ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                          : 'bg-red-500/15 text-red-400 border border-red-500/30'
                }`}
              >
                {settings.provider === 'bot'
                  ? 'BOT READY'
                  : settings.provider === 'openai'
                    ? settings.openaiApiKey
                      ? 'GPT READY'
                      : 'SET API KEY'
                    : settings.provider === 'gemini'
                      ? settings.geminiApiKey
                        ? 'GEMINI READY'
                        : 'SET API KEY'
                      : ollamaOnline
                        ? 'OLLAMA ON'
                        : 'OFFLINE'}
              </span>
            </div>
            <p className="text-[10px] text-zinc-400 truncate max-w-[160px]">
              {settings.provider === 'bot'
                ? 'Bot Cepat (Tanpa AI)'
                : settings.provider === 'openai'
                  ? settings.openaiModel
                  : settings.provider === 'gemini'
                    ? settings.geminiModel
                    : settings.model || 'Pilih model Ollama'}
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
            <span className="font-semibold text-red-300">Konfigurasi Otak AI & Kontrol</span>
            <button
              onClick={onClearChat}
              className="text-[10px] text-zinc-400 hover:text-red-400 underline"
            >
              Reset Chat
            </button>
          </div>

          {/* AI Provider Switcher */}
          <div className="grid grid-cols-4 gap-1 bg-zinc-950 p-1 rounded-xl border border-zinc-800">
            {(
              [
                { id: 'bot', label: 'Bot Cepat' },
                { id: 'ollama', label: 'Ollama' },
                { id: 'openai', label: 'GPT' },
                { id: 'gemini', label: 'Gemini' },
              ] as const
            ).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onUpdateSettings({ provider: p.id })}
                className={`py-1 px-1.5 rounded-lg text-[11px] font-medium transition-colors ${
                  settings.provider === p.id
                    ? 'bg-red-600 text-white shadow'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-2">
            {settings.provider === 'bot' && (
              <div className="p-2.5 rounded-xl bg-zinc-950 border border-emerald-500/25 text-[11px] text-zinc-300 leading-relaxed">
                <span className="text-emerald-400 font-semibold">Mode Bot Cepat (Tanpa AI):</span>{' '}
                Instan 0,1 detik, 0 API Key, 0 error AI! Coba:{' '}
                <span className="text-red-300">"putar lagu..."</span>,{' '}
                <span className="text-red-300">"cari file..."</span>,{' '}
                <span className="text-red-300">"telepon ChatGPT"</span>, atau{' '}
                <span className="text-red-300">"skill"</span>.
              </div>
            )}

            {settings.provider === 'ollama' && (
              <>
                <div>
                  <label className="text-[10px] text-zinc-400 block mb-1">Ollama URL</label>
                  <div className="flex gap-1.5">
                    <input
                      value={settings.baseUrl}
                      onChange={(e) => onUpdateSettings({ baseUrl: e.target.value })}
                      className="flex-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1 text-xs focus:outline-none focus:border-red-500"
                      placeholder="http://127.0.0.1:11434"
                    />
                    <button
                      onClick={onRefreshModels}
                      title="Refresh daftar model Ollama"
                      className="px-2 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[10px] text-zinc-400 block mb-1">Model Utama</label>
                    <select
                      value={settings.model}
                      onChange={(e) => onUpdateSettings({ model: e.target.value })}
                      className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1 text-xs focus:outline-none focus:border-red-500"
                    >
                      {models.length === 0 ? (
                        <option value={settings.model}>{settings.model || 'qwen2.5:7b'}</option>
                      ) : (
                        models.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] text-zinc-400 block mb-1">
                      Model Vision (Layar)
                    </label>
                    <select
                      value={settings.visionModel}
                      onChange={(e) => onUpdateSettings({ visionModel: e.target.value })}
                      className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1 text-xs focus:outline-none focus:border-red-500"
                    >
                      <option value="">Sama dengan model utama</option>
                      {models.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </>
            )}

            {settings.provider === 'openai' && (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[10px] text-zinc-400 block mb-1">OpenAI API Key</label>
                  <input
                    type="password"
                    value={settings.openaiApiKey}
                    onChange={(e) => onUpdateSettings({ openaiApiKey: e.target.value })}
                    className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1 text-xs focus:outline-none focus:border-red-500"
                    placeholder="sk-..."
                  />
                </div>
                <div>
                  <label className="text-[10px] text-zinc-400 block mb-1">Model GPT</label>
                  <select
                    value={settings.openaiModel}
                    onChange={(e) => onUpdateSettings({ openaiModel: e.target.value })}
                    className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1 text-xs focus:outline-none focus:border-red-500"
                  >
                    <option value="gpt-4o-mini">gpt-4o-mini (Cepat & Hemat)</option>
                    <option value="gpt-4o">gpt-4o (Pintar & Vision)</option>
                    <option value="gpt-4.1-mini">gpt-4.1-mini</option>
                    <option value="gpt-4.1">gpt-4.1</option>
                  </select>
                </div>
              </div>
            )}

            {settings.provider === 'gemini' && (
              <div className="space-y-2">
                <div>
                  <label className="text-[10px] text-zinc-400 block mb-1">Gemini API Key</label>
                  <div className="flex gap-1.5">
                    <input
                      type="password"
                      value={settings.geminiApiKey}
                      onChange={(e) => onUpdateSettings({ geminiApiKey: e.target.value })}
                      className="flex-1 bg-zinc-950 border border-zinc-700 rounded-lg px-2.5 py-1 text-xs focus:outline-none focus:border-red-500"
                      placeholder="AIza..."
                    />
                    <button
                      type="button"
                      onClick={onRefreshGeminiModels}
                      title="Ambil daftar model Gemini aktif dari API"
                      className="px-2 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                <div>
                  <label className="text-[10px] text-zinc-400 block mb-1">Model Gemini</label>
                  <select
                    value={settings.geminiModel}
                    onChange={(e) => onUpdateSettings({ geminiModel: e.target.value })}
                    className="w-full bg-zinc-950 border border-zinc-700 rounded-lg px-2 py-1 text-xs focus:outline-none focus:border-red-500"
                  >
                    {geminiModels.length > 0 ? (
                      geminiModels.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))
                    ) : (
                      <>
                        <option value="gemini-3.5-flash-lite">gemini-3.5-flash-lite (Cepat & Vision)</option>
                        <option value="gemini-3.8-flash">gemini-3.8-flash (Pintar & Vision)</option>
                        <option value="gemini-4-neon">gemini-4-neon (Cepat Gen-4)</option>
                        <option value="gemini-4-carbon">gemini-4-carbon (Terkuat Gen-4)</option>
                        <option value="gemini-2.5-flash-lite">gemini-2.5-flash-lite</option>
                      </>
                    )}
                  </select>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.enablePcControl}
                  onChange={(e) => onUpdateSettings({ enablePcControl: e.target.checked })}
                  className="accent-red-500"
                />
                <span>Kontrol Penuh PC</span>
              </label>

              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.ttsEnabled}
                  onChange={(e) => onUpdateSettings({ ttsEnabled: e.target.checked })}
                  className="accent-red-500"
                />
                <span>Suara ULTRON (TTS)</span>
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
          </div>
        </div>
      )}

      {/* Quick Action Chips */}
      <div className="px-3 py-2 border-b border-zinc-800/80 flex items-center gap-1.5 overflow-x-auto">
        <button
          onClick={() =>
            onSendMessage('Tolong lihat layar saya sekarang dan jelaskan apa yang sedang tampil.', true)
          }
          disabled={isThinking}
          className="shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-full bg-red-500/10 hover:bg-red-500/20 border border-red-500/30 text-[11px] text-red-300 transition-colors"
        >
          <Eye className="w-3 h-3" />
          <span>Baca Layar</span>
        </button>
        <button
          onClick={onToggleLiveScreen}
          title="Jika aktif, ULTRON otomatis melihat layar kamu di setiap chat/suara"
          className={`shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] transition-colors ${
            liveScreen
              ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300 shadow-[0_0_10px_rgba(16,185,129,0.25)]'
              : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-700/80 text-zinc-400'
          }`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              liveScreen ? 'bg-emerald-400 animate-ping' : 'bg-zinc-500'
            }`}
          />
          <span>Live Layar</span>
        </button>
        <button
          onClick={() => onSendMessage('Putarkan lagu santai di YouTube')}
          disabled={isThinking}
          className="shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-full bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 text-[11px] text-zinc-300 transition-colors"
        >
          <Music className="w-3 h-3 text-red-400" />
          <span>Putar Musik</span>
        </button>
        <button
          onClick={() => onSendMessage('Cek status CPU, RAM, dan aplikasi yang sedang terbuka')}
          disabled={isThinking}
          className="shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-full bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 text-[11px] text-zinc-300 transition-colors"
        >
          <Cpu className="w-3 h-3 text-amber-400" />
          <span>Status PC</span>
        </button>
        <button
          onClick={() => onSendMessage('Baca isi clipboard saya sekarang')}
          disabled={isThinking}
          className="shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-full bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 text-[11px] text-zinc-300 transition-colors"
        >
          <Clipboard className="w-3 h-3 text-cyan-400" />
          <span>Clipboard</span>
        </button>
      </div>

      {/* Chat Messages Area */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
        {messages.length === 0 && (
          <div className="h-full flex flex-col items-center justify-center text-center px-4">
            <div className="w-14 h-14 rounded-full bg-red-950/60 border border-red-500/40 flex items-center justify-center mb-3 shadow-[0_0_24px_rgba(239,68,68,0.2)]">
              <Zap className="w-6 h-6 text-red-400" />
            </div>
            <h3 className="text-sm font-semibold text-zinc-100">ULTRON Siap Melayani</h3>
            <p className="text-xs text-zinc-400 mt-1 leading-relaxed">
              Bicara lewat mic atau ketik perintah. Coba: <br />
              <span className="text-red-300">"Putar lagu Coldplay"</span>,{' '}
              <span className="text-red-300">"Buka Chrome"</span>, atau{' '}
              <span className="text-red-300">"Baca layar pencarian ku"</span>.
            </p>
            {!ollamaOnline && (
              <div className="mt-3 p-2.5 rounded-xl bg-red-950/50 border border-red-500/30 text-[11px] text-red-200">
                Ollama belum terdeteksi di <code className="text-red-300">{settings.baseUrl}</code>.
                Jalankan <code className="text-red-300">ollama serve</code> di PC Windows kamu.
              </div>
            )}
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
              {msg.imagePreview && (
                <img
                  src={`data:image/jpeg;base64,${msg.imagePreview}`}
                  alt="Screen Capture"
                  className="rounded-lg mb-2 border border-red-500/30 max-h-32 object-cover"
                />
              )}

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
                        <span className="text-zinc-500 ml-1 truncate">
                          ({JSON.stringify(t.args)})
                        </span>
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
                  <span>ULTRON sedang memproses...</span>
                </div>
              )}
              <button
                type="button"
                onClick={onAbortChat}
                className="mt-2 text-[10px] text-red-400 hover:text-red-300 underline"
              >
                Batalkan
              </button>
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
          onClick={onToggleAttachScreen}
          title="Lampirkan tangkapan layar saat ini"
          className={`p-2 rounded-xl border transition-colors ${
            attachScreen
              ? 'bg-red-500/25 border-red-500 text-red-300'
              : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-zinc-200'
          }`}
        >
          <Eye className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={onToggleVoice}
          title={isListening ? 'Stop mendengarkan' : 'Bicara ke ULTRON'}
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
          placeholder={
            attachScreen
              ? 'Tanya sesuatu tentang layar kamu...'
              : 'Perintah untuk ULTRON...'
          }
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
          disabled={isThinking || (!input.trim() && !attachScreen)}
          className="p-2 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-40 text-white transition-colors"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
};
