import React, { useCallback, useEffect, useState } from 'react';
import { HudPanel } from './components/HudPanel';
import { OrbView } from './components/OrbView';
import { useVoice } from './hooks/useVoice';
import type { ChatMessage, ToolEvent, UltronSettings } from './types';

const DEFAULT_SETTINGS: UltronSettings = {
  provider: 'bot',
  baseUrl: 'http://127.0.0.1:11434',
  model: 'qwen2.5:7b',
  visionModel: '',
  openaiApiKey: '',
  openaiModel: 'gpt-4o-mini',
  geminiApiKey: '',
  geminiModel: 'gemini-3.5-flash-lite',
  enablePcControl: true,
  alwaysOnTop: true,
  ttsEnabled: true,
  voiceLang: 'id-ID',
};

function loadSettings(): UltronSettings {
  try {
    const raw = localStorage.getItem('ultron_settings');
    if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    // ignore
  }
  return DEFAULT_SETTINGS;
}

export function App() {
  const [mode, setMode] = useState<'orb' | 'hud'>('orb');
  const [settings, setSettings] = useState<UltronSettings>(loadSettings);
  const [ollamaOnline, setOllamaOnline] = useState(false);
  const [models, setModels] = useState<string[]>([]);
  const [geminiModels, setGeminiModels] = useState<string[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isThinking, setIsThinking] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [liveToolEvents, setLiveToolEvents] = useState<ToolEvent[]>([]);
  const [attachScreen, setAttachScreen] = useState(false);
  const [liveScreen, setLiveScreen] = useState(false);

  const {
    isListening,
    isTranscribing,
    isSpeaking,
    interimTranscript,
    voiceError,
    startListening,
    stopListening,
    speak,
    stopSpeaking,
  } = useVoice(settings.voiceLang, settings.ttsEnabled);

  const updateSettings = useCallback((patch: Partial<UltronSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      try {
        localStorage.setItem('ultron_settings', JSON.stringify(next));
      } catch {
        // ignore
      }
      if (patch.alwaysOnTop !== undefined) {
        window.ultron?.setAlwaysOnTop(patch.alwaysOnTop);
      }
      return next;
    });
  }, []);

  const refreshOllama = useCallback(async () => {
    if (!window.ultron) return;
    const status = await window.ultron.checkOllama(settings.baseUrl);
    setOllamaOnline(status.online);
    if (status.online) {
      const list = await window.ultron.listModels(settings.baseUrl);
      setModels(list);
      if (list.length > 0) {
        const isVision = (m: string) => /vision|llava|vl|moondream|minicpm|gemma3/i.test(m);
        const preferredChat =
          list.find((m) => !isVision(m)) || list[0];
        const preferredVision = list.find(isVision) || '';
        const patch: Partial<UltronSettings> = {};
        if (!list.includes(settings.model)) {
          patch.model = preferredChat;
        }
        if (!settings.visionModel && preferredVision) {
          patch.visionModel = preferredVision;
        }
        if (Object.keys(patch).length > 0) {
          updateSettings(patch);
        }
      }
    }
  }, [settings.baseUrl, settings.model, settings.visionModel, updateSettings]);

  const refreshGeminiModels = useCallback(async () => {
    if (!window.ultron || !settings.geminiApiKey.trim()) return;
    const list = await window.ultron.listGeminiModels(settings.geminiApiKey);
    if (list.length > 0) {
      setGeminiModels(list);
      if (!list.includes(settings.geminiModel)) {
        const preferred =
          list.find((m) => m.includes('flash') && !m.includes('image')) || list[0];
        updateSettings({ geminiModel: preferred });
      }
    }
  }, [settings.geminiApiKey, settings.geminiModel, updateSettings]);

  useEffect(() => {
    refreshGeminiModels();
  }, [refreshGeminiModels]);

  useEffect(() => {
    refreshOllama();
    const timer = setInterval(refreshOllama, 15000);
    return () => clearInterval(timer);
  }, [refreshOllama]);

  const switchMode = useCallback(async (nextMode: 'orb' | 'hud') => {
    setMode(nextMode);
    await window.ultron?.setMode(nextMode);
  }, []);

  useEffect(() => {
    const unsubStream = window.ultron?.onChatStream((chunk) => {
      setStreamingText(chunk);
    });
    const unsubTool = window.ultron?.onToolEvent((evt) => {
      setLiveToolEvents((prev) => [...prev, evt]);
    });
    const unsubShortcut = window.ultron?.onGlobalShortcut(() => {
      setMode((prev) => {
        const next = prev === 'orb' ? 'hud' : 'orb';
        window.ultron?.setMode(next);
        return next;
      });
    });
    return () => {
      unsubStream?.();
      unsubTool?.();
      unsubShortcut?.();
    };
  }, []);

  const handleSendMessage = useCallback(
    async (text: string, forceAttachScreen = false) => {
      if (!text.trim() || isThinking) return;

      const shouldAttachScreen = forceAttachScreen || attachScreen;
      setAttachScreen(false);
      setLiveToolEvents([]);

      const userMsg: ChatMessage = {
        id: `${Date.now()}-user`,
        role: 'user',
        content: text,
        timestamp: new Date().toLocaleTimeString('id-ID', {
          hour: '2-digit',
          minute: '2-digit',
        }),
      };

      const nextHistory = [...messages, userMsg];
      setMessages(nextHistory);
      setIsThinking(true);

      if (!window.ultron) {
        setTimeout(() => {
          const fallbackReply =
            'Mode preview browser aktif. Jalankan melalui Electron (`npm run dev`) di Windows untuk akses penuh Ollama, kontrol PC, dan baca layar.';
          setMessages((prev) => [
            ...prev,
            {
              id: `${Date.now()}-bot`,
              role: 'assistant',
              content: fallbackReply,
              timestamp: new Date().toLocaleTimeString('id-ID', {
                hour: '2-digit',
                minute: '2-digit',
              }),
            },
          ]);
          setIsThinking(false);
        }, 400);
        return;
      }

      try {
        const activeModel =
          settings.provider === 'openai'
            ? settings.openaiModel
            : settings.provider === 'gemini'
              ? settings.geminiModel
              : settings.model;
        const activeApiKey =
          settings.provider === 'openai'
            ? settings.openaiApiKey
            : settings.provider === 'gemini'
              ? settings.geminiApiKey
              : undefined;

        const response = await window.ultron.chat({
          provider: settings.provider,
          baseUrl: settings.baseUrl,
          model: activeModel,
          visionModel: settings.visionModel,
          apiKey: activeApiKey,
          enablePcControl: settings.enablePcControl,
          attachScreen: shouldAttachScreen || liveScreen,
          messages: nextHistory.slice(-6).map((m) => ({
            role: m.role,
            content: m.content,
          })),
        });

        const replyText = response.error ? `⚠️ ${response.error}` : response.reply;
        const assistantMsg: ChatMessage = {
          id: `${Date.now()}-bot`,
          role: 'assistant',
          content: replyText,
          tools: response.toolsExecuted,
          imagePreview: response.capturedImage,
          timestamp: new Date().toLocaleTimeString('id-ID', {
            hour: '2-digit',
            minute: '2-digit',
          }),
        };

        setMessages((prev) => [...prev, assistantMsg]);
        if (!response.error) {
          speak(replyText);
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        setMessages((prev) => [
          ...prev,
          {
            id: `${Date.now()}-err`,
            role: 'assistant',
            content: `⚠️ Gagal menghubungi ULTRON core: ${msg}`,
            timestamp: new Date().toLocaleTimeString('id-ID', {
              hour: '2-digit',
              minute: '2-digit',
            }),
          },
        ]);
      } finally {
        setIsThinking(false);
        setStreamingText('');
        setLiveToolEvents([]);
      }
    },
    [attachScreen, isThinking, messages, settings, speak]
  );

  const handleAbortChat = useCallback(() => {
    window.ultron?.abortChat();
    setIsThinking(false);
    setStreamingText('');
  }, []);

  const handleToggleVoice = useCallback(() => {
    if (isListening) {
      stopListening();
    } else {
      startListening((transcript) => {
        if (mode === 'orb') {
          switchMode('hud');
        }
        handleSendMessage(transcript);
      });
    }
  }, [handleSendMessage, isListening, mode, startListening, stopListening, switchMode]);

  if (mode === 'orb') {
    const isProviderReady =
      settings.provider === 'bot'
        ? true
        : settings.provider === 'openai'
          ? Boolean(settings.openaiApiKey)
          : settings.provider === 'gemini'
            ? Boolean(settings.geminiApiKey)
            : ollamaOnline;
    return (
      <OrbView
        isThinking={isThinking || isTranscribing}
        isListening={isListening}
        isSpeaking={isSpeaking}
        ollamaOnline={isProviderReady}
        onExpand={() => switchMode('hud')}
        onQuickVoice={handleToggleVoice}
      />
    );
  }

  return (
    <HudPanel
      messages={messages}
      settings={settings}
      ollamaOnline={ollamaOnline}
      models={models}
      geminiModels={geminiModels}
      isThinking={isThinking}
      streamingText={streamingText}
      liveToolEvents={liveToolEvents}
      isListening={isListening}
      isTranscribing={isTranscribing}
      isSpeaking={isSpeaking}
      interimTranscript={interimTranscript}
      voiceError={voiceError}
      attachScreen={attachScreen}
      liveScreen={liveScreen}
      onToggleAttachScreen={() => setAttachScreen((v) => !v)}
      onToggleLiveScreen={() => setLiveScreen((v) => !v)}
      onUpdateSettings={updateSettings}
      onRefreshModels={refreshOllama}
      onRefreshGeminiModels={refreshGeminiModels}
      onSendMessage={handleSendMessage}
      onAbortChat={handleAbortChat}
      onToggleVoice={handleToggleVoice}
      onStopSpeaking={stopSpeaking}
      onCollapseToOrb={() => switchMode('orb')}
      onHideWindow={() => window.ultron?.hideWindow()}
      onClearChat={() => setMessages([])}
    />
  );
}

export default App;
