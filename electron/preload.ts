import { contextBridge, ipcRenderer } from 'electron';

export interface ChatMessagePayload {
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string;
  images?: string[];
}

export interface UltronChatRequest {
  provider?: 'bot' | 'ollama' | 'openai' | 'gemini';
  baseUrl: string;
  model: string;
  visionModel?: string;
  apiKey?: string;
  messages: ChatMessagePayload[];
  enablePcControl: boolean;
  attachScreen?: boolean;
}

export interface ToolEvent {
  name: string;
  args: Record<string, unknown>;
  output: string;
  success: boolean;
}

export interface UltronChatResponse {
  reply: string;
  toolsExecuted: ToolEvent[];
  capturedImage?: string;
  error?: string;
}

contextBridge.exposeInMainWorld('ultron', {
  setMode: (mode: 'orb' | 'hud') => ipcRenderer.invoke('window:set-mode', mode),
  setAlwaysOnTop: (flag: boolean) => ipcRenderer.invoke('window:set-always-on-top', flag),
  hideWindow: () => ipcRenderer.invoke('window:hide'),
  quitApp: () => ipcRenderer.invoke('app:quit'),

  checkOllama: (baseUrl: string) => ipcRenderer.invoke('ollama:check', baseUrl),
  listModels: (baseUrl: string) => ipcRenderer.invoke('ollama:models', baseUrl),
  listGeminiModels: (apiKey: string) => ipcRenderer.invoke('gemini:models', apiKey),
  chat: (req: UltronChatRequest): Promise<UltronChatResponse> =>
    ipcRenderer.invoke('ollama:chat', req),
  abortChat: () => ipcRenderer.invoke('ollama:abort'),

  captureScreen: () => ipcRenderer.invoke('pc:capture-screen'),
  getSystemStats: () => ipcRenderer.invoke('pc:system-stats'),
  speakNeural: (text: string, lang: 'id-ID' | 'en-US'): Promise<string | null> =>
    ipcRenderer.invoke('tts:speak', text, lang),

  onChatStream: (callback: (chunk: string) => void) => {
    const listener = (_: Electron.IpcRendererEvent, chunk: string) => callback(chunk);
    ipcRenderer.on('ultron:chat-stream', listener);
    return () => ipcRenderer.removeListener('ultron:chat-stream', listener);
  },
  onToolEvent: (callback: (event: ToolEvent) => void) => {
    const listener = (_: Electron.IpcRendererEvent, data: ToolEvent) => callback(data);
    ipcRenderer.on('ultron:tool-event', listener);
    return () => ipcRenderer.removeListener('ultron:tool-event', listener);
  },
  onGlobalShortcut: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on('ultron:global-toggle', listener);
    return () => ipcRenderer.removeListener('ultron:global-toggle', listener);
  },
});
