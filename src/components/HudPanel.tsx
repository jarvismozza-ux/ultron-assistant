import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  Clipboard,
  Cpu,
  ExternalLink,
  Eye,
  FileText,
  FolderOpen,
  Globe,
  HelpCircle,
  Mic,
  MicOff,
  Minimize2,
  Music,
  PhoneCall,
  Pin,
  PinOff,
  RefreshCw,
  Search,
  Send,
  Settings,
  Sparkles,
  Terminal,
  Volume2,
  VolumeX,
  X,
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
  isGptCallActive?: boolean;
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
  isGptCallActive = false,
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
    <div className="w-full h-full rounded-2xl bg-[#090d16]/92 backdrop-blur-2xl border border-white/12 shadow-[0_20px_60px_rgba(0,0,0,0.65),0_0_30px_rgba(56,189,248,0.12)] flex flex-col overflow-hidden text-slate-100">
      {/* Header (Draggable) */}
      <div className="drag-region px-4 py-3 bg-gradient-to-r from-slate-900/95 via-[#0d1526]/95 to-slate-950/95 border-b border-white/10 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="relative w-7 h-7 rounded-full bg-slate-900 border border-sky-400/50 flex items-center justify-center shadow-[0_0_12px_rgba(56,189,248,0.25)]">
            <div
              className={`w-2.5 h-2.5 rounded-full ${
                isThinking
                  ? 'bg-violet-400 animate-ping'
                  : 'bg-gradient-to-tr from-sky-400 to-cyan-300 shadow-[0_0_8px_#38bdf8]'
              }`}
            />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold tracking-[0.2em] text-slate-100">ULTRON</span>
              <span className="text-[9px] px-1.5 py-0.5 rounded-full font-medium bg-sky-500/15 text-sky-300 border border-sky-400/30">
                {settings.enableLocalAiChat && ollamaOnline ? 'HYBRID LOKAL' : 'BOT SIAP'}
              </span>
            </div>
            <p className="text-[10px] text-slate-400 truncate max-w-[180px]">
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
              className="p-1.5 rounded-lg bg-sky-500/20 text-sky-300 hover:bg-sky-500/30 transition-colors"
            >
              <VolumeX className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            onClick={() => onUpdateSettings({ alwaysOnTop: !settings.alwaysOnTop })}
            title={settings.alwaysOnTop ? 'Always on Top: Aktif' : 'Always on Top: Nonaktif'}
            className={`p-1.5 rounded-lg transition-colors ${
              settings.alwaysOnTop
                ? 'text-sky-300 bg-sky-500/15'
                : 'text-slate-400 hover:text-slate-200 hover:bg-white/10'
            }`}
          >
            {settings.alwaysOnTop ? <Pin className="w-3.5 h-3.5" /> : <PinOff className="w-3.5 h-3.5" />}
          </button>
          <button
            onClick={() => setShowSettings((s) => !s)}
            title="Pengaturan ULTRON"
            className={`p-1.5 rounded-lg transition-colors ${
              showSettings
                ? 'text-sky-300 bg-sky-500/15'
                : 'text-slate-400 hover:text-slate-200 hover:bg-white/10'
            }`}
          >
            <Settings className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onCollapseToOrb}
            title="Perkecil ke Floating Orb"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-white/10 transition-colors"
          >
            <Minimize2 className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={onHideWindow}
            title="Sembunyikan ke Tray (Alt+U untuk buka)"
            className="p-1.5 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-white/10 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Collapsible Settings Drawer */}
      {showSettings && (
        <div className="p-3 bg-slate-900/80 border-b border-white/10 space-y-2.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-sky-300">Pengaturan ULTRON</span>
            <button
              onClick={onClearChat}
              className="text-[10px] text-slate-400 hover:text-sky-300 underline"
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
                className="accent-sky-400"
              />
              <span>Ngobrol Bebas (Ollama Lokal)</span>
            </label>

            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.ttsEnabled}
                onChange={(e) => onUpdateSettings({ ttsEnabled: e.target.checked })}
                className="accent-sky-400"
              />
              <span>Suara TTS</span>
            </label>

            <select
              value={settings.voiceLang}
              onChange={(e) =>
                onUpdateSettings({ voiceLang: e.target.value as 'id-ID' | 'en-US' })
              }
              className="ml-auto bg-slate-950 border border-white/15 rounded-lg px-2 py-0.5 text-[11px]"
            >
              <option value="id-ID">Bahasa: ID</option>
              <option value="en-US">Language: EN</option>
            </select>
          </div>

          {settings.enableLocalAiChat && (
            <div className="grid grid-cols-1 gap-1.5 pt-1.5 border-t border-white/10">
              <div className="flex items-center justify-between text-[10px] text-slate-400">
                <span>Model Ngobrol Lokal</span>
                <span className={ollamaOnline ? 'text-emerald-400' : 'text-amber-400'}>
                  {ollamaOnline ? '● Ollama Nyala' : '○ Ollama Mati'}
                </span>
              </div>
              <div className="flex gap-1.5">
                <select
                  value={settings.ollamaModel}
                  onChange={(e) => onUpdateSettings({ ollamaModel: e.target.value })}
                  className="flex-1 bg-slate-950 border border-white/15 rounded-lg px-2 py-1 text-xs focus:outline-none focus:border-sky-400"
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
                  className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/15"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Quick Action Chips */}
      <div className="px-3 py-2 border-b border-white/[0.07] flex items-center gap-1.5 overflow-x-auto bg-white/[0.02]">
        <button
          onClick={() => onSendMessage('Telepon ChatGPT')}
          disabled={isThinking}
          className="shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/12 hover:bg-emerald-500/22 border border-emerald-400/25 text-[11px] text-emerald-300 transition-colors"
        >
          <PhoneCall className="w-3 h-3" />
          <span>Call GPT</span>
        </button>
        <button
          onClick={() => onSendMessage('Baca layar ini')}
          disabled={isThinking}
          className="shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-full bg-cyan-500/12 hover:bg-cyan-500/22 border border-cyan-400/25 text-[11px] text-cyan-200 transition-colors"
        >
          <Eye className="w-3 h-3" />
          <span>Baca Layar</span>
        </button>
        <button
          onClick={() => onSendMessage('Putar lagu santai')}
          disabled={isThinking}
          className="shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.04] hover:bg-white/[0.1] border border-white/10 text-[11px] text-slate-200 transition-colors"
        >
          <Music className="w-3 h-3 text-sky-400" />
          <span>Putar Musik</span>
        </button>
        <button
          onClick={() => onSendMessage('Cek status PC')}
          disabled={isThinking}
          className="shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.04] hover:bg-white/[0.1] border border-white/10 text-[11px] text-slate-200 transition-colors"
        >
          <Cpu className="w-3 h-3 text-amber-400" />
          <span>Status PC</span>
        </button>
        <button
          onClick={() => onSendMessage('Baca clipboard')}
          disabled={isThinking}
          className="shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.04] hover:bg-white/[0.1] border border-white/10 text-[11px] text-slate-200 transition-colors"
        >
          <Clipboard className="w-3 h-3 text-violet-400" />
          <span>Clipboard</span>
        </button>
        <button
          onClick={() => onSendMessage('skill')}
          disabled={isThinking}
          className="shrink-0 flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/[0.04] hover:bg-white/[0.1] border border-white/10 text-[11px] text-slate-200 transition-colors"
        >
          <HelpCircle className="w-3 h-3 text-cyan-300" />
          <span>Skill</span>
        </button>
      </div>

      {isGptCallActive && (
        <div className="px-3 py-2 bg-emerald-500/12 border-b border-emerald-400/25 flex items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-1.5 text-emerald-300 font-medium">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>GPT Call Aktif (ULTRON Off)</span>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => onSendMessage('show gpt')}
              disabled={isThinking}
              className="px-2 py-0.5 rounded-md bg-white/10 hover:bg-white/20 text-slate-100 transition-colors"
            >
              Show
            </button>
            <button
              onClick={() => onSendMessage('hide gpt')}
              disabled={isThinking}
              className="px-2 py-0.5 rounded-md bg-white/10 hover:bg-white/20 text-slate-100 transition-colors"
            >
              Hide
            </button>
            <button
              onClick={() => onSendMessage('matikan telpon')}
              disabled={isThinking}
              className="px-2 py-0.5 rounded-md bg-rose-500/25 hover:bg-rose-500/40 border border-rose-400/35 text-rose-200 font-medium transition-colors"
            >
              Matikan
            </button>
          </div>
        </div>
      )}

      {/* Chat Messages Area with Animated Sci-Fi HUD Background */}
      <div className="relative flex-1 overflow-hidden">
        {/* Background Layer 1: Micro-grid & dot matrix */}
        <div className="absolute inset-0 hud-grid-bg opacity-80 pointer-events-none" />

        {/* Background Layer 2: Drifting ambient aurora glows */}
        <div className="absolute -top-12 -left-10 w-56 h-56 rounded-full bg-sky-500/15 blur-3xl animate-aurora pointer-events-none" />
        <div
          className="absolute -bottom-16 -right-10 w-64 h-64 rounded-full bg-indigo-500/15 blur-3xl animate-aurora pointer-events-none"
          style={{ animationDelay: '-4s' }}
        />

        {/* Background Layer 3: Faint Holographic Arc-Reactor Watermark */}
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none opacity-[0.07] orb-scene">
          <div className="relative w-52 h-52 orb-3d-space">
            <div className="absolute inset-0 rounded-full border-2 border-sky-400 animate-orbit-1" />
            <div className="absolute inset-4 rounded-full border border-dashed border-cyan-300 animate-orbit-2" />
            <div className="absolute inset-8 rounded-full border border-indigo-300 animate-orbit-3" />
          </div>
        </div>

        {/* Scrollable Chat Content */}
        <div className="relative z-10 h-full overflow-y-auto p-3.5 space-y-3">
          {messages.length === 0 && (
            <div className="h-full flex flex-col items-center justify-center text-center px-5">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-sky-500/20 to-indigo-500/20 border border-sky-400/35 backdrop-blur-md flex items-center justify-center mb-3 shadow-[0_0_28px_rgba(56,189,248,0.25)]">
                <Sparkles className="w-6 h-6 text-sky-300" />
              </div>
              <h3 className="text-sm font-semibold text-slate-100">ULTRON Siap Bos!</h3>
              <p className="text-xs text-slate-300/80 mt-1.5 leading-relaxed">
                Ngobrol santai atau kasih perintah PC langsung: <br />
                <span className="text-sky-300">"Lagi pengen dengerin lagu nih"</span>,{' '}
                <span className="text-sky-300">"Bukain Chrome"</span>, atau{' '}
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
                className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed backdrop-blur-md ${
                  msg.role === 'user'
                    ? 'bg-gradient-to-br from-sky-500/95 to-blue-600/95 text-white rounded-br-sm shadow-[0_4px_16px_rgba(14,165,233,0.3)]'
                    : 'bg-slate-900/75 border border-white/12 text-slate-100 rounded-bl-sm shadow-[0_4px_16px_rgba(0,0,0,0.25)]'
                }`}
              >
              {msg.tools && msg.tools.length > 0 && (
                <div className="mb-2 space-y-1">
                  {msg.tools.map((t, idx) => (
                    <div
                      key={idx}
                      className="flex items-start gap-1.5 px-2 py-1 rounded-lg bg-slate-950/75 border border-sky-400/20 text-[10px] text-slate-300"
                    >
                      <Terminal className="w-3 h-3 text-sky-400 shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <span className="font-mono text-sky-300">{t.name}</span>
                        {Object.keys(t.args).length > 0 && (
                          <span className="text-slate-400 ml-1 truncate">
                            ({JSON.stringify(t.args)})
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="whitespace-pre-wrap break-words">{msg.content}</div>

              {msg.role === 'assistant' &&
                (() => {
                  const foundFiles = msg.tools?.flatMap((t) => t.files || []) || [];
                  if (foundFiles.length === 0) return null;
                  return (
                    <div className="mt-2.5 space-y-1.5 border-t border-white/10 pt-2">
                      {foundFiles.map((filePath, idx) => {
                        const parts = filePath.split(/[/\\]/);
                        const fileName = parts[parts.length - 1] || filePath;
                        const folderPath = parts.slice(0, -1).join('\\');
                        return (
                          <div
                            key={`${filePath}-${idx}`}
                            className="flex items-center gap-1.5 rounded-xl bg-slate-950/80 border border-sky-400/25 hover:border-sky-400/60 transition-colors overflow-hidden"
                          >
                            <button
                              type="button"
                              onClick={() => window.ultron?.openFile(filePath, false)}
                              title={`Klik untuk membuka ${fileName}`}
                              className="flex-1 min-w-0 flex items-center gap-2 px-2.5 py-1.5 text-left hover:bg-sky-500/10 transition-colors cursor-pointer"
                            >
                              <span className="w-5 h-5 rounded-md bg-sky-500/20 text-sky-300 text-[10px] font-bold flex items-center justify-center shrink-0">
                                {idx + 1}
                              </span>
                              <FileText className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                              <div className="min-w-0 flex-1">
                                <div className="text-[11px] font-medium text-slate-100 truncate">
                                  {fileName}
                                </div>
                                <div className="text-[9px] text-slate-400 truncate">
                                  {folderPath}
                                </div>
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() => window.ultron?.openFile(filePath, true)}
                              title="Buka lokasi folder di File Explorer"
                              className="p-2 text-slate-400 hover:text-amber-300 hover:bg-white/5 transition-colors cursor-pointer shrink-0"
                            >
                              <FolderOpen className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}

              {msg.role === 'assistant' &&
                (() => {
                  const foundLinks = msg.tools?.flatMap((t) => t.links || []) || [];
                  if (foundLinks.length === 0) return null;
                  const hasRecommended = foundLinks.some((l) => l.recommended);
                  return (
                    <div className="mt-2.5 space-y-1.5 border-t border-white/10 pt-2">
                      {foundLinks.map((link, idx) => (
                        <div
                          key={`${link.url}-${idx}`}
                          className={`flex items-center gap-1.5 rounded-xl bg-slate-950/80 border transition-colors overflow-hidden ${
                            link.recommended
                              ? 'border-emerald-400/50 shadow-[0_0_12px_rgba(16,185,129,0.18)]'
                              : 'border-sky-400/25 hover:border-sky-400/60'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              link.url.startsWith('screen-click://')
                                ? onSendMessage(`buka nomor ${idx + 1}`)
                                : window.ultron?.openUrl(link.url)
                            }
                            title={`Buka di browser: ${link.url}`}
                            className="flex-1 min-w-0 flex items-start gap-2 px-2.5 py-2 text-left hover:bg-sky-500/10 transition-colors cursor-pointer"
                          >
                            <span
                              className={`w-5 h-5 rounded-md text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5 ${
                                link.recommended
                                  ? 'bg-emerald-500/25 text-emerald-300 border border-emerald-400/40'
                                  : 'bg-sky-500/20 text-sky-300'
                              }`}
                            >
                              {idx + 1}
                            </span>
                            <Globe
                              className={`w-3.5 h-3.5 shrink-0 mt-0.5 ${
                                link.recommended ? 'text-emerald-300' : 'text-sky-300'
                              }`}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className="text-[11px] font-medium text-slate-100 truncate">
                                  {link.title}
                                </span>
                                {link.recommended && (
                                  <span className="shrink-0 text-[8.5px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/35">
                                    REKOMEN
                                  </span>
                                )}
                              </div>
                              <div className="text-[9.5px] text-sky-300/80 truncate">
                                {link.domain || link.url}
                              </div>
                              {link.snippet && (
                                <div className="text-[10px] text-slate-400 line-clamp-2 mt-0.5 leading-snug">
                                  {link.snippet}
                                </div>
                              )}
                            </div>
                          </button>
                          <button
                            type="button"
                            disabled={isThinking}
                            onClick={() => onSendMessage(`telusuri nomor ${idx + 1}`)}
                            title="Telusuri & baca isi web ini"
                            className="p-2 text-slate-400 hover:text-emerald-300 hover:bg-white/5 disabled:opacity-40 transition-colors cursor-pointer shrink-0"
                          >
                            <Search className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              link.url.startsWith('screen-click://')
                                ? onSendMessage(`buka nomor ${idx + 1}`)
                                : window.ultron?.openUrl(link.url)
                            }
                            title="Buka di browser"
                            className="p-2 pr-2.5 text-slate-400 hover:text-sky-300 hover:bg-white/5 transition-colors cursor-pointer shrink-0"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}

                      {!hasRecommended && (
                        <button
                          type="button"
                          disabled={isThinking}
                          onClick={() => onSendMessage('telusuri yg rekomen')}
                          className="w-full mt-1 py-1.5 px-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-[11px] font-medium text-emerald-200 transition-colors disabled:opacity-40 cursor-pointer flex items-center justify-center gap-1.5"
                        >
                          <Sparkles className="w-3.5 h-3.5 text-emerald-300" />
                          <span>✨ Telusuri &amp; Buka yg Rekomen</span>
                        </button>
                      )}
                    </div>
                  );
                })()}
            </div>
            <span className="text-[9px] text-slate-500 mt-1 px-1">{msg.timestamp}</span>
          </div>
        ))}

        {isThinking && (
          <div className="flex flex-col items-start gap-1.5">
            {liveToolEvents.map((t, idx) => (
              <div
                key={idx}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-950/50 border border-sky-400/25 text-[11px] text-sky-200"
              >
                <Activity className="w-3 h-3 text-cyan-300 animate-pulse" />
                <span>Menjalankan {t.name}...</span>
              </div>
            ))}
            <div className="max-w-[88%] px-3.5 py-2.5 rounded-2xl rounded-bl-sm bg-white/[0.06] border border-white/10 text-xs text-slate-100">
              {streamingText ? (
                <div className="whitespace-pre-wrap break-words">{streamingText}</div>
              ) : (
                <div className="flex items-center gap-2 text-slate-400">
                  <span className="w-2 h-2 rounded-full bg-sky-400 animate-ping" />
                  <span>ULTRON sedang membalas...</span>
                </div>
              )}
            </div>
          </div>
        )}

        <div ref={messagesEndRef} />
        </div>
      </div>

      {/* Voice / Interim Status Bar */}
      {(isListening || isTranscribing || voiceError) && (
        <div
          className={`px-3.5 py-1.5 text-[11px] border-t flex items-center justify-between ${
            voiceError
              ? 'bg-rose-950/70 border-rose-500/35 text-rose-200'
              : 'bg-cyan-950/60 border-cyan-400/30 text-cyan-200'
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
        className="p-2.5 bg-slate-900/80 border-t border-white/10 flex items-center gap-1.5"
      >
        <button
          type="button"
          onClick={onToggleVoice}
          title={isListening ? 'Stop & kirim suara' : 'Bicara ke ULTRON'}
          className={`p-2 rounded-xl border transition-all ${
            isListening
              ? 'bg-cyan-400 border-cyan-200 text-slate-950 animate-pulse'
              : 'bg-white/[0.04] border-white/10 text-slate-300 hover:text-sky-300 hover:border-sky-400/40'
          }`}
        >
          {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
        </button>

        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ngobrol atau kasih perintah ke ULTRON..."
          className="flex-1 bg-white/[0.05] border border-white/10 rounded-xl px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-400/60"
        />

        <button
          type="button"
          onClick={() => onUpdateSettings({ ttsEnabled: !settings.ttsEnabled })}
          title={settings.ttsEnabled ? 'Suara aktif' : 'Suara dibisukan'}
          className="p-2 rounded-xl bg-white/[0.04] border border-white/10 text-slate-300 hover:text-slate-100"
        >
          {settings.ttsEnabled ? (
            <Volume2 className="w-4 h-4 text-sky-400" />
          ) : (
            <VolumeX className="w-4 h-4" />
          )}
        </button>

        <button
          type="submit"
          disabled={isThinking || !input.trim()}
          className="p-2 rounded-xl bg-gradient-to-br from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500 disabled:opacity-40 text-white shadow-[0_2px_10px_rgba(14,165,233,0.35)] transition-all"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
};
