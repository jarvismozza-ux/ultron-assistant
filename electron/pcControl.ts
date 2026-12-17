import { exec } from 'child_process';
import { promisify } from 'util';
import os from 'os';
import { clipboard, desktopCapturer, shell } from 'electron';

const execAsync = promisify(exec);
const isWindows = process.platform === 'win32';

export interface ToolResult {
  success: boolean;
  output: string;
  imageBase64?: string;
}

const APP_ALIASES: Record<string, string> = {
  chrome: 'chrome',
  'google chrome': 'chrome',
  edge: 'msedge',
  'microsoft edge': 'msedge',
  notepad: 'notepad',
  calculator: 'calc',
  calc: 'calc',
  kalkulator: 'calc',
  explorer: 'explorer',
  'file explorer': 'explorer',
  vscode: 'code',
  'vs code': 'code',
  code: 'code',
  cmd: 'cmd',
  terminal: 'wt',
  powershell: 'powershell',
  spotify: 'spotify:',
  settings: 'ms-settings:',
  pengaturan: 'ms-settings:',
  taskmgr: 'taskmgr',
  'task manager': 'taskmgr',
  paint: 'mspaint',
  word: 'winword',
  excel: 'excel',
  powerpoint: 'powerpnt',
};

async function runPowerShellRaw(script: string, timeoutMs = 15000): Promise<string> {
  if (!isWindows) {
    const { stdout, stderr } = await execAsync(script, { timeout: timeoutMs });
    return (stdout || stderr || '').trim();
  }
  const encoded = Buffer.from(script, 'utf16le').toString('base64');
  const { stdout, stderr } = await execAsync(
    `powershell -NoProfile -NonInteractive -EncodedCommand ${encoded}`,
    { timeout: timeoutMs }
  );
  return (stdout || stderr || '').trim();
}

export async function openApp(appName: string): Promise<ToolResult> {
  try {
    const key = appName.trim().toLowerCase();
    const target = APP_ALIASES[key] || appName.trim();

    if (isWindows) {
      await runPowerShellRaw(`Start-Process "${target.replace(/"/g, '`"')}"`);
    } else {
      await execAsync(`xdg-open "${target}" || "${target}" &`);
    }
    return { success: true, output: `Berhasil membuka aplikasi: ${appName}` };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { success: false, output: `Gagal membuka ${appName}: ${msg}` };
  }
}

export async function openUrl(url: string): Promise<ToolResult> {
  try {
    const normalized = /^https?:\/\//i.test(url) ? url : `https://${url}`;
    await shell.openExternal(normalized);
    return { success: true, output: `Membuka URL: ${normalized}` };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { success: false, output: `Gagal membuka URL: ${msg}` };
  }
}

export async function searchWeb(query: string, engine = 'google'): Promise<ToolResult> {
  try {
    const encoded = encodeURIComponent(query);
    let url = `https://www.google.com/search?q=${encoded}`;
    if (engine.toLowerCase() === 'youtube') {
      url = `https://www.youtube.com/results?search_query=${encoded}`;
    } else if (engine.toLowerCase() === 'bing') {
      url = `https://www.bing.com/search?q=${encoded}`;
    }
    await shell.openExternal(url);
    return { success: true, output: `Mencari "${query}" di ${engine}` };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { success: false, output: `Gagal mencari di web: ${msg}` };
  }
}

export async function playMusic(query: string, platform = 'youtube'): Promise<ToolResult> {
  try {
    if (platform.toLowerCase() === 'spotify') {
      const spotifyUri = `spotify:search:${encodeURIComponent(query)}`;
      await shell.openExternal(spotifyUri);
      return { success: true, output: `Membuka pencarian Spotify untuk: "${query}"` };
    }

    // Try resolving top YouTube video ID so it auto-plays directly
    try {
      const res = await fetch(
        `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
        {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36',
          },
          signal: AbortSignal.timeout(5000),
        }
      );
      if (res.ok) {
        const html = await res.text();
        const match = html.match(/"videoId":"([a-zA-Z0-9_-]{11})"/);
        if (match && match[1]) {
          const watchUrl = `https://www.youtube.com/watch?v=${match[1]}`;
          await shell.openExternal(watchUrl);
          return { success: true, output: `Memutar "${query}" di YouTube (${watchUrl})` };
        }
      }
    } catch {
      // Fallback to search page
    }

    const fallbackUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
    await shell.openExternal(fallbackUrl);
    return { success: true, output: `Membuka hasil YouTube untuk: "${query}"` };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { success: false, output: `Gagal memutar musik: ${msg}` };
  }
}

export async function mediaControl(
  action: 'play_pause' | 'next' | 'previous' | 'volume_up' | 'volume_down' | 'mute'
): Promise<ToolResult> {
  const vkMap: Record<string, number> = {
    play_pause: 0xb3,
    next: 0xb0,
    previous: 0xb1,
    mute: 0xad,
    volume_down: 0xae,
    volume_up: 0xaf,
  };

  const vk = vkMap[action];
  if (!vk) {
    return { success: false, output: `Aksi media tidak dikenal: ${action}` };
  }

  try {
    if (isWindows) {
      const repeat = action === 'volume_up' || action === 'volume_down' ? 4 : 1;
      const psScript = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class MediaKey {
  [DllImport("user32.dll")]
  public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
  public static void Press(byte vk) {
    keybd_event(vk, 0, 0, UIntPtr.Zero);
    keybd_event(vk, 0, 2, UIntPtr.Zero);
  }
}
"@
for ($i = 0; $i -lt ${repeat}; $i++) { [MediaKey]::Press(${vk}) }
`;
      await runPowerShellRaw(psScript);
      return { success: true, output: `Kontrol media "${action}" berhasil dijalankan.` };
    }
    return { success: false, output: `Kontrol media tombol Windows hanya aktif di Windows.` };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { success: false, output: `Gagal kontrol media: ${msg}` };
  }
}

export async function runPowershell(command: string): Promise<ToolResult> {
  try {
    const output = await runPowerShellRaw(command, 20000);
    return {
      success: true,
      output: output || '(Perintah selesai dijalankan tanpa output)',
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { success: false, output: `Error perintah: ${msg}` };
  }
}

export function getClipboardText(): ToolResult {
  const text = clipboard.readText();
  return {
    success: true,
    output: text ? `Isi clipboard:\n${text}` : 'Clipboard saat ini kosong.',
  };
}

export function setClipboardText(text: string): ToolResult {
  clipboard.writeText(text);
  return { success: true, output: 'Teks berhasil disalin ke clipboard.' };
}

export async function getSystemStats(): Promise<ToolResult> {
  const totalMemGb = (os.totalmem() / 1024 ** 3).toFixed(1);
  const freeMemGb = (os.freemem() / 1024 ** 3).toFixed(1);
  const usedMemGb = ((os.totalmem() - os.freemem()) / 1024 ** 3).toFixed(1);
  const cpus = os.cpus();
  const uptimeMins = Math.floor(os.uptime() / 60);

  let activeWindows = '';
  if (isWindows) {
    try {
      activeWindows = await runPowerShellRaw(
        `Get-Process | Where-Object { $_.MainWindowTitle -ne "" } | Select-Object -First 8 ProcessName, MainWindowTitle | Format-Table -AutoSize | Out-String`
      );
    } catch {
      activeWindows = '';
    }
  }

  const summary = [
    `OS: ${os.type()} ${os.release()} (${os.arch()})`,
    `Hostname: ${os.hostname()}`,
    `CPU: ${cpus[0]?.model || 'Unknown'} (${cpus.length} cores)`,
    `RAM: ${usedMemGb} GB / ${totalMemGb} GB terpakai (${freeMemGb} GB bebas)`,
    `Uptime: ${Math.floor(uptimeMins / 60)}j ${uptimeMins % 60}m`,
    activeWindows ? `\nJendela Aktif:\n${activeWindows}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return { success: true, output: summary };
}

export async function captureScreen(): Promise<ToolResult> {
  try {
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: { width: 1280, height: 720 },
    });
    if (!sources.length) {
      return { success: false, output: 'Tidak ada layar yang terdeteksi untuk ditangkap.' };
    }
    const jpegBuffer = sources[0].thumbnail.toJPEG(80);
    const base64 = jpegBuffer.toString('base64');
    return {
      success: true,
      output: 'Screenshot layar berhasil diambil.',
      imageBase64: base64,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { success: false, output: `Gagal mengambil screenshot layar: ${msg}` };
  }
}
