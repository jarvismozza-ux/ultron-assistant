import {
  captureScreen,
  getClipboardText,
  getSystemStats,
  mediaControl,
  openApp,
  openUrl,
  playMusic,
  runPowershell,
  searchWeb,
  setClipboardText,
  ToolResult,
} from './pcControl';
import type { ChatMessagePayload, ToolEvent, UltronChatRequest, UltronChatResponse } from './preload';

const SYSTEM_PROMPT = `Kamu adalah ULTRON, asisten AI lokal ala Jarvis yang cerdas, cepat, loyal, dan sedikit witty/futuristik yang berjalan langsung di PC Windows milik pengguna.
Aturan penting:
1. Jawablah dalam Bahasa Indonesia yang natural, ringkas, dan jelas (kecuali pengguna berbicara dalam bahasa lain).
2. Jika pengguna meminta melakukan sesuatu di PC (membuka aplikasi, memutar lagu/musik, mengontrol volume/media, mencari di Google/YouTube, membaca/mengisi clipboard, mengecek status PC, melihat isi layar, atau menjalankan perintah Windows), GUNAKAN tool yang tersedia. Jangan hanya menjawab "saya tidak bisa" kalau tool-nya ada.
3. Jika pengguna bertanya tentang apa yang ada di layar mereka ("lihat layar", "baca layar", "ini error apa", "baca pencarian ku"), panggil tool \`capture_screen\` jika gambar layar belum dilampirkan.
4. Setelah menjalankan tool, berikan konfirmasi singkat yang enak dibaca atau didengar lewat suara (hindari markdown yang terlalu panjang jika tidak perlu).`;

const OLLAMA_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'open_app',
      description:
        'Membuka aplikasi di Windows (misal: chrome, edge, spotify, notepad, calc, vscode, explorer, cmd, powershell, whatsapp, discord).',
      parameters: {
        type: 'object',
        properties: {
          app_name: { type: 'string', description: 'Nama aplikasi yang ingin dibuka' },
        },
        required: ['app_name'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'open_url',
      description: 'Membuka alamat website/URL tertentu di browser default.',
      parameters: {
        type: 'object',
        properties: {
          url: { type: 'string', description: 'URL lengkap, contoh: https://github.com' },
        },
        required: ['url'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_web',
      description: 'Mencari informasi di Google, YouTube, atau Bing lewat browser.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Kata kunci pencarian' },
          engine: {
            type: 'string',
            enum: ['google', 'youtube', 'bing'],
            description: 'Mesin pencari (default: google)',
          },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'play_music',
      description:
        'Memutar lagu atau musik berdasarkan judul/artis di YouTube atau Spotify.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Judul lagu dan/atau nama artis' },
          platform: {
            type: 'string',
            enum: ['youtube', 'spotify'],
            description: 'Platform musik (default: youtube)',
          },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'media_control',
      description:
        'Mengontrol pemutaran media & volume Windows (play/pause, next, previous, volume up/down, mute).',
      parameters: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            enum: ['play_pause', 'next', 'previous', 'volume_up', 'volume_down', 'mute'],
          },
        },
        required: ['action'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'run_powershell',
      description:
        'Menjalankan perintah PowerShell di Windows untuk kontrol sistem PC penuh (cek file, proses, jaringan, dll).',
      parameters: {
        type: 'object',
        properties: {
          command: { type: 'string', description: 'Perintah PowerShell yang akan dijalankan' },
        },
        required: ['command'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_clipboard',
      description: 'Membaca teks yang sedang tersimpan di clipboard Windows.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'set_clipboard',
      description: 'Menyalin teks ke clipboard Windows.',
      parameters: {
        type: 'object',
        properties: {
          text: { type: 'string', description: 'Teks yang akan disalin ke clipboard' },
        },
        required: ['text'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_system_stats',
      description: 'Mengecek status PC: CPU, RAM, OS, uptime, dan daftar jendela aplikasi yang sedang aktif.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'capture_screen',
      description:
        'Mengambil tangkapan layar (screenshot) PC saat ini untuk membaca dan memahami apa yang sedang tampil di layar pengguna.',
      parameters: {
        type: 'object',
        properties: {
          question: {
            type: 'string',
            description: 'Apa yang ingin diperiksa atau dibaca dari layar',
          },
        },
      },
    },
  },
];

export async function checkOllamaStatus(baseUrl: string): Promise<{ online: boolean; error?: string }> {
  try {
    const cleanUrl = baseUrl.replace(/\/+$/, '');
    const res = await fetch(`${cleanUrl}/api/tags`, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) {
      return { online: false, error: `HTTP ${res.status}` };
    }
    return { online: true };
  } catch (err: unknown) {
    return { online: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function listOllamaModels(baseUrl: string): Promise<string[]> {
  try {
    const cleanUrl = baseUrl.replace(/\/+$/, '');
    const res = await fetch(`${cleanUrl}/api/tags`, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return [];
    const data = (await res.json()) as { models?: Array<{ name: string }> };
    return (data.models || []).map((m) => m.name);
  } catch {
    return [];
  }
}

async function describeImageWithVisionModel(
  baseUrl: string,
  visionModel: string,
  imageBase64: string,
  question: string
): Promise<string> {
  const cleanUrl = baseUrl.replace(/\/+$/, '');
  const res = await fetch(`${cleanUrl}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: visionModel,
      stream: false,
      messages: [
        {
          role: 'user',
          content:
            question ||
            'Jelaskan secara detail apa yang terlihat di layar komputer ini dalam Bahasa Indonesia, termasuk teks penting, judul halaman, hasil pencarian, atau error jika ada.',
          images: [imageBase64],
        },
      ],
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Vision model (${visionModel}) error: ${errText}`);
  }

  const data = (await res.json()) as { message?: { content?: string } };
  return data.message?.content || 'Tidak ada deskripsi dari model vision.';
}

async function executeTool(
  name: string,
  args: Record<string, unknown>,
  baseUrl: string,
  activeModel: string,
  visionModel?: string
): Promise<ToolResult> {
  switch (name) {
    case 'open_app':
      return openApp(String(args.app_name || ''));
    case 'open_url':
      return openUrl(String(args.url || ''));
    case 'search_web':
      return searchWeb(String(args.query || ''), String(args.engine || 'google'));
    case 'play_music':
      return playMusic(String(args.query || ''), String(args.platform || 'youtube'));
    case 'media_control':
      return mediaControl(
        String(args.action || 'play_pause') as
          | 'play_pause'
          | 'next'
          | 'previous'
          | 'volume_up'
          | 'volume_down'
          | 'mute'
      );
    case 'run_powershell':
      return runPowershell(String(args.command || ''));
    case 'get_clipboard':
      return getClipboardText();
    case 'set_clipboard':
      return setClipboardText(String(args.text || ''));
    case 'get_system_stats':
      return getSystemStats();
    case 'capture_screen': {
      const shot = await captureScreen();
      if (!shot.success || !shot.imageBase64) return shot;

      const modelForVision = visionModel?.trim() || activeModel;
      try {
        const description = await describeImageWithVisionModel(
          baseUrl,
          modelForVision,
          shot.imageBase64,
          String(args.question || '')
        );
        return {
          success: true,
          output: `[Hasil analisis layar oleh ${modelForVision}]:\n${description}`,
          imageBase64: shot.imageBase64,
        };
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        return {
          success: false,
          output: `Screenshot berhasil diambil, namun gagal dianalisis oleh model vision (${modelForVision}). Pastikan kamu sudah install model vision di Ollama seperti 'ollama pull llama3.2-vision' atau 'ollama pull llava'. Detail: ${msg}`,
          imageBase64: shot.imageBase64,
        };
      }
    }
    default:
      return { success: false, output: `Tool tidak dikenal: ${name}` };
  }
}

interface OllamaApiMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  images?: string[];
  tool_calls?: Array<{
    function: {
      name: string;
      arguments: Record<string, unknown> | string;
    };
  }>;
}

export async function runUltronChat(
  req: UltronChatRequest,
  onToolEvent?: (event: ToolEvent) => void
): Promise<UltronChatResponse> {
  const cleanUrl = req.baseUrl.replace(/\/+$/, '');
  const toolsExecuted: ToolEvent[] = [];
  let capturedImage: string | undefined;

  const messages: OllamaApiMessage[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    ...req.messages.map((m) => ({
      role: m.role,
      content: m.content,
      ...(m.images?.length ? { images: m.images } : {}),
    })),
  ];

  // If user explicitly clicked "Screen" attachment, capture now
  if (req.attachScreen) {
    const shot = await captureScreen();
    if (shot.success && shot.imageBase64) {
      capturedImage = shot.imageBase64;
      const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user');
      if (lastUserMsg) {
        // If a separate vision model is specified and different from active model, pre-analyze
        if (req.visionModel && req.visionModel.trim() && req.visionModel !== req.model) {
          try {
            const desc = await describeImageWithVisionModel(
              cleanUrl,
              req.visionModel.trim(),
              shot.imageBase64,
              lastUserMsg.content
            );
            lastUserMsg.content += `\n\n[Konteks Layar Saat Ini]:\n${desc}`;
          } catch {
            lastUserMsg.images = [shot.imageBase64];
          }
        } else {
          lastUserMsg.images = [shot.imageBase64];
        }
      }
    }
  }

  let useTools = req.enablePcControl;
  const maxSteps = 5;

  for (let step = 0; step < maxSteps; step++) {
    const body: Record<string, unknown> = {
      model: req.model,
      stream: false,
      messages,
    };
    if (useTools) {
      body.tools = OLLAMA_TOOLS;
    }

    const res = await fetch(`${cleanUrl}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const errText = await res.text();
      // Fallback if model doesn't support native tool calling
      if (useTools && res.status === 400 && errText.toLowerCase().includes('tool')) {
        useTools = false;
        continue;
      }
      return {
        reply: '',
        toolsExecuted,
        capturedImage,
        error: `Ollama Error (${res.status}): ${errText}`,
      };
    }

    const data = (await res.json()) as {
      message?: OllamaApiMessage;
    };

    const assistantMsg = data.message;
    if (!assistantMsg) {
      return {
        reply: 'Maaf, tidak ada respons dari model Ollama.',
        toolsExecuted,
        capturedImage,
      };
    }

    messages.push(assistantMsg);

    const toolCalls = assistantMsg.tool_calls;
    if (!toolCalls || toolCalls.length === 0) {
      return {
        reply: assistantMsg.content || '(Selesai)',
        toolsExecuted,
        capturedImage,
      };
    }

    // Execute each tool requested by the model
    for (const tc of toolCalls) {
      const fnName = tc.function.name;
      let fnArgs: Record<string, unknown> = {};
      if (typeof tc.function.arguments === 'string') {
        try {
          fnArgs = JSON.parse(tc.function.arguments);
        } catch {
          fnArgs = {};
        }
      } else if (tc.function.arguments) {
        fnArgs = tc.function.arguments;
      }

      const result = await executeTool(
        fnName,
        fnArgs,
        cleanUrl,
        req.model,
        req.visionModel
      );

      if (result.imageBase64) {
        capturedImage = result.imageBase64;
      }

      const event: ToolEvent = {
        name: fnName,
        args: fnArgs,
        output: result.output,
        success: result.success,
      };
      toolsExecuted.push(event);
      onToolEvent?.(event);

      messages.push({
        role: 'tool',
        content: result.output,
      });
    }
  }

  const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant');
  return {
    reply: lastAssistant?.content || 'Perintah telah dijalankan.',
    toolsExecuted,
    capturedImage,
  };
}
