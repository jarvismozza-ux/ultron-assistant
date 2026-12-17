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
  imagePreview?: string;
  timestamp: string;
}

export type AiProvider = 'bot' | 'ollama' | 'openai' | 'gemini';

export interface UltronSettings {
  provider: AiProvider;
  baseUrl: string;
  model: string;
  visionModel: string;
  openaiApiKey: string;
  openaiModel: string;
  geminiApiKey: string;
  geminiModel: string;
  enablePcControl: boolean;
  alwaysOnTop: boolean;
  ttsEnabled: boolean;
  voiceLang: 'id-ID' | 'en-US';
}

export interface UltronBridge {
  setMode: (mode: 'orb' | 'hud') => Promise<boolean>;
  setAlwaysOnTop: (flag: boolean) => Promise<boolean>;
  hideWindow: () => Promise<boolean>;
  quitApp: () => Promise<void>;
  checkOllama: (baseUrl: string) => Promise<{ online: boolean; error?: string }>;
  listModels: (baseUrl: string) => Promise<string[]>;
  listGeminiModels: (apiKey: string) => Promise<string[]>;
  chat: (req: {
    provider?: AiProvider;
    baseUrl: string;
    model: string;
    visionModel?: string;
    apiKey?: string;
    messages: Array<{ role: 'user' | 'assistant'; content: string; images?: string[] }>;
    enablePcControl: boolean;
    attachScreen?: boolean;
  }) => Promise<{
    reply: string;
    toolsExecuted: ToolEvent[];
    capturedImage?: string;
    error?: string;
  }>;
  abortChat: () => Promise<boolean>;
  captureScreen: () => Promise<{ success: boolean; output: string; imageBase64?: string }>;
  getSystemStats: () => Promise<{ success: boolean; output: string }>;
  speakNeural: (text: string, lang: 'id-ID' | 'en-US') => Promise<string | null>;
  onChatStream: (cb: (chunk: string) => void) => () => void;
  onToolEvent: (cb: (event: ToolEvent) => void) => () => void;
  onGlobalShortcut: (cb: () => void) => () => void;
}

declare global {
  interface Window {
    ultron?: UltronBridge;
  }
}
