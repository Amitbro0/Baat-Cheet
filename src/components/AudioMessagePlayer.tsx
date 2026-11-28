import { useEffect, useRef, useState } from 'react';
import { Play, Pause, Mic } from 'lucide-react';
import { formatCallDuration } from '../utils/format';

interface AudioMessagePlayerProps {
  src: string;
  durationHint?: number;
  isMine: boolean;
}

const WAVE_BARS = [
  32, 56, 40, 78, 92, 60, 44, 84, 68, 36, 72, 95, 52, 40, 64, 88, 54, 38, 74, 48, 62, 35,
];

export function AudioMessagePlayer({ src, durationHint = 0, isMine }: AudioMessagePlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(durationHint);

  useEffect(() => {
    const audio = new Audio(src);
    audioRef.current = audio;

    const onLoaded = () => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(Math.round(audio.duration));
      }
    };
    const onTime = () => {
      setCurrentTime(audio.currentTime);
    };
    const onEnded = () => {
      setPlaying(false);
      setCurrentTime(0);
    };

    audio.addEventListener('loadedmetadata', onLoaded);
    audio.addEventListener('timeupdate', onTime);
    audio.addEventListener('ended', onEnded);

    return () => {
      audio.pause();
      audio.removeEventListener('loadedmetadata', onLoaded);
      audio.removeEventListener('timeupdate', onTime);
      audio.removeEventListener('ended', onEnded);
    };
  }, [src]);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (playing) {
      audio.pause();
      setPlaying(false);
    } else {
      audio.play().then(() => setPlaying(true)).catch(() => setPlaying(false));
    }
  };

  const total = duration || durationHint || 1;
  const progress = Math.min(1, currentTime / total);

  const handleSeek = (idx: number) => {
    const audio = audioRef.current;
    if (!audio || !total) return;
    const nextTime = ((idx + 1) / WAVE_BARS.length) * (audio.duration || total);
    audio.currentTime = nextTime;
    setCurrentTime(nextTime);
  };

  return (
    <div className="flex items-center gap-2.5 min-w-[210px] sm:min-w-[240px] py-0.5">
      <button
        type="button"
        onClick={togglePlay}
        aria-label={playing ? 'Pause voice message' : 'Play voice message'}
        className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-colors ${
          isMine
            ? 'bg-[#00A884] text-white hover:bg-[#008f6f]'
            : 'bg-[#00A884] text-white hover:bg-[#008f6f]'
        }`}
      >
        {playing ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
      </button>

      <div className="flex-1 flex flex-col gap-1">
        <div className="flex items-center gap-[3px] h-7 cursor-pointer">
          {WAVE_BARS.map((height, idx) => {
            const barRatio = idx / WAVE_BARS.length;
            const active = barRatio <= progress;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => handleSeek(idx)}
                style={{ height: `${Math.max(22, height)}%` }}
                className={`w-[3px] rounded-full transition-colors ${
                  active
                    ? 'bg-[#00A884] dark:bg-[#25D366]'
                    : 'bg-[#8696A0]/45 dark:bg-[#8696A0]/40'
                }`}
              />
            );
          })}
        </div>
        <div className="flex items-center justify-between text-[11px] text-[#667781] dark:text-[#8696A0] font-mono-nums">
          <span>{formatCallDuration(playing ? Math.floor(currentTime) : Math.round(duration))}</span>
          <Mic className="w-3 h-3 opacity-70" />
        </div>
      </div>
    </div>
  );
}
