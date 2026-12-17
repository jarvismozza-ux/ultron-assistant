import { contextBridge, ipcRenderer } from 'electron';

export interface ToolEvent {
  name: string;
  args: Record<string, unknown>;
  output: string;
  success: boolean;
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

  runCommand: (text: string): Promise<UltronBotResponse> =>
    ipcRenderer.invoke('bot:command', text),

  speakNeural: (text: string, lang: 'id-ID' | 'en-US'): Promise<string | null> =>
    ipcRenderer.invoke('tts:speak', text, lang),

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
