import { useCallback, useEffect, useRef, useState } from "react";
import { ShieldCheck } from "lucide-react";

type Props = {
  onReveal: () => Promise<string>;
  onCovered: () => void;
  locked: boolean;
  lockVersion: number;
  isDark?: boolean;
};

/**
 * Renders the secret directly onto a <canvas> layered beneath a scratchable
 * foil <canvas>. The plaintext password is NEVER inserted into the DOM, and
 * every async reveal checks a lock/unmount generation counter to prevent
 * stale reveals after locking (addresses C-01 and C-07).
 */
export default function ScratchRevealPassword({
  onReveal,
  onCovered,
  locked,
  lockVersion,
  isDark = false
}: Props) {
  const secretCanvasRef = useRef<HTMLCanvasElement>(null);
  const foilCanvasRef = useRef<HTMLCanvasElement>(null);
  const [active, setActive] = useState(false);
  const [scratching, setScratching] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  const activeRef = useRef(false);
  const mountedRef = useRef(true);
  const revealGenRef = useRef(0);
  const lockVersionRef = useRef(lockVersion);
  lockVersionRef.current = lockVersion;

  const clearSecretCanvas = useCallback(() => {
    const canvas = secretCanvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = isDark ? "#1a2234" : "#f4f7fc";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }, [isDark]);

  const drawSecretOnCanvas = useCallback(
    (value: string) => {
      const canvas = secretCanvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (!canvas || !ctx) return;
      clearSecretCanvas();
      ctx.fillStyle = isDark ? "#f1f5f9" : "#18263c";
      ctx.font = "700 16px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const maxWidth = canvas.width - 20;
      ctx.fillText(value, canvas.width / 2, canvas.height / 2, maxWidth);
    },
    [clearSecretCanvas, isDark]
  );

  const paintFoil = useCallback(() => {
    const canvas = foilCanvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.globalCompositeOperation = "source-over";
    ctx.fillStyle = "#aeb8c7";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#34445a";
    ctx.font = "600 12px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("SCRATCH TO REVEAL", canvas.width / 2, canvas.height / 2);
  }, []);

  const cover = useCallback(() => {
    revealGenRef.current++;
    window.clearTimeout(timer.current);
    setActive(false);
    setScratching(false);
    activeRef.current = false;
    clearSecretCanvas();
    paintFoil();
    onCovered();
  }, [clearSecretCanvas, onCovered, paintFoil]);

  useEffect(() => {
    mountedRef.current = true;
    clearSecretCanvas();
    paintFoil();
    return () => {
      mountedRef.current = false;
      revealGenRef.current++;
      window.clearTimeout(timer.current);
      clearSecretCanvas();
    };
  }, [clearSecretCanvas, paintFoil]);

  useEffect(() => {
    if (locked) {
      cover();
    }
  }, [locked, lockVersion, cover]);

  const scratch = async (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (locked || !mountedRef.current) return;
    const foilCanvas = foilCanvasRef.current;
    const foilCtx = foilCanvas?.getContext("2d");
    if (!foilCanvas || !foilCtx) return;

    const rect = foilCanvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) * foilCanvas.width) / rect.width;
    const y = ((e.clientY - rect.top) * foilCanvas.height) / rect.height;

    if (!activeRef.current) {
      activeRef.current = true;
      const myGen = ++revealGenRef.current;
      const startLockVersion = lockVersionRef.current;
      try {
        const value = await onReveal();
        // Guard against lock/cover/unmount racing with async reveal (C-07)
        if (
          !mountedRef.current ||
          revealGenRef.current !== myGen ||
          lockVersionRef.current !== startLockVersion ||
          !value
        ) {
          if (revealGenRef.current === myGen) {
            activeRef.current = false;
          }
          return;
        }
        drawSecretOnCanvas(value);
        setActive(true);
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(cover, 10000);
      } catch {
        if (revealGenRef.current === myGen) {
          activeRef.current = false;
        }
        return;
      }
    }

    foilCtx.globalCompositeOperation = "destination-out";
    foilCtx.beginPath();
    foilCtx.arc(x, y, 13, 0, Math.PI * 2);
    foilCtx.fill();
  };

  return (
    <div
      className="scratch-wrap"
      onClick={e => e.stopPropagation()}
      onPointerDown={e => e.stopPropagation()}
    >
      <div className="scratch-stage-irr">
        <canvas
          ref={secretCanvasRef}
          width={360}
          height={44}
          className="secret-canvas"
          aria-hidden="true"
        />
        <canvas
          ref={foilCanvasRef}
          width={360}
          height={44}
          className="scratch-canvas"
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
      <div className="scratch-meta">
        {active ? (
          <>
            <span className="revealed-note">
              <ShieldCheck size={13} /> Auto-covers in 10s
            </span>
            <button type="button" className="text-button" onClick={cover}>
              Cover now
            </button>
          </>
        ) : (
          <span className="scratch-hint">Scratch over an area to reveal only that part</span>
        )}
      </div>
    </div>
  );
}
