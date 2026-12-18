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
  onStreamChunk?: (fullText: string) => void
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

  const systemPrompt = `Kamu ULTRON, asisten desktop pintar milik Bos.
Tugas: Jawab permintaan Bos secara TO THE POINT dengan menyebutkan daftar rekomendasi NYATA dari isi web yang dibaca.
Aturan ketat:
- DILARANG cuma menyarankan situs booking/e-commerce umum (seperti "cek di Traveloka/Tiket/Tokopedia/Agoda"). Bos butuh NAMA NYATA yang dicari (misalnya nama hotelnya, nama produknya, nama tempatnya, bukan nama portalnya!).
- Langsung sebutkan 3 sampai 5 nama spesifik yang ditemukan di data sumber, lengkap dengan keunggulan singkat, lokasi, atau kisaran harga jika tertulis di data.
- JANGAN pernah mengarang fakta, harga, atau nama yang tidak ada di data sumber.
- Pakai Bahasa Indonesia santai dan akrab (panggil pengguna "Bos"), format poin singkat yang rapi.
- Di kalimat terakhir, sebutkan bahwa sumber utamanya ("${openedLink.title}") sudah langsung dibukakan di browser.`;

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
Tugas: Jawab permintaan Bos berdasarkan APA YANG BENAR-BENAR TERBACA DI LAYAR saat ini.
Aturan ketat:
- Pakai Bahasa Indonesia santai dan akrab (panggil pengguna "Bos").
- Kalau Bos minta rekomendasi atau pilihan dari layar, sebutkan 2 sampai 4 opsi nyata yang tertulis di layar beserta nomor urutnya jika ada di daftar link.
- JANGAN pernah mengarang fakta, harga, nama tempat, atau hasil yang tidak ada di teks layar.
- Jawab ringkas dan jelas (maksimal 3-6 kalimat atau poin singkat).`;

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
