import { useEffect, useRef, useState } from 'react';
import { Video, VideoOff, Mic, MicOff, X, CheckCircle2, AlertTriangle } from 'lucide-react';

interface MediaCheckModalProps {
  onClose: () => void;
}

export function MediaCheckModal({ onClose }: MediaCheckModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [micLevel, setMicLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [camEnabled, setCamEnabled] = useState(true);
  const [micEnabled, setMicEnabled] = useState(true);

  useEffect(() => {
    let active = true;
    let rafId = 0;
    let ctx: AudioContext | null = null;
    let currentStream: MediaStream | null = null;

    async function init() {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        if (!active) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        currentStream = s;
        setStream(s);
        if (videoRef.current) {
          videoRef.current.srcObject = s;
          videoRef.current.play().catch(() => {});
        }

        const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        ctx = new Ctx();
        const src = ctx.createMediaStreamSource(s);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 64;
        src.connect(analyser);
        const buf = new Uint8Array(analyser.frequencyBinCount);

        const update = () => {
          if (!active) return;
          analyser.getByteFrequencyData(buf);
          const avg = buf.reduce((a, b) => a + b, 0) / buf.length;
          setMicLevel(Math.min(100, Math.round((avg / 110) * 100)));
          rafId = requestAnimationFrame(update);
        };
        rafId = requestAnimationFrame(update);
      } catch {
        try {
          const audioOnly = await navigator.mediaDevices.getUserMedia({ audio: true });
          if (!active) {
            audioOnly.getTracks().forEach((t) => t.stop());
            return;
          }
          currentStream = audioOnly;
          setStream(audioOnly);
          setCamEnabled(false);
          setError('Camera not detected or permission denied — microphone is ready for voice calls.');
        } catch {
          setError('Camera and microphone permissions are blocked. Allow access in browser settings to make calls.');
        }
      }
    }

    init();

    return () => {
      active = false;
      if (rafId) cancelAnimationFrame(rafId);
      if (ctx) ctx.close().catch(() => {});
      if (currentStream) currentStream.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const toggleCam = () => {
    if (!stream) return;
    const next = !camEnabled;
    stream.getVideoTracks().forEach((t) => {
      t.enabled = next;
    });
    setCamEnabled(next);
  };

  const toggleMic = () => {
    if (!stream) return;
    const next = !micEnabled;
    stream.getAudioTracks().forEach((t) => {
      t.enabled = next;
    });
    setMicEnabled(next);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4 safe-pt safe-pb">
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#202C33] text-[#111B21] dark:text-[#E9EDEF] shadow-2xl border border-[#D4DDE4] dark:border-white/10 overflow-hidden max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <div className="px-5 py-4 flex items-center justify-between border-b border-black/5 dark:border-white/10">
          <div>
            <h3 className="text-base font-semibold">Audio & Video Check</h3>
            <p className="text-xs text-[#667781] dark:text-[#8696A0]">
              Verify your camera & microphone before calling
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 rounded-full hover:bg-black/5 dark:hover:bg-white/10 flex items-center justify-center transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="relative aspect-video rounded-xl overflow-hidden bg-[#111B21] flex items-center justify-center">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={`w-full h-full object-cover -scale-x-100 ${camEnabled && stream?.getVideoTracks().length ? '' : 'hidden'}`}
            />
            {(!camEnabled || !stream?.getVideoTracks().length) && (
              <div className="flex flex-col items-center gap-2 text-[#8696A0]">
                <VideoOff className="w-8 h-8" />
                <span className="text-xs">Camera preview off</span>
              </div>
            )}
          </div>

          {/* Mic meter */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[#667781] dark:text-[#8696A0]">
              <span>Microphone input level</span>
              <span className="font-mono-nums">{micEnabled ? `${micLevel}%` : 'Muted'}</span>
            </div>
            <div className="h-2 rounded-full bg-[#F0F2F5] dark:bg-[#2A3942] overflow-hidden">
              <div
                style={{ width: `${micEnabled ? micLevel : 0}%` }}
                className="h-full bg-[#00A884] transition-all duration-75"
              />
            </div>
          </div>

          {error ? (
            <div className="flex items-start gap-2 text-xs text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 p-3 rounded-xl">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-xs text-[#008069] dark:text-[#25D366]">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Camera and microphone are working properly.</span>
            </div>
          )}

          <div className="flex items-center justify-between pt-1">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleMic}
                className={`px-3.5 py-2 rounded-xl text-xs font-medium border flex items-center gap-1.5 transition-colors ${
                  micEnabled
                    ? 'bg-[#ECF1F4] dark:bg-[#2A3942] border-[#D4DDE4] dark:border-white/10 text-[#111B21] dark:text-[#E9EDEF]'
                    : 'bg-red-500/15 border-red-500/30 text-red-600 dark:text-red-400'
                }`}
              >
                {micEnabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                <span>{micEnabled ? 'Mic On' : 'Muted'}</span>
              </button>
              <button
                type="button"
                onClick={toggleCam}
                className={`px-3.5 py-2 rounded-xl text-xs font-medium border flex items-center gap-1.5 transition-colors ${
                  camEnabled
                    ? 'bg-[#ECF1F4] dark:bg-[#2A3942] border-[#D4DDE4] dark:border-white/10 text-[#111B21] dark:text-[#E9EDEF]'
                    : 'bg-red-500/15 border-red-500/30 text-red-600 dark:text-red-400'
                }`}
              >
                {camEnabled ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
                <span>{camEnabled ? 'Cam On' : 'Cam Off'}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 rounded-xl bg-[#00A884] hover:bg-[#008f6f] text-white text-xs font-semibold transition-colors"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
