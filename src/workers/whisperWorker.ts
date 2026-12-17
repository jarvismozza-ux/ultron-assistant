import { env, pipeline } from '@huggingface/transformers';

env.allowLocalModels = false;

let transcriberPromise: Promise<unknown> | null = null;

async function getTranscriber(onStatus: (msg: string) => void) {
  if (!transcriberPromise) {
    onStatus('loading');
    transcriberPromise = pipeline('automatic-speech-recognition', 'Xenova/whisper-tiny', {
      dtype: 'q8',
    });
  }
  return transcriberPromise;
}

self.addEventListener('message', async (event: MessageEvent) => {
  const { audio, language } = event.data as {
    audio: Float32Array;
    language: 'indonesian' | 'english';
  };

  try {
    const transcriber = (await getTranscriber((status) => {
      self.postMessage({ type: 'status', status });
    })) as (
      input: Float32Array,
      opts: { language: string; task: string }
    ) => Promise<{ text: string }>;

    self.postMessage({ type: 'status', status: 'transcribing' });

    const result = await transcriber(audio, {
      language,
      task: 'transcribe',
    });

    self.postMessage({
      type: 'result',
      text: (result?.text || '').trim(),
    });
  } catch (err: unknown) {
    transcriberPromise = null;
    self.postMessage({
      type: 'error',
      error: err instanceof Error ? err.message : String(err),
    });
  }
});
