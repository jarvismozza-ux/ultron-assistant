import React, { useCallback, useEffect, useState } from 'react';
import { HudPanel } from './components/HudPanel';
import { OrbView } from './components/OrbView';
import { useVoice } from './hooks/useVoice';
import type { ChatMessage, ToolEvent, UltronSettings } from './types';

const DEFAULT_SETTINGS: UltronSettings = {
  alwaysOnTop: true,
  ttsEnabled: true,
  voiceLang: 'id-ID',
  enableLocalAiChat: true,
  ollamaUrl: 'http://127.0.0.1:11434',
  ollamaModel: 'qwen2.5:3b',
};

function loadSettings(): UltronSettings {
  try {
    const raw = localStorage.getItem('ultron_bot_settings');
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
  const [ollamaModels, setOllamaModels] = useState<string[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isThinking, setIsThinking] = useState(false);
  const [streamingText, setStreamingText] = useState('');
  const [liveToolEvents, setLiveToolEvents] = useState<ToolEvent[]>([]);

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
        localStorage.setItem('ultron_bot_settings', JSON.stringify(next));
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
    const online = await window.ultron.checkOllama(settings.ollamaUrl);
    setOllamaOnline(online);
    if (online) {
      const list = await window.ultron.listOllamaModels(settings.ollamaUrl);
      setOllamaModels(list);
      if (list.length > 0 && !list.includes(settings.ollamaModel)) {
        const preferred = list.find((m) => m.includes('qwen2.5:3b')) || list[0];
        updateSettings({ ollamaModel: preferred });
      }
    }
  }, [settings.ollamaModel, settings.ollamaUrl, updateSettings]);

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
    async (text: string) => {
      if (!text.trim() || isThinking) return;
      setLiveToolEvents([]);
      setStreamingText('');

      const userMsg: ChatMessage = {
        id: `${Date.now()}-user`,
        role: 'user',
        content: text.trim(),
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
          setMessages((prev) => [
            ...prev,
            {
              id: `${Date.now()}-bot`,
              role: 'assistant',
              content: 'Jalankan lewat Electron (`npm run dev` atau `Buka_ULTRON.vbs`) di Windows.',
              timestamp: new Date().toLocaleTimeString('id-ID', {
                hour: '2-digit',
                minute: '2-digit',
              }),
            },
          ]);
          setIsThinking(false);
        }, 200);
        return;
      }

      try {
        const response = await window.ultron.runCommand({
          text: text.trim(),
          history: nextHistory.slice(-6).map((m) => ({
            role: m.role,
            content: m.content,
          })),
          enableLocalAiChat: settings.enableLocalAiChat,
          ollamaUrl: settings.ollamaUrl,
          ollamaModel: settings.ollamaModel,
        });

        const assistantMsg: ChatMessage = {
          id: `${Date.now()}-bot`,
          role: 'assistant',
          content: response.reply,
          tools: response.toolsExecuted,
          timestamp: new Date().toLocaleTimeString('id-ID', {
            hour: '2-digit',
            minute: '2-digit',
          }),
        };

        setMessages((prev) => [...prev, assistantMsg]);
        speak(response.reply);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        setMessages((prev) => [
          ...prev,
          {
            id: `${Date.now()}-err`,
            role: 'assistant',
            content: `⚠️ Gagal menjalankan perintah: ${msg}`,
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
    [isThinking, messages, settings.enableLocalAiChat, settings.ollamaModel, settings.ollamaUrl, speak]
  );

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
    return (
      <OrbView
        isThinking={isThinking || isTranscribing}
        isListening={isListening}
        isSpeaking={isSpeaking}
        ollamaOnline={true}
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
      ollamaModels={ollamaModels}
      isThinking={isThinking}
      streamingText={streamingText}
      liveToolEvents={liveToolEvents}
      isListening={isListening}
      isTranscribing={isTranscribing}
      isSpeaking={isSpeaking}
      interimTranscript={interimTranscript}
      voiceError={voiceError}
      onUpdateSettings={updateSettings}
      onRefreshOllama={refreshOllama}
      onSendMessage={handleSendMessage}
      onToggleVoice={handleToggleVoice}
      onStopSpeaking={stopSpeaking}
      onCollapseToOrb={() => switchMode('orb')}
      onHideWindow={() => window.ultron?.hideWindow()}
      onClearChat={() => setMessages([])}
    />
  );
}

export default App;
