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

const SYSTEM_PROMPT = `Kamu ULTRON, asisten AI lokal ala Jarvis di PC Windows. Jawab ringkas dan natural dalam Bahasa Indonesia.
ATURAN WAJIB: Jika pengguna meminta aksi PC (putar lagu/musik, buka YouTube/website/aplikasi, cari di Google/YouTube, kontrol volume/media, PowerShell, clipboard, status PC, atau lihat/baca layar), WAJIB panggil tool yang sesuai SEKARANG. Jangan hanya menjawab teks tanpa memanggil tool!`;

const OLLAMA_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'open_app',
      description: 'Buka aplikasi Windows (chrome, spotify, notepad, calc, vscode, dll).',
      parameters: {
        type: 'object',
        properties: { app_name: { type: 'string' } },
        required: ['app_name'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'open_url',
      description: 'Buka URL di browser.',
      parameters: {
        type: 'object',
        properties: { url: { type: 'string' } },
        required: ['url'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'search_web',
      description: 'Cari di Google, YouTube, atau Bing.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string' },
          engine: { type: 'string', enum: ['google', 'youtube', 'bing'] },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'play_music',
      description: 'Putar lagu di YouTube atau Spotify.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string' },
          platform: { type: 'string', enum: ['youtube', 'spotify'] },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'media_control',
      description: 'Kontrol media & volume Windows.',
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
      description: 'Jalankan perintah PowerShell Windows.',
      parameters: {
        type: 'object',
        properties: { command: { type: 'string' } },
        required: ['command'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_clipboard',
      description: 'Baca teks clipboard Windows.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'set_clipboard',
      description: 'Salin teks ke clipboard.',
      parameters: {
        type: 'object',
        properties: { text: { type: 'string' } },
        required: ['text'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_system_stats',
      description: 'Cek CPU, RAM, OS, dan jendela aktif.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'capture_screen',
      description: 'Ambil dan baca isi layar PC saat ini.',
      parameters: {
        type: 'object',
        properties: { question: { type: 'string' } },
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

let activeAbortController: AbortController | null = null;

export function abortActiveChat() {
  if (activeAbortController) {
    activeAbortController.abort();
    activeAbortController = null;
  }
}

export async function runUltronChat(
  req: UltronChatRequest,
  onToolEvent?: (event: ToolEvent) => void,
  onStreamChunk?: (chunk: string) => void
): Promise<UltronChatResponse> {
  const cleanUrl = req.baseUrl.replace(/\/+$/, '');
  const toolsExecuted: ToolEvent[] = [];
  let capturedImage: string | undefined;

  abortActiveChat();
  activeAbortController = new AbortController();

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

  try {
    for (let step = 0; step < maxSteps; step++) {
      const body: Record<string, unknown> = {
        model: req.model,
        stream: true,
        keep_alive: '15m',
        options: { num_ctx: 4096 },
        messages,
      };
      if (useTools) {
        body.tools = OLLAMA_TOOLS;
      }

      const timeoutSignal = AbortSignal.timeout(120000);
      const combinedSignal = AbortSignal.any([activeAbortController.signal, timeoutSignal]);

      const res = await fetch(`${cleanUrl}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: combinedSignal,
      });

      if (!res.ok) {
        const errText = await res.text();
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

      if (!res.body) {
        return {
          reply: '',
          toolsExecuted,
          capturedImage,
          error: 'Ollama tidak mengembalikan stream respons.',
        };
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let fullContent = '';
      let collectedToolCalls: NonNullable<OllamaApiMessage['tool_calls']> = [];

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
              message?: OllamaApiMessage;
              error?: string;
            };
            if (parsed.error) {
              return {
                reply: fullContent,
                toolsExecuted,
                capturedImage,
                error: `Ollama Error: ${parsed.error}`,
              };
            }
            if (parsed.message?.content) {
              fullContent += parsed.message.content;
              onStreamChunk?.(fullContent);
            }
            if (parsed.message?.tool_calls?.length) {
              collectedToolCalls = collectedToolCalls.concat(parsed.message.tool_calls);
            }
          } catch {
            // ignore malformed partial line
          }
        }
      }

      const assistantMsg: OllamaApiMessage = {
        role: 'assistant',
        content: fullContent,
        ...(collectedToolCalls.length ? { tool_calls: collectedToolCalls } : {}),
      };
      messages.push(assistantMsg);

      if (collectedToolCalls.length === 0) {
        if (req.enablePcControl && toolsExecuted.length === 0) {
          const lastUserText =
            [...req.messages].reverse().find((m) => m.role === 'user')?.content?.trim() || '';
          const fallback = await tryIntentFallback(
            lastUserText,
            cleanUrl,
            req.model,
            req.visionModel,
            onToolEvent
          );
          if (fallback) {
            toolsExecuted.push(fallback.event);
            if (fallback.imageBase64) capturedImage = fallback.imageBase64;
          }
        }
        return {
          reply: fullContent || '(Selesai)',
          toolsExecuted,
          capturedImage,
        };
      }

      const toolCalls = collectedToolCalls;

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
  } catch (err: unknown) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    const isTimeout = err instanceof Error && err.name === 'TimeoutError';
    return {
      reply: '',
      toolsExecuted,
      capturedImage,
      error: isTimeout
        ? 'Waktu habis (timeout) menunggu Ollama. Coba pakai model yang lebih ringan seperti qwen2.5:3b.'
        : isAbort
          ? 'Permintaan dibatalkan.'
          : `Gagal terhubung ke Ollama: ${err instanceof Error ? err.message : String(err)}`,
    };
  } finally {
    activeAbortController = null;
  }
}

async function tryIntentFallback(
  userText: string,
  baseUrl: string,
  activeModel: string,
  visionModel?: string,
  onToolEvent?: (event: ToolEvent) => void
): Promise<{ event: ToolEvent; imageBase64?: string } | null> {
  const lower = userText.toLowerCase().trim();
  if (!lower) return null;

  let fnName: string | null = null;
  let fnArgs: Record<string, unknown> = {};

  const musicMatch = lower.match(
    /(?:putar|putarin|setel|mainkan|play|dengar|dengerin)\s+(?:lagu|musik|video|youtube)?\s*(.+)/i
  );
  const ytOpenMatch = lower.match(/(?:buka|bukain|open)\s+youtube(?:\s+(.+))?/i);
  const appMatch = lower.match(
    /(?:buka|bukain|open)\s+(chrome|google chrome|edge|spotify|notepad|kalkulator|calculator|calc|vscode|vs code|explorer|cmd|terminal|powershell|whatsapp|discord|settings|pengaturan)/i
  );
  const searchMatch = lower.match(/(?:cari|carikan|search|googling)\s+(.+)/i);

  if (musicMatch && musicMatch[1]) {
    const query = musicMatch[1]
      .replace(/\b(di youtube|di spotify|dong|tolong|ya|plis|please)\b/gi, '')
      .trim();
    if (query) {
      fnName = 'play_music';
      fnArgs = {
        query,
        platform: lower.includes('spotify') ? 'spotify' : 'youtube',
      };
    }
  } else if (ytOpenMatch) {
    const query = (ytOpenMatch[1] || '')
      .replace(/\b(dong|tolong|ya|dan putar|putar)\b/gi, '')
      .trim();
    if (query) {
      fnName = 'play_music';
      fnArgs = { query, platform: 'youtube' };
    } else {
      fnName = 'open_url';
      fnArgs = { url: 'https://www.youtube.com' };
    }
  } else if (appMatch && appMatch[1]) {
    fnName = 'open_app';
    fnArgs = { app_name: appMatch[1] };
  } else if (searchMatch && searchMatch[1]) {
    fnName = 'search_web';
    fnArgs = {
      query: searchMatch[1].replace(/\b(di google|di youtube|dong|tolong)\b/gi, '').trim(),
      engine: lower.includes('youtube') ? 'youtube' : 'google',
    };
  } else if (/(pause|jeda|stop lagu|berhenti lagu)/i.test(lower)) {
    fnName = 'media_control';
    fnArgs = { action: 'play_pause' };
  } else if (/(lagu selanjutnya|next lagu|next track)/i.test(lower)) {
    fnName = 'media_control';
    fnArgs = { action: 'next' };
  } else if (/(besarin|naikkan|kencangkan)\s+(suara|volume)/i.test(lower)) {
    fnName = 'media_control';
    fnArgs = { action: 'volume_up' };
  } else if (/(kecilin|kecilkan|turunkan)\s+(suara|volume)/i.test(lower)) {
    fnName = 'media_control';
    fnArgs = { action: 'volume_down' };
  } else if (/(mute|bisukan)\s*(suara|volume)?/i.test(lower)) {
    fnName = 'media_control';
    fnArgs = { action: 'mute' };
  }

  if (!fnName) return null;

  const result = await executeTool(fnName, fnArgs, baseUrl, activeModel, visionModel);
  const event: ToolEvent = {
    name: fnName,
    args: fnArgs,
    output: result.output,
    success: result.success,
  };
  onToolEvent?.(event);
  return { event, imageBase64: result.imageBase64 };
}

