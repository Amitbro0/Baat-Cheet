import { useEffect, useRef, useState } from 'react';
import { Trash2, Send } from 'lucide-react';
import { formatCallDuration } from '../utils/format';

interface VoiceNoteRecorderProps {
  onCancel: () => void;
  onSend: (audioDataUrl: string, durationSec: number) => void;
  onError: (msg: string) => void;
}

export function VoiceNoteRecorder({ onCancel, onSend, onError }: VoiceNoteRecorderProps) {
  const [seconds, setSeconds] = useState(0);
  const [levels, setLevels] = useState<number[]>(new Array(16).fill(20));
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startTimeRef = useRef<number>(Date.now());
  const cancelledRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    let active = true;

    async function start() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;

        const mimeType = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'].find((t) =>
          MediaRecorder.isTypeSupported(t)
        );
        const recorder = mimeType
          ? new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 24_000 })
          : new MediaRecorder(stream, { audioBitsPerSecond: 24_000 });
        recorderRef.current = recorder;
        chunksRef.current = [];
        startTimeRef.current = Date.now();

        recorder.ondataavailable = (e) => {
          if (e.data.size > 0) chunksRef.current.push(e.data);
        };

        recorder.onstop = () => {
          if (cancelledRef.current) return;
          const blob = new Blob(chunksRef.current, { type: recorder.mimeType || mimeType || 'audio/webm' });
          if (blob.size > 680 * 1024) {
            onError('Voice note is too long for live chat. Please send shorter clips.');
            onCancel();
            return;
          }
          const dur = Math.max(1, Math.round((Date.now() - startTimeRef.current) / 1000));
          const reader = new FileReader();
          reader.onloadend = () => {
            if (typeof reader.result === 'string') {
              onSend(reader.result, dur);
            }
          };
          reader.readAsDataURL(blob);
        };

        recorder.start(150);

        // Live microphone level visualization
        try {
          const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          const ctx = new Ctx();
          audioCtxRef.current = ctx;
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 32;
          source.connect(analyser);
          const data = new Uint8Array(analyser.frequencyBinCount);

          const tick = () => {
            if (!active) return;
            analyser.getByteFrequencyData(data);
            const avg = data.reduce((sum, val) => sum + val, 0) / data.length;
            const norm = Math.min(100, Math.max(18, Math.round((avg / 140) * 100)));
            setLevels((prev) => [...prev.slice(1), norm]);
            rafRef.current = requestAnimationFrame(tick);
          };
          rafRef.current = requestAnimationFrame(tick);
        } catch {
          // Visualization optional
        }
      } catch {
        onError('Microphone access is needed to record a voice note.');
        onCancel();
      }
    }

    start();

    const timer = window.setInterval(() => {
      setSeconds((s) => s + 1);
    }, 1000);

    return () => {
      active = false;
      clearInterval(timer);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (audioCtxRef.current) audioCtxRef.current.close().catch(() => {});
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        cancelledRef.current = true;
        recorderRef.current.stop();
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const handleCancel = () => {
    cancelledRef.current = true;
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
    }
    onCancel();
  };

  const handleSend = () => {
    cancelledRef.current = false;
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
    }
  };

  return (
    <div className="flex items-center justify-between gap-3 w-full bg-white dark:bg-[#2A3942] rounded-2xl px-3 py-2 border border-black/5 dark:border-white/5">
      <button
        type="button"
        onClick={handleCancel}
        aria-label="Discard voice note"
        className="w-10 h-10 rounded-full text-red-500 hover:bg-red-500/10 flex items-center justify-center transition-colors shrink-0"
      >
        <Trash2 className="w-5 h-5" />
      </button>

      <div className="flex-1 flex items-center gap-3 min-w-0">
        <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse shrink-0" />
        <span className="font-mono-nums text-sm font-medium text-[#111B21] dark:text-[#E9EDEF] shrink-0">
          {formatCallDuration(seconds)}
        </span>
        <div className="flex-1 flex items-center gap-1 h-7 overflow-hidden">
          {levels.map((lvl, i) => (
            <div
              key={i}
              style={{ height: `${lvl}%` }}
              className="flex-1 max-w-[4px] rounded-full bg-[#00A884] transition-all duration-75"
            />
          ))}
        </div>
      </div>

      <button
        type="button"
        onClick={handleSend}
        aria-label="Send voice note"
        className="w-10 h-10 rounded-full bg-[#00A884] hover:bg-[#008f6f] text-white flex items-center justify-center transition-colors shrink-0 shadow-xs"
      >
        <Send className="w-4 h-4 ml-0.5" />
      </button>
    </div>
  );
}
