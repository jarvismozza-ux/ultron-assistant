import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';

export async function synthesizeNeuralSpeech(
  text: string,
  lang: 'id-ID' | 'en-US'
): Promise<string | null> {
  const cleanText = text
    .replace(/```[\s\S]*?```/g, 'kode program.')
    .replace(/[*_`#>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleanText) return null;

  const voice = lang === 'id-ID' ? 'id-ID-ArdiNeural' : 'en-US-AndrewNeural';
  const tts = new MsEdgeTTS({ connectionTimeoutMs: 8000, synthesisTimeoutMs: 15000 });

  try {
    await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(cleanText, { rate: '+5%', pitch: '-3Hz' });

    const chunks: Buffer[] = [];
    await new Promise<void>((resolve, reject) => {
      audioStream.on('data', (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
      audioStream.on('end', () => resolve());
      audioStream.on('error', (err: Error) => reject(err));
    });

    if (chunks.length === 0) return null;
    return Buffer.concat(chunks).toString('base64');
  } catch {
    return null;
  } finally {
    try {
      tts.close();
    } catch {
      // ignore
    }
  }
}
