import { captureScreen, ToolResult } from './pcControl';
import type { ToolEvent, UltronChatRequest, UltronChatResponse } from './preload';

export interface ToolDef {
  type: string;
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export type ExecuteToolFn = (
  name: string,
  args: Record<string, unknown>,
  baseUrl: string,
  activeModel: string,
  visionModel?: string
) => Promise<ToolResult>;

export type IntentFallbackFn = (
  userText: string,
  baseUrl: string,
  activeModel: string,
  visionModel?: string,
  onToolEvent?: (event: ToolEvent) => void
) => Promise<{ event: ToolEvent; imageBase64?: string } | null>;

// ─────────────────────────────────────────────────────────────────────────────
// OpenAI (GPT) Client with SSE Streaming, Vision & Tool Calling
// ─────────────────────────────────────────────────────────────────────────────
export async function runOpenAIChat(
  req: UltronChatRequest,
  systemPrompt: string,
  tools: ToolDef[],
  executeTool: ExecuteToolFn,
  tryIntentFallback: IntentFallbackFn,
  signal: AbortSignal,
  onToolEvent?: (event: ToolEvent) => void,
  onStreamChunk?: (chunk: string) => void
): Promise<UltronChatResponse> {
  const apiKey = req.apiKey?.trim();
  if (!apiKey) {
    return {
      reply: '',
      toolsExecuted: [],
      error: 'API Key OpenAI belum diisi. Masukkan di Settings (ikon gerigi).',
    };
  }

  const toolsExecuted: ToolEvent[] = [];
  let capturedImage: string | undefined;

  type OpenAIMessage =
    | { role: 'system' | 'assistant'; content: string; tool_calls?: unknown[] }
    | { role: 'user'; content: string | Array<Record<string, unknown>> }
    | { role: 'tool'; tool_call_id: string; content: string };

  const messages: OpenAIMessage[] = [
    { role: 'system', content: systemPrompt },
    ...req.messages.map((m) => ({
      role: m.role as 'user' | 'assistant',
      content: m.content,
    })),
  ];

  const lastUserRawText =
    [...req.messages].reverse().find((m) => m.role === 'user')?.content || '';
  const wantsScreen =
    req.attachScreen ||
    (/(layar|screen|screenshot|tampilan|monitor|pencarian)/i.test(lastUserRawText) &&
      /(lihat|liat|lihatin|baca|bacain|cek|pantau|jelaskan|tampil|buka apa|ada apa|live)/i.test(
        lastUserRawText
      ));

  // Screen Awareness attachment
  if (wantsScreen) {
    const shot = await captureScreen();
    if (shot.success && shot.imageBase64) {
      capturedImage = shot.imageBase64;
      const lastUser = [...messages].reverse().find((m) => m.role === 'user') as
        | { role: 'user'; content: string | Array<Record<string, unknown>> }
        | undefined;
      if (lastUser) {
        const textPart = typeof lastUser.content === 'string' ? lastUser.content : 'Baca layar ini.';
        lastUser.content = [
          { type: 'text', text: textPart },
          {
            type: 'image_url',
            image_url: { url: `data:image/jpeg;base64,${shot.imageBase64}` },
          },
        ];
      }
    }
  }

  let useTools = req.enablePcControl;

  // Instant pre-router
  if (req.enablePcControl && !req.attachScreen) {
    const lastUser = [...messages].reverse().find((m) => m.role === 'user');
    if (lastUser && typeof lastUser.content === 'string') {
      const instant = await tryIntentFallback(
        lastUser.content,
        req.baseUrl,
        req.model,
        req.visionModel,
        onToolEvent
      );
      if (instant) {
        toolsExecuted.push(instant.event);
        if (instant.imageBase64) capturedImage = instant.imageBase64;
        lastUser.content += `\n\n[Sistem sudah menjalankan aksi: ${instant.event.name} -> ${instant.event.output}. Berikan reaksi singkat yang seru & natural ke Bos!]`;
        useTools = false;
      }
    }
  }

  const maxSteps = 5;
  for (let step = 0; step < maxSteps; step++) {
    const body: Record<string, unknown> = {
      model: req.model || 'gpt-4o-mini',
      stream: true,
      max_tokens: 512,
      messages,
    };
    if (useTools) {
      body.tools = tools;
    }

    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.any([signal, AbortSignal.timeout(60000)]),
    });

    if (!res.ok) {
      const errText = await res.text();
      return {
        reply: '',
        toolsExecuted,
        capturedImage,
        error: `OpenAI Error (${res.status}): ${errText}`,
      };
    }

    if (!res.body) {
      return { reply: '', toolsExecuted, capturedImage, error: 'OpenAI stream kosong.' };
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullContent = '';
    const toolCallMap = new Map<number, { id: string; name: string; arguments: string }>();

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const payload = trimmed.slice(5).trim();
        if (payload === '[DONE]') continue;

        try {
          const parsed = JSON.parse(payload) as {
            choices?: Array<{
              delta?: {
                content?: string;
                tool_calls?: Array<{
                  index: number;
                  id?: string;
                  function?: { name?: string; arguments?: string };
                }>;
              };
            }>;
          };
          const delta = parsed.choices?.[0]?.delta;
          if (delta?.content) {
            fullContent += delta.content;
            onStreamChunk?.(fullContent);
          }
          if (delta?.tool_calls) {
            for (const tc of delta.tool_calls) {
              const existing = toolCallMap.get(tc.index) || {
                id: tc.id || `call_${tc.index}`,
                name: '',
                arguments: '',
              };
              if (tc.id) existing.id = tc.id;
              if (tc.function?.name) existing.name += tc.function.name;
              if (tc.function?.arguments) existing.arguments += tc.function.arguments;
              toolCallMap.set(tc.index, existing);
            }
          }
        } catch {
          // ignore partial SSE line
        }
      }
    }

    const toolCalls = Array.from(toolCallMap.values());
    if (toolCalls.length === 0) {
      return {
        reply: fullContent || '(Selesai)',
        toolsExecuted,
        capturedImage,
      };
    }

    messages.push({
      role: 'assistant',
      content: fullContent || '',
      tool_calls: toolCalls.map((tc) => ({
        id: tc.id,
        type: 'function',
        function: { name: tc.name, arguments: tc.arguments },
      })),
    });

    for (const tc of toolCalls) {
      let fnArgs: Record<string, unknown> = {};
      try {
        fnArgs = tc.arguments ? JSON.parse(tc.arguments) : {};
      } catch {
        fnArgs = {};
      }

      let result: ToolResult;
      if (tc.name === 'capture_screen') {
        const shot = await captureScreen();
        if (shot.success && shot.imageBase64) {
          capturedImage = shot.imageBase64;
          result = {
            success: true,
            output: 'Screenshot layar berhasil diambil. Lihat gambar terlampir di pesan berikutnya.',
            imageBase64: shot.imageBase64,
          };
        } else {
          result = shot;
        }
      } else {
        result = await executeTool(tc.name, fnArgs, req.baseUrl, req.model, req.visionModel);
      }

      const event: ToolEvent = {
        name: tc.name,
        args: fnArgs,
        output: result.output,
        success: result.success,
      };
      toolsExecuted.push(event);
      onToolEvent?.(event);

      messages.push({
        role: 'tool',
        tool_call_id: tc.id,
        content: result.output,
      });

      if (tc.name === 'capture_screen' && result.imageBase64) {
        messages.push({
          role: 'user',
          content: [
            { type: 'text', text: 'Ini screenshot layar saat ini. Silakan analisis dan jawab Bos.' },
            {
              type: 'image_url',
              image_url: { url: `data:image/jpeg;base64,${result.imageBase64}` },
            },
          ],
        });
      }
    }
  }

  return { reply: 'Perintah telah dijalankan.', toolsExecuted, capturedImage };
}

// ─────────────────────────────────────────────────────────────────────────────
// Google Gemini Client with SSE Streaming, Vision & Function Calling
// ─────────────────────────────────────────────────────────────────────────────
export async function runGeminiChat(
  req: UltronChatRequest,
  systemPrompt: string,
  tools: ToolDef[],
  executeTool: ExecuteToolFn,
  tryIntentFallback: IntentFallbackFn,
  signal: AbortSignal,
  onToolEvent?: (event: ToolEvent) => void,
  onStreamChunk?: (chunk: string) => void
): Promise<UltronChatResponse> {
  const apiKey = req.apiKey?.trim();
  if (!apiKey) {
    return {
      reply: '',
      toolsExecuted: [],
      error: 'API Key Gemini belum diisi. Masukkan di Settings (ikon gerigi).',
    };
  }

  const toolsExecuted: ToolEvent[] = [];
  let capturedImage: string | undefined;

  type GeminiPart =
    | { text: string }
    | { inlineData: { mimeType: string; data: string } }
    | { functionCall: { name: string; args: Record<string, unknown> } }
    | { functionResponse: { name: string; response: { result: string } } };

  interface GeminiContent {
    role: 'user' | 'model';
    parts: GeminiPart[];
  }

  const contents: GeminiContent[] = req.messages.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));

  const lastUserRawGemini =
    [...req.messages].reverse().find((m) => m.role === 'user')?.content || '';
  const wantsScreenGemini =
    req.attachScreen ||
    (/(layar|screen|screenshot|tampilan|monitor|pencarian)/i.test(lastUserRawGemini) &&
      /(lihat|liat|lihatin|baca|bacain|cek|pantau|jelaskan|tampil|buka apa|ada apa|live)/i.test(
        lastUserRawGemini
      ));

  if (wantsScreenGemini) {
    const shot = await captureScreen();
    if (shot.success && shot.imageBase64) {
      capturedImage = shot.imageBase64;
      const lastUser = [...contents].reverse().find((c) => c.role === 'user');
      if (lastUser) {
        lastUser.parts.push({
          inlineData: { mimeType: 'image/jpeg', data: shot.imageBase64 },
        });
      }
    }
  }

  let useTools = req.enablePcControl;

  // Instant pre-router
  if (req.enablePcControl && !wantsScreenGemini) {
    const lastUser = [...contents].reverse().find((c) => c.role === 'user');
    const textPart = lastUser?.parts.find((p): p is { text: string } => 'text' in p);
    if (textPart) {
      const instant = await tryIntentFallback(
        textPart.text,
        req.baseUrl,
        req.model,
        req.visionModel,
        onToolEvent
      );
      if (instant) {
        toolsExecuted.push(instant.event);
        if (instant.imageBase64) capturedImage = instant.imageBase64;
        textPart.text += `\n\n[Sistem sudah menjalankan aksi: ${instant.event.name} -> ${instant.event.output}. Berikan reaksi singkat yang seru & natural ke Bos!]`;
        useTools = false;
      }
    }
  }

  const geminiTools = [
    {
      functionDeclarations: tools.map((t) => ({
        name: t.function.name,
        description: t.function.description,
        parameters: t.function.parameters,
      })),
    },
  ];

  const modelName = req.model || 'gemini-3.5-flash-lite';
  const maxSteps = 5;

  for (let step = 0; step < maxSteps; step++) {
    const body: Record<string, unknown> = {
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents,
      generationConfig: { maxOutputTokens: 512 },
    };
    if (useTools) {
      body.tools = geminiTools;
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      modelName
    )}:streamGenerateContent?alt=sse&key=${encodeURIComponent(apiKey)}`;

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.any([signal, AbortSignal.timeout(60000)]),
    });

    if (!res.ok) {
      const errText = await res.text();
      return {
        reply: '',
        toolsExecuted,
        capturedImage,
        error: `Gemini Error (${res.status}): ${errText}`,
      };
    }

    if (!res.body) {
      return { reply: '', toolsExecuted, capturedImage, error: 'Gemini stream kosong.' };
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullContent = '';
    const functionCalls: Array<{ name: string; args: Record<string, unknown> }> = [];

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const payload = trimmed.slice(5).trim();
        if (!payload || payload === '[DONE]') continue;

        try {
          const parsed = JSON.parse(payload) as {
            candidates?: Array<{
              content?: {
                parts?: Array<{
                  text?: string;
                  functionCall?: { name: string; args?: Record<string, unknown> };
                }>;
              };
            }>;
          };
          const parts = parsed.candidates?.[0]?.content?.parts || [];
          for (const part of parts) {
            if (part.text) {
              fullContent += part.text;
              onStreamChunk?.(fullContent);
            }
            if (part.functionCall) {
              functionCalls.push({
                name: part.functionCall.name,
                args: part.functionCall.args || {},
              });
            }
          }
        } catch {
          // ignore partial SSE line
        }
      }
    }

    if (functionCalls.length === 0) {
      return {
        reply: fullContent || '(Selesai)',
        toolsExecuted,
        capturedImage,
      };
    }

    const modelParts: GeminiPart[] = [];
    if (fullContent) modelParts.push({ text: fullContent });
    for (const fc of functionCalls) {
      modelParts.push({ functionCall: { name: fc.name, args: fc.args } });
    }
    contents.push({ role: 'model', parts: modelParts });

    const responseParts: GeminiPart[] = [];
    for (const fc of functionCalls) {
      let result: ToolResult;
      if (fc.name === 'capture_screen') {
        const shot = await captureScreen();
        if (shot.success && shot.imageBase64) {
          capturedImage = shot.imageBase64;
          result = {
            success: true,
            output: 'Screenshot layar berhasil diambil dan dilampirkan.',
            imageBase64: shot.imageBase64,
          };
        } else {
          result = shot;
        }
      } else {
        result = await executeTool(fc.name, fc.args, req.baseUrl, req.model, req.visionModel);
      }

      const event: ToolEvent = {
        name: fc.name,
        args: fc.args,
        output: result.output,
        success: result.success,
      };
      toolsExecuted.push(event);
      onToolEvent?.(event);

      responseParts.push({
        functionResponse: {
          name: fc.name,
          response: { result: result.output },
        },
      });
      if (fc.name === 'capture_screen' && result.imageBase64) {
        responseParts.push({
          inlineData: { mimeType: 'image/jpeg', data: result.imageBase64 },
        });
      }
    }

    contents.push({ role: 'user', parts: responseParts });
  }

  return { reply: 'Perintah telah dijalankan.', toolsExecuted, capturedImage };
}

export async function listGeminiModels(apiKey: string): Promise<string[]> {
  const cleanKey = apiKey.trim();
  if (!cleanKey) return [];
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(cleanKey)}`,
      { signal: AbortSignal.timeout(5000) }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as {
      models?: Array<{ name: string; supportedGenerationMethods?: string[] }>;
    };
    return (data.models || [])
      .filter(
        (m) =>
          m.supportedGenerationMethods?.includes('generateContent') &&
          !/embedding|imagen|veo|tts|lyria|aqa/i.test(m.name)
      )
      .map((m) => m.name.replace(/^models\//, ''));
  } catch {
    return [];
  }
}
