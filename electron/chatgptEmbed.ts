import { BrowserWindow, session } from 'electron';
import type { ToolResult } from './pcControl';

let chatgptWin: BrowserWindow | null = null;
let permissionConfigured = false;

const CHATGPT_PARTITION = 'persist:chatgpt-ultron';

function ensureSessionPermissions() {
  if (permissionConfigured) return;
  permissionConfigured = true;
  const ses = session.fromPartition(CHATGPT_PARTITION);
  ses.setPermissionRequestHandler((_webContents, _permission, callback) => {
    callback(true);
  });
}

function getOrCreateChatGptWindow(): BrowserWindow {
  if (chatgptWin && !chatgptWin.isDestroyed()) {
    return chatgptWin;
  }

  ensureSessionPermissions();

  chatgptWin = new BrowserWindow({
    width: 460,
    height: 680,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#0b101b',
    title: 'ULTRON • ChatGPT Voice',
    webPreferences: {
      partition: CHATGPT_PARTITION,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  chatgptWin.setMenuBarVisibility(false);

  // Close button hides to background instead of destroying active voice session
  chatgptWin.on('close', (e) => {
    if (chatgptWin && !chatgptWin.isDestroyed()) {
      e.preventDefault();
      chatgptWin.hide();
    }
  });

  chatgptWin.on('closed', () => {
    chatgptWin = null;
  });

  return chatgptWin;
}

async function ensureLoaded(win: BrowserWindow): Promise<void> {
  const currentUrl = win.webContents.getURL();
  if (!currentUrl || currentUrl === 'about:blank') {
    await win.loadURL('https://chatgpt.com/');
    await new Promise((r) => setTimeout(r, 1200));
  } else if (win.webContents.isLoading()) {
    await new Promise<void>((resolve) => {
      win.webContents.once('did-finish-load', () => resolve());
      setTimeout(resolve, 6000);
    });
  }
}

export async function callEmbeddedChatGptVoice(): Promise<ToolResult> {
  try {
    const win = getOrCreateChatGptWindow();
    await ensureLoaded(win);

    const status = await win.webContents.executeJavaScript(`
      (async () => {
        const sleep = (ms) => new Promise(r => setTimeout(r, ms));

        const url = location.href.toLowerCase();
        const bodyText = (document.body?.innerText || '').toLowerCase();
        const loginBtn = Array.from(document.querySelectorAll('button, a')).find(el => {
          const t = (el.innerText || el.getAttribute('aria-label') || '').trim().toLowerCase();
          return t === 'log in' || t === 'masuk' || t === 'sign up';
        });
        const hasPrompt = document.querySelector('#prompt-textarea, textarea, [contenteditable="true"]');

        if (url.includes('auth.openai.com') || (!hasPrompt && (loginBtn || bodyText.includes('verify you are human')))) {
          return 'NEEDS_LOGIN';
        }

        // 1. Click New Chat if available (ensures fresh ChatGPT session)
        const newChatBtn = document.querySelector(
          'a[href="/"], button[aria-label*="New chat" i], button[data-testid="create-new-chat-button"]'
        );
        if (newChatBtn && typeof newChatBtn.click === 'function') {
          newChatBtn.click();
          await sleep(450);
        }

        // 2. Find Voice Mode button in composer
        const findVoiceBtn = () => {
          const buttons = Array.from(document.querySelectorAll('button'));
          // Primary: aria-label or data-testid matching voice
          for (const b of buttons) {
            const label = ((b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('data-testid') || '') + ' ' + (b.innerText || '')).toLowerCase();
            if (
              (label.includes('voice') || label.includes('suara') || label.includes('speech-to-speech')) &&
              !label.includes('dictate') &&
              !label.includes('dikte') &&
              !label.includes('mute')
            ) {
              return b;
            }
          }
          // Secondary: sibling button right next to Dictate / Mic button
          for (const b of buttons) {
            const label = (b.getAttribute('aria-label') || '').toLowerCase();
            if (label.includes('dictate') || label.includes('dikte') || label.includes('microphone')) {
              const next = b.nextElementSibling;
              if (next && next.tagName === 'BUTTON') return next;
              if (b.parentElement?.nextElementSibling) {
                const siblingBtn = b.parentElement.nextElementSibling.querySelector('button') || b.parentElement.nextElementSibling;
                if (siblingBtn && siblingBtn.tagName === 'BUTTON') return siblingBtn;
              }
            }
          }
          return null;
        };

        let voiceBtn = findVoiceBtn();
        if (!voiceBtn) {
          await sleep(600);
          voiceBtn = findVoiceBtn();
        }

        if (voiceBtn) {
          voiceBtn.click();
          return 'CLICKED_VOICE';
        }
        return 'VOICE_BTN_NOT_FOUND';
      })();
    `);

    if (status === 'NEEDS_LOGIN') {
      win.show();
      win.focus();
      return {
        success: false,
        output:
          'Silakan login akun ChatGPT dulu sekali di jendela ULTRON yang muncul ya Bos! Setelah login, bilang "telepon ChatGPT" lagi.',
      };
    }

    if (status === 'CLICKED_VOICE') {
      // Keep cleanly hidden in background
      if (win.isVisible()) win.hide();
      return {
        success: true,
        output: 'CLICKED_EMBEDDED_VOICE',
      };
    }

    // Fallback: show the clean window so user can click Voice manually once if UI changed
    win.show();
    win.focus();
    return {
      success: false,
      output:
        'Jendela ChatGPT di dalam ULTRON sudah dibuka Bos, tapi tombol Voice-nya belum ketemu otomatis. Coba klik ikon voice di jendela itu ya.',
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { success: false, output: `Gagal membuka ChatGPT di dalam ULTRON: ${msg}` };
  }
}

export async function endEmbeddedChatGptVoice(): Promise<ToolResult> {
  if (!chatgptWin || chatgptWin.isDestroyed()) {
    return { success: true, output: 'NOT_RUNNING' };
  }
  try {
    await chatgptWin.webContents.executeJavaScript(`
      (() => {
        const buttons = Array.from(document.querySelectorAll('button'));
        for (const b of buttons) {
          const label = ((b.getAttribute('aria-label') || '') + ' ' + (b.getAttribute('data-testid') || '') + ' ' + (b.innerText || '')).toLowerCase();
          if (
            label.includes('end voice') ||
            label.includes('close voice') ||
            label.includes('exit voice') ||
            label.includes('hang up') ||
            label.includes('akhiri') ||
            (label.includes('close') && b.closest('[role="dialog"], [class*="voice"]'))
          ) {
            b.click();
            return 'ENDED_BTN';
          }
        }
        return 'NO_END_BTN';
      })();
    `);
    chatgptWin.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' });
    chatgptWin.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' });
    if (chatgptWin.isVisible()) chatgptWin.hide();
    return { success: true, output: 'ENDED_VOICE' };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { success: false, output: `Gagal mematikan telepon ChatGPT: ${msg}` };
  }
}

export async function showEmbeddedChatGpt(): Promise<ToolResult> {
  try {
    const win = getOrCreateChatGptWindow();
    await ensureLoaded(win);
    win.show();
    win.focus();
    return { success: true, output: 'Jendela ChatGPT di dalam ULTRON sudah ditampilkan Bos.' };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { success: false, output: `Gagal menampilkan ChatGPT: ${msg}` };
  }
}

export async function hideEmbeddedChatGpt(): Promise<ToolResult> {
  if (chatgptWin && !chatgptWin.isDestroyed() && chatgptWin.isVisible()) {
    chatgptWin.hide();
  }
  return { success: true, output: 'Jendela ChatGPT disembunyikan ke latar belakang Bos.' };
}
