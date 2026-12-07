import { useEffect, useRef, useState } from 'react';
import { Sparkles, Eye } from 'lucide-react';

interface ScratchCardBubbleProps {
  text: string;
  isMine: boolean;
  alreadyScratched: boolean;
  onReveal: () => void;
}

export function ScratchCardBubble({
  text,
  isMine,
  alreadyScratched,
  onReveal,
}: ScratchCardBubbleProps) {
  const [revealed, setRevealed] = useState(alreadyScratched);
  const [scratching, setScratching] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const isDrawingRef = useRef(false);
  const strokeCountRef = useRef(0);

  useEffect(() => {
    if (alreadyScratched) setRevealed(true);
  }, [alreadyScratched]);

  useEffect(() => {
    if (revealed) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#075E54');
    grad.addColorStop(0.5, '#00A884');
    grad.addColorStop(1, '#128C7E');
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle metallic diagonal stripes
    ctx.strokeStyle = 'rgba(255,255,255,0.14)';
    ctx.lineWidth = 6;
    for (let x = -h; x < w + h; x += 22) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + h, h);
      ctx.stroke();
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '600 13px Inter, system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('✨ Scratch to reveal secret note', w / 2, h / 2);
  }, [revealed]);

  const finishReveal = () => {
    if (revealed) return;
    setRevealed(true);
    onReveal();
  };

  const scratchAt = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas || revealed) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * canvas.width;
    const y = ((clientY - rect.top) / rect.height) * canvas.height;

    ctx.globalCompositeOperation = 'destination-out';
    ctx.beginPath();
    ctx.arc(x, y, 22, 0, Math.PI * 2);
    ctx.fill();

    strokeCountRef.current += 1;
    if (strokeCountRef.current >= 14) {
      // Sample pixels to see if ~35% is cleared
      try {
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        let cleared = 0;
        const step = 16;
        let total = 0;
        for (let i = 3; i < data.length; i += 4 * step) {
          total++;
          if (data[i] < 128) cleared++;
        }
        if (total > 0 && cleared / total > 0.34) {
          finishReveal();
        }
      } catch {
        if (strokeCountRef.current > 24) finishReveal();
      }
    }
  };

  return (
    <div className="space-y-1.5 min-w-[210px] max-w-[280px]">
      <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider text-[#008069] dark:text-[#25D366]">
        <span className="flex items-center gap-1">
          <Sparkles className="w-3 h-3" />
          <span>Secret Scratch Note</span>
        </span>
        {isMine && (
          <span className="text-[10px] font-normal text-[#667781] dark:text-[#8696A0]">
            {revealed ? 'Opened' : 'Hidden'}
          </span>
        )}
      </div>

      <div className="relative rounded-xl overflow-hidden bg-[#F0F2F5] dark:bg-[#111B21] border border-[#00A884]/25 min-h-[68px] flex items-center justify-center p-3">
        <p
          className={`text-[14px] leading-relaxed whitespace-pre-wrap break-words text-center transition-all duration-300 ${
            revealed ? 'opacity-100 scale-100 blur-0' : 'opacity-0 scale-95 blur-xs select-none'
          }`}
        >
          {text}
        </p>

        {!revealed && (
          <div
            className={`absolute inset-0 transition-all duration-300 ${
              scratching ? 'scale-[1.01]' : ''
            }`}
          >
            <canvas
              ref={canvasRef}
              width={280}
              height={84}
              onPointerDown={(e) => {
                e.stopPropagation();
                isDrawingRef.current = true;
                setScratching(true);
                e.currentTarget.setPointerCapture(e.pointerId);
                scratchAt(e.clientX, e.clientY);
              }}
              onPointerMove={(e) => {
                if (!isDrawingRef.current) return;
                e.stopPropagation();
                scratchAt(e.clientX, e.clientY);
              }}
              onPointerUp={() => {
                isDrawingRef.current = false;
                setScratching(false);
              }}
              onPointerCancel={() => {
                isDrawingRef.current = false;
                setScratching(false);
              }}
              className="w-full h-full cursor-crosshair touch-none block"
            />
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                finishReveal();
              }}
              className="absolute bottom-1 right-1.5 px-1.5 py-0.5 rounded-md bg-black/30 hover:bg-black/45 text-white text-[10px] flex items-center gap-1 transition-colors"
              title="Tap to reveal"
            >
              <Eye className="w-2.5 h-2.5" />
              <span>Reveal</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
