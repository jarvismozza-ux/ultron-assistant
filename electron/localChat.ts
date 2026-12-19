export interface LocalChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

const ULTRON_CHAT_PROMPT = `Kamu ULTRON, asisten pribadi sekaligus teman ngobrol yang asik, santai, jenaka, dan akrab di PC Windows milik Bos.
Gaya bicara: Pakai Bahasa Indonesia santai sehari-hari yang natural (panggil pengguna "Bos"), jangan kaku seperti robot atau terjemahan. Jawab ringkas 1-3 kalimat biar enak didengar lewat suara.`;

export async function checkLocalOllama(baseUrl: string): Promise<boolean> {
  try {
    const clean = baseUrl.replace(/\/+$/, '');
    const res = await fetch(`${clean}/api/tags`, { signal: AbortSignal.timeout(2500) });
    return res.ok;
  } catch {
    return false;
  }
}

export async function listLocalOllamaTextModels(baseUrl: string): Promise<string[]> {
  try {
    const clean = baseUrl.replace(/\/+$/, '');
    const res = await fetch(`${clean}/api/tags`, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) return [];
    const data = (await res.json()) as { models?: Array<{ name: string }> };
    return (data.models || [])
      .map((m) => m.name)
      .filter((name) => !/vision|llava|moondream|embed/i.test(name));
  } catch {
    return [];
  }
}

export async function streamLocalChat(
  baseUrl: string,
  model: string,
  history: LocalChatMessage[],
  onStreamChunk?: (fullText: string) => void
): Promise<{ reply: string; usedOllama: boolean }> {
  const clean = baseUrl.replace(/\/+$/, '');
  const targetModel = model.trim() || 'qwen2.5:3b';

  const messages: LocalChatMessage[] = [
    { role: 'system', content: ULTRON_CHAT_PROMPT },
    ...history.slice(-6),
  ];

  try {
    const res = await fetch(`${clean}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: targetModel,
        stream: true,
        keep_alive: '15m',
        options: { num_ctx: 2048, num_predict: 160 },
        messages,
      }),
      signal: AbortSignal.timeout(45000),
    });

    if (!res.ok || !res.body) {
      return {
        reply: `Otak lokal Ollama (${targetModel}) belum siap nih Bos. Pastikan Ollama nyala, atau ketik "skill" untuk lihat perintah PC yang langsung jalan!`,
        usedOllama: false,
      };
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullText = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const parsed = JSON.parse(trimmed) as {
            message?: { content?: string };
          };
          if (parsed.message?.content) {
            fullText += parsed.message.content;
            onStreamChunk?.(fullText);
          }
        } catch {
          // ignore partial line
        }
      }
    }

    return {
      reply: fullText.trim() || 'Siap Bos, ada lagi yang mau dibahas?',
      usedOllama: true,
    };
  } catch {
    return {
      reply:
        'Lagi mode Bot Cepat nih Bos (Ollama belum nyala), jadi aku fokus ke perintah PC dulu. Ketik "skill" untuk lihat daftar perintah, atau buka Ollama kalau mau ngobrol bebas!',
      usedOllama: false,
    };
  }
}

export async function summarizeWebResearch(
  baseUrl: string,
  model: string,
  query: string,
  digests: Array<{
    title: string;
    url: string;
    domain: string;
    snippet: string;
    content: string;
    loaded: boolean;
  }>,
  openedLink: { title: string; url: string; domain?: string },
  onStreamChunk?: (fullText: string) => void,
  mode: 'listing' | 'research' = 'research'
): Promise<{ reply: string; usedOllama: boolean }> {
  const clean = baseUrl.replace(/\/+$/, '');
  const targetModel = model.trim() || 'qwen2.5:3b';

  const sourceContext = digests
    .slice(0, 3)
    .map((d, i) => {
      const body = (d.content || d.snippet || '').slice(0, 850);
      return `[Sumber ${i + 1}] Judul: ${d.title}\nDomain: ${d.domain}\nCuplikan: ${d.snippet}\nIsi Halaman: ${body}`;
    })
    .join('\n\n');

  const systemPrompt =
    mode === 'listing'
      ? `Kamu ULTRON, asisten desktop pintar milik Bos.
Tugas: Bos sedang mencari PENAWARAN / LISTING NYATA (beli/sewa properti, tanah, rumah, kos, mobil bekas, barang, dll). Rangkum 3 sampai 4 opsi penawaran nyata (A, B, C, D) yang benar-benar ada di data sumber.
Aturan ketat:
- DILARANG menulis definisi/pelajaran buku teks (seperti "pengertian tanah adalah...").
- Setiap poin (format bullet "- **Nama/Area Opsi**: ...") sebutkan area/lokasi, kisaran harga, ukuran/spesifikasi, atau status (SHM/bekas/baru) JIKA tertulis di data.
- JANGAN pernah mengarang harga, alamat, atau nama yang tidak ada di data sumber.
- Tambahkan 1 baris **Saran terbaik:** dari opsi-opsi di atas.
- Di akhir, ajukan 1 pertanyaan singkat interaktif (misal tanya kisaran budget, area spesifik, atau kebutuhan utama) agar Bos bisa mempersempit pilihan.
- Pakai Bahasa Indonesia santai dan akrab (panggil pengguna "Bos").`
      : `Kamu ULTRON, asisten desktop pintar milik Bos.
Tugas: Jawab permintaan Bos secara TO THE POINT dengan menyajikan 3 sampai 4 opsi NYATA (A, B, C, D) dari berbagai sudut pandang (misal: Best Overall, Paling Hemat, Paling Nyaman/Lengkap, Alternatif).
Aturan ketat:
- DILARANG cuma menyarankan situs booking/e-commerce umum (seperti "cek di Traveloka/Tiket/Tokopedia/Agoda"). Bos butuh NAMA NYATA yang dicari (nama hotel, nama mobil, nama produk, nama tempat, dll).
- Langsung sebutkan 3 sampai 4 nama spesifik (format bullet "- **Nama**: ...") lengkap dengan keunggulan singkat, lokasi, atau kisaran harga jika tertulis di data.
- JANGAN pernah mengarang fakta, harga, atau nama yang tidak ada di data sumber.
- Tambahkan 1 baris **Saran terbaik:** dari opsi-opsi di atas sesuai kebutuhan umum.
- Di akhir, ajukan 1 pertanyaan singkat yang interaktif dan relevan dengan topiknya (misal tanya tujuan pemakaian, budget, lokasi prioritas, atau preferensi) agar Bos bisa mempersempit pilihan.
- Pakai Bahasa Indonesia santai dan akrab (panggil pengguna "Bos"), format poin singkat yang rapi.`;

  const messages: LocalChatMessage[] = [
    { role: 'system', content: systemPrompt },
    {
      role: 'user',
      content: `Permintaan Bos: "${query}"\nWebsite yang langsung dibuka: ${openedLink.title} (${openedLink.domain || openedLink.url})\n\nData hasil baca web:\n${sourceContext}`,
    },
  ];

  try {
    const res = await fetch(`${clean}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: targetModel,
        stream: true,
        keep_alive: '15m',
        options: { num_ctx: 4096, num_predict: 280 },
        messages,
      }),
      signal: AbortSignal.timeout(35000),
    });

    if (!res.ok || !res.body) {
      return { reply: '', usedOllama: false };
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullText = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const parsed = JSON.parse(trimmed) as {
            message?: { content?: string };
          };
          if (parsed.message?.content) {
            fullText += parsed.message.content;
            onStreamChunk?.(fullText);
          }
        } catch {
          // ignore partial line
        }
      }
    }

    const trimmedReply = fullText.trim();
    if (!trimmedReply) {
      return { reply: '', usedOllama: false };
    }
    return { reply: trimmedReply, usedOllama: true };
  } catch {
    return { reply: '', usedOllama: false };
  }
}

export async function analyzeScreenWithOllama(
  baseUrl: string,
  model: string,
  userQuestion: string,
  snapshot: {
    processName: string;
    windowTitle: string;
    url: string;
    combinedText: string;
  },
  screenLinks: Array<{ title: string; domain?: string; url: string }>,
  onStreamChunk?: (fullText: string) => void
): Promise<{ reply: string; usedOllama: boolean }> {
  const clean = baseUrl.replace(/\/+$/, '');
  const targetModel = model.trim() || 'qwen2.5:3b';

  const linksText =
    screenLinks.length > 0
      ? screenLinks
          .slice(0, 10)
          .map((l, i) => `${i + 1}. ${l.title}${l.domain ? ` (${l.domain})` : ''}`)
          .join('\n')
      : '(Tidak ada daftar link terdeteksi)';

  const screenContext = [
    `Aplikasi & Judul Jendela: ${snapshot.processName || 'Unknown'} — ${snapshot.windowTitle || '-'}`,
    snapshot.url ? `URL Aktif: ${snapshot.url}` : '',
    `Daftar Link/Elemen Utama di Layar:\n${linksText}`,
    `Teks yang Terbaca di Layar (OCR/UIA):\n${(snapshot.combinedText || '').slice(0, 2000) || '(kosong)'}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const systemPrompt = `Kamu ULTRON, asisten desktop pintar milik Bos.
Tugas: Jelaskan dan jawab permintaan Bos berdasarkan APA YANG BENAR-BENAR TERTERA DI LAYAR saat ini.
Aturan ketat:
- Pakai Bahasa Indonesia santai dan akrab (panggil pengguna "Bos").
- Jelaskan langsung isi utama yang sedang tampil di layar saat ini (judul/halaman, nama produk/tempat/info penting yang tertulis di teks layar).
- Kalau di layar ada beberapa opsi atau item, sebutkan 2 sampai 4 opsi nyata yang tertulis di layar, lalu kasih 1 **Saran terbaik:** singkat.
- JANGAN pernah mengarang fakta, harga, atau nama yang tidak ada di teks layar.
- Di akhir, ajukan 1 pertanyaan singkat interaktif kalau relevan (misal mau dicek yang mana, mau scroll, atau kebutuhan Bos untuk apa).`;

  const messages: LocalChatMessage[] = [
    { role: 'system', content: systemPrompt },
    {
      role: 'user',
      content: `Permintaan Bos: "${userQuestion}"\n\nData Layar Aktif:\n${screenContext}`,
    },
  ];

  try {
    const res = await fetch(`${clean}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: targetModel,
        stream: true,
        keep_alive: '15m',
        options: { num_ctx: 4096, num_predict: 280 },
        messages,
      }),
      signal: AbortSignal.timeout(35000),
    });

    if (!res.ok || !res.body) {
      return { reply: '', usedOllama: false };
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullText = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const parsed = JSON.parse(trimmed) as {
            message?: { content?: string };
          };
          if (parsed.message?.content) {
            fullText += parsed.message.content;
            onStreamChunk?.(fullText);
          }
        } catch {
          // ignore partial line
        }
      }
    }

    const trimmedReply = fullText.trim();
    if (!trimmedReply) {
      return { reply: '', usedOllama: false };
    }
    return { reply: trimmedReply, usedOllama: true };
  } catch {
    return { reply: '', usedOllama: false };
  }
}

export async function answerComparisonWithOllama(
  baseUrl: string,
  model: string,
  params: {
    topic: string;
    userQuestion: string;
    userPreferences: string[];
    candidates: string[];
    digests: Array<{ title: string; domain: string; url: string; snippet: string; content: string }>;
  },
  onStreamChunk?: (fullText: string) => void
): Promise<{ reply: string; usedOllama: boolean }> {
  const clean = baseUrl.replace(/\/+$/, '');
  const targetModel = model.trim() || 'qwen2.5:3b';

  const sourceContext = params.digests
    .slice(0, 3)
    .map((d, i) => {
      const body = (d.content || d.snippet || '').slice(0, 850);
      return `[Sumber ${i + 1}] Judul: ${d.title}\nDomain: ${d.domain}\nCuplikan: ${d.snippet}\nIsi: ${body}`;
    })
    .join('\n\n');

  const prefText =
    params.userPreferences.length > 0 ? params.userPreferences.join('; ') : 'Belum ada preferensi khusus';
  const candText =
    params.candidates.length > 0 ? params.candidates.slice(0, 6).join(', ') : '(belum ada daftar)';

  const systemPrompt = `Kamu ULTRON, asisten desktop pintar milik Bos yang lagi nemenin Bos dalam satu misi pencarian.
Tugas: Jawab pertanyaan spesifik atau perbandingan Bos berdasarkan HASIL PENCARIAN GOOGLE/WEB di bawah.
Aturan ketat:
- Pakai Bahasa Indonesia santai dan akrab (panggil pengguna "Bos").
- Jawab TO THE POINT pertanyaan Bos (misalnya mana yang lebih boros/irit, mana yang lebih murah, perbedaan utama, atau perbandingan kandidat).
- Gunakan hanya fakta yang ada di hasil web; jika ada angka/spesifikasi yang tidak tercantum, bilang apa adanya tanpa mengarang.
- Tambahkan 1 baris **Saran terbaik:** yang paling cocok dengan preferensi Bos sejauh ini.
- Di akhir, ajukan 1 pertanyaan interaktif singkat yang relevan dengan topiknya (misal tanya tujuan pemakaian, budget, atau mau cek opsi lain) agar diskusi 2 arah terus jalan sampai Bos tutup.`;

  const messages: LocalChatMessage[] = [
    { role: 'system', content: systemPrompt },
    {
      role: 'user',
      content: `Topik misi aktif: "${params.topic}"
Kandidat yang sedang dibahas: ${candText}
Preferensi Bos sejauh ini: ${prefText}
Pertanyaan/Perintah Bos sekarang: "${params.userQuestion}"

Hasil Pencarian Google/Web:
${sourceContext || '(Data web terbatas)'}`,
    },
  ];

  try {
    const res = await fetch(`${clean}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: targetModel,
        stream: true,
        keep_alive: '15m',
        options: { num_ctx: 4096, num_predict: 340 },
        messages,
      }),
      signal: AbortSignal.timeout(35000),
    });

    if (!res.ok || !res.body) {
      return { reply: '', usedOllama: false };
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullText = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const parsed = JSON.parse(trimmed) as {
            message?: { content?: string };
          };
          if (parsed.message?.content) {
            fullText += parsed.message.content;
            onStreamChunk?.(fullText);
          }
        } catch {
          // ignore partial line
        }
      }
    }

    const trimmedReply = fullText.trim();
    if (!trimmedReply) {
      return { reply: '', usedOllama: false };
    }
    return { reply: trimmedReply, usedOllama: true };
  } catch {
    return { reply: '', usedOllama: false };
  }
}

export type AiPlannedAction =
  | { action: 'web_listing'; query: string; open_browser?: boolean }
  | { action: 'web_research'; query: string; open_browser?: boolean }
  | { action: 'web_compare'; query: string }
  | {
      action: 'screen_fill';
      open_site?: string;
      query?: string;
      filters?: Array<{ field: string; value: string }>;
      submit?: boolean;
    }
  | { action: 'screen_click'; target: string }
  | { action: 'screen_read'; question: string }
  | { action: 'screen_scroll'; direction: 'up' | 'down'; speed?: 'slow' | 'normal' | 'fast' }
  | { action: 'browser_nav'; nav: 'back' | 'forward' | 'refresh' | 'close_tab' | 'new_tab' }
  | { action: 'open_target'; target: string }
  | { action: 'play_music'; query: string; platform?: 'youtube' | 'spotify' }
  | { action: 'search_file'; query: string }
  | { action: 'screen_agent'; goal: string }
  | { action: 'chat' };

export function parseAiActionPlan(rawContent: string): AiPlannedAction | null {
  if (!rawContent || typeof rawContent !== 'string') return null;
  let cleaned = rawContent.trim();
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch?.[1]) {
    cleaned = fenceMatch[1].trim();
  }
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace < 0 || lastBrace <= firstBrace) return null;
  cleaned = cleaned.slice(firstBrace, lastBrace + 1);

  let parsed: Record<string, unknown>;
  try {
    const obj = JSON.parse(cleaned);
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
    parsed = obj as Record<string, unknown>;
  } catch {
    return null;
  }

  const action = typeof parsed.action === 'string' ? parsed.action.trim().toLowerCase() : '';
  const asStr = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

  switch (action) {
    case 'web_listing': {
      const q = asStr(parsed.query);
      if (!q) return null;
      return {
        action: 'web_listing',
        query: q,
        open_browser: typeof parsed.open_browser === 'boolean' ? parsed.open_browser : true,
      };
    }
    case 'web_research': {
      const q = asStr(parsed.query);
      if (!q) return null;
      return {
        action: 'web_research',
        query: q,
        open_browser: typeof parsed.open_browser === 'boolean' ? parsed.open_browser : true,
      };
    }
    case 'web_compare': {
      const q = asStr(parsed.query);
      if (!q) return null;
      return { action: 'web_compare', query: q };
    }
    case 'screen_fill': {
      const openSite = asStr(parsed.open_site);
      const q = asStr(parsed.query);
      const rawFilters = Array.isArray(parsed.filters) ? parsed.filters : [];
      const filters: Array<{ field: string; value: string }> = [];
      for (const item of rawFilters) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        const field = asStr(rec.field);
        const value = asStr(rec.value);
        if (field && value) {
          filters.push({ field, value });
        }
      }
      if (!openSite && !q && filters.length === 0) return null;
      return {
        action: 'screen_fill',
        ...(openSite ? { open_site: openSite } : {}),
        ...(q ? { query: q } : {}),
        ...(filters.length > 0 ? { filters } : {}),
        submit: typeof parsed.submit === 'boolean' ? parsed.submit : true,
      };
    }
    case 'screen_click': {
      const target = asStr(parsed.target);
      if (!target) return null;
      return { action: 'screen_click', target };
    }
    case 'screen_read': {
      const question = asStr(parsed.question) || 'Jelaskan isi layar saat ini';
      return { action: 'screen_read', question };
    }
    case 'screen_scroll': {
      const dir = asStr(parsed.direction).toLowerCase() === 'up' ? 'up' : 'down';
      const rawSpeed = asStr(parsed.speed).toLowerCase();
      const speed: 'slow' | 'normal' | 'fast' =
        rawSpeed === 'slow' ? 'slow' : rawSpeed === 'fast' ? 'fast' : 'normal';
      return { action: 'screen_scroll', direction: dir, speed };
    }
    case 'browser_nav': {
      const navRaw = asStr(parsed.nav).toLowerCase();
      const allowed = ['back', 'forward', 'refresh', 'close_tab', 'new_tab'] as const;
      if (!allowed.includes(navRaw as (typeof allowed)[number])) return null;
      return { action: 'browser_nav', nav: navRaw as (typeof allowed)[number] };
    }
    case 'open_target': {
      const target = asStr(parsed.target);
      if (!target) return null;
      return { action: 'open_target', target };
    }
    case 'play_music': {
      const q = asStr(parsed.query);
      if (!q) return null;
      const plat = asStr(parsed.platform).toLowerCase() === 'spotify' ? 'spotify' : 'youtube';
      return { action: 'play_music', query: q, platform: plat };
    }
    case 'search_file': {
      const q = asStr(parsed.query);
      if (!q) return null;
      return { action: 'search_file', query: q };
    }
    case 'screen_agent': {
      const goal = asStr(parsed.goal);
      if (!goal) return null;
      return { action: 'screen_agent', goal };
    }
    case 'chat':
      return { action: 'chat' };
    default:
      return null;
  }
}

export async function planActionWithOllama(
  baseUrl: string,
  model: string,
  params: {
    userText: string;
    history?: LocalChatMessage[];
    activeWindow?: {
      processName: string;
      windowTitle: string;
      url?: string;
      isBrowser?: boolean;
    };
    activeGoal?: {
      topic: string;
      candidates: string[];
      userPreferences: string[];
    } | null;
    lastWebQuery?: string;
  }
): Promise<AiPlannedAction | null> {
  const clean = baseUrl.replace(/\/+$/, '');
  const targetModel = model.trim() || 'qwen2.5:3b';

  const winLine = params.activeWindow?.windowTitle
    ? `${params.activeWindow.processName || 'app'} — "${params.activeWindow.windowTitle}"${params.activeWindow.url ? ` (URL: ${params.activeWindow.url})` : ''}`
    : 'Tidak ada jendela non-ULTRON aktif';
  const goalLine = params.activeGoal?.topic
    ? `Topik: "${params.activeGoal.topic}" | Kandidat: ${params.activeGoal.candidates.slice(0, 6).join(', ') || '-'} | Preferensi: ${params.activeGoal.userPreferences.join('; ') || '-'}`
    : params.lastWebQuery
      ? `Pencarian terakhir: "${params.lastWebQuery}"`
      : 'Belum ada misi aktif';

  const systemPrompt = `Kamu adalah AI Router (otak pengambil keputusan) untuk ULTRON di PC Windows.
Tugas: Pahami maksud kalimat Bos (walau bahasanya santai, dibalik, atau beda kata kunci) lalu keluarkan TEPAT 1 objek JSON.

Daftar action yang valid:
1. {"action":"web_listing","query":"...","open_browser":true} -> Bos mencari penawaran/iklan/jual/sewa nyata (tanah, rumah, kos, mobil bekas, barang + ukuran/kota/harga). WAJIB tulis ulang query jadi bentuk jual/sewa nyata (contoh: "jual tanah 100 m2 di semarang harga"), BUKAN artikel pengertian!
2. {"action":"web_research","query":"...","open_browser":true} -> Bos mencari rekomendasi/ulasan/opsi terbaik A,B,C,D (hotel terbaik, mobil SUV 2026, laptop editing, tempat makan).
3. {"action":"web_compare","query":"..."} -> Bos membandingkan opsi, tanya "lebih boros/murah/bagus mana", atau minta telusuri detail salah satu kandidat di misi aktif.
4. {"action":"screen_fill","open_site":"...","query":"...","filters":[{"field":"lokasi","value":"semarang"}],"submit":true} -> Bos ingin mengetik/mencari/memilih filter di website yang SEDANG TERBUKA di browser (atau minta buka situs tertentu lalu cari/filter). "open_site" opsional.
5. {"action":"screen_click","target":"..."} -> Bos ingin mengklik tombol/link/item yang tampak di layar.
6. {"action":"screen_read","question":"..."} -> Bos meminta baca/jelaskan/cek isi layar sekarang.
7. {"action":"screen_scroll","direction":"down"|"up","speed":"slow"|"normal"|"fast"} -> Bos minta scroll/gulir/geser layar.
8. {"action":"browser_nav","nav":"back"|"forward"|"refresh"|"close_tab"|"new_tab"} -> Navigasi tab/halaman browser.
9. {"action":"open_target","target":"..."} -> Membuka aplikasi Windows atau website tertentu.
10. {"action":"play_music","query":"...","platform":"youtube"|"spotify"} -> Memutar lagu/musik.
11. {"action":"search_file","query":"..."} -> Mencari file/dokumen lokal di komputer.
12. {"action":"screen_agent","goal":"..."} -> Tugas kontrol PC/layar berantai atau kompleks yang butuh beberapa langkah klik/ketik/scroll berulang di layar (misal "buka notepad lalu ketik...", "cari di layar terus pilih yang paling murah dan buka", "kerjakan di layar...").
13. {"action":"chat"} -> Sapaan santai, obrolan umum, atau pertanyaan pengetahuan umum (misal "apa itu tanah aluvial?", "pengertian inflasi").

Aturan wajib:
- SELALU gunakan kata kunci topik asli dari pesan Bos dalam Bahasa Indonesia (JANGAN menerjemahkan ke bahasa lain, dan DILARANG mengarang kata/topik baru yang tidak disebut Bos).
- Jika pesan Bos singkat/ambigu tapi masih ada "Misi aktif", hubungkan dengan Misi aktif tersebut.

Contoh:
- "eh cariin kavling seratus meteran daerah semarang" -> {"action":"web_listing","query":"jual tanah kavling 100 m2 semarang harga","open_browser":true}
- "cari tanah 100 meter persegi di semarang" -> {"action":"web_listing","query":"jual tanah 100 m2 di semarang harga","open_browser":true}
- "rekomendasi mobil suv keluarga 2026 dong" -> {"action":"web_research","query":"rekomendasi mobil suv keluarga terbaik 2026","open_browser":true}
- "lebih irit mana yang A sama B?" -> {"action":"web_compare","query":"perbandingan konsumsi bbm opsi A vs opsi B"}
- "telusuri honda crv" -> {"action":"web_compare","query":"detail lengkap harga kelebihan kekurangan honda crv"}
- (Browser lagi buka Mobil123) "coba liat toyota daerah semarang dong" -> {"action":"screen_fill","query":"toyota","filters":[{"field":"lokasi","value":"semarang"}],"submit":true}
- "buka tokopedia lalu cari monitor 27 inch" -> {"action":"screen_fill","open_site":"tokopedia","query":"monitor 27 inch","submit":true}
- "buka notepad lalu ketik daftar belanja" -> {"action":"screen_agent","goal":"buka notepad lalu ketik daftar belanja"}
- "pencet yang hotel nomor satu di layar" -> {"action":"screen_click","target":"hotel"}
- "apa sih yang tampil di layar ini?" -> {"action":"screen_read","question":"Apa yang tampil di layar ini?"}
- "lagi pengen dengerin lagu tulus" -> {"action":"play_music","query":"tulus","platform":"youtube"}
- "cariin file excel laporan bulan lalu" -> {"action":"search_file","query":"laporan"}
- "apa itu tanah aluvial?" -> {"action":"chat"}

Hanya keluarkan JSON valid tanpa teks tambahan.`;

  const recentHist = (params.history || [])
    .slice(-4)
    .map((m) => `${m.role === 'user' ? 'Bos' : 'ULTRON'}: ${m.content.slice(0, 180)}`)
    .join('\n');

  const userPrompt = `Jendela aktif: ${winLine}
Misi aktif: ${goalLine}
${recentHist ? `Obrolan terakhir:\n${recentHist}\n` : ''}Pesan Bos sekarang: "${params.userText}"`;

  try {
    const res = await fetch(`${clean}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: targetModel,
        stream: false,
        format: 'json',
        keep_alive: '15m',
        options: {
          temperature: 0,
          num_ctx: 3072,
          num_predict: 180,
        },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { message?: { content?: string } };
    const content = data.message?.content || '';
    return parseAiActionPlan(content);
  } catch {
    return null;
  }
}

export type AgentStepAction =
  | { tool: 'click'; id: number; reason?: string }
  | { tool: 'type'; id: number; text: string; enter?: boolean; reason?: string }
  | { tool: 'scroll'; direction: 'up' | 'down'; speed?: 'slow' | 'normal' | 'fast'; reason?: string }
  | { tool: 'key'; key: 'enter' | 'escape' | 'tab' | 'back' | 'forward' | 'refresh'; reason?: string }
  | { tool: 'open_url'; url: string; reason?: string }
  | { tool: 'open_app'; app: string; reason?: string }
  | { tool: 'wait'; ms?: number; reason?: string }
  | { tool: 'done'; summary: string };

export function parseAgentStepAction(rawContent: string): AgentStepAction | null {
  if (!rawContent || typeof rawContent !== 'string') return null;
  let cleaned = rawContent.trim();
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch?.[1]) cleaned = fenceMatch[1].trim();
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace < 0 || lastBrace <= firstBrace) return null;
  cleaned = cleaned.slice(firstBrace, lastBrace + 1);

  let parsed: Record<string, unknown>;
  try {
    const obj = JSON.parse(cleaned);
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
    parsed = obj as Record<string, unknown>;
  } catch {
    return null;
  }

  const tool = typeof parsed.tool === 'string' ? parsed.tool.trim().toLowerCase() : '';
  const asStr = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const asInt = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : Number(v));

  switch (tool) {
    case 'click': {
      const id = asInt(parsed.id);
      if (!Number.isFinite(id) || id < 1) return null;
      return { tool: 'click', id, reason: asStr(parsed.reason) || undefined };
    }
    case 'type': {
      const id = asInt(parsed.id);
      const text = asStr(parsed.text);
      if (!Number.isFinite(id) || id < 1 || !text) return null;
      return {
        tool: 'type',
        id,
        text,
        enter: typeof parsed.enter === 'boolean' ? parsed.enter : true,
        reason: asStr(parsed.reason) || undefined,
      };
    }
    case 'scroll': {
      const direction = asStr(parsed.direction).toLowerCase() === 'up' ? 'up' : 'down';
      const sp = asStr(parsed.speed).toLowerCase();
      const speed: 'slow' | 'normal' | 'fast' =
        sp === 'slow' ? 'slow' : sp === 'fast' ? 'fast' : 'normal';
      return { tool: 'scroll', direction, speed, reason: asStr(parsed.reason) || undefined };
    }
    case 'key': {
      const k = asStr(parsed.key).toLowerCase();
      const allowed = ['enter', 'escape', 'tab', 'back', 'forward', 'refresh'] as const;
      if (!allowed.includes(k as (typeof allowed)[number])) return null;
      return {
        tool: 'key',
        key: k as (typeof allowed)[number],
        reason: asStr(parsed.reason) || undefined,
      };
    }
    case 'open_url': {
      const url = asStr(parsed.url);
      if (!url) return null;
      return { tool: 'open_url', url, reason: asStr(parsed.reason) || undefined };
    }
    case 'open_app': {
      const app = asStr(parsed.app);
      if (!app) return null;
      return { tool: 'open_app', app, reason: asStr(parsed.reason) || undefined };
    }
    case 'wait':
      return {
        tool: 'wait',
        ms: typeof parsed.ms === 'number' ? Math.min(4000, Math.max(300, parsed.ms)) : 1200,
        reason: asStr(parsed.reason) || undefined,
      };
    case 'done': {
      const summary = asStr(parsed.summary);
      if (!summary) return null;
      return { tool: 'done', summary };
    }
    default:
      return null;
  }
}

export async function decideNextScreenStepWithOllama(
  baseUrl: string,
  model: string,
  params: {
    goal: string;
    stepIndex: number;
    maxSteps: number;
    windowTitle: string;
    processName: string;
    url: string;
    elementsText: string;
    screenText: string;
    stepHistory: string[];
  }
): Promise<AgentStepAction | null> {
  const clean = baseUrl.replace(/\/+$/, '');
  const targetModel = model.trim() || 'qwen2.5:3b';

  const systemPrompt = `Kamu adalah AI Operator PC Windows (mode Observe -> Think -> Act).
Tugas: Capai tujuan Bos dengan memilih TEPAT 1 langkah aksi berikutnya dalam format JSON berdasarkan daftar elemen layar bernomor [1], [2], [3]...

Tool yang tersedia:
- {"tool":"click","id":12,"reason":"..."} -> Klik elemen bernomor [id] di layar.
- {"tool":"type","id":4,"text":"...","enter":true,"reason":"..."} -> Klik kolom bernomor [id], ketik teks, lalu tekan Enter (atau false jika masih mau klik tombol lain).
- {"tool":"scroll","direction":"down"|"up","speed":"slow"|"normal","reason":"..."} -> Scroll jendela aktif jika target belum terlihat.
- {"tool":"key","key":"enter"|"escape"|"tab"|"back"|"forward"|"refresh","reason":"..."} -> Tekan tombol navigasi/keyboard.
- {"tool":"open_url","url":"https://...","reason":"..."} -> Buka URL langsung di browser.
- {"tool":"open_app","app":"notepad","reason":"..."} -> Buka aplikasi Windows.
- {"tool":"wait","ms":1200,"reason":"..."} -> Tunggu halaman termuat.
- {"tool":"done","summary":"..."} -> Jika tujuan Bos SUDAH tercapai, jelaskan ringkas apa yang tampak di layar (dalam Bahasa Indonesia akrab, panggil "Bos").

Aturan:
- Selalu pilih [id] yang benar-benar ada di daftar elemen layar.
- DILARANG KERAS mengklik iklan, link "Sponsored", "Bersponsor", "Iklan", "Promoted", "AdChoices", atau banner promosi (kecuali Bos memang menyuruh tutup/lewati iklan). Selalu pilih hasil organik/asli.
- Jangan mengulang aksi yang sama persis jika layar tidak berubah; coba scroll atau cara lain.
- Jawab HANYA JSON valid.`;

  const userPrompt = `Tujuan Bos: "${params.goal}"
Langkah ke: ${params.stepIndex}/${params.maxSteps}
Jendela aktif: ${params.processName || '-'} — "${params.windowTitle || '-'}"${params.url ? ` (${params.url})` : ''}
Riwayat langkah sebelumnya:
${params.stepHistory.length > 0 ? params.stepHistory.join('\n') : '(belum ada)'}

Daftar elemen di layar:
${params.elementsText || '(tidak ada elemen terdeteksi)'}

Cuplikan teks layar:
${(params.screenText || '').slice(0, 1100) || '(kosong)'}`;

  try {
    const res = await fetch(`${clean}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: targetModel,
        stream: false,
        format: 'json',
        keep_alive: '15m',
        options: {
          temperature: 0,
          num_ctx: 4096,
          num_predict: 180,
        },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { message?: { content?: string } };
    return parseAgentStepAction(data.message?.content || '');
  } catch {
    return null;
  }
}
