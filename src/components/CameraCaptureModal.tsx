import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Video,
  X,
  SwitchCamera,
  Send,
  RotateCcw,
  Square,
  Circle,
  AlertCircle,
} from 'lucide-react';
import { formatCallDuration } from '../utils/format';

interface CameraCaptureModalProps {
  initialMedia?: {
    kind: 'image' | 'video';
    mediaUrl: string;
    fileName?: string;
  } | null;
  onClose: () => void;
  onSend: (payload: {
    kind: 'image' | 'video';
    mediaUrl: string;
    caption?: string;
    viewOnce: boolean;
  }) => void;
}

export function CameraCaptureModal({
  initialMedia = null,
  onClose,
  onSend,
}: CameraCaptureModalProps) {
  const [captureKind, setCaptureKind] = useState<'image' | 'video'>(
    initialMedia?.kind || 'image'
  );
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [capturedUrl, setCapturedUrl] = useState<string | null>(
    initialMedia?.mediaUrl || null
  );
  const [capturedKind, setCapturedKind] = useState<'image' | 'video'>(
    initialMedia?.kind || 'image'
  );
  const [caption, setCaption] = useState('');
  const [viewOnce, setViewOnce] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const [camError, setCamError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    if (capturedUrl) return; // Previewing captured/picked media

    let cancelled = false;
    async function startCamera() {
      setCamError(null);
      try {
        if (streamRef.current) {
          streamRef.current.getTracks().forEach((t) => t.stop());
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: captureKind === 'video',
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      } catch {
        setCamError('Camera permission denied or camera unavailable on this device.');
      }
    }

    startCamera();

    return () => {
      cancelled = true;
      if (timerRef.current !== null) clearInterval(timerRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [capturedUrl, facingMode, captureKind]);

  const handleSnapPhoto = () => {
    const vid = videoRef.current;
    if (!vid || vid.videoWidth === 0) return;
    const canvas = document.createElement('canvas');
    canvas.width = vid.videoWidth;
    canvas.height = vid.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (facingMode === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCapturedKind('image');
    setCapturedUrl(dataUrl);
  };

  const stopVideoRecord = () => {
    if (timerRef.current !== null) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setRecording(false);
  };

  const handleStartVideoRecord = () => {
    if (!streamRef.current) return;
    try {
      const mimeType = ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'].find((t) =>
        MediaRecorder.isTypeSupported(t)
      );
      const recorder = mimeType
        ? new MediaRecorder(streamRef.current, { mimeType, videoBitsPerSecond: 320_000 })
        : new MediaRecorder(streamRef.current, { videoBitsPerSecond: 320_000 });
      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || mimeType || 'video/webm' });
        if (blob.size > 680 * 1024) {
          setCamError('Video is too large for live relay. Please record a shorter clip (under 15s).');
          return;
        }
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            if (streamRef.current) {
              streamRef.current.getTracks().forEach((t) => t.stop());
              streamRef.current = null;
            }
            setCapturedKind('video');
            setCapturedUrl(reader.result);
          }
        };
        reader.readAsDataURL(blob);
      };

      recorder.start(250);
      recorderRef.current = recorder;
      setRecording(true);
      setRecordSec(0);
      timerRef.current = window.setInterval(() => {
        setRecordSec((s) => {
          if (s + 1 >= 25) {
            stopVideoRecord();
          }
          return s + 1;
        });
      }, 1000);
    } catch {
      setCamError('Unable to record video on this browser.');
    }
  };

  const handleSend = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!capturedUrl) return;
    onSend({
      kind: capturedKind,
      mediaUrl: capturedUrl,
      caption: caption.trim() || undefined,
      viewOnce,
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/95 text-white flex flex-col safe-pt safe-pb">
      {/* Top Bar */}
      <div className="px-4 py-3.5 flex items-center justify-between bg-gradient-to-b from-black/80 to-transparent z-10">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close camera"
          className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors"
        >
          <X className="w-5 h-5" />
        </button>

        {capturedUrl ? (
          <div className="flex items-center gap-2">
            {!initialMedia && (
              <button
                type="button"
                onClick={() => {
                  setCapturedUrl(null);
                  setCaption('');
                }}
                className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-medium flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Retake</span>
              </button>
            )}
          </div>
        ) : (
          <div className="flex items-center gap-2">
            {recording && (
              <span className="px-3 py-1 rounded-full bg-red-600 text-xs font-mono-nums font-semibold flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                {formatCallDuration(recordSec)} / 00:25
              </span>
            )}
            <button
              type="button"
              disabled={recording}
              onClick={() => setFacingMode((m) => (m === 'user' ? 'environment' : 'user'))}
              aria-label="Flip camera"
              className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-40 flex items-center justify-center transition-colors"
            >
              <SwitchCamera className="w-5 h-5" />
            </button>
          </div>
        )}
      </div>

      {/* Center Stage */}
      <div className="flex-1 flex items-center justify-center overflow-hidden p-3">
        {capturedUrl ? (
          capturedKind === 'video' ? (
            <video
              src={capturedUrl}
              controls
              autoPlay
              loop
              playsInline
              className="max-w-full max-h-[70vh] rounded-2xl bg-black"
            />
          ) : (
            <img
              src={capturedUrl}
              alt="Preview"
              className="max-w-full max-h-[70vh] rounded-2xl object-contain"
            />
          )
        ) : camError ? (
          <div className="max-w-sm text-center space-y-3 p-6 rounded-2xl bg-white/5 border border-white/10">
            <AlertCircle className="w-10 h-10 text-amber-400 mx-auto" />
            <p className="text-sm text-[#E9EDEF]">{camError}</p>
          </div>
        ) : (
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`max-w-full max-h-[72vh] rounded-2xl object-cover ${
              facingMode === 'user' ? '-scale-x-100' : ''
            }`}
          />
        )}
      </div>

      {/* Bottom Controls */}
      {capturedUrl ? (
        <form
          onSubmit={handleSend}
          className="px-4 pb-6 pt-3 bg-gradient-to-t from-black/90 via-black/60 to-transparent space-y-3 max-w-2xl w-full mx-auto"
        >
          {viewOnce && (
            <div className="text-center">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#00A884]/25 border border-[#00A884]/50 text-[#25D366] text-xs font-medium">
                <span className="w-4 h-4 rounded-full border border-dashed border-[#25D366] flex items-center justify-center text-[10px] font-bold">
                  1
                </span>
                <span>
                  {capturedKind === 'video' ? 'Video' : 'Photo'} set to View Once — disappears after opening
                </span>
              </span>
            </div>
          )}

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setViewOnce((v) => !v)}
              title="Toggle View Once (1x)"
              aria-label="Toggle View Once"
              className={`w-11 h-11 rounded-full border-2 flex items-center justify-center font-bold text-sm transition-all shrink-0 ${
                viewOnce
                  ? 'bg-[#00A884] border-[#25D366] text-white scale-105'
                  : 'bg-white/10 border-dashed border-white/50 text-white/80 hover:bg-white/20'
              }`}
            >
              1
            </button>

            <input
              type="text"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder={viewOnce ? 'Add a caption (optional)...' : 'Add a caption...'}
              maxLength={300}
              className="flex-1 px-4 py-2.5 rounded-full bg-[#202C33] text-sm text-white placeholder:text-[#8696A0] border border-white/10 focus:outline-none focus:ring-2 focus:ring-[#00A884]"
            />

            <button
              type="submit"
              aria-label="Send media"
              className="w-12 h-12 rounded-full bg-[#00A884] hover:bg-[#008f6f] text-white flex items-center justify-center shadow-lg transition-transform active:scale-95 shrink-0"
            >
              <Send className="w-5 h-5 ml-0.5" />
            </button>
          </div>
        </form>
      ) : (
        <div className="pb-7 pt-3 px-4 flex flex-col items-center gap-4 bg-gradient-to-t from-black/90 to-transparent">
          {/* Photo / Video Switcher */}
          <div className="flex items-center gap-2 p-1 rounded-full bg-white/10">
            <button
              type="button"
              disabled={recording}
              onClick={() => setCaptureKind('image')}
              className={`px-4 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                captureKind === 'image' ? 'bg-[#00A884] text-white' : 'text-white/75 hover:text-white'
              }`}
            >
              <Camera className="w-3.5 h-3.5" />
              <span>Photo</span>
            </button>
            <button
              type="button"
              disabled={recording}
              onClick={() => setCaptureKind('video')}
              className={`px-4 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 transition-colors ${
                captureKind === 'video' ? 'bg-[#00A884] text-white' : 'text-white/75 hover:text-white'
              }`}
            >
              <Video className="w-3.5 h-3.5" />
              <span>Video</span>
            </button>
          </div>

          {/* Shutter / Record Button */}
          {captureKind === 'image' ? (
            <button
              type="button"
              disabled={Boolean(camError)}
              onClick={handleSnapPhoto}
              aria-label="Take photo"
              className="w-18 h-18 rounded-full border-4 border-white p-1 flex items-center justify-center transition-transform active:scale-90 disabled:opacity-40"
            >
              <span className="w-full h-full rounded-full bg-white block" />
            </button>
          ) : recording ? (
            <button
              type="button"
              onClick={stopVideoRecord}
              aria-label="Stop video recording"
              className="w-18 h-18 rounded-full border-4 border-red-500 flex items-center justify-center bg-red-600/20 transition-transform active:scale-90"
            >
              <Square className="w-7 h-7 fill-red-500 text-red-500" />
            </button>
          ) : (
            <button
              type="button"
              disabled={Boolean(camError)}
              onClick={handleStartVideoRecord}
              aria-label="Record video"
              className="w-18 h-18 rounded-full border-4 border-white flex items-center justify-center transition-transform active:scale-90 disabled:opacity-40"
            >
              <Circle className="w-12 h-12 fill-red-500 text-red-500" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
