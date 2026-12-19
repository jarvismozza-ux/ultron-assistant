import { exec, execFile } from 'child_process';
import fs from 'fs/promises';
import path from 'path';
import { promisify } from 'util';
import os from 'os';
import { BrowserWindow, clipboard, desktopCapturer, screen, shell } from 'electron';

const execAsync = promisify(exec);
const execFileAsync = promisify(execFile);
const isWindows = process.platform === 'win32';
let bgMusicWindow: BrowserWindow | null = null;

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

export type SearchMode = 'listing' | 'research' | 'knowledge';

export interface ActiveWindowBrief {
  hwnd: number;
  processName: string;
  windowTitle: string;
  isBrowser: boolean;
}

export interface ScreenElementItem {
  name: string;
  type:
    | 'link'
    | 'button'
    | 'input'
    | 'combobox'
    | 'tab'
    | 'menu'
    | 'listitem'
    | 'checkbox'
    | 'ocr_line';
  url?: string;
  x: number;
  y: number;
  w?: number;
  h?: number;
  value?: string;
  isAd?: boolean;
}

export interface OpenWindowItem {
  hwnd: number;
  pid: number;
  processName: string;
  windowTitle: string;
  isMinimized: boolean;
  isBrowser: boolean;
}

export type ScreenKeyAction =
  | 'enter'
  | 'escape'
  | 'tab'
  | 'backspace'
  | 'delete'
  | 'space'
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'page_down'
  | 'page_up'
  | 'home'
  | 'end'
  | 'close_tab'
  | 'new_tab'
  | 'next_tab'
  | 'prev_tab'
  | 'reopen_tab'
  | 'address_bar'
  | 'copy'
  | 'paste'
  | 'cut'
  | 'save'
  | 'undo'
  | 'redo'
  | 'select_all'
  | 'find'
  | 'print'
  | 'close_window'
  | 'switch_window'
  | 'zoom_in'
  | 'zoom_out'
  | 'zoom_reset'
  | 'fullscreen';

export interface ScreenSnapshot {
  success: boolean;
  hwnd: number;
  processName: string;
  windowTitle: string;
  url: string;
  ocrText: string;
  uiaText: string;
  combinedText: string;
  elements: ScreenElementItem[];
  error?: string;
}

export interface WebPageDigest {
  title: string;
  url: string;
  domain: string;
  snippet: string;
  content: string;
  loaded: boolean;
}

export interface ToolResult {
  success: boolean;
  output: string;
  imageBase64?: string;
  files?: string[];
  links?: WebLinkItem[];
}

const APP_ALIASES: Record<string, string> = {
  browser: 'chrome',
  peramban: 'chrome',
  chrome: 'chrome',
  'google chrome': 'chrome',
  edge: 'msedge',
  'microsoft edge': 'msedge',
  firefox: 'firefox',
  brave: 'brave',
  notepad: 'notepad',
  calculator: 'calc',
  calc: 'calc',
  kalkulator: 'calc',
  explorer: 'explorer',
  'file explorer': 'explorer',
  'file manager': 'explorer',
  folder: 'explorer',
  vscode: 'code',
  'vs code': 'code',
  code: 'code',
  cmd: 'cmd',
  terminal: 'wt',
  powershell: 'powershell',
  spotify: 'spotify:',
  whatsapp: 'whatsapp:',
  wa: 'whatsapp:',
  settings: 'ms-settings:',
  pengaturan: 'ms-settings:',
  taskmgr: 'taskmgr',
  'task manager': 'taskmgr',
  paint: 'mspaint',
  word: 'winword',
  'microsoft word': 'winword',
  'ms word': 'winword',
  excel: 'excel',
  'microsoft excel': 'excel',
  'ms excel': 'excel',
  powerpoint: 'powerpnt',
  ppt: 'powerpnt',
  discord: 'discord',
  telegram: 'telegram',
  steam: 'steam:',
  downloads: 'shell:Downloads',
  download: 'shell:Downloads',
  documents: 'shell:Personal',
  dokumen: 'shell:Personal',
  desktop: 'shell:Desktop',
  pictures: 'shell:My Pictures',
  gambar: 'shell:My Pictures',
  music: 'shell:My Music',
  musik: 'shell:My Music',
  videos: 'shell:My Video',
  video: 'shell:My Video',
};

const PROCESS_ALIASES: Record<string, string[]> = {
  browser: ['chrome', 'msedge', 'brave', 'firefox', 'opera', 'vivaldi'],
  peramban: ['chrome', 'msedge', 'brave', 'firefox', 'opera', 'vivaldi'],
  chrome: ['chrome'],
  'google chrome': ['chrome'],
  edge: ['msedge'],
  'microsoft edge': ['msedge'],
  firefox: ['firefox'],
  brave: ['brave'],
  word: ['winword'],
  'microsoft word': ['winword'],
  'ms word': ['winword'],
  excel: ['excel'],
  'microsoft excel': ['excel'],
  'ms excel': ['excel'],
  powerpoint: ['powerpnt'],
  ppt: ['powerpnt'],
  notepad: ['notepad'],
  explorer: ['explorer'],
  'file explorer': ['explorer'],
  folder: ['explorer'],
  vscode: ['code'],
  'vs code': ['code'],
  code: ['code'],
  whatsapp: ['whatsapp'],
  wa: ['whatsapp'],
  telegram: ['telegram'],
  discord: ['discord'],
  spotify: ['spotify'],
  paint: ['mspaint'],
  cmd: ['cmd'],
  terminal: ['windowsterminal', 'wt', 'conhost'],
  powershell: ['powershell', 'pwsh'],
  kalkulator: ['calculator', 'calc', 'applicationframehost'],
  calculator: ['calculator', 'calc', 'applicationframehost'],
  settings: ['systemsettings'],
  pengaturan: ['systemsettings'],
  'task manager': ['taskmgr'],
  taskmgr: ['taskmgr'],
};

function matchOpenWindows(windows: OpenWindowItem[], target: string): OpenWindowItem[] {
  const clean = target.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!clean) return [];
  if (clean === 'browser' || clean === 'peramban') {
    return windows.filter((w) => w.isBrowser);
  }
  const aliasProcs = PROCESS_ALIASES[clean];
  if (aliasProcs && aliasProcs.length > 0) {
    const byProc = windows.filter((w) => {
      const pn = w.processName.toLowerCase();
      return aliasProcs.some((a) => pn === a || pn.includes(a));
    });
    if (byProc.length > 0) return byProc;
    // Special fallback for UWP calculator titled "Calculator"/"Kalkulator"
    if (clean === 'kalkulator' || clean === 'calculator') {
      return windows.filter((w) => /calculator|kalkulator/i.test(w.windowTitle));
    }
  }
  const exactOrSubProc = windows.filter((w) => w.processName.toLowerCase().includes(clean));
  if (exactOrSubProc.length > 0) return exactOrSubProc;
  return windows.filter((w) => w.windowTitle.toLowerCase().includes(clean));
}

async function runPowerShellRaw(script: string, timeoutMs = 15000): Promise<string> {
  if (!isWindows) {
    const { stdout, stderr } = await execAsync(script, { timeout: timeoutMs, windowsHide: true });
    return (stdout || stderr || '').trim();
  }
  const tmpFile = path.join(
    os.tmpdir(),
    `ultron_ps_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.ps1`
  );
  await fs.writeFile(tmpFile, '\uFEFF' + script, 'utf8');
  try {
    const { stdout, stderr } = await execFileAsync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-WindowStyle',
        'Hidden',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        tmpFile,
      ],
      { timeout: timeoutMs, windowsHide: true }
    );
    return (stdout || stderr || '').trim();
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
}

export async function openApp(appName: string): Promise<ToolResult> {
  try {
    const rawName = appName.trim();
    const key = rawName.toLowerCase();
    const target = APP_ALIASES[key] || rawName;
    const safeTarget = target.replace(/"/g, '`"');
    const safeRaw = rawName.replace(/"/g, '`"');

    if (isWindows) {
      const psLauncher = `
$ErrorActionPreference = 'Stop'
$target = "${safeTarget}"
$raw = "${safeRaw}"

# 1. Direct known paths for Chrome / Edge / Discord
$knownPaths = @{
  "chrome" = @(
    "$env:ProgramFiles\\Google\\Chrome\\Application\\chrome.exe",
    "\${env:ProgramFiles(x86)}\\Google\\Chrome\\Application\\chrome.exe",
    "$env:LOCALAPPDATA\\Google\\Chrome\\Application\\chrome.exe"
  )
  "msedge" = @(
    "\${env:ProgramFiles(x86)}\\Microsoft\\Edge\\Application\\msedge.exe",
    "$env:ProgramFiles\\Microsoft\\Edge\\Application\\msedge.exe"
  )
}
if ($knownPaths.ContainsKey($target.ToLower())) {
  foreach ($p in $knownPaths[$target.ToLower()]) {
    if ($p -and (Test-Path $p)) {
      Start-Process $p
      Write-Output "OK:$p"
      exit 0
    }
  }
}

# 2. Try direct Start-Process (handles URI schemes like spotify:, whatsapp:, App Paths, PATH)
try {
  Start-Process $target
  Write-Output "OK:$target"
  exit 0
} catch {}

# 3. Search Windows Start Menu shortcuts (.lnk)
$startMenuDirs = @(
  "$env:APPDATA\\Microsoft\\Windows\\Start Menu\\Programs",
  "$env:ProgramData\\Microsoft\\Windows\\Start Menu\\Programs"
)
$lnk = Get-ChildItem -Path $startMenuDirs -Recurse -Filter "*.lnk" -ErrorAction SilentlyContinue |
  Where-Object { $_.BaseName -like "*$raw*" } |
  Select-Object -First 1
if ($lnk) {
  Start-Process $lnk.FullName
  Write-Output "OK:$($lnk.BaseName)"
  exit 0
}

# 4. Search UWP / Microsoft Store apps via Get-StartApps
$uwp = Get-StartApps | Where-Object { $_.Name -like "*$raw*" } | Select-Object -First 1
if ($uwp) {
  Start-Process "explorer.exe" "shell:AppsFolder\\$($uwp.AppID)"
  Write-Output "OK:$($uwp.Name)"
  exit 0
}

throw "Aplikasi '$raw' tidak ditemukan di PC."
`;
      const out = await runPowerShellRaw(psLauncher, 15000);
      return { success: true, output: `Berhasil membuka ${rawName} (${out})` };
    } else {
      await execAsync(`xdg-open "${target}" || "${target}" &`);
      return { success: true, output: `Berhasil membuka aplikasi: ${rawName}` };
    }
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

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&#x27;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) ? String.fromCharCode(code) : ' ';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCharCode(code) : ' ';
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function extractDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, '');
  } catch {
    return '';
  }
}

function cleanResultUrl(rawHref: string): string | null {
  try {
    let href = rawHref.trim().replace(/&amp;/gi, '&');
    if (!href) return null;
    if (href.startsWith('//')) {
      href = `https:${href}`;
    }

    if (href.includes('duckduckgo.com/l/')) {
      const parsed = new URL(href.startsWith('http') ? href : `https://duckduckgo.com${href}`);
      const uddg = parsed.searchParams.get('uddg');
      if (uddg) {
        href = decodeURIComponent(uddg);
      }
    } else if (href.includes('bing.com/ck/a')) {
      const parsed = new URL(href.startsWith('http') ? href : `https://www.bing.com${href}`);
      const uParam = parsed.searchParams.get('u');
      if (uParam && uParam.startsWith('a1')) {
        let b64 = uParam.slice(2).replace(/-/g, '+').replace(/_/g, '/');
        while (b64.length % 4 !== 0) b64 += '=';
        const decoded = Buffer.from(b64, 'base64').toString('utf8');
        if (/^https?:\/\//i.test(decoded)) {
          href = decoded;
        }
      }
    }

    if (!/^https?:\/\//i.test(href)) return null;
    const low = href.toLowerCase();
    if (low.includes('duckduckgo.com/') || low.includes('bing.com/ck/') || isAdUrl(low)) {
      return null;
    }
    return href;
  } catch {
    return null;
  }
}

export function isAdUrl(rawUrl: string): boolean {
  const low = (rawUrl || '').toLowerCase();
  if (!low) return false;
  return (
    low.includes('google.com/aclk') ||
    low.includes('googleadservices.com') ||
    low.includes('googlesyndication.com') ||
    low.includes('doubleclick.net') ||
    low.includes('adservice.google') ||
    low.includes('bing.com/aclick') ||
    low.includes('ads.yahoo.com') ||
    low.includes('taboola.com') ||
    low.includes('outbrain.com') ||
    low.includes('mgid.com') ||
    low.includes('criteo.com') ||
    low.includes('adnxs.com') ||
    low.includes('amazon-adsystem.com') ||
    low.includes('revcontent.com') ||
    low.includes('pubmatic.com') ||
    low.includes('rubiconproject.com') ||
    low.includes('openx.net') ||
    low.includes('media.net') ||
    low.includes('adform.net') ||
    low.includes('adsrvr.org') ||
    low.includes('propellerads') ||
    low.includes('adsterra') ||
    low.includes('yandex.ru/clck') ||
    low.includes('/pagead/') ||
    low.includes('/ads/click') ||
    low.includes('adclick') ||
    low.includes('clickserve') ||
    low.includes('utm_medium=cpc') ||
    low.includes('utm_medium=paid') ||
    low.includes('gclid=') ||
    low.includes('msclkid=')
  );
}

export function isAdOrSponsoredElement(el: ScreenElementItem): boolean {
  if (el.isAd) return true;
  if (el.url && isAdUrl(el.url)) return true;
  const name = (el.name || '').trim();
  if (!name) return false;
  if (
    /^(?:sponsored|bersponsor|iklan|ad\s*[·:|•-]|\[ad\]|\(ad\)|advertisement|promoted|dipromosikan|tautan bersponsor|hasil bersponsor|sponsored result|adchoices|pilihan iklan|mengapa iklan ini|why this ad)\b/i.test(
      name
    )
  ) {
    return true;
  }
  if (
    /\b(?:bersponsor|sponsored|advertisement|adchoices|mengapa iklan ini|why this ad|google ads|tautan bersponsor|hasil bersponsor)\b/i.test(
      name
    )
  ) {
    return true;
  }
  return false;
}

function isBotOrCaptchaWall(text: string): boolean {
  const low = text.toLowerCase().trim();
  if (!low) return true;
  if (
    low.includes('attention required! | cloudflare') ||
    low.includes('enable javascript and cookies to continue') ||
    low.includes('just a moment...')
  ) {
    return true;
  }
  if (low.length < 900) {
    return (
      low.includes('verify you are human') ||
      low.includes('just a moment') ||
      low.includes('captcha') ||
      low.includes('recaptcha') ||
      low.includes('access denied') ||
      low.includes('checking your browser')
    );
  }
  return false;
}

async function fetchDuckDuckGoResults(query: string, limit = 5): Promise<WebLinkItem[]> {
  try {
    const res = await fetch(
      `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}&kl=id-id`,
      {
        headers: {
          'User-Agent': BROWSER_UA,
          'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8',
        },
        signal: AbortSignal.timeout(7000),
      }
    );
    const items: WebLinkItem[] = [];
    const seen = new Set<string>();

    if (res.status === 200) {
      const html = await res.text();
      const blocks = html.split(/(?=<div[^>]*class="[^"]*(?:result\s|links_main)[^"]*")/i);

      for (const block of blocks) {
        if (block.includes('result--ad') || block.includes('duckduckgo.com/y.js')) continue;
        const titleMatch = block.match(
          /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i
        );
        if (!titleMatch) continue;
        const cleanedUrl = cleanResultUrl(titleMatch[1]);
        if (!cleanedUrl || seen.has(cleanedUrl)) continue;
        const title = decodeHtmlEntities(titleMatch[2]);
        if (!title) continue;

        const snippetMatch = block.match(
          /<(?:a|div)[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div)>/i
        );
        const snippet = snippetMatch ? decodeHtmlEntities(snippetMatch[1]) : '';
        seen.add(cleanedUrl);
        items.push({
          title,
          url: cleanedUrl,
          snippet,
          domain: extractDomain(cleanedUrl),
        });
        if (items.length >= limit) break;
      }
    }

    if (items.length === 0) {
      const liteRes = await fetch(
        `https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(query)}&kl=id-id`,
        {
          headers: {
            'User-Agent': BROWSER_UA,
            'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8',
          },
          signal: AbortSignal.timeout(6500),
        }
      );
      if (liteRes.status === 200) {
        const liteHtml = await liteRes.text();
        const linkRegex =
          /<a[^>]*class="[^"]*result-link[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
        let m: RegExpExecArray | null;
        while ((m = linkRegex.exec(liteHtml)) !== null) {
          const cleanedUrl = cleanResultUrl(m[1]);
          if (!cleanedUrl || seen.has(cleanedUrl)) continue;
          const title = decodeHtmlEntities(m[2]);
          if (!title) continue;
          const tail = liteHtml.slice(m.index, m.index + 1200);
          const snipMatch = tail.match(/class="[^"]*result-snippet[^"]*"[^>]*>([\s\S]*?)<\/td>/i);
          const snippet = snipMatch ? decodeHtmlEntities(snipMatch[1]) : '';
          seen.add(cleanedUrl);
          items.push({
            title,
            url: cleanedUrl,
            snippet,
            domain: extractDomain(cleanedUrl),
          });
          if (items.length >= limit) break;
        }
      }
    }

    return items;
  } catch {
    return [];
  }
}

async function fetchBingResults(query: string, limit = 5): Promise<WebLinkItem[]> {
  try {
    const res = await fetch(
      `https://www.bing.com/search?q=${encodeURIComponent(query)}&mkt=id-ID&setlang=id&cc=ID`,
      {
        headers: {
          'User-Agent': BROWSER_UA,
          'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8',
        },
        signal: AbortSignal.timeout(7000),
      }
    );
    if (!res.ok) return [];
    const html = await res.text();
    const blocks = html.split(/<li[^>]*class="[^"]*\bb_algo\b[^"]*"[^>]*>/i).slice(1);
    const items: WebLinkItem[] = [];
    const seen = new Set<string>();

    for (const block of blocks) {
      const linkMatch = block.match(
        /<h2[^>]*>[\s\S]*?<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i
      );
      if (!linkMatch) continue;
      const cleanedUrl = cleanResultUrl(linkMatch[1]);
      if (!cleanedUrl || seen.has(cleanedUrl)) continue;
      const title = decodeHtmlEntities(linkMatch[2]);
      if (!title) continue;

      const snippetMatch = block.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
      const snippet = snippetMatch ? decodeHtmlEntities(snippetMatch[1]) : '';
      seen.add(cleanedUrl);
      items.push({
        title,
        url: cleanedUrl,
        snippet,
        domain: extractDomain(cleanedUrl),
      });
      if (items.length >= limit) break;
    }
    return items;
  } catch {
    return [];
  }
}

async function fetchResultsViaHiddenWindow(query: string, limit = 5): Promise<WebLinkItem[]> {
  let win: BrowserWindow | null = null;
  try {
    win = new BrowserWindow({
      show: false,
      width: 1024,
      height: 768,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
      },
    });
    const url = `https://www.bing.com/search?q=${encodeURIComponent(query)}&mkt=id-ID&setlang=id&cc=ID`;
    await Promise.race([
      win.loadURL(url, { userAgent: BROWSER_UA }),
      new Promise<void>((resolve) => setTimeout(resolve, 7500)),
    ]);
    await new Promise((r) => setTimeout(r, 700));

    const rawItems = (await Promise.race([
      win.webContents.executeJavaScript(`
        (() => {
          const text = (document.body?.innerText || '').toLowerCase();
          if (text.length < 900 && (text.includes('verify you are human') || text.includes('captcha') || text.includes('just a moment'))) {
            return [];
          }
          const out = [];
          const nodes = document.querySelectorAll('li.b_algo');
          for (const li of nodes) {
            const a = li.querySelector('h2 a');
            if (!a || !a.href) continue;
            const title = (a.innerText || '').trim();
            const p = li.querySelector('.b_caption p, p');
            const snippet = (p?.innerText || '').trim();
            if (title) out.push({ title, url: a.href, snippet });
            if (out.length >= 8) break;
          }
          return out;
        })();
      `),
      new Promise<Array<{ title: string; url: string; snippet: string }>>((resolve) =>
        setTimeout(() => resolve([]), 2500)
      ),
    ])) as Array<{ title: string; url: string; snippet: string }>;

    const items: WebLinkItem[] = [];
    const seen = new Set<string>();
    for (const row of rawItems || []) {
      const cleaned = cleanResultUrl(row.url);
      if (!cleaned || seen.has(cleaned)) continue;
      seen.add(cleaned);
      items.push({
        title: row.title,
        url: cleaned,
        snippet: row.snippet || '',
        domain: extractDomain(cleaned),
      });
      if (items.length >= limit) break;
    }
    return items;
  } catch {
    return [];
  } finally {
    if (win && !win.isDestroyed()) {
      win.destroy();
    }
  }
}

const FOREIGN_CJK_RE = /[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/;
const FOREIGN_SPAM_DOMAINS = [
  'baidu.com',
  'zhihu.com',
  'csdn.net',
  'sina.com',
  'sohu.com',
  '163.com',
  'qq.com',
  'jianshu.com',
  'cnblogs.com',
  'bilibili.com',
  'sogou.com',
  '360.cn',
];

export function isForeignCjkSpam(
  url: string,
  title: string,
  snippet: string,
  query = ''
): boolean {
  if (FOREIGN_CJK_RE.test(query)) return false;
  const uLow = (url || '').toLowerCase();
  if (FOREIGN_SPAM_DOMAINS.some((d) => uLow.includes(d))) return true;
  if (FOREIGN_CJK_RE.test(`${title || ''} ${snippet || ''}`)) return true;
  return false;
}

export async function searchWebSmart(query: string, limit = 5): Promise<WebLinkItem[]> {
  const filterClean = (items: WebLinkItem[]) =>
    items.filter((r) => !isForeignCjkSpam(r.url, r.title, r.snippet || '', query));

  const results = filterClean(await fetchDuckDuckGoResults(query, limit));
  const seen = new Set(results.map((r) => r.url));

  if (results.length < 2) {
    const bingItems = filterClean(await fetchBingResults(query, limit));
    for (const item of bingItems) {
      if (!seen.has(item.url)) {
        seen.add(item.url);
        results.push(item);
        if (results.length >= limit) break;
      }
    }
  }

  if (results.length === 0) {
    const fallbackItems = filterClean(await fetchResultsViaHiddenWindow(query, limit));
    for (const item of fallbackItems) {
      if (!seen.has(item.url)) {
        seen.add(item.url);
        results.push(item);
        if (results.length >= limit) break;
      }
    }
  }

  return results.slice(0, limit);
}

const EDITORIAL_DOMAINS = [
  'tripadvisor.',
  'kompas.com',
  'detik.com',
  'cnnindonesia.com',
  'idntimes.com',
  'kumparan.com',
  'liputan6.com',
  'tempo.co',
  'cnbcindonesia.com',
  'pergikuliner.com',
  'carisinyal.com',
  'pricebook.co.id',
  'popbela.com',
  'hipwee.com',
  'wikipedia.org',
  'google.com/maps',
  'oto.com',
  'gridoto.com',
  'otodriver.com',
  'autonetmagz.com',
  'jagatreview.com',
  'gsmarena.com',
  'katadata.co.id',
  'suara.com',
  'sindonews.com',
  'merdeka.com',
  'viva.co.id',
  'brilio.net',
  'my-best.id',
  'mobil123.com/berita',
  'carmudi.co.id/journal',
  'autofun.co.id/berita',
];

const GENERIC_AGGREGATOR_DOMAINS = [
  'traveloka.com',
  'tiket.com',
  'agoda.com',
  'booking.com',
  'hotels.com',
  'hotelmurah.com',
  'pegipegi.com',
  'trivago.',
  'expedia.',
  'airbnb.',
  'tokopedia.com',
  'shopee.co.id',
  'lazada.co.id',
  'blibli.com',
  'mobil123.com',
  'olx.co.id',
  'carmudi.co.id',
  'carsome.id',
  'caroline.id',
  'moladin.com',
  'seva.id',
  'carro.id',
  'bukalapak.com',
  'zalora.',
  'rumah123.com',
  'lamudi.co.id',
  '99.co',
  'jobstreet.',
  'glints.com',
  'kalibrr.com',
  'priceza.',
  'iprice.',
  'bhinneka.com',
  'jakartanotebook.com',
];

const LISTING_DOMAINS = [
  'rumah123.com',
  'lamudi.co.id',
  '99.co',
  'olx.co.id',
  'pinhome.id',
  'brighton.co.id',
  'era.co.id',
  'raywhite.co.id',
  'mamikos.com',
  'rukita.co',
  'mobil123.com',
  'carmudi.co.id',
  'carsome.id',
  'caroline.id',
  'moladin.com',
  'seva.id',
  'carro.id',
  'tokopedia.com',
  'shopee.co.id',
  'blibli.com',
  'bukalapak.com',
  'lazada.co.id',
  'traveloka.com',
  'tiket.com',
  'agoda.com',
  'booking.com',
];

const RECOM_KEYWORDS = [
  'rekomendasi',
  'terbaik',
  'best',
  'top',
  'review',
  'harga',
  'rating',
  'murah',
  'populer',
  'favorit',
  'bintang',
  'daftar',
  'pilihan',
];

const PENALTY_PATTERNS = [
  'facebook.com/login',
  'instagram.com',
  'tiktok.com',
  'pinterest.',
  'linkedin.com/login',
  '.pdf',
];

const RANK_STOPWORDS = new Set([
  'di',
  'ke',
  'dari',
  'yang',
  'yg',
  'dan',
  'atau',
  'untuk',
  'buat',
  'cari',
  'cariin',
  'carikan',
  'jual',
  'sewa',
  'harga',
  'murah',
  'terbaik',
  'rekomendasi',
  'meter',
  'persegi',
]);

export function isDefinitionOrNoiseLink(
  link: WebLinkItem,
  query = '',
  mode: SearchMode = 'research'
): boolean {
  if (
    mode === 'knowledge' ||
    /\b(apa\s+itu|pengertian|definisi|arti\s+kata|konsep|fungsi|sejarah|rumus|teori|wikipedia|makalah|pelajaran)\b/i.test(
      query
    )
  ) {
    return false;
  }

  const urlDomain = `${link.url || ''} ${link.domain || ''}`.toLowerCase();
  const titleLow = (link.title || '').toLowerCase();

  if (
    /(\/literasi\/|wikipedia\.org|kbbi\.|brainly\.|ruangguru\.com|zenius\.net|quipper\.com|tanahair\.indonesia\.go\.id|geoportal\.|kumparan\.com\/pengertian)/i.test(
      urlDomain
    )
  ) {
    return true;
  }

  if (
    /\b(pengertian|definisi|apa\s+itu|arti\s+kata|konsep\s+dan\s+fungsi|lapisan\s+tanah|unsur\s+hara|klasifikasi\s+tanah|geoportal)\b/i.test(
      titleLow
    )
  ) {
    return true;
  }

  return false;
}

export function isGenericPortalLink(
  link: WebLinkItem,
  query = '',
  mode: SearchMode = 'research'
): boolean {
  const combinedUrl = `${link.url || ''} ${link.domain || ''}`.toLowerCase();
  let pathname = '';
  let search = '';
  let hostname = '';
  try {
    const parsed = new URL(
      /^https?:\/\//i.test(link.url || '') ? link.url : `https://${link.url || link.domain || ''}`
    );
    pathname = parsed.pathname.toLowerCase();
    search = parsed.search || '';
    hostname = parsed.hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    hostname = (link.domain || '').toLowerCase().replace(/^www\./, '');
  }

  const rootBrand = hostname.split('.')[0] || '';
  if (rootBrand.length >= 3 && query.toLowerCase().includes(rootBrand)) {
    return false;
  }

  const segments = pathname.split('/').filter(Boolean);
  const lastSlug = segments[segments.length - 1] || '';
  const isEditorialPath =
    /(berita|artikel|article|news|review|ulasan|blog|tips|panduan|guide|rekomendasi|terbaik|best|daftar|spesifikasi|journal|otomotif|lifestyle|travel)\b/i.test(
      pathname
    ) &&
    (segments.length >= 2 || lastSlug.length >= 18);
  if (isEditorialPath) {
    return false;
  }

  const isBareOrEmptyHub =
    (segments.length === 0 && !search) ||
    (segments.length === 1 &&
      /^(id|en|id-id|en-us|home|index\.html?|jual|beli|sewa|hotel|mobil|properti|tanah|search|cari)$/i.test(
        segments[0]
      ) &&
      !search) ||
    (segments.length === 2 &&
      /^(id|en|id-id|en-us)$/i.test(segments[0]) &&
      /^(hotel|mobil|properti|tanah|jual|beli|sewa|home)$/i.test(segments[1]) &&
      !search);

  if (mode === 'listing') {
    return isBareOrEmptyHub;
  }

  if (mode === 'research') {
    if (GENERIC_AGGREGATOR_DOMAINS.some((d) => combinedUrl.includes(d))) {
      return true;
    }

    const metaText = `${link.title || ''} ${link.snippet || ''}`;
    if (
      isBareOrEmptyHub &&
      /\b(marketplace|jual\s+beli|situs\s+(?:jual|booking|belanja)|toko\s+online|portal\s+(?:otomotif|properti|kerja)|pesan\s+hotel|cari\s+.+\s+baru\s*(?:&|dan)\s*bekas|belanja\s+online|platform\s+jual)\b/i.test(
        metaText
      )
    ) {
      return true;
    }
  }

  return false;
}

export function rankRecommendedLinks(
  query: string,
  links: WebLinkItem[],
  mode: SearchMode = 'research'
): WebLinkItem[] {
  const tokens = query
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.replace(/[^a-z0-9]/g, ''))
    .filter((t) => t.length >= 2 && !RANK_STOPWORDS.has(t));

  return links
    .map((item, idx) => {
      let score = (links.length - idx) * 2;
      const titleLow = (item.title || '').toLowerCase();
      const snippetLow = (item.snippet || '').toLowerCase();
      const urlLow = (item.url || '').toLowerCase();

      let matchedTokens = 0;
      for (const tk of tokens) {
        let hit = false;
        if (titleLow.includes(tk)) {
          score += 4;
          hit = true;
        }
        if (snippetLow.includes(tk)) {
          score += 2;
          hit = true;
        }
        if (urlLow.includes(tk)) {
          score += 3;
          hit = true;
        }
        if (hit) matchedTokens++;
      }
      if (tokens.length >= 2 && matchedTokens === 0) {
        score -= 8;
      } else if (matchedTokens >= 2) {
        score += 6;
      }

      if (isAdUrl(urlLow) || /\b(sponsored|bersponsor|advertisement|dipromosikan|tautan bersponsor)\b/i.test(titleLow)) {
        score -= 60;
      }
      if (isDefinitionOrNoiseLink(item, query, mode)) {
        score -= 18;
      }
      if (isGenericPortalLink(item, query, mode)) {
        score -= 10;
      }

      if (mode === 'listing') {
        if (
          LISTING_DOMAINS.some((d) => urlLow.includes(d)) &&
          !isGenericPortalLink(item, query, 'listing')
        ) {
          score += 9;
        }
        if (
          /\b(dijual|jual|sewa|disewakan|rp\s?\d|juta|miliar|m2|m²|shm|hgb|nego|kavling|bekas|unit|lt\s*\d)\b/i.test(
            `${titleLow} ${snippetLow}`
          )
        ) {
          score += 6;
        }
      } else {
        if (EDITORIAL_DOMAINS.some((d) => urlLow.includes(d))) {
          score += 7;
        }
        if (
          /\b\d+\s+(?:hotel|tempat|laptop|hp|villa|resort|restoran|wisata|rekomendasi|pilihan|mobil|motor|suv|mpv|smartphone|kamera|cafe|produk|brand|merk|aplikasi)\b/i.test(
            titleLow
          ) ||
          /\b(daftar|ulasan|review|terbaik|rekomendasi)\b/i.test(titleLow)
        ) {
          score += 6;
        }
        if (RECOM_KEYWORDS.some((kw) => titleLow.includes(kw) || snippetLow.includes(kw))) {
          score += 2;
        }
        if (/\b(deals|discounts|booking|promo|sewa|pesan)\b/i.test(titleLow)) {
          score -= 3;
        }
      }

      if (PENALTY_PATTERNS.some((p) => urlLow.includes(p))) {
        score -= 8;
      }
      return { item: { ...item }, score };
    })
    .sort((a, b) => b.score - a.score)
    .map((x) => x.item);
}

export function filterNonGenericLinks(
  links: WebLinkItem[],
  query = '',
  mode: SearchMode = 'research'
): WebLinkItem[] {
  const clean = links.filter(
    (l) => !isDefinitionOrNoiseLink(l, query, mode) && !isGenericPortalLink(l, query, mode)
  );
  if (clean.length > 0) return clean;
  const noDef = links.filter((l) => !isDefinitionOrNoiseLink(l, query, mode));
  return noDef.length > 0 ? noDef : links;
}

export async function fetchPageContent(link: WebLinkItem): Promise<WebPageDigest> {
  const domain = link.domain || extractDomain(link.url);
  let title = link.title;
  const snippet = link.snippet || '';
  let content = '';

  try {
    const res = await fetch(link.url, {
      headers: {
        'User-Agent': BROWSER_UA,
        'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8',
      },
      signal: AbortSignal.timeout(6000),
    });
    const ctype = (res.headers.get('content-type') || '').toLowerCase();
    if (res.ok && (!ctype || ctype.includes('text/html') || ctype.includes('text/plain'))) {
      const html = await res.text();
      const tMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      if (tMatch?.[1]) {
        const parsedTitle = decodeHtmlEntities(tMatch[1]);
        if (parsedTitle) title = parsedTitle;
      }
      const metaMatch = html.match(
        /<meta[^>]*name=["']description["'][^>]*content=["']([^"']+)["']/i
      );
      const metaDesc = metaMatch?.[1] ? decodeHtmlEntities(metaMatch[1]) : '';

      const strippedHtml = html
        .replace(/<!--[\s\S]*?-->/g, ' ')
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
        .replace(/<svg[\s\S]*?<\/svg>/gi, ' ')
        .replace(/<nav[\s\S]*?<\/nav>/gi, ' ')
        .replace(/<footer[\s\S]*?<\/footer>/gi, ' ')
        .replace(/<header[\s\S]*?<\/header>/gi, ' ');

      const bodyText = decodeHtmlEntities(strippedHtml);
      if (isBotOrCaptchaWall(bodyText)) {
        return {
          title,
          url: link.url,
          domain,
          snippet,
          content: snippet || metaDesc,
          loaded: false,
        };
      }
      content = [metaDesc, bodyText].filter(Boolean).join('. ');
    }
  } catch {
    // ignore fetch error and consider fallback
  }

  if (content.length < 220 && !isBotOrCaptchaWall(content)) {
    let win: BrowserWindow | null = null;
    try {
      win = new BrowserWindow({
        show: false,
        width: 1024,
        height: 768,
        webPreferences: {
          nodeIntegration: false,
          contextIsolation: true,
        },
      });
      await Promise.race([
        win.loadURL(link.url, { userAgent: BROWSER_UA }),
        new Promise<void>((resolve) => setTimeout(resolve, 6000)),
      ]);
      const extracted = (await Promise.race([
        win.webContents.executeJavaScript(`
          (() => {
            const text = (document.body?.innerText || '').replace(/\\s+/g, ' ').trim();
            return { title: document.title || '', text };
          })();
        `),
        new Promise<{ title: string; text: string }>((resolve) =>
          setTimeout(() => resolve({ title: '', text: '' }), 2000)
        ),
      ])) as { title: string; text: string };

      if (extracted?.text) {
        if (isBotOrCaptchaWall(extracted.text)) {
          return {
            title,
            url: link.url,
            domain,
            snippet,
            content: snippet,
            loaded: false,
          };
        }
        if (extracted.title) title = extracted.title;
        if (extracted.text.length > content.length) {
          content = extracted.text;
        }
      }
    } catch {
      // ignore BrowserWindow fallback error
    } finally {
      if (win && !win.isDestroyed()) {
        win.destroy();
      }
    }
  }

  const finalContent = (content || snippet).slice(0, 2200);
  return {
    title,
    url: link.url,
    domain,
    snippet,
    content: finalContent,
    loaded: finalContent.length >= 160,
  };
}

export function stopBackgroundMusic(): ToolResult {
  if (bgMusicWindow && !bgMusicWindow.isDestroyed()) {
    bgMusicWindow.close();
    bgMusicWindow = null;
    return { success: true, output: 'Musik latar dihentikan.' };
  }
  return { success: false, output: 'Tidak ada musik latar yang sedang diputar.' };
}

export async function playMusic(query: string, platform = 'youtube'): Promise<ToolResult> {
  try {
    if (platform.toLowerCase() === 'spotify') {
      const spotifyUri = `spotify:search:${encodeURIComponent(query)}`;
      await shell.openExternal(spotifyUri);
      return { success: true, output: `Membuka pencarian Spotify untuk: "${query}"` };
    }

    // Try resolving top YouTube video ID and play in hidden background window (zero focus stealing!)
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
          const watchUrl = `https://www.youtube.com/watch?v=${match[1]}&autoplay=1`;
          if (bgMusicWindow && !bgMusicWindow.isDestroyed()) {
            bgMusicWindow.close();
          }
          bgMusicWindow = new BrowserWindow({
            show: false,
            width: 800,
            height: 600,
            webPreferences: {
              nodeIntegration: false,
              contextIsolation: true,
            },
          });
          bgMusicWindow.on('closed', () => {
            bgMusicWindow = null;
          });
          await bgMusicWindow.loadURL(watchUrl);
          return { success: true, output: `Memutar "${query}" di latar belakang (${watchUrl})` };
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

export async function readActiveScreen(): Promise<ScreenSnapshot> {
  if (!isWindows) {
    return {
      success: false,
      hwnd: 0,
      processName: '',
      windowTitle: '',
      url: '',
      ocrText: '',
      uiaText: '',
      combinedText: '',
      elements: [],
      error: 'Baca layar aktif hanya berjalan di Windows.',
    };
  }

  let tmpShotPng = '';
  let tmpJsonOut = '';
  const hiddenWins = BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed() && w.isVisible());

  try {
    try {
      for (const w of hiddenWins) {
        w.setIgnoreMouseEvents(true);
        w.setOpacity(0);
      }
      if (hiddenWins.length > 0) {
        await new Promise((r) => setTimeout(r, 100));
      }

      const primary = screen.getPrimaryDisplay();
      const sf = primary.scaleFactor || 1;
      const thumbW = Math.min(1920, Math.max(800, Math.round(primary.size.width * sf)));
      const thumbH = Math.min(1080, Math.max(600, Math.round(primary.size.height * sf)));

      const sources = await desktopCapturer.getSources({
        types: ['screen'],
        thumbnailSize: { width: thumbW, height: thumbH },
      });
      if (sources.length > 0) {
        tmpShotPng = path.join(
          os.tmpdir(),
          `ultron_ocr_full_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.png`
        );
        await fs.writeFile(tmpShotPng, sources[0].thumbnail.toPNG());
      }
    } finally {
      for (const w of hiddenWins) {
        if (!w.isDestroyed()) {
          w.setOpacity(1);
          w.setIgnoreMouseEvents(false);
        }
      }
    }

    tmpJsonOut = path.join(
      os.tmpdir(),
      `ultron_scr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.json`
    );
    const safeShotPath = tmpShotPng.replace(/'/g, "''");
    const safeJsonOutPath = tmpJsonOut.replace(/'/g, "''");
    const skipPid = process.pid;

    const psScript = `
$outJsonPath = '${safeJsonOutPath}'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
using System.Text;

public class ScreenInspector {
  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);

  [StructLayout(LayoutKind.Sequential)]
  public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }

  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out int lpdwProcessId);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);
  [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr hWnd, int nIndex);
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out int pvAttribute, int cbAttribute);

  public static IntPtr FindTopNonUltronWindow(int skipPid) {
    IntPtr found = IntPtr.Zero;
    EnumWindows((hWnd, lParam) => {
      if (!IsWindowVisible(hWnd) || IsIconic(hWnd)) return true;

      int cloaked = 0;
      if (DwmGetWindowAttribute(hWnd, 14, out cloaked, 4) == 0 && cloaked != 0) return true;

      int exStyle = GetWindowLong(hWnd, -20);
      if ((exStyle & 0x00000080) != 0) return true;

      StringBuilder cls = new StringBuilder(128);
      GetClassName(hWnd, cls, 128);
      string cName = cls.ToString();
      if (cName == "Shell_TrayWnd" || cName == "Progman" || cName == "WorkerW" ||
          cName == "NotifyIconOverflowWindow" || cName == "ForegroundStaging" ||
          cName == "TopLevelWindowForOverflowXamlIsland") {
        return true;
      }

      int pid = 0;
      GetWindowThreadProcessId(hWnd, out pid);
      if (pid == skipPid || pid == 0) return true;

      StringBuilder sb = new StringBuilder(512);
      GetWindowText(hWnd, sb, 512);
      string title = sb.ToString().Trim();
      if (string.IsNullOrEmpty(title)) return true;
      if (title.StartsWith("ULTRON", StringComparison.OrdinalIgnoreCase)) return true;

      RECT r;
      if (!GetWindowRect(hWnd, out r)) return true;
      int w = r.Right - r.Left;
      int h = r.Bottom - r.Top;
      if (w < 260 || h < 180 || r.Right <= 0 || r.Bottom <= 0) return true;

      found = hWnd;
      return false;
    }, IntPtr.Zero);
    return found;
  }
}
"@
[ScreenInspector]::SetProcessDPIAware() | Out-Null

$skipPid = ${skipPid}
$shotPath = '${safeShotPath}'
$targetHwnd = [ScreenInspector]::FindTopNonUltronWindow($skipPid)

if ($targetHwnd -eq [IntPtr]::Zero) {
  [System.IO.File]::WriteAllText($outJsonPath, '{"hwnd":0,"processName":"","windowTitle":"","url":"","ocrText":"","uiaText":"","elements":[]}', [System.Text.Encoding]::UTF8)
  exit 0
}

$targetPid = 0
[ScreenInspector]::GetWindowThreadProcessId($targetHwnd, [ref]$targetPid) | Out-Null
$procName = ""
try {
  $p = Get-Process -Id $targetPid -ErrorAction SilentlyContinue
  if ($p) { $procName = $p.ProcessName }
} catch {}

$sbTitle = New-Object System.Text.StringBuilder 512
[ScreenInspector]::GetWindowText($targetHwnd, $sbTitle, 512) | Out-Null
$winTitle = $sbTitle.ToString().Trim()

$rect = New-Object ScreenInspector+RECT
[ScreenInspector]::GetWindowRect($targetHwnd, [ref]$rect) | Out-Null

$browserUrl = ""
$elements = New-Object System.Collections.Generic.List[object]
$uiaSnippets = New-Object System.Collections.Generic.List[string]

try {
  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  $root = [System.Windows.Automation.AutomationElement]::FromHandle($targetHwnd)

  # 1. Scan ALL visible Edit elements (both browser in-page inputs and desktop app inputs)
  $editCond = New-Object System.Windows.Automation.PropertyCondition(
    [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
    [System.Windows.Automation.ControlType]::Edit
  )
  $edits = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, $editCond)
  $scanEdit = 0
  $keptEdits = 0
  foreach ($ed in $edits) {
    $scanEdit++
    if ($scanEdit -gt 60 -or $keptEdits -ge 25 -or $sw.ElapsedMilliseconds -gt 1500) { break }
    try {
      if ($ed.Current.IsOffscreen) { continue }
      $eName = ($ed.Current.Name + "").Trim() -replace '\\s+', ' '
      $eAid = ($ed.Current.AutomationId + "").Trim()
      $eHelp = ($ed.Current.HelpText + "").Trim() -replace '\\s+', ' '
      $eVal = ""
      $vp = $null
      if ($ed.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$vp)) {
        $eVal = ($vp.Current.Value + "").Trim()
      }
      $br = $ed.Current.BoundingRectangle
      $isTopChromeBar = ($procName -match 'chrome|msedge|brave|opera|vivaldi|firefox') -and (
        (-not $br.IsEmpty -and ($br.Top - $rect.Top) -lt 118) -or
        (($eName + " " + $eAid).ToLower() -match 'address and search bar|bilah alamat|omnibox|urlbar')
      )
      if ($isTopChromeBar) {
        if (-not $browserUrl -and $eVal) {
          $val = $eVal
          if ($val -match '^[a-zA-Z0-9.-]+\\.[a-zA-Z]{2,}(/.*|\\?.*)?$' -and $val -notmatch '^https?://') {
            $val = "https://$val"
          }
          $browserUrl = $val
        }
        continue
      }
      if ($br.IsEmpty -or $br.Width -lt 30 -or $br.Height -lt 14) { continue }
      $cx = [int]($br.Left + ($br.Width / 2))
      $cy = [int]($br.Top + ($br.Height / 2))
      if ($cx -lt $rect.Left -or $cx -gt $rect.Right -or $cy -lt $rect.Top -or $cy -gt $rect.Bottom) { continue }
      $label = $eName
      if (-not $label) { $label = $eHelp }
      if (-not $label) { $label = $eVal }
      if (-not $label) { $label = $eAid }
      if (-not $label) { $label = "(kolom input)" }
      $elMap = New-Object "System.Collections.Generic.Dictionary[string, object]"
      $elMap["name"] = [string]$label
      $elMap["type"] = "input"
      $elMap["url"] = ""
      $elMap["x"] = $cx
      $elMap["y"] = $cy
      $elMap["w"] = [int]$br.Width
      $elMap["h"] = [int]$br.Height
      $elMap["value"] = [string]$eVal
      $elements.Add($elMap)
      $keptEdits++
    } catch {}
  }

  # 2. Scan visible Hyperlink elements
  $linkCond = New-Object System.Windows.Automation.PropertyCondition(
    [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
    [System.Windows.Automation.ControlType]::Hyperlink
  )
  $links = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, $linkCond)
  $scanCount = 0
  $keptLinks = 0
  foreach ($lnk in $links) {
    $scanCount++
    if ($scanCount -gt 120 -or $keptLinks -ge 40 -or $sw.ElapsedMilliseconds -gt 2400) { break }
    try {
      if ($lnk.Current.IsOffscreen) { continue }
      $nm = ($lnk.Current.Name + "").Trim() -replace '\\s+', ' '
      if ($nm.Length -lt 4) { continue }
      $br = $lnk.Current.BoundingRectangle
      if ($br.IsEmpty -or $br.Width -le 4 -or $br.Height -le 4) { continue }
      $cx = [int]($br.Left + ($br.Width / 2))
      $cy = [int]($br.Top + ($br.Height / 2))
      if ($cx -lt $rect.Left -or $cx -gt $rect.Right -or $cy -lt $rect.Top -or $cy -gt $rect.Bottom) { continue }
      $href = ""
      $vp = $null
      if ($lnk.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$vp)) {
        $v = ($vp.Current.Value + "").Trim()
        if ($v -match '^https?://') { $href = $v }
      }
      $isAd = $false
      if ($href -match 'google\.com/aclk|googleadservices\.com|doubleclick\.net|googlesyndication\.com|bing\.com/aclick|taboola\.com|outbrain\.com|/pagead/|utm_medium=(cpc|paid)|gclid=|msclkid=') {
        $isAd = $true
      } elseif ($nm -match '^(Sponsored|Bersponsor|Iklan|Ad\s*[·:|•-]|Advertisement|Promoted|Dipromosikan|AdChoices|Pilihan Iklan|Mengapa iklan ini|Why this ad)\b') {
        $isAd = $true
      } else {
        try {
          $cur = $lnk
          for ($lvl = 0; $lvl -lt 4; $lvl++) {
            $cur = [System.Windows.Automation.TreeWalker]::ControlViewWalker.GetParent($cur)
            if ($null -eq $cur) { break }
            $pAid = ($cur.Current.AutomationId + "").ToLower()
            $pNm = ($cur.Current.Name + "").ToLower()
            if ($pAid -match '^(tads|tadsb|bottomads|rhs_ads|tvcap|aw0)$' -or
                $pAid -match 'google_ads|ad_unit|sponsored|taboola|outbrain|ad-slot|ad_container' -or
                $pNm -match '^(ads|iklan|sponsored|bersponsor|tautan bersponsor)$') {
              $isAd = $true
              break
            }
          }
        } catch {}
      }
      $elMap = New-Object "System.Collections.Generic.Dictionary[string, object]"
      $elMap["name"] = [string]$nm
      $elMap["type"] = "link"
      $elMap["url"] = [string]$href
      $elMap["x"] = $cx
      $elMap["y"] = $cy
      $elMap["w"] = [int]$br.Width
      $elMap["h"] = [int]$br.Height
      $elMap["isAd"] = $isAd
      $elements.Add($elMap)
      $keptLinks++
    } catch {}
  }

  # 3. Scan visible Button elements
  $btnCond = New-Object System.Windows.Automation.PropertyCondition(
    [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
    [System.Windows.Automation.ControlType]::Button
  )
  $btns = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, $btnCond)
  $scanBtn = 0
  $keptBtns = 0
  foreach ($btn in $btns) {
    $scanBtn++
    if ($scanBtn -gt 80 -or $keptBtns -ge 25 -or $sw.ElapsedMilliseconds -gt 3100) { break }
    try {
      if ($btn.Current.IsOffscreen) { continue }
      $nm = ($btn.Current.Name + "").Trim() -replace '\\s+', ' '
      if ($nm.Length -lt 2) { continue }
      $br = $btn.Current.BoundingRectangle
      if ($br.IsEmpty -or $br.Width -le 4 -or $br.Height -le 4) { continue }
      $cx = [int]($br.Left + ($br.Width / 2))
      $cy = [int]($br.Top + ($br.Height / 2))
      if ($cx -lt $rect.Left -or $cx -gt $rect.Right -or $cy -lt $rect.Top -or $cy -gt $rect.Bottom) { continue }
      $elMap = New-Object "System.Collections.Generic.Dictionary[string, object]"
      $elMap["name"] = [string]$nm
      $elMap["type"] = "button"
      $elMap["url"] = ""
      $elMap["x"] = $cx
      $elMap["y"] = $cy
      $elMap["w"] = [int]$br.Width
      $elMap["h"] = [int]$br.Height
      $elements.Add($elMap)
      $keptBtns++
    } catch {}
  }

  # 4. Scan visible ComboBox elements (dropdowns like Merek, Model, Semua Lokasi, etc.)
  $cmbCond = New-Object System.Windows.Automation.PropertyCondition(
    [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
    [System.Windows.Automation.ControlType]::ComboBox
  )
  $cmbs = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, $cmbCond)
  $scanCmb = 0
  $keptCmbs = 0
  foreach ($cmb in $cmbs) {
    $scanCmb++
    if ($scanCmb -gt 40 -or $keptCmbs -ge 15 -or $sw.ElapsedMilliseconds -gt 3600) { break }
    try {
      if ($cmb.Current.IsOffscreen) { continue }
      $br = $cmb.Current.BoundingRectangle
      if ($br.IsEmpty -or $br.Width -lt 24 -or $br.Height -lt 14) { continue }
      if (($procName -match 'chrome|msedge|brave|opera|vivaldi|firefox') -and ($br.Top - $rect.Top) -lt 118) { continue }
      $cx = [int]($br.Left + ($br.Width / 2))
      $cy = [int]($br.Top + ($br.Height / 2))
      if ($cx -lt $rect.Left -or $cx -gt $rect.Right -or $cy -lt $rect.Top -or $cy -gt $rect.Bottom) { continue }
      $cName = ($cmb.Current.Name + "").Trim() -replace '\\s+', ' '
      $cHelp = ($cmb.Current.HelpText + "").Trim() -replace '\\s+', ' '
      $cVal = ""
      $vp = $null
      if ($cmb.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$vp)) {
        $cVal = ($vp.Current.Value + "").Trim()
      }
      $label = $cName
      if (-not $label) { $label = $cVal }
      if (-not $label) { $label = $cHelp }
      if (-not $label) { $label = "(dropdown)" }
      $elMap = New-Object "System.Collections.Generic.Dictionary[string, object]"
      $elMap["name"] = [string]$label
      $elMap["type"] = "combobox"
      $elMap["url"] = ""
      $elMap["x"] = $cx
      $elMap["y"] = $cy
      $elMap["w"] = [int]$br.Width
      $elMap["h"] = [int]$br.Height
      $elMap["value"] = [string]$cVal
      $elements.Add($elMap)
      $keptCmbs++
    } catch {}
  }

  # 5. Scan visible TabItem elements (browser tabs and app tabs)
  if ($sw.ElapsedMilliseconds -lt 3900) {
    $tabCond = New-Object System.Windows.Automation.PropertyCondition(
      [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
      [System.Windows.Automation.ControlType]::TabItem
    )
    $tabs = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, $tabCond)
    $scanTab = 0
    $keptTab = 0
    foreach ($tb in $tabs) {
      $scanTab++
      if ($scanTab -gt 30 -or $keptTab -ge 15 -or $sw.ElapsedMilliseconds -gt 3900) { break }
      try {
        if ($tb.Current.IsOffscreen) { continue }
        $nm = ($tb.Current.Name + "").Trim() -replace '\\s+', ' '
        if ($nm.Length -lt 2) { continue }
        $br = $tb.Current.BoundingRectangle
        if ($br.IsEmpty -or $br.Width -le 4 -or $br.Height -le 4) { continue }
        $cx = [int]($br.Left + ($br.Width / 2))
        $cy = [int]($br.Top + ($br.Height / 2))
        if ($cx -lt $rect.Left -or $cx -gt $rect.Right -or $cy -lt $rect.Top -or $cy -gt $rect.Bottom) { continue }
        $elMap = New-Object "System.Collections.Generic.Dictionary[string, object]"
        $elMap["name"] = [string]$nm
        $elMap["type"] = "tab"
        $elMap["url"] = ""
        $elMap["x"] = $cx
        $elMap["y"] = $cy
        $elMap["w"] = [int]$br.Width
        $elMap["h"] = [int]$br.Height
        $elements.Add($elMap)
        $keptTab++
      } catch {}
    }
  }

  # 6. Scan visible MenuItem elements (File, Edit, Save, etc.)
  if ($sw.ElapsedMilliseconds -lt 4300) {
    $menuCond = New-Object System.Windows.Automation.PropertyCondition(
      [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
      [System.Windows.Automation.ControlType]::MenuItem
    )
    $menus = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, $menuCond)
    $scanMenu = 0
    $keptMenu = 0
    foreach ($mn in $menus) {
      $scanMenu++
      if ($scanMenu -gt 35 -or $keptMenu -ge 15 -or $sw.ElapsedMilliseconds -gt 4300) { break }
      try {
        if ($mn.Current.IsOffscreen) { continue }
        $nm = ($mn.Current.Name + "").Trim() -replace '\\s+', ' '
        if ($nm.Length -lt 2) { continue }
        $br = $mn.Current.BoundingRectangle
        if ($br.IsEmpty -or $br.Width -le 4 -or $br.Height -le 4) { continue }
        $cx = [int]($br.Left + ($br.Width / 2))
        $cy = [int]($br.Top + ($br.Height / 2))
        if ($cx -lt $rect.Left -or $cx -gt $rect.Right -or $cy -lt $rect.Top -or $cy -gt $rect.Bottom) { continue }
        $elMap = New-Object "System.Collections.Generic.Dictionary[string, object]"
        $elMap["name"] = [string]$nm
        $elMap["type"] = "menu"
        $elMap["url"] = ""
        $elMap["x"] = $cx
        $elMap["y"] = $cy
        $elMap["w"] = [int]$br.Width
        $elMap["h"] = [int]$br.Height
        $elements.Add($elMap)
        $keptMenu++
      } catch {}
    }
  }

  # 7. Scan visible ListItem elements (Explorer files, chat lists, dropdown options)
  if ($sw.ElapsedMilliseconds -lt 4700) {
    $listCond = New-Object System.Windows.Automation.PropertyCondition(
      [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
      [System.Windows.Automation.ControlType]::ListItem
    )
    $listItems = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, $listCond)
    $scanList = 0
    $keptList = 0
    foreach ($li in $listItems) {
      $scanList++
      if ($scanList -gt 45 -or $keptList -ge 20 -or $sw.ElapsedMilliseconds -gt 4700) { break }
      try {
        if ($li.Current.IsOffscreen) { continue }
        $nm = ($li.Current.Name + "").Trim() -replace '\\s+', ' '
        if ($nm.Length -lt 2) { continue }
        $br = $li.Current.BoundingRectangle
        if ($br.IsEmpty -or $br.Width -le 4 -or $br.Height -le 4) { continue }
        $cx = [int]($br.Left + ($br.Width / 2))
        $cy = [int]($br.Top + ($br.Height / 2))
        if ($cx -lt $rect.Left -or $cx -gt $rect.Right -or $cy -lt $rect.Top -or $cy -gt $rect.Bottom) { continue }
        $elMap = New-Object "System.Collections.Generic.Dictionary[string, object]"
        $elMap["name"] = [string]$nm
        $elMap["type"] = "listitem"
        $elMap["url"] = ""
        $elMap["x"] = $cx
        $elMap["y"] = $cy
        $elMap["w"] = [int]$br.Width
        $elMap["h"] = [int]$br.Height
        $elements.Add($elMap)
        $keptList++
      } catch {}
    }
  }

  # 8. Scan visible CheckBox elements (filter toggles, checkboxes)
  if ($sw.ElapsedMilliseconds -lt 5000) {
    $chkCond = New-Object System.Windows.Automation.PropertyCondition(
      [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
      [System.Windows.Automation.ControlType]::CheckBox
    )
    $chks = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, $chkCond)
    $scanChk = 0
    $keptChk = 0
    foreach ($ck in $chks) {
      $scanChk++
      if ($scanChk -gt 25 -or $keptChk -ge 10 -or $sw.ElapsedMilliseconds -gt 5000) { break }
      try {
        if ($ck.Current.IsOffscreen) { continue }
        $nm = ($ck.Current.Name + "").Trim() -replace '\\s+', ' '
        if ($nm.Length -lt 2) { continue }
        $br = $ck.Current.BoundingRectangle
        if ($br.IsEmpty -or $br.Width -le 4 -or $br.Height -le 4) { continue }
        $cx = [int]($br.Left + ($br.Width / 2))
        $cy = [int]($br.Top + ($br.Height / 2))
        if ($cx -lt $rect.Left -or $cx -gt $rect.Right -or $cy -lt $rect.Top -or $cy -gt $rect.Bottom) { continue }
        $elMap = New-Object "System.Collections.Generic.Dictionary[string, object]"
        $elMap["name"] = [string]$nm
        $elMap["type"] = "checkbox"
        $elMap["url"] = ""
        $elMap["x"] = $cx
        $elMap["y"] = $cy
        $elMap["w"] = [int]$br.Width
        $elMap["h"] = [int]$br.Height
        $elements.Add($elMap)
        $keptChk++
      } catch {}
    }
  }

  $txtCond = New-Object System.Windows.Automation.PropertyCondition(
    [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
    [System.Windows.Automation.ControlType]::Text
  )
  $txts = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, $txtCond)
  $scanTxt = 0
  $keptTxt = 0
  $accLen = 0
  foreach ($t in $txts) {
    $scanTxt++
    if ($scanTxt -gt 80 -or $keptTxt -ge 50 -or $accLen -ge 1800 -or $sw.ElapsedMilliseconds -gt 5400) { break }
    try {
      if ($t.Current.IsOffscreen) { continue }
      $s = ($t.Current.Name + "").Trim() -replace '\\s+', ' '
      if ($s.Length -lt 2) { continue }
      $uiaSnippets.Add($s)
      $keptTxt++
      $accLen += $s.Length + 1
    } catch {}
  }
} catch {}

$cropOriginX = [double]$rect.Left
$cropOriginY = [double]$rect.Top
$cropScaleX = 1.0
$cropScaleY = 1.0
$ocrText = ""
$cropPng = [System.IO.Path]::Combine([System.IO.Path]::GetTempPath(), "ultron_ocr_crop_" + [Guid]::NewGuid().ToString("N") + ".png")
try {
  $phys = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $croppedOk = $false

  if ($shotPath -and (Test-Path $shotPath)) {
    $fullBmp = [System.Drawing.Bitmap]::FromFile($shotPath)
    $scaleX = $fullBmp.Width / [double][Math]::Max(1, $phys.Width)
    $scaleY = $fullBmp.Height / [double][Math]::Max(1, $phys.Height)
    $cx = [Math]::Max(0, [int][Math]::Floor(($rect.Left - $phys.Left) * $scaleX))
    $cy = [Math]::Max(0, [int][Math]::Floor(($rect.Top - $phys.Top) * $scaleY))
    $cw = [Math]::Min($fullBmp.Width - $cx, [int][Math]::Ceiling(($rect.Right - $rect.Left) * $scaleX))
    $ch = [Math]::Min($fullBmp.Height - $cy, [int][Math]::Ceiling(($rect.Bottom - $rect.Top) * $scaleY))
    if ($cw -gt 40 -and $ch -gt 40) {
      $cropBmp = $fullBmp.Clone((New-Object System.Drawing.Rectangle($cx, $cy, $cw, $ch)), $fullBmp.PixelFormat)
      $cropBmp.Save($cropPng, [System.Drawing.Imaging.ImageFormat]::Png)
      $cropBmp.Dispose()
      $cropOriginX = [double]$phys.Left + ($cx / $scaleX)
      $cropOriginY = [double]$phys.Top + ($cy / $scaleY)
      $cropScaleX = $scaleX
      $cropScaleY = $scaleY
      $croppedOk = $true
    }
    $fullBmp.Dispose()
  }

  if (-not $croppedOk) {
    $cLeft = [Math]::Max($phys.Left, $rect.Left)
    $cTop = [Math]::Max($phys.Top, $rect.Top)
    $cRight = [Math]::Min($phys.Right, $rect.Right)
    $cBottom = [Math]::Min($phys.Bottom, $rect.Bottom)
    $cw = $cRight - $cLeft
    $ch = $cBottom - $cTop
    if ($cw -gt 40 -and $ch -gt 40) {
      $capBmp = New-Object System.Drawing.Bitmap($cw, $ch)
      $gfx = [System.Drawing.Graphics]::FromImage($capBmp)
      $gfx.CopyFromScreen($cLeft, $cTop, 0, 0, $capBmp.Size)
      $gfx.Dispose()
      $capBmp.Save($cropPng, [System.Drawing.Imaging.ImageFormat]::Png)
      $capBmp.Dispose()
      $cropOriginX = [double]$cLeft
      $cropOriginY = [double]$cTop
      $cropScaleX = 1.0
      $cropScaleY = 1.0
      $croppedOk = $true
    }
  }

  if ($croppedOk -and (Test-Path $cropPng)) {
    Add-Type -AssemblyName System.Runtime.WindowsRuntime
    $asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
      $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1'
    })[0]
    function Await-WinRT($WinRtTask, $ResultType) {
      $asTask = $asTaskGeneric.MakeGenericMethod($ResultType)
      $netTask = $asTask.Invoke($null, @($WinRtTask))
      $netTask.Wait(-1) | Out-Null
      return $netTask.Result
    }

    [Windows.Storage.StorageFile, Windows.Storage, ContentType=WindowsRuntime] | Out-Null
    [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType=WindowsRuntime] | Out-Null
    [Windows.Graphics.Imaging.SoftwareBitmap, Windows.Graphics.Imaging, ContentType=WindowsRuntime] | Out-Null
    [Windows.Media.Ocr.OcrEngine, Windows.Media.Ocr, ContentType=WindowsRuntime] | Out-Null
    [Windows.Globalization.Language, Windows.Globalization, ContentType=WindowsRuntime] | Out-Null

    $ocrEngine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
    if (-not $ocrEngine) {
      $avail = [Windows.Media.Ocr.OcrEngine]::AvailableRecognizerLanguages
      if ($avail -and $avail.Count -gt 0) {
        $ocrEngine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($avail[0])
      }
    }
    if ($ocrEngine) {
      $storageFile = Await-WinRT ([Windows.Storage.StorageFile]::GetFileFromPathAsync($cropPng)) ([Windows.Storage.StorageFile])
      $stream = Await-WinRT ($storageFile.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
      $decoder = Await-WinRT ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
      $softBmp = Await-WinRT ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
      $ocrRes = Await-WinRT ($ocrEngine.RecognizeAsync($softBmp)) ([Windows.Media.Ocr.OcrResult])
      if ($ocrRes -and $ocrRes.Lines) {
        $ocrLines = New-Object System.Collections.Generic.List[string]
        $ocrCount = 0
        foreach ($ln in $ocrRes.Lines) {
          $lnTxt = ($ln.Text + "").Trim()
          if (-not $lnTxt) { continue }
          $ocrLines.Add($lnTxt)
          if ($ocrCount -lt 60 -and $lnTxt.Length -ge 3 -and $ln.Words -and $ln.Words.Count -gt 0) {
            $minX = [double]::MaxValue
            $minY = [double]::MaxValue
            $maxX = 0.0
            $maxY = 0.0
            foreach ($wd in $ln.Words) {
              $r = $wd.BoundingRect
              if ($r.X -lt $minX) { $minX = $r.X }
              if ($r.Y -lt $minY) { $minY = $r.Y }
              if (($r.X + $r.Width) -gt $maxX) { $maxX = $r.X + $r.Width }
              if (($r.Y + $r.Height) -gt $maxY) { $maxY = $r.Y + $r.Height }
            }
            if ($maxX -gt $minX -and $maxY -gt $minY) {
              $lx = [int][Math]::Round($cropOriginX + (($minX + $maxX) / 2.0) / $cropScaleX)
              $ly = [int][Math]::Round($cropOriginY + (($minY + $maxY) / 2.0) / $cropScaleY)
              $elMap = New-Object "System.Collections.Generic.Dictionary[string, object]"
              $elMap["name"] = $lnTxt
              $elMap["type"] = "ocr_line"
              $elMap["url"] = ""
              $elMap["x"] = $lx
              $elMap["y"] = $ly
              $elements.Add($elMap)
              $ocrCount++
            }
          }
        }
        $ocrText = ($ocrLines -join "\`n").Trim()
      }
      if ($softBmp) { $softBmp.Dispose() }
      if ($stream) { $stream.Dispose() }
    }
  }
} catch {} finally {
  if (Test-Path $cropPng) { Remove-Item $cropPng -ErrorAction SilentlyContinue }
}

$uiaText = ($uiaSnippets -join " ").Trim()
if ($uiaText.Length -gt 1800) { $uiaText = $uiaText.Substring(0, 1800) }
if ($ocrText.Length -gt 2400) { $ocrText = $ocrText.Substring(0, 2400) }

Add-Type -AssemblyName System.Web.Extensions
$payload = New-Object "System.Collections.Generic.Dictionary[string, object]"
$payload["hwnd"] = $targetHwnd.ToInt64()
$payload["processName"] = [string]$procName
$payload["windowTitle"] = [string]$winTitle
$payload["url"] = [string]$browserUrl
$payload["ocrText"] = [string]$ocrText
$payload["uiaText"] = [string]$uiaText
$payload["elements"] = $elements.ToArray()
$serializer = New-Object System.Web.Script.Serialization.JavaScriptSerializer
$serializer.MaxJsonLength = 4194304
$finalJson = $serializer.Serialize($payload)
[System.IO.File]::WriteAllText($outJsonPath, $finalJson, [System.Text.Encoding]::UTF8)
`;

    const rawOut = await runPowerShellRaw(psScript, 18000);
    let jsonStr = '';
    if (tmpJsonOut) {
      try {
        jsonStr = (await fs.readFile(tmpJsonOut, 'utf8')).replace(/^\uFEFF/, '').trim();
      } catch {
        jsonStr = '';
      }
    }

    if (!jsonStr) {
      return {
        success: false,
        hwnd: 0,
        processName: '',
        windowTitle: '',
        url: '',
        ocrText: '',
        uiaText: '',
        combinedText: '',
        elements: [],
        error: rawOut
          ? `Gagal membaca layar aktif: ${rawOut.slice(0, 260)}`
          : 'Tidak ada jendela aplikasi aktif yang terbaca di layar.',
      };
    }

    const parsed = JSON.parse(jsonStr) as {
      hwnd?: number;
      processName?: string;
      windowTitle?: string;
      url?: string;
      ocrText?: string;
      uiaText?: string;
      elements?: ScreenElementItem[] | ScreenElementItem;
    };

    const hwnd = Number(parsed.hwnd || 0);
    if (!hwnd) {
      return {
        success: false,
        hwnd: 0,
        processName: '',
        windowTitle: '',
        url: '',
        ocrText: '',
        uiaText: '',
        combinedText: '',
        elements: [],
        error: 'Tidak ada aplikasi lain yang sedang terbuka di layar Bos.',
      };
    }

    const elements = Array.isArray(parsed.elements)
      ? parsed.elements
      : parsed.elements
        ? [parsed.elements]
        : [];
    const ocrText = (parsed.ocrText || '').trim();
    const uiaText = (parsed.uiaText || '').trim();

    let combinedText = ocrText;
    if (!combinedText) {
      combinedText = uiaText;
    } else if (ocrText.length < 240 && uiaText) {
      combinedText = `${ocrText}\n${uiaText}`;
    }
    combinedText = combinedText.slice(0, 2800);

    return {
      success: true,
      hwnd,
      processName: (parsed.processName || '').trim(),
      windowTitle: (parsed.windowTitle || '').trim(),
      url: (parsed.url || '').trim(),
      ocrText,
      uiaText,
      combinedText,
      elements,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      success: false,
      hwnd: 0,
      processName: '',
      windowTitle: '',
      url: '',
      ocrText: '',
      uiaText: '',
      combinedText: '',
      elements: [],
      error: `Gagal membaca layar aktif: ${msg}`,
    };
  } finally {
    if (tmpShotPng) {
      await fs.unlink(tmpShotPng).catch(() => {});
    }
    if (tmpJsonOut) {
      await fs.unlink(tmpJsonOut).catch(() => {});
    }
  }
}

async function withUltronClickThrough<T>(fn: () => Promise<T>, fadeWindows = false): Promise<T> {
  const wins = BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed() && w.isVisible());
  try {
    for (const w of wins) {
      w.setIgnoreMouseEvents(true);
      if (fadeWindows) {
        w.setOpacity(0.2);
      }
    }
    if (fadeWindows && wins.length > 0) {
      await new Promise((r) => setTimeout(r, 60));
    }
    return await fn();
  } finally {
    for (const w of wins) {
      if (!w.isDestroyed()) {
        if (fadeWindows) {
          w.setOpacity(1);
        }
        w.setIgnoreMouseEvents(false);
      }
    }
  }
}

export async function clickScreenPoint(
  x: number,
  y: number,
  targetHwnd?: number,
  clickType: 'left' | 'double' | 'right' = 'left'
): Promise<ToolResult> {
  if (!isWindows) {
    return { success: false, output: 'Klik layar hanya berjalan di Windows.' };
  }
  try {
    const safeHwnd = targetHwnd && targetHwnd > 0 ? Math.floor(targetHwnd) : 0;
    const tx = Math.round(x);
    const ty = Math.round(y);
    const clickCmd =
      clickType === 'right'
        ? `[ClickHelper]::mouse_event(0x0008, 0, 0, 0, [UIntPtr]::Zero)
[ClickHelper]::mouse_event(0x0010, 0, 0, 0, [UIntPtr]::Zero)`
        : clickType === 'double'
          ? `[ClickHelper]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
[ClickHelper]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
Start-Sleep -Milliseconds 60
[ClickHelper]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
[ClickHelper]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)`
          : `[ClickHelper]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
[ClickHelper]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)`;
    const psScript = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class ClickHelper {
  [StructLayout(LayoutKind.Sequential)]
  public struct POINT { public int X; public int Y; }
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT lpPoint);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint dwFlags, int dx, int dy, uint dwData, UIntPtr dwExtraInfo);
}
"@
[ClickHelper]::SetProcessDPIAware() | Out-Null
$hwnd = [IntPtr]${safeHwnd}
if ($hwnd -ne [IntPtr]::Zero) {
  if ([ClickHelper]::IsIconic($hwnd)) { [ClickHelper]::ShowWindow($hwnd, 9) | Out-Null }
  [ClickHelper]::SetForegroundWindow($hwnd) | Out-Null
  Start-Sleep -Milliseconds 160
}
$pt = New-Object ClickHelper+POINT
[ClickHelper]::GetCursorPos([ref]$pt) | Out-Null
$sx = [double]$pt.X
$sy = [double]$pt.Y
$tx = [double]${tx}
$ty = [double]${ty}
for ($i = 1; $i -le 10; $i++) {
  $t = $i / 10.0
  $ease = 1.0 - [Math]::Pow(1.0 - $t, 2)
  $nx = [int][Math]::Round($sx + ($tx - $sx) * $ease)
  $ny = [int][Math]::Round($sy + ($ty - $sy) * $ease)
  [ClickHelper]::SetCursorPos($nx, $ny) | Out-Null
  Start-Sleep -Milliseconds 12
}
[ClickHelper]::SetCursorPos(${tx}, ${ty}) | Out-Null
Start-Sleep -Milliseconds 45
${clickCmd}
Write-Output "CLICKED"
`;
    await withUltronClickThrough(() => runPowerShellRaw(psScript, 9000), true);
    const label =
      clickType === 'double' ? 'klik dua kali' : clickType === 'right' ? 'klik kanan' : 'klik';
    return { success: true, output: `Berhasil ${label} di layar (${tx}, ${ty}).` };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { success: false, output: `Gagal klik di layar: ${msg}` };
  }
}

export interface TypeOnScreenOptions {
  x: number;
  y: number;
  text: string;
  targetHwnd?: number;
  pressEnter?: boolean;
  clearExisting?: boolean;
  isCombobox?: boolean;
  submitButton?: { x: number; y: number } | null;
}

export async function typeAtScreenPoint(opts: TypeOnScreenOptions): Promise<ToolResult> {
  if (!isWindows) {
    return { success: false, output: 'Ketik di layar hanya berjalan di Windows.' };
  }
  const prevClip = clipboard.readText();
  const tx = Math.round(opts.x);
  const ty = Math.round(opts.y);
  const safeHwnd = opts.targetHwnd && opts.targetHwnd > 0 ? Math.floor(opts.targetHwnd) : 0;
  const doClear = !opts.isCombobox && opts.clearExisting !== false;
  const doEnter = opts.isCombobox ? true : opts.pressEnter !== false;
  const postClickWaitMs = opts.isCombobox ? 280 : 160;
  const submitX = opts.submitButton && opts.submitButton.x > 0 ? Math.round(opts.submitButton.x) : 0;
  const submitY = opts.submitButton && opts.submitButton.y > 0 ? Math.round(opts.submitButton.y) : 0;

  try {
    clipboard.writeText(opts.text);
    const psScript = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public class TypeHelper {
  [StructLayout(LayoutKind.Sequential)]
  public struct POINT { public int X; public int Y; }
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT lpPoint);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint dwFlags, int dx, int dy, uint dwData, UIntPtr dwExtraInfo);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
}
"@
function Move-Smooth([int]$destX, [int]$destY) {
  $pt = New-Object TypeHelper+POINT
  [TypeHelper]::GetCursorPos([ref]$pt) | Out-Null
  $sx = [double]$pt.X
  $sy = [double]$pt.Y
  $tx = [double]$destX
  $ty = [double]$destY
  for ($i = 1; $i -le 10; $i++) {
    $t = $i / 10.0
    $ease = 1.0 - [Math]::Pow(1.0 - $t, 2)
    $nx = [int][Math]::Round($sx + ($tx - $sx) * $ease)
    $ny = [int][Math]::Round($sy + ($ty - $sy) * $ease)
    [TypeHelper]::SetCursorPos($nx, $ny) | Out-Null
    Start-Sleep -Milliseconds 12
  }
  [TypeHelper]::SetCursorPos($destX, $destY) | Out-Null
}
[TypeHelper]::SetProcessDPIAware() | Out-Null
$hwnd = [IntPtr]${safeHwnd}
$beforeTitle = ""
if ($hwnd -ne [IntPtr]::Zero) {
  if ([TypeHelper]::IsIconic($hwnd)) { [TypeHelper]::ShowWindow($hwnd, 9) | Out-Null }
  [TypeHelper]::SetForegroundWindow($hwnd) | Out-Null
  Start-Sleep -Milliseconds 180
  $sbB = New-Object System.Text.StringBuilder 512
  [TypeHelper]::GetWindowText($hwnd, $sbB, 512) | Out-Null
  $beforeTitle = $sbB.ToString().Trim()
}
Move-Smooth ${tx} ${ty}
Start-Sleep -Milliseconds 40
[TypeHelper]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
[TypeHelper]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
Start-Sleep -Milliseconds ${postClickWaitMs}
${doClear ? `[System.Windows.Forms.SendKeys]::SendWait("^a")
Start-Sleep -Milliseconds 60
[System.Windows.Forms.SendKeys]::SendWait("{BACKSPACE}")
Start-Sleep -Milliseconds 60` : ''}
[System.Windows.Forms.SendKeys]::SendWait("^v")
Start-Sleep -Milliseconds ${opts.isCombobox ? 320 : 220}
$usedSubmit = $false
${doEnter ? `[System.Windows.Forms.SendKeys]::SendWait("{ENTER}")
Start-Sleep -Milliseconds ${opts.isCombobox ? 300 : 850}` : ''}
${doEnter && submitX > 0 && submitY > 0 ? `$afterTitle = $beforeTitle
if ($hwnd -ne [IntPtr]::Zero) {
  $sbA = New-Object System.Text.StringBuilder 512
  [TypeHelper]::GetWindowText($hwnd, $sbA, 512) | Out-Null
  $afterTitle = $sbA.ToString().Trim()
}
if ($afterTitle -eq $beforeTitle) {
  Move-Smooth ${submitX} ${submitY}
  Start-Sleep -Milliseconds 40
  [TypeHelper]::mouse_event(0x0002, 0, 0, 0, [UIntPtr]::Zero)
  [TypeHelper]::mouse_event(0x0004, 0, 0, 0, [UIntPtr]::Zero)
  $usedSubmit = $true
}` : ''}
if ($usedSubmit) { Write-Output "TYPED_AND_SUBMITTED" } else { Write-Output "TYPED_OK" }
`;
    const out = (await withUltronClickThrough(() => runPowerShellRaw(psScript, 12000), true)).trim();
    return {
      success: true,
      output: out.includes('TYPED_AND_SUBMITTED')
        ? `Berhasil mengetik "${opts.text}" dan mengklik tombol Cari.`
        : `Berhasil mengetik "${opts.text}" di layar.`,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { success: false, output: `Gagal mengetik di layar: ${msg}` };
  } finally {
    await new Promise((r) => setTimeout(r, 120));
    if (prevClip !== opts.text) {
      clipboard.writeText(prevClip);
    }
  }
}

export async function getActiveWindowBrief(): Promise<ActiveWindowBrief> {
  if (!isWindows) {
    return { hwnd: 0, processName: '', windowTitle: '', isBrowser: false };
  }
  try {
    const skipPid = process.pid;
    const psScript = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public class BriefWin {
  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
  [StructLayout(LayoutKind.Sequential)]
  public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out int lpdwProcessId);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);
  [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr hWnd, int nIndex);
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out int pvAttribute, int cbAttribute);

  public static IntPtr FindTopNonUltronWindow(int skipPid) {
    IntPtr found = IntPtr.Zero;
    EnumWindows((hWnd, lParam) => {
      if (!IsWindowVisible(hWnd) || IsIconic(hWnd)) return true;
      int cloaked = 0;
      if (DwmGetWindowAttribute(hWnd, 14, out cloaked, 4) == 0 && cloaked != 0) return true;
      int exStyle = GetWindowLong(hWnd, -20);
      if ((exStyle & 0x00000080) != 0) return true;
      StringBuilder cls = new StringBuilder(128);
      GetClassName(hWnd, cls, 128);
      string cName = cls.ToString();
      if (cName == "Shell_TrayWnd" || cName == "Progman" || cName == "WorkerW" ||
          cName == "NotifyIconOverflowWindow" || cName == "ForegroundStaging" ||
          cName == "TopLevelWindowForOverflowXamlIsland") return true;
      int pid = 0;
      GetWindowThreadProcessId(hWnd, out pid);
      if (pid == skipPid || pid == 0) return true;
      StringBuilder sb = new StringBuilder(512);
      GetWindowText(hWnd, sb, 512);
      string title = sb.ToString().Trim();
      if (string.IsNullOrEmpty(title) || title.StartsWith("ULTRON", StringComparison.OrdinalIgnoreCase)) return true;
      RECT r;
      if (!GetWindowRect(hWnd, out r)) return true;
      if ((r.Right - r.Left) < 260 || (r.Bottom - r.Top) < 180 || r.Right <= 0 || r.Bottom <= 0) return true;
      found = hWnd;
      return false;
    }, IntPtr.Zero);
    return found;
  }
}
"@
$h = [BriefWin]::FindTopNonUltronWindow(${skipPid})
if ($h -eq [IntPtr]::Zero) {
  Write-Output "0||"
  exit 0
}
$winPid = 0
[BriefWin]::GetWindowThreadProcessId($h, [ref]$winPid) | Out-Null
$pn = ""
try {
  $p = Get-Process -Id $winPid -ErrorAction SilentlyContinue
  if ($p) { $pn = $p.ProcessName }
} catch {}
$sb = New-Object System.Text.StringBuilder 512
[BriefWin]::GetWindowText($h, $sb, 512) | Out-Null
$wt = $sb.ToString().Trim() -replace "[\\r\\n|]+", " "
Write-Output "$($h.ToInt64())|$pn|$wt"
`;
    const out = (await runPowerShellRaw(psScript, 3500)).trim();
    const parts = out.split('|');
    const hwnd = Number(parts[0] || 0) || 0;
    const processName = (parts[1] || '').trim();
    const windowTitle = parts.slice(2).join('|').trim();
    return {
      hwnd,
      processName,
      windowTitle,
      isBrowser: /(chrome|msedge|brave|firefox|opera|vivaldi)/i.test(processName),
    };
  } catch {
    return { hwnd: 0, processName: '', windowTitle: '', isBrowser: false };
  }
}

export async function listOpenWindows(): Promise<OpenWindowItem[]> {
  if (!isWindows) {
    return [];
  }
  try {
    const skipPid = process.pid;
    const psScript = `
Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public class WinLister {
  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
  [StructLayout(LayoutKind.Sequential)]
  public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out int lpdwProcessId);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);
  [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr hWnd, int nIndex);
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out int pvAttribute, int cbAttribute);

  public static List<string> List(int skipPid) {
    var list = new List<string>();
    EnumWindows((hWnd, lParam) => {
      if (list.Count >= 25) return false;
      if (!IsWindowVisible(hWnd)) return true;
      int cloaked = 0;
      if (DwmGetWindowAttribute(hWnd, 14, out cloaked, 4) == 0 && cloaked != 0) return true;
      int exStyle = GetWindowLong(hWnd, -20);
      if ((exStyle & 0x00000080) != 0) return true;
      StringBuilder cls = new StringBuilder(128);
      GetClassName(hWnd, cls, 128);
      string cName = cls.ToString();
      if (cName == "Shell_TrayWnd" || cName == "Progman" || cName == "WorkerW" ||
          cName == "NotifyIconOverflowWindow" || cName == "ForegroundStaging" ||
          cName == "TopLevelWindowForOverflowXamlIsland") return true;
      int pid = 0;
      GetWindowThreadProcessId(hWnd, out pid);
      if (pid == skipPid || pid == 0) return true;
      StringBuilder sb = new StringBuilder(512);
      GetWindowText(hWnd, sb, 512);
      string title = sb.ToString().Trim().Replace("|", " ").Replace("\\r", " ").Replace("\\n", " ");
      if (string.IsNullOrEmpty(title) || title.StartsWith("ULTRON", StringComparison.OrdinalIgnoreCase)) return true;
      bool isMin = IsIconic(hWnd);
      if (!isMin) {
        RECT r;
        if (!GetWindowRect(hWnd, out r)) return true;
        if ((r.Right - r.Left) < 200 || (r.Bottom - r.Top) < 120) return true;
      }
      list.Add(hWnd.ToInt64() + "|" + pid + "|" + (isMin ? "1" : "0") + "|" + title);
      return true;
    }, IntPtr.Zero);
    return list;
  }
}
"@
$procCache = @{}
foreach ($row in [WinLister]::List(${skipPid})) {
  $parts = $row -split "\\|", 4
  if ($parts.Length -lt 4) { continue }
  $h = $parts[0]
  $winPid = [int]$parts[1]
  $isMin = $parts[2]
  $wt = $parts[3]
  if (-not $procCache.ContainsKey($winPid)) {
    $pn = ""
    try {
      $p = Get-Process -Id $winPid -ErrorAction SilentlyContinue
      if ($p) { $pn = $p.ProcessName }
    } catch {}
    $procCache[$winPid] = $pn
  }
  Write-Output "$h|$winPid|$isMin|$($procCache[$winPid])|$wt"
}
`;
    const out = (await runPowerShellRaw(psScript, 4000)).trim();
    if (!out) return [];
    const items: OpenWindowItem[] = [];
    for (const line of out.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const parts = trimmed.split('|');
      if (parts.length < 5) continue;
      const hwnd = Number(parts[0] || 0) || 0;
      const pid = Number(parts[1] || 0) || 0;
      if (!hwnd) continue;
      const isMinimized = parts[2] === '1';
      const processName = (parts[3] || '').trim();
      const windowTitle = parts.slice(4).join('|').trim();
      items.push({
        hwnd,
        pid,
        processName,
        windowTitle,
        isMinimized,
        isBrowser: /(chrome|msedge|brave|firefox|opera|vivaldi)/i.test(processName),
      });
    }
    return items;
  } catch {
    return [];
  }
}

const GENERIC_WINDOW_TARGET_RE =
  /^(?:aktif|ini|jendela\s+ini|aplikasi\s+ini|program\s+ini|window\s+ini|sekarang|active|current|window|app)$/i;

export async function focusWindow(target: string): Promise<ToolResult> {
  if (!isWindows) {
    return { success: false, output: 'Fokus jendela hanya berjalan di Windows.' };
  }
  const cleanTarget = target.trim();
  if (!cleanTarget) {
    return { success: false, output: 'Nama aplikasi tujuan belum disebut Bos.' };
  }
  try {
    const wins = await listOpenWindows();
    const matches = matchOpenWindows(wins, cleanTarget);
    if (matches.length === 0) {
      return {
        success: false,
        output: `Belum ada jendela "${cleanTarget}" yang sedang terbuka Bos.`,
      };
    }
    const chosen = matches.find((w) => !w.isMinimized) || matches[0];
    const safeHwnd = Math.floor(chosen.hwnd);
    const psScript = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class FocusWin {
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
}
"@
$h = [IntPtr]${safeHwnd}
if ([FocusWin]::IsIconic($h)) { [FocusWin]::ShowWindow($h, 9) | Out-Null }
[FocusWin]::BringWindowToTop($h) | Out-Null
[FocusWin]::SetForegroundWindow($h) | Out-Null
Write-Output "FOCUSED"
`;
    await withUltronClickThrough(() => runPowerShellRaw(psScript, 6000), false);
    return {
      success: true,
      output: `Siap Bos, sudah pindah ke **${chosen.processName || cleanTarget}** (${chosen.windowTitle.slice(0, 60)})!`,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { success: false, output: `Gagal pindah ke "${cleanTarget}": ${msg}` };
  }
}

export async function closeWindowOrApp(target?: string): Promise<ToolResult> {
  if (!isWindows) {
    return { success: false, output: 'Tutup jendela/aplikasi hanya berjalan di Windows.' };
  }
  const cleanTarget = (target || '').trim();
  try {
    const wins = await listOpenWindows();
    if (wins.length === 0) {
      return { success: false, output: 'Tidak ada jendela aplikasi lain yang sedang terbuka Bos.' };
    }
    let matched: OpenWindowItem[] = [];
    if (!cleanTarget || GENERIC_WINDOW_TARGET_RE.test(cleanTarget)) {
      const top = wins.find((w) => !w.isMinimized) || wins[0];
      if (top) matched = [top];
    } else {
      matched = matchOpenWindows(wins, cleanTarget);
    }
    if (matched.length === 0) {
      return {
        success: false,
        output: `Aku cek tidak ada jendela "${cleanTarget}" yang lagi terbuka Bos.`,
      };
    }
    const hwndCsv = matched.map((w) => Math.floor(w.hwnd)).join(',');
    const psScript = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class CloseWin {
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);
}
"@
foreach ($rawH in @(${hwndCsv})) {
  [CloseWin]::PostMessage([IntPtr]$rawH, 0x0010, [IntPtr]::Zero, [IntPtr]::Zero) | Out-Null
}
Write-Output "CLOSED_SENT"
`;
    await runPowerShellRaw(psScript, 6000);
    const procSummary = Array.from(
      new Set(matched.map((w) => w.processName || w.windowTitle.slice(0, 30)))
    ).join(', ');
    if (matched.length === 1) {
      return {
        success: true,
        output: `Beres Bos! Jendela **${procSummary}** (${matched[0].windowTitle.slice(0, 50)}) sudah aku tutup.`,
      };
    }
    return {
      success: true,
      output: `Beres Bos! Sudah aku tutup ${matched.length} jendela **${procSummary}**.`,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { success: false, output: `Gagal menutup jendela: ${msg}` };
  }
}

export async function manageWindowState(
  action: 'minimize' | 'maximize' | 'restore' | 'snap_left' | 'snap_right' | 'show_desktop',
  target?: string
): Promise<ToolResult> {
  if (action === 'show_desktop') {
    return minimizeAllWindows();
  }
  if (!isWindows) {
    return { success: false, output: 'Kontrol ukuran jendela hanya berjalan di Windows.' };
  }
  const cleanTarget = (target || '').trim();
  try {
    const wins = await listOpenWindows();
    let chosen: OpenWindowItem | undefined;
    if (!cleanTarget || GENERIC_WINDOW_TARGET_RE.test(cleanTarget)) {
      chosen = wins.find((w) => !w.isMinimized) || wins[0];
    } else {
      const m = matchOpenWindows(wins, cleanTarget);
      chosen = m.find((w) => !w.isMinimized) || m[0];
    }
    if (!chosen) {
      return {
        success: false,
        output: cleanTarget
          ? `Jendela "${cleanTarget}" tidak ditemukan Bos.`
          : 'Tidak ada jendela aplikasi aktif Bos.',
      };
    }
    const safeHwnd = Math.floor(chosen.hwnd);
    if (action === 'snap_left' || action === 'snap_right') {
      const vkDir = action === 'snap_left' ? 0x25 : 0x27;
      const psScript = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class SnapWin {
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
}
"@
$h = [IntPtr]${safeHwnd}
if ([SnapWin]::IsIconic($h)) { [SnapWin]::ShowWindow($h, 9) | Out-Null }
[SnapWin]::SetForegroundWindow($h) | Out-Null
Start-Sleep -Milliseconds 120
[SnapWin]::keybd_event(0x5B, 0, 0, [UIntPtr]::Zero)
[SnapWin]::keybd_event(${vkDir}, 0, 0, [UIntPtr]::Zero)
Start-Sleep -Milliseconds 40
[SnapWin]::keybd_event(${vkDir}, 0, 2, [UIntPtr]::Zero)
[SnapWin]::keybd_event(0x5B, 0, 2, [UIntPtr]::Zero)
Write-Output "SNAP_OK"
`;
      await withUltronClickThrough(() => runPowerShellRaw(psScript, 6000), false);
      return {
        success: true,
        output: `Siap Bos, jendela **${chosen.processName}** digeser ke ${action === 'snap_left' ? 'kiri' : 'kanan'}!`,
      };
    }
    const cmdShow = action === 'minimize' ? 6 : action === 'maximize' ? 3 : 9;
    const psScript = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class StateWin {
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
}
"@
$h = [IntPtr]${safeHwnd}
[StateWin]::ShowWindow($h, ${cmdShow}) | Out-Null
${action !== 'minimize' ? '[StateWin]::SetForegroundWindow($h) | Out-Null' : ''}
Write-Output "STATE_OK"
`;
    await runPowerShellRaw(psScript, 6000);
    const labelMap = {
      minimize: 'diminimize',
      maximize: 'diperbesar (maximize)',
      restore: 'dikembalikan ke ukuran normal',
    };
    return {
      success: true,
      output: `Siap Bos, jendela **${chosen.processName}** sudah ${labelMap[action]}!`,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { success: false, output: `Gagal mengatur jendela: ${msg}` };
  }
}

export async function typeInActiveWindow(
  text: string,
  pressEnter = false,
  targetHwnd?: number
): Promise<ToolResult> {
  if (!isWindows) {
    return { success: false, output: 'Ketik di jendela aktif hanya berjalan di Windows.' };
  }
  const cleanText = text;
  if (!cleanText) {
    return { success: false, output: 'Teks yang mau diketik masih kosong Bos.' };
  }
  const hwnd =
    targetHwnd && targetHwnd > 0 ? Math.floor(targetHwnd) : (await getActiveWindowBrief()).hwnd;
  if (!hwnd) {
    return { success: false, output: 'Tidak ada jendela aplikasi aktif untuk mengetik Bos.' };
  }
  return pasteIntoFocusedWindow(cleanText, hwnd, pressEnter);
}

export async function pasteIntoFocusedWindow(
  text: string,
  targetHwnd?: number,
  pressEnter = false
): Promise<ToolResult> {
  if (!isWindows) {
    return { success: false, output: 'Paste ke jendela aktif hanya berjalan di Windows.' };
  }
  const prevClip = clipboard.readText();
  const safeHwnd = targetHwnd && targetHwnd > 0 ? Math.floor(targetHwnd) : 0;
  try {
    clipboard.writeText(text);
    const psScript = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class PasteHelper {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
}
"@
$hwnd = [IntPtr]${safeHwnd}
if ($hwnd -ne [IntPtr]::Zero) {
  [PasteHelper]::SetForegroundWindow($hwnd) | Out-Null
  Start-Sleep -Milliseconds 100
}
[System.Windows.Forms.SendKeys]::SendWait("^v")
${pressEnter ? `Start-Sleep -Milliseconds 180
[System.Windows.Forms.SendKeys]::SendWait("{ENTER}")` : ''}
Write-Output "PASTED_OK"
`;
    await withUltronClickThrough(() => runPowerShellRaw(psScript, 7000), false);
    return { success: true, output: `Berhasil menempel "${text}".` };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { success: false, output: `Gagal menempel teks: ${msg}` };
  } finally {
    await new Promise((r) => setTimeout(r, 120));
    if (prevClip !== text) {
      clipboard.writeText(prevClip);
    }
  }
}

export async function pressKeyOnScreen(
  key: ScreenKeyAction,
  targetHwnd?: number
): Promise<ToolResult> {
  if (!isWindows) {
    return { success: false, output: 'Kontrol tombol keyboard hanya berjalan di Windows.' };
  }
  const keyMap: Record<ScreenKeyAction, { send: string; label: string }> = {
    enter: { send: '{ENTER}', label: 'Enter' },
    escape: { send: '{ESC}', label: 'Esc' },
    tab: { send: '{TAB}', label: 'Tab' },
    backspace: { send: '{BACKSPACE}', label: 'Backspace' },
    delete: { send: '{DELETE}', label: 'Delete' },
    space: { send: ' ', label: 'Spasi' },
    up: { send: '{UP}', label: 'Panah Atas' },
    down: { send: '{DOWN}', label: 'Panah Bawah' },
    left: { send: '{LEFT}', label: 'Panah Kiri' },
    right: { send: '{RIGHT}', label: 'Panah Kanan' },
    page_down: { send: '{PGDN}', label: 'Page Down' },
    page_up: { send: '{PGUP}', label: 'Page Up' },
    home: { send: '{HOME}', label: 'Home' },
    end: { send: '{END}', label: 'End' },
    close_tab: { send: '^w', label: 'tutup tab (Ctrl+W)' },
    new_tab: { send: '^t', label: 'tab baru (Ctrl+T)' },
    next_tab: { send: '^{TAB}', label: 'tab berikutnya (Ctrl+Tab)' },
    prev_tab: { send: '^+{TAB}', label: 'tab sebelumnya (Ctrl+Shift+Tab)' },
    reopen_tab: { send: '^+t', label: 'buka ulang tab (Ctrl+Shift+T)' },
    address_bar: { send: '^l', label: 'kolom alamat (Ctrl+L)' },
    copy: { send: '^c', label: 'Salin (Ctrl+C)' },
    paste: { send: '^v', label: 'Tempel (Ctrl+V)' },
    cut: { send: '^x', label: 'Potong (Ctrl+X)' },
    save: { send: '^s', label: 'Simpan (Ctrl+S)' },
    undo: { send: '^z', label: 'Undo (Ctrl+Z)' },
    redo: { send: '^y', label: 'Redo (Ctrl+Y)' },
    select_all: { send: '^a', label: 'Pilih Semua (Ctrl+A)' },
    find: { send: '^f', label: 'Cari (Ctrl+F)' },
    print: { send: '^p', label: 'Cetak (Ctrl+P)' },
    close_window: { send: '%{F4}', label: 'tutup jendela (Alt+F4)' },
    switch_window: { send: '%{TAB}', label: 'pindah jendela (Alt+Tab)' },
    zoom_in: { send: '^=', label: 'Zoom In (Ctrl+=)' },
    zoom_out: { send: '^-', label: 'Zoom Out (Ctrl+-)' },
    zoom_reset: { send: '^0', label: 'Reset Zoom (Ctrl+0)' },
    fullscreen: { send: '{F11}', label: 'Layar Penuh (F11)' },
  };
  const chosen = keyMap[key];
  if (!chosen) {
    return { success: false, output: `Tombol tidak dikenal: ${key}` };
  }
  try {
    const skipPid = process.pid;
    const safeHwnd = targetHwnd && targetHwnd > 0 ? Math.floor(targetHwnd) : 0;
    const psScript = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public class KeyHelper {
  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
  [StructLayout(LayoutKind.Sequential)]
  public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out int lpdwProcessId);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);
  [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr hWnd, int nIndex);
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out int pvAttribute, int cbAttribute);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);

  public static IntPtr FindTopWindow(int skipPid) {
    IntPtr found = IntPtr.Zero;
    EnumWindows((hWnd, lParam) => {
      if (!IsWindowVisible(hWnd) || IsIconic(hWnd)) return true;
      int cloaked = 0;
      if (DwmGetWindowAttribute(hWnd, 14, out cloaked, 4) == 0 && cloaked != 0) return true;
      int exStyle = GetWindowLong(hWnd, -20);
      if ((exStyle & 0x00000080) != 0) return true;
      StringBuilder cls = new StringBuilder(128);
      GetClassName(hWnd, cls, 128);
      string cName = cls.ToString();
      if (cName == "Shell_TrayWnd" || cName == "Progman" || cName == "WorkerW" ||
          cName == "NotifyIconOverflowWindow" || cName == "ForegroundStaging" ||
          cName == "TopLevelWindowForOverflowXamlIsland") return true;
      int pid = 0;
      GetWindowThreadProcessId(hWnd, out pid);
      if (pid == skipPid || pid == 0) return true;
      StringBuilder sb = new StringBuilder(512);
      GetWindowText(hWnd, sb, 512);
      string title = sb.ToString().Trim();
      if (string.IsNullOrEmpty(title) || title.StartsWith("ULTRON", StringComparison.OrdinalIgnoreCase)) return true;
      RECT r;
      if (!GetWindowRect(hWnd, out r)) return true;
      if ((r.Right - r.Left) < 260 || (r.Bottom - r.Top) < 180) return true;
      found = hWnd;
      return false;
    }, IntPtr.Zero);
    return found;
  }
}
"@
[KeyHelper]::SetProcessDPIAware() | Out-Null
$hwnd = [IntPtr]${safeHwnd}
if ($hwnd -eq [IntPtr]::Zero) {
  $hwnd = [KeyHelper]::FindTopWindow(${skipPid})
}
if ($hwnd -eq [IntPtr]::Zero) {
  Write-Output "NO_WINDOW"
  exit 0
}
[KeyHelper]::SetForegroundWindow($hwnd) | Out-Null
Start-Sleep -Milliseconds 140
[System.Windows.Forms.SendKeys]::SendWait('${chosen.send}')
Write-Output "KEY_OK"
`;
    const out = (await runPowerShellRaw(psScript, 8000)).trim();
    if (out.includes('NO_WINDOW')) {
      return { success: false, output: 'Tidak ada jendela aplikasi aktif yang bisa menerima tombol Bos.' };
    }
    return { success: true, output: `Siap Bos, sudah ku-tekan ${chosen.label}!` };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { success: false, output: `Gagal menekan tombol ${chosen.label}: ${msg}` };
  }
}

export function findSearchInputOnScreen(
  snapshot: ScreenSnapshot,
  fieldHint?: string
): ScreenElementItem | null {
  const negativeRe =
    /\b(email|e-mail|password|sandi|kata\s+sandi|login|masuk|telepon|phone|no\s*hp|username|captcha|voucher|kode\s+promo|newsletter|komentar|comment)\b/i;
  const searchKwRe =
    /(cari|search|telusuri|temukan|ketik|apa\s+yang|mau\s+cari|mau\s+ke\s+mana|tujuan|keyword|kata\s+kunci|query|find|produk|barang|mobil|hotel|lokasi|kota|destinasi|filter|searchbox)/i;
  const ocrSearchRe =
    /(apa\s+yang\s+(?:sedang\s+)?(?:anda|kamu)\s+cari|cari\s+(?:di\s+|mobil|hotel|produk|barang|tiket|rumah|kerja|apa|sesuatu)|search(?:\s+for|\s+here|\.\.\.)?|ketik\s+(?:di\s+sini|kata\s+kunci|pencarian)|mau\s+(?:ke\s+mana|cari\s+apa)|tujuan|telusuri|temukan|masukkan\s+kata\s+kunci)/i;

  const hintGenericWords = /^(kolom|pencarian|search|input|kotak|field|box|di|pada|form|bar|web|website)$/i;
  const hintClean = (fieldHint || '')
    .toLowerCase()
    .split(/\s+/)
    .map((w) => w.replace(/[^a-z0-9]/g, ''))
    .filter((w) => w.length >= 2 && !hintGenericWords.test(w));

  const candidates: Array<{ el: ScreenElementItem; score: number }> = [];

  for (const el of snapshot.elements || []) {
    if (el.x <= 0 || el.y <= 0) continue;
    const nm = (el.name || '').trim();
    const nmLow = nm.toLowerCase();
    const valLow = (el.value || '').toLowerCase();
    const combined = `${nmLow} ${valLow}`.trim();

    if (hintClean.length > 0) {
      const FIELD_SYNONYMS: Record<string, string[]> = {
        lokasi: ['kota', 'daerah', 'wilayah', 'area', 'location', 'city', 'tujuan', 'provinsi'],
        kota: ['lokasi', 'daerah', 'city', 'location', 'area'],
        merek: ['merk', 'brand', 'make'],
        merk: ['merek', 'brand', 'make'],
        harga: ['price', 'budget', 'rp', 'minimal', 'maksimal'],
        model: ['tipe', 'type', 'varian', 'seri'],
        urutkan: ['sort', 'urut', 'filter'],
      };
      let score = 0;
      const hintPhrase = hintClean.join(' ');
      if (hintPhrase && combined.includes(hintPhrase)) score += 12;
      let tokenMatched = false;
      for (const tk of hintClean) {
        const variants = [tk, ...(FIELD_SYNONYMS[tk] || [])];
        if (variants.some((v) => combined.includes(v))) {
          score += combined.includes(tk) ? 6 : 4;
          tokenMatched = true;
        }
      }
      if (!tokenMatched) continue;
      if (el.type === 'input') score += 10;
      else if (el.type === 'combobox') score += 8;
      else if (el.type === 'button') score += 4;
      else if (el.type === 'ocr_line') score += 3;
      candidates.push({ el, score });
      continue;
    }

    if (negativeRe.test(combined)) continue;

    if (el.type === 'input') {
      let score = 15;
      if (searchKwRe.test(combined)) score += 18;
      if ((el.w || 0) >= 140) score += 5;
      if ((el.h || 0) >= 24 && (el.h || 0) <= 70) score += 3;
      candidates.push({ el, score });
    } else if (el.type === 'ocr_line' && ocrSearchRe.test(nm)) {
      candidates.push({ el, score: 22 });
    } else if (el.type === 'button' && /^(cari|search|telusuri)$/i.test(nm)) {
      candidates.push({ el, score: 6 });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  const strong = candidates.find((c) => c.score >= 10);
  if (strong) return strong.el;
  const fallback = candidates.find((c) => c.score >= 6);
  return fallback ? fallback.el : null;
}

export function findNearbySubmitButton(
  snapshot: ScreenSnapshot,
  inputEl: ScreenElementItem
): ScreenElementItem | null {
  const submitRe =
    /^(cari|search|temukan|telusuri|cari\s+sekarang|cari\s+mobil|cari\s+hotel|cari\s+tiket|go|submit)$/i;
  let best: { el: ScreenElementItem; isButton: boolean; dist: number } | null = null;

  for (const el of snapshot.elements || []) {
    if (el.type !== 'button' && el.type !== 'ocr_line') continue;
    if (el.x === inputEl.x && el.y === inputEl.y) continue;
    const nm = (el.name || '').trim();
    if (!submitRe.test(nm)) continue;

    const below =
      el.y > inputEl.y + 8 && el.y - inputEl.y <= 200 && Math.abs(el.x - inputEl.x) <= 280;
    const right =
      el.x > inputEl.x + 20 && el.x - inputEl.x <= 420 && Math.abs(el.y - inputEl.y) <= 60;
    if (!below && !right) continue;

    const dist = Math.hypot(el.x - inputEl.x, el.y - inputEl.y);
    const isButton = el.type === 'button';
    if (
      !best ||
      (isButton && !best.isButton) ||
      (isButton === best.isButton && dist < best.dist)
    ) {
      best = { el, isButton, dist };
    }
  }

  return best ? best.el : null;
}

export async function scrollScreen(
  direction: 'down' | 'up' = 'down',
  speed: 'slow' | 'normal' | 'fast' = 'normal'
): Promise<ToolResult> {
  if (!isWindows) {
    return { success: false, output: 'Scroll layar hanya berjalan di Windows.' };
  }
  try {
    const steps = speed === 'slow' ? 10 : speed === 'fast' ? 8 : 6;
    const magnitude = speed === 'slow' ? 65 : speed === 'fast' ? 200 : 120;
    const stepDelta = direction === 'up' ? magnitude : -magnitude;
    const delayMs = speed === 'slow' ? 95 : speed === 'fast' ? 25 : 45;
    const skipPid = process.pid;

    const psScript = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public class ScrollHelper {
  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
  [StructLayout(LayoutKind.Sequential)]
  public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out int lpdwProcessId);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);
  [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr hWnd, int nIndex);
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out int pvAttribute, int cbAttribute);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint dwFlags, int dx, int dy, int dwData, UIntPtr dwExtraInfo);

  public static IntPtr FindTopWindow(int skipPid) {
    IntPtr found = IntPtr.Zero;
    EnumWindows((hWnd, lParam) => {
      if (!IsWindowVisible(hWnd) || IsIconic(hWnd)) return true;
      int cloaked = 0;
      if (DwmGetWindowAttribute(hWnd, 14, out cloaked, 4) == 0 && cloaked != 0) return true;
      int exStyle = GetWindowLong(hWnd, -20);
      if ((exStyle & 0x00000080) != 0) return true;
      StringBuilder cls = new StringBuilder(128);
      GetClassName(hWnd, cls, 128);
      string cName = cls.ToString();
      if (cName == "Shell_TrayWnd" || cName == "Progman" || cName == "WorkerW" ||
          cName == "NotifyIconOverflowWindow" || cName == "ForegroundStaging" ||
          cName == "TopLevelWindowForOverflowXamlIsland") return true;
      int pid = 0;
      GetWindowThreadProcessId(hWnd, out pid);
      if (pid == skipPid || pid == 0) return true;
      StringBuilder sb = new StringBuilder(512);
      GetWindowText(hWnd, sb, 512);
      string title = sb.ToString().Trim();
      if (string.IsNullOrEmpty(title) || title.StartsWith("ULTRON", StringComparison.OrdinalIgnoreCase)) return true;
      RECT r;
      if (!GetWindowRect(hWnd, out r)) return true;
      if ((r.Right - r.Left) < 260 || (r.Bottom - r.Top) < 180) return true;
      found = hWnd;
      return false;
    }, IntPtr.Zero);
    return found;
  }
}
"@
[ScrollHelper]::SetProcessDPIAware() | Out-Null
$hwnd = [ScrollHelper]::FindTopWindow(${skipPid})
if ($hwnd -eq [IntPtr]::Zero) {
  Write-Output "NO_WINDOW"
  exit 0
}
$r = New-Object ScrollHelper+RECT
[ScrollHelper]::GetWindowRect($hwnd, [ref]$r) | Out-Null
$cx = [int](($r.Left + $r.Right) / 2)
$cy = [int](($r.Top + $r.Bottom) / 2)
[ScrollHelper]::SetForegroundWindow($hwnd) | Out-Null
Start-Sleep -Milliseconds 120
[ScrollHelper]::SetCursorPos($cx, $cy) | Out-Null
Start-Sleep -Milliseconds 40
for ($i = 0; $i -lt ${steps}; $i++) {
  [ScrollHelper]::mouse_event(0x0800, 0, 0, ${stepDelta}, [UIntPtr]::Zero)
  Start-Sleep -Milliseconds ${delayMs}
}
Write-Output "SCROLLED"
`;
    const out = (await withUltronClickThrough(() => runPowerShellRaw(psScript, 10000), false)).trim();
    if (out.includes('NO_WINDOW')) {
      return { success: false, output: 'Tidak ada jendela aplikasi aktif yang bisa di-scroll Bos.' };
    }
    const dirLabel = direction === 'up' ? 'ke atas' : 'ke bawah';
    const speedLabel = speed === 'slow' ? 'pelan-pelan' : speed === 'fast' ? 'cepat' : '';
    return {
      success: true,
      output: `Siap Bos, sudah ku-scroll ${dirLabel}${speedLabel ? ` ${speedLabel}` : ''}!`,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { success: false, output: `Gagal scroll layar: ${msg}` };
  }
}

export async function browserNavigate(
  action: 'back' | 'forward' | 'refresh' = 'back'
): Promise<ToolResult> {
  if (!isWindows) {
    return { success: false, output: 'Navigasi browser hanya berjalan di Windows.' };
  }
  try {
    const skipPid = process.pid;
    const keys = action === 'forward' ? '%{RIGHT}' : action === 'refresh' ? '{F5}' : '%{LEFT}';
    const psScript = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
using System.Text;
public class NavHelper {
  public delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
  [StructLayout(LayoutKind.Sequential)]
  public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out int lpdwProcessId);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);
  [DllImport("user32.dll")] public static extern int GetWindowLong(IntPtr hWnd, int nIndex);
  [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr hwnd, int dwAttribute, out int pvAttribute, int cbAttribute);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

  public static IntPtr FindTopWindow(int skipPid) {
    IntPtr found = IntPtr.Zero;
    EnumWindows((hWnd, lParam) => {
      if (!IsWindowVisible(hWnd) || IsIconic(hWnd)) return true;
      int cloaked = 0;
      if (DwmGetWindowAttribute(hWnd, 14, out cloaked, 4) == 0 && cloaked != 0) return true;
      int exStyle = GetWindowLong(hWnd, -20);
      if ((exStyle & 0x00000080) != 0) return true;
      StringBuilder cls = new StringBuilder(128);
      GetClassName(hWnd, cls, 128);
      string cName = cls.ToString();
      if (cName == "Shell_TrayWnd" || cName == "Progman" || cName == "WorkerW" ||
          cName == "NotifyIconOverflowWindow" || cName == "ForegroundStaging" ||
          cName == "TopLevelWindowForOverflowXamlIsland") return true;
      int pid = 0;
      GetWindowThreadProcessId(hWnd, out pid);
      if (pid == skipPid || pid == 0) return true;
      StringBuilder sb = new StringBuilder(512);
      GetWindowText(hWnd, sb, 512);
      string title = sb.ToString().Trim();
      if (string.IsNullOrEmpty(title) || title.StartsWith("ULTRON", StringComparison.OrdinalIgnoreCase)) return true;
      RECT r;
      if (!GetWindowRect(hWnd, out r)) return true;
      if ((r.Right - r.Left) < 260 || (r.Bottom - r.Top) < 180) return true;
      found = hWnd;
      return false;
    }, IntPtr.Zero);
    return found;
  }
}
"@
[NavHelper]::SetProcessDPIAware() | Out-Null
$hwnd = [NavHelper]::FindTopWindow(${skipPid})
if ($hwnd -eq [IntPtr]::Zero) {
  Write-Output "NO_WINDOW"
  exit 0
}
[NavHelper]::SetForegroundWindow($hwnd) | Out-Null
Start-Sleep -Milliseconds 140
[System.Windows.Forms.SendKeys]::SendWait('${keys}')
Write-Output "NAV_OK"
`;
    const out = (await runPowerShellRaw(psScript, 8000)).trim();
    if (out.includes('NO_WINDOW')) {
      return { success: false, output: 'Tidak ada jendela browser/aplikasi aktif untuk kembali Bos.' };
    }
    const label =
      action === 'forward'
        ? 'maju ke halaman berikutnya'
        : action === 'refresh'
          ? 'me-refresh halaman'
          : 'kembali ke halaman sebelumnya';
    return { success: true, output: `Siap Bos, sudah ku-${label}!` };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { success: false, output: `Gagal navigasi halaman: ${msg}` };
  }
}

export function inferTopicFromScreen(snapshot: ScreenSnapshot): string {
  if (snapshot.url) {
    try {
      const parsed = new URL(
        /^https?:\/\//i.test(snapshot.url) ? snapshot.url : `https://${snapshot.url}`
      );
      const q =
        parsed.searchParams.get('q') ||
        parsed.searchParams.get('query') ||
        parsed.searchParams.get('search_query') ||
        parsed.searchParams.get('p');
      if (q && q.trim()) {
        return q.trim();
      }
    } catch {
      // ignore invalid URL
    }
  }

  const title = (snapshot.windowTitle || '').trim();
  if (!title) return '';

  const searchTitleMatch = title.match(
    /^(.+?)\s*[-–|]\s*(?:Google Search|Penelusuran Google|Bing|DuckDuckGo|Yahoo Search|Search)\b/i
  );
  if (searchTitleMatch?.[1]) {
    return searchTitleMatch[1].trim();
  }

  if (/(chrome|msedge|brave|firefox|opera|vivaldi)/i.test(snapshot.processName || '')) {
    const cleaned = title
      .replace(
        /\s*[-–|]\s*(?:Google Chrome|Microsoft[\u200B\s]*Edge|Mozilla Firefox|Brave|Opera|Vivaldi)\s*$/i,
        ''
      )
      .trim();
    if (
      cleaned &&
      !/^(new tab|tab baru|google|bing|start page|halaman baru|home)$/i.test(cleaned)
    ) {
      return cleaned;
    }
  }

  return '';
}

const SCREEN_NAV_NOISE_REGEX =
  /^(skip to|lewati ke|accessibility|aksesibilitas|sign in|masuk|login|google|all|semua|images|gambar|videos|video|news|berita|shopping|belanja|maps|peta|more|lainnya|tools|alat|settings|setelan|privacy|privasi|terms|persyaratan|about|tentang|help|bantuan|feedback|masukan|next|berikutnya|previous|sebelumnya|search|telusuri|filters|filter|\d+)$/i;

export function extractScreenWebLinks(snapshot: ScreenSnapshot): WebLinkItem[] {
  const items: WebLinkItem[] = [];
  const seen = new Set<string>();

  for (const el of snapshot.elements || []) {
    if (el.type !== 'link') continue;
    if (isAdOrSponsoredElement(el)) continue;
    const title = (el.name || '').trim();
    if (!title || SCREEN_NAV_NOISE_REGEX.test(title)) continue;

    const rawUrl = (el.url || '').trim();
    const lowUrl = rawUrl.toLowerCase();
    if (
      lowUrl.startsWith('javascript:') ||
      lowUrl.includes('google.com/search') ||
      lowUrl.includes('accounts.google.com') ||
      lowUrl.includes('support.google.com') ||
      lowUrl.includes('policies.google.com') ||
      lowUrl.includes('bing.com/search') ||
      lowUrl.includes('bing.com/ck') ||
      isAdUrl(lowUrl)
    ) {
      continue;
    }

    const hasHttp = /^https?:\/\//i.test(rawUrl);
    if (!hasHttp && title.length < 12) continue;

    const finalUrl = hasHttp ? rawUrl : `screen-click://${el.x},${el.y}`;
    const dedupeKey = hasHttp ? finalUrl.toLowerCase() : title.toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    items.push({
      title,
      url: finalUrl,
      domain: hasHttp ? extractDomain(finalUrl) : 'Klik di layar',
      screenX: el.x,
      screenY: el.y,
      windowHwnd: snapshot.hwnd,
    });

    if (items.length >= 8) break;
  }

  return items;
}

export async function openLocalPath(
  targetPath: string,
  revealInExplorer = false
): Promise<ToolResult> {
  try {
    if (revealInExplorer && isWindows) {
      await runPowerShellRaw(`Start-Process "explorer.exe" "/select,\`"${targetPath.replace(/"/g, '')}\`""`);
      return { success: true, output: `Membuka File Explorer di lokasi: ${targetPath}` };
    }
    const errMsg = await shell.openPath(targetPath);
    if (errMsg) {
      return { success: false, output: `Gagal membuka ${targetPath}: ${errMsg}` };
    }
    return { success: true, output: `Berhasil membuka: ${targetPath}` };
  } catch (err: unknown) {
    return {
      success: false,
      output: `Gagal membuka file: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export async function saveScreenshotToPictures(): Promise<ToolResult> {
  try {
    const shot = await captureScreen();
    if (!shot.success || !shot.imageBase64) return shot;
    const fs = await import('fs/promises');
    const pathMod = await import('path');
    const picDir = pathMod.join(os.homedir(), 'Pictures');
    await fs.mkdir(picDir, { recursive: true });
    const filename = `ULTRON_${new Date().toISOString().replace(/[:.]/g, '-')}.jpg`;
    const fullPath = pathMod.join(picDir, filename);
    await fs.writeFile(fullPath, Buffer.from(shot.imageBase64, 'base64'));
    return { success: true, output: `Screenshot tersimpan di: ${fullPath}`, files: [fullPath] };
  } catch (err: unknown) {
    return {
      success: false,
      output: `Gagal simpan screenshot: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export async function minimizeAllWindows(): Promise<ToolResult> {
  try {
    if (isWindows) {
      await runPowerShellRaw(`(New-Object -ComObject Shell.Application).MinimizeAll()`);
    }
    return { success: true, output: 'Semua jendela diminimize ke desktop.' };
  } catch (err: unknown) {
    return { success: false, output: `Gagal minimize: ${err instanceof Error ? err.message : String(err)}` };
  }
}

export async function lockWorkstation(): Promise<ToolResult> {
  try {
    if (isWindows) {
      await runPowerShellRaw(`rundll32.exe user32.dll,LockWorkStation`);
    }
    return { success: true, output: 'Layar PC dikunci.' };
  } catch (err: unknown) {
    return { success: false, output: `Gagal kunci layar: ${err instanceof Error ? err.message : String(err)}` };
  }
}

export async function openFolder(folderQuery: string): Promise<ToolResult> {
  const clean = folderQuery.trim();
  const low = clean.toLowerCase();
  const folderMap: Record<string, { target: string; label: string }> = {
    downloads: { target: 'shell:Downloads', label: 'Downloads' },
    download: { target: 'shell:Downloads', label: 'Downloads' },
    unduhan: { target: 'shell:Downloads', label: 'Downloads' },
    documents: { target: 'shell:Personal', label: 'Documents' },
    document: { target: 'shell:Personal', label: 'Documents' },
    dokumen: { target: 'shell:Personal', label: 'Documents' },
    desktop: { target: 'shell:Desktop', label: 'Desktop' },
    pictures: { target: 'shell:My Pictures', label: 'Pictures' },
    gambar: { target: 'shell:My Pictures', label: 'Pictures' },
    foto: { target: 'shell:My Pictures', label: 'Pictures' },
    music: { target: 'shell:My Music', label: 'Music' },
    musik: { target: 'shell:My Music', label: 'Music' },
    videos: { target: 'shell:My Video', label: 'Videos' },
    video: { target: 'shell:My Video', label: 'Videos' },
  };
  let target = folderMap[low]?.target || '';
  let label = folderMap[low]?.label || clean;

  if (!target && /^[a-z]:\\?$/i.test(clean)) {
    const drv = clean[0].toUpperCase();
    target = `${drv}:\\`;
    label = `Drive ${drv}:`;
  } else if (!target && /^[a-z]:\\/i.test(clean)) {
    target = clean;
    label = clean;
  } else if (!target) {
    return {
      success: false,
      output: `Folder "${clean}" tidak dikenal Bos. Coba Downloads, Documents, Desktop, Pictures, Music, Videos, atau Drive C:/D:.`,
    };
  }

  try {
    if (isWindows) {
      const safeTarget = target.replace(/'/g, "''");
      await runPowerShellRaw(`Start-Process -FilePath 'explorer.exe' -ArgumentList '${safeTarget}'`, 6000);
      return { success: true, output: `Siap Bos, folder **${label}** sudah kebuka di File Explorer!` };
    }
    return { success: false, output: 'Buka folder Windows hanya berjalan di Windows.' };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { success: false, output: `Gagal membuka folder ${label}: ${msg}` };
  }
}

export async function setSystemBrightness(op: 'up' | 'down' | number): Promise<ToolResult> {
  if (!isWindows) {
    return { success: false, output: 'Atur kecerahan layar hanya berjalan di Windows.' };
  }
  try {
    const deltaOrVal =
      typeof op === 'number'
        ? `$next = [Math]::Max(5, [Math]::Min(100, ${Math.round(op)}))`
        : op === 'up'
          ? `$next = [Math]::Max(5, [Math]::Min(100, $cur + 15))`
          : `$next = [Math]::Max(5, [Math]::Min(100, $cur - 15))`;
    const psScript = `
$b = Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $b) {
  Write-Output "NO_WMI"
  exit 0
}
$cur = [int]$b.CurrentBrightness
${deltaOrVal}
$m = Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $m) {
  Write-Output "NO_WMI"
  exit 0
}
Invoke-CimMethod -InputObject $m -MethodName WmiSetBrightness -Arguments @{ Timeout = 1; Brightness = [byte]$next } | Out-Null
Write-Output "BRIGHT:$next"
`;
    const out = (await runPowerShellRaw(psScript, 6000)).trim();
    if (out.includes('NO_WMI')) {
      return {
        success: false,
        output: 'Monitor eksternal/PC desktop tidak mendukung pengaturan kecerahan lewat Windows WMI Bos.',
      };
    }
    const m = out.match(/BRIGHT:(\d+)/);
    return {
      success: true,
      output: m
        ? `Siap Bos, kecerahan layar diatur ke ${m[1]}%!`
        : 'Siap Bos, kecerahan layar sudah disesuaikan!',
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { success: false, output: `Gagal mengatur kecerahan: ${msg}` };
  }
}

export async function searchLocalFiles(query: string, openInExplorer = false): Promise<ToolResult> {
  const cleanQuery = query.trim().replace(/["'`]/g, '');
  const keywords = cleanQuery
    .split(/\s+/)
    .map((k) => k.trim())
    .filter((k) => k.length >= 2);

  if (keywords.length === 0) {
    return { success: false, output: 'Kata kunci nama file atau folder yang dicari masih kosong.' };
  }

  try {
    if (isWindows) {
      const kwArrayPs = keywords.map((k) => `"${k}"`).join(',');
      const psScript = `
$keywords = @(${kwArrayPs})
$roots = @(
  [Environment]::GetFolderPath('Desktop'),
  [Environment]::GetFolderPath('MyDocuments'),
  "$env:USERPROFILE\\Downloads",
  [Environment]::GetFolderPath('MyPictures'),
  [Environment]::GetFolderPath('MyVideos'),
  [Environment]::GetFolderPath('MyMusic'),
  "C:\\ultron",
  "D:\\",
  "E:\\"
) | Where-Object { $_ -and (Test-Path $_) } | Select-Object -Unique

$allMatches = @()
$partialMatches = @()

foreach ($r in $roots) {
  $depth = if ($r -match '^[DE]:\\\\$') { 3 } else { 4 }
  $items = Get-ChildItem -Path $r -Recurse -Depth $depth -ErrorAction SilentlyContinue
  foreach ($item in $items) {
    $nameLower = $item.Name.ToLower()
    $hitCount = 0
    foreach ($kw in $keywords) {
      if ($nameLower.Contains($kw.ToLower())) { $hitCount++ }
    }
    if ($hitCount -eq $keywords.Count) {
      $allMatches += $item.FullName
      if ($allMatches.Count -ge 8) { break }
    } elseif ($hitCount -gt 0 -and $partialMatches.Count -lt 8) {
      $partialMatches += $item.FullName
    }
  }
  if ($allMatches.Count -ge 8) { break }
}

$final = if ($allMatches.Count -gt 0) { $allMatches } else { $partialMatches }
if ($final.Count -eq 0) {
  Write-Output "NOT_FOUND"
  exit 0
}

$first = $final[0]
${openInExplorer ? 'Start-Process "explorer.exe" "/select,`"$first`""' : ''}
$final | Select-Object -First 8
`;
      const out = await runPowerShellRaw(psScript, 18000);
      if (!out || out === 'NOT_FOUND') {
        return {
          success: false,
          output: `Belum ketemu file/folder yang mengandung kata "${cleanQuery}" di Desktop, Documents, Downloads, Pictures, Videos, Music, atau Drive D/E.`,
        };
      }
      const files = out
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      return {
        success: true,
        output: files.map((f, i) => `${i + 1}. ${f}`).join('\n'),
        files,
      };
    }

    const { stdout } = await execAsync(
      `find ~ -maxdepth 4 -iname "*${keywords[0]}*" 2>/dev/null | head -n 8`,
      { timeout: 10000, windowsHide: true }
    );
    const files = stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    return {
      success: files.length > 0,
      output: files.length > 0 ? files.map((f, i) => `${i + 1}. ${f}`).join('\n') : `File "${cleanQuery}" tidak ditemukan.`,
      files,
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { success: false, output: `Gagal mencari file: ${msg}` };
  }
}

export async function callChatGptVoice(): Promise<ToolResult> {
  if (!isWindows) {
    return {
      success: false,
      output: 'Fitur klik tombol telepon aplikasi ChatGPT Desktop hanya berjalan di Windows.',
    };
  }

  try {
    let templatePath = '';
    const tplCandidates = [
      path.join(process.cwd(), 'assets', 'chatgpt_voice_btn.png'),
      path.join(__dirname, '..', 'assets', 'chatgpt_voice_btn.png'),
      path.join(process.resourcesPath || '', 'assets', 'chatgpt_voice_btn.png'),
    ];
    for (const c of tplCandidates) {
      try {
        await fs.access(c);
        templatePath = c;
        break;
      } catch {
        // try next
      }
    }
    const safeTplPath = templatePath.replace(/'/g, "''");

    const psScript = `
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @"
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
public class WinHelper {
  [StructLayout(LayoutKind.Sequential)]
  public struct RECT { public int Left; public int Top; public int Right; public int Bottom; }
  [StructLayout(LayoutKind.Sequential)]
  public struct POINT { public int X; public int Y; }
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr hwnd, IntPtr hdcBlt, uint nFlags);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);
  [DllImport("user32.dll")] public static extern IntPtr ChildWindowFromPointEx(IntPtr hwndParent, POINT pt, uint flags);
  [DllImport("user32.dll")] public static extern int MapWindowPoints(IntPtr hWndFrom, IntPtr hWndTo, ref POINT lpPoints, uint cPoints);
  [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT lpPoint);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint dwFlags, int dx, int dy, uint dwData, UIntPtr dwExtraInfo);
  [DllImport("user32.dll")] public static extern IntPtr FindWindow(string lpClassName, string lpWindowName);
  public static void ClickAt(int x, int y) {
    POINT oldPt;
    bool hasOld = GetCursorPos(out oldPt);
    SetCursorPos(x, y);
    System.Threading.Thread.Sleep(60);
    mouse_event(0x0002, 0, 0, 0, UIntPtr.Zero);
    mouse_event(0x0004, 0, 0, 0, UIntPtr.Zero);
    if (hasOld) {
      System.Threading.Thread.Sleep(30);
      SetCursorPos(oldPt.X, oldPt.Y);
    }
  }
  public static Bitmap CaptureWindowBackground(IntPtr hwnd) {
    RECT r;
    if (!GetWindowRect(hwnd, out r)) return null;
    int w = r.Right - r.Left;
    int h = r.Bottom - r.Top;
    if (w <= 100 || h <= 100) return null;
    Bitmap bmp = new Bitmap(w, h, PixelFormat.Format24bppRgb);
    using (Graphics g = Graphics.FromImage(bmp)) {
      IntPtr hdc = g.GetHdc();
      PrintWindow(hwnd, hdc, 2);
      g.ReleaseHdc(hdc);
    }
    return bmp;
  }
  public static void SendBackgroundClick(IntPtr hwnd, int winRelX, int winRelY) {
    RECT r;
    if (!GetWindowRect(hwnd, out r)) return;
    POINT pt = new POINT { X = r.Left + winRelX, Y = r.Top + winRelY };
    POINT clientPt = pt;
    MapWindowPoints(IntPtr.Zero, hwnd, ref clientPt, 1);
    IntPtr target = ChildWindowFromPointEx(hwnd, clientPt, 0x0001 | 0x0002);
    if (target == IntPtr.Zero) target = hwnd;
    POINT targetPt = pt;
    MapWindowPoints(IntPtr.Zero, target, ref targetPt, 1);
    IntPtr lParam = (IntPtr)((targetPt.Y << 16) | (targetPt.X & 0xFFFF));
    PostMessage(target, 0x0201, (IntPtr)1, lParam);
    System.Threading.Thread.Sleep(40);
    PostMessage(target, 0x0202, IntPtr.Zero, lParam);
  }
  public static int[] FindTemplate(Bitmap screen, Bitmap tpl, int xStart, int yStart, int xEnd, int yEnd) {
    int sw = screen.Width, sh = screen.Height;
    BitmapData sData = screen.LockBits(new Rectangle(0, 0, sw, sh), ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb);
    byte[] sBuf = new byte[Math.Abs(sData.Stride) * sh];
    Marshal.Copy(sData.Scan0, sBuf, 0, sBuf.Length);
    int sStride = Math.Abs(sData.Stride);
    screen.UnlockBits(sData);

    int[] sizes = new int[] { 20, 24, 28, 32, 36, 40, 17 };
    double bestScore = 999999.0;
    int bestX = -1, bestY = -1;

    foreach (int sz in sizes) {
      int tw = sz;
      int th = Math.Max(10, (int)Math.Round(sz * ((double)tpl.Height / tpl.Width)));
      if (tw >= (xEnd - xStart) || th >= (yEnd - yStart)) continue;

      using (Bitmap scaled = new Bitmap(tw, th)) {
        using (Graphics g = Graphics.FromImage(scaled)) {
          g.InterpolationMode = System.Drawing.Drawing2D.InterpolationMode.Bilinear;
          g.DrawImage(tpl, 0, 0, tw, th);
        }
        BitmapData tData = scaled.LockBits(new Rectangle(0, 0, tw, th), ImageLockMode.ReadOnly, PixelFormat.Format24bppRgb);
        byte[] tBuf = new byte[Math.Abs(tData.Stride) * th];
        Marshal.Copy(tData.Scan0, tBuf, 0, tBuf.Length);
        int tStride = Math.Abs(tData.Stride);
        scaled.UnlockBits(tData);

        int maxY = yEnd - th;
        int maxX = xEnd - tw;
        int step = 2;

        for (int y = yStart; y <= maxY; y += 2) {
          for (int x = xStart; x <= maxX; x += 2) {
            // Quick center pre-filter: must have blue/white pixels inside the button
            int cx = x + tw / 2;
            int cy = y + th / 2;
            int cIdx = cy * sStride + cx * 3;
            byte cb = sBuf[cIdx], cr = sBuf[cIdx + 2];
            if (cb < 130 && cr < 130) continue;

            long diffSum = 0;
            int samples = 0;
            for (int ty = 2; ty < th - 2; ty += step) {
              int sRow = (y + ty) * sStride;
              int tRow = ty * tStride;
              for (int tx = 2; tx < tw - 2; tx += step) {
                int sI = sRow + (x + tx) * 3;
                int tI = tRow + tx * 3;
                diffSum += Math.Abs(sBuf[sI] - tBuf[tI]) + Math.Abs(sBuf[sI + 1] - tBuf[tI + 1]) + Math.Abs(sBuf[sI + 2] - tBuf[tI + 2]);
                samples += 3;
              }
            }
            if (samples > 0) {
              double mae = (double)diffSum / samples;
              if (mae < bestScore) {
                bestScore = mae;
                bestX = x + tw / 2;
                bestY = y + th / 2;
              }
            }
          }
        }
      }
    }
    if (bestX >= 0 && bestScore < 52.0) {
      return new int[] { bestX, bestY, (int)Math.Round(bestScore) };
    }
    return null;
  }
}
"@
[WinHelper]::SetProcessDPIAware() | Out-Null
$tplPath = '${safeTplPath}'

function Find-ChatGptProc {
  Get-Process -ErrorAction SilentlyContinue | Where-Object {
    ($_.ProcessName -match 'ChatGPT' -or $_.MainWindowTitle -match 'ChatGPT') -and $_.MainWindowHandle -ne 0
  } | Select-Object -First 1
}

$proc = Find-ChatGptProc

# 1. Check Windows Taskbar directly via UI Automation (handles pinned or minimized taskbar icon!)
if (-not $proc) {
  try {
    $trayHwnd = [WinHelper]::FindWindow("Shell_TrayWnd", $null)
    if ($trayHwnd -ne [IntPtr]::Zero) {
      $trayRoot = [System.Windows.Automation.AutomationElement]::FromHandle($trayHwnd)
      $btnCond = New-Object System.Windows.Automation.PropertyCondition(
        [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
        [System.Windows.Automation.ControlType]::Button
      )
      $trayBtns = $trayRoot.FindAll([System.Windows.Automation.TreeScope]::Descendants, $btnCond)
      foreach ($tb in $trayBtns) {
        if ($tb.Current.Name -match 'ChatGPT') {
          $pt = $null
          if ($tb.TryGetClickablePoint([ref]$pt)) {
            [WinHelper]::ClickAt([int]$pt.X, [int]$pt.Y)
            Start-Sleep -Milliseconds 600
            $proc = Find-ChatGptProc
            break
          }
        }
      }
    }
  } catch {}
}

# 2. If still not open, check Taskbar Pinned .lnk, Get-StartApps, or Start Menu .lnk (NEVER open browser!)
if (-not $proc) {
  $taskbarLnk = Get-ChildItem -Path "$env:APPDATA\\Microsoft\\Internet Explorer\\Quick Launch\\User Pinned\\TaskBar" -Filter "*ChatGPT*.lnk" -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($taskbarLnk) {
    Start-Process $taskbarLnk.FullName
  } else {
    $uwp = Get-StartApps | Where-Object { $_.Name -like "*ChatGPT*" } | Select-Object -First 1
    if ($uwp) {
      Start-Process "explorer.exe" "shell:AppsFolder\\$($uwp.AppID)"
    } else {
      $startLnk = Get-ChildItem -Path @(
        "$env:APPDATA\\Microsoft\\Windows\\Start Menu\\Programs",
        "$env:ProgramData\\Microsoft\\Windows\\Start Menu\\Programs"
      ) -Recurse -Filter "*ChatGPT*.lnk" -ErrorAction SilentlyContinue | Select-Object -First 1
      if ($startLnk) {
        Start-Process $startLnk.FullName
      } else {
        Write-Output "NOT_FOUND_ON_TASKBAR"
        exit 0
      }
    }
  }
  for ($i = 0; $i -lt 16; $i++) {
    Start-Sleep -Milliseconds 350
    $proc = Find-ChatGptProc
    if ($proc) { break }
  }
}

if (-not $proc) {
  Write-Output "NOT_FOUND_ON_TASKBAR"
  exit 0
}

Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms

$prevHwnd = [WinHelper]::GetForegroundWindow()
$hwnd = $proc.MainWindowHandle
$screenW = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea.Width
$screenH = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea.Height
$winW = 520
$winH = 420
$posX = [Math]::Max(20, $screenW - $winW - 20)
$posY = [Math]::Max(20, $screenH - $winH - 20)
[WinHelper]::ShowWindow($hwnd, 9) | Out-Null
[WinHelper]::SetWindowPos($hwnd, [IntPtr]::Zero, $posX, $posY, $winW, $winH, 0x0040) | Out-Null
[WinHelper]::SetForegroundWindow($hwnd) | Out-Null
Start-Sleep -Milliseconds 380

function Finish-VoiceClick($msg) {
  Start-Sleep -Milliseconds 150
  [WinHelper]::ShowWindow($hwnd, 6) | Out-Null
  if ($prevHwnd -ne [IntPtr]::Zero -and $prevHwnd -ne $hwnd) {
    [WinHelper]::SetForegroundWindow($prevHwnd) | Out-Null
  }
  Write-Output $msg
  exit 0
}

function Invoke-UiaElement($rootEl, $patternRegex, $excludeRegex) {
  $invCond = New-Object System.Windows.Automation.PropertyCondition(
    [System.Windows.Automation.AutomationElement]::IsInvokePatternAvailableProperty,
    $true
  )
  $elements = $rootEl.FindAll([System.Windows.Automation.TreeScope]::Descendants, $invCond)
  foreach ($el in $elements) {
    $name = ($el.Current.Name + " " + $el.Current.AutomationId).Trim()
    $low = $name.ToLower()
    if (-not $low) { continue }
    if ($excludeRegex -and ($low -match $excludeRegex)) { continue }
    if ($low -match $patternRegex) {
      $invoke = $null
      if ($el.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$invoke)) {
        $invoke.Invoke()
        return $name
      }
    }
  }
  return $null
}

try {
  $root = [System.Windows.Automation.AutomationElement]::FromHandle($hwnd)

  # 3a. Ensure we are on 'Chat' (not Codex/Work)
  Invoke-UiaElement $root '^chat$' $null | Out-Null
  Start-Sleep -Milliseconds 120

  # 3b. Click 'New chat' (or send Ctrl+Shift+O fallback)
  $newChatClicked = Invoke-UiaElement $root '^new chat$|^obrolan baru$' $null
  if (-not $newChatClicked) {
    [System.Windows.Forms.SendKeys]::SendWait("^+o")
  }
  Start-Sleep -Milliseconds 450
} catch {}

# 3c. Proven AP2T-style Image Template Matching using assets/chatgpt_voice_btn.png
if ($tplPath -and (Test-Path $tplPath)) {
  try {
    $screenBounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
    $rect = New-Object WinHelper+RECT
    $hasRect = [WinHelper]::GetWindowRect($hwnd, [ref]$rect)
    if ($hasRect -and ($rect.Right - $rect.Left) -gt 200 -and ($rect.Bottom - $rect.Top) -gt 200) {
      $winLeft = [Math]::Max(0, $rect.Left)
      $winTop = [Math]::Max(0, $rect.Top)
      $winRight = [Math]::Min($screenBounds.Width, $rect.Right)
      $winBottom = [Math]::Min($screenBounds.Height, $rect.Bottom)
    } else {
      $winLeft = 0; $winTop = 0; $winRight = $screenBounds.Width; $winBottom = $screenBounds.Height
    }

    $winW = $winRight - $winLeft
    $winH = $winBottom - $winTop
    $bmp = New-Object System.Drawing.Bitmap($winW, $winH)
    $gfx = [System.Drawing.Graphics]::FromImage($bmp)
    $gfx.CopyFromScreen($winLeft, $winTop, 0, 0, $bmp.Size)
    $gfx.Dispose()

    $tpl = [System.Drawing.Bitmap]::FromFile($tplPath)
    $xStart = [int]($winW * 0.25)
    $xEnd   = [int]($winW * 0.95)
    $yStart = [int]($winH * 0.20)
    $yEnd   = [int]($winH * 0.85)
    $match = [WinHelper]::FindTemplate($bmp, $tpl, $xStart, $yStart, $xEnd, $yEnd)
    $tpl.Dispose()
    $bmp.Dispose()

    if ($match -ne $null) {
      $cx = $winLeft + $match[0]
      $cy = $winTop + $match[1]
      [WinHelper]::ClickAt($cx, $cy)
      Finish-VoiceClick "CLICKED_TEMPLATE:$cx,$cy"
    }
  } catch {}
}

# 3d. Fallback: UIA Voice button or Mic neighbor
try {
  $root = [System.Windows.Automation.AutomationElement]::FromHandle($hwnd)
  $voiceClicked = Invoke-UiaElement $root 'voice|use voice|start voice|suara|bicara|audio|realtime|waveform' 'dictate|microphone|\bmic\b|mute'
  if ($voiceClicked) {
    Finish-VoiceClick "CLICKED_UIA:$voiceClicked"
  }

  $btnCond = New-Object System.Windows.Automation.PropertyCondition(
    [System.Windows.Automation.AutomationElement]::ControlTypeProperty,
    [System.Windows.Automation.ControlType]::Button
  )
  $allButtons = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, $btnCond)
  foreach ($b in $allButtons) {
    $bName = ($b.Current.Name + " " + $b.Current.AutomationId).Trim().ToLower()
    if ($bName -match 'dictate|microphone|\bmic\b') {
      $micRect = $b.Current.BoundingRectangle
      if (-not $micRect.IsEmpty -and $micRect.Width -gt 0 -and $micRect.Height -gt 0) {
        $targetX = [int]($micRect.Right + 22)
        $targetY = [int]($micRect.Top + ($micRect.Height / 2))
        [WinHelper]::ClickAt($targetX, $targetY)
        Finish-VoiceClick "CLICKED_MIC_NEIGHBOR:$targetX,$targetY"
      }
    }
  }
} catch {}

# 3e. Fallback: DPI-aware blue-circle scan inside ChatGPT window
try {
  $screenBounds = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
  $rect = New-Object WinHelper+RECT
  $hasRect = [WinHelper]::GetWindowRect($hwnd, [ref]$rect)
  if ($hasRect -and ($rect.Right - $rect.Left) -gt 200 -and ($rect.Bottom - $rect.Top) -gt 200) {
    $winLeft = [Math]::Max(0, $rect.Left)
    $winTop = [Math]::Max(0, $rect.Top)
    $winRight = [Math]::Min($screenBounds.Width, $rect.Right)
    $winBottom = [Math]::Min($screenBounds.Height, $rect.Bottom)
  } else {
    $winLeft = 0; $winTop = 0; $winRight = $screenBounds.Width; $winBottom = $screenBounds.Height
  }

  $winW = $winRight - $winLeft
  $winH = $winBottom - $winTop
  $bmp = New-Object System.Drawing.Bitmap($winW, $winH)
  $gfx = [System.Drawing.Graphics]::FromImage($bmp)
  $gfx.CopyFromScreen($winLeft, $winTop, 0, 0, $bmp.Size)
  $gfx.Dispose()

  $xStart = [int]($winW * 0.35)
  $xEnd   = [int]($winW * 0.92)
  $yStart = [int]($winH * 0.25)
  $yEnd   = [int]($winH * 0.80)

  $sumX = 0; $sumY = 0; $count = 0
  for ($y = $yStart; $y -lt $yEnd; $y += 2) {
    for ($x = $xStart; $x -lt $xEnd; $x += 2) {
      $c = $bmp.GetPixel($x, $y)
      if ($c.B -gt 170 -and $c.R -lt 110 -and ($c.B - $c.R) -gt 80) {
        $sumX += ($winLeft + $x)
        $sumY += ($winTop + $y)
        $count++
      }
    }
  }
  $bmp.Dispose()

  if ($count -ge 15) {
    $cx = [int]($sumX / $count)
    $cy = [int]($sumY / $count)
    [WinHelper]::ClickAt($cx, $cy)
    Finish-VoiceClick "CLICKED_BLUE_BTN:$cx,$cy"
  }
} catch {}

Write-Output "FOCUSED_APP"
`;
    const hiddenWins = BrowserWindow.getAllWindows().filter((w) => !w.isDestroyed() && w.isVisible());
    for (const w of hiddenWins) {
      w.setIgnoreMouseEvents(true);
      w.setOpacity(0);
    }
    if (hiddenWins.length > 0) {
      await new Promise((r) => setTimeout(r, 100));
    }

    let out = '';
    try {
      out = await runPowerShellRaw(psScript, 15000);
    } finally {
      for (const w of hiddenWins) {
        if (!w.isDestroyed()) {
          w.setOpacity(1);
          w.setIgnoreMouseEvents(false);
        }
      }
    }

    if (out === 'NOT_FOUND_ON_TASKBAR') {
      return {
        success: false,
        output: 'Aplikasi ChatGPT tidak ditemukan di Taskbar atau PC kamu Bos.',
      };
    }
    if (!out.startsWith('CLICKED_')) {
      return {
        success: false,
        output: 'Aplikasi ChatGPT sudah dibuka, tapi tombol biru Voice-nya belum ketemu di layar Bos.',
      };
    }
    return { success: true, output: out };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { success: false, output: `Gagal memanggil aplikasi ChatGPT: ${msg}` };
  }
}

export async function endChatGptVoice(): Promise<ToolResult> {
  if (!isWindows) {
    return { success: false, output: 'Hanya berjalan di Windows.' };
  }
  try {
    const psScript = `
Add-Type -AssemblyName UIAutomationClient
Add-Type -AssemblyName UIAutomationTypes
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class WinEndHelper {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
}
"@
$prevHwnd = [WinEndHelper]::GetForegroundWindow()
$proc = Get-Process -ErrorAction SilentlyContinue | Where-Object {
  ($_.ProcessName -match 'ChatGPT' -or $_.MainWindowTitle -match 'ChatGPT') -and $_.MainWindowHandle -ne 0
} | Select-Object -First 1

if (-not $proc) {
  Write-Output "NOT_RUNNING"
  exit 0
}

$hwnd = $proc.MainWindowHandle
[WinEndHelper]::ShowWindow($hwnd, 9) | Out-Null
[WinEndHelper]::SetForegroundWindow($hwnd) | Out-Null
Start-Sleep -Milliseconds 250

$ended = $false
try {
  $root = [System.Windows.Automation.AutomationElement]::FromHandle($hwnd)
  $invCond = New-Object System.Windows.Automation.PropertyCondition(
    [System.Windows.Automation.AutomationElement]::IsInvokePatternAvailableProperty,
    $true
  )
  $elements = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, $invCond)
  foreach ($el in $elements) {
    $name = ($el.Current.Name + " " + $el.Current.AutomationId).Trim().ToLower()
    if (-not $name) { continue }
    if ($name -match 'end|close|exit|hang up|leave|stop voice|tutup|matikan|keluar' -and $name -notmatch 'minimize|maximize|close window') {
      $invoke = $null
      if ($el.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$invoke)) {
        $invoke.Invoke()
        $ended = $true
        break
      }
    }
  }
} catch {}

if (-not $ended) {
  [System.Windows.Forms.SendKeys]::SendWait("{ESC}")
  Start-Sleep -Milliseconds 120
  [System.Windows.Forms.SendKeys]::SendWait("^+o")
}

Start-Sleep -Milliseconds 150
[WinEndHelper]::ShowWindow($hwnd, 6) | Out-Null
if ($prevHwnd -ne [IntPtr]::Zero -and $prevHwnd -ne $hwnd) {
  [WinEndHelper]::SetForegroundWindow($prevHwnd) | Out-Null
}
Write-Output "ENDED_VOICE"
`;
    const out = await runPowerShellRaw(psScript, 10000);
    return { success: true, output: out || 'ENDED_VOICE' };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { success: false, output: `Gagal mematikan telepon ChatGPT: ${msg}` };
  }
}

export async function showChatGptWindow(): Promise<ToolResult> {
  if (!isWindows) {
    return { success: false, output: 'Hanya berjalan di Windows.' };
  }
  try {
    const psScript = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class WinShowHelper {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
}
"@
$proc = Get-Process -ErrorAction SilentlyContinue | Where-Object {
  ($_.ProcessName -match 'ChatGPT' -or $_.MainWindowTitle -match 'ChatGPT') -and $_.MainWindowHandle -ne 0
} | Select-Object -First 1

if (-not $proc) {
  Write-Output "NOT_FOUND"
  exit 0
}
[WinShowHelper]::ShowWindow($proc.MainWindowHandle, 3) | Out-Null
[WinShowHelper]::SetForegroundWindow($proc.MainWindowHandle) | Out-Null
Write-Output "SHOWN"
`;
    const out = await runPowerShellRaw(psScript, 6000);
    if (out === 'NOT_FOUND') {
      return { success: false, output: 'Jendela ChatGPT tidak ditemukan Bos.' };
    }
    return { success: true, output: 'Jendela ChatGPT ditampilkan di layar Bos.' };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { success: false, output: `Gagal menampilkan ChatGPT: ${msg}` };
  }
}

export async function hideChatGptWindow(): Promise<ToolResult> {
  if (!isWindows) {
    return { success: false, output: 'Hanya berjalan di Windows.' };
  }
  try {
    const psScript = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class WinHideHelper {
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
}
"@
$proc = Get-Process -ErrorAction SilentlyContinue | Where-Object {
  ($_.ProcessName -match 'ChatGPT' -or $_.MainWindowTitle -match 'ChatGPT') -and $_.MainWindowHandle -ne 0
} | Select-Object -First 1

if (-not $proc) {
  Write-Output "NOT_FOUND"
  exit 0
}
[WinHideHelper]::ShowWindow($proc.MainWindowHandle, 6) | Out-Null
Write-Output "HIDDEN"
`;
    const out = await runPowerShellRaw(psScript, 6000);
    if (out === 'NOT_FOUND') {
      return { success: false, output: 'Jendela ChatGPT tidak ditemukan Bos.' };
    }
    return { success: true, output: 'Jendela ChatGPT disembunyikan ke latar belakang Bos.' };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return { success: false, output: `Gagal menyembunyikan ChatGPT: ${msg}` };
  }
}
