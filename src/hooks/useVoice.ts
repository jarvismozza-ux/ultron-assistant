import { useCallback, useEffect, useRef, useState } from 'react';

async function blobTo16kFloat32(blob: Blob): Promise<Float32Array> {
  const arrayBuffer = await blob.arrayBuffer();
  const audioCtx = new AudioContext({ sampleRate: 16000 });
  try {
    const decoded = await audioCtx.decodeAudioData(arrayBuffer);
    const channelData = decoded.getChannelData(0);
    if (decoded.sampleRate === 16000) {
      return new Float32Array(channelData);
    }
    const offlineCtx = new OfflineAudioContext(
      1,
      Math.ceil(decoded.duration * 16000),
      16000
    );
    const source = offlineCtx.createBufferSource();
    source.buffer = decoded;
    source.connect(offlineCtx.destination);
    source.start(0);
    const rendered = await offlineCtx.startRendering();
    return rendered.getChannelData(0);
  } finally {
    await audioCtx.close();
  }
}

export function useVoice(lang: 'id-ID' | 'en-US', ttsEnabled: boolean) {
  const [isListening, setIsListening] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const workerRef = useRef<Worker | null>(null);
  const onTranscriptRef = useRef<((text: string) => void) | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const speakSessionRef = useRef(0);

  const getWorker = useCallback(() => {
    if (!workerRef.current) {
      workerRef.current = new Worker(
        new URL('../workers/whisperWorker.ts', import.meta.url),
        { type: 'module' }
      );
    }
    return workerRef.current;
  }, []);

  const stopSpeaking = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current = null;
    }
    speakSessionRef.current += 1;
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  }, []);

  const speak = useCallback(
    async (text: string) => {
      if (!ttsEnabled || !text.trim()) return;
      stopSpeaking();
      const sessionId = speakSessionRef.current;

      const cleanText = text
        .replace(/```[\s\S]*?```/g, 'kode program.')
        .replace(/[*_`#>]/g, '')
        .replace(/\n+/g, '. ')
        .replace(/\s+/g, ' ')
        .trim();

      if (!cleanText) return;

      // Try natural Neural TTS (id-ID-ArdiNeural / en-US-AndrewNeural) with sentence pipelining
      if (window.ultron?.speakNeural) {
        try {
          setIsSpeaking(true);
          const rawSentences = cleanText
            .split(/(?<=[.!?])\s+/)
            .map((s) => s.trim())
            .filter(Boolean);
          const chunks = rawSentences.length > 0 ? rawSentences.slice(0, 4) : [cleanText];

          // Pre-fetch sentence 0 immediately, and start fetching sentence 1 in parallel
          let nextPromise: Promise<string | null> | null = window.ultron.speakNeural(chunks[0], lang);

          for (let i = 0; i < chunks.length; i++) {
            if (speakSessionRef.current !== sessionId) return;
            const currentPromise = nextPromise;
            nextPromise =
              i + 1 < chunks.length
                ? window.ultron.speakNeural(chunks[i + 1], lang)
                : null;

            const mp3Base64 = currentPromise ? await currentPromise : null;
            if (speakSessionRef.current !== sessionId) return;

            if (!mp3Base64) {
              if (i === 0) break; // fallback to Web Speech API
              continue;
            }

            await new Promise<void>((resolve) => {
              const audio = new Audio(`data:audio/mp3;base64,${mp3Base64}`);
              audioRef.current = audio;
              audio.onended = () => {
                audioRef.current = null;
                resolve();
              };
              audio.onerror = () => {
                audioRef.current = null;
                resolve();
              };
              audio.play().catch(() => resolve());
            });
          }

          if (speakSessionRef.current === sessionId) {
            setIsSpeaking(false);
          }
          return;
        } catch {
          // fallback to Web Speech API
        }
      }

      // Offline fallback: Web Speech API
      if (!('speechSynthesis' in window)) {
        setIsSpeaking(false);
        return;
      }

      const utterance = new SpeechSynthesisUtterance(cleanText);
      utterance.lang = lang;
      utterance.rate = 1.05;
      utterance.pitch = 0.92;

      const voices = window.speechSynthesis.getVoices();
      const matchedVoice =
        voices.find((v) => v.lang.toLowerCase().startsWith(lang.toLowerCase())) ||
        voices.find((v) => v.lang.toLowerCase().startsWith(lang.split('-')[0]));
      if (matchedVoice) {
        utterance.voice = matchedVoice;
      }

      utterance.onstart = () => setIsSpeaking(true);
      utterance.onend = () => setIsSpeaking(false);
      utterance.onerror = () => setIsSpeaking(false);

      window.speechSynthesis.speak(utterance);
    },
    [lang, stopSpeaking, ttsEnabled]
  );

  const stopListening = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsListening(false);
  }, []);

  const startListening = useCallback(
    async (onFinalTranscript: (text: string) => void) => {
      setVoiceError(null);
      stopSpeaking();
      onTranscriptRef.current = onFinalTranscript;

      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        streamRef.current = stream;
        chunksRef.current = [];

        const recorder = new MediaRecorder(stream);
        mediaRecorderRef.current = recorder;

        recorder.ondataavailable = (e) => {
          if (e.data.size > 0) {
            chunksRef.current.push(e.data);
          }
        };

        recorder.onstop = async () => {
          stream.getTracks().forEach((t) => t.stop());
          streamRef.current = null;
          setIsListening(false);

          const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
          if (blob.size < 1000) {
            setInterimTranscript('');
            return;
          }

          setIsTranscribing(true);
          setInterimTranscript('Memproses suara (lokal)...');

          try {
            const float32Audio = await blobTo16kFloat32(blob);
            const worker = getWorker();

            worker.onmessage = (msg) => {
              const data = msg.data as {
                type: string;
                status?: string;
                text?: string;
                error?: string;
              };
              if (data.type === 'status') {
                if (data.status === 'loading') {
                  setInterimTranscript('Mengunduh model suara lokal (~40MB, sekali saja)...');
                } else if (data.status === 'transcribing') {
                  setInterimTranscript('Mengubah suara ke teks...');
                }
              } else if (data.type === 'result') {
                setIsTranscribing(false);
                setInterimTranscript('');
                const text = (data.text || '').trim();
                if (text && onTranscriptRef.current) {
                  onTranscriptRef.current(text);
                } else if (!text) {
                  setVoiceError('Suara tidak terdengar jelas, coba lagi.');
                }
              } else if (data.type === 'error') {
                setIsTranscribing(false);
                setInterimTranscript('');
                setVoiceError(`Error transkripsi: ${data.error}`);
              }
            };

            worker.postMessage({
              audio: float32Audio,
              language: lang === 'id-ID' ? 'indonesian' : 'english',
            });
          } catch (err: unknown) {
            setIsTranscribing(false);
            setInterimTranscript('');
            setVoiceError(
              `Gagal memproses audio: ${err instanceof Error ? err.message : String(err)}`
            );
          }
        };

        recorder.start();
        setIsListening(true);
        setInterimTranscript('Merekam... klik mic lagi untuk kirim');
      } catch (err: unknown) {
        setIsListening(false);
        setVoiceError(
          `Tidak bisa mengakses mikrofon: ${err instanceof Error ? err.message : String(err)}`
        );
      }
    },
    [getWorker, lang, stopSpeaking]
  );

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (workerRef.current) {
        workerRef.current.terminate();
      }
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  return {
    isListening,
    isTranscribing,
    isSpeaking,
    interimTranscript,
    voiceError,
    startListening,
    stopListening,
    speak,
    stopSpeaking,
  };
}
