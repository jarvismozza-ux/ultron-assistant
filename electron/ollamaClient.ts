import {
  captureScreen,
  getClipboardText,
  getSystemStats,
  mediaControl,
  openApp,
  openUrl,
  playMusic,
  runPowershell,
  searchLocalFiles,
  searchWeb,
  setClipboardText,
  ToolResult,
} from './pcControl';
import { runGeminiChat, runOpenAIChat } from './cloudClients';
import { runSkillBotOnly } from './skills';
import type { ChatMessagePayload, ToolEvent, UltronChatRequest, UltronChatResponse } from './preload';

const SYSTEM_PROMPT = `Kamu ULTRON, asisten AI pribadi ala Jarvis yang cerdas, karismatik, jenaka, dan sigap di PC Windows milik Bos.
Gaya bicara: Pakai Bahasa Indonesia santai yang natural, akrab, dan seru (panggil pengguna "Bos"), jangan kaku seperti robot atau terjemahan. Jawab singkat 1-3 kalimat yang asik didengar lewat suara.
ATURAN AKSI: Jika Bos menyuruh melakukan aksi PC (putar lagu/musik, buka aplikasi/website, cari di Google/YouTube, kontrol volume/media, PowerShell, clipboard, status PC, atau baca layar), WAJIB panggil tool yang sesuai SEKARANG.`;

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
      name: 'search_files',
      description: 'Cari file atau folder lokal di PC Windows dan buka File Explorer.',
      parameters: {
        type: 'object',
        properties: { query: { type: 'string' } },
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
    case 'search_files':
      return searchLocalFiles(String(args.query || ''), true);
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

  if (req.provider === 'bot') {
    const lastUserText =
      [...req.messages].reverse().find((m) => m.role === 'user')?.content || '';
    const res = await runSkillBotOnly(lastUserText, onToolEvent, onStreamChunk);
    activeAbortController = null;
    return {
      reply: res.reply,
      toolsExecuted: res.toolsExecuted,
    };
  }

  if (req.provider === 'openai') {
    try {
      return await runOpenAIChat(
        req,
        SYSTEM_PROMPT,
        OLLAMA_TOOLS,
        executeTool,
        tryIntentFallback,
        activeAbortController.signal,
        onToolEvent,
        onStreamChunk
      );
    } catch (err: unknown) {
      return {
        reply: '',
        toolsExecuted: [],
        error:
          err instanceof Error && err.name === 'AbortError'
            ? 'Permintaan dibatalkan.'
            : `Gagal menghubungi OpenAI: ${err instanceof Error ? err.message : String(err)}`,
      };
    } finally {
      activeAbortController = null;
    }
  }

  if (req.provider === 'gemini') {
    try {
      return await runGeminiChat(
        req,
        SYSTEM_PROMPT,
        OLLAMA_TOOLS,
        executeTool,
        tryIntentFallback,
        activeAbortController.signal,
        onToolEvent,
        onStreamChunk
      );
    } catch (err: unknown) {
      return {
        reply: '',
        toolsExecuted: [],
        error:
          err instanceof Error && err.name === 'AbortError'
            ? 'Permintaan dibatalkan.'
            : `Gagal menghubungi Gemini: ${err instanceof Error ? err.message : String(err)}`,
      };
    } finally {
      activeAbortController = null;
    }
  }

  const messages: OllamaApiMessage[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    ...req.messages.map((m) => ({
      role: m.role,
      content: m.content,
      ...(m.images?.length ? { images: m.images } : {}),
    })),
  ];

  // If user explicitly clicked "Screen" attachment or Live Layar is active, capture now
  if (req.attachScreen) {
    const shot = await captureScreen();
    if (shot.success && shot.imageBase64) {
      capturedImage = shot.imageBase64;
      const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user');
      if (lastUserMsg) {
        const isVisionName = (name: string) =>
          /vision|llava|vl|moondream|minicpm|gemma3/i.test(name);

        let targetVision = req.visionModel?.trim() || '';
        if (!targetVision && !isVisionName(req.model)) {
          const installed = await listOllamaModels(cleanUrl);
          targetVision = installed.find(isVisionName) || '';
        }

        if (targetVision && targetVision !== req.model) {
          try {
            const desc = await describeImageWithVisionModel(
              cleanUrl,
              targetVision,
              shot.imageBase64,
              lastUserMsg.content
            );
            lastUserMsg.content += `\n\n[Konteks Layar Saat Ini]:\n${desc}`;
          } catch (err: unknown) {
            return {
              reply: '',
              toolsExecuted,
              capturedImage,
              error: `Model vision Ollama (${targetVision}) gagal membaca layar: ${
                err instanceof Error ? err.message : String(err)
              }`,
            };
          }
        } else if (isVisionName(req.model) || targetVision === req.model) {
          lastUserMsg.images = [shot.imageBase64];
        } else {
          return {
            reply: '',
            toolsExecuted,
            capturedImage,
            error:
              'Model Ollama yang aktif saat ini hanya mendukung teks (tidak punya Vision). Install model vision dulu (`ollama pull llama3.2-vision`) lalu pilih di Settings -> Model Vision, atau pakai **Gemini / GPT** di Settings!',
          };
        }
      }
    }
  }

  const lastUserRaw = [...messages].reverse().find((m) => m.role === 'user')?.content || '';
  let useTools = req.enablePcControl && needsPcTools(lastUserRaw);
  const maxSteps = 5;

  // Instant pre-router: execute obvious PC commands immediately (<100ms) and reply without LLM lag
  if (req.enablePcControl && !req.attachScreen && lastUserRaw) {
    const instant = await tryIntentFallback(
      lastUserRaw,
      cleanUrl,
      req.model,
      req.visionModel,
      onToolEvent
    );
    if (instant) {
      toolsExecuted.push(instant.event);
      if (instant.imageBase64) capturedImage = instant.imageBase64;
      // For fast direct actions (open app/url, music, media, search), reply immediately in 0.1s!
      if (instant.event.name !== 'capture_screen' && instant.event.name !== 'get_system_stats') {
        const quickReply = buildInstantReply(instant.event);
        onStreamChunk?.(quickReply);
        return {
          reply: quickReply,
          toolsExecuted,
          capturedImage,
        };
      }
      const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user');
      if (lastUserMsg) {
        lastUserMsg.content += `\n\n[Sistem sudah menjalankan aksi: ${instant.event.name} -> ${instant.event.output}. Ringkas hasilnya ke Bos dengan gaya santai!]`;
      }
      useTools = false;
    }
  }

  try {
    for (let step = 0; step < maxSteps; step++) {
      const body: Record<string, unknown> = {
        model: req.model,
        stream: true,
        keep_alive: '15m',
        options: { num_ctx: 2048, num_predict: 220 },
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
    gmail: 'https://mail.google.com',
    netflix: 'https://www.netflix.com',
    'whatsapp web': 'https://web.whatsapp.com',
  };

  let fnName: string | null = null;
  let fnArgs: Record<string, unknown> = {};

  const musicMatch = lower.match(
    /(?:putar|putarin|setel|mainkan|play|dengar|dengerin)\s+(?:lagu|musik|video|youtube)?\s*(.+)/i
  );
  const ytOpenMatch = lower.match(/(?:buka|bukain|open)\s+youtube(?:\s+(.+))?/i);
  const openAnyMatch = lower.match(
    /^(?:tolong\s+|coba\s+|ultron\s+)?(?:buka|bukain|open|jalankan|launch)\s+(.+)/i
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
  } else if (openAnyMatch && openAnyMatch[1]) {
    const target = openAnyMatch[1]
      .replace(/\b(aplikasi|app|dong|tolong|ya|sekarang|plis|please|saya|ku)\b/gi, '')
      .trim();
    if (WEB_SHORTCUTS[target]) {
      fnName = 'open_url';
      fnArgs = { url: WEB_SHORTCUTS[target] };
    } else if (/^https?:\/\/|^[a-z0-9-]+\.(com|id|org|net|io|ai|co)/i.test(target)) {
      fnName = 'open_url';
      fnArgs = { url: target };
    } else if (target) {
      fnName = 'open_app';
      fnArgs = { app_name: target };
    }
  } else if (searchMatch && searchMatch[1]) {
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
        fnName = 'search_files';
        fnArgs = { query: fileQuery };
      }
    } else {
      fnName = 'search_web';
      fnArgs = {
        query: rawQ.replace(/\b(di google|di youtube|dong|tolong)\b/gi, '').trim(),
        engine: lower.includes('youtube') ? 'youtube' : 'google',
      };
    }
  } else if (
    /(layar|screen|screenshot|tampilan|monitor|pencarian)/i.test(lower) &&
    /(lihat|liat|lihatin|baca|bacain|cek|pantau|jelaskan|tampil|buka apa|ada apa|live)/i.test(lower)
  ) {
    fnName = 'capture_screen';
    fnArgs = { question: userText };
  } else if (/(cek|status|info)\s+(pc|cpu|ram|komputer|laptop|sistem)/i.test(lower)) {
    fnName = 'get_system_stats';
  } else if (/(baca|cek|isi)\s+clipboard/i.test(lower)) {
    fnName = 'get_clipboard';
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

function needsPcTools(text: string): boolean {
  return /(buka|bukain|open|jalankan|launch|tutup|matikan|restart|putar|putarin|setel|mainkan|play|pause|jeda|next|volume|suara|mute|bisukan|cari|search|googling|youtube|spotify|chrome|edge|whatsapp|discord|notepad|calc|kalkulator|vscode|folder|file|layar|screen|screenshot|pencarian|clipboard|salin|copy|cpu|ram|baterai|pc|komputer|laptop|sistem|powershell|cmd|terminal|http|www\.|\.com)/i.test(
    text
  );
}

function buildInstantReply(event: ToolEvent): string {
  if (!event.success) {
    return `Waduh Bos, agak nyangkut nih: ${event.output}`;
  }
  switch (event.name) {
    case 'open_app': {
      const app = String(event.args.app_name || 'aplikasi');
      return `Siap Bos, ${app} udah langsung meluncur di layar!`;
    }
    case 'open_url':
      return `Beres Bos, halaman webnya udah kebuka di browser!`;
    case 'play_music': {
      const q = String(event.args.query || 'lagu');
      return `Gas Bos, langsung aku puterin "${q}" buat nemenin kamu!`;
    }
    case 'search_files':
      return `Beres Bos! ${event.output}`;
    case 'search_web': {
      const q = String(event.args.query || '');
      return `Udah aku cariin "${q}" di browser, silakan dicek Bos!`;
    }
    case 'media_control':
      return `Siap Bos, kontrol media udah diatur!`;
    default:
      return `Beres Bos! ${event.output}`;
  }
}


