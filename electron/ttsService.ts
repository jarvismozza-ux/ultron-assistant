import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

let persistentTts: MsEdgeTTS | null = null;
let persistentVoice: string | null = null;
let initPromise: Promise<MsEdgeTTS> | null = null;

async function getReadyTts(voice: string): Promise<MsEdgeTTS> {
  if (persistentTts && persistentVoice === voice) {
    return persistentTts;
  }
  if (initPromise && persistentVoice === voice) {
    return initPromise;
  }

  if (persistentTts) {
    try {
      persistentTts.close();
    } catch {
      // ignore
    }
    persistentTts = null;
  }

  persistentVoice = voice;
  initPromise = (async () => {
    const tts = new MsEdgeTTS({ connectionTimeoutMs: 4000, synthesisTimeoutMs: 6000 });
    await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    persistentTts = tts;
    initPromise = null;
    return tts;
  })();

  try {
    return await initPromise;
  } catch (err) {
    initPromise = null;
    persistentTts = null;
    throw err;
  }
}

export function warmUpTts(lang: 'id-ID' | 'en-US' = 'id-ID') {
  const voice = lang === 'id-ID' ? 'id-ID-ArdiNeural' : 'en-US-AndrewNeural';
  getReadyTts(voice).catch(() => {
    // ignore background warmup failure
  });
}

async function synthOnce(voice: string, cleanText: string): Promise<string | null> {
  const tts = await getReadyTts(voice);
  const { audioStream } = tts.toStream(cleanText, { rate: '+12%', pitch: '-2Hz' });

  const chunks: Buffer[] = [];
  await new Promise<void>((resolve, reject) => {
    audioStream.on('data', (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
    audioStream.on('end', () => resolve());
    audioStream.on('error', (err: Error) => reject(err));
  });

  if (chunks.length === 0) return null;
  return Buffer.concat(chunks).toString('base64');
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
    // Reset stale WebSocket and retry once
    persistentTts = null;
    initPromise = null;
    try {
      return await synthOnce(voice, cleanText);
    } catch {
      return null;
    }
  }
}
