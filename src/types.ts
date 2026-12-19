export interface WebLinkItem {
  title: string;
  url: string;
  snippet?: string;
  domain?: string;
  recommended?: boolean;
  screenX?: number;
  screenY?: number;
  windowHwnd?: number;
}

export interface ToolEvent {
  name: string;
  args: Record<string, unknown>;
  output: string;
  success: boolean;
  files?: string[];
  links?: WebLinkItem[];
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
  enableLocalAiChat: boolean;
  ollamaUrl: string;
  ollamaModel: string;
}

export interface UltronBridge {
  setMode: (mode: 'orb' | 'hud') => Promise<boolean>;
  setAlwaysOnTop: (flag: boolean) => Promise<boolean>;
  hideWindow: () => Promise<boolean>;
  quitApp: () => Promise<void>;
  checkOllama: (baseUrl: string) => Promise<boolean>;
  listOllamaModels: (baseUrl: string) => Promise<string[]>;
  pullOllamaModel: (
    baseUrl: string,
    modelName: string
  ) => Promise<{ success: boolean; error?: string }>;
  runCommand: (payload: {
    text: string;
    history?: Array<{ role: 'user' | 'assistant'; content: string }>;
    enableLocalAiChat?: boolean;
    ollamaUrl?: string;
    ollamaModel?: string;
  }) => Promise<{
    reply: string;
    toolsExecuted: ToolEvent[];
  }>;
  openFile: (filePath: string, revealInExplorer?: boolean) => Promise<{ success: boolean; output: string }>;
  openUrl: (url: string) => Promise<{ success: boolean; output: string }>;
  speakNeural: (text: string, lang: 'id-ID' | 'en-US') => Promise<string | null>;
  onChatStream: (cb: (chunk: string) => void) => () => void;
  onToolEvent: (cb: (event: ToolEvent) => void) => () => void;
  onOllamaPullProgress: (cb: (progress: { status: string; percent?: number }) => void) => () => void;
  onGlobalShortcut: (cb: () => void) => () => void;
}

declare global {
  interface Window {
    ultron?: UltronBridge;
  }
}
