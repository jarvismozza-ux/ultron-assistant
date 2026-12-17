export interface ToolEvent {
  name: string;
  args: Record<string, unknown>;
  output: string;
  success: boolean;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  tools?: ToolEvent[];
  timestamp: string;
}

export interface UltronSettings {
  alwaysOnTop: boolean;
  ttsEnabled: boolean;
  voiceLang: 'id-ID' | 'en-US';
}

export interface UltronBridge {
  setMode: (mode: 'orb' | 'hud') => Promise<boolean>;
  setAlwaysOnTop: (flag: boolean) => Promise<boolean>;
  hideWindow: () => Promise<boolean>;
  quitApp: () => Promise<void>;
  runCommand: (text: string) => Promise<{
    reply: string;
    toolsExecuted: ToolEvent[];
  }>;
  speakNeural: (text: string, lang: 'id-ID' | 'en-US') => Promise<string | null>;
  onToolEvent: (cb: (event: ToolEvent) => void) => () => void;
  onGlobalShortcut: (cb: () => void) => () => void;
}

declare global {
  interface Window {
    ultron?: UltronBridge;
  }
}
