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
import { LocalChatMessage, streamLocalChat } from './localChat';
import type { ToolEvent } from './preload';

export interface SkillMatch {
  skillId: string;
  toolName: string;
  args: Record<string, unknown>;
  run: () => Promise<ToolResult>;
  formatReply: (res: ToolResult) => string;
  nextPendingSlot?: PendingSlot;
}

type PendingSlot = 'music' | 'open_app' | 'file_search' | 'web_search' | null;
let pendingSlot: PendingSlot = null;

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
      /\b(ultron|bro|bos|cuy|bre|gan|bang|mas|kak|min|eh|hey|oi|woi|kuy|yuk|tolong|coba|dong|dongg|deh|ya|yah|nih|tuh|sih|lah|mah|kok|kan|kek|gitu|itu|ini|plis|please|sekarang|aja|dulu|bentar|dikit|banget|saya|aku|ku|kamu|mu|mau|pengen|pengin|ingin|butuh|perlu|buat|untuk|sama|lagi|yang|yg|nya|ada|gak|ga|nggak)\b/gi,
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
  '• Telepon ChatGPT: "telepon ChatGPT" / "pengen ngobrol sama GPT"',
  '• Putar lagu: "lagi pengen dengerin lagu nih" / "mahalini dong puter"',
  '• Buka aplikasi: "bukain chrome dong" / "wa ku buka cuy"',
  '• Cari file PC: "cariin file skripsi" / "file laporan di mana ya"',
  '• Cari di web: "googling resep nasi goreng"',
  '• Kontrol media: "pause", "skip lagu", "suara kekecilan", "berisik mute"',
  '• Info PC & Waktu: "laptop lemot nih cekin", "tadi copy apa", "jam berapa"',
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

  // 2. Call / Voice ChatGPT (any word order or casual phrasing!)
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

  // 3. Stop Background Music / Mute / Volume / Media
  if (
    /\b(stop|matikan|matiin|berhenti|berhentiin|tutup|udahan|udah)\b/i.test(lower) &&
    /\b(lagu|musik|audio|suara|nyanyi|youtube)\b/i.test(lower)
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

  // 7. Search Local Files vs Search Web (with interactive follow-up!)
  const isLocalFileIntent =
    /\b(file|folder|dokumen|explorer|file explorer|komputer|laptop|pc|drive|desktop|downloads?|documents?)\b/i.test(
      lower
    ) && /\b(cari|cariin|carikan|nyari|temukan|temuin|mana|dimana|di mana|taro|simpan|letak)\b/i.test(lower);

  if (isLocalFileIntent) {
    const fileQuery = cleanFiller(
      lower.replace(
        /\b(cari|cariin|carikan|nyari|temukan|temuin|mana|dimana|di mana|taro|simpan|letak|kemarin|tadi|file|folder|dokumen|di file explorer|di explorer|explorer|di komputer|di laptop|di pc|di desktop|di downloads?|di documents?|bernama|namanya)\b/gi,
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
            'File atau folder apa yang lagi dicari Bos?',
            'Boleh Bos, sebutin aja nama file atau foldernya!',
          ]),
      };
    }
    return {
      skillId: 'file_search',
      toolName: 'search_files',
      args: { query: fileQuery },
      nextPendingSlot: null,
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

  if (/\b(cari|cariin|carikan|nyari|search|googling)\b/i.test(lower)) {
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
    const engine = lower.includes('youtube') ? 'youtube' : 'google';
    return {
      skillId: 'web_search',
      toolName: 'search_web',
      args: { query: webQ, engine },
      nextPendingSlot: null,
      run: async () => searchWeb(webQ, engine),
      formatReply: () =>
        pick([
          `Udah aku cariin "${webQ}" di ${engine}, silakan dicek Bos!`,
          `Gas, hasil pencarian "${webQ}" udah kebuka di browser Bos!`,
        ]),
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

  // 9. Handle Pending Follow-up Answer! (e.g. Bot asked "Mau lagu apa?", user replies "mahalini")
  if (pendingSlot) {
    const slotValue = cleanFiller(lower);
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
          nextPendingSlot: null,
          run: async () => searchLocalFiles(slotValue, true),
          formatReply: (res) =>
            res.success ? `Ketemu Bos!\n${res.output}` : res.output,
        };
      }
      if (currentSlot === 'web_search') {
        return {
          skillId: 'web_search',
          toolName: 'search_web',
          args: { query: slotValue, engine: 'google' },
          nextPendingSlot: null,
          run: async () => searchWeb(slotValue, 'google'),
          formatReply: () => `Udah aku cariin "${slotValue}" di browser Bos!`,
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

  return null;
}

export interface BotCommandRequest {
  text: string;
  history?: LocalChatMessage[];
  enableLocalAiChat?: boolean;
  ollamaUrl?: string;
  ollamaModel?: string;
}

export async function runSkillBotOnly(
  reqOrText: string | BotCommandRequest,
  onToolEvent?: (event: ToolEvent) => void,
  onStreamChunk?: (chunk: string) => void
): Promise<{ reply: string; toolsExecuted: ToolEvent[] }> {
  const req: BotCommandRequest =
    typeof reqOrText === 'string' ? { text: reqOrText } : reqOrText;
  const userText = req.text;

  const matched = matchLocalSkill(userText);
  if (!matched) {
    if (req.enableLocalAiChat) {
      const history: LocalChatMessage[] =
        req.history && req.history.length > 0
          ? req.history
          : [{ role: 'user', content: userText }];
      const chatRes = await streamLocalChat(
        req.ollamaUrl || 'http://127.0.0.1:11434',
        req.ollamaModel || 'qwen2.5:3b',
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

  if (matched.nextPendingSlot !== undefined) {
    pendingSlot = matched.nextPendingSlot;
  } else if (matched.toolName !== 'ask_slot') {
    pendingSlot = null;
  }

  const res = await matched.run();
  const isPureChat =
    matched.toolName === 'chat_reply' ||
    matched.toolName === 'ask_slot' ||
    matched.toolName === 'get_time' ||
    matched.toolName === 'get_date';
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
