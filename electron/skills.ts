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
  'laptop',
  'komputer',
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
      /\b(ultron|bro|bos|cuy|bre|gan|bang|mas|kak|min|eh|hey|oi|woi|kuy|yuk|tolong|coba|dong|dongg|deh|ya|yah|nih|tuh|sih|lah|mah|kok|kan|kek|gitu|itu|ini|plis|please|sekarang|aja|dulu|bentar|dikit|banget|saya|aku|ku|kamu|mu|mau|pengen|pengin|ingin|butuh|perlu|buat|untuk|sama|lagi|yang|yg|nya)\b/gi,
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
  '• Telepon ChatGPT: "telepon ChatGPT" / "telponin GPT dong"',
  '• Putar lagu: "puter lagu dong mahalini" / "eh putar lagu cuy"',
  '• Buka aplikasi: "bukain chrome dong" / "wa ku buka cuy"',
  '• Cari file PC: "cariin file skripsi di explorer" / "file laporan di mana ya"',
  '• Cari di web: "googling resep nasi goreng" / "cari tutorial excel"',
  '• Kontrol media: "pause", "skip lagu", "suara gedein dikit", "berisik mute"',
  '• Info PC & Waktu: "ram ku sisa berapa", "tadi copy apa", "jam berapa"',
].join('\n');

export function matchLocalSkill(userText: string): SkillMatch | null {
  const raw = userText.trim();
  const normalized = normalizeTypos(raw);
  const lower = normalized.toLowerCase();
  if (!lower) return null;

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

  // 2. Call / Voice ChatGPT (any word order!)
  if (
    /\b(chat\s*gpt|chatgpt|gpt)\b/i.test(lower) &&
    /\b(telepon|telpon|nelpon|telponin|call|ngobrol|voice|suara|panggil|panggilin|curhat|ngomong)\b/i.test(
      lower
    )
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

  // 3. Stop Background Music / Mute / Volume / Media (checked regardless of word order!)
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

  if (/\b(next|selanjutnya|skip|ganti)\b/i.test(lower) && /\b(lagu|musik|track|video)?\b/i.test(lower) && /\b(lagu|musik|track|next|skip)\b/i.test(lower)) {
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
    /\b(volume|suara|audio|sound)\b/i.test(lower) &&
    /\b(besarin|gede|gedein|naik|naikkan|naikin|kencang|kencengin|kencangkan|tambah|kekecilan)\b/i.test(
      lower
    )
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
    /\b(volume|suara|audio|sound)\b/i.test(lower) &&
    /\b(kecilin|kecilkan|turun|turunkan|turunin|pelan|pelanin|pelankan|kurangin|kegedean|kekencengan)\b/i.test(
      lower
    )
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

  // 4. System Stats & Clipboard (flexible natural Indonesian!)
  if (
    (/\b(cek|cekin|status|info|kondisi|sisa|berapa|lemot|panas)\b/i.test(lower) &&
      /\b(pc|cpu|ram|memori|memory|komputer|laptop|sistem|windows)\b/i.test(lower))
  ) {
    return {
      skillId: 'system_stats',
      toolName: 'get_system_stats',
      args: {},
      run: async () => getSystemStats(),
      formatReply: (res) => `Ini kondisi PC kamu sekarang Bos:\n${res.output}`,
    };
  }

  if (/\b(clipboard|klipbord|copy|kopi|salin)\b/i.test(lower) && /\b(baca|cek|cekin|isi|lihat|liat|liatin|apa)\b/i.test(lower)) {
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

  // 6. Play Music (any word order: "puter lagu dong mahalini", "eh putar lagu cuy", "mahalini dong puter")
  const hasMusicVerb = /\b(putar|puter|putarin|puterin|setel|stel|setelin|mainkan|mainin|play|dengar|dengerin|nyalain|nyalakan)\b/i.test(
    lower
  );
  const hasMusicNoun = /\b(lagu|musik|lagunya|musiknya|song)\b/i.test(lower);
  if (hasMusicVerb || hasMusicNoun) {
    // Make sure it's not "buka aplikasi..."
    if (!/\b(buka|bukain|open|jalankan)\b/i.test(lower) || hasMusicNoun) {
      const stripped = cleanFiller(
        lower
          .replace(
            /\b(putar|puter|putarin|puterin|setel|stel|setelin|mainkan|mainin|play|dengar|dengerin|nyalain|nyalakan|lagu|musik|lagunya|musiknya|song|video|di youtube|di spotify|youtube|spotify)\b/gi,
            ' '
          )
      );
      const platform = lower.includes('spotify') ? 'spotify' : 'youtube';
      const finalQuery = stripped || 'lagu hits indonesia santai';
      return {
        skillId: 'music',
        toolName: 'play_music',
        args: { query: finalQuery, platform },
        run: async () => playMusic(finalQuery, platform),
        formatReply: (res) => {
          if (!res.success) return `Waduh Bos, gagal muter lagu: ${res.output}`;
          if (!stripped) {
            return pick([
              'Siap Bos! Aku puterin lagu hits santai dulu ya. Kalau mau request penyanyi atau judul tinggal bilang aja!',
              'Gas cuy! Lagi muterin musik santai di latar belakang buat nemenin kamu.',
            ]);
          }
          return pick([
            `Gas Bos! Langsung aku puterin "${stripped}" di ${platform === 'spotify' ? 'Spotify' : 'YouTube'}.`,
            `Siap Bos, "${stripped}" meluncur di latar belakang!`,
            `Oke Bos, lagi nyetel "${stripped}" sekarang!`,
          ]);
        },
      };
    }
  }

  // 7. Search Local Files vs Search Web (any word order!)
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
  }

  if (/\b(cari|cariin|carikan|nyari|search|googling)\b/i.test(lower)) {
    const webQ = cleanFiller(
      lower.replace(/\b(cari|cariin|carikan|nyari|search|googling|di google|di youtube|di browser|internet)\b/gi, ' ')
    );
    if (webQ) {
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

  // 8. Open Website or Windows App (any word order: "wa ku buka dong", "eh bukain chrome cuy")
  if (/\b(buka|bukain|bukakan|open|jalankan|jalanin|launch|tampilkan|tampilin)\b/i.test(lower)) {
    const target = cleanFiller(
      lower.replace(/\b(buka|bukain|bukakan|open|jalankan|jalanin|launch|tampilkan|tampilin|aplikasi|app|web|website)\b/gi, ' ')
    );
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

  // 9. Casual Greetings & Small Talk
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

export async function runSkillBotOnly(
  userText: string,
  onToolEvent?: (event: ToolEvent) => void,
  onStreamChunk?: (chunk: string) => void
): Promise<{ reply: string; toolsExecuted: ToolEvent[] }> {
  const matched = matchLocalSkill(userText);
  if (!matched) {
    const reply = pick([
      `Hmm aku belum nangkap perintah "${userText}" Bos. Coba sebut kayak "putar lagu...", "bukain Chrome", "cari file...", atau "telepon ChatGPT"!`,
      `Skill untuk "${userText}" belum ada nih Bos. Ketik "skill" buat lihat apa aja yang udah bisa aku kerjain!`,
    ]);
    onStreamChunk?.(reply);
    return { reply, toolsExecuted: [] };
  }

  const res = await matched.run();
  const isPureChat =
    matched.toolName === 'chat_reply' ||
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
