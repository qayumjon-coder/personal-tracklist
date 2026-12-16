import { useEffect, useRef, useState } from 'react';
import { formatTime } from '../utils/formatTime';
import { THEME_COLORS, hexToRgb, useSettings } from '../contexts/SettingsContext';

interface ProgressBarProps {
  progress: number;
  buffered?: number;
  onSeek: (percentage: number) => void;
  duration?: number; // seconds (optional) to show times
  playing?: boolean;
  analyser?: AnalyserNode | null;
}

interface EdgeHaloCanvasProps {
  playing: boolean;
  analyser?: AnalyserNode | null;
  progressPct: number;
}

/**
 * Renders dense, thin audio-reactive spectrum rays attached directly to the
 * top and bottom edges of the progress bar, fading from accent to transparent.
 */
function EdgeHaloProgressCanvas({ playing, analyser, progressPct }: EdgeHaloCanvasProps) {
  const { theme } = useSettings();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const progressRef = useRef(progressPct);
  const topBarsRef = useRef<Float32Array>(new Float32Array(120));
  const botBarsRef = useRef<Float32Array>(new Float32Array(120));

  useEffect(() => {
    progressRef.current = progressPct;
  }, [progressPct]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const NUM_RAYS = 120;
    const bufferLength = analyser ? analyser.frequencyBinCount : 0;
    const freqData = new Uint8Array(bufferLength);
    const palette = THEME_COLORS[theme] || THEME_COLORS.aqua;
    const primaryRgb = hexToRgb(palette.primary);

    const drawFrame = () => {
      if (document.hidden) {
        if (playing) rafRef.current = requestAnimationFrame(drawFrame);
        return;
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (width === 0 || height === 0) {
        if (playing) rafRef.current = requestAnimationFrame(drawFrame);
        return;
      }

      const targetW = Math.round(width * dpr);
      const targetH = Math.round(height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const topBars = topBarsRef.current;
      const botBars = botBarsRef.current;

      if (playing && analyser && bufferLength > 0) {
        analyser.getByteFrequencyData(freqData);
        const maxBin = Math.max(12, Math.floor(bufferLength * 0.36));

        for (let i = 0; i < NUM_RAYS; i++) {
          const lobeTop = Math.abs(Math.sin((i / NUM_RAYS) * Math.PI * 2.5 + 0.25));
          const macroTop = 1 + Math.floor(Math.pow(lobeTop, 1.4) * (maxBin - 2));
          const scatterTop = 1 + ((i * 7) % Math.max(2, maxBin - 2));
          const rawTop = freqData[macroTop] * 0.72 + freqData[scatterTop] * 0.28;
          const varTop = 0.72 + 0.36 * Math.abs(Math.sin(i * 0.73 + Math.cos(i * 0.31) * 1.9));
          const targetTop = Math.pow(Math.tanh((rawTop / 255) * (0.8 + lobeTop * 0.9) * varTop * 0.86), 1.22);

          const rateTop = targetTop > topBars[i] ? 0.68 : 0.32;
          topBars[i] += (targetTop - topBars[i]) * rateTop;

          // Complementary offset for lower edge so top and bottom feel alive yet varied
          const lobeBot = Math.abs(Math.cos((i / NUM_RAYS) * Math.PI * 2.5 - 0.4));
          const macroBot = 1 + Math.floor(Math.pow(lobeBot, 1.4) * (maxBin - 2));
          const scatterBot = 1 + (((i + 19) * 11) % Math.max(2, maxBin - 2));
          const rawBot = freqData[macroBot] * 0.72 + freqData[scatterBot] * 0.28;
          const varBot = 0.7 + 0.38 * Math.abs(Math.cos(i * 0.67 + Math.sin(i * 0.29) * 1.7));
          const targetBot = Math.pow(Math.tanh((rawBot / 255) * (0.78 + lobeBot * 0.88) * varBot * 0.86), 1.22);

          const rateBot = targetBot > botBars[i] ? 0.68 : 0.32;
          botBars[i] += (targetBot - botBars[i]) * rateBot;
        }
      } else {
        for (let i = 0; i < NUM_RAYS; i++) {
          topBars[i] *= 0.85;
          botBars[i] *= 0.85;
        }
      }

      const cy = height / 2;
      const barHalfH = 3; // matches h-1.5 (6px) central progress bar
      const topAttachY = cy - barHalfH;
      const botAttachY = cy + barHalfH;
      const maxRayLen = Math.max(8, cy - barHalfH - 2);
      const progressX = (progressRef.current / 100) * width;
      const lineW = Math.max(0.85, Math.min(1.2, (width / NUM_RAYS) * 0.34));

      ctx.lineCap = 'round';
      ctx.lineWidth = lineW;

      const drawRay = (x: number, y0: number, y1: number, energy: number, baseAlpha: number) => {
        const alpha = (playing ? Math.min(0.95, 0.35 + energy * 0.62) : 0.28) * baseAlpha;
        const grad = ctx.createLinearGradient(x, y0, x, y1);
        grad.addColorStop(0, `rgba(${primaryRgb}, ${alpha})`);
        grad.addColorStop(0.55, `rgba(${primaryRgb}, ${alpha * 0.58})`);
        grad.addColorStop(1, `rgba(${primaryRgb}, 0)`);
        ctx.beginPath();
        ctx.moveTo(x, y0);
        ctx.lineTo(x, y1);
        ctx.strokeStyle = grad;
        ctx.stroke();
      };

      for (let i = 0; i < NUM_RAYS; i++) {
        const x = 1.5 + (i / (NUM_RAYS - 1)) * (width - 3);
        const isPassed = x <= progressX;
        const baseAlpha = isPassed ? 1 : 0.45;

        // Spatial height contour: edges stay at baseline (~35px), two inner shoulders rise moderately (~42px), center soars tall (~59px)
        const distFromCenter = Math.abs((i / (NUM_RAYS - 1)) * 2 - 1);
        const centerBell = Math.exp(-(distFromCenter * distFromCenter) / (2 * 0.19 * 0.19));
        const shoulderBell = Math.exp(-(distFromCenter * distFromCenter) / (2 * 0.52 * 0.52));
        const zoneScale = 0.59 + 0.13 * shoulderBell + 0.28 * centerBell;
        const rayCap = maxRayLen * zoneScale;
        const minLen = (playing ? 4 : 2.5) * (0.85 + 0.45 * centerBell);

        const lenTop = Math.max(minLen, topBars[i] * rayCap);
        drawRay(x, topAttachY, topAttachY - lenTop, topBars[i], baseAlpha);

        const lenBot = Math.max(minLen, botBars[i] * rayCap);
        drawRay(x, botAttachY, botAttachY + lenBot, botBars[i], baseAlpha);
      }

      if (playing || topBars.some(v => v > 0.015) || botBars.some(v => v > 0.015)) {
        rafRef.current = requestAnimationFrame(drawFrame);
      }
    };

    rafRef.current = requestAnimationFrame(drawFrame);
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [playing, analyser, theme]);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-x-0 top-1/2 -translate-y-1/2 w-full h-32 pointer-events-none z-0"
      aria-hidden="true"
    />
  );
}

const WAVEFORM_BARS = Array.from({ length: 36 }, (_, i) => Math.floor(Math.sin((i * 11) % 7) * 35 + 50));

export function ProgressBar({ progress, buffered = 0, onSeek, duration, playing = false, analyser = null }: ProgressBarProps) {
  const { progressBarMode } = useSettings();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const onSeekRef = useRef(onSeek);
  const [isDragging, setIsDragging] = useState(false);
  const [localProgress, setLocalProgress] = useState(() => Math.min(100, Math.max(0, progress || 0)));
  const [hovered, setHovered] = useState(false);

  useEffect(() => {
    onSeekRef.current = onSeek;
  }, [onSeek]);

  useEffect(() => {
    // Keep localProgress in sync when not dragging
    if (!draggingRef.current) setLocalProgress(Math.min(100, Math.max(0, progress || 0)));
  }, [progress]);

  const calcPercentageFromClientX = (clientX: number) => {
    const el = containerRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const x = clientX - rect.left;
    const pct = Math.min(100, Math.max(0, (x / Math.max(1, rect.width)) * 100));
    return pct;
  };

  const startDrag = (clientX: number) => {
    draggingRef.current = true;
    setIsDragging(true);
    const pct = calcPercentageFromClientX(clientX);
    setLocalProgress(pct);
    onSeekRef.current(pct);
  };

  const endDrag = () => {
    if (draggingRef.current) {
      draggingRef.current = false;
      setIsDragging(false);
    }
  };

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      if (!draggingRef.current) return;
      const pct = calcPercentageFromClientX(e.clientX);
      setLocalProgress(pct);
      onSeekRef.current(pct);
    };
    const onPointerUp = () => endDrag();

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);

    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore unsupported capture */ }
    startDrag(e.clientX);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    // Left/Right arrows for accessibility (prevent global track-skip)
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      e.stopPropagation();
      const step = e.shiftKey ? 10 : 1; // shift = bigger steps
      const delta = e.key === 'ArrowRight' ? step : -step;
      const next = Math.min(100, Math.max(0, (localProgress || 0) + delta));
      setLocalProgress(next);
      onSeekRef.current(next);
    }
  };

  const safeProgress = Math.min(100, Math.max(0, localProgress || 0));

  // compute tooltip time (seconds)
  const tooltipTime = (typeof duration === 'number' && !isNaN(duration)) ? (duration * safeProgress) / 100 : 0;

  // Render Standard or Edge Halo Mode
  if (progressBarMode === 'standard' || progressBarMode === 'halo') {
    const isHalo = progressBarMode === 'halo';
    return (
      <div
        ref={containerRef}
        onPointerDown={handlePointerDown}
        onPointerCancel={endDrag}
        onKeyDown={handleKeyDown}
        tabIndex={0}
        aria-label="Song progress"
        onPointerEnter={() => setHovered(true)}
        onPointerLeave={() => setHovered(false)}
        className={`w-full relative group focus:outline-none touch-none cursor-pointer ${
          isHalo ? 'py-6' : 'py-2'
        }`}
        role="slider"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(safeProgress)}
      >
        {isHalo && (
          <EdgeHaloProgressCanvas
            playing={playing}
            analyser={analyser}
            progressPct={safeProgress}
          />
        )}

        {/* Actual bar */}
        <div className="w-full h-1.5 bg-[var(--text-secondary)]/10 border border-[var(--text-secondary)]/30 relative z-10 bg-clip-content overflow-visible">
          {/* Buffer Bar (shaffof va config mavzusiga mos) */}
          {buffered > 0 && (
            <div
              className="absolute left-0 top-0 bottom-0 bg-[var(--accent)]/15 border-r border-[var(--accent)]/25 pointer-events-none transition-[width] duration-300"
              style={{ width: `${Math.min(100, Math.max(0, buffered))}%` }}
              title={`Buffered: ${Math.round(buffered)}%`}
            />
          )}

          {/* Active progress bar */}
          <div
            className="absolute left-0 top-0 bottom-0 bg-[var(--accent)] pointer-events-none opacity-90 shadow-[0_0_10px_var(--accent)]"
            style={{ width: `${safeProgress}%` }}
          />

          <div
            className={`absolute top-1/2 -translate-y-1/2 w-3 h-5 bg-[var(--bg-main)] border border-[var(--accent)] shadow-[0_0_10px_var(--accent)] transform -translate-x-1/2 transition-transform duration-150 z-10 pointer-events-none ${
              hovered || isDragging ? 'scale-100 opacity-100' : 'scale-0 opacity-0 group-hover:scale-100 group-hover:opacity-100'
            }`}
            style={{ left: `${safeProgress}%` }}
            aria-hidden
          />
        </div>

        {(hovered || isDragging) && (
          <div
            className="absolute px-2 py-1 bg-black/90 backdrop-blur-md border border-[var(--accent)]/50 text-[var(--accent)] text-[10px] font-mono shadow-xl z-20 pointer-events-none"
            style={{ left: `${safeProgress}%`, transform: 'translate(-50%, -2rem)', top: 0 }}
          >
            {formatTime(tooltipTime)}
          </div>
        )}
      </div>
    );
  }

  // Render Waveform Mode
  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerCancel={endDrag}
      onKeyDown={handleKeyDown}
      tabIndex={0}
      aria-label="Song progress"
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      className="w-full h-8 cursor-pointer relative group focus:outline-none touch-none"
      role="slider"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(safeProgress)}
    >
      <div className="w-full h-full bg-black/40 border border-[var(--text-secondary)]/20 px-1 flex items-center justify-between gap-[2px] overflow-hidden relative">
        {/* Waveform Bars */}
        {WAVEFORM_BARS.map((height, i) => {
          const barPct = (i / WAVEFORM_BARS.length) * 100;
          const isPassed = barPct <= safeProgress;
          const isBuffered = buffered > 0 && barPct <= buffered;
          return (
            <div
              key={i}
              className={`flex-1 transition-all duration-150 pointer-events-none ${
                isPassed
                  ? 'bg-[var(--accent)] shadow-[0_0_8px_var(--accent)] opacity-90'
                  : isBuffered
                  ? 'bg-[var(--accent)]/30 shadow-[0_0_4px_rgba(var(--accent-rgb),0.2)]'
                  : 'bg-[var(--text-secondary)]/20 opacity-30 group-hover:opacity-50'
              }`}
              style={{ height: `${height}%` }}
            />
          );
        })}

        {/* Seek Position Line Indicator */}
        <div
          className="absolute top-0 bottom-0 w-[2px] bg-white shadow-[0_0_10px_#fff] z-10 pointer-events-none"
          style={{ left: `${safeProgress}%` }}
        />
      </div>

      {/* Tooltip outside overflow-hidden so hover/drag time is never clipped */}
      {(hovered || isDragging) && (
        <div
          className="absolute top-0 px-2 py-1 bg-black/90 backdrop-blur-md border border-[var(--accent)]/50 text-[var(--accent)] text-[10px] font-mono shadow-xl z-20 pointer-events-none"
          style={{ left: `${safeProgress}%`, transform: 'translate(-50%, -2rem)' }}
        >
          {formatTime(tooltipTime)}
        </div>
      )}
    </div>
  );
}