import { exec, execFile } from 'child_process';
import fs from 'fs/promises';
import path from 'path';
import { promisify } from 'util';
import os from 'os';
import { BrowserWindow, clipboard, desktopCapturer, shell } from 'electron';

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
  whatsapp: 'whatsapp:',
  wa: 'whatsapp:',
  settings: 'ms-settings:',
  pengaturan: 'ms-settings:',
  taskmgr: 'taskmgr',
  'task manager': 'taskmgr',
  paint: 'mspaint',
  word: 'winword',
  excel: 'excel',
  powerpoint: 'powerpnt',
  discord: 'discord',
  telegram: 'telegram',
  steam: 'steam:',
  downloads: 'shell:Downloads',
  download: 'shell:Downloads',
};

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
    if (
      low.includes('duckduckgo.com/') ||
      low.includes('bing.com/ck/') ||
      low.includes('bing.com/aclick') ||
      low.includes('google.com/aclk') ||
      low.includes('doubleclick.net') ||
      low.includes('adservice.google')
    ) {
      return null;
    }
    return href;
  } catch {
    return null;
  }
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
    if (!res.ok) return [];
    const html = await res.text();
    const blocks = html.split(/(?=<div[^>]*class="[^"]*(?:result\s|links_main)[^"]*")/i);
    const items: WebLinkItem[] = [];
    const seen = new Set<string>();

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
    return items;
  } catch {
    return [];
  }
}

async function fetchBingResults(query: string, limit = 5): Promise<WebLinkItem[]> {
  try {
    const res = await fetch(
      `https://www.bing.com/search?q=${encodeURIComponent(query)}&setlang=id&cc=ID`,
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
    const url = `https://www.bing.com/search?q=${encodeURIComponent(query)}&setlang=id&cc=ID`;
    await Promise.race([
      win.loadURL(url, { userAgent: BROWSER_UA }),
      new Promise<void>((resolve) => setTimeout(resolve, 7500)),
    ]);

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

export async function searchWebSmart(query: string, limit = 5): Promise<WebLinkItem[]> {
  const results = await fetchDuckDuckGoResults(query, limit);
  const seen = new Set(results.map((r) => r.url));

  if (results.length < 2) {
    const bingItems = await fetchBingResults(query, limit);
    for (const item of bingItems) {
      if (!seen.has(item.url)) {
        seen.add(item.url);
        results.push(item);
        if (results.length >= limit) break;
      }
    }
  }

  if (results.length === 0) {
    const fallbackItems = await fetchResultsViaHiddenWindow(query, limit);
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

const TRUSTED_DOMAINS = [
  'traveloka.com',
  'tiket.com',
  'agoda.com',
  'booking.com',
  'tripadvisor.',
  'pegipegi.com',
  'kompas.com',
  'detik.com',
  'cnnindonesia.com',
  'idntimes.com',
  'kumparan.com',
  'wikipedia.org',
  'tokopedia.com',
  'shopee.co.id',
  'blibli.com',
  'halodoc.com',
  'alodokter.com',
  'pergikuliner.com',
  'google.com/maps',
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
];

const PENALTY_PATTERNS = [
  'facebook.com/login',
  'instagram.com',
  'tiktok.com',
  'pinterest.',
  'linkedin.com/login',
  '.pdf',
];

export function rankRecommendedLinks(query: string, links: WebLinkItem[]): WebLinkItem[] {
  const tokens = query
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.replace(/[^a-z0-9]/g, ''))
    .filter((t) => t.length >= 2);

  return links
    .map((item, idx) => {
      let score = (links.length - idx) * 3;
      const titleLow = (item.title || '').toLowerCase();
      const snippetLow = (item.snippet || '').toLowerCase();
      const urlLow = (item.url || '').toLowerCase();

      for (const tk of tokens) {
        if (titleLow.includes(tk)) score += 4;
        if (snippetLow.includes(tk)) score += 2;
      }
      if (TRUSTED_DOMAINS.some((d) => urlLow.includes(d))) {
        score += 6;
      }
      if (RECOM_KEYWORDS.some((kw) => titleLow.includes(kw) || snippetLow.includes(kw))) {
        score += 3;
      }
      if (PENALTY_PATTERNS.some((p) => urlLow.includes(p))) {
        score -= 8;
      }
      return { item: { ...item }, score };
    })
    .sort((a, b) => b.score - a.score)
    .map((x) => x.item);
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
