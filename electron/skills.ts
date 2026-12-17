import {
  getClipboardText,
  getSystemStats,
  mediaControl,
  openApp,
  openUrl,
  playMusic,
  searchLocalFiles,
  searchWeb,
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
  '• Buka aplikasi: "buka Chrome", "buka WhatsApp", "buka CapCut"',
  '• Putar lagu: "putar lagu Coldplay", "setel musik di Spotify"',
  '• Cari file PC: "cari file skripsi di file explorer"',
  '• Cari di web: "cari resep nasi goreng"',
  '• Kontrol media: "pause", "next lagu", "volume naik", "mute"',
  '• Telepon ChatGPT: "telepon ChatGPT" / "ngobrol sama ChatGPT"',
  '• Sistem PC: "cek status PC", "baca clipboard"',
].join('\n');

export function matchLocalSkill(userText: string): SkillMatch | null {
  const raw = userText.trim();
  const lower = raw.toLowerCase();
  if (!lower) return null;

  // 1. Help / List Skills
  if (/^(skill|skills|bantuan|help|bisa apa|menu|perintah)/i.test(lower)) {
    return {
      skillId: 'help',
      toolName: 'list_skills',
      args: {},
      run: async () => ({ success: true, output: SKILL_LIST_INFO }),
      formatReply: () => `Ini daftar skill yang udah bisa aku jalanin Bos:\n${SKILL_LIST_INFO}`,
    };
  }

  // 2. Telepon / Voice ChatGPT
  if (/(telepon|telpon|call|ngobrol|voice)\s*(sama|ke|dengan)?\s*(chat\s*gpt|gpt)/i.test(lower)) {
    return {
      skillId: 'chatgpt_voice',
      toolName: 'open_url',
      args: { url: 'https://chatgpt.com' },
      run: async () => openUrl('https://chatgpt.com'),
      formatReply: (res) =>
        res.success
          ? 'Siap Bos, ChatGPT udah aku bukain! Tinggal klik ikon Voice / telepon di pojok kanan bawah ChatGPT buat ngobrol.'
          : `Gagal buka ChatGPT Bos: ${res.output}`,
    };
  }

  // 3. Play Music (YouTube / Spotify)
  const musicMatch = lower.match(
    /(?:putar|putarin|setel|mainkan|play|dengar|dengerin)\s+(?:lagu|musik|video|youtube)?\s*(.+)/i
  );
  if (musicMatch && musicMatch[1]) {
    const query = musicMatch[1]
      .replace(/\b(di youtube|di spotify|dong|tolong|ya|plis|please)\b/gi, '')
      .trim();
    if (query) {
      const platform = lower.includes('spotify') ? 'spotify' : 'youtube';
      return {
        skillId: 'music',
        toolName: 'play_music',
        args: { query, platform },
        run: async () => playMusic(query, platform),
        formatReply: (res) =>
          res.success
            ? `Gas Bos, langsung aku puterin "${query}" di ${platform === 'spotify' ? 'Spotify' : 'YouTube'}!`
            : `Waduh Bos, gagal muter lagu: ${res.output}`,
      };
    }
  }

  // 4. Open YouTube + optional query
  const ytOpenMatch = lower.match(/(?:buka|bukain|open)\s+youtube(?:\s+(.+))?/i);
  if (ytOpenMatch) {
    const query = (ytOpenMatch[1] || '')
      .replace(/\b(dong|tolong|ya|dan putar|putar)\b/gi, '')
      .trim();
    if (query) {
      return {
        skillId: 'music',
        toolName: 'play_music',
        args: { query, platform: 'youtube' },
        run: async () => playMusic(query, 'youtube'),
        formatReply: () => `Siap Bos, langsung muterin "${query}" di YouTube!`,
      };
    }
    return {
      skillId: 'open_web',
      toolName: 'open_url',
      args: { url: 'https://www.youtube.com' },
      run: async () => openUrl('https://www.youtube.com'),
      formatReply: () => 'Siap Bos, YouTube udah kebuka di browser!',
    };
  }

  // 5. Open Website or Windows App
  const openAnyMatch = lower.match(
    /^(?:tolong\s+|coba\s+|ultron\s+)?(?:buka|bukain|open|jalankan|launch)\s+(.+)/i
  );
  if (openAnyMatch && openAnyMatch[1]) {
    const target = openAnyMatch[1]
      .replace(/\b(aplikasi|app|dong|tolong|ya|sekarang|plis|please|saya|ku)\b/gi, '')
      .trim();
    if (WEB_SHORTCUTS[target]) {
      const url = WEB_SHORTCUTS[target];
      return {
        skillId: 'open_web',
        toolName: 'open_url',
        args: { url },
        run: async () => openUrl(url),
        formatReply: () => `Beres Bos, ${target} udah langsung kebuka di browser!`,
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
            ? `Siap Bos, ${target} udah langsung meluncur di layar!`
            : `Waduh Bos, ${res.output}`,
      };
    }
  }

  // 6. Search Local Files vs Search Web
  const searchMatch = lower.match(/(?:cari|carikan|search|googling)\s+(.+)/i);
  if (searchMatch && searchMatch[1]) {
    const rawQ = searchMatch[1];
    const isLocalFileSearch =
      /\b(file|folder|dokumen|explorer|file explorer|komputer|laptop|pc|drive|desktop|downloads?|documents?)\b/i.test(
        lower
      );
    if (isLocalFileSearch) {
      const fileQuery = rawQ
        .replace(
          /\b(file|folder|dokumen|di file explorer|di explorer|file explorer|di komputer|di laptop|di pc|di desktop|di downloads?|di documents?|dong|tolong|saya|ku|yg|yang|bernama|namanya)\b/gi,
          ''
        )
        .trim();
      if (fileQuery) {
        return {
          skillId: 'file_search',
          toolName: 'search_files',
          args: { query: fileQuery },
          run: async () => searchLocalFiles(fileQuery, true),
          formatReply: (res) =>
            res.success ? `Ketemu Bos!\n${res.output}` : res.output,
        };
      }
    } else {
      const webQ = rawQ.replace(/\b(di google|di youtube|dong|tolong)\b/gi, '').trim();
      const engine = lower.includes('youtube') ? 'youtube' : 'google';
      return {
        skillId: 'web_search',
        toolName: 'search_web',
        args: { query: webQ, engine },
        run: async () => searchWeb(webQ, engine),
        formatReply: () => `Udah aku cariin "${webQ}" di ${engine}, silakan dicek Bos!`,
      };
    }
  }

  // 7. System Stats & Clipboard
  if (/(cek|status|info)\s+(pc|cpu|ram|komputer|laptop|sistem)/i.test(lower)) {
    return {
      skillId: 'system_stats',
      toolName: 'get_system_stats',
      args: {},
      run: async () => getSystemStats(),
      formatReply: (res) => `Ini kondisi PC kamu sekarang Bos:\n${res.output}`,
    };
  }
  if (/(baca|cek|isi)\s+clipboard/i.test(lower)) {
    return {
      skillId: 'clipboard',
      toolName: 'get_clipboard',
      args: {},
      run: async () => getClipboardText(),
      formatReply: (res) => res.output,
    };
  }

  // 8. Media Controls
  if (/(pause|jeda|stop lagu|berhenti lagu|lanjut lagu)/i.test(lower)) {
    return {
      skillId: 'media',
      toolName: 'media_control',
      args: { action: 'play_pause' },
      run: async () => mediaControl('play_pause'),
      formatReply: () => 'Siap Bos, play/pause udah diatur!',
    };
  }
  if (/(lagu selanjutnya|next lagu|next track)/i.test(lower)) {
    return {
      skillId: 'media',
      toolName: 'media_control',
      args: { action: 'next' },
      run: async () => mediaControl('next'),
      formatReply: () => 'Gas ke lagu berikutnya Bos!',
    };
  }
  if (/(besarin|naikkan|kencangkan)\s+(suara|volume)/i.test(lower)) {
    return {
      skillId: 'media',
      toolName: 'media_control',
      args: { action: 'volume_up' },
      run: async () => mediaControl('volume_up'),
      formatReply: () => 'Volume udah dinaikkin Bos!',
    };
  }
  if (/(kecilin|kecilkan|turunkan)\s+(suara|volume)/i.test(lower)) {
    return {
      skillId: 'media',
      toolName: 'media_control',
      args: { action: 'volume_down' },
      run: async () => mediaControl('volume_down'),
      formatReply: () => 'Volume udah dikecilin Bos!',
    };
  }
  if (/(mute|bisukan)\s*(suara|volume)?/i.test(lower)) {
    return {
      skillId: 'media',
      toolName: 'media_control',
      args: { action: 'mute' },
      run: async () => mediaControl('mute'),
      formatReply: () => 'Suara di-mute dulu Bos!',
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
    const reply =
      'Belum ada skill untuk perintah itu Bos (Mode Bot Cepat tidak pakai otak AI). Coba ketik "skill" untuk lihat daftar perintah, atau pindah ke Gemini/GPT/Ollama di Settings!';
    onStreamChunk?.(reply);
    return { reply, toolsExecuted: [] };
  }

  const res = await matched.run();
  const event: ToolEvent = {
    name: matched.toolName,
    args: matched.args,
    output: res.output,
    success: res.success,
  };
  onToolEvent?.(event);

  const reply = matched.formatReply(res);
  onStreamChunk?.(reply);
  return { reply, toolsExecuted: [event] };
}
