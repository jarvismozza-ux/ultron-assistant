import { contextBridge, ipcRenderer } from 'electron';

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

export interface BotCommandPayload {
  text: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  enableLocalAiChat?: boolean;
  ollamaUrl?: string;
  ollamaModel?: string;
}

export interface UltronBotResponse {
  reply: string;
  toolsExecuted: ToolEvent[];
}

contextBridge.exposeInMainWorld('ultron', {
  setMode: (mode: 'orb' | 'hud') => ipcRenderer.invoke('window:set-mode', mode),
  setAlwaysOnTop: (flag: boolean) => ipcRenderer.invoke('window:set-always-on-top', flag),
  hideWindow: () => ipcRenderer.invoke('window:hide'),
  quitApp: () => ipcRenderer.invoke('app:quit'),

  checkOllama: (baseUrl: string): Promise<boolean> =>
    ipcRenderer.invoke('ollama:check', baseUrl),
  listOllamaModels: (baseUrl: string): Promise<string[]> =>
    ipcRenderer.invoke('ollama:models', baseUrl),
  pullOllamaModel: (
    baseUrl: string,
    modelName: string
  ): Promise<{ success: boolean; error?: string }> =>
    ipcRenderer.invoke('ollama:pull', baseUrl, modelName),

  runCommand: (payload: BotCommandPayload): Promise<UltronBotResponse> =>
    ipcRenderer.invoke('bot:command', payload),

  openFile: (filePath: string, revealInExplorer = false): Promise<{ success: boolean; output: string }> =>
    ipcRenderer.invoke('pc:open-file', filePath, revealInExplorer),

  openUrl: (url: string): Promise<{ success: boolean; output: string }> =>
    ipcRenderer.invoke('pc:open-url', url),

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
  onOllamaPullProgress: (callback: (progress: { status: string; percent?: number }) => void) => {
    const listener = (
      _: Electron.IpcRendererEvent,
      data: { status: string; percent?: number }
    ) => callback(data);
    ipcRenderer.on('ultron:ollama-pull-progress', listener);
    return () => ipcRenderer.removeListener('ultron:ollama-pull-progress', listener);
  },
  onGlobalShortcut: (callback: () => void) => {
    const listener = () => callback();
    ipcRenderer.on('ultron:global-toggle', listener);
    return () => ipcRenderer.removeListener('ultron:global-toggle', listener);
  },
});
