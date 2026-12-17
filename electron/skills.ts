import {
  callChatGptVoice,
  getClipboardText,
  getSystemStats,
  mediaControl,
  openApp,
  openUrl,
  playMusic,
  searchLocalFiles,
  searchWeb,
  stopBackgroundMusic,
  ToolResult,
} from './pcControl';
import type { ToolEvent } from './preload';

export interface SkillMatch {
  skillId: string;
  toolName: string;
  args: Record<string, unknown>;
  run: () => Promise<ToolResult>;
  formatReply: (res: ToolResult) => string;
}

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

function normalizeTypos(text: string): string {
  return text
    .split(/\s+/)
    .map((word) => {
      const clean = word.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (!clean) return word;
      if (SHORT_TYPOS[clean]) return SHORT_TYPOS[clean];
      if (clean.length < 4 || TYPO_DICTIONARY.includes(clean)) return word;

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
      /\b(ultron|bro|bos|cuy|bre|gan|bang|min|eh|hey|oi|woi|kuy|yuk|tolong|coba|dong|dongg|deh|ya|yah|nih|tuh|sih|lah|kek|gitu|plis|please|sekarang|aja|dulu|bentar|saya|aku|ku|mau|pengen|pengin|ingin|buat|untuk|sama|lagi)\b/gi,
      ' '
    )
    .replace(/\s+/g, ' ')
    .trim();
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
  '• Telepon ChatGPT: "telepon ChatGPT" / "call GPT" / "ngobrol sama ChatGPT"',
  '• Putar lagu: "putar lagu Coldplay", "setel musik di Spotify"',
  '• Buka aplikasi: "buka Chrome", "buka WhatsApp", "buka CapCut"',
  '• Cari file PC: "cari file skripsi di file explorer"',
  '• Cari di web: "cari resep nasi goreng"',
  '• Kontrol media: "pause", "next lagu", "volume naik", "mute"',
  '• Info PC & Waktu: "cek status PC", "jam berapa", "baca clipboard"',
].join('\n');

export function matchLocalSkill(userText: string): SkillMatch | null {
  const raw = userText.trim();
  const normalized = normalizeTypos(raw);
  const lower = normalized.toLowerCase();
  if (!lower) return null;

  // 1. Help / List Skills
  if (/^(skill|skills|bantuan|help|bisa apa|menu|daftar perintah|perintah)/i.test(lower)) {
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

  // 2. Casual Greetings & Small Talk (Varied & Natural!)
  if (/^(halo|hai|hi|hello|hey|p|oy|woi|ultron|pagi|siang|sore|malam)(\s+(ultron|bro|bos))?[!?.]*$/i.test(lower)) {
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

  if (/(apa kabar|gimana kabar|sehat|lagi apa|ngapain)/i.test(lower)) {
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

  if (/(makasih|terima kasih|thanks|thank you|thx|mantap|keren|good job|sip)/i.test(lower)) {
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

  if (/(siapa kamu|kamu siapa|namamu siapa|ultron itu apa)/i.test(lower)) {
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

  // 3. Time & Date
  if (/(jam berapa|pukul berapa|waktu sekarang)/i.test(lower)) {
    const jam = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    return {
      skillId: 'time',
      toolName: 'get_time',
      args: {},
      run: async () => ({ success: true, output: jam }),
      formatReply: () =>
        pick([
          `Sekarang jam ${jam} Bos.`,
          `Di jam sistem, sekarang pukul ${jam} Bos.`,
        ]),
    };
  }

  if (/(tanggal berapa|hari apa|hari ini tanggal)/i.test(lower)) {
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

  // 4. Call / Voice ChatGPT (Opens ChatGPT app & clicks Voice button)
  if (
    /(telepon|telpon|nelpon|call|ngobrol|voice|suara)\s*(sama|ke|dengan|in)?\s*(chat\s*gpt|gpt)/i.test(
      lower
    ) ||
    /(chat\s*gpt|gpt)\s*(voice|telepon|telpon|call)/i.test(lower)
  ) {
    return {
      skillId: 'chatgpt_voice',
      toolName: 'call_chatgpt_voice',
      args: {},
      run: async () => callChatGptVoice(),
      formatReply: (res) => {
        if (res.output.startsWith('CLICKED_')) {
          return pick([
            'Siap Bos! ChatGPT udah kebuka dan tombol teleponnya langsung aku pencet. Silakan ngobrol!',
            'Beres Bos! Mode suara ChatGPT udah aktif, langsung aja ngobrol.',
          ]);
        }
        return pick([
          'ChatGPT udah aku bukain di depan layar Bos! Kalau tombol teleponnya belum kepencet otomatis, tinggal klik sekali di ikon voice-nya ya.',
          'Siap Bos, aplikasi ChatGPT udah tampil di layar!',
        ]);
      },
    };
  }

  // 5. Play Music (YouTube / Spotify) - flexible Indonesian phrasing (with or without title!)
  const hasStopMusicIntent = /(stop|matikan|berhenti|tutup)\s*(lagu|musik|audio|youtube)/i.test(lower);
  const musicMatch = !hasStopMusicIntent
    ? lower.match(
        /(?:putar|puter|putarin|puterin|setel|stel|mainkan|mainin|play|dengar|dengerin|nyalain)\s*(?:lagu|musik|video|youtube)?\s*(.*)/i
      )
    : null;
  const directSongMatch = !hasStopMusicIntent ? lower.match(/(?:lagu|musik)\s*(.*)/i) : null;
  if (musicMatch || directSongMatch) {
    const rawMusicQuery = (musicMatch?.[1] || directSongMatch?.[1] || '').trim();
    const cleanedQuery = cleanFiller(
      rawMusicQuery.replace(/\b(di youtube|di spotify|youtube|spotify)\b/gi, '')
    );
    const platform = lower.includes('spotify') ? 'spotify' : 'youtube';
    const finalQuery = cleanedQuery || 'lagu hits indonesia santai';
    return {
      skillId: 'music',
      toolName: 'play_music',
      args: { query: finalQuery, platform },
      run: async () => playMusic(finalQuery, platform),
      formatReply: (res) => {
        if (!res.success) return `Waduh Bos, gagal muter lagu: ${res.output}`;
        if (!cleanedQuery) {
          return pick([
            'Siap Bos! Aku puterin lagu hits santai dulu ya. Kalau mau request penyanyi atau judul tinggal bilang aja!',
            'Gas cuy! Lagi muterin musik santai di latar belakang buat nemenin kamu.',
          ]);
        }
        return pick([
          `Gas Bos! Langsung aku puterin "${cleanedQuery}" di ${platform === 'spotify' ? 'Spotify' : 'YouTube'}.`,
          `Siap Bos, "${cleanedQuery}" meluncur di latar belakang!`,
          `Oke Bos, lagi nyetel "${cleanedQuery}" sekarang!`,
        ]);
      },
    };
  }

  // 6. Open YouTube + optional query
  const ytOpenMatch = lower.match(/(?:buka|bukain|open)\s+youtube(?:\s+(.+))?/i);
  if (ytOpenMatch) {
    const query = cleanFiller((ytOpenMatch[1] || '').replace(/\b(dan putar|putar)\b/gi, ''));
    if (query) {
      return {
        skillId: 'music',
        toolName: 'play_music',
        args: { query, platform: 'youtube' },
        run: async () => playMusic(query, 'youtube'),
        formatReply: () =>
          pick([
            `Siap Bos, langsung muterin "${query}" di YouTube!`,
            `Gas, "${query}" udah kebuka di YouTube Bos!`,
          ]),
      };
    }
    return {
      skillId: 'open_web',
      toolName: 'open_url',
      args: { url: 'https://www.youtube.com' },
      run: async () => openUrl('https://www.youtube.com'),
      formatReply: () =>
        pick([
          'Siap Bos, YouTube udah kebuka di browser!',
          'YouTube meluncur Bos, mau nonton apa nih?',
        ]),
    };
  }

  // 7. Open Website or Windows App
  const openAnyMatch = lower.match(
    /(?:buka|bukain|open|jalankan|launch|tampilkan)\s+(.+)/i
  );
  if (openAnyMatch && openAnyMatch[1]) {
    const target = cleanFiller(openAnyMatch[1].replace(/\b(aplikasi|app)\b/gi, ''));
    if (WEB_SHORTCUTS[target]) {
      const url = WEB_SHORTCUTS[target];
      return {
        skillId: 'open_web',
        toolName: 'open_url',
        args: { url },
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
        run: async () => openUrl(target),
        formatReply: () => `Beres Bos, ${target} udah kebuka!`,
      };
    }
    if (target) {
      return {
        skillId: 'open_app',
        toolName: 'open_app',
        args: { app_name: target },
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
  }

  // 8. Search Local Files vs Search Web
  const searchMatch = lower.match(/(?:cari|cariin|carikan|search|googling|temukan|dimana|di mana)\s+(.+)/i);
  if (searchMatch && searchMatch[1]) {
    const rawQ = searchMatch[1];
    const isLocalFileSearch =
      /\b(file|folder|dokumen|explorer|file explorer|komputer|laptop|pc|drive|desktop|downloads?|documents?)\b/i.test(
        lower
      );
    if (isLocalFileSearch) {
      const fileQuery = cleanFiller(
        rawQ.replace(
          /\b(file|folder|dokumen|di file explorer|di explorer|file explorer|di komputer|di laptop|di pc|di desktop|di downloads?|di documents?|yg|yang|bernama|namanya)\b/gi,
          ''
        )
      );
      if (fileQuery) {
        return {
          skillId: 'file_search',
          toolName: 'search_files',
          args: { query: fileQuery },
          run: async () => searchLocalFiles(fileQuery, true),
          formatReply: (res) =>
            res.success
              ? `${pick([
                  'Ketemu Bos! File Explorer udah aku arahin ke lokasinya:',
                  'Dapet nih Bos! Ini hasil pencariannya:',
                ])}\n${res.output}`
              : res.output,
        };
      }
    } else {
      const webQ = cleanFiller(rawQ.replace(/\b(di google|di youtube)\b/gi, ''));
      const engine = lower.includes('youtube') ? 'youtube' : 'google';
      return {
        skillId: 'web_search',
        toolName: 'search_web',
        args: { query: webQ, engine },
        run: async () => searchWeb(webQ, engine),
        formatReply: () =>
          pick([
            `Udah aku cariin "${webQ}" di ${engine}, silakan dicek Bos!`,
            `Gas, hasil pencarian "${webQ}" udah kebuka di browser Bos!`,
          ]),
      };
    }
  }

  // 9. System Stats & Clipboard
  if (/(cek|status|info|kondisi)\s*(pc|cpu|ram|komputer|laptop|sistem)/i.test(lower)) {
    return {
      skillId: 'system_stats',
      toolName: 'get_system_stats',
      args: {},
      run: async () => getSystemStats(),
      formatReply: (res) => `Ini kondisi PC kamu sekarang Bos:\n${res.output}`,
    };
  }
  if (/(baca|cek|isi|lihat)\s+clipboard/i.test(lower)) {
    return {
      skillId: 'clipboard',
      toolName: 'get_clipboard',
      args: {},
      run: async () => getClipboardText(),
      formatReply: (res) => res.output,
    };
  }

  // 10. Media & Background Music Controls
  if (/(stop|matikan|berhenti|tutup)\s*(lagu|musik|audio|youtube)/i.test(lower)) {
    return {
      skillId: 'stop_music',
      toolName: 'stop_background_music',
      args: {},
      run: async () => stopBackgroundMusic(),
      formatReply: (res) =>
        res.success
          ? pick(['Oke Bos, musik latarnya udah aku matiin!', 'Siap, musik udah berhenti Bos!'])
          : 'Lagi gak ada musik latar yang muter Bos, atau coba aku jeda medianya ya.',
    };
  }
  if (/(pause|jeda|lanjut lagu|play lagu)/i.test(lower)) {
    return {
      skillId: 'media',
      toolName: 'media_control',
      args: { action: 'play_pause' },
      run: async () => mediaControl('play_pause'),
      formatReply: () =>
        pick([
          'Siap Bos, play/pause udah diatur!',
          'Oke Bos, pemutarannya udah aku toggle!',
        ]),
    };
  }
  if (/(lagu selanjutnya|next lagu|next track|ganti lagu|skip lagu)/i.test(lower)) {
    return {
      skillId: 'media',
      toolName: 'media_control',
      args: { action: 'next' },
      run: async () => mediaControl('next'),
      formatReply: () =>
        pick([
          'Gas ke lagu berikutnya Bos!',
          'Skip! Pindah ke track selanjutnya Bos.',
        ]),
    };
  }
  if (/(besarin|naikkan|naikin|kencangkan|tambah)\s+(suara|volume)/i.test(lower)) {
    return {
      skillId: 'media',
      toolName: 'media_control',
      args: { action: 'volume_up' },
      run: async () => mediaControl('volume_up'),
      formatReply: () =>
        pick([
          'Volume udah dinaikkin Bos!',
          'Siap, suaranya udah lebih kenceng Bos!',
        ]),
    };
  }
  if (/(kecilin|kecilkan|turunkan|turunin|pelankan)\s+(suara|volume)/i.test(lower)) {
    return {
      skillId: 'media',
      toolName: 'media_control',
      args: { action: 'volume_down' },
      run: async () => mediaControl('volume_down'),
      formatReply: () =>
        pick([
          'Volume udah dikecilin Bos!',
          'Oke Bos, suaranya udah dipelanin.',
        ]),
    };
  }
  if (/(mute|bisukan|matikan suara|senyapkan)/i.test(lower)) {
    return {
      skillId: 'media',
      toolName: 'media_control',
      args: { action: 'mute' },
      run: async () => mediaControl('mute'),
      formatReply: () =>
        pick([
          'Suara di-mute dulu Bos!',
          'Mode senyap aktif Bos!',
        ]),
    };
  }

  return null;
}

export async function runSkillBotOnly(
  userText: string,
  onToolEvent?: (event: ToolEvent) => void,
  onStreamChunk?: (chunk: string) => void
): Promise<{ reply: string; toolsExecuted: ToolEvent[] }> {
  const matched = matchLocalSkill(userText);
  if (!matched) {
    const reply = pick([
      `Hmm aku belum nangkap perintah "${userText}" Bos. Coba sebut kayak "putar lagu...", "buka Chrome", "cari file...", atau "telepon ChatGPT"!`,
      `Skill untuk "${userText}" belum ada nih Bos. Ketik "skill" buat lihat apa aja yang udah bisa aku kerjain!`,
    ]);
    onStreamChunk?.(reply);
    return { reply, toolsExecuted: [] };
  }

  const res = await matched.run();
  const isPureChat = matched.toolName === 'chat_reply' || matched.toolName === 'get_time' || matched.toolName === 'get_date';
  const event: ToolEvent = {
    name: matched.toolName,
    args: matched.args,
    output: res.output,
    success: res.success,
  };
  if (!isPureChat) {
    onToolEvent?.(event);
  }

  const reply = matched.formatReply(res);
  onStreamChunk?.(reply);
  return { reply, toolsExecuted: isPureChat ? [] : [event] };
}
