import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import {
  browserNavigate,
  clickScreenPoint,
  closeWindowOrApp,
  extractScreenWebLinks,
  fetchPageContent,
  filterNonGenericLinks,
  findNearbySubmitButton,
  findSearchInputOnScreen,
  focusWindow,
  getActiveWindowBrief,
  getClipboardText,
  getSystemStats,
  inferTopicFromScreen,
  isAdOrSponsoredElement,
  isDefinitionOrNoiseLink,
  isGenericPortalLink,
  listOpenWindows,
  lockWorkstation,
  manageWindowState,
  mediaControl,
  minimizeAllWindows,
  openApp,
  openFolder,
  openLocalPath,
  openUrl,
  pasteIntoFocusedWindow,
  playMusic,
  pressKeyOnScreen,
  rankRecommendedLinks,
  readActiveScreen,
  saveScreenshotToPictures,
  ScreenKeyAction,
  ScreenSnapshot,
  scrollScreen,
  searchLocalFiles,
  searchWeb,
  searchWebSmart,
  setSystemBrightness,
  stopBackgroundMusic,
  ToolResult,
  typeAtScreenPoint,
  typeInActiveWindow,
  WebLinkItem,
} from './pcControl';
import {
  callEmbeddedChatGptVoice,
  endEmbeddedChatGptVoice,
  hideEmbeddedChatGpt,
  showEmbeddedChatGpt,
} from './chatgptEmbed';
import {
  AiPlannedAction,
  analyzeScreenWithOllama,
  answerComparisonWithOllama,
  decideNextScreenStepWithOllama,
  DEFAULT_OLLAMA_MODEL,
  LocalChatMessage,
  planActionWithOllama,
  streamLocalChat,
  summarizeWebResearch,
} from './localChat';
import type { ToolEvent } from './preload';

export interface SkillRunContext {
  enableLocalAiChat?: boolean;
  ollamaUrl?: string;
  ollamaModel?: string;
  onStreamChunk?: (chunk: string) => void;
  onToolEvent?: (event: ToolEvent) => void;
}

export interface SkillMatch {
  skillId: string;
  toolName: string;
  args: Record<string, unknown>;
  run: (ctx?: SkillRunContext) => Promise<ToolResult>;
  formatReply: (res: ToolResult) => string;
  nextPendingSlot?: PendingSlot;
}

type PendingSlot =
  | 'music'
  | 'open_app'
  | 'file_search'
  | 'web_search'
  | 'web_research'
  | 'pick_file'
  | 'pick_web'
  | null;
let pendingSlot: PendingSlot = null;
let lastFoundFiles: string[] = [];
let lastWebResults: WebLinkItem[] = [];
let lastWebQuery = '';
let lastScreenSnapshot: ScreenSnapshot | null = null;

interface ActiveGoalState {
  active: boolean;
  topic: string;
  userPreferences: string[];
  candidates: string[];
  inspectedHistory: string[];
}
let activeGoal: ActiveGoalState | null = null;
const NOTES_FILE = path.join(os.homedir(), '.ultron-notes.json');

const TYPO_DICTIONARY = [
  'buka',
  'putar',
  'setel',
  'mainkan',
  'lagu',
  'musik',
  'cari',
  'file',
  'folder',
  'explorer',
  'chrome',
  'youtube',
  'spotify',
  'whatsapp',
  'discord',
  'telegram',
  'chatgpt',
  'telepon',
  'clipboard',
  'volume',
  'suara',
  'pause',
  'lanjut',
  'status',
  'skill',
  'matikan',
  'berhenti',
  'ultron',
  'halo',
  'makasih',
  'laptop',
  'komputer',
  'dengerin',
  'telusuri',
  'rekomen',
  'rekomendasi',
  'website',
  'google',
  'browser',
  'layar',
  'screen',
  'klik',
  'pencet',
  'jelasin',
  'halaman',
  'pencarian',
  'bandingkan',
  'scroll',
];

const SHORT_TYPOS: Record<string, string> = {
  bka: 'buka',
  bk: 'buka',
  buak: 'buka',
  bula: 'buka',
  ptar: 'putar',
  ptr: 'putar',
  lgu: 'lagu',
  lga: 'lagu',
  cri: 'cari',
  cr: 'cari',
  cair: 'cari',
  ytub: 'youtube',
  yutub: 'youtube',
  yuutbe: 'youtube',
  utube: 'youtube',
  wa: 'whatsapp',
  wasap: 'whatsapp',
  gpt: 'chatgpt',
  chtgpt: 'chatgpt',
  tlpon: 'telepon',
  telpon: 'telepon',
  crom: 'chrome',
  krome: 'chrome',
  lg: 'lagi',
  rekom: 'rekomendasi',
  rekomenin: 'rekomendasi',
  telusur: 'telusuri',
  tlsuri: 'telusuri',
  googl: 'google',
  gugel: 'google',
  ktik: 'ketik',
  skrol: 'scroll',
  scrol: 'scroll',
  klom: 'kolom',
  pncarian: 'pencarian',
  pencarin: 'pencarian',
};

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] =
        a[i - 1] === b[j - 1]
          ? dp[i - 1][j - 1]
          : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }
  return dp[m][n];
}

const TYPO_SAFE_WORDS = new Set([
  'lalu', 'baru', 'dari', 'satu', 'tahu', 'terus', 'trus', 'lokasi', 'kota',
  'hari', 'buku', 'suka', 'kata', 'nama', 'lama', 'sama', 'kaya', 'bisa', 'atau',
  'kami', 'kamu', 'pada', 'sini', 'situ', 'mana', 'kapan', 'foto', 'video',
]);

function normalizeTypos(text: string): string {
  return text
    .split(/\s+/)
    .map((word) => {
      const clean = word.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (!clean) return word;
      if (SHORT_TYPOS[clean]) return SHORT_TYPOS[clean];
      if (clean.length < 4 || TYPO_DICTIONARY.includes(clean) || TYPO_SAFE_WORDS.has(clean)) {
        return word;
      }

      const maxDist = clean.length >= 6 ? 2 : 1;
      let bestWord = word;
      let bestDist = maxDist + 1;
      for (const dict of TYPO_DICTIONARY) {
        if (Math.abs(dict.length - clean.length) > maxDist) continue;
        const d = levenshtein(clean, dict);
        if (d < bestDist) {
          bestDist = d;
          bestWord = dict;
        }
      }
      return bestDist <= maxDist ? bestWord : word;
    })
    .join(' ');
}

function pick<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function cleanFiller(text: string): string {
  return text
    .replace(
      /\b(ultron|bro|bos|cuy|bre|gan|bang|mas|kak|min|eh|hey|oi|woi|kuy|yuk|tolong|coba|dong|dongg|deh|ya|yah|nih|tuh|sih|lah|mah|kok|kan|kek|gitu|itu|ini|plis|please|sekarang|aja|dulu|bentar|dikit|banget|saya|aku|ku|kamu|mu|mau|pengen|pengin|ingin|butuh|perlu|buat|untuk|sama|lagi|yang|yg|nya|ada|gak|ga|nggak)\b/gi,
      ' '
    )
    .replace(/\s+/g, ' ')
    .trim();
}

function parsePickedIndex(lower: string): number {
  const ordinalMap: Record<string, number> = {
    pertama: 1,
    satu: 1,
    kedua: 2,
    dua: 2,
    ketiga: 3,
    tiga: 3,
    keempat: 4,
    empat: 4,
    kelima: 5,
    lima: 5,
  };
  const numMatch = lower.match(/\d+/);
  if (numMatch) {
    return parseInt(numMatch[0], 10);
  }
  for (const [word, idx] of Object.entries(ordinalMap)) {
    if (new RegExp(`\\b${word}\\b`, 'i').test(lower)) {
      return idx;
    }
  }
  return 0;
}

function trimSentence(text: string, maxLen = 220): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const slice = clean.slice(0, maxLen);
  const lastSpace = slice.lastIndexOf(' ');
  return `${(lastSpace > 40 ? slice.slice(0, lastSpace) : slice).trim()}...`;
}

function extractCleanResearchTopic(lower: string): string {
  return cleanFiller(
    lower.replace(
      /\b(cari|cariin|carikan|nyari|search|googling|telusuri|telusur|jelajahi|eksplor|explore|riset|selidiki|bandingin|bandingkan|pilihin|pilih|buka|bukain|bukakan|open|klik|pencet|cek|cekin|baca|lihat|liat|mana|yang|yg|paling|rekomen|rekomendasi|rekomended|recommended|terbaik|bagus|best|murah|review|populer|unggulan|tadi|hasil|hasilnya|dari|di|d|ada|google|browser|chrome|edge|internet|layar|screen|halaman|tab|web|website|websitenya|webnya|situs|situsnya|link|linknya|dong|coba|tolong|aja|nih|tuh|bro|bos|ultron|aku|ku|saya|mau|pengen|butuh|ini|itu|nya)\b/gi,
      ' '
    )
  );
}

async function openOrClickLink(link: WebLinkItem): Promise<ToolResult> {
  if (link.url.startsWith('screen-click://') && link.screenX && link.screenY) {
    return clickScreenPoint(link.screenX, link.screenY, link.windowHwnd);
  }
  return openUrl(link.url);
}

function extractCandidatesFromText(text: string): string[] {
  const found: string[] = [];
  const lines = text.split('\n');
  for (const line of lines) {
    const m = line.match(/^\s*(?:[-•*]|\d+[.)])\s*(?:\*\*)?([^:*\n—–(-]{3,55})/);
    if (m && m[1]) {
      const cand = m[1].trim().replace(/\s+/g, ' ');
      if (
        cand &&
        !/^(saran terbaik|catatan|kesimpulan|sumber|info)/i.test(cand) &&
        !found.some((f) => f.toLowerCase() === cand.toLowerCase())
      ) {
        found.push(cand);
      }
    }
  }
  return found.slice(0, 8);
}

function upsertActiveGoal(topic: string, candidates: string[], preference?: string): void {
  const cleanTopic = topic.trim();
  if (!cleanTopic) return;
  if (!activeGoal || !activeGoal.active || activeGoal.topic.toLowerCase() !== cleanTopic.toLowerCase()) {
    activeGoal = {
      active: true,
      topic: cleanTopic,
      userPreferences: preference ? [preference] : [],
      candidates,
      inspectedHistory: [],
    };
  } else {
    if (preference && !activeGoal.userPreferences.includes(preference)) {
      activeGoal.userPreferences.push(preference);
    }
    if (candidates.length > 0) {
      activeGoal.candidates = candidates;
    }
  }
}

async function executeGoalComparisonOrQuestion(
  userQuestion: string,
  ctx?: SkillRunContext
): Promise<ToolResult> {
  const topic = activeGoal?.topic || lastWebQuery || '';
  const candidates = activeGoal?.candidates || [];
  const prefs = activeGoal?.userPreferences || [];

  const isBareCompare = /^(?:coba\s+|tolong\s+)?(?:bandingkan|bandingin|compare)\s*(?:dong|aja|dulu|ya)?$/i.test(
    userQuestion.trim()
  );
  const candPair =
    candidates.length >= 2
      ? `${candidates[0]} vs ${candidates[1]}`
      : candidates.length === 1
        ? candidates[0]
        : '';

  const searchQ = isBareCompare && candPair
    ? `${candPair} ${topic} perbandingan`
    : `${userQuestion} ${candPair && !userQuestion.toLowerCase().includes(candidates[0].toLowerCase()) ? '' : ''}${topic}`.trim();

  ctx?.onStreamChunk?.(`🔍 Lagi nyari perbandingan/info di Google buat "${searchQ}"...`);
  const rawResults = await searchWebSmart(searchQ, 6);
  const curated = filterNonGenericLinks(rawResults, searchQ);
  const targets = rankRecommendedLinks(searchQ, curated).slice(0, 3);

  if (targets.length === 0) {
    await searchWeb(searchQ, 'google');
    return {
      success: true,
      output: `Udah aku bukain pencarian Google buat "${searchQ}" di browser ya Bos! Mau cek hasil yang mana?`,
    };
  }

  const digests = await Promise.all(targets.map((t) => fetchPageContent(t)));
  lastWebResults = targets.map((t, i) => ({ ...t, recommended: i === 0 }));

  if (ctx?.enableLocalAiChat) {
    const aiRes = await answerComparisonWithOllama(
      ctx.ollamaUrl || 'http://127.0.0.1:11434',
      ctx.ollamaModel || DEFAULT_OLLAMA_MODEL,
      {
        topic: topic || searchQ,
        userQuestion,
        userPreferences: prefs,
        candidates,
        digests,
      },
      ctx.onStreamChunk
    );
    if (aiRes.usedOllama && aiRes.reply) {
      return {
        success: true,
        output: aiRes.reply,
        links: lastWebResults,
      };
    }
  }

  const summaryBullets = digests
    .slice(0, 2)
    .map((d) => `• **${d.title}** (${d.domain}): ${trimSentence(d.content || d.snippet, 160)}`)
    .join('\n');
  return {
    success: true,
    output: `Ini hasil pencarian Google untuk **"${searchQ}"** Bos:\n${summaryBullets}\n\nKalau mau lihat lebih detail, klik kartunya di bawah ya! Menurutmu prioritas utamanya lebih ke harga, kualitas, atau fitur apa?`,
    links: lastWebResults,
  };
}

async function executeListingSearch(
  query: string,
  openBrowser = true,
  ctx?: SkillRunContext
): Promise<ToolResult> {
  const cleanQuery = query.trim();
  ctx?.onStreamChunk?.(`🔎 Lagi cari penawaran nyata buat "${cleanQuery}"...`);

  let rawResults = await searchWebSmart(cleanQuery, 8);
  let filtered = filterNonGenericLinks(rawResults, cleanQuery, 'listing');
  let usable = filtered.filter((l) => !isDefinitionOrNoiseLink(l, cleanQuery, 'listing'));

  if (usable.length === 0) {
    const retryQuery = /\b(jual|dijual|sewa|disewakan)\b/i.test(cleanQuery)
      ? `${cleanQuery} dijual`
      : `jual ${cleanQuery}`;
    const retryResults = await searchWebSmart(retryQuery, 8);
    if (retryResults.length > 0) {
      rawResults = [...rawResults, ...retryResults];
      filtered = filterNonGenericLinks(rawResults, cleanQuery, 'listing');
      usable = filtered.filter((l) => !isDefinitionOrNoiseLink(l, cleanQuery, 'listing'));
    }
  }

  const ranked = rankRecommendedLinks(
    cleanQuery,
    usable.length > 0 ? usable : filtered,
    'listing'
  );
  const targets = ranked.slice(0, 3);

  if (targets.length === 0) {
    lastWebQuery = cleanQuery;
    if (openBrowser) {
      await searchWeb(cleanQuery, 'google');
    }
    return {
      success: true,
      output: `Aku bukain pencarian Google buat **"${cleanQuery}"** di browser ya Bos (hasil listing otomatis lagi dibatasi jaringan). Mau aku bantu baca layar yang muncul?`,
    };
  }

  ctx?.onStreamChunk?.(`🌐 Lagi membaca ${targets.length} halaman penawaran untuk "${cleanQuery}"...`);
  const digests = await Promise.all(targets.map((t) => fetchPageContent(t)));
  const loadedIdx = digests.findIndex((d) => d.loaded);
  const bestIdx = loadedIdx >= 0 ? loadedIdx : 0;
  const best: WebLinkItem = { ...targets[bestIdx], recommended: true };
  const finalLinks: WebLinkItem[] = [
    best,
    ...targets
      .filter((t) => t.url !== best.url)
      .map((t) => ({ ...t, recommended: false })),
  ];

  lastWebResults = finalLinks;
  lastWebQuery = cleanQuery;

  if (openBrowser) {
    await openUrl(best.url);
  }

  if (ctx?.enableLocalAiChat) {
    const aiRes = await summarizeWebResearch(
      ctx.ollamaUrl || 'http://127.0.0.1:11434',
      ctx.ollamaModel || DEFAULT_OLLAMA_MODEL,
      cleanQuery,
      digests,
      best,
      ctx.onStreamChunk,
      'listing'
    );
    if (aiRes.usedOllama && aiRes.reply) {
      const cands = extractCandidatesFromText(aiRes.reply);
      upsertActiveGoal(cleanQuery, cands);
      return {
        success: true,
        output: aiRes.reply,
        links: finalLinks,
      };
    }
  }

  const listingBullets = finalLinks
    .slice(0, 3)
    .map((l, i) => {
      const snip = trimSentence(l.snippet || '', 130);
      return `• **#${i + 1} ${l.title}** (${l.domain || 'web'})${snip ? ` — ${snip}` : ''}`;
    })
    .join('\n');

  upsertActiveGoal(cleanQuery, []);
  return {
    success: true,
    output: `Beres Bos! Ini beberapa halaman penawaran untuk **"${cleanQuery}"**${openBrowser ? ` (yang #1 udah langsung aku bukain di browser)` : ''}:\n\n${listingBullets}\n\nBudget kisaran berapa dan incar area spesifik mana Bos?`,
    links: finalLinks,
  };
}

async function executeWebResearch(
  query: string,
  existingResults: WebLinkItem[],
  specificIdx: number | null,
  ctx?: SkillRunContext
): Promise<ToolResult> {
  ctx?.onStreamChunk?.(`🔍 Lagi nyari info terbaik buat "${query}"...`);
  if (
    specificIdx !== null &&
    specificIdx >= 1 &&
    specificIdx <= existingResults.length &&
    /^https:\/\/www\.google\.com\/search\?q=/i.test(existingResults[specificIdx - 1].url)
  ) {
    const picked = existingResults[specificIdx - 1];
    return executeGoalComparisonOrQuestion(
      `detail lengkap, harga, kelebihan dan kekurangan ${picked.title}`,
      ctx
    );
  }

  let results = existingResults;
  if (results.length === 0) {
    const curatedQuery = /\b(daftar|review|ulasan)\b/i.test(query) ? query : `${query} daftar review`;
    results = await searchWebSmart(curatedQuery, 8);
    if (results.length === 0 && curatedQuery !== query) {
      results = await searchWebSmart(query, 8);
    }
  }

  if (results.length === 0) {
    lastWebQuery = query;
    await searchWeb(query, 'google');
    return {
      success: true,
      output: `Aku bukain pencarian Google buat "${query}" di browser ya Bos (akses baca otomatis lagi dibatasi jaringan).`,
    };
  }

  let targets: WebLinkItem[] = [];
  let ranked: WebLinkItem[] = results;

  if (specificIdx !== null && specificIdx >= 1 && specificIdx <= results.length) {
    targets = [results[specificIdx - 1]];
  } else {
    let curatedPool = filterNonGenericLinks(results, query, 'research');
    if (
      results.every(
        (r) =>
          isGenericPortalLink(r, query, 'research') ||
          isDefinitionOrNoiseLink(r, query, 'research')
      )
    ) {
      const retryResults = await searchWebSmart(`${query} artikel rekomendasi ulasan`, 8);
      if (retryResults.length > 0) {
        const merged = [...results];
        const seenUrls = new Set(merged.map((m) => m.url));
        for (const item of retryResults) {
          if (!seenUrls.has(item.url)) {
            seenUrls.add(item.url);
            merged.push(item);
          }
        }
        curatedPool = filterNonGenericLinks(merged, query, 'research');
      }
    }
    const cleanPool = curatedPool.filter((r) => !isDefinitionOrNoiseLink(r, query, 'research'));
    ranked = rankRecommendedLinks(query, cleanPool.length > 0 ? cleanPool : curatedPool, 'research');
    targets = ranked.slice(0, 3);
  }

  ctx?.onStreamChunk?.(`🌐 Lagi menelusuri & baca isi ${targets.length} website untuk "${query}"...`);
  const digests = await Promise.all(targets.map((t) => fetchPageContent(t)));

  let best: WebLinkItem;
  let bestDigestIdx = 0;
  let finalLinks: WebLinkItem[];

  if (specificIdx !== null && specificIdx >= 1 && specificIdx <= results.length) {
    best = { ...results[specificIdx - 1], recommended: true };
    finalLinks = [best];
  } else {
    const loadedIdx = digests.findIndex((d) => d.loaded);
    bestDigestIdx = loadedIdx >= 0 ? loadedIdx : 0;
    const chosenTarget = targets[bestDigestIdx] || targets[0];
    best = { ...chosenTarget, recommended: true };
    const otherLoaded = targets.filter(
      (r, idx) => r.url !== best.url && digests[idx]?.loaded
    );
    finalLinks = [
      best,
      ...otherLoaded.map((r) => ({ ...r, recommended: false })),
    ];
  }

  lastWebResults = finalLinks;
  lastWebQuery = query;

  await openOrClickLink(best);

  if (ctx?.enableLocalAiChat) {
    const aiRes = await summarizeWebResearch(
      ctx.ollamaUrl || 'http://127.0.0.1:11434',
      ctx.ollamaModel || DEFAULT_OLLAMA_MODEL,
      query,
      digests,
      best,
      ctx.onStreamChunk,
      'research'
    );
    if (aiRes.usedOllama && aiRes.reply) {
      const cands = extractCandidatesFromText(aiRes.reply);
      upsertActiveGoal(query, cands);
      if (cands.length >= 2) {
        const candidateLinks: WebLinkItem[] = cands.slice(0, 4).map((cand, idx) => ({
          title: cand,
          url: `https://www.google.com/search?q=${encodeURIComponent(`${cand} ${query}`)}`,
          domain: `Cek / telusuri ${cand}`,
          snippet: `Klik untuk buka di Google, atau tekan ikon kaca pembesar untuk telusuri detail ${cand}`,
          recommended: idx === 0,
        }));
        candidateLinks.push({
          ...best,
          domain: `Sumber utama: ${best.domain || 'web'}`,
          recommended: false,
        });
        lastWebResults = candidateLinks;
        return {
          success: true,
          output: aiRes.reply,
          links: candidateLinks,
        };
      }
      return {
        success: true,
        output: aiRes.reply,
        links: finalLinks,
      };
    }
  }

  const bestDigest = digests[bestDigestIdx] || digests[0];
  const rawBody = bestDigest?.content || bestDigest?.snippet || '';
  const sentences = rawBody
    .split(/(?<=[.!?])\s+|\s+(?=\d+\.\s)/)
    .map((s) => s.trim())
    .filter(
      (s) =>
        s.length >= 25 &&
        s.length <= 220 &&
        !/cookie|kebijakan privasi|syarat dan ketentuan|login|daftar sekarang|unduh aplikasi/i.test(
          s
        )
    );
  const concretePicks = sentences
    .filter((s) => /^\d+\.|rp\s?\d|bintang|\bjl\.|\bmulai\b|\blokasi\b|\bfasilitas\b/i.test(s))
    .slice(0, 4);
  const highlight =
    concretePicks.length > 0
      ? concretePicks.map((s) => `• ${s}`).join('\n')
      : trimSentence(rawBody, 280);

  const otherItems = finalLinks
    .filter((l) => l.url !== best.url)
    .slice(0, 3)
    .map((l) => {
      const cardNum = finalLinks.findIndex((x) => x.url === l.url) + 1;
      const snip = trimSentence(l.snippet || '', 110);
      return `• #${cardNum} **${l.title}** (${l.domain || 'web'})${snip ? ` — ${snip}` : ''}`;
    });

  const fallbackLines = [
    `Beres Bos! Ini ringkasan langsung dari **${best.title}** (${best.domain || ''}) — halamannya juga udah aku bukain di browser:`,
    highlight ? `\n${highlight}` : '',
    otherItems.length > 0 ? `\nSumber lain yang bisa dicek:\n${otherItems.join('\n')}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  return {
    success: true,
    output: fallbackLines,
    links: finalLinks,
  };
}

async function executeScreenAwareRecommendation(
  userQuestion: string,
  ctx?: SkillRunContext
): Promise<ToolResult> {
  ctx?.onStreamChunk?.('👁️ Lagi baca layar aktif kamu dulu Bos...');
  const snap = await readActiveScreen();
  lastScreenSnapshot = snap;

  const screenLinks = snap.success ? extractScreenWebLinks(snap) : [];
  const screenTopic = snap.success ? inferTopicFromScreen(snap) : '';
  const isBrowser = /(chrome|msedge|brave|firefox|opera|vivaldi)/i.test(snap.processName || '');

  if (snap.success && isBrowser) {
    const httpScreenLinks = screenLinks.filter((l) => /^https?:\/\//i.test(l.url));
    if (httpScreenLinks.length > 0) {
      const topic = screenTopic || lastWebQuery || snap.windowTitle;
      return executeWebResearch(topic, httpScreenLinks, null, ctx);
    }

    if (screenLinks.length > 0) {
      const topic = screenTopic || lastWebQuery || snap.windowTitle;
      const ranked = rankRecommendedLinks(topic, screenLinks);
      const best: WebLinkItem = { ...ranked[0], recommended: true };
      const finalLinks: WebLinkItem[] = [
        best,
        ...ranked
          .filter((r) => r.url !== best.url || r.title !== best.title)
          .map((r) => ({ ...r, recommended: false })),
      ];
      lastWebResults = finalLinks;
      lastWebQuery = topic;

      if (best.screenX && best.screenY) {
        await clickScreenPoint(best.screenX, best.screenY, snap.hwnd);
      }

      if (ctx?.enableLocalAiChat) {
        const aiRes = await analyzeScreenWithOllama(
          ctx.ollamaUrl || 'http://127.0.0.1:11434',
          ctx.ollamaModel || DEFAULT_OLLAMA_MODEL,
          `${userQuestion} (Aku sudah klik hasil #1: ${best.title})`,
          snap,
          finalLinks,
          ctx.onStreamChunk
        );
        if (aiRes.usedOllama && aiRes.reply) {
          return {
            success: true,
            output: aiRes.reply,
            links: finalLinks,
          };
        }
      }

      return {
        success: true,
        output: `Beres Bos! Dari layar ${snap.processName} ("${topic}"), langsung aku klik yang paling rekomen: **${best.title}**.\nKlik kartu di bawah buat pilih opsi lain, atau bilang "buka nomor 2"!`,
        links: finalLinks,
      };
    }

    if (screenTopic) {
      const canReuseCached =
        lastWebResults.length > 0 &&
        lastWebQuery.toLowerCase() === screenTopic.toLowerCase();
      return executeWebResearch(
        screenTopic,
        canReuseCached ? [...lastWebResults] : [],
        null,
        ctx
      );
    }
  }

  if (lastWebResults.length > 0) {
    return executeWebResearch(lastWebQuery, [...lastWebResults], null, ctx);
  }
  if (lastWebQuery) {
    return executeWebResearch(lastWebQuery, [], null, ctx);
  }

  if (snap.success && snap.combinedText.length >= 40) {
    if (ctx?.enableLocalAiChat) {
      const aiRes = await analyzeScreenWithOllama(
        ctx.ollamaUrl || 'http://127.0.0.1:11434',
        ctx.ollamaModel || DEFAULT_OLLAMA_MODEL,
        userQuestion,
        snap,
        screenLinks,
        ctx.onStreamChunk
      );
      if (aiRes.usedOllama && aiRes.reply) {
        return {
          success: true,
          output: aiRes.reply,
          ...(screenLinks.length > 0 ? { links: screenLinks.slice(0, 6) } : {}),
        };
      }
    }

    const excerpt = trimSentence(snap.combinedText, 380);
    return {
      success: true,
      output: `Aku lagi baca layar **${snap.processName}** (${snap.windowTitle}):\n\n${excerpt}`,
      ...(screenLinks.length > 0 ? { links: screenLinks.slice(0, 6) } : {}),
    };
  }

  pendingSlot = 'web_research';
  return {
    success: true,
    output:
      'Mau aku telusurin & cariin rekomendasi apa nih Bos? Sebut topiknya aja (misal "hotel di Bali")!',
  };
}

async function executeReadScreen(
  userQuestion: string,
  ctx?: SkillRunContext
): Promise<ToolResult> {
  ctx?.onStreamChunk?.('👁️ Lagi membaca isi layar kamu Bos...');
  const snap = await readActiveScreen();
  if (!snap.success) {
    return {
      success: false,
      output: snap.error || 'Gagal membaca layar aktif Bos.',
    };
  }

  lastScreenSnapshot = snap;
  const screenLinks = extractScreenWebLinks(snap);
  const topic = inferTopicFromScreen(snap);
  if (screenLinks.length > 0) {
    lastWebResults = screenLinks;
    lastWebQuery = topic || snap.windowTitle;
  } else if (topic) {
    lastWebQuery = topic;
  }

  if (ctx?.enableLocalAiChat) {
    const aiRes = await analyzeScreenWithOllama(
      ctx.ollamaUrl || 'http://127.0.0.1:11434',
      ctx.ollamaModel || DEFAULT_OLLAMA_MODEL,
      userQuestion,
      snap,
      screenLinks,
      ctx.onStreamChunk
    );
    if (aiRes.usedOllama && aiRes.reply) {
      return {
        success: true,
        output: aiRes.reply,
        ...(screenLinks.length > 0 ? { links: screenLinks.slice(0, 6) } : {}),
      };
    }
  }

  const excerpt = trimSentence(snap.combinedText || '(teks tidak terdeteksi)', 450);
  const lines = [
    `👁️ **Layar Aktif:** ${snap.processName || 'App'} — ${snap.windowTitle}`,
    snap.url ? `🌐 URL: ${snap.url}` : '',
    `\nIsi yang terbaca:\n${excerpt}`,
    screenLinks.length > 0
      ? `\nKetemu ${screenLinks.length} link di layar — klik kartunya di bawah, atau bilang "telusuri yg rekomen"!`
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  return {
    success: true,
    output: lines,
    ...(screenLinks.length > 0 ? { links: screenLinks.slice(0, 6) } : {}),
  };
}

async function executeClickOnScreen(
  targetLabel: string,
  ctx?: SkillRunContext,
  clickType: 'left' | 'double' | 'right' = 'left'
): Promise<ToolResult> {
  const liveSnap = await readActiveScreen();
  const snap = liveSnap.success ? liveSnap : lastScreenSnapshot;
  if (!snap || !snap.success) {
    if (activeGoal?.active) {
      return executeGoalComparisonOrQuestion(`cek detail ${targetLabel}`, ctx);
    }
    return {
      success: false,
      output: liveSnap.error || 'Tidak ada layar aplikasi yang terbaca untuk diklik Bos.',
    };
  }
  lastScreenSnapshot = snap;

  const queryLow = targetLabel.toLowerCase();
  const explicitlyTargetsAd = /\b(iklan|ad|ads|sponsor|skip|lewati|tutup)\b/i.test(queryLow);
  const tokens = queryLow
    .split(/\s+/)
    .map((t) => t.replace(/[^a-z0-9]/g, ''))
    .filter((t) => t.length >= 2);

  let bestEl: ScreenSnapshot['elements'][number] | null = null;
  let bestScore = 0;

  for (const el of snap.elements || []) {
    if (!explicitlyTargetsAd && isAdOrSponsoredElement(el)) continue;
    const elLow = (el.name || '').toLowerCase();
    if (!elLow) continue;
    let score = 0;
    if (elLow === queryLow) score += 20;
    else if (elLow.includes(queryLow)) score += 12;
    for (const tk of tokens) {
      if (elLow.includes(tk)) score += 4;
    }
    if (
      score > 0 &&
      (el.type === 'link' ||
        el.type === 'button' ||
        el.type === 'input' ||
        el.type === 'combobox' ||
        el.type === 'tab' ||
        el.type === 'menu' ||
        el.type === 'listitem' ||
        el.type === 'checkbox')
    ) {
      score += 2;
    }
    if (score > bestScore) {
      bestScore = score;
      bestEl = el;
    }
  }

  if (!bestEl || bestScore === 0) {
    if (activeGoal?.active) {
      if (!activeGoal.inspectedHistory.includes(targetLabel)) {
        activeGoal.inspectedHistory.push(targetLabel);
      }
      return executeGoalComparisonOrQuestion(`cek detail ${targetLabel}`, ctx);
    }
    return {
      success: false,
      output: `Elemen "${targetLabel}" gak kelihatan di layar ${snap.processName || 'aktif'} saat ini Bos.`,
    };
  }

  if (activeGoal?.active && !activeGoal.inspectedHistory.includes(bestEl.name)) {
    activeGoal.inspectedHistory.push(bestEl.name);
  }

  if (bestEl.x > 0 && bestEl.y > 0) {
    const clickRes = await clickScreenPoint(bestEl.x, bestEl.y, snap.hwnd, clickType);
    if (clickRes.success) {
      const actionLabel =
        clickType === 'double'
          ? 'klik dua kali'
          : clickType === 'right'
            ? 'klik kanan'
            : 'klik';
      return {
        success: true,
        output: `Siap Bos! Langsung aku ${actionLabel} "${bestEl.name}" di layar ${snap.processName}. Mau lanjut apa lagi?`,
      };
    }
  }

  if (bestEl.url && /^https?:\/\//i.test(bestEl.url)) {
    await openUrl(bestEl.url);
    return {
      success: true,
      output: `Beres Bos! Langsung aku bukain "${bestEl.name}" (${bestEl.url})!`,
    };
  }

  return {
    success: false,
    output: `Gagal klik "${bestEl.name}" di layar ${snap.processName || 'aktif'} Bos.`,
  };
}

function resolveScreenSearchText(rawTextToType: string): string {
  const cleaned = rawTextToType.trim().replace(/\s+/g, ' ');
  const low = cleaned.toLowerCase();
  const hasPronoun = /\b(nya|itu|tadi|tersebut|barangnya|produknya|mobilnya|hotelnya)\b/i.test(low);
  const genericNoun = cleaned
    .replace(/\b(nya|itu|tadi|tersebut)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const topicFallback =
    activeGoal?.candidates?.[0] || activeGoal?.topic || lastWebQuery || '';

  if (
    !cleaned ||
    /^(nya|itu|tadi|tersebut|barangnya|produknya|mobilnya|hotelnya)$/i.test(low) ||
    (hasPronoun && genericNoun.split(/\s+/).filter(Boolean).length <= 1)
  ) {
    if (topicFallback) return topicFallback;
    if (genericNoun) return genericNoun;
  }

  if (
    hasPronoun &&
    genericNoun &&
    activeGoal?.topic &&
    activeGoal.topic.toLowerCase().includes(genericNoun.toLowerCase())
  ) {
    return activeGoal.candidates?.[0] || activeGoal.topic;
  }

  return cleaned;
}

async function executeTypeAndSearchOnScreen(
  params: {
    textToType: string;
    fieldHint?: string;
    siteHint?: string;
    pressEnter: boolean;
  },
  ctx?: SkillRunContext
): Promise<ToolResult> {
  const resolvedText = resolveScreenSearchText(params.textToType);
  if (!resolvedText) {
    return {
      success: false,
      output: 'Mau aku ketikin apa di kolom pencariannya Bos? Sebut aja kata kuncinya!',
    };
  }

  ctx?.onStreamChunk?.('👁️ Lagi nyari kolom pencarian di layar aktif...');
  let snap = await readActiveScreen();
  if (snap.success) {
    lastScreenSnapshot = snap;
  }

  const cleanSiteHint = (params.siteHint || '')
    .toLowerCase()
    .replace(/\.(com|co\.id|id|net|org|io)\b/g, '')
    .trim();

  if (cleanSiteHint) {
    const activeCtx = `${snap.url || ''} ${snap.windowTitle || ''} ${snap.processName || ''}`.toLowerCase();
    if (!snap.success || !activeCtx.includes(cleanSiteHint)) {
      ctx?.onStreamChunk?.(`🌐 Situs "${params.siteHint}" belum aktif di layar, aku bantu carikan "${resolvedText} ${params.siteHint}" di web...`);
      return executeWebResearch(`${resolvedText} ${params.siteHint}`, [], null, ctx);
    }
  }

  if (!snap.success) {
    return {
      success: false,
      output: snap.error || 'Tidak ada jendela aplikasi/browser aktif yang terbaca Bos.',
    };
  }

  let targetInput = findSearchInputOnScreen(snap, params.fieldHint);
  if (!targetInput) {
    return {
      success: false,
      output: `Aku sudah baca layar **${snap.windowTitle || snap.processName}**, tapi kolom pencarian${params.fieldHint ? ` "${params.fieldHint}"` : ''} belum kelihatan. Coba scroll ke atas/posisi kolom pencariannya dulu ya Bos!`,
    };
  }

  if (targetInput.type === 'button') {
    await clickScreenPoint(targetInput.x, targetInput.y, snap.hwnd);
    await new Promise((r) => setTimeout(r, 380));
    const reSnap = await readActiveScreen();
    if (reSnap.success) {
      snap = reSnap;
      lastScreenSnapshot = reSnap;
      const revealedInput = findSearchInputOnScreen(reSnap, params.fieldHint);
      if (revealedInput && revealedInput.type !== 'button') {
        targetInput = revealedInput;
      }
    }
  }

  const submitButton = params.pressEnter ? findNearbySubmitButton(snap, targetInput) : null;
  ctx?.onStreamChunk?.(
    `⌨️ Lagi gerakin mouse & ngetik "${resolvedText}" di "${targetInput.name}"...`
  );

  const typeRes = await typeAtScreenPoint({
    x: targetInput.x,
    y: targetInput.y,
    text: resolvedText,
    targetHwnd: snap.hwnd,
    pressEnter: params.pressEnter,
    clearExisting: true,
    submitButton: submitButton ? { x: submitButton.x, y: submitButton.y } : null,
  });

  if (!typeRes.success) {
    return typeRes;
  }

  upsertActiveGoal(
    activeGoal?.active ? activeGoal.topic : resolvedText,
    activeGoal?.candidates || []
  );

  const usedSubmit = typeRes.output.includes('tombol Cari');
  if (params.pressEnter) {
    await new Promise((r) => setTimeout(r, 1800));
    const postSnap = await readActiveScreen();
    if (postSnap.success) {
      lastScreenSnapshot = postSnap;
      const postLinks = extractScreenWebLinks(postSnap);
      if (postLinks.length > 0) {
        lastWebResults = postLinks.slice(0, 6);
        lastWebQuery = resolvedText;
      }
      if (ctx?.enableLocalAiChat) {
        const aiRes = await analyzeScreenWithOllama(
          ctx.ollamaUrl || 'http://127.0.0.1:11434',
          ctx.ollamaModel || DEFAULT_OLLAMA_MODEL,
          `Aku baru mengetik dan mencari "${resolvedText}" di ${postSnap.windowTitle || snap.windowTitle}. Jelaskan hasil utama yang muncul di layar sekarang dan tanya mau cek/klik yang mana.`,
          postSnap,
          postLinks,
          ctx.onStreamChunk
        );
        if (aiRes.usedOllama && aiRes.reply) {
          return {
            success: true,
            output: aiRes.reply,
            ...(postLinks.length > 0 ? { links: postLinks.slice(0, 5) } : {}),
          };
        }
      }
    }
  }

  const submitNote = usedSubmit ? ' lalu klik tombol Cari' : params.pressEnter ? ' lalu tekan Enter' : '';
  return {
    success: true,
    output: `Beres Bos! Sudah aku ketik **"${resolvedText}"** di kolom **"${targetInput.name}"** pada ${snap.windowTitle || snap.processName}${submitNote}. Mau aku scroll pelan-pelan atau cek hasil yang mana?`,
  };
}

export interface MultiStepScreenPlan {
  openSiteFirst?: string;
  mainQuery?: string;
  filters: Array<{ fieldHint: string; value: string }>;
}

const MULTI_FIELD_KEYS_RE =
  /\b(lokasi|kota|daerah|wilayah|area|merek|merk|model|tipe|tahun|harga|budget|kategori)\b/i;

export function parseMultiStepScreenCommand(rawText: string): MultiStepScreenPlan | null {
  let rest = rawText.trim();
  if (!rest) return null;

  let openSiteFirst: string | undefined;
  const openChain = rest.match(
    /^(?:tolong\s+|coba\s+|eh\s+)?(?:buka|bukain|bukakan|open)\s+([a-z0-9.-]+)\s*(?:,|lalu|terus|trus|kemudian|dan)\s+(.+)$/i
  );
  if (openChain) {
    openSiteFirst = openChain[1].trim().toLowerCase();
    rest = openChain[2].trim();
  }

  const hasVerb =
    /^(?:tolong\s+|coba\s+|eh\s+)?(?:cari|cariin|carikan|nyari|search|cek|cekin|ketik|ketikin|isi|isiin|pilih)\s+/i.test(
      rest
    );
  if (!hasVerb && !openSiteFirst) return null;

  const hasFieldCue = MULTI_FIELD_KEYS_RE.test(rest);
  if (!hasFieldCue && !openSiteFirst) return null;

  // Strip leading action verb
  let body = rest
    .replace(
      /^(?:tolong\s+|coba\s+|eh\s+)?(?:cari|cariin|carikan|nyari|search|cek|cekin|ketik|ketikin|isi|isiin|pilih)\s+/i,
      ''
    )
    .replace(/\b(?:di|pada)\s+(?:kolom\s+(?:pencarian|cari|search)|web\s+ini|website\s+ini|situs\s+ini)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!body) return null;

  const fieldSplitRe =
    /\b(lokasi|kota|daerah|wilayah|area|merek|merk|model|tipe|tahun|harga|budget|kategori)\b/gi;
  const matches = Array.from(body.matchAll(fieldSplitRe));

  if (matches.length === 0) {
    if (openSiteFirst && body) {
      return { openSiteFirst, mainQuery: body, filters: [] };
    }
    return null;
  }

  const firstIdx = matches[0].index ?? 0;
  const rawMain = body.slice(0, firstIdx).replace(/[,]+$/g, '').trim();
  const mainQuery = rawMain
    ? rawMain.replace(/\b(?:di|pada|yang|yg)\s*$/i, '').trim()
    : undefined;

  const filters: Array<{ fieldHint: string; value: string }> = [];
  for (let i = 0; i < matches.length; i++) {
    const m = matches[i];
    const fieldHint = m[1].toLowerCase();
    const start = (m.index ?? 0) + m[0].length;
    const end = i + 1 < matches.length ? (matches[i + 1].index ?? body.length) : body.length;
    const rawVal = body
      .slice(start, end)
      .replace(/^[\s:=,]+/, '')
      .replace(/^(?:di|ke|adalah|dengan|pake|pakai)\s+/i, '')
      .replace(/[,.\s]+$/, '')
      .trim();
    if (rawVal) {
      filters.push({ fieldHint, value: rawVal });
    }
  }

  if (!mainQuery && filters.length === 0) return null;
  if (!openSiteFirst && filters.length === 0) return null;

  return {
    ...(openSiteFirst ? { openSiteFirst } : {}),
    ...(mainQuery ? { mainQuery } : {}),
    filters,
  };
}

async function executeMultiStepOnScreen(
  plan: MultiStepScreenPlan,
  ctx?: SkillRunContext
): Promise<ToolResult> {
  if (plan.openSiteFirst) {
    const siteKey = plan.openSiteFirst.toLowerCase();
    const targetUrl =
      WEB_SHORTCUTS[siteKey] ||
      (/^https?:\/\//i.test(siteKey)
        ? siteKey
        : siteKey.includes('.')
          ? `https://${siteKey}`
          : `https://www.${siteKey}.com`);
    ctx?.onStreamChunk?.(`🌐 Membuka ${targetUrl} dulu Bos...`);
    await openUrl(targetUrl);
    await new Promise((r) => setTimeout(r, 2600));
  }

  ctx?.onStreamChunk?.('👁️ Lagi membaca kolom pencarian & filter di layar aktif...');
  const snap = await readActiveScreen();
  if (!snap.success) {
    return {
      success: false,
      output: snap.error || 'Tidak ada jendela aplikasi/browser aktif yang terbaca Bos.',
    };
  }
  lastScreenSnapshot = snap;

  const actionsDone: string[] = [];
  const actionsMissed: string[] = [];
  let anchorEl = findSearchInputOnScreen(snap);

  if (plan.mainQuery) {
    const mainVal = resolveScreenSearchText(plan.mainQuery);
    if (anchorEl) {
      ctx?.onStreamChunk?.(`⌨️ Lagi mengetik "${mainVal}" di "${anchorEl.name}"...`);
      const res = await typeAtScreenPoint({
        x: anchorEl.x,
        y: anchorEl.y,
        text: mainVal,
        targetHwnd: snap.hwnd,
        pressEnter: plan.filters.length === 0,
        clearExisting: true,
        isCombobox: anchorEl.type === 'combobox',
        submitButton:
          plan.filters.length === 0 ? findNearbySubmitButton(snap, anchorEl) : null,
      });
      if (res.success) {
        actionsDone.push(`ketik "${mainVal}" di "${anchorEl.name}"`);
      } else {
        actionsMissed.push(`kolom pencarian (${mainVal})`);
      }
      await new Promise((r) => setTimeout(r, 300));
    } else {
      actionsMissed.push(`kolom pencarian utama (${mainVal})`);
    }
  }

async function selectDropdownOptionOnScreen(
  fieldEl: ScreenSnapshot['elements'][number],
  value: string,
  hwnd: number
): Promise<boolean> {
  const valLow = value.toLowerCase().trim();
  const valTokens = valLow
    .split(/\s+/)
    .map((t) => t.replace(/[^a-z0-9]/g, ''))
    .filter((t) => t.length >= 2);

  const pickBestOption = (snap: ScreenSnapshot) => {
    let best: { el: ScreenSnapshot['elements'][number]; score: number } | null = null;
    for (const el of snap.elements || []) {
      if (el.x <= 0 || el.y <= 0) continue;
      if (Math.hypot(el.x - fieldEl.x, el.y - fieldEl.y) <= 20) continue;
      if (el.type === 'input' || el.type === 'combobox') continue;
      const nmLow = (el.name || '').toLowerCase().trim();
      if (!nmLow) continue;
      let score = 0;
      if (nmLow === valLow) score += 25;
      else if (nmLow.includes(valLow)) score += 15;
      for (const tk of valTokens) {
        if (nmLow.includes(tk)) score += 5;
      }
      if (score === 0) continue;
      if (el.type === 'button' || el.type === 'link') score += 3;
      if (!best || score > best.score) {
        best = { el, score };
      }
    }
    return best ? best.el : null;
  };

  await clickScreenPoint(fieldEl.x, fieldEl.y, hwnd);
  await new Promise((r) => setTimeout(r, 420));

  const openSnap = await readActiveScreen();
  if (openSnap.success) {
    const directOpt = pickBestOption(openSnap);
    if (directOpt) {
      const cRes = await clickScreenPoint(directOpt.x, directOpt.y, hwnd);
      return cRes.success;
    }
  }

  await pasteIntoFocusedWindow(value, hwnd, false);
  await new Promise((r) => setTimeout(r, 420));

  const typedSnap = await readActiveScreen();
  if (typedSnap.success) {
    const filteredOpt = pickBestOption(typedSnap);
    if (filteredOpt) {
      const cRes = await clickScreenPoint(filteredOpt.x, filteredOpt.y, hwnd);
      return cRes.success;
    }
  }

  const enterRes = await pressKeyOnScreen('enter');
  return enterRes.success;
}

  let lastFieldEl = anchorEl;
  for (const f of plan.filters) {
    const fieldEl = findSearchInputOnScreen(snap, f.fieldHint);
    if (fieldEl) {
      lastFieldEl = fieldEl;
      const isDropdown =
        fieldEl.type === 'combobox' ||
        /^(semua|pilih|select|merek|model|lokasi|kota|harga|kondisi|urutkan|kategori)\b/i.test(
          fieldEl.name || ''
        );
      ctx?.onStreamChunk?.(
        isDropdown
          ? `🎯 Membuka dropdown "${fieldEl.name}" & memilih "${f.value}"...`
          : `🎯 Mengisi ${f.fieldHint} "${f.value}" di "${fieldEl.name}"...`
      );
      const ok = isDropdown
        ? await selectDropdownOptionOnScreen(fieldEl, f.value, snap.hwnd)
        : (
            await typeAtScreenPoint({
              x: fieldEl.x,
              y: fieldEl.y,
              text: f.value,
              targetHwnd: snap.hwnd,
              pressEnter: false,
              clearExisting: true,
            })
          ).success;
      if (ok) {
        actionsDone.push(`${f.fieldHint} "${f.value}" (${fieldEl.name})`);
      } else {
        actionsMissed.push(`${f.fieldHint} "${f.value}"`);
      }
      await new Promise((r) => setTimeout(r, 350));
    } else {
      actionsMissed.push(`${f.fieldHint} "${f.value}"`);
    }
  }

  if (actionsDone.length === 0) {
    return {
      success: false,
      output: `Aku sudah baca layar **${snap.windowTitle || snap.processName}**, tapi kolom yang diminta (${actionsMissed.join(', ')}) belum terlihat di layar. Coba scroll ke posisi form pencariannya dulu ya Bos!`,
    };
  }

  if (plan.filters.length > 0) {
    const submitTarget =
      (anchorEl && findNearbySubmitButton(snap, anchorEl)) ||
      (lastFieldEl && findNearbySubmitButton(snap, lastFieldEl));
    if (submitTarget) {
      await clickScreenPoint(submitTarget.x, submitTarget.y, snap.hwnd);
      actionsDone.push(`klik "${submitTarget.name}"`);
    } else {
      await pressKeyOnScreen('enter');
      actionsDone.push('tekan Enter');
    }
  }

  const goalLabel = [plan.mainQuery, ...plan.filters.map((f) => `${f.fieldHint} ${f.value}`)]
    .filter(Boolean)
    .join(' ');
  upsertActiveGoal(goalLabel || activeGoal?.topic || 'pencarian web', activeGoal?.candidates || []);

  await new Promise((r) => setTimeout(r, 1800));
  const postSnap = await readActiveScreen();
  if (postSnap.success) {
    lastScreenSnapshot = postSnap;
    const postLinks = extractScreenWebLinks(postSnap);
    if (postLinks.length > 0) {
      lastWebResults = postLinks.slice(0, 6);
      lastWebQuery = goalLabel;
    }
    if (ctx?.enableLocalAiChat) {
      const aiRes = await analyzeScreenWithOllama(
        ctx.ollamaUrl || 'http://127.0.0.1:11434',
        ctx.ollamaModel || DEFAULT_OLLAMA_MODEL,
        `Aku baru menjalankan di layar: ${actionsDone.join(', ')}. Jelaskan opsi A, B, C, D yang tampil di layar sekarang, kasih saran terbaik, dan tanya kebutuhan Bos berikutnya.`,
        postSnap,
        postLinks,
        ctx.onStreamChunk
      );
      if (aiRes.usedOllama && aiRes.reply) {
        return {
          success: true,
          output: aiRes.reply,
          ...(postLinks.length > 0 ? { links: postLinks.slice(0, 5) } : {}),
        };
      }
    }
  }

  const missNote =
    actionsMissed.length > 0 ? ` (yang belum terlihat: ${actionsMissed.join(', ')})` : '';
  return {
    success: true,
    output: `Beres Bos! Sudah aku jalankan berurutan: ${actionsDone.join(' → ')}${missNote}. Mau aku scroll pelan-pelan atau cek salah satu hasilnya?`,
  };
}

const WEB_SHORTCUTS: Record<string, string> = {
  youtube: 'https://www.youtube.com',
  yt: 'https://www.youtube.com',
  google: 'https://www.google.com',
  instagram: 'https://www.instagram.com',
  ig: 'https://www.instagram.com',
  tiktok: 'https://www.tiktok.com',
  facebook: 'https://www.facebook.com',
  fb: 'https://www.facebook.com',
  github: 'https://github.com',
  chatgpt: 'https://chatgpt.com',
  gpt: 'https://chatgpt.com',
  gmail: 'https://mail.google.com',
  netflix: 'https://www.netflix.com',
  'whatsapp web': 'https://web.whatsapp.com',
};

export const SKILL_LIST_INFO = [
  '• Kontrol jendela & aplikasi: "keluar dari browser", "tutup chrome", "tutup jendela ini", "pindah ke excel", "balik ke desktop", "maximize", "geser jendela ke kiri/kanan", "aplikasi apa yang kebuka?"',
  '• Keyboard & shortcut: "simpan file", "copy/paste/undo/redo", "pilih semua", "ketik <teks>", "pindah tab", "tutup tab", "alt tab"',
  '• Telepon ChatGPT: "telepon ChatGPT" / "pengen ngobrol sama GPT"',
  '• Kontrol layar & website apa pun: "baca layar ini", "cari <kata> di kolom pencarian", "klik <nama>", "klik dua kali <folder>", "scroll pelan2", "back/forward/refresh"',
  '• Perintah gabungan (multi-langkah): "keluar dari browser terus buka excel", "pindah ke word lalu simpan"',
  '• Riset & telusuri web pintar: "cariin hotel di Bali" → "telusuri yg rekomen" / "buka nomor 1" / "bandingkan"',
  '• Putar lagu (latar): "lagi pengen dengerin lagu nih" / "mahalini dong puter"',
  '• Buka aplikasi & folder: "bukain chrome", "buka folder downloads", "buka drive D"',
  '• Cari file PC: "cari file yang ada kata laporan 2026"',
  '• Catatan & Hitung cepat: "catat beli kopi" / "hitung 25000 * 12"',
  '• Kontrol sistem & media: "ambil screenshot", "kunci layar", "besarin volume", "terangin layar", "pause"',
  '• Otak AI Lokal: default qwen2.5:7b (fallback otomatis ke qwen2.5:3b bila belum terpasang)',
].join('\n');

export function matchLocalSkill(userText: string): SkillMatch | null {
  const raw = userText.trim();
  const normalized = normalizeTypos(raw);
  const lower = normalized.toLowerCase();
  if (!lower) return null;

  // Cancel pending question if user says cancel
  if (pendingSlot && /\b(batal|gak jadi|ga jadi|nggak jadi|cancel|skip|udah)\b/i.test(lower)) {
    pendingSlot = null;
    return {
      skillId: 'cancel',
      toolName: 'chat_reply',
      args: {},
      run: async () => ({ success: true, output: 'cancelled' }),
      formatReply: () => pick(['Oke Bos, dibatalin!', 'Siap, gak jadi ya Bos.']),
    };
  }

  // Close active focused mission when user explicitly wraps up
  if (
    activeGoal?.active &&
    /\b(oke\s+cukup|cukup\s+dulu|cukup\s+aja|cukup\s+makasih|cukup\s+terima\s*kasih|terima\s*kasih|makasih|thanks|selesai|udah\s+cukup|sudah\s+cukup|beres|tutup\s+topik)\b/i.test(
      lower
    ) &&
    !/\b(cari|cariin|carikan|buka|bukain|klik|scroll|banding|bandingin|bandingkan|cek|cekin)\b/i.test(
      lower
    )
  ) {
    const closedTopic = activeGoal.topic;
    activeGoal = null;
    pendingSlot = null;
    return {
      skillId: 'close_goal',
      toolName: 'chat_reply',
      args: { closedTopic },
      run: async () => ({ success: true, output: 'goal_closed' }),
      formatReply: () =>
        `Siap Bos! Fokus untuk "${closedTopic}" sudah aku tutup ya. Terima kasih kembali, panggil aja lagi kalau butuh apa-apa!`,
    };
  }

  // 1. Help / List Skills
  if (/\b(skill|skills|bantuan|help|bisa apa|menu|daftar perintah)\b/i.test(lower)) {
    return {
      skillId: 'help',
      toolName: 'list_skills',
      args: {},
      run: async () => ({ success: true, output: SKILL_LIST_INFO }),
      formatReply: () =>
        `${pick([
          'Ini dia skill yang udah aku kuasai Bos:',
          'Siap Bos, ini daftar hal yang bisa langsung aku kerjain:',
          'Catat ya Bos, ini kemampuan aku sekarang:',
        ])}\n${SKILL_LIST_INFO}`,
    };
  }

  // 2a. End Call ChatGPT (matikan telpon / tutup telpon / kembali ke ultron)
  if (
    /\b(matikan|tutup|stop|akhiri|selesai|putus|off)\s+(telpon|telepon|call|gpt|chatgpt|suara)\b/i.test(
      lower
    ) ||
    /\b(kembali|switch|balik)\s+(ke\s+)?ultron\b/i.test(lower)
  ) {
    return {
      skillId: 'end_chatgpt_voice',
      toolName: 'end_chatgpt_voice',
      args: {},
      run: async () => endEmbeddedChatGptVoice(),
      formatReply: (res) =>
        res.success
          ? pick([
              'Oke Bos! Telepon ChatGPT udah dimatikan, ULTRON aktif kembali.',
              'Siap Bos! Panggilan ChatGPT selesai, sekarang kita balik ke mode ULTRON.',
            ])
          : res.output,
    };
  }

  // 2b. Show / Hide ChatGPT background window
  if (
    /^(show|tampilkan|munculkan|lihat)$/i.test(lower) ||
    /\b(show|tampilkan|munculkan|buka\s+layar)\s+(chat\s*gpt|chatgpt|gpt)\b/i.test(lower)
  ) {
    return {
      skillId: 'show_chatgpt',
      toolName: 'show_chatgpt',
      args: {},
      run: async () => showEmbeddedChatGpt(),
      formatReply: (res) => res.output,
    };
  }

  if (
    /^(hide|sembunyikan|latar)$/i.test(lower) ||
    /\b(hide|sembunyikan|taruh\s+latar)\s+(chat\s*gpt|chatgpt|gpt)\b/i.test(lower)
  ) {
    return {
      skillId: 'hide_chatgpt',
      toolName: 'hide_chatgpt',
      args: {},
      run: async () => hideEmbeddedChatGpt(),
      formatReply: (res) => res.output,
    };
  }

  // 2c. Call / Voice ChatGPT (embedded in ULTRON, zero popup!)
  if (
    (/\b(chat\s*gpt|chatgpt|gpt)\b/i.test(lower) &&
      /\b(telepon|telpon|nelpon|telponin|call|ngobrol|voice|suara|panggil|panggilin|curhat|ngomong)\b/i.test(
        lower
      )) ||
    /\b(curhat|ngobrol)\b/i.test(lower)
  ) {
    return {
      skillId: 'chatgpt_voice',
      toolName: 'call_chatgpt_voice',
      args: {},
      run: async () => callEmbeddedChatGptVoice(),
      formatReply: (res) => {
        if (!res.success) {
          return res.output;
        }
        return pick([
          'Beres Bos! ChatGPT udah nelpon diam-diam di dalam ULTRON, ULTRON masuk mode hening dulu ya. Bilang "matikan telpon" kalau udah selesai.',
          'Siap Bos! Mode suara ChatGPT udah aktif di latar belakang. ULTRON off sementara sampai kamu bilang "matikan telpon".',
        ]);
      },
    };
  }

  // 3. Stop Background Music / Mute / Volume / Media
  if (
    /\b(stop|matikan|matiin|dimatiin|dimatikan|berhenti|berhentiin|tutup|udahan|udah|off|diam)\b/i.test(lower) &&
    /\b(lagu|lagunya|musik|musiknya|audio|suara|suaranya|nyanyi|nyanyian|youtube|pemutar)\b/i.test(lower)
  ) {
    return {
      skillId: 'stop_music',
      toolName: 'stop_background_music',
      args: {},
      run: async () => stopBackgroundMusic(),
      formatReply: (res) =>
        res.success
          ? pick(['Oke Bos, musik latarnya udah aku matiin!', 'Siap, musik udah berhenti Bos!'])
          : 'Lagi gak ada musik latar yang muter Bos.',
    };
  }

  if (/\b(pause|jeda|lanjutin|lanjut|resume)\b/i.test(lower) && !/\b(download|kerja)\b/i.test(lower)) {
    return {
      skillId: 'media',
      toolName: 'media_control',
      args: { action: 'play_pause' },
      run: async () => mediaControl('play_pause'),
      formatReply: () =>
        pick(['Siap Bos, play/pause udah diatur!', 'Oke Bos, pemutarannya udah aku toggle!']),
    };
  }

  if (
    /\b(next|selanjutnya|skip|ganti)\b/i.test(lower) &&
    /\b(lagu|musik|track|next|skip)\b/i.test(lower)
  ) {
    return {
      skillId: 'media',
      toolName: 'media_control',
      args: { action: 'next' },
      run: async () => mediaControl('next'),
      formatReply: () =>
        pick(['Gas ke lagu berikutnya Bos!', 'Skip! Pindah ke track selanjutnya Bos.']),
    };
  }

  if (
    (/\b(volume|suara|audio|sound)\b/i.test(lower) &&
      /\b(besarin|gede|gedein|naik|naikkan|naikin|kencang|kencengin|kencangkan|tambah|kekecilan|kecil)\b/i.test(
        lower
      )) ||
    /\b(gak kedengeran|ga kedengeran|kurang keras)\b/i.test(lower)
  ) {
    return {
      skillId: 'media',
      toolName: 'media_control',
      args: { action: 'volume_up' },
      run: async () => mediaControl('volume_up'),
      formatReply: () =>
        pick(['Volume udah dinaikkin Bos!', 'Siap, suaranya udah lebih kenceng Bos!']),
    };
  }

  if (
    (/\b(volume|suara|audio|sound)\b/i.test(lower) &&
      /\b(kecilin|kecilkan|turun|turunkan|turunin|pelan|pelanin|pelankan|kurangin|kegedean|kekencengan|keras)\b/i.test(
        lower
      )) ||
    /\b(sakit kuping|terlalu keras)\b/i.test(lower)
  ) {
    return {
      skillId: 'media',
      toolName: 'media_control',
      args: { action: 'volume_down' },
      run: async () => mediaControl('volume_down'),
      formatReply: () =>
        pick(['Volume udah dikecilin Bos!', 'Oke Bos, suaranya udah dipelanin.']),
    };
  }

  if (/\b(mute|bisukan|bisuin|senyap|berisik)\b/i.test(lower)) {
    return {
      skillId: 'media',
      toolName: 'media_control',
      args: { action: 'mute' },
      run: async () => mediaControl('mute'),
      formatReply: () => pick(['Suara di-mute dulu Bos!', 'Mode senyap aktif Bos!']),
    };
  }

  // 4. System Stats & Clipboard
  if (
    (/\b(cek|cekin|status|info|kondisi|sisa|berapa|lemot|lambat|berat|lag|ngelag|panas)\b/i.test(
      lower
    ) &&
      /\b(pc|cpu|ram|memori|memory|komputer|laptop|sistem|windows)\b/i.test(lower)) ||
    /\b(lemot banget|ngelag banget|pc lemot|laptop lemot)\b/i.test(lower)
  ) {
    return {
      skillId: 'system_stats',
      toolName: 'get_system_stats',
      args: {},
      run: async () => getSystemStats(),
      formatReply: (res) => `Ini kondisi PC kamu sekarang Bos:\n${res.output}`,
    };
  }

  if (
    /\b(clipboard|klipbord|copy|kopi|salin)\b/i.test(lower) &&
    /\b(baca|cek|cekin|isi|lihat|liat|liatin|apa|tadi)\b/i.test(lower)
  ) {
    return {
      skillId: 'clipboard',
      toolName: 'get_clipboard',
      args: {},
      run: async () => getClipboardText(),
      formatReply: (res) => res.output,
    };
  }

  // 5. Time & Date
  if (/\b(jam berapa|pukul berapa|waktu sekarang)\b/i.test(lower)) {
    const jam = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    return {
      skillId: 'time',
      toolName: 'get_time',
      args: {},
      run: async () => ({ success: true, output: jam }),
      formatReply: () =>
        pick([`Sekarang jam ${jam} Bos.`, `Di jam sistem, sekarang pukul ${jam} Bos.`]),
    };
  }

  if (/\b(tanggal berapa|hari apa|hari ini tanggal)\b/i.test(lower)) {
    const tgl = new Date().toLocaleDateString('id-ID', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    return {
      skillId: 'date',
      toolName: 'get_date',
      args: {},
      run: async () => ({ success: true, output: tgl }),
      formatReply: () => `Hari ini ${tgl} Bos.`,
    };
  }

  // 6. Play Music (with interactive follow-up if no song was named!)
  const hasMusicVerb = /\b(putar|puter|putarin|puterin|setel|stel|setelin|mainkan|mainin|play|dengar|dengerin|nyalain|nyalakan)\b/i.test(
    lower
  );
  const hasMusicNoun = /\b(lagu|musik|lagunya|musiknya|song|sepi|bosen|bosan)\b/i.test(lower);
  if (hasMusicVerb || hasMusicNoun) {
    if (!/\b(buka|bukain|open|jalankan)\b/i.test(lower) || hasMusicNoun) {
      const stripped = cleanFiller(
        lower.replace(
          /\b(putar|puter|putarin|puterin|setel|stel|setelin|mainkan|mainin|play|dengar|dengerin|nyalain|nyalakan|lagu|musik|lagunya|musiknya|song|video|sepi|bosen|bosan|di youtube|di spotify|youtube|spotify)\b/gi,
          ' '
        )
      );
      if (!stripped) {
        return {
          skillId: 'ask_music',
          toolName: 'ask_slot',
          args: { slot: 'music' },
          nextPendingSlot: 'music',
          run: async () => ({ success: true, output: 'waiting_music' }),
          formatReply: () =>
            pick([
              'Mau diputerin lagu apa nih Bos? Sebut judul atau penyanyinya aja!',
              'Boleh Bos! Lagu atau penyanyi siapa yang mau disetel?',
              'Gas, mau dengerin lagu apa nih? Bilang aja judulnya!',
            ]),
        };
      }
      const platform = lower.includes('spotify') ? 'spotify' : 'youtube';
      return {
        skillId: 'music',
        toolName: 'play_music',
        args: { query: stripped, platform },
        nextPendingSlot: null,
        run: async () => playMusic(stripped, platform),
        formatReply: (res) => {
          if (!res.success) return `Waduh Bos, gagal muter lagu: ${res.output}`;
          return pick([
            `Gas Bos! Langsung aku puterin "${stripped}" di ${platform === 'spotify' ? 'Spotify' : 'YouTube'}.`,
            `Siap Bos, "${stripped}" meluncur di latar belakang!`,
            `Oke Bos, lagi nyetel "${stripped}" sekarang!`,
          ]);
        },
      };
    }
  }

  // 7a-0. Browser Back / Forward / Refresh ("back", "eh coba balik ke yang sebelumnya", "maju", "refresh")
  const wantsBack =
    /^(?:eh\s+|coba\s+|tolong\s+)?(?:back|kembali|balik|mundur)(?:\s+ke\s+(?:yang\s+)?sebelumnya|\s+dulu|\s+aja)?$/i.test(
      lower
    ) ||
    /\b(balik\s+ke\s+(?:halaman\s+|yang\s+)?sebelumnya|kembali\s+ke\s+(?:halaman\s+|yang\s+)?sebelumnya|halaman\s+sebelumnya)\b/i.test(
      lower
    );
  const wantsForward =
    /^(?:eh\s+|coba\s+|tolong\s+)?(?:forward|maju|lanjut\s+halaman)(?:\s+dulu|\s+aja)?$/i.test(
      lower
    ) || /\b(halaman\s+berikutnya|halaman\s+selanjutnya)\b/i.test(lower);
  const wantsRefresh =
    /^(?:eh\s+|coba\s+|tolong\s+)?(?:refresh|reload|muat\s+ulang)(?:\s+halaman|\s+web|\s+tab|\s+dulu|\s+aja)?$/i.test(
      lower
    );
  if (wantsBack || wantsForward || wantsRefresh) {
    const navAction: 'back' | 'forward' | 'refresh' = wantsForward
      ? 'forward'
      : wantsRefresh
        ? 'refresh'
        : 'back';
    return {
      skillId: navAction === 'back' ? 'browser_back' : `browser_${navAction}`,
      toolName: 'browser_navigate',
      args: { action: navAction },
      nextPendingSlot: null,
      run: async () => browserNavigate(navAction),
      formatReply: (res) => {
        if (!res.success) return res.output;
        if (navAction === 'back' && activeGoal?.active) {
          const candHint =
            activeGoal.candidates.length > 0
              ? ` Masih fokus di "${activeGoal.topic}" ya—mau cek opsi lain (${activeGoal.candidates.slice(0, 3).join(', ')}) atau bandingin?`
              : ` Masih fokus di "${activeGoal.topic}" ya Bos—mau lanjut cari atau cek yang mana?`;
          return `${res.output}${candHint}`;
        }
        return res.output;
      },
    };
  }

  // 7a-0a. Keyboard shortcuts & window lifecycle on active window (single-intent only; compound commands go to AI Router sequence)
  const isCompoundCmd =
    /\b(lalu|terus|trus|kemudian|habis\s+itu|setelah\s+itu|sambil)\b/i.test(lower);

  const pressKeyMatch = lower.match(
    /^(?:tolong\s+|coba\s+|eh\s+)?(?:tekan|pencet|press)\s+(?:tombol\s+)?(enter|esc|escape|tab|backspace|delete|del|spasi|space|page\s*down|page\s*up|home|end)$/i
  );
  const tabKeyMatch = lower.match(
    /^(?:tolong\s+|coba\s+|eh\s+)?(?:buka\s+)?(tutup\s+tab|tab\s+baru|pindah\s+tab|tab\s+berikutnya|tab\s+sebelumnya|buka\s+(?:lagi|ulang)\s+tab(?:\s+yang\s+ketutup)?|buka\s+tab\s+yang\s+ketutup)(?:\s+dong|\s+aja|\s+ya)?$/i
  );
  const quickHotkeyMap: Array<{ re: RegExp; key: ScreenKeyAction }> = [
    { re: /^(?:tolong\s+|coba\s+|eh\s+)?(?:simpan\s+(?:file|filenya|dokumen|dokumennya)?|save(?:\s+file)?|ctrl\s*\+?\s*s)(?:\s+dong|\s+aja|\s+ya)?$/i, key: 'save' },
    { re: /^(?:tolong\s+|coba\s+|eh\s+)?(?:salin(?:\s+ini)?|copy(?:\s+ini)?|ctrl\s*\+?\s*c)(?:\s+dong|\s+aja)?$/i, key: 'copy' },
    { re: /^(?:tolong\s+|coba\s+|eh\s+)?(?:tempel(?:\s+di\s*sini)?|paste(?:\s+here)?|ctrl\s*\+?\s*v)(?:\s+dong|\s+aja)?$/i, key: 'paste' },
    { re: /^(?:tolong\s+|coba\s+|eh\s+)?(?:cut|potong\s+ini|ctrl\s*\+?\s*x)(?:\s+dong|\s+aja)?$/i, key: 'cut' },
    { re: /^(?:tolong\s+|coba\s+|eh\s+)?(?:undo|urungkan|batalin\s+ketikan|ctrl\s*\+?\s*z)(?:\s+dong|\s+aja)?$/i, key: 'undo' },
    { re: /^(?:tolong\s+|coba\s+|eh\s+)?(?:redo|ulangi\s+aksi|ctrl\s*\+?\s*y)(?:\s+dong|\s+aja)?$/i, key: 'redo' },
    { re: /^(?:tolong\s+|coba\s+|eh\s+)?(?:pilih\s+semua|select\s+all|blok\s+semua|ctrl\s*\+?\s*a)(?:\s+dong|\s+aja)?$/i, key: 'select_all' },
    { re: /^(?:tolong\s+|coba\s+|eh\s+)?(?:pindah\s+jendela|ganti\s+jendela|alt\s*\+?\s*tab)(?:\s+dong|\s+aja)?$/i, key: 'switch_window' },
  ];
  const matchedQuickHotkey = !isCompoundCmd
    ? quickHotkeyMap.find((h) => h.re.test(lower))
    : undefined;

  if (!isCompoundCmd && (pressKeyMatch || tabKeyMatch || matchedQuickHotkey)) {
    let keyAction: ScreenKeyAction = 'enter';
    if (matchedQuickHotkey) {
      keyAction = matchedQuickHotkey.key;
    } else if (tabKeyMatch) {
      const tk = tabKeyMatch[1].toLowerCase();
      if (tk.includes('tutup')) keyAction = 'close_tab';
      else if (tk.includes('baru')) keyAction = 'new_tab';
      else if (tk.includes('sebelum')) keyAction = 'prev_tab';
      else if (tk.includes('ketutup') || tk.includes('lagi') || tk.includes('ulang')) {
        keyAction = 'reopen_tab';
      } else {
        keyAction = 'next_tab';
      }
    } else if (pressKeyMatch) {
      const k = pressKeyMatch[1].toLowerCase().replace(/\s+/g, '');
      if (k === 'esc' || k === 'escape') keyAction = 'escape';
      else if (k === 'tab') keyAction = 'tab';
      else if (k === 'backspace') keyAction = 'backspace';
      else if (k === 'delete' || k === 'del') keyAction = 'delete';
      else if (k === 'spasi' || k === 'space') keyAction = 'space';
      else if (k === 'pagedown') keyAction = 'page_down';
      else if (k === 'pageup') keyAction = 'page_up';
      else if (k === 'home') keyAction = 'home';
      else if (k === 'end') keyAction = 'end';
      else keyAction = 'enter';
    }
    return {
      skillId: 'press_key',
      toolName: 'press_key',
      args: { key: keyAction },
      nextPendingSlot: null,
      run: async () => pressKeyOnScreen(keyAction),
      formatReply: (res) => res.output,
    };
  }

  // 7a-0a2. Window lifecycle & app switching (single-intent only; compound goes to AI Router sequence)
  if (!isCompoundCmd) {
    const closeBrowserMatch = lower.match(
      /^(?:tolong\s+|coba\s+|eh\s+)?(?:keluar(?:\s+dari)?|tutup|close|matikan|matiin|akhiri)\s+(?:aplikasi\s+|jendela\s+)?(?:browser|peramban)(?:nya)?(?:\s+dong|\s+aja|\s+ya|\s+bos)?$/i
    );
    if (closeBrowserMatch) {
      return {
        skillId: 'window_control',
        toolName: 'window_control',
        args: { op: 'close_app', target: 'browser' },
        nextPendingSlot: null,
        run: async () => closeWindowOrApp('browser'),
        formatReply: (res) => res.output,
      };
    }

    const closeActiveMatch =
      lower.match(
        /^(?:tolong\s+|coba\s+|eh\s+)?(?:tutup|close|keluar(?:\s+dari)?)\s+(?:jendela|aplikasi|window|halaman|sini)(?:\s+ini)?(?:\s+dong|\s+aja|\s+ya|\s+bos)?$/i
      ) || lower.match(/^(?:alt\s*\+?\s*f4|close\s+window)$/i);
    if (closeActiveMatch) {
      return {
        skillId: 'window_control',
        toolName: 'window_control',
        args: { op: 'close_active' },
        nextPendingSlot: null,
        run: async () => closeWindowOrApp(),
        formatReply: (res) => res.output,
      };
    }

    const closeSpecificAppMatch = lower.match(
      /^(?:tolong\s+|coba\s+|eh\s+)?(?:keluar(?:\s+dari)?|tutup|close|matikan|matiin)\s+(?:aplikasi\s+|jendela\s+)?(chrome|google\s+chrome|edge|microsoft\s+edge|firefox|brave|notepad|word|microsoft\s+word|excel|microsoft\s+excel|powerpoint|ppt|explorer|file\s+explorer|vscode|vs\s+code|whatsapp|wa|telegram|discord|spotify|paint|kalkulator|calculator|cmd|terminal|powershell)(?:nya)?(?:\s+dong|\s+aja|\s+ya|\s+bos)?$/i
    );
    if (closeSpecificAppMatch?.[1]) {
      const targetApp = closeSpecificAppMatch[1].trim();
      return {
        skillId: 'window_control',
        toolName: 'window_control',
        args: { op: 'close_app', target: targetApp },
        nextPendingSlot: null,
        run: async () => closeWindowOrApp(targetApp),
        formatReply: (res) => res.output,
      };
    }

    const focusAppMatch = lower.match(
      /^(?:tolong\s+|coba\s+|eh\s+)?(?:pindah|fokus|geser|switch|balik)\s+(?:ke\s+)?(?:aplikasi\s+|jendela\s+)?(browser|chrome|google\s+chrome|edge|microsoft\s+edge|firefox|brave|notepad|word|microsoft\s+word|excel|microsoft\s+excel|powerpoint|ppt|explorer|file\s+explorer|vscode|vs\s+code|whatsapp|wa|telegram|discord|spotify)(?:nya)?(?:\s+dong|\s+aja|\s+ya|\s+bos)?$/i
    );
    if (focusAppMatch?.[1]) {
      const targetApp = focusAppMatch[1].trim();
      return {
        skillId: 'window_control',
        toolName: 'window_control',
        args: { op: 'focus_app', target: targetApp },
        nextPendingSlot: null,
        run: async () => focusWindow(targetApp),
        formatReply: (res) => res.output,
      };
    }

    if (
      /^(?:tolong\s+|coba\s+|eh\s+)?(?:balik\s+ke\s+desktop|tampilkan\s+desktop|ke\s+desktop|show\s+desktop)(?:\s+dong|\s+aja|\s+ya)?$/i.test(
        lower
      )
    ) {
      return {
        skillId: 'window_control',
        toolName: 'window_control',
        args: { op: 'show_desktop' },
        nextPendingSlot: null,
        run: async () => manageWindowState('show_desktop'),
        formatReply: (res) => res.output,
      };
    }

    if (
      /^(?:tolong\s+|coba\s+|eh\s+)?(?:maximize|perbesar\s+jendela|layar\s+penuh\s+jendela|gede(?:in|kan)\s+jendela)(?:\s+ini)?(?:\s+dong|\s+aja)?$/i.test(
        lower
      )
    ) {
      return {
        skillId: 'window_control',
        toolName: 'window_control',
        args: { op: 'maximize' },
        nextPendingSlot: null,
        run: async () => manageWindowState('maximize'),
        formatReply: (res) => res.output,
      };
    }

    if (
      /^(?:tolong\s+|coba\s+|eh\s+)?(?:minimize\s+jendela(?:\s+ini)?|kecil(?:in|kan)\s+jendela(?:\s+ini)?)(?:\s+dong|\s+aja)?$/i.test(
        lower
      )
    ) {
      return {
        skillId: 'window_control',
        toolName: 'window_control',
        args: { op: 'minimize' },
        nextPendingSlot: null,
        run: async () => manageWindowState('minimize'),
        formatReply: (res) => res.output,
      };
    }

    if (
      /^(?:tolong\s+|coba\s+|eh\s+)?(?:geser\s+jendela\s+ke\s+kiri|snap\s+kiri)(?:\s+dong|\s+aja)?$/i.test(
        lower
      )
    ) {
      return {
        skillId: 'window_control',
        toolName: 'window_control',
        args: { op: 'snap_left' },
        nextPendingSlot: null,
        run: async () => manageWindowState('snap_left'),
        formatReply: (res) => res.output,
      };
    }

    if (
      /^(?:tolong\s+|coba\s+|eh\s+)?(?:geser\s+jendela\s+ke\s+kanan|snap\s+kanan)(?:\s+dong|\s+aja)?$/i.test(
        lower
      )
    ) {
      return {
        skillId: 'window_control',
        toolName: 'window_control',
        args: { op: 'snap_right' },
        nextPendingSlot: null,
        run: async () => manageWindowState('snap_right'),
        formatReply: (res) => res.output,
      };
    }

    if (
      /^(?:aplikasi|jendela|program)\s+apa\s*(?:aja|saja)?\s+yang\s+(?:lagi\s+)?(?:terbuka|kebuka|jalan|aktif)\??$/i.test(
        lower
      )
    ) {
      return {
        skillId: 'window_control',
        toolName: 'window_control',
        args: { op: 'list_windows' },
        nextPendingSlot: null,
        run: async () => {
          const wins = await listOpenWindows();
          if (wins.length === 0) {
            return { success: true, output: 'Belum ada jendela aplikasi lain yang terbuka Bos.' };
          }
          const lines = wins
            .slice(0, 12)
            .map(
              (w, i) =>
                `${i + 1}. **${w.processName || 'app'}**${w.isMinimized ? ' (minimized)' : ''} — ${w.windowTitle.slice(0, 60)}`
            );
          return {
            success: true,
            output: `Aplikasi yang lagi terbuka (${wins.length}):\n${lines.join('\n')}`,
          };
        },
        formatReply: (res) => res.output,
      };
    }
  }

  // 7a-0b2. Multi-step / multi-field screen command ("buka mobil123 lalu cari toyota lokasi semarang", "coba cek toyota lokasi semarang")
  const multiStepPlan = parseMultiStepScreenCommand(raw);
  if (multiStepPlan) {
    return {
      skillId: 'multi_step_screen',
      toolName: 'multi_step_screen',
      args: {
        ...(multiStepPlan.openSiteFirst ? { site: multiStepPlan.openSiteFirst } : {}),
        ...(multiStepPlan.mainQuery ? { query: multiStepPlan.mainQuery } : {}),
        filters: multiStepPlan.filters,
      },
      nextPendingSlot: null,
      run: async (ctx) => executeMultiStepOnScreen(multiStepPlan, ctx),
      formatReply: (res) => res.output,
    };
  }

  // 7a-0c. Universal Type / Search inside active website or desktop input
  const rawTrim = raw.trim();
  const explicitTypeMatch = rawTrim.match(
    /^(?:tolong\s+|coba\s+|eh\s+)?(?:ketik|ketikin|ketikkan|ktik|tulis|tulisin|tuliskan|isi|isiin|isikan|masukin|masukkan|type)\s+(.+)/i
  );
  const knownSitesRe =
    /^(?:mobil123|tokopedia|shopee|lazada|blibli|bukalapak|olx|traveloka|tiket|agoda|booking|carmudi|carsome|oto|rumah123|wikipedia|amazon|linkedin|github|netflix|instagram|tiktok|facebook|twitter|reddit)(?:\.(?:com|co\.id|id|net|org))?$/i;
  const searchBarCueRe =
    /\b(?:kolom\s+(?:pencarian|cari|search|input)|kotak\s+pencarian|search\s*bar|search\s*box|di\s+web\s+ini|di\s+website\s+ini|di\s+situs\s+ini|di\s+halaman\s+ini|di\s+tab\s+ini|di\s+layar\s+ini|di\s*sini)\b/i;

  let typePayload: {
    textToType: string;
    fieldHint?: string;
    siteHint?: string;
    pressEnter: boolean;
  } | null = null;

  if (explicitTypeMatch) {
    const inner = explicitTypeMatch[1].trim();
    const fillFieldFirst = inner.match(
      /^(?:kolom|kotak|field)\s+(.+?)\s+(?:dengan|pake|pakai|=)\s+(.+)$/i
    );
    const typeIntoBar = inner.match(
      /^(.+?)\s+(?:di|pada|dalam|ke)\s+(?:kolom\s+(?:pencarian|cari|search|input)|kotak\s+pencarian|search\s*bar|search\s*box)(?:\s+([a-z0-9.-]+))?\s*$/i
    );
    const typeIntoField = inner.match(
      /^(.+?)\s+(?:di|pada|dalam|ke)\s+(?:kolom|kotak|field)\s+([^,.]+?)\s*$/i
    );
    if (fillFieldFirst) {
      typePayload = {
        fieldHint: fillFieldFirst[1].trim(),
        textToType: fillFieldFirst[2].trim().replace(/^["']|["']$/g, ''),
        pressEnter: /\b(lalu\s+enter|dan\s+cari)\b/i.test(rawTrim),
      };
    } else if (typeIntoBar) {
      const siteCandidate = (typeIntoBar[2] || '').trim().replace(/[.,!?]+$/, '');
      typePayload = {
        textToType: typeIntoBar[1].trim().replace(/^["']|["']$/g, ''),
        fieldHint: 'kolom pencarian',
        ...(siteCandidate && !/^(ini|itu|nya|ya|dong)$/i.test(siteCandidate)
          ? { siteHint: siteCandidate }
          : {}),
        pressEnter: true,
      };
    } else if (typeIntoField) {
      typePayload = {
        textToType: typeIntoField[1].trim().replace(/^["']|["']$/g, ''),
        fieldHint: typeIntoField[2].trim(),
        pressEnter: /\b(pencarian|search|cari|enter)\b/i.test(typeIntoField[2]),
      };
    } else {
      typePayload = {
        textToType: inner
          .replace(/\s+(?:di\s+(?:sini|layar\s+ini|web\s+ini|kolom\s+pencarian)|terus\s+enter|lalu\s+enter)$/i, '')
          .trim()
          .replace(/^["']|["']$/g, ''),
        pressEnter: /\b(cari|pencarian|search|enter)\b/i.test(rawTrim),
      };
    }
  } else if (
    /\b(cari|cariin|carikan|nyari|search|telusuri)\b/i.test(rawTrim) &&
    !/\b(di\s*google|di\s*youtube|di\s*browser|di\s*internet|di\s*laptop|di\s*pc|di\s*folder|di\s*explorer)\b/i.test(
      rawTrim
    ) &&
    (!/\b(file|folder|dokumen|lagu|musik|chatgpt|gpt)\b/i.test(rawTrim) ||
      searchBarCueRe.test(rawTrim))
  ) {
    const barSearch = rawTrim.match(
      /\b(?:cari|cariin|carikan|nyari|search|telusuri)\s+(.+?)\s+(?:di|pada|dalam|ke)\s+(?:kolom\s+(?:pencarian|cari|search|input)|kotak\s+pencarian|search\s*bar|search\s*box)(?:\s+([a-z0-9.-]+))?\s*(?:dong|ya|aja|dulu)?$/i
    );
    const onThisSiteSearch = rawTrim.match(
      /\b(?:cari|cariin|carikan|nyari|search|telusuri)\s+(.+?)\s+(?:di|pada|dalam)\s+(?:web|website|situs|halaman|tab|layar)\s+ini\b|\b(?:cari|cariin|carikan|nyari|search|telusuri)\s+(.+?)\s+(?:di\s*sini|disini)\b/i
    );
    const inSiteSearch = rawTrim.match(
      /\b(?:cari|cariin|carikan|nyari|search|telusuri)\s+(.+?)\s+(?:di|pada)\s+([a-z0-9.-]+)\s*(?:dong|ya|aja|dulu)?$/i
    );

    if (barSearch) {
      const siteCandidate = (barSearch[2] || '').trim().replace(/[.,!?]+$/, '');
      typePayload = {
        textToType: barSearch[1].trim(),
        fieldHint: 'kolom pencarian',
        ...(siteCandidate && !/^(ini|itu|nya|ya|dong)$/i.test(siteCandidate)
          ? { siteHint: siteCandidate }
          : {}),
        pressEnter: true,
      };
    } else if (onThisSiteSearch) {
      typePayload = {
        textToType: (onThisSiteSearch[1] || onThisSiteSearch[2] || '').trim(),
        fieldHint: 'kolom pencarian',
        pressEnter: true,
      };
    } else if (inSiteSearch) {
      const siteToken = inSiteSearch[2].trim().replace(/[.,!?]+$/, '').toLowerCase();
      const hasTld = /\.(com|co\.id|id|net|org|io)$/i.test(siteToken);
      const isKnownSite = knownSitesRe.test(siteToken);
      const snapCtx = `${lastScreenSnapshot?.url || ''} ${lastScreenSnapshot?.windowTitle || ''}`.toLowerCase();
      const matchesActiveSnap = siteToken.length >= 4 && snapCtx.includes(siteToken);
      if (hasTld || isKnownSite || matchesActiveSnap) {
        typePayload = {
          textToType: inSiteSearch[1].trim(),
          fieldHint: 'kolom pencarian',
          siteHint: siteToken,
          pressEnter: true,
        };
      }
    }
  }

  if (typePayload) {
    const payload = typePayload;
    return {
      skillId: 'type_on_screen',
      toolName: 'type_on_screen',
      args: {
        text: payload.textToType,
        ...(payload.fieldHint ? { field: payload.fieldHint } : {}),
        ...(payload.siteHint ? { site: payload.siteHint } : {}),
        pressEnter: payload.pressEnter,
      },
      nextPendingSlot: null,
      run: async (ctx) => executeTypeAndSearchOnScreen(payload, ctx),
      formatReply: (res) => res.output,
    };
  }

  // 7a-0b. Comparison or Specific Question ("coba bandingkan", "lebih boros mana sih mobil A dan B")
  const wantsCompareOrSpecificQ =
    /\b(banding|bandingin|bandingkan|perbandingan|komparasi|compare|\bvs\b)\b/i.test(lower) ||
    /\b(lebih\s+(?:boros|irit|hemat|bagus|baik|murah|mahal|awet|kencang|kenceng|nyaman|luas|cepat|cepet|rekomen|worth)\s+mana|bagusan\s+mana|murahan\s+mana|iritan\s+mana|borosan\s+mana|bedanya\s+apa|apa\s+bedanya)\b/i.test(
      lower
    );
  if (wantsCompareOrSpecificQ) {
    return {
      skillId: 'goal_compare_or_question',
      toolName: 'web_research',
      args: { query: raw, topic: activeGoal?.topic || lastWebQuery },
      nextPendingSlot: 'pick_web',
      run: async (ctx) => executeGoalComparisonOrQuestion(raw, ctx),
      formatReply: (res) => res.output,
    };
  }

  // 7a-1. Scroll active non-ULTRON window ("scroll pelan2", "scroll ke atas", "gulir ke bawah")
  const wantsScroll =
    /\b(scroll|gulir|geser)\b/i.test(lower) ||
    /^(?:tolong\s+|coba\s+)?(?:turun|naik)\s+(?:dikit|sedikit|pelan|pelan2|pelan-pelan|bawah|atas)$/i.test(
      lower
    );
  if (wantsScroll && !/\b(screenshot|tangkapan\s*layar)\b/i.test(lower)) {
    const scrollDir: 'up' | 'down' = /\b(atas|up|naik)\b/i.test(lower) ? 'up' : 'down';
    const scrollSpeed: 'slow' | 'normal' | 'fast' = /\b(pelan|pelan2|pelan-pelan|perlahan|slow|dikit|sedikit)\b/i.test(
      lower
    )
      ? 'slow'
      : /\b(cepat|cepet|kenceng|banyak|fast)\b/i.test(lower)
        ? 'fast'
        : 'normal';
    return {
      skillId: 'scroll_screen',
      toolName: 'scroll_screen',
      args: { direction: scrollDir, speed: scrollSpeed },
      nextPendingSlot: null,
      run: async () => scrollScreen(scrollDir, scrollSpeed),
      formatReply: (res) => res.output,
    };
  }

  // 7a-2. Click element/link directly on active Windows screen ("klik traveloka", "coba cek yang ini, yang hotel A", "telusuri mobil A")
  const clickMatch = lower.match(/^(?:tolong\s+|coba\s+)?(?:klik|pencet|tekan|click)\s+(.+)/i);
  const naturalPickMatch = lower.match(
    /^(?:tolong\s+|coba\s+)?(?:cek|cekin|buka|bukain|bukakan|pilih|lihat|liat|telusuri|telusur|jelajahi)\s+(?:yang\s+ini\s*,?\s*)?(?:yang|yg)\s+(.+)/i
  );
  const goalCheckMatch = activeGoal?.active
    ? lower.match(
        /^(?:tolong\s+|coba\s+)?(?:cek|cekin|buka|bukain|pilih|lihat|liat|telusuri|telusur|jelajahi)\s+(.+)/i
      )
    : null;
  const pickedNumForWeb = parsePickedIndex(lower);
  const isPickedNumberWithWeb =
    pickedNumForWeb > 0 && lastWebResults.length > 0 && /\b(nomor|no|pilihan|hasil)\b|\b\d+\b/.test(lower);
  const isScreenOrFileMeta = /\b(layar|screen|halaman|tab|file|dokumen|rekomen|rekomendasi|laptop|cpu|ram|baterai|spek|spesifikasi)\b/i.test(
    lower
  );
  const isTelusuriVerb = /^(?:tolong\s+|coba\s+)?(?:telusuri|telusur|jelajahi)\b/i.test(lower);
  const rawClickTarget =
    clickMatch?.[1] ||
    (!isScreenOrFileMeta ? naturalPickMatch?.[1] || goalCheckMatch?.[1] : undefined);
  if (rawClickTarget && !isPickedNumberWithWeb) {
    const targetLabel = cleanFiller(
      rawClickTarget.replace(
        /\b(tombol|button|link|web|menu|tulisan|di\s*layar|pada\s*layar|di\s*chrome|di\s*browser|yang\s*ini|yang|yg|itu|ini|misal|aja|saja)\b/gi,
        ' '
      )
    );
    if (targetLabel) {
      if (isTelusuriVerb && activeGoal?.active) {
        const matchedCand =
          activeGoal.candidates.find((c) => {
            const cLow = c.toLowerCase();
            const tLow = targetLabel.toLowerCase();
            return cLow.includes(tLow) || tLow.includes(cLow);
          }) || targetLabel;
        if (!activeGoal.inspectedHistory.includes(matchedCand)) {
          activeGoal.inspectedHistory.push(matchedCand);
        }
        return {
          skillId: 'goal_inspect_candidate',
          toolName: 'web_research',
          args: { target: matchedCand, topic: activeGoal.topic },
          nextPendingSlot: 'pick_web',
          run: async (ctx) =>
            executeGoalComparisonOrQuestion(
              `detail lengkap, harga, kelebihan dan kekurangan ${matchedCand}`,
              ctx
            ),
          formatReply: (res) => res.output,
        };
      }
      return {
        skillId: 'click_on_screen',
        toolName: 'click_on_screen',
        args: { target: targetLabel },
        nextPendingSlot: null,
        run: async (ctx) => executeClickOnScreen(targetLabel, ctx),
        formatReply: (res) => res.output,
      };
    }
  }

  // 7a. Read & Analyze Active Screen ("baca layar ini", "apa yang ada di layar", "error di layar kenapa")
  const isScreenControlCmd = /\b(screenshot|tangkapan layar|kunci|lock|minimize|minimise|bersihin|kosongin)\b/i.test(
    lower
  );
  const wantsReadScreen =
    /\b(baca|lihat|liat|cek|cekin|intip|scan|analisa|analisis|jelasin|jelaskan|rangkum|terjemahin|translate)\s+(?:isi\s+)?(?:layar|screen|halaman|tab|chrome|browser|monitor|tampilan|(?:yang|yg)\s+(?:ini|itu|muncul|tampil|ada))\b/i.test(
      lower
    ) ||
    /\b(di\s*layar|pada\s*layar|layar\s*ku|layarku|layar\s*ini|halaman\s*ini|tab\s*ini|web\s*ini|muncul\s+di\s*layar)\b/i.test(
      lower
    ) ||
    /\b(lagi\s+buka\s+apa|apa\s+(?:yang|yg)\s+(?:ada\s+|muncul\s+)?di\s+layar|ini\s+error\s+(?:apa|kenapa)|kenapa\s+error\s+ini)\b/i.test(
      lower
    );
  if (!isScreenControlCmd && wantsReadScreen) {
    const alsoWantsRecommendOpen =
      /\b(rekomen|rekomendasi|rekomended|recommended|terbaik|bagus|best|murah|bukain|buka|telusuri|telusur)\b/i.test(
        lower
      ) && !/\b(baca\s+layar\s+ini$|^baca\s+layar$)/i.test(lower);
    if (alsoWantsRecommendOpen) {
      return {
        skillId: 'web_research_screen_or_followup',
        toolName: 'web_research',
        args: { source: 'active_screen', query: raw },
        nextPendingSlot: 'pick_web',
        run: async (ctx) => executeScreenAwareRecommendation(raw, ctx),
        formatReply: (res) => res.output,
      };
    }
    return {
      skillId: 'read_screen',
      toolName: 'read_screen',
      args: { question: raw },
      nextPendingSlot: 'pick_web',
      run: async (ctx) => executeReadScreen(raw, ctx),
      formatReply: (res) => res.output,
    };
  }

  // 7. Direct Open File (e.g. "buka file laporan", "buka xls gaji", "bukain file word skripsi")
  const hasOpenVerb = /\b(buka|bukain|bukakan|open|jalankan|jalanin)\b/i.test(lower);
  const hasFileTypeWord =
    /\b(file|dokumen|xls|xlsx|doc|docx|pdf|ppt|pptx|csv|txt)\b/i.test(lower);
  const isOpenFileIntent = hasOpenVerb && hasFileTypeWord;

  if (isOpenFileIntent) {
    let extFilter: RegExp | null = null;
    if (/\b(xls|xlsx|excel)\b/i.test(lower)) extFilter = /\.(xlsx?|csv)$/i;
    else if (/\b(doc|docx|word)\b/i.test(lower)) extFilter = /\.docx?$/i;
    else if (/\b(ppt|pptx|powerpoint)\b/i.test(lower)) extFilter = /\.pptx?$/i;
    else if (/\bpdf\b/i.test(lower)) extFilter = /\.pdf$/i;

    const fileQuery = cleanFiller(
      lower.replace(
        /\b(buka|bukain|bukakan|open|jalankan|jalanin|file|dokumen|bernama|namanya|di|microsoft|excel|word|powerpoint|xls|xlsx|doc|docx|pdf|ppt|pptx|csv|txt)\b/gi,
        ' '
      )
    );

    if (!fileQuery) {
      return {
        skillId: 'ask_file',
        toolName: 'ask_slot',
        args: { slot: 'file_search' },
        nextPendingSlot: 'file_search',
        run: async () => ({ success: true, output: 'waiting_file' }),
        formatReply: () => 'File apa yang mau dibuka Bos? Sebut aja namanya!',
      };
    }

    return {
      skillId: 'open_file_direct',
      toolName: 'open_local_path',
      args: { query: fileQuery },
      nextPendingSlot: 'pick_file',
      run: async () => {
        const res = await searchLocalFiles(fileQuery, false);
        if (!res.success || !res.files?.length) return res;
        const prioritized = extFilter
          ? [...res.files.filter((f) => extFilter!.test(f)), ...res.files.filter((f) => !extFilter!.test(f))]
          : res.files;
        lastFoundFiles = prioritized;
        const openRes = await openLocalPath(prioritized[0], false);
        if (!openRes.success) return openRes;
        return {
          success: true,
          output: `Dibuka: ${prioritized[0]}\n${prioritized.length > 1 ? `\nPilihan lain:\n${prioritized.map((f, i) => `${i + 1}. ${f}`).join('\n')}` : ''}`,
          files: prioritized,
        };
      },
      formatReply: (res) => {
        if (!res.success) {
          pendingSlot = null;
          return res.output;
        }
        return res.files && res.files.length > 1
          ? `Siap Bos, langsung aku buka yang paling cocok! Kalau bukan yang itu, sebut nomor 2-${res.files.length} ya:\n${res.output}`
          : `Beres Bos! ${res.output}`;
      },
    };
  }

  // 7b. Search Local Files vs Search Web (multi-keyword + interactive picker!)
  const isLocalFileIntent =
    /\b(file|folder|dokumen|explorer|file explorer|komputer|laptop|pc|drive|desktop|downloads?|documents?|kata kunci|mengandung)\b/i.test(
      lower
    ) &&
    /\b(cari|cariin|carikan|nyari|temukan|temuin|mana|dimana|di mana|taro|simpan|letak|ada|yang)\b/i.test(
      lower
    );

  if (isLocalFileIntent) {
    const fileQuery = cleanFiller(
      lower.replace(
        /\b(cari|cariin|carikan|nyari|temukan|temuin|mana|dimana|di mana|taro|simpan|letak|kemarin|tadi|file|folder|dokumen|di file explorer|di explorer|explorer|di komputer|di laptop|di pc|di desktop|di downloads?|di documents?|bernama|namanya|yang mengandung|mengandung|kata kunci|kata|kunci)\b/gi,
        ' '
      )
    );
    if (!fileQuery) {
      return {
        skillId: 'ask_file',
        toolName: 'ask_slot',
        args: { slot: 'file_search' },
        nextPendingSlot: 'file_search',
        run: async () => ({ success: true, output: 'waiting_file' }),
        formatReply: () =>
          pick([
            'File atau folder yang mengandung kata apa yang lagi dicari Bos?',
            'Boleh Bos, sebutin aja kata kunci nama file atau foldernya!',
          ]),
      };
    }
    return {
      skillId: 'file_search',
      toolName: 'search_files',
      args: { query: fileQuery },
      nextPendingSlot: 'pick_file',
      run: async () => {
        const res = await searchLocalFiles(fileQuery, false);
        lastFoundFiles = res.files || [];
        return res;
      },
      formatReply: (res) => {
        if (!res.success || !res.files?.length) {
          pendingSlot = null;
          return res.output;
        }
        return `${pick([
          `Ketemu ${res.files.length} hasil Bos!`,
          `Dapet ${res.files.length} file/folder yang cocok Bos:`,
        ])}\n${res.output}\n\nMau aku bukain nomor berapa? (atau bilang "buka foldernya")`;
      },
    };
  }

  // 7c. Follow-up on recent Smart Web Search / Screen results ("telusuri yg rekomen", "buka web yang ada d google", "buka nomor 2", "telusuri nomor 1")
  const mentionsOtherDomain =
    /\b(file|folder|dokumen|explorer|lagu|musik|chatgpt|gpt|catatan|note)\b/i.test(lower);
  if (lastWebResults.length > 0 && !mentionsOtherDomain) {
    // 1. Explicit "buka di google" / "lihat di google" (without asking for recommendation)
    if (
      /\b(buka|bukain|lihat|tampilkan|cek)\s+(?:hasil(?:nya)?\s+)?(?:di|d)\s*google\b/i.test(
        lower
      ) &&
      !/\b(rekomen|rekomendasi|rekomended|recommended|terbaik|bagus|best|telusuri|telusur)\b/i.test(
        lower
      )
    ) {
      const q = lastWebQuery;
      return {
        skillId: 'web_search_google',
        toolName: 'search_web',
        args: { query: q, engine: 'google' },
        nextPendingSlot: 'pick_web',
        run: async () => searchWeb(q, 'google'),
        formatReply: () =>
          `Oke Bos, halaman Google untuk "${q}" udah aku bukain di browser!`,
      };
    }

    const pickedWebIdx = parsePickedIndex(lower);
    const hasPickedWeb = pickedWebIdx >= 1 && pickedWebIdx <= lastWebResults.length;

    // 2. Specific numbered inspect ("telusuri nomor 1", "cek no 2", "baca nomor 3")
    if (
      hasPickedWeb &&
      /\b(telusuri|telusur|cek|baca|rangkum|ringkas|detail|isi|review)\b/i.test(lower)
    ) {
      const querySnapshot = lastWebQuery || lastWebResults[pickedWebIdx - 1].title;
      const resultsSnapshot = [...lastWebResults];
      return {
        skillId: 'web_research_item',
        toolName: 'web_research',
        args: { query: querySnapshot, index: pickedWebIdx },
        nextPendingSlot: 'pick_web',
        run: async (ctx) => executeWebResearch(querySnapshot, resultsSnapshot, pickedWebIdx, ctx),
        formatReply: (res) => res.output,
      };
    }

    // 3. Specific numbered open ("buka nomor 2", "pilih no 1", or bare number while pick_web is active)
    if (
      hasPickedWeb &&
      (/\b(buka|bukain|bukakan|open|klik|pilih|tampilkan|lihat)\b/i.test(lower) ||
        pendingSlot === 'pick_web')
    ) {
      const chosen = lastWebResults[pickedWebIdx - 1];
      return {
        skillId: 'open_web_result',
        toolName: 'open_url',
        args: { url: chosen.url, title: chosen.title },
        nextPendingSlot: 'pick_web',
        run: async () => openOrClickLink(chosen),
        formatReply: (res) =>
          res.success
            ? `Beres Bos! Langsung aku bukain nomor ${pickedWebIdx}: **${chosen.title}** (${chosen.domain || chosen.url})!`
            : res.output,
      };
    }

    // 4. Follow-up recommended research/open
    const residualTopic = extractCleanResearchTopic(lower);
    const hasFollowupCue = /\b(rekomen|rekomendasi|rekomended|recommended|terbaik|bagus|best|murah|telusuri|telusur|jelajahi|bandingin|bandingkan|pilihin|pilih|hasil|google|web|website|websitenya|webnya|situs|situsnya|link|linknya)\b/i.test(
      lower
    );
    const isPlainOpenGoogle = /^(?:tolong\s+)?(?:buka|bukain|open)\s+google$/i.test(lower);
    if (!residualTopic && hasFollowupCue && !isPlainOpenGoogle) {
      return {
        skillId: 'web_research_screen_or_followup',
        toolName: 'web_research',
        args: { source: 'screen_or_memory', query: lastWebQuery },
        nextPendingSlot: 'pick_web',
        run: async (ctx) => executeScreenAwareRecommendation(raw, ctx),
        formatReply: (res) => res.output,
      };
    }
  }

  // 7d. One-Shot Deep Research OR Screen-Aware Follow-up when lastWebResults is empty (NEVER search bare "rekomendasi"!)
  const cleanTopic = extractCleanResearchTopic(lower);
  const wantsResearchVerb = /\b(telusuri|telusur|jelajahi|eksplor|explore|riset|rekomendasi|rekomen|rekomended|recommended)\b/i.test(
    lower
  );
  const wantsSearchWithQual =
    /\b(cari|cariin|carikan|nyari|search|googling)\b/i.test(lower) &&
    /\b(rekomen|rekomendasi|rekomended|recommended|terbaik|bagus|best|murah|review|bandingin|bandingkan)\b/i.test(
      lower
    );
  const isPlainOpenGoogle = /^(?:tolong\s+)?(?:buka|bukain|open)\s+google$/i.test(lower);
  const wantsScreenWebFollowup =
    !cleanTopic &&
    !isPlainOpenGoogle &&
    /\b(buka\s+web|web\s+yang\s+ada|pilih\s+(?:yang|yg)|paling\s+(?:bagus|terbaik|best|murah)|yang\s+(?:terbaik|bagus|best|rekomen))\b/i.test(
      lower
    );

  if (!mentionsOtherDomain && (wantsResearchVerb || wantsSearchWithQual || wantsScreenWebFollowup)) {
    if (!cleanTopic) {
      return {
        skillId: 'web_research_screen_or_followup',
        toolName: 'web_research',
        args: { source: 'active_screen', query: raw },
        nextPendingSlot: 'pick_web',
        run: async (ctx) => executeScreenAwareRecommendation(raw, ctx),
        formatReply: (res) => res.output,
      };
    }
    const researchQuery = /\b(terbaik|bagus|best|murah|review|rating)\b/i.test(cleanTopic)
      ? cleanTopic
      : `${cleanTopic} terbaik`;
    const shouldOpenBrowser = /\b(cari|cariin|carikan|nyari|search|googling|browser|google)\b/i.test(lower);
    return {
      skillId: 'web_research',
      toolName: 'web_research',
      args: { query: researchQuery },
      nextPendingSlot: 'pick_web',
      run: async (ctx) => {
        if (shouldOpenBrowser) {
          await searchWeb(researchQuery, 'google');
        }
        return executeWebResearch(researchQuery, [], null, ctx);
      },
      formatReply: (res) => res.output,
    };
  }

  // 7e. Smart Web Search ("cariin hotel di Bali", "cari harga laptop")
  if (/\b(cari|cariin|carikan|nyari|search|googling)\b/i.test(lower)) {
    const explicitGoogle = /\b(di\s*google|di\s*browser)\b/i.test(lower);
    const webQ = cleanFiller(
      lower.replace(
        /\b(cari|cariin|carikan|nyari|search|googling|di google|di youtube|di browser|internet|sesuatu|info)\b/gi,
        ' '
      )
    );
    if (!webQ) {
      return {
        skillId: 'ask_web',
        toolName: 'ask_slot',
        args: { slot: 'web_search' },
        nextPendingSlot: 'web_search',
        run: async () => ({ success: true, output: 'waiting_web' }),
        formatReply: () => 'Mau dicariin apa di browser Bos?',
      };
    }
    if (lower.includes('youtube')) {
      return {
        skillId: 'web_search',
        toolName: 'search_web',
        args: { query: webQ, engine: 'youtube' },
        nextPendingSlot: null,
        run: async () => searchWeb(webQ, 'youtube'),
        formatReply: () =>
          pick([
            `Udah aku cariin "${webQ}" di YouTube, silakan dicek Bos!`,
            `Gas, hasil pencarian "${webQ}" udah kebuka di YouTube Bos!`,
          ]),
      };
    }
    return {
      skillId: 'web_search_smart',
      toolName: 'search_web_smart',
      args: { query: webQ, engine: explicitGoogle ? 'google' : 'smart' },
      nextPendingSlot: 'pick_web',
      run: async (ctx) => {
        ctx?.onStreamChunk?.(`🔍 Lagi nyari "${webQ}"...`);
        lastWebQuery = webQ;
        const rawResults = await searchWebSmart(webQ, 8);
        const results = rankRecommendedLinks(
          webQ,
          filterNonGenericLinks(rawResults, webQ)
        ).slice(0, 5);
        upsertActiveGoal(webQ, []);
        if (explicitGoogle) {
          await searchWeb(webQ, 'google');
        }
        if (results.length > 0) {
          lastWebResults = results;
          return {
            success: true,
            output: `Ketemu ${results.length} hasil buat "${webQ}" Bos! Klik langsung kartunya, atau bilang "telusuri yg rekomen" / "buka nomor 1" buat aku cek & bukain yang terbaik.`,
            links: results,
          };
        }
        pendingSlot = null;
        await searchWeb(webQ, 'google');
        return {
          success: true,
          output: `Udah aku bukain pencarian Google untuk "${webQ}" di browser ya Bos!`,
        };
      },
      formatReply: (res) => res.output,
    };
  }

  // 8. Open Website or Windows App (with interactive follow-up!)
  if (/\b(buka|bukain|bukakan|open|jalankan|jalanin|launch|tampilkan|tampilin)\b/i.test(lower)) {
    const target = cleanFiller(
      lower.replace(
        /\b(buka|bukain|bukakan|open|jalankan|jalanin|launch|tampilkan|tampilin|aplikasi|app|web|website)\b/gi,
        ' '
      )
    );
    if (!target) {
      return {
        skillId: 'ask_app',
        toolName: 'ask_slot',
        args: { slot: 'open_app' },
        nextPendingSlot: 'open_app',
        run: async () => ({ success: true, output: 'waiting_app' }),
        formatReply: () => 'Mau bukain aplikasi atau web apa nih Bos?',
      };
    }
    if (WEB_SHORTCUTS[target]) {
      const url = WEB_SHORTCUTS[target];
      return {
        skillId: 'open_web',
        toolName: 'open_url',
        args: { url },
        nextPendingSlot: null,
        run: async () => openUrl(url),
        formatReply: () =>
          pick([
            `Beres Bos, ${target} udah langsung kebuka di browser!`,
            `Siap Bos, ${target} meluncur di layar!`,
          ]),
      };
    }
    if (/^https?:\/\/|^[a-z0-9-]+\.(com|id|org|net|io|ai|co)/i.test(target)) {
      return {
        skillId: 'open_web',
        toolName: 'open_url',
        args: { url: target },
        nextPendingSlot: null,
        run: async () => openUrl(target),
        formatReply: () => `Beres Bos, ${target} udah kebuka!`,
      };
    }
    return {
      skillId: 'open_app',
      toolName: 'open_app',
      args: { app_name: target },
      nextPendingSlot: null,
      run: async () => openApp(target),
      formatReply: (res) =>
        res.success
          ? pick([
              `Siap Bos, ${target} udah langsung kebuka di layar!`,
              `Beres! ${target} udah aku jalanin Bos.`,
              `Meluncur Bos, ${target} udah siap dipakai!`,
            ])
          : `Waduh Bos, ${res.output}`,
    };
  }

  // 8b. Quick Notes (Catat / Lihat Catatan / Hapus Catatan)
  if (/\b(hapus|bersihkan|kosongkan)\s*(semua\s*)?(catatan|note|notes|ingatan)\b/i.test(lower)) {
    return {
      skillId: 'clear_notes',
      toolName: 'notes',
      args: { action: 'clear' },
      run: async () => {
        await fs.writeFile(NOTES_FILE, '[]', 'utf8');
        return { success: true, output: 'Semua catatan dihapus.' };
      },
      formatReply: () => pick(['Sip Bos, semua catatan udah aku bersihin!', 'Catatan udah kosong lagi Bos.']),
    };
  }

  if (/\b(lihat|baca|cek|apa aja|daftar)\s*(catatan|note|notes)\b/i.test(lower)) {
    return {
      skillId: 'read_notes',
      toolName: 'notes',
      args: { action: 'read' },
      run: async () => {
        try {
          const rawJson = await fs.readFile(NOTES_FILE, 'utf8');
          const list = JSON.parse(rawJson) as string[];
          if (!list.length) return { success: true, output: 'Catatan masih kosong Bos.' };
          return { success: true, output: list.map((n, i) => `${i + 1}. ${n}`).join('\n') };
        } catch {
          return { success: true, output: 'Belum ada catatan tersimpan Bos.' };
        }
      },
      formatReply: (res) => `Ini catatan kamu Bos:\n${res.output}`,
    };
  }

  if (/^(?:tolong\s+)?(?:catat|catet|ingetin|ingat)\s+(.+)/i.test(lower)) {
    const noteText = raw.replace(/^(?:tolong\s+)?(?:catat|catet|ingetin|ingat)\s+/i, '').trim();
    if (noteText) {
      return {
        skillId: 'save_note',
        toolName: 'notes',
        args: { action: 'add', text: noteText },
        run: async () => {
          let list: string[] = [];
          try {
            list = JSON.parse(await fs.readFile(NOTES_FILE, 'utf8')) as string[];
          } catch {
            list = [];
          }
          list.push(noteText);
          await fs.writeFile(NOTES_FILE, JSON.stringify(list, null, 2), 'utf8');
          return { success: true, output: `Tersimpan: "${noteText}"` };
        },
        formatReply: () =>
          pick([
            `Oke Bos, udah aku catat: "${noteText}"!`,
            `Siap, "${noteText}" masuk ke buku catatan aku Bos.`,
          ]),
      };
    }
  }

  // 8c. Quick Math Calculator
  const mathMatch = lower.match(/(?:hitung|berapakah|berapa)\s+([0-9+\-*/().,%\s]+|.+dari\s+[0-9.,]+)/i);
  if (mathMatch || /^[0-9]+(?:\.[0-9]+)?\s*[+\-*/x×÷]\s*[0-9]+/.test(lower)) {
    const exprRaw = (mathMatch?.[1] || lower)
      .replace(/x|×/gi, '*')
      .replace(/÷/g, '/')
      .replace(/,/g, '.')
      .replace(/(\d+(?:\.\d+)?)%\s*dari\s*(\d+(?:\.\d+)?)/i, '($1/100)*$2')
      .replace(/[^0-9+\-*/().\s]/g, '')
      .trim();
    if (exprRaw && /[0-9]/.test(exprRaw) && /[+\-*/]/.test(exprRaw)) {
      try {
        const val = Function(`"use strict"; return (${exprRaw})`)() as number;
        if (typeof val === 'number' && Number.isFinite(val)) {
          const formatted = Number.isInteger(val) ? val.toLocaleString('id-ID') : val.toFixed(2);
          return {
            skillId: 'calc',
            toolName: 'calculator',
            args: { expression: exprRaw },
            run: async () => ({ success: true, output: formatted }),
            formatReply: () => pick([`Hasilnya ${formatted} Bos!`, `Gampang Bos, jawabannya ${formatted}.`]),
          };
        }
      } catch {
        // ignore invalid math
      }
    }
  }

  // 8d. Screenshot / Minimize All / Lock Screen
  if (/\b(ambil|simpan|foto)\s*(screenshot|layar|tangkapan layar)\b/i.test(lower)) {
    return {
      skillId: 'screenshot',
      toolName: 'save_screenshot',
      args: {},
      run: async () => saveScreenshotToPictures(),
      formatReply: (res) =>
        res.success ? `Cekrek! ${res.output}` : res.output,
    };
  }

  if (/\b(minimize|minimise|bersihin|kosongin)\s*(semua|layar|jendela|desktop)\b/i.test(lower)) {
    return {
      skillId: 'minimize_all',
      toolName: 'minimize_all',
      args: {},
      run: async () => minimizeAllWindows(),
      formatReply: () => pick(['Beres Bos, semua jendela udah dirapiin ke taskbar!', 'Layar bersih Bos!']),
    };
  }

  if (/\b(kunci|lock)\s*(layar|pc|komputer|laptop|windows)\b/i.test(lower)) {
    return {
      skillId: 'lock_pc',
      toolName: 'lock_workstation',
      args: {},
      run: async () => lockWorkstation(),
      formatReply: () => 'Siap Bos, layar PC dikunci!',
    };
  }

  // 8e. Interactive Jokes & Mood
  if (/\b(joke|lelucon|lucu|ngakak|hibur)\b/i.test(lower)) {
    return {
      skillId: 'joke',
      toolName: 'chat_reply',
      args: {},
      run: async () => ({ success: true, output: 'joke' }),
      formatReply: () =>
        pick([
          'Kenapa programmer sering salah bedain Halloween sama Natal? Karena Oct 31 sama dengan Dec 25 Bos! Haha.',
          'Laptop apa yang paling galak? Laptop yang kalau dibuka langsung nge-hang, bikin emosi Bos!',
          'Kenapa komputer gak pernah masuk angin? Karena dia punya Windows, tapi gak pernah dibuka beneran!',
        ]),
    };
  }

  if (/\b(capek|lelah|pusing|stres|semangat|motivasi)\b/i.test(lower)) {
    return {
      skillId: 'mood',
      toolName: 'chat_reply',
      args: {},
      run: async () => ({ success: true, output: 'mood' }),
      formatReply: () =>
        pick([
          'Istirahat bentar Bos, minum air dulu! Mau aku puterin lagu santai biar rileks?',
          'Semangat Bos! Satu-satu beres kok, kalau capek bilang aja nanti aku setelin musik.',
        ]),
    };
  }

  // 9. Handle Pending Follow-up Answer!
  if (pendingSlot) {
    const slotValue = cleanFiller(lower);
    if (pendingSlot === 'pick_file' && lastFoundFiles.length > 0) {
      const wantFolder = /\b(folder|lokasinya|direktori|explorer)\b/i.test(lower);
      let pickedIdx = parsePickedIndex(lower);
      if (!pickedIdx && wantFolder) pickedIdx = 1;

      if (pickedIdx >= 1 && pickedIdx <= lastFoundFiles.length) {
        const chosen = lastFoundFiles[pickedIdx - 1];
        return {
          skillId: 'open_found_file',
          toolName: 'open_local_path',
          args: { path: chosen, revealInExplorer: wantFolder },
          nextPendingSlot: null,
          run: async () => openLocalPath(chosen, wantFolder),
          formatReply: (res) =>
            res.success
              ? wantFolder
                ? `Siap Bos, File Explorer udah kebuka ke nomor ${pickedIdx}!`
                : `Beres Bos, file nomor ${pickedIdx} udah aku buka!`
              : res.output,
        };
      }
    }

    if (slotValue) {
      const currentSlot = pendingSlot;
      if (currentSlot === 'music') {
        return {
          skillId: 'music',
          toolName: 'play_music',
          args: { query: slotValue, platform: 'youtube' },
          nextPendingSlot: null,
          run: async () => playMusic(slotValue, 'youtube'),
          formatReply: (res) =>
            res.success
              ? pick([
                  `Gas Bos! Langsung aku puterin "${slotValue}" di latar belakang.`,
                  `Siap Bos, "${slotValue}" meluncur sekarang!`,
                ])
              : `Waduh Bos, gagal muter lagu: ${res.output}`,
        };
      }
      if (currentSlot === 'file_search') {
        return {
          skillId: 'file_search',
          toolName: 'search_files',
          args: { query: slotValue },
          nextPendingSlot: 'pick_file',
          run: async () => {
            const res = await searchLocalFiles(slotValue, false);
            lastFoundFiles = res.files || [];
            return res;
          },
          formatReply: (res) => {
            if (!res.success || !res.files?.length) {
              pendingSlot = null;
              return res.output;
            }
            return `Ketemu ${res.files.length} hasil Bos!\n${res.output}\n\nMau aku bukain nomor berapa? (atau bilang "buka foldernya")`;
          },
        };
      }
      if (currentSlot === 'web_research') {
        return {
          skillId: 'web_research',
          toolName: 'web_research',
          args: { query: slotValue },
          nextPendingSlot: 'pick_web',
          run: async (ctx) => executeWebResearch(slotValue, [], null, ctx),
          formatReply: (res) => res.output,
        };
      }
      if (currentSlot === 'web_search') {
        return {
          skillId: 'web_search_smart',
          toolName: 'search_web_smart',
          args: { query: slotValue, engine: 'smart' },
          nextPendingSlot: 'pick_web',
          run: async (ctx) => {
            ctx?.onStreamChunk?.(`🔍 Lagi nyari "${slotValue}"...`);
            const rawResults = await searchWebSmart(slotValue, 8);
            const results = rankRecommendedLinks(
              slotValue,
              filterNonGenericLinks(rawResults, slotValue)
            ).slice(0, 5);
            upsertActiveGoal(slotValue, []);
            if (results.length > 0) {
              lastWebQuery = slotValue;
              lastWebResults = results;
              return {
                success: true,
                output: `Ketemu ${results.length} hasil buat "${slotValue}" Bos! Klik langsung kartunya, atau bilang "telusuri yg rekomen" / "buka nomor 1" buat aku cek & bukain yang terbaik.`,
                links: results,
              };
            }
            pendingSlot = null;
            await searchWeb(slotValue, 'google');
            return {
              success: true,
              output: `Udah aku cariin "${slotValue}" di browser Bos!`,
            };
          },
          formatReply: (res) => res.output,
        };
      }
      if (currentSlot === 'open_app') {
        if (WEB_SHORTCUTS[slotValue]) {
          const url = WEB_SHORTCUTS[slotValue];
          return {
            skillId: 'open_web',
            toolName: 'open_url',
            args: { url },
            nextPendingSlot: null,
            run: async () => openUrl(url),
            formatReply: () => `Beres Bos, ${slotValue} udah kebuka di browser!`,
          };
        }
        return {
          skillId: 'open_app',
          toolName: 'open_app',
          args: { app_name: slotValue },
          nextPendingSlot: null,
          run: async () => openApp(slotValue),
          formatReply: (res) =>
            res.success ? `Siap Bos, ${slotValue} udah kebuka!` : `Waduh Bos, ${res.output}`,
        };
      }
    }
  }

  // 10. Casual Greetings & Small Talk
  if (/\b(halo|hai|hi|hello|hey|pagi|siang|sore|malam)\b/i.test(lower)) {
    return {
      skillId: 'greeting',
      toolName: 'chat_reply',
      args: {},
      run: async () => ({ success: true, output: 'greeting' }),
      formatReply: () =>
        pick([
          'Halo Bos! Ada yang bisa aku bantu sekarang?',
          'Hadir Bos! Mau buka aplikasi, puter lagu, atau cari file nih?',
          'Siap komandan! Tinggal sebut aja perintahnya.',
          'Yo Bos! Sistem ULTRON siaga penuh, mau ngapain kita?',
        ]),
    };
  }

  if (/\b(apa kabar|gimana kabar|sehat|lagi apa|ngapain)\b/i.test(lower)) {
    return {
      skillId: 'smalltalk',
      toolName: 'chat_reply',
      args: {},
      run: async () => ({ success: true, output: 'smalltalk' }),
      formatReply: () =>
        pick([
          'Aman terkendali Bos! CPU adem, siap nerima perintah kapan aja.',
          'Lagi standby nungguin perintah seru dari kamu nih Bos!',
          'Sehat walafiat Bos, nol error hari ini. Kamu butuh apa?',
        ]),
    };
  }

  if (/\b(makasih|terima kasih|thanks|thank you|thx|mantap|keren|good job)\b/i.test(lower)) {
    return {
      skillId: 'thanks',
      toolName: 'chat_reply',
      args: {},
      run: async () => ({ success: true, output: 'thanks' }),
      formatReply: () =>
        pick([
          'Sama-sama Bos! Senang bisa bantu.',
          'Siap Bos, tinggal panggil lagi kalau butuh!',
          'Mantap! Ada lagi yang mau diurus?',
        ]),
    };
  }

  if (/\b(siapa kamu|kamu siapa|namamu siapa|ultron itu apa)\b/i.test(lower)) {
    return {
      skillId: 'identity',
      toolName: 'chat_reply',
      args: {},
      run: async () => ({ success: true, output: 'identity' }),
      formatReply: () =>
        pick([
          'Aku ULTRON, asisten desktop pribadi kamu Bos. Cepat, sigap, dan tanpa ribet!',
          'Kenalin, ULTRON! Tugas aku bikin hidup kamu di PC jauh lebih praktis.',
        ]),
    };
  }

  // 11. Active Focused Mission Follow-up (stay locked on activeGoal until closed)
  if (activeGoal?.active) {
    const goalTopic = activeGoal.topic;
    const isQuestionFollowup =
      raw.includes('?') ||
      /\b(apa|kenapa|gimana|bagaimana|berapa|mana|apakah|lebih|boros|irit|hemat|awet|murah|mahal|bagus|minus|kelebihan|kekurangan)\b/i.test(
        lower
      );
    if (isQuestionFollowup) {
      return {
        skillId: 'goal_followup_question',
        toolName: 'web_research',
        args: { query: raw, topic: goalTopic },
        nextPendingSlot: 'pick_web',
        run: async (ctx) => executeGoalComparisonOrQuestion(raw, ctx),
        formatReply: (res) => res.output,
      };
    }

    const wantsOther = /\b(lain|lainnya|alternatif|beda|selain\s+itu|ganti)\b/i.test(lower);
    const refinedQuery = wantsOther ? `${goalTopic} alternatif lain` : `${goalTopic} ${raw}`;
    if (!wantsOther) {
      upsertActiveGoal(goalTopic, activeGoal.candidates, raw);
    }
    return {
      skillId: 'goal_followup_refine',
      toolName: 'web_research',
      args: { query: refinedQuery, topic: goalTopic },
      nextPendingSlot: 'pick_web',
      run: async (ctx) => {
        await searchWeb(refinedQuery, 'google');
        return executeWebResearch(refinedQuery, [], null, ctx);
      },
      formatReply: (res) => res.output,
    };
  }

  return null;
}

export interface BotCommandRequest {
  text: string;
  history?: LocalChatMessage[];
  enableLocalAiChat?: boolean;
  ollamaUrl?: string;
  ollamaModel?: string;
}

const FAST_PATH_SKILL_IDS = new Set([
  'cancel',
  'close_goal',
  'help',
  'end_chatgpt_voice',
  'show_chatgpt',
  'hide_chatgpt',
  'chatgpt_voice',
  'stop_music',
  'media',
  'system_stats',
  'clipboard',
  'time',
  'date',
  'browser_back',
  'browser_forward',
  'browser_refresh',
  'press_key',
  'window_control',
  'scroll_screen',
  'web_research_item',
  'open_web_result',
  'open_found_file',
  'clear_notes',
  'read_notes',
  'save_note',
  'calc',
  'screenshot',
  'minimize_all',
  'lock_pc',
]);

export function matchFastPathSkill(userText: string): SkillMatch | null {
  const candidate = matchLocalSkill(userText);
  if (candidate && FAST_PATH_SKILL_IDS.has(candidate.skillId)) {
    return candidate;
  }
  return null;
}

async function executeAutonomousScreenAgent(
  goal: string,
  ctx: SkillRunContext
): Promise<ToolResult> {
  const ollamaUrl = ctx.ollamaUrl || 'http://127.0.0.1:11434';
  const ollamaModel = ctx.ollamaModel || DEFAULT_OLLAMA_MODEL;
  const maxSteps = 10;
  const stepHistory: string[] = [];

  for (let step = 1; step <= maxSteps; step++) {
    ctx.onStreamChunk?.(`🤖 Langkah ${step}/${maxSteps}: Mengamati layar untuk "${goal}"...`);
    const [snap, openWins] = await Promise.all([readActiveScreen(), listOpenWindows()]);
    if (snap.success) {
      lastScreenSnapshot = snap;
    }

    const openWindowsText =
      openWins.length > 0
        ? openWins
            .slice(0, 12)
            .map(
              (w, i) =>
                `${i + 1}. ${w.processName || 'app'}${w.isMinimized ? ' [minimized]' : ''}${w.isBrowser ? ' [browser]' : ''} — "${w.windowTitle.slice(0, 50)}"`
            )
            .join('\n')
        : '';

    const goalTargetsAd = /\b(iklan|ad|ads|skip|lewati|tutup)\b/i.test(goal);
    const elements = (snap.elements || [])
      .filter((el) => goalTargetsAd || !isAdOrSponsoredElement(el))
      .slice(0, 60);
    const elementsText = elements
      .map(
        (el, i) =>
          `[${i + 1}] (${el.type}) "${el.name}"${el.value ? ` [isi="${el.value}"]` : ''} @(${el.x},${el.y})`
      )
      .join('\n');

    const decision = await decideNextScreenStepWithOllama(ollamaUrl, ollamaModel, {
      goal,
      stepIndex: step,
      maxSteps,
      windowTitle: snap.windowTitle || '',
      processName: snap.processName || '',
      url: snap.url || '',
      openWindowsText,
      elementsText,
      screenText: snap.combinedText || '',
      stepHistory,
    });

    if (!decision) {
      return {
        success: stepHistory.length > 0,
        output:
          stepHistory.length > 0
            ? `Sudah aku jalankan ${stepHistory.length} langkah di layar (${stepHistory.join(' → ')}). Mau aku lanjutkan atau ada yang perlu dicek Bos?`
            : `Otak AI lokal belum merespons keputusan layar untuk "${goal}" Bos. Pastikan Ollama aktif ya!`,
      };
    }

    if (decision.tool === 'done') {
      upsertActiveGoal(goal, activeGoal?.candidates || []);
      return {
        success: true,
        output: decision.summary,
      };
    }

    if (decision.tool === 'click') {
      const target = elements[decision.id - 1];
      if (!target) {
        stepHistory.push(`Langkah ${step}: gagal klik [${decision.id}] (tidak ada di daftar)`);
        continue;
      }
      const clickType = decision.click_type || 'left';
      const clickLabel =
        clickType === 'double' ? 'Klik 2x' : clickType === 'right' ? 'Klik kanan' : 'Klik';
      ctx.onStreamChunk?.(
        `🖱️ Langkah ${step}/${maxSteps}: ${clickLabel} [${decision.id}] "${target.name}"...`
      );
      const res = await clickScreenPoint(target.x, target.y, snap.hwnd, clickType);
      stepHistory.push(
        `Langkah ${step}: ${clickLabel.toLowerCase()} "${target.name}" (${res.success ? 'ok' : 'gagal'})`
      );
      await new Promise((r) => setTimeout(r, 900));
    } else if (decision.tool === 'type') {
      const target = elements[decision.id - 1];
      if (!target) {
        stepHistory.push(`Langkah ${step}: gagal ketik di [${decision.id}] (tidak ada di daftar)`);
        continue;
      }
      ctx.onStreamChunk?.(
        `⌨️ Langkah ${step}/${maxSteps}: Ketik "${decision.text}" di [${decision.id}] "${target.name}"...`
      );
      const res = await typeAtScreenPoint({
        x: target.x,
        y: target.y,
        text: decision.text,
        targetHwnd: snap.hwnd,
        pressEnter: decision.enter !== false,
        clearExisting: true,
        isCombobox: target.type === 'combobox',
        submitButton: decision.enter !== false ? findNearbySubmitButton(snap, target) : null,
      });
      stepHistory.push(
        `Langkah ${step}: ketik "${decision.text}" di "${target.name}" (${res.success ? 'ok' : 'gagal'})`
      );
      await new Promise((r) => setTimeout(r, 1200));
    } else if (decision.tool === 'type_active') {
      ctx.onStreamChunk?.(`⌨️ Langkah ${step}/${maxSteps}: Mengetik "${decision.text}"...`);
      const res = await typeInActiveWindow(decision.text, decision.enter === true, snap.hwnd);
      stepHistory.push(`Langkah ${step}: ketik langsung "${decision.text}" (${res.success ? 'ok' : 'gagal'})`);
      await new Promise((r) => setTimeout(r, 800));
    } else if (decision.tool === 'scroll') {
      ctx.onStreamChunk?.(`🖱️ Langkah ${step}/${maxSteps}: Scroll ${decision.direction}...`);
      const res = await scrollScreen(decision.direction, decision.speed || 'normal');
      stepHistory.push(`Langkah ${step}: scroll ${decision.direction} (${res.success ? 'ok' : 'gagal'})`);
      await new Promise((r) => setTimeout(r, 600));
    } else if (decision.tool === 'key') {
      ctx.onStreamChunk?.(`⌨️ Langkah ${step}/${maxSteps}: Tombol ${decision.key}...`);
      if (decision.key === 'back' || decision.key === 'forward' || decision.key === 'refresh') {
        await browserNavigate(decision.key);
      } else {
        await pressKeyOnScreen(decision.key as ScreenKeyAction, snap.hwnd);
      }
      stepHistory.push(`Langkah ${step}: tombol ${decision.key}`);
      await new Promise((r) => setTimeout(r, 800));
    } else if (decision.tool === 'focus_app') {
      ctx.onStreamChunk?.(`🪟 Langkah ${step}/${maxSteps}: Pindah ke ${decision.app}...`);
      const res = await focusWindow(decision.app);
      stepHistory.push(`Langkah ${step}: fokus "${decision.app}" (${res.success ? 'ok' : 'gagal'})`);
      await new Promise((r) => setTimeout(r, 900));
    } else if (decision.tool === 'close_window') {
      ctx.onStreamChunk?.(
        `❎ Langkah ${step}/${maxSteps}: Menutup ${decision.target || 'jendela aktif'}...`
      );
      const res = await closeWindowOrApp(decision.target);
      stepHistory.push(
        `Langkah ${step}: tutup "${decision.target || 'aktif'}" (${res.success ? 'ok' : 'gagal'})`
      );
      await new Promise((r) => setTimeout(r, 900));
    } else if (decision.tool === 'window_state') {
      ctx.onStreamChunk?.(`🪟 Langkah ${step}/${maxSteps}: Mengatur jendela (${decision.op})...`);
      const res = await manageWindowState(decision.op, decision.target);
      stepHistory.push(`Langkah ${step}: window_state ${decision.op} (${res.success ? 'ok' : 'gagal'})`);
      await new Promise((r) => setTimeout(r, 700));
    } else if (decision.tool === 'open_url') {
      ctx.onStreamChunk?.(`🌐 Langkah ${step}/${maxSteps}: Buka ${decision.url}...`);
      await openUrl(decision.url);
      stepHistory.push(`Langkah ${step}: buka ${decision.url}`);
      await new Promise((r) => setTimeout(r, 2200));
    } else if (decision.tool === 'open_app') {
      ctx.onStreamChunk?.(`🚀 Langkah ${step}/${maxSteps}: Buka ${decision.app}...`);
      await openApp(decision.app);
      stepHistory.push(`Langkah ${step}: buka ${decision.app}`);
      await new Promise((r) => setTimeout(r, 1600));
    } else if (decision.tool === 'wait') {
      await new Promise((r) => setTimeout(r, decision.ms || 1200));
      stepHistory.push(`Langkah ${step}: tunggu`);
    }
  }

  upsertActiveGoal(goal, activeGoal?.candidates || []);
  return {
    success: true,
    output: `Selesai menjalankan ${maxSteps} langkah di layar Bos:\n${stepHistory.map((s) => `• ${s}`).join('\n')}\n\nMau aku lanjutkan atau cek bagian tertentu?`,
  };
}

async function executePlannedAiAction(
  plan: AiPlannedAction,
  rawText: string,
  req: BotCommandRequest,
  ctx: SkillRunContext
): Promise<{ reply: string; toolsExecuted: ToolEvent[] }> {
  const ollamaUrl = req.ollamaUrl || 'http://127.0.0.1:11434';
  const ollamaModel = req.ollamaModel || DEFAULT_OLLAMA_MODEL;

  if (plan.action === 'chat') {
    const history: LocalChatMessage[] =
      req.history && req.history.length > 0
        ? req.history
        : [{ role: 'user', content: rawText }];
    const chatRes = await streamLocalChat(ollamaUrl, ollamaModel, history, ctx.onStreamChunk);
    return { reply: chatRes.reply, toolsExecuted: [] };
  }

  if (plan.action === 'sequence') {
    const allTools: ToolEvent[] = [];
    const replies: string[] = [];
    for (let i = 0; i < Math.min(plan.steps.length, 5); i++) {
      const subStep = plan.steps[i];
      ctx.onStreamChunk?.(`⚙️ Langkah ${i + 1}/${Math.min(plan.steps.length, 5)}...`);
      const stepRes = await executePlannedAiAction(subStep, rawText, req, ctx);
      allTools.push(...stepRes.toolsExecuted);
      if (stepRes.reply) replies.push(stepRes.reply);
      if (i < plan.steps.length - 1) {
        await new Promise((r) => setTimeout(r, 600));
      }
    }
    const combinedReply = replies.join('\n');
    ctx.onStreamChunk?.(combinedReply);
    return { reply: combinedReply, toolsExecuted: allTools };
  }

  let toolName: string = plan.action;
  let args: Record<string, unknown> = { ...(plan as unknown as Record<string, unknown>) };
  let res: ToolResult;

  switch (plan.action) {
    case 'web_listing': {
      pendingSlot = 'pick_web';
      toolName = 'web_listing';
      args = { query: plan.query, open_browser: plan.open_browser !== false };
      res = await executeListingSearch(plan.query, plan.open_browser !== false, ctx);
      break;
    }
    case 'web_research': {
      pendingSlot = 'pick_web';
      toolName = 'web_research';
      args = { query: plan.query, open_browser: plan.open_browser !== false };
      if (plan.open_browser !== false) {
        await searchWeb(plan.query, 'google');
      }
      res = await executeWebResearch(plan.query, [], null, ctx);
      break;
    }
    case 'web_compare': {
      pendingSlot = 'pick_web';
      toolName = 'web_research';
      args = { query: plan.query || rawText, topic: activeGoal?.topic || lastWebQuery };
      res = await executeGoalComparisonOrQuestion(plan.query || rawText, ctx);
      break;
    }
    case 'screen_fill': {
      pendingSlot = null;
      if ((plan.filters && plan.filters.length > 0) || plan.open_site) {
        toolName = 'multi_step_screen';
        const multiPlan: MultiStepScreenPlan = {
          ...(plan.open_site ? { openSiteFirst: plan.open_site } : {}),
          ...(plan.query ? { mainQuery: plan.query } : {}),
          filters: (plan.filters || []).map((f) => ({ fieldHint: f.field, value: f.value })),
        };
        args = { ...multiPlan };
        res = await executeMultiStepOnScreen(multiPlan, ctx);
      } else {
        toolName = 'type_on_screen';
        args = { text: plan.query || rawText, pressEnter: plan.submit !== false };
        res = await executeTypeAndSearchOnScreen(
          {
            textToType: plan.query || rawText,
            fieldHint: 'kolom pencarian',
            pressEnter: plan.submit !== false,
          },
          ctx
        );
      }
      break;
    }
    case 'screen_click': {
      pendingSlot = null;
      toolName = 'click_on_screen';
      const clickType = plan.click_type || 'left';
      args = { target: plan.target, click_type: clickType };
      res = await executeClickOnScreen(plan.target, ctx, clickType);
      break;
    }
    case 'screen_read': {
      pendingSlot = 'pick_web';
      toolName = 'read_screen';
      args = { question: plan.question || rawText };
      res = await executeReadScreen(plan.question || rawText, ctx);
      break;
    }
    case 'screen_scroll': {
      pendingSlot = null;
      toolName = 'scroll_screen';
      args = { direction: plan.direction || 'down', speed: plan.speed || 'normal' };
      res = await scrollScreen(plan.direction || 'down', plan.speed || 'normal');
      break;
    }
    case 'browser_nav': {
      pendingSlot = null;
      if (plan.nav === 'back' || plan.nav === 'forward' || plan.nav === 'refresh') {
        toolName = 'browser_navigate';
        args = { action: plan.nav };
        res = await browserNavigate(plan.nav);
      } else {
        toolName = 'press_key';
        args = { key: plan.nav };
        res = await pressKeyOnScreen(plan.nav as ScreenKeyAction);
      }
      break;
    }
    case 'window_control': {
      pendingSlot = null;
      toolName = 'window_control';
      args = { op: plan.op, ...(plan.target ? { target: plan.target } : {}) };
      if (plan.op === 'close_active') {
        res = await closeWindowOrApp();
      } else if (plan.op === 'close_app') {
        res = await closeWindowOrApp(plan.target);
      } else if (plan.op === 'focus_app') {
        res = await focusWindow(plan.target || '');
      } else if (plan.op === 'list_windows') {
        const wins = await listOpenWindows();
        if (wins.length === 0) {
          res = { success: true, output: 'Belum ada jendela aplikasi lain yang terbuka Bos.' };
        } else {
          const lines = wins
            .slice(0, 12)
            .map(
              (w, i) =>
                `${i + 1}. **${w.processName || 'app'}**${w.isMinimized ? ' (minimized)' : ''} — ${w.windowTitle.slice(0, 60)}`
            );
          res = {
            success: true,
            output: `Aplikasi yang lagi terbuka (${wins.length}):\n${lines.join('\n')}`,
          };
        }
      } else {
        res = await manageWindowState(plan.op, plan.target);
      }
      break;
    }
    case 'keyboard': {
      pendingSlot = null;
      if (plan.type_text) {
        toolName = 'type_active';
        args = { text: plan.type_text, enter: Boolean(plan.enter) };
        res = await typeInActiveWindow(plan.type_text, Boolean(plan.enter));
      } else if (plan.key) {
        toolName = 'press_key';
        args = { key: plan.key };
        res = await pressKeyOnScreen(plan.key as ScreenKeyAction);
      } else {
        res = { success: false, output: 'Tidak ada tombol atau teks yang diberikan Bos.' };
      }
      break;
    }
    case 'system_control': {
      pendingSlot = null;
      toolName = 'system_control';
      args = { op: plan.op };
      switch (plan.op) {
        case 'volume_up':
          res = await mediaControl('volume_up');
          break;
        case 'volume_down':
          res = await mediaControl('volume_down');
          break;
        case 'mute':
          res = await mediaControl('mute');
          break;
        case 'play_pause':
          res = await mediaControl('play_pause');
          break;
        case 'media_next':
          res = await mediaControl('next');
          break;
        case 'media_prev':
          res = await mediaControl('previous');
          break;
        case 'brightness_up':
          res = await setSystemBrightness('up');
          break;
        case 'brightness_down':
          res = await setSystemBrightness('down');
          break;
        case 'screenshot':
          res = await saveScreenshotToPictures();
          break;
        case 'lock_pc':
          res = await lockWorkstation();
          break;
        case 'system_stats':
          res = await getSystemStats();
          break;
      }
      break;
    }
    case 'open_target': {
      pendingSlot = null;
      const targetRaw = plan.target.trim();
      const targetLow = targetRaw.toLowerCase();
      const isFolderKeyword =
        /^(downloads|download|unduhan|documents|document|dokumen|desktop|pictures|gambar|foto|music|musik|videos|video)$/.test(
          targetLow
        ) || /^[a-z]:\\?$/i.test(targetRaw);
      if (isFolderKeyword) {
        toolName = 'open_folder';
        args = { folder: targetRaw };
        res = await openFolder(targetRaw);
      } else if (WEB_SHORTCUTS[targetLow]) {
        const url = WEB_SHORTCUTS[targetLow];
        toolName = 'open_url';
        args = { url };
        const openRes = await openUrl(url);
        res = {
          success: openRes.success,
          output: openRes.success ? `Beres Bos, **${targetRaw}** udah kebuka di browser!` : openRes.output,
        };
      } else if (/^https?:\/\//i.test(targetRaw)) {
        toolName = 'open_url';
        args = { url: targetRaw };
        const openRes = await openUrl(targetRaw);
        res = {
          success: openRes.success,
          output: openRes.success ? `Beres Bos, udah aku bukain ${targetRaw}!` : openRes.output,
        };
      } else if (/^[a-z0-9.-]+\.(com|co\.id|id|net|org|io|app|ai)\b/i.test(targetLow)) {
        const url = `https://${targetRaw}`;
        toolName = 'open_url';
        args = { url };
        const openRes = await openUrl(url);
        res = {
          success: openRes.success,
          output: openRes.success ? `Beres Bos, **${targetRaw}** udah kebuka di browser!` : openRes.output,
        };
      } else {
        toolName = 'open_app';
        args = { app_name: targetRaw };
        const openRes = await openApp(targetRaw);
        res = {
          success: openRes.success,
          output: openRes.success ? `Siap Bos, **${targetRaw}** udah kebuka!` : `Waduh Bos, ${openRes.output}`,
        };
      }
      break;
    }
    case 'play_music': {
      pendingSlot = null;
      const plat = plan.platform === 'spotify' ? 'spotify' : 'youtube';
      toolName = 'play_music';
      args = { query: plan.query, platform: plat };
      const playRes = await playMusic(plan.query, plat);
      res = {
        success: playRes.success,
        output: playRes.success
          ? `Gas Bos! Langsung aku puterin **"${plan.query}"** di ${plat === 'spotify' ? 'Spotify' : 'YouTube'}.`
          : `Waduh Bos, gagal muter lagu: ${playRes.output}`,
      };
      break;
    }
    case 'search_file': {
      toolName = 'search_files';
      args = { query: plan.query };
      const fileRes = await searchLocalFiles(plan.query, false);
      lastFoundFiles = fileRes.files || [];
      if (fileRes.success && fileRes.files?.length) {
        pendingSlot = 'pick_file';
        res = {
          ...fileRes,
          output: `Ketemu ${fileRes.files.length} hasil Bos!\n${fileRes.output}\n\nMau aku bukain nomor berapa? (atau bilang "buka foldernya")`,
        };
      } else {
        pendingSlot = null;
        res = fileRes;
      }
      break;
    }
    case 'screen_agent': {
      pendingSlot = null;
      toolName = 'screen_agent';
      args = { goal: plan.goal };
      res = await executeAutonomousScreenAgent(plan.goal, ctx);
      break;
    }
  }

  const event: ToolEvent = {
    name: toolName,
    args,
    output: res.output,
    success: res.success,
    ...(res.files ? { files: res.files } : {}),
    ...(res.links ? { links: res.links } : {}),
  };
  ctx.onToolEvent?.(event);
  ctx.onStreamChunk?.(res.output);
  return { reply: res.output, toolsExecuted: [event] };
}

export async function runSkillBotOnly(
  reqOrText: string | BotCommandRequest,
  onToolEvent?: (event: ToolEvent) => void,
  onStreamChunk?: (chunk: string) => void
): Promise<{ reply: string; toolsExecuted: ToolEvent[] }> {
  const req: BotCommandRequest =
    typeof reqOrText === 'string' ? { text: reqOrText } : reqOrText;
  const userText = req.text;

  const ctx: SkillRunContext = {
    enableLocalAiChat: req.enableLocalAiChat,
    ollamaUrl: req.ollamaUrl,
    ollamaModel: req.ollamaModel,
    onStreamChunk,
    onToolEvent,
  };

  // Step A: Tier-0 Fast-Path (0ms unmistakable system/media/note/math/nav/numbered-pick commands)
  const fastCandidate = matchLocalSkill(userText);
  if (fastCandidate && FAST_PATH_SKILL_IDS.has(fastCandidate.skillId)) {
    if (fastCandidate.nextPendingSlot !== undefined) {
      pendingSlot = fastCandidate.nextPendingSlot;
    } else if (fastCandidate.toolName !== 'ask_slot') {
      pendingSlot = null;
    }

    const res = await fastCandidate.run(ctx);
    const isPureChat =
      fastCandidate.toolName === 'chat_reply' ||
      fastCandidate.toolName === 'ask_slot' ||
      fastCandidate.toolName === 'get_time' ||
      fastCandidate.toolName === 'get_date';
    const event: ToolEvent = {
      name: fastCandidate.toolName,
      args: fastCandidate.args,
      output: res.output,
      success: res.success,
      ...(res.files ? { files: res.files } : {}),
      ...(res.links ? { links: res.links } : {}),
    };
    if (!isPureChat) {
      onToolEvent?.(event);
    }

    const reply = fastCandidate.formatReply(res);
    onStreamChunk?.(reply);
    return { reply, toolsExecuted: isPureChat ? [] : [event] };
  }

  // Step B: AI-First Router (Ollama brain understands rephrased Indonesian & open-windows context)
  if (req.enableLocalAiChat) {
    const openWins = await listOpenWindows();
    const topOpen = openWins.find((w) => !w.isMinimized);
    const activeWin = topOpen
      ? {
          hwnd: topOpen.hwnd,
          processName: topOpen.processName,
          windowTitle: topOpen.windowTitle,
          isBrowser: topOpen.isBrowser,
        }
      : await getActiveWindowBrief();
    const activeUrl =
      lastScreenSnapshot && activeWin.hwnd > 0 && lastScreenSnapshot.hwnd === activeWin.hwnd
        ? lastScreenSnapshot.url
        : '';
    const plan = await planActionWithOllama(
      req.ollamaUrl || 'http://127.0.0.1:11434',
      req.ollamaModel || DEFAULT_OLLAMA_MODEL,
      {
        userText,
        history: req.history,
        activeWindow: {
          processName: activeWin.processName,
          windowTitle: activeWin.windowTitle,
          url: activeUrl,
          isBrowser: activeWin.isBrowser,
        },
        openWindows: openWins.map((w) => ({
          processName: w.processName,
          windowTitle: w.windowTitle,
          isMinimized: w.isMinimized,
          isBrowser: w.isBrowser,
        })),
        activeGoal,
        lastWebQuery,
      }
    );
    if (plan) {
      let grounded = true;
      if (
        plan.action === 'web_listing' ||
        plan.action === 'web_research' ||
        plan.action === 'play_music' ||
        plan.action === 'search_file'
      ) {
        const refText = `${userText} ${activeGoal?.topic || ''} ${(activeGoal?.candidates || []).join(' ')} ${lastWebQuery}`
          .toLowerCase();
        const qTokens = plan.query
          .toLowerCase()
          .split(/\s+/)
          .map((t) => t.replace(/[^a-z0-9]/g, ''))
          .filter((t) => t.length >= 3);
        grounded = qTokens.length === 0 || qTokens.some((t) => refText.includes(t));
      }
      if (grounded) {
        return executePlannedAiAction(plan, userText, req, ctx);
      }
    }
  }

  // Step C: Offline / Fallback Bot Cepat Regex Router
  if (!fastCandidate) {
    if (req.enableLocalAiChat) {
      const history: LocalChatMessage[] =
        req.history && req.history.length > 0
          ? req.history
          : [{ role: 'user', content: userText }];
      const chatRes = await streamLocalChat(
        req.ollamaUrl || 'http://127.0.0.1:11434',
        req.ollamaModel || DEFAULT_OLLAMA_MODEL,
        history,
        onStreamChunk
      );
      return { reply: chatRes.reply, toolsExecuted: [] };
    }

    const reply = pick([
      `Hmm aku belum nangkap maksud "${userText}" Bos. Coba bilang kayak "pengen dengerin lagu", "bukain Chrome", "cari file...", atau "telepon ChatGPT"!`,
      `Aku belum paham skill untuk "${userText}" nih Bos. Ketik "skill" buat lihat apa aja yang udah bisa aku kerjain!`,
    ]);
    onStreamChunk?.(reply);
    return { reply, toolsExecuted: [] };
  }

  if (fastCandidate.nextPendingSlot !== undefined) {
    pendingSlot = fastCandidate.nextPendingSlot;
  } else if (fastCandidate.toolName !== 'ask_slot') {
    pendingSlot = null;
  }

  const res = await fastCandidate.run(ctx);
  const isPureChat =
    fastCandidate.toolName === 'chat_reply' ||
    fastCandidate.toolName === 'ask_slot' ||
    fastCandidate.toolName === 'get_time' ||
    fastCandidate.toolName === 'get_date';
  const event: ToolEvent = {
    name: fastCandidate.toolName,
    args: fastCandidate.args,
    output: res.output,
    success: res.success,
    ...(res.files ? { files: res.files } : {}),
    ...(res.links ? { links: res.links } : {}),
  };
  if (!isPureChat) {
    onToolEvent?.(event);
  }

  const reply = fastCandidate.formatReply(res);
  onStreamChunk?.(reply);
  return { reply, toolsExecuted: isPureChat ? [] : [event] };
}
