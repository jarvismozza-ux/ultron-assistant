import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

interface WarmSlot {
  voice: string;
  promise: Promise<MsEdgeTTS>;
}

let warmSlot: WarmSlot | null = null;

function createConnectedTts(voice: string): Promise<MsEdgeTTS> {
  const tts = new MsEdgeTTS({ connectionTimeoutMs: 5000, synthesisTimeoutMs: 8000 });
  return tts
    .setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3)
    .then(() => tts);
}

export function warmUpTts(lang: 'id-ID' | 'en-US' = 'id-ID') {
  const voice = lang === 'id-ID' ? 'id-ID-ArdiNeural' : 'en-US-AndrewNeural';
  if (!warmSlot || warmSlot.voice !== voice) {
    const p = createConnectedTts(voice);
    p.catch(() => {
      if (warmSlot?.promise === p) warmSlot = null;
    });
    warmSlot = { voice, promise: p };
  }
}

async function takeReadyTts(voice: string): Promise<MsEdgeTTS> {
  const existing = warmSlot;
  warmSlot = null;

  // Immediately pre-warm the next connection in background
  const nextP = createConnectedTts(voice);
  nextP.catch(() => {
    if (warmSlot?.promise === nextP) warmSlot = null;
  });
  warmSlot = { voice, promise: nextP };

  if (existing && existing.voice === voice) {
    try {
      return await existing.promise;
    } catch {
      // fall through to fresh connection
    }
  }
  return createConnectedTts(voice);
}

async function synthOnce(voice: string, cleanText: string): Promise<string | null> {
  const tts = await takeReadyTts(voice);
  try {
    const { audioStream } = tts.toStream(cleanText, { rate: '+10%', pitch: '-2Hz' });

    const chunks: Buffer[] = [];
    await new Promise<void>((resolve, reject) => {
      audioStream.on('data', (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
      audioStream.on('end', () => resolve());
      audioStream.on('error', (err: Error) => reject(err));
    });

    if (chunks.length === 0) return null;
    return Buffer.concat(chunks).toString('base64');
  } finally {
    try {
      tts.close();
    } catch {
      // ignore
    }
  }
}

export async function synthesizeNeuralSpeech(
  text: string,
  lang: 'id-ID' | 'en-US'
): Promise<string | null> {
  let cleanText = text
    .replace(/```[\s\S]*?```/g, 'kode program.')
    .replace(/[*_`#>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleanText) return null;
  if (cleanText.length > 360) {
    cleanText = cleanText.slice(0, 360).replace(/\s+\S*$/, '') + '.';
  }

  const voice = lang === 'id-ID' ? 'id-ID-ArdiNeural' : 'en-US-AndrewNeural';

  try {
    return await synthOnce(voice, cleanText);
  } catch {
    try {
      return await synthOnce(voice, cleanText);
    } catch {
      return null;
    }
  }
}
