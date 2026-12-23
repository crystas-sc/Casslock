import { useCallback, useEffect, useRef, useState } from "react";
import { ShieldCheck, Sparkles } from "lucide-react";

type Props = {
  password: string;
  onReveal: () => Promise<string>;
  onCovered: () => void;
  locked: boolean;
  isDark?: boolean;
};

export default function ScratchRevealPassword({
  onReveal,
  onCovered,
  locked,
  isDark = true
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [active, setActive] = useState(false);
  const [scratching, setScratching] = useState(false);
  const [secret, setSecret] = useState("");
  const timer = useRef<number | undefined>(undefined);
  const activeRef = useRef(false);

  const paint = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.globalCompositeOperation = "source-over";

    // Brushed foil base matching active theme
    ctx.fillStyle = isDark ? "#292A29" : "#E9E8E5";
    ctx.fillRect(0, 0, w, h);

    // Diagonal brushed-foil stripes
    ctx.save();
    ctx.strokeStyle = isDark ? "rgba(149, 212, 172, 0.14)" : "rgba(0, 56, 32, 0.10)";
    ctx.lineWidth = 6;
    for (let x = -h; x < w + h; x += 18) {
      ctx.beginPath();
      ctx.moveTo(x, h);
      ctx.lineTo(x + h, 0);
      ctx.stroke();
    }
    ctx.restore();

    // Accent sparkle & uppercase label
    ctx.fillStyle = isDark ? "#FFB77D" : "#904D00";
    ctx.font = '600 11px "Instrument Sans", system-ui, sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("✦  SCRATCH TO REVEAL", w / 2, h / 2);
  }, [isDark]);

  const cover = useCallback(() => {
    window.clearTimeout(timer.current);
    setSecret("");
    setActive(false);
    setScratching(false);
    activeRef.current = false;
    onCovered();
    paint();
  }, [onCovered, paint]);

  useEffect(() => {
    paint();
    return () => window.clearTimeout(timer.current);
  }, [paint]);

  useEffect(() => {
    if (!activeRef.current) {
      paint();
    }
  }, [isDark, paint]);

  useEffect(() => {
    if (locked) cover();
  }, [locked, cover]);

  const scratch = async (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (locked) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    if (!activeRef.current) {
      activeRef.current = true;
      setActive(true);
      try {
        const value = await onReveal();
        if (!value) {
          activeRef.current = false;
          setActive(false);
          return;
        }
        setSecret(value);
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(cover, 10000);
      } catch {
        activeRef.current = false;
        setActive(false);
        return;
      }
    }

    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) * canvas.width) / rect.width;
    const y = ((e.clientY - rect.top) * canvas.height) / rect.height;

    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    ctx.arc(x, y, 14, 0, Math.PI * 2);
    ctx.fill();
  };

  return (
    <div
      className="relative w-full"
      onClick={e => e.stopPropagation()}
      onPointerDown={e => e.stopPropagation()}
    >
      <div className="scratch-stage-irr">
        <div className="txt-mono txt-surface text-sm font-medium tracking-wider whitespace-nowrap overflow-hidden text-ellipsis select-none flex items-center gap-1.5">
          {active ? (
            secret
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs uppercase font-semibold txt-surface">
              <Sparkles size={13} className="txt-secondary shrink-0" />
              Scratch to reveal
            </span>
          )}
        </div>
        <canvas
          ref={canvasRef}
          width={360}
          height={44}
          className="scratch-canvas"
          aria-label="Scratch foil to reveal password"
          onPointerDown={e => {
            e.stopPropagation();
            e.currentTarget.setPointerCapture(e.pointerId);
            setScratching(true);
            void scratch(e);
          }}
          onPointerMove={e => {
            if (scratching || e.buttons > 0 || e.pressure > 0) {
              void scratch(e);
            }
          }}
          onPointerUp={() => setScratching(false)}
          onPointerCancel={() => setScratching(false)}
        />
      </div>

      <div className="flex items-center justify-between gap-2 mt-1.5">
        {active ? (
          <>
            <span className="inline-flex items-center gap-1 text-xs txt-primary">
              <ShieldCheck size={13} /> Auto-covers in 10s
            </span>
            <button
              type="button"
              className="text-xs font-semibold txt-secondary hover:underline bg-transparent border-0 p-0"
              onClick={cover}
            >
              Cover now
            </button>
          </>
        ) : (
          <span className="text-xs txt-muted">
            Scratch over an area to reveal only that part
          </span>
        )}
      </div>
    </div>
  );
}
