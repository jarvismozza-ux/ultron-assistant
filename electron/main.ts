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
import { BotCommandRequest, runSkillBotOnly } from './skills';
import { openLocalPath, openUrl } from './pcControl';
import {
  checkLocalOllama,
  listLocalOllamaTextModels,
  pullLocalOllamaModel,
} from './localChat';
import { synthesizeNeuralSpeech, warmUpTts } from './ttsService';

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let currentMode: 'orb' | 'hud' = 'orb';

const ORB_SIZE = { width: 124, height: 124 };
const HUD_SIZE = { width: 420, height: 620 };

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
  const icon = nativeImage.createEmpty();
  tray = new Tray(icon);
  tray.setToolTip('ULTRON Bot (Alt+U)');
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
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    if (permission === 'media' || (permission as string) === 'audioCapture') {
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
  return checkLocalOllama(baseUrl);
});

ipcMain.handle('ollama:models', async (_event, baseUrl: string) => {
  return listLocalOllamaTextModels(baseUrl);
});

ipcMain.handle('ollama:pull', async (event, baseUrl: string, modelName: string) => {
  return pullLocalOllamaModel(baseUrl, modelName, (progress) => {
    event.sender.send('ultron:ollama-pull-progress', progress);
  });
});

ipcMain.handle('bot:command', async (event, payload: BotCommandRequest | string) => {
  return runSkillBotOnly(
    payload,
    (toolEvent) => {
      event.sender.send('ultron:tool-event', toolEvent);
    },
    (chunk) => {
      event.sender.send('ultron:chat-stream', chunk);
    }
  );
});

ipcMain.handle('tts:speak', async (_event, text: string, lang: 'id-ID' | 'en-US') => {
  return synthesizeNeuralSpeech(text, lang);
});

ipcMain.handle('pc:open-file', async (_event, filePath: string, revealInExplorer = false) => {
  return openLocalPath(filePath, revealInExplorer);
});

ipcMain.handle('pc:open-url', async (_event, url: string) => {
  return openUrl(url);
});
