import React, { useCallback, useEffect, useState } from 'react';
import { HudPanel } from './components/HudPanel';
import { OrbView } from './components/OrbView';
import { useVoice } from './hooks/useVoice';
import type { ChatMessage, ToolEvent, UltronSettings } from './types';

const DEFAULT_SETTINGS: UltronSettings = {
  alwaysOnTop: true,
  ttsEnabled: true,
  voiceLang: 'id-ID',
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
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isThinking, setIsThinking] = useState(false);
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

  const switchMode = useCallback(async (nextMode: 'orb' | 'hud') => {
    setMode(nextMode);
    await window.ultron?.setMode(nextMode);
  }, []);

  useEffect(() => {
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
      unsubTool?.();
      unsubShortcut?.();
    };
  }, []);

  const handleSendMessage = useCallback(
    async (text: string) => {
      if (!text.trim() || isThinking) return;
      setLiveToolEvents([]);

      const userMsg: ChatMessage = {
        id: `${Date.now()}-user`,
        role: 'user',
        content: text.trim(),
        timestamp: new Date().toLocaleTimeString('id-ID', {
          hour: '2-digit',
          minute: '2-digit',
        }),
      };

      setMessages((prev) => [...prev, userMsg]);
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
        const response = await window.ultron.runCommand(text.trim());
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
        setLiveToolEvents([]);
      }
    },
    [isThinking, speak]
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
      isThinking={isThinking}
      liveToolEvents={liveToolEvents}
      isListening={isListening}
      isTranscribing={isTranscribing}
      isSpeaking={isSpeaking}
      interimTranscript={interimTranscript}
      voiceError={voiceError}
      onUpdateSettings={updateSettings}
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
