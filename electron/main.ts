import path from 'path';
import {
  app,
  BrowserWindow,
  globalShortcut,
  ipcMain,
  Menu,
  screen,
  session,
  Tray,
  nativeImage,
} from 'electron';
import { captureScreen, getSystemStats } from './pcControl';
import { abortActiveChat, checkOllamaStatus, listOllamaModels, runUltronChat } from './ollamaClient';
import { listGeminiModels } from './cloudClients';
import { synthesizeNeuralSpeech, warmUpTts } from './ttsService';
import type { UltronChatRequest } from './preload';

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let currentMode: 'orb' | 'hud' = 'orb';

const ORB_SIZE = { width: 124, height: 124 };
const HUD_SIZE = { width: 440, height: 660 };

const isDev = !app.isPackaged;

function createWindow() {
  const primaryDisplay = screen.getPrimaryDisplay();
  const { width: screenW, height: screenH } = primaryDisplay.workAreaSize;

  mainWindow = new BrowserWindow({
    width: ORB_SIZE.width,
    height: ORB_SIZE.height,
    x: screenW - ORB_SIZE.width - 28,
    y: screenH - ORB_SIZE.height - 28,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: false,
    hasShadow: false,
    skipTaskbar: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.setAlwaysOnTop(true, 'screen-saver');
  mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });

  if (isDev) {
    mainWindow.loadURL('http://localhost:5173');
  } else {
    mainWindow.loadFile(path.join(__dirname, '../dist/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function createTray() {
  // Simple 16x16 crimson icon buffer for system tray
  const icon = nativeImage.createEmpty();
  tray = new Tray(icon);
  tray.setToolTip('ULTRON Local AI (Alt+U)');
  const contextMenu = Menu.buildFromTemplate([
    {
      label: 'Tampilkan / Sembunyikan ULTRON (Alt+U)',
      click: () => toggleVisibilityOrMode(),
    },
    {
      label: 'Mode Orb (Floating)',
      click: () => {
        mainWindow?.show();
        setWindowMode('orb');
      },
    },
    {
      label: 'Mode HUD Panel',
      click: () => {
        mainWindow?.show();
        setWindowMode('hud');
      },
    },
    { type: 'separator' },
    {
      label: 'Keluar ULTRON',
      click: () => app.quit(),
    },
  ]);
  tray.setContextMenu(contextMenu);
  tray.on('click', () => {
    mainWindow?.show();
    setWindowMode(currentMode === 'orb' ? 'hud' : 'orb');
  });
}

function setWindowMode(mode: 'orb' | 'hud') {
  if (!mainWindow) return;
  currentMode = mode;

  const bounds = mainWindow.getBounds();
  const display = screen.getDisplayMatching(bounds);
  const workArea = display.workArea;

  const target = mode === 'orb' ? ORB_SIZE : HUD_SIZE;

  // Keep bottom-right anchored or clamp inside screen work area
  let newX = bounds.x + (bounds.width - target.width);
  let newY = bounds.y + (bounds.height - target.height);

  newX = Math.max(workArea.x + 8, Math.min(newX, workArea.x + workArea.width - target.width - 8));
  newY = Math.max(workArea.y + 8, Math.min(newY, workArea.y + workArea.height - target.height - 8));

  mainWindow.setResizable(true);
  mainWindow.setBounds({ x: newX, y: newY, width: target.width, height: target.height }, true);
  mainWindow.setResizable(mode === 'hud');
}

function toggleVisibilityOrMode() {
  if (!mainWindow) return;
  if (!mainWindow.isVisible()) {
    mainWindow.show();
    mainWindow.focus();
  }
  mainWindow.webContents.send('ultron:global-toggle');
}

app.whenReady().then(() => {
  // Allow microphone & media permissions for Voice Commands
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    if (permission === 'media' || permission === 'audioCapture' as string) {
      callback(true);
      return;
    }
    callback(true);
  });

  createWindow();
  createTray();
  warmUpTts();

  globalShortcut.register('Alt+U', () => {
    toggleVisibilityOrMode();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// IPC Handlers
ipcMain.handle('window:set-mode', (_event, mode: 'orb' | 'hud') => {
  setWindowMode(mode);
  return true;
});

ipcMain.handle('window:set-always-on-top', (_event, flag: boolean) => {
  if (!mainWindow) return false;
  mainWindow.setAlwaysOnTop(flag, flag ? 'screen-saver' : 'normal');
  return flag;
});

ipcMain.handle('window:hide', () => {
  mainWindow?.hide();
  return true;
});

ipcMain.handle('app:quit', () => {
  app.quit();
});

ipcMain.handle('ollama:check', async (_event, baseUrl: string) => {
  return checkOllamaStatus(baseUrl);
});

ipcMain.handle('ollama:models', async (_event, baseUrl: string) => {
  return listOllamaModels(baseUrl);
});

ipcMain.handle('gemini:models', async (_event, apiKey: string) => {
  return listGeminiModels(apiKey);
});

ipcMain.handle('ollama:chat', async (event, req: UltronChatRequest) => {
  return runUltronChat(
    req,
    (toolEvent) => {
      event.sender.send('ultron:tool-event', toolEvent);
    },
    (chunk) => {
      event.sender.send('ultron:chat-stream', chunk);
    }
  );
});

ipcMain.handle('ollama:abort', () => {
  abortActiveChat();
  return true;
});

ipcMain.handle('pc:capture-screen', async () => {
  return captureScreen();
});

ipcMain.handle('pc:system-stats', async () => {
  return getSystemStats();
});

ipcMain.handle('tts:speak', async (_event, text: string, lang: 'id-ID' | 'en-US') => {
  return synthesizeNeuralSpeech(text, lang);
});
