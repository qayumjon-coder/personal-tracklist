import { useEffect, useRef, useState } from "react";
import { useSettings, THEME_COLORS, hexToRgb } from "../contexts/SettingsContext";

interface VisualizerProps {
  playing: boolean;
  analyser?: AnalyserNode | null;
  position?: 'center' | 'bottom';
  coverUrl?: string;
  trackKey?: number | string;
  audioRef?: React.RefObject<HTMLAudioElement | null>;
  duration?: number;
  playbackRate?: number;
  onSeek?: (percentage: number) => void;
  onTogglePlay?: () => void;
}

export function Visualizer({
  playing,
  analyser,
  position = 'center',
  coverUrl,
  trackKey,
  audioRef,
  duration,
  playbackRate,
  onSeek,
  onTogglePlay,
}: VisualizerProps) {
  const { visualizerMode, theme } = useSettings();
  const accentColorRef = useRef('#00E5FF');
  const accentRgbRef = useRef('0, 255, 255');

  useEffect(() => {
    const selected = THEME_COLORS[theme] || THEME_COLORS.aqua;
    accentColorRef.current = selected.primary;
    accentRgbRef.current = hexToRgb(selected.primary);
  }, [theme, visualizerMode]);

  // Refs for Bars
  const [barCount, setBarCount] = useState(32);
  const containerRef = useRef<HTMLDivElement>(null);
  const barsRef = useRef<HTMLDivElement[]>([]);

  useEffect(() => {
    const updateCount = () => {
      setBarCount(window.innerWidth < 640 ? 16 : 32);
    };
    updateCount();
    window.addEventListener('resize', updateCount);
    return () => window.removeEventListener('resize', updateCount);
  }, []);

  const BAR_COUNT = barCount;

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animationRef = useRef<number | null>(null);
  const valuesRef = useRef<number[]>(new Array(32).fill(5)); // Keep values buffer at max size for stability

  useEffect(() => {
    // Cleanup previous animation
    if (animationRef.current) cancelAnimationFrame(animationRef.current);

    if (visualizerMode === 'off' || visualizerMode === 'fade' || visualizerMode === 'scale' || visualizerMode === 'halo') {
      return;
    }

    const bufferLength = analyser ? analyser.frequencyBinCount : 0;
    const dataArray = new Uint8Array(bufferLength);

    // WAVE MODE (Canvas)
    if (visualizerMode === 'wave') {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const animateWave = () => {
        if (document.hidden) {
          if (playing) animationRef.current = requestAnimationFrame(animateWave);
          return;
        }

        // Resize canvas to match display size
        if (canvas.width !== canvas.clientWidth || canvas.height !== canvas.clientHeight) {
          canvas.width = canvas.clientWidth;
          canvas.height = canvas.clientHeight;
        }

        const width = canvas.width;
        const height = canvas.height;

        ctx.clearRect(0, 0, width, height);

        if (!playing || !analyser) {
          // Draw a flat line if not playing
          const cy = position === 'bottom' ? height * 0.75 : height / 2;
          ctx.beginPath();
          ctx.moveTo(0, cy);
          ctx.lineTo(width, cy);
          ctx.strokeStyle = `rgba(${accentRgbRef.current}, 0.2)`; // Faint line
          ctx.lineWidth = 2;
          ctx.stroke();
          // animationRef.current = requestAnimationFrame(animateWave); // Optional: keep animating? No need if static.
          return;
        }

        analyser.getByteTimeDomainData(dataArray);

        ctx.lineWidth = 2;
        // We use the dynamic accent color
        const accentColor = accentColorRef.current;
        ctx.strokeStyle = accentColor;
        ctx.shadowBlur = 10;
        ctx.shadowColor = accentColor;

        // Calculate volume/energy for amplitude
        let sum = 0;
        for (let i = 0; i < bufferLength; i++) {
          const v = dataArray[i] - 128; // Center at 0 (-128 to 128)
          sum += v * v;
        }
        const rms = Math.sqrt(sum / bufferLength);
        // Scale RMS to a reasonable amplitude (e.g. 0 to height/2)
        // base amplitude + music reaction
        const amplitude = (rms / 64) * (height / 3);

        // Increment phase for movement
        // Storing phase on the canvas element or closure would be better, 
        // but for now let's use a static/global-ish approach or just a time-based one.
        // Actually, we can use performance.now()
        const time = performance.now() / 200; // Speed control

        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.beginPath();

        // Draw Sine Wave
        // We'll draw one or two periods across the width
        const frequency = 0.02; // Controls how many peaks visible
        const cy = position === 'bottom' ? height * 0.75 : height / 2;

        ctx.moveTo(0, cy);

        for (let x = 0; x < width; x++) {
          // y = A * sin(B * x + C) + D
          // A = amplitude
          // B = frequency
          // C = phase (time)
          // D = vertical shift (height / 2)

          const y = cy + Math.sin(x * frequency + time) * amplitude;
          ctx.lineTo(x, y);
        }

        ctx.stroke();

        if (playing) {
          animationRef.current = requestAnimationFrame(animateWave);
        }
      };
      animateWave();
    }

    // MULTIWAVE MODE (Canvas)
    else if (visualizerMode === 'multiwave') {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Holographic Neon Ribbons - 4 distinct layers
      const waveConfigs = [
        { color: '147, 51, 234', freqMod: 0.1, ampMod: 1.8, phaseSpeed: 0.5, name: 'Bass' },
        { color: '236, 72, 153', freqMod: 0.3, ampMod: 1.2, phaseSpeed: 0.8, name: 'LowMid' },
        { color: '59, 130, 246', freqMod: 0.6, ampMod: 0.8, phaseSpeed: 1.2, name: 'HighMid' },
        { color: '34, 197, 94',  freqMod: 0.9, ampMod: 0.5, phaseSpeed: 1.6, name: 'Treble' }
      ];
      const numWaves = waveConfigs.length;

      const animateMultiWave = () => {
        if (document.hidden) {
          if (playing) animationRef.current = requestAnimationFrame(animateMultiWave);
          return;
        }

        if (canvas.width !== canvas.clientWidth || canvas.height !== canvas.clientHeight) {
          canvas.width = canvas.clientWidth;
          canvas.height = canvas.clientHeight;
        }

        const width = canvas.width;
        const height = canvas.height;
        const centerY = position === 'bottom' ? height * 0.75 : height / 2;

        ctx.clearRect(0, 0, width, height);

        if (!playing || !analyser) {
          ctx.beginPath();
          ctx.moveTo(0, centerY);
          ctx.lineTo(width, centerY);
          ctx.strokeStyle = `rgba(${accentRgbRef.current}, 0.2)`;
          ctx.lineWidth = 2;
          ctx.stroke();
          return;
        }

        analyser.getByteTimeDomainData(dataArray);

        const freqData = new Uint8Array(analyser.frequencyBinCount);
        analyser.getByteFrequencyData(freqData);

        let sum = 0;
        for (let i = 0; i < bufferLength; i++) {
          const v = dataArray[i] - 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / bufferLength);
        const baseAmplitude = (rms / 64) * (height / 3);

        const time = performance.now() / 1000;

        // Performance: Draw by taking steps instead of every pixel
        const step = Math.max(1, Math.floor(width / 250)); // ~250 points across screen

        // Use 'screen' for additive blending, but without expensive shadowBlur
        ctx.globalCompositeOperation = 'screen';

        for (let w = 0; w < numWaves; w++) {
          const config = waveConfigs[w];
          const wavePhase = time * config.phaseSpeed;
          
          // Focus on different frequency bands based on layer
          const freqIdx = Math.floor((w / numWaves) * (freqData.length * 0.7)); 
          const freqAmpModifier = 1 + (freqData[freqIdx] / 255) * config.ampMod;

          ctx.beginPath();
          ctx.moveTo(0, centerY);

          // Top Half (forward)
          for (let x = 0; x <= width; x += step) {
            const normX = x / width;
            const envelope = Math.pow(Math.sin(normX * Math.PI), 2);

            const dataIdxFloat = normX * (bufferLength - 1);
            const idx1 = Math.floor(dataIdxFloat);
            const idx2 = Math.min(idx1 + 1, bufferLength - 1);
            const frac = dataIdxFloat - idx1;
            const smoothFrac = frac * frac * (3 - 2 * frac);

            const val1 = (dataArray[idx1] - 128) / 128;
            const val2 = (dataArray[idx2] - 128) / 128;
            const signal = val1 + (val2 - val1) * smoothFrac;

            // Sine wave offset to give flow even when audio is quiet
            const sineOffset = Math.sin(normX * 10 * config.freqMod + wavePhase);
            const yOffset = (sineOffset * 0.3 + signal * config.ampMod) * baseAmplitude * freqAmpModifier * envelope;

            ctx.lineTo(x, centerY - Math.abs(yOffset));
          }

          // Bottom Half (backward reflection)
          for (let x = width; x >= 0; x -= step) {
            const normX = x / width;
            const envelope = Math.pow(Math.sin(normX * Math.PI), 2);

            const dataIdxFloat = normX * (bufferLength - 1);
            const idx1 = Math.floor(dataIdxFloat);
            const idx2 = Math.min(idx1 + 1, bufferLength - 1);
            const frac = dataIdxFloat - idx1;
            const smoothFrac = frac * frac * (3 - 2 * frac);

            const val1 = (dataArray[idx1] - 128) / 128;
            const val2 = (dataArray[idx2] - 128) / 128;
            const signal = val1 + (val2 - val1) * smoothFrac;

            const sineOffset = Math.sin(normX * 10 * config.freqMod + wavePhase);
            const yOffset = (sineOffset * 0.3 + signal * config.ampMod) * baseAmplitude * freqAmpModifier * envelope;

            ctx.lineTo(x, centerY + Math.abs(yOffset));
          }

          ctx.closePath();

          // Fill with subtle transparent color
          ctx.fillStyle = `rgba(${config.color}, 0.15)`;
          ctx.fill();

          // Stroke with solid glowing color
          ctx.strokeStyle = `rgba(${config.color}, 0.8)`;
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }

        // Add a central bright pulse line
        ctx.globalCompositeOperation = 'source-over';
        ctx.beginPath();
        ctx.moveTo(0, centerY);

        const centerAmp = baseAmplitude * 0.6;
        for (let x = 0; x <= width; x += step) {
          const normX = x / width;
          const envelope = Math.pow(Math.sin(normX * Math.PI), 2);
          
          const dataIdxFloat = normX * (bufferLength - 1);
          const idx1 = Math.floor(dataIdxFloat);
          const idx2 = Math.min(idx1 + 1, bufferLength - 1);
          const frac = dataIdxFloat - idx1;
          const signal = ((dataArray[idx1] - 128) / 128) * (1 - frac) + ((dataArray[idx2] - 128) / 128) * frac;

          ctx.lineTo(x, centerY + signal * centerAmp * envelope);
        }

        ctx.strokeStyle = `rgba(${accentRgbRef.current}, 0.8)`;
        ctx.lineWidth = 2;
        ctx.stroke();

        // Inner glowing core
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1;
        ctx.stroke();

        if (playing) {
          animationRef.current = requestAnimationFrame(animateMultiWave);
        }
      };
      animateMultiWave();
    }

    // BARS MODE (DOM Elements)
    else if (visualizerMode === 'bars') {
      // Collect refs
      if (containerRef.current) {
        barsRef.current = Array.from(containerRef.current.children) as HTMLDivElement[];
      }

      const animateBars = () => {
        if (document.hidden) {
          if (playing) animationRef.current = requestAnimationFrame(animateBars);
          return;
        }

        if (playing && analyser) {
          analyser.getByteFrequencyData(dataArray);
        }

        const targetValues = valuesRef.current.map((prevVal, i) => {
          if (!playing || !analyser) return Math.max(5, prevVal * 0.9);
          const dataIndex = Math.floor(i * 1.5) + 2;
          const rawValue = dataArray[dataIndex] || 0;
          let target = (rawValue / 255) * 100 * 1.2;
          return Math.max(5, Math.min(100, target));
        });

        valuesRef.current = valuesRef.current.map((prev, i) => {
          const target = targetValues[i];
          const next = prev + (target - prev) * 0.2;

          const bar = barsRef.current[i];
          if (bar) {
            bar.style.height = `${next}%`;
            bar.style.transform = 'none';
          }
          return next;
        });

        if (playing || valuesRef.current.some(v => v > 5.2)) {
          animationRef.current = requestAnimationFrame(animateBars);
        }
      };

      // We always run once to set the static baseline
      animateBars();
    }


    // AURORA NEON BEATS MODE (Vertical Aurora/Neon bars with high performance)
    else if (visualizerMode === 'aurora') {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // const numBeams = 100; // Increased to 100 for exact high-density neon line replication

      // Define atmospheric colors dynamically linked to the website's themes
      const themePalettes: Record<string, {
        primary: string;
        secondary: string;
      }> = {
        aqua: { primary: '0, 255, 255', secondary: '0, 136, 136' },
        green: { primary: '0, 255, 0', secondary: '0, 136, 0' },
        amber: { primary: '255, 176, 0', secondary: '136, 85, 0' },
        pink: { primary: '255, 0, 255', secondary: '136, 0, 136' },
        red: { primary: '255, 0, 0', secondary: '136, 0, 0' },
        neon: { primary: '0, 255, 255', secondary: '255, 0, 255' },
        toxic: { primary: '0, 255, 0', secondary: '157, 0, 255' },
        sunset: { primary: '255, 204, 0', secondary: '255, 0, 102' },
        matrix: { primary: '0, 255, 0', secondary: '0, 51, 0' }
      };

      // Initialize 40 ambient floating particles (Aurora dust)
      const numParticles = 45;
      const particles = Array.from({ length: numParticles }, () => ({
        x: Math.random() * 100,
        y: Math.random() * 100,
        size: 1.2 + Math.random() * 2.0,
        speedY: 0.15 + Math.random() * 0.35,
        amplitudeX: 0.3 + Math.random() * 1.2,
        phase: Math.random() * Math.PI * 2,
        speedPhase: 0.01 + Math.random() * 0.02
      }));
      const animateAurora = () => {
        if (document.hidden) {
          if (playing) animationRef.current = requestAnimationFrame(animateAurora);
          return;
        }

        if (canvas.width !== canvas.clientWidth || canvas.height !== canvas.clientHeight) {
          canvas.width = canvas.clientWidth;
          canvas.height = canvas.clientHeight;
        }

        const width = canvas.width;
        const height = canvas.height;
        const cy = position === 'bottom' ? height * 0.75 : height / 2;

        ctx.clearRect(0, 0, width, height);

        let bassIntensity = 0;
        let rms = 0;

        if (playing && analyser) {
          analyser.getByteFrequencyData(dataArray);

          // Calculate bass energy (first 15 frequency bands)
          let bassSum = 0;
          const bassBins = 15;
          for (let b = 0; b < bassBins; b++) {
            bassSum += dataArray[b] || 0;
          }
          bassIntensity = bassSum / (bassBins * 255);

          // Calculate overall RMS/volume energy
          let totalSum = 0;
          const totalBins = Math.min(bufferLength, 128);
          for (let b = 0; b < totalBins; b++) {
            totalSum += dataArray[b] || 0;
          }
          rms = totalSum / (totalBins * 255);
        }

        const palette = themePalettes[theme] || themePalettes.aqua;

        // 1. Draw deep ambient radial backdrop glow pulsing with bass
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        const bgGlowRad = Math.max(100, Math.min(width, height) * (0.35 + bassIntensity * 0.25));
        const bgGradient = ctx.createRadialGradient(width / 2, cy, 0, width / 2, cy, bgGlowRad);
        bgGradient.addColorStop(0, `rgba(${palette.primary}, ${0.12 + bassIntensity * 0.18})`);
        bgGradient.addColorStop(0.5, `rgba(${palette.secondary}, ${0.04 + bassIntensity * 0.06})`);
        bgGradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = bgGradient;
        ctx.fillRect(0, 0, width, height);
        ctx.restore();

        // 2. Render & Update Floating Particles (Aurora Dust)
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        for (let p = 0; p < numParticles; p++) {
          const part = particles[p];

          // Particles float upwards, speed is modulated by overall music volume
          part.y -= part.speedY * (1.0 + rms * 2.5);
          part.phase += part.speedPhase;

          // Recycle particles going off-screen
          if (part.y < -5) {
            part.y = 105;
            part.x = Math.random() * 100;
          }

          const px = (part.x / 100) * width + Math.sin(part.phase) * part.amplitudeX * 20;
          const py = (part.y / 100) * height;

          // Glow bubble for the particle
          const pRadius = part.size * (2.0 + rms * 2.5);
          const pGlow = ctx.createRadialGradient(px, py, 0, px, py, pRadius);
          pGlow.addColorStop(0, `rgba(${palette.primary}, ${0.8 + rms * 0.2})`);
          pGlow.addColorStop(0.3, `rgba(${palette.secondary}, ${0.35 * (1.0 + rms)})`);
          pGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');

          ctx.fillStyle = pGlow;
          ctx.beginPath();
          ctx.arc(px, py, pRadius, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        // 3. Ultra-Realistic Aurora Borealis Effect
        ctx.globalCompositeOperation = 'lighter';
        const time = performance.now() * 0.0003;

        const sliceWidth = 3;
        const numSlices = Math.ceil(width / sliceWidth);

        const getBaseY = (normX: number, layer: number) => {
          const sway1 = Math.sin(time * 0.5 + normX * 3 + layer);
          const sway2 = Math.sin(time * 0.8 + normX * 5 - layer * 2);
          const sway3 = Math.cos(time * 0.3 + normX * 7 + layer * 3);

          return cy + 60 + (sway1 * 40 + sway2 * 20 + sway3 * 10) - (bassIntensity * 40);
        };

        const [r1, g1, b1] = palette.primary.split(',').map(Number);
        const [r2, g2, b2] = palette.secondary.split(',').map(Number);

        // Pre-calculate smoothed frequency data to avoid jagged spikes (removes "fluid stream" look)
        const smoothedAudio = new Array(numSlices).fill(0);
        for (let i = 0; i < numSlices; i++) {
          const normDist = Math.abs((i / numSlices) - 0.5) * 2;
          const freqIdx = Math.floor(Math.min(1, normDist) * (bufferLength * 0.35));
          const freqVal = playing && analyser ? dataArray[freqIdx] / 255 : 0;
          smoothedAudio[i] = freqVal;
        }

        // Moving average to create broad majestic pillars instead of narrow fluid drops
        const smoothRadius = Math.max(10, Math.floor(numSlices / 15));
        const finalAudio = new Array(numSlices).fill(0);
        for (let i = 0; i < numSlices; i++) {
          let sum = 0;
          let count = 0;
          for (let j = -smoothRadius; j <= smoothRadius; j++) {
            if (i + j >= 0 && i + j < numSlices) {
              sum += smoothedAudio[i + j];
              count++;
            }
          }
          finalAudio[i] = sum / count;
        }

        // Draw 3 layers of aurora for immense depth
        for (let layer = 0; layer < 3; layer++) {
          const layerScale = 1 - layer * 0.2;

          // Background layers naturally shift toward the secondary theme color
          const blendL = layer * 0.4;
          const rL = Math.round(r1 * (1 - blendL) + r2 * blendL);
          const gL = Math.round(g1 * (1 - blendL) + g2 * blendL);
          const bL = Math.round(b1 * (1 - blendL) + b2 * blendL);

          for (let i = 0; i < numSlices; i++) {
            const x = i * sliceWidth;
            const normX = i / numSlices;
            const normDist = Math.abs(normX - 0.5) * 2;
            const envelope = Math.max(0, 1 - Math.pow(normDist, 2.0));

            const baseY = getBaseY(normX, layer);

            // Broad, majestic folds instead of narrow jittery ones
            const fold = Math.sin(time * 2 + normX * 8 + layer * 5);
            const foldIntensity = Math.max(0, fold); // 0 to 1

            // Shimmering effect for the pillar
            const shimmer = Math.sin(time * 3 + normX * 4 + layer) * 0.5 + 0.5;

            // Smooth audio
            const freqVal = finalAudio[i];

            // Pillar height: emphasize smooth folds over jagged frequencies for a true aurora look
            let rayHeight = (height * 0.15) + (freqVal * height * 0.35) + (foldIntensity * height * 0.5);
            rayHeight *= (1.0 + rms * 1.5);
            rayHeight *= envelope * layerScale;

            // Ensure no harsh box cutoff, let it flow naturally
            rayHeight = Math.min(rayHeight, height * 0.9);

            if (rayHeight <= 1) continue;

            const grad = ctx.createLinearGradient(x, baseY, x, baseY - rayHeight);

            // The brightness at the bottom creates the "ribbon" naturally without drawing a harsh stroke line
            let alpha = (0.05 + shimmer * 0.15 + foldIntensity * 0.2 + freqVal * 0.3) * layerScale * envelope;
            alpha *= 1.0; // Reduced to let individual rays breathe and prevent solid white blocks

            grad.addColorStop(0, `rgba(${rL}, ${gL}, ${bL}, ${alpha * 1.5})`); // Stronger base
            grad.addColorStop(0.2, `rgba(${rL}, ${gL}, ${bL}, ${alpha * 0.8})`);
            grad.addColorStop(0.6, `rgba(${rL}, ${gL}, ${bL}, ${alpha * 0.3})`);
            grad.addColorStop(1, `rgba(${rL}, ${gL}, ${bL}, 0)`);

            ctx.fillStyle = grad;
            ctx.fillRect(x, baseY - rayHeight, sliceWidth + 1, rayHeight);

            // Add downward rays (mirrored effect)
            let downRayHeight = rayHeight * 0.7; // Slightly shorter for a reflection feel
            downRayHeight = Math.min(downRayHeight, height - baseY);

            if (downRayHeight > 1) {
              const downGrad = ctx.createLinearGradient(x, baseY, x, baseY + downRayHeight);
              downGrad.addColorStop(0, `rgba(${rL}, ${gL}, ${bL}, ${alpha * 1.2})`); // Slightly softer base
              downGrad.addColorStop(0.2, `rgba(${rL}, ${gL}, ${bL}, ${alpha * 0.6})`);
              downGrad.addColorStop(0.6, `rgba(${rL}, ${gL}, ${bL}, ${alpha * 0.2})`);
              downGrad.addColorStop(1, `rgba(${rL}, ${gL}, ${bL}, 0)`);

              ctx.fillStyle = downGrad;
              ctx.fillRect(x, baseY, sliceWidth + 1, downRayHeight);
            }
          }
        }

        // Reset global alpha and states for safety
        ctx.globalAlpha = 1.0;

        if (playing) {
          animationRef.current = requestAnimationFrame(animateAurora);
        }
      };

      animateAurora();
    }
    // STARS / WARP DRIVE MODE
    else if (visualizerMode === 'stars') {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const numStars = 400;
      const stars = Array.from({ length: numStars }, () => ({
        x: Math.random() * 2000 - 1000,
        y: Math.random() * 2000 - 1000,
        z: Math.random() * 2000,
        o: 0.1 + Math.random() * 0.9,
      }));

      const animateStars = () => {
        if (document.hidden) {
          if (playing) animationRef.current = requestAnimationFrame(animateStars);
          return;
        }

        if (canvas.width !== canvas.clientWidth || canvas.height !== canvas.clientHeight) {
          canvas.width = canvas.clientWidth;
          canvas.height = canvas.clientHeight;
        }

        const width = canvas.width;
        const height = canvas.height;
        const cx = width / 2;
        const cy = position === 'bottom' ? height * 0.75 : height / 2;

        // Dark background with trail effect
        ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
        ctx.fillRect(0, 0, width, height);

        let bass = 0;
        let rms = 0;
        if (playing && analyser) {
          analyser.getByteFrequencyData(dataArray);
          let bSum = 0;
          for (let i = 0; i < 15; i++) bSum += dataArray[i];
          bass = bSum / (15 * 255);

          let tSum = 0;
          for (let i = 0; i < Math.min(bufferLength, 128); i++) tSum += dataArray[i];
          rms = tSum / (Math.min(bufferLength, 128) * 255);
        }

        const [r, g, b] = accentRgbRef.current.split(',').map(Number);
        
        // Speed up the warp drive with bass
        const speed = 2 + (bass * 40);

        ctx.save();
        ctx.translate(cx, cy);

        // Center explosion / glow on heavy bass
        if (bass > 0.6) {
            const glowRad = (bass - 0.5) * 400;
            const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, glowRad);
            grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${bass * 0.3})`);
            grad.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(0, 0, glowRad, 0, Math.PI * 2);
            ctx.fill();
        }

        ctx.globalCompositeOperation = 'screen';
        
        stars.forEach(star => {
          star.z -= speed;
          if (star.z <= 0) {
            star.z = 2000;
            star.x = Math.random() * 2000 - 1000;
            star.y = Math.random() * 2000 - 1000;
          }

          const k = 128.0 / star.z;
          const px = star.x * k;
          const py = star.y * k;
          
          if (px > -cx && px < cx && py > -cy && py < cy) {
            const size = (1 - star.z / 2000) * (1.5 + rms * 4);
            const intensity = (1 - star.z / 2000);
            
            ctx.beginPath();
            ctx.arc(px, py, size, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${star.o * intensity})`;
            ctx.fill();
            
            // Warp trail (streak)
            if (bass > 0.3) {
              const trailLength = speed * (bass * 3);
              const oldK = 128.0 / (star.z + trailLength);
              const opx = star.x * oldK;
              const opy = star.y * oldK;
              ctx.beginPath();
              ctx.moveTo(opx, opy);
              ctx.lineTo(px, py);
              ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${star.o * intensity * 0.6})`;
              ctx.lineWidth = size * 0.6;
              ctx.stroke();
            }
          }
        });

        ctx.restore();

        if (playing) {
          animationRef.current = requestAnimationFrame(animateStars);
        }
      };

      animateStars();
    }

    // HEX MODE (Canvas)
    if (visualizerMode === 'hex') {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const hexRadius = 35;
      const hexWidth = Math.sqrt(3) * hexRadius;
      const hexHeight = 2 * hexRadius;
      const xOffset = hexWidth;
      const yOffset = hexHeight * 0.75;

      const drawHexagon = (x: number, y: number, radius: number, fillOpacity: number, strokeOpacity: number, glowIntensity: number) => {
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const angle = (Math.PI / 180) * (60 * i - 30);
          const px = x + radius * Math.cos(angle);
          const py = y + radius * Math.sin(angle);
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        
        const [r, g, b] = accentRgbRef.current.split(',').map(Number);
        
        // Add glow only for active hexes to save performance
        if (glowIntensity > 0.1) {
          ctx.shadowBlur = 20 * glowIntensity;
          ctx.shadowColor = `rgba(${r}, ${g}, ${b}, ${glowIntensity})`;
        } else {
          ctx.shadowBlur = 0;
        }

        if (fillOpacity > 0) {
          ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${fillOpacity})`;
          ctx.fill();
        }
        if (strokeOpacity > 0) {
          ctx.strokeStyle = `rgba(${r}, ${g}, ${b}, ${strokeOpacity})`;
          ctx.lineWidth = 1.5;
          ctx.stroke();
        }
        
        // Reset shadow to avoid leaking
        ctx.shadowBlur = 0;
      };

      const animateHex = () => {
        if (document.hidden) {
          if (playing) animationRef.current = requestAnimationFrame(animateHex);
          return;
        }

        if (canvas.width !== canvas.clientWidth || canvas.height !== canvas.clientHeight) {
          canvas.width = canvas.clientWidth;
          canvas.height = canvas.clientHeight;
        }

        const width = canvas.width;
        const height = canvas.height;
        ctx.clearRect(0, 0, width, height);

        if (!playing || !analyser) {
          const cols = Math.ceil(width / xOffset) + 1;
          const rows = Math.ceil(height / yOffset) + 1;
          for (let row = 0; row < rows; row++) {
            for (let col = 0; col < cols; col++) {
              const x = col * xOffset + (row % 2 === 1 ? hexWidth / 2 : 0);
              const y = row * yOffset;
              
              drawHexagon(x, y, hexRadius - 2, 0, 0.1, 0);
            }
          }
          return;
        }

        analyser.getByteFrequencyData(dataArray);

        const cols = Math.ceil(width / xOffset) + 1;
        const rows = Math.ceil(height / yOffset) + 1;
        const centerX = width / 2;
        const centerY = height / 2;
        const maxDist = Math.sqrt(centerX * centerX + centerY * centerY);
        const time = performance.now() / 1000;

        for (let row = 0; row < rows; row++) {
          for (let col = 0; col < cols; col++) {
            const x = col * xOffset + (row % 2 === 1 ? hexWidth / 2 : 0);
            const y = row * yOffset;

            const dx = x - centerX;
            const dy = y - centerY;
            const dist = Math.sqrt(dx * dx + dy * dy);
            const normDist = Math.min(1, dist / maxDist);
            
            // Map 0-1 distance to frequency array index (only using lower 60% of frequencies)
            const freqIdx = Math.floor(Math.pow(normDist, 1.2) * (bufferLength * 0.6));
            const val = dataArray[freqIdx] / 255;

            // Ripple effect moving outwards
            const ripple = (Math.sin(dist / 40 - time * 4) * 0.5 + 0.5) * 0.4;
            const intensity = val * 0.7 + ripple * val;

            const radiusScale = 0.7 + intensity * 0.3;
            drawHexagon(
              x, y, 
              (hexRadius - 3) * radiusScale, 
              intensity * 0.7, 
              0.1 + intensity * 0.9,
              intensity // glow intensity
            );
          }
        }

        if (playing) {
          animationRef.current = requestAnimationFrame(animateHex);
        }
      };
      
      animateHex();
    }



    return () => {
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
    };
  }, [playing, analyser, visualizerMode, theme]);

  if (visualizerMode === 'off' || visualizerMode === 'fade' || visualizerMode === 'scale') return null;

  if (visualizerMode === 'vinyl') {
    return position === 'center' ? (
      <VinylDiscVisualizer
        playing={playing}
        analyser={analyser}
        coverUrl={coverUrl}
        trackKey={trackKey}
        audioRef={audioRef}
        duration={duration}
        playbackRate={playbackRate}
        onSeek={onSeek}
        onTogglePlay={onTogglePlay}
        variant="zen"
      />
    ) : null;
  }

  if (visualizerMode === 'halo') {
    return position === 'center' ? (
      <RadialHaloVisualizer
        playing={playing}
        analyser={analyser}
        coverUrl={coverUrl}
        variant="zen"
      />
    ) : null;
  }

  if (visualizerMode === 'wave' || visualizerMode === 'multiwave' || visualizerMode === 'aurora' || visualizerMode === 'stars' || visualizerMode === 'hex') {
    return (
      <canvas 
        ref={canvasRef} 
        className="w-full h-full" 
        style={visualizerMode === 'hex' ? {
          WebkitMaskImage: 'radial-gradient(ellipse at center, black 35%, transparent 96%)',
          maskImage: 'radial-gradient(ellipse at center, black 35%, transparent 96%)'
        } : undefined}
      />
    );
  }

  return (
    <div ref={containerRef} className="flex items-end justify-center gap-1 h-full w-full px-4" aria-hidden="true">
      {Array.from({ length: BAR_COUNT }).map((_, i) => (
        <div
          key={i}
          className="w-full max-w-[12px] opacity-90 transition-none"
          style={{
            height: `5%`,
            background: `linear-gradient(to top, var(--accent) 0%, transparent 100%)`
          }}
        />
      ))}
    </div>
  );
}

export function FadeVisualizer({ playing, analyser }: VisualizerProps) {
  const overlayRef = useRef<HTMLDivElement>(null);
  const animationRef = useRef<number | null>(null);
  const intensityRef = useRef(0);

  useEffect(() => {
    const bufferLength = analyser ? analyser.frequencyBinCount : 0;
    const dataArray = new Uint8Array(bufferLength);

    const animate = () => {
      if (document.hidden) {
        if (playing) animationRef.current = requestAnimationFrame(animate);
        return;
      }

      let targetOption = 0;

      if (playing && analyser) {
        analyser.getByteFrequencyData(dataArray);

        // Calculate average volume of lower frequencies (bass)
        let sum = 0;
        const bassCount = 10; // Consider first 10 bins for bass
        for (let i = 0; i < bassCount; i++) {
          sum += dataArray[i];
        }
        const average = sum / bassCount;

        // Normalize 0-255 to 0-1
        targetOption = average / 255;
      }

      // Smooth it
      intensityRef.current += (targetOption - intensityRef.current) * 0.1;

      if (overlayRef.current) {
        // visual effect: inset box shadow (Left and Right only)
        // Base intensity + music reaction

        // Spread defines how far inward the "fade" reaches
        const spread = 20 + (intensityRef.current * 150); // 20px to 170px reach

        // Blur renders the softness
        const blur = 20 + (intensityRef.current * 50);

        // Opacity is handled on the element, so we just set the shadow shape
        const color = 'var(--accent)';

        // Left shadow: inset spread 0 blur color
        // Right shadow: inset -spread 0 blur color
        // Note: inset with positive X comes from Left. Inset with negative X comes from Right.
        overlayRef.current.style.boxShadow = `inset ${spread / 2}px 0 ${blur}px -10px ${color}, inset -${spread / 2}px 0 ${blur}px -10px ${color}`;

        const opacity = 0.2 + (intensityRef.current * 0.6); // 0.2 to 0.8
        overlayRef.current.style.opacity = opacity.toString();
      }

      if (playing || intensityRef.current > 0.005) {
        animationRef.current = requestAnimationFrame(animate);
      }
    };

    // Run once to initialize
    animate();

    return () => {
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
    };
  }, [playing, analyser]);

  return (
    <div
      ref={overlayRef}
      className="absolute inset-0 pointer-events-none transition-shadow duration-75 ease-out z-0 mix-blend-screen"
      style={{
        boxShadow: 'inset 20px 0 20px -10px var(--accent), inset -20px 0 20px -10px var(--accent)',
        opacity: 0
      }}
    />
  );
}

// Hook for retrieving a scale value based on bass frequencies and applying it directly to a DOM element
export function useBeatScale(playing: boolean, analyser?: AnalyserNode | null, targetRef?: React.RefObject<HTMLElement | null>, isActive = true) {
  const animationRef = useRef<number | null>(null);
  const currentScaleRef = useRef(1);

  useEffect(() => {
    if (!isActive || !targetRef) {
      // Reset scale if disabled
      if (targetRef?.current) {
        targetRef.current.style.transform = 'none';
      }
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
      return;
    }

    const bufferLength = analyser ? analyser.frequencyBinCount : 0;
    const dataArray = new Uint8Array(bufferLength);

    const animate = () => {
      let targetScale = 1;

      if (playing && analyser) {
        analyser.getByteFrequencyData(dataArray);

        // Use very low frequencies for "kick" detection
        // Average first 4 bins (very bassy)
        let sum = 0;
        const kickBins = 4;
        for (let i = 0; i < kickBins; i++) {
          sum += dataArray[i];
        }
        const average = sum / kickBins;

        // Map 0-255 to 1.0 - 1.4 (max 40% growth) for high visibility
        // Threshold 50 to catch most kicks
        if (average > 50) {
          // (average - 50) / 205 * 0.4
          const boost = ((average - 50) / 205) * 0.4;
          targetScale = 1 + boost;
        }
      }

      // Smooth transition - faster response (0.3)
      currentScaleRef.current += (targetScale - currentScaleRef.current) * 0.3;

      if (targetRef.current) {
        targetRef.current.style.transform = `scale(${currentScaleRef.current})`;
      }

      if (playing) {
        animationRef.current = requestAnimationFrame(animate);
      }
    };

    // Run once to initialize
    animate();

    return () => {
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
    };
  }, [playing, analyser, targetRef, isActive]);
}

export function AmbientBackground({ playing, analyser }: VisualizerProps) {
  const { theme } = useSettings();
  const accentColorRef = useRef('#00E5FF');

  useEffect(() => {
    const selected = THEME_COLORS[theme] || THEME_COLORS.aqua;
    accentColorRef.current = selected.primary;
  }, [theme]);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animationRef = useRef<number | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bufferLength = analyser ? analyser.frequencyBinCount : 0;
    const dataArray = new Uint8Array(bufferLength);

    const animate = () => {
      if (document.hidden) {
        if (playing) animationRef.current = requestAnimationFrame(animate);
        return;
      }

      // Resize
      if (canvas.width !== window.innerWidth || canvas.height !== window.innerHeight) {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
      }

      ctx.clearRect(0, 0, canvas.width, canvas.height);

      let intensity = 0;
      if (playing && analyser) {
        analyser.getByteFrequencyData(dataArray);
        // Calculate bass intensity
        let sum = 0;
        for (let i = 0; i < 20; i++) sum += dataArray[i];
        intensity = sum / 20 / 255; // 0.0 to 1.0
      }

      // Smooth intensity could be added here similar to other hooks, 
      // but direct mapping is responsive.

      // Draw Radial Gradient
      // Center of screen
      const cx = canvas.width / 2;
      const cy = canvas.height / 2;

      // Max radius covers screen
      const maxRadius = Math.max(canvas.width, canvas.height) * 0.8;

      // Radius pulses with intensity
      const radius = maxRadius * (0.4 + (intensity * 0.4));

      const accentColor = accentColorRef.current;

      // Gradient
      const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);

      ctx.globalAlpha = 0.1 + (intensity * 0.3); // Base 0.1, max 0.4

      ctx.fillStyle = gradient;
      gradient.addColorStop(0, accentColor);
      gradient.addColorStop(1, 'transparent');

      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      if (playing) {
        animationRef.current = requestAnimationFrame(animate);
      }
    };

    // Run once to initialize
    animate();

    return () => {
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
    };
  }, [playing, analyser, theme]);

  return (
    <canvas
      ref={canvasRef}
      className="fixed inset-0 w-full h-full pointer-events-none -z-10 transition-colors duration-500"
    />
  );
}

export function ConcentricWavesVisualizer({ playing, analyser }: VisualizerProps) {
  const { theme } = useSettings();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animationRef = useRef<number | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bufferLength = analyser ? analyser.frequencyBinCount : 0;
    const dataArray = new Uint8Array(bufferLength);

    // Array of objects holding phase and color for each ring
    const numRings = 10;
    const rings: { freqModifier: number; speedOffset: number; nodes: number }[] = [];
    for (let i = 0; i < numRings; i++) {
      rings.push({
        freqModifier: 1 + (i * 0.15),
        speedOffset: 0.5 + (i * 0.1),
        nodes: 4 + Math.floor(i / 2) * 2 // Evens only for symmetrical waves
      });
    }

    const currentAccent = (THEME_COLORS[theme] || THEME_COLORS.aqua).primary;

    const animate = () => {
      if (document.hidden) {
        if (playing) animationRef.current = requestAnimationFrame(animate);
        return;
      }

      if (canvas.width !== canvas.clientWidth || canvas.height !== canvas.clientHeight) {
        canvas.width = canvas.clientWidth;
        canvas.height = canvas.clientHeight;
      }

      const cx = canvas.width / 2;
      const cy = canvas.height / 2;

      ctx.clearRect(0, 0, canvas.width, canvas.height); // completely clear previous frame

      if (!playing || !analyser) {
        // Draw static faint rings when not playing
        for (let r = 0; r < numRings; r++) {
          const radius = 60 + (r * 20);
          ctx.beginPath();
          ctx.arc(cx, cy, radius, 0, Math.PI * 2);
          ctx.strokeStyle = currentAccent;
          ctx.globalAlpha = 0.1;
          ctx.lineWidth = 1;
          ctx.stroke();
        }
        ctx.globalAlpha = 1.0;
        return;
      }

      analyser.getByteFrequencyData(dataArray);

      ctx.globalCompositeOperation = 'screen';
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';

      const time = performance.now() / 1000;

      for (let r = 0; r < numRings; r++) {
        const ringInfo = rings[r];
        // Smaller base radius for a tighter look
        const baseRadius = 60 + (r * 25);

        ctx.beginPath();

        ctx.strokeStyle = currentAccent;
        ctx.globalAlpha = Math.max(0.05, 0.7 - (r * 0.05));
        ctx.lineWidth = 1 + (r * 0.05); // Thinner outer lines compared to original
        ctx.shadowBlur = 5;
        ctx.shadowColor = currentAccent;

        const numPoints = 180; // fidelity of the circle
        const angleStep = (Math.PI * 2) / numPoints;

        // Speed offsets
        const waveTime = time * ringInfo.speedOffset * 3;

        for (let i = 0; i <= numPoints; i++) {
          const angle = i * angleStep;

          // Sample frequency data symmetrically
          const freqIndex = Math.floor(Math.abs(Math.sin(angle)) * (bufferLength * 0.3));
          const freqValue = dataArray[freqIndex] || 0;

          const audioResponse = (freqValue / 255);

          // Combine sine waves to make "wavy" circle edges explicitly linked to audio
          const waviness = audioResponse * 30 * ringInfo.freqModifier * Math.sin(angle * ringInfo.nodes + waveTime);

          const currentRadius = baseRadius + waviness + (audioResponse * 10);

          const x = cx + Math.cos(angle) * currentRadius;
          const y = cy + Math.sin(angle) * currentRadius;

          if (i === 0) {
            ctx.moveTo(x, y);
          } else {
            ctx.lineTo(x, y);
          }
        }

        ctx.closePath();
        ctx.stroke();
      }

      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1.0;
      ctx.shadowBlur = 0;

      if (playing) {
        animationRef.current = requestAnimationFrame(animate);
      }
    };

    // Run once to initialize
    animate();

    return () => {
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
    };
  }, [playing, analyser, theme]);

  return (
    <canvas
      ref={canvasRef}
      className="absolute inset-0 w-full h-full pointer-events-none mix-blend-screen opacity-80"
      style={{ zIndex: 0 }}
    />
  );
}

interface VinylDiscVisualizerProps {
  playing: boolean;
  analyser?: AnalyserNode | null;
  coverUrl?: string;
  trackKey?: number | string;
  audioRef?: React.RefObject<HTMLAudioElement | null>;
  duration?: number;
  playbackRate?: number;
  onSeek?: (percentage: number) => void;
  onTogglePlay?: () => void;
  variant?: 'sleeve' | 'zen';
}

function formatScrubTime(secs: number) {
  if (!isFinite(secs) || secs < 0) return '0:00';
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function VinylDiscVisualizer({
  playing,
  analyser,
  coverUrl,
  trackKey,
  audioRef,
  duration = 0,
  playbackRate = 1,
  onSeek,
  onTogglePlay,
  variant = 'sleeve',
}: VinylDiscVisualizerProps) {
  const discGlowRef = useRef<HTMLDivElement>(null);
  const spinLayerRef = useRef<HTMLDivElement>(null);
  const tonearmRef = useRef<HTMLDivElement>(null);
  const animationRef = useRef<number | null>(null);

  // Physics refs to avoid 60fps React re-renders
  const angleRef = useRef(0);
  const velocityRef = useRef(0); // deg/sec
  const armAngleRef = useRef(-8);
  const isDraggingRef = useRef(false);
  const dragPointerIdRef = useRef<number | null>(null);
  const lastPointerAngleRef = useRef(0);
  const startClientPosRef = useRef({ x: 0, y: 0 });
  const movedDistRef = useRef(0);
  const scrubTimeRef = useRef(0);

  const [scrubDisplay, setScrubDisplay] = useState<string | null>(null);
  const [isSwapping, setIsSwapping] = useState(false);
  const [displayedCover, setDisplayedCover] = useState(coverUrl);
  const prevTrackKeyRef = useRef(trackKey);

  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(prefers-reduced-motion: reduce)').matches : false
  );

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Physical record-swap animation when track changes
  useEffect(() => {
    if (prevTrackKeyRef.current === trackKey) {
      const syncTimer = window.setTimeout(() => setDisplayedCover(coverUrl), 0);
      return () => window.clearTimeout(syncTimer);
    }
    prevTrackKeyRef.current = trackKey;

    if (reducedMotion) {
      const quickTimer = window.setTimeout(() => setDisplayedCover(coverUrl), 0);
      return () => window.clearTimeout(quickTimer);
    }

    const startSwapTimer = window.setTimeout(() => setIsSwapping(true), 0);
    const swapLabelTimer = window.setTimeout(() => {
      setDisplayedCover(coverUrl);
      setIsSwapping(false);
    }, 280);

    return () => {
      window.clearTimeout(startSwapTimer);
      window.clearTimeout(swapLabelTimer);
    };
  }, [trackKey, coverUrl, reducedMotion]);

  // Motor inertia, progress-driven tonearm & bass rim glow loop
  useEffect(() => {
    const bufferLength = analyser ? analyser.frequencyBinCount : 0;
    const dataArray = new Uint8Array(bufferLength);
    let smoothBass = 0;
    let lastTime = performance.now();

    const animate = () => {
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;

      if (!document.hidden) {
        // 1. Motor inertia (spin-up & coast-down) scaled by playbackRate
        const targetVel = playing && !isSwapping && !isDraggingRef.current && !reducedMotion
          ? 80 * Math.max(0.25, playbackRate)
          : 0;

        if (!isDraggingRef.current && !reducedMotion) {
          if (targetVel > velocityRef.current) {
            velocityRef.current += (targetVel - velocityRef.current) * Math.min(1, dt * 4.5);
          } else {
            velocityRef.current += (targetVel - velocityRef.current) * Math.min(1, dt * 3.0);
          }
          if (Math.abs(velocityRef.current) < 0.2 && targetVel === 0) {
            velocityRef.current = 0;
          }
          angleRef.current = (angleRef.current + velocityRef.current * dt) % 360;
        }

        if (spinLayerRef.current) {
          spinLayerRef.current.style.transform = `rotate(${angleRef.current.toFixed(2)}deg)`;
        }

        // 2. Progress-driven tonearm sweep (outer groove ~18deg -> inner run-out ~38deg)
        const el = audioRef?.current;
        const totalDur = (el && isFinite(el.duration) && el.duration > 0) ? el.duration : duration;
        const curTime = el ? el.currentTime : 0;
        const progress = totalDur > 0 ? Math.max(0, Math.min(1, curTime / totalDur)) : 0;

        const targetArmAngle = isSwapping
          ? -8
          : (playing || isDraggingRef.current)
            ? 18 + progress * 20
            : -6;

        armAngleRef.current += (targetArmAngle - armAngleRef.current) * Math.min(1, dt * 6.5);
        if (tonearmRef.current) {
          tonearmRef.current.style.transform = `rotate(${armAngleRef.current.toFixed(2)}deg)`;
        }

        // 3. Bass-reactive rim halo
        let rawBass = 0;
        if (playing && analyser && bufferLength > 0) {
          analyser.getByteFrequencyData(dataArray);
          const bassBins = Math.max(4, Math.floor(bufferLength * 0.12));
          let sum = 0;
          for (let i = 0; i < bassBins; i++) sum += dataArray[i] || 0;
          rawBass = sum / (bassBins * 255);
        }

        smoothBass += (rawBass - smoothBass) * (rawBass > smoothBass ? 0.35 : 0.08);

        if (discGlowRef.current) {
          const glowAlpha = (0.12 + smoothBass * 0.36).toFixed(3);
          const spread = Math.round(14 + smoothBass * 28);
          discGlowRef.current.style.boxShadow = `0 0 ${spread}px rgba(var(--accent-rgb), ${glowAlpha}), inset 0 0 18px rgba(0, 0, 0, 0.92)`;
        }
      }

      const stillCoasting = Math.abs(velocityRef.current) > 0.25 || Math.abs(armAngleRef.current - (playing ? 18 : -6)) > 0.4;
      if ((playing || stillCoasting || isDraggingRef.current || isSwapping) && !reducedMotion) {
        animationRef.current = requestAnimationFrame(animate);
      }
    };

    animationRef.current = requestAnimationFrame(animate);
    return () => {
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
    };
  }, [playing, analyser, playbackRate, duration, audioRef, isSwapping, reducedMotion]);

  const getPointerAngle = (clientX: number, clientY: number) => {
    const rect = discGlowRef.current?.getBoundingClientRect();
    if (!rect) return 0;
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    return (Math.atan2(clientY - cy, clientX - cx) * 180) / Math.PI;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (variant !== 'sleeve') return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragPointerIdRef.current = e.pointerId;
    isDraggingRef.current = true;
    movedDistRef.current = 0;
    startClientPosRef.current = { x: e.clientX, y: e.clientY };
    lastPointerAngleRef.current = getPointerAngle(e.clientX, e.clientY);

    const el = audioRef?.current;
    scrubTimeRef.current = el ? el.currentTime : 0;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current || dragPointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();

    const dist = Math.hypot(e.clientX - startClientPosRef.current.x, e.clientY - startClientPosRef.current.y);
    movedDistRef.current = Math.max(movedDistRef.current, dist);

    const nextAngle = getPointerAngle(e.clientX, e.clientY);
    let delta = nextAngle - lastPointerAngleRef.current;
    if (delta > 180) delta -= 360;
    if (delta < -180) delta += 360;
    lastPointerAngleRef.current = nextAngle;

    angleRef.current = (angleRef.current + delta) % 360;
    if (spinLayerRef.current) {
      spinLayerRef.current.style.transform = `rotate(${angleRef.current.toFixed(2)}deg)`;
    }

    if (movedDistRef.current >= 5 && onSeek) {
      const el = audioRef?.current;
      const totalDur = (el && isFinite(el.duration) && el.duration > 0) ? el.duration : duration;
      if (totalDur > 0) {
        // 360deg rotation scrubs 12 seconds of track cleanly
        const deltaSecs = (delta / 360) * 12;
        scrubTimeRef.current = Math.max(0, Math.min(totalDur, scrubTimeRef.current + deltaSecs));
        const pct = (scrubTimeRef.current / totalDur) * 100;
        onSeek(pct);
        setScrubDisplay(formatScrubTime(scrubTimeRef.current));

        if (tonearmRef.current) {
          const armDeg = 18 + (pct / 100) * 20;
          armAngleRef.current = armDeg;
          tonearmRef.current.style.transform = `rotate(${armDeg.toFixed(2)}deg)`;
        }
      }
    }
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingRef.current || dragPointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const wasTap = movedDistRef.current < 5;
    isDraggingRef.current = false;
    dragPointerIdRef.current = null;
    setScrubDisplay(null);

    if (wasTap) {
      onTogglePlay?.();
    }
  };

  const isInteractive = variant === 'sleeve';

  const wrapperClass =
    variant === 'sleeve'
      ? `absolute top-1/2 -translate-y-1/2 right-0 w-[92%] h-[92%] z-0 transition-all duration-500 ease-out ${
          isSwapping
            ? 'translate-x-[12%] opacity-65 pointer-events-none'
            : playing
              ? 'translate-x-[48%] opacity-100'
              : 'translate-x-[24%] opacity-95'
        }`
      : 'absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-64 h-64 sm:w-80 sm:h-80 pointer-events-none opacity-70';

  return (
    <div
      className={wrapperClass}
      aria-hidden={!isInteractive}
      onTouchStart={isInteractive ? (e) => e.stopPropagation() : undefined}
    >
      {/* Interactive Vinyl Platter */}
      <div
        ref={discGlowRef}
        role={isInteractive ? 'slider' : undefined}
        aria-label={isInteractive ? 'Interactive vinyl record: tap to play or pause, drag to scrub' : undefined}
        tabIndex={isInteractive ? 0 : undefined}
        onKeyDown={
          isInteractive
            ? (e) => {
                if (e.key === ' ' || e.key === 'Enter') {
                  e.preventDefault();
                  onTogglePlay?.();
                }
              }
            : undefined
        }
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUpOrCancel}
        onPointerCancel={handlePointerUpOrCancel}
        title={isInteractive ? 'Tap: Play/Pause · Drag: Scrub' : undefined}
        className={`relative w-full h-full rounded-full bg-[#070709] border border-white/20 overflow-hidden select-none touch-none ${
          isInteractive ? 'pointer-events-auto cursor-grab active:cursor-grabbing' : 'pointer-events-none'
        }`}
        style={{
          boxShadow: '0 0 14px rgba(var(--accent-rgb), 0.12), inset 0 0 18px rgba(0, 0, 0, 0.92)',
        }}
      >
        {/* Spinning grooved vinyl surface */}
        <div
          ref={spinLayerRef}
          className="w-full h-full rounded-full flex items-center justify-center will-change-transform"
          style={{
            background: `
              radial-gradient(circle at center,
                transparent 0%,
                transparent 18%,
                rgba(14, 14, 18, 0.98) 18.5%,
                rgba(24, 24, 30, 0.9) 25%,
                rgba(8, 8, 10, 0.98) 26%,
                transparent 26.5%
              ),
              repeating-radial-gradient(
                circle at center,
                rgba(255, 255, 255, 0.036) 0px,
                rgba(255, 255, 255, 0.036) 1px,
                rgba(9, 9, 11, 0.97) 2px,
                rgba(9, 9, 11, 0.97) 4.2px
              )
            `,
          }}
        >
          {/* Outer lead-in bevel & track-break groove bands */}
          <div className="absolute inset-1.5 rounded-full border-2 border-white/10 pointer-events-none" />
          <div className="absolute inset-[18%] rounded-full border border-white/[0.06] pointer-events-none" />
          <div className="absolute inset-[27%] rounded-full border border-white/[0.09] pointer-events-none" />

          {/* Dead-wax run-out glossy zone + Center cover sticker */}
          <div className="relative w-[37%] h-[37%] rounded-full overflow-hidden border-2 border-zinc-900 ring-1 ring-white/25 shadow-inner bg-zinc-950 flex items-center justify-center">
            <img
              src={displayedCover || '/default-cover.png'}
              alt=""
              draggable={false}
              className="w-full h-full object-cover opacity-90 pointer-events-none"
            />
            <div className="absolute inset-0 rounded-full border border-black/45 pointer-events-none" />
            <div className="absolute w-3.5 h-3.5 rounded-full bg-[#070709] border border-white/35 shadow-inner" />
          </div>
        </div>

        {/* Stationary dual-axis specular light reflection over spinning grooves */}
        <div
          className="absolute inset-0 rounded-full pointer-events-none mix-blend-screen opacity-30"
          style={{
            background:
              'conic-gradient(from 32deg, transparent 0deg, rgba(255,255,255,0.24) 20deg, transparent 50deg, transparent 180deg, rgba(255,255,255,0.2) 200deg, transparent 234deg)',
          }}
        />
      </div>

      {/* Live scrub timestamp HUD while scratching */}
      {scrubDisplay && (
        <div className="absolute top-2 right-2 z-20 px-2 py-0.5 bg-black/85 border border-[var(--accent)] text-[var(--accent)] font-mono text-[10px] font-bold tracking-widest pointer-events-none shadow-[0_0_10px_rgba(var(--accent-rgb),0.4)]">
          {scrubDisplay}
        </div>
      )}

      {/* Metallic gimbal mount + progress-tracking tonearm (visible on both mobile & desktop) */}
      <div className="pointer-events-none absolute -top-2.5 -right-2.5 w-5 h-5 rounded-full bg-zinc-900 border border-white/35 shadow-[0_2px_10px_rgba(0,0,0,0.85)] flex items-center justify-center z-20">
        <div className="w-2 h-2 rounded-full bg-zinc-400 border border-black/60" />
        <div
          ref={tonearmRef}
          className="absolute inset-0 origin-center will-change-transform"
          style={{ transform: 'rotate(-6deg)' }}
        >
          {/* Tonearm wand */}
          <div
            className={`absolute top-1/2 left-1/2 -translate-x-1/2 w-[2.5px] bg-gradient-to-b from-zinc-200 via-zinc-400 to-zinc-500 rounded-full origin-top shadow-[0_0_6px_rgba(0,0,0,0.8)] ${
              variant === 'zen' ? 'h-24 sm:h-28' : 'h-14 sm:h-16 md:h-20'
            }`}
          />
          {/* Cartridge headshell + glowing stylus */}
          <div
            className={`absolute left-1/2 -translate-x-1/2 w-2.5 h-3.5 bg-zinc-900 border border-[var(--accent)]/90 rounded-[1px] flex items-end justify-center pb-0.5 ${
              variant === 'zen' ? 'top-[92px] sm:top-[108px]' : 'top-[52px] sm:top-[60px] md:top-[76px]'
            }`}
          >
            <div className="w-1 h-1 rounded-full bg-[var(--accent)] shadow-[0_0_6px_var(--accent)]" />
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Symmetric Radial Spectrum Halo that orbits cleanly around the square album
 * cover (variant="cover") or frames a circular showcase artwork in Zen Mode.
 */
export function RadialHaloVisualizer({
  playing,
  analyser,
  coverUrl,
  variant = 'cover',
}: VisualizerProps & { variant?: 'cover' | 'zen' }) {
  const { theme } = useSettings();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animationRef = useRef<number | null>(null);
  const coverImgRef = useRef<HTMLImageElement | null>(null);
  const smoothBarsRef = useRef<Float32Array>(new Float32Array(200));
  const peakCapsRef = useRef<Float32Array>(new Float32Array(200));
  const bassEnergyRef = useRef(0);
  const rotationRef = useRef(0);

  // Preload cover image for circular showcase in Zen Mode (fallback without CORS if blocked)
  useEffect(() => {
    if (variant !== 'zen' || !coverUrl) {
      coverImgRef.current = null;
      return;
    }
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => { if (!cancelled) coverImgRef.current = img; };
    img.onerror = () => {
      if (cancelled) return;
      const fallback = new Image();
      fallback.onload = () => { if (!cancelled) coverImgRef.current = fallback; };
      fallback.src = coverUrl;
    };
    img.src = coverUrl;
    return () => {
      cancelled = true;
      img.onload = null;
      img.onerror = null;
    };
  }, [variant, coverUrl]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const NUM_RAYS = 200;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const bufferLength = analyser ? analyser.frequencyBinCount : 0;
    const freqData = new Uint8Array(bufferLength);
    const palette = THEME_COLORS[theme] || THEME_COLORS.aqua;
    const primaryRgb = hexToRgb(palette.primary);
    const secondaryRgb = hexToRgb(palette.secondary);

    let lastTime = performance.now();

    const drawFrame = (now: number) => {
      if (document.hidden) {
        if (playing) animationRef.current = requestAnimationFrame(drawFrame);
        return;
      }

      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (width === 0 || height === 0) {
        if (playing) animationRef.current = requestAnimationFrame(drawFrame);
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

      const cx = width / 2;
      const cy = height / 2;
      const minHalf = Math.min(width, height) / 2;

      // Sample bass & smoothed symmetric logarithmic bins
      let targetBass = 0;
      const bars = smoothBarsRef.current;
      const peaks = peakCapsRef.current;

      if (playing && analyser && bufferLength > 0) {
        analyser.getByteFrequencyData(freqData);
        let bassSum = 0;
        const bassBins = Math.min(6, bufferLength);
        for (let b = 0; b < bassBins; b++) bassSum += freqData[b];
        targetBass = bassSum / (bassBins * 255);

        const maxBin = Math.max(12, Math.floor(bufferLength * 0.36));
        for (let i = 0; i < NUM_RAYS; i++) {
          // Non-uniform 4-lobe spectrum distribution + harmonic mix across all 360°
          const lobe = Math.abs(Math.sin((i / NUM_RAYS) * Math.PI * 2 + 0.35));
          const macroBin = 1 + Math.floor(Math.pow(lobe, 1.45) * (maxBin - 2));
          const scatterBin = 1 + ((i * 7) % Math.max(2, maxBin - 2));
          const rawVal = freqData[macroBin] * 0.72 + freqData[scatterBin] * 0.28;

          // Keep full pre-clamp height feel with subtle per-spoke organic variation
          const spokeVariation = 0.72 + 0.36 * Math.abs(Math.sin(i * 0.73 + Math.cos(i * 0.31) * 1.9));
          const driven = (rawVal / 255) * (0.8 + lobe * 0.9) * spokeVariation;

          // Soft-knee saturation + mild dynamic expansion for snappy beat swing
          const targetVal = Math.pow(Math.tanh(driven * 0.86), 1.22);

          const prev = bars[i];
          const rate = targetVal > prev ? 0.68 : 0.32;
          const next = prev + (targetVal - prev) * rate;
          bars[i] = next;
          peaks[i] = next >= peaks[i] ? next : Math.max(next, peaks[i] - dt * 0.45);
        }
      } else {
        for (let i = 0; i < NUM_RAYS; i++) {
          bars[i] *= 0.88;
          peaks[i] = Math.max(bars[i], peaks[i] - dt * 0.4);
        }
      }

      bassEnergyRef.current += (targetBass - bassEnergyRef.current) * (targetBass > bassEnergyRef.current ? 0.5 : 0.24);
      const bass = bassEnergyRef.current;

      if (playing && !reducedMotion) {
        rotationRef.current += dt * (0.06 + bass * 0.08);
      }

      // Cover canvas is 2.4x the square sleeve => cover corner sits at minHalf * 0.589.
      // Base ring hugs just outside all 4 corners at minHalf * 0.61.
      const baseRadius = variant === 'zen'
        ? minHalf * 0.42 + bass * minHalf * 0.04
        : minHalf * 0.61 + bass * minHalf * 0.025;
      const maxBarLen = variant === 'zen' ? minHalf * 0.3 : minHalf * 0.27;

      // 1. Soft atmospheric halo glow around ring perimeter
      const glowInner = Math.max(4, baseRadius * 0.84);
      const glowOuter = baseRadius + maxBarLen * 0.85;
      const haloGrad = ctx.createRadialGradient(cx, cy, glowInner, cx, cy, glowOuter);
      haloGrad.addColorStop(0, `rgba(${primaryRgb}, 0)`);
      haloGrad.addColorStop(0.32, `rgba(${primaryRgb}, ${0.06 + bass * 0.18})`);
      haloGrad.addColorStop(0.65, `rgba(${secondaryRgb}, ${0.04 + bass * 0.1})`);
      haloGrad.addColorStop(1, `rgba(${primaryRgb}, 0)`);
      ctx.fillStyle = haloGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, glowOuter, 0, Math.PI * 2);
      ctx.fill();

      // Zen Mode: circular artwork medallion centered inside halo
      if (variant === 'zen') {
        const artRadius = Math.max(24, baseRadius - 14);
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, artRadius, 0, Math.PI * 2);
        ctx.clip();
        if (coverImgRef.current) {
          const img = coverImgRef.current;
          const imgRatio = img.width / Math.max(1, img.height);
          const drawSize = artRadius * 2;
          const dw = imgRatio > 1 ? drawSize * imgRatio : drawSize;
          const dh = imgRatio > 1 ? drawSize : drawSize / imgRatio;
          ctx.globalAlpha = 0.88;
          ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
        } else {
          ctx.fillStyle = `rgba(${primaryRgb}, 0.08)`;
          ctx.fillRect(cx - artRadius, cy - artRadius, artRadius * 2, artRadius * 2);
        }
        ctx.restore();

        ctx.beginPath();
        ctx.arc(cx, cy, artRadius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(${primaryRgb}, ${0.4 + bass * 0.45})`;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      // 2. Crisp baseline ring
      ctx.beginPath();
      ctx.arc(cx, cy, baseRadius, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(${primaryRgb}, ${playing ? 0.55 + bass * 0.35 : 0.28})`;
      ctx.lineWidth = variant === 'zen' ? 1.25 : 1.0;
      ctx.stroke();

      // Secondary subtle outer guide ring
      ctx.beginPath();
      ctx.arc(cx, cy, baseRadius + 4 + bass * 3, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(${secondaryRgb}, ${playing ? 0.18 + bass * 0.2 : 0.1})`;
      ctx.lineWidth = 0.65;
      ctx.stroke();

      // 3. Radial spokes fading outward from accent to transparent
      const step = (Math.PI * 2) / NUM_RAYS;
      const spokeWidth = Math.max(0.8, Math.min(1.3, baseRadius * 0.0082));

      ctx.lineCap = 'round';
      for (let i = 0; i < NUM_RAYS; i++) {
        const angle = i * step + rotationRef.current - Math.PI / 2;
        const cos = Math.cos(angle);
        const sin = Math.sin(angle);
        const energy = bars[i];
        const barLen = Math.max(playing ? 3 : 2, energy * maxBarLen);

        const rInner = baseRadius + 2.5;
        const rOuter = rInner + barLen;
        const x0 = cx + cos * rInner;
        const y0 = cy + sin * rInner;
        const x1 = cx + cos * rOuter;
        const y1 = cy + sin * rOuter;

        // Subtle inward shimmer tick in Zen Mode (accent -> transparent inward)
        if (variant === 'zen' && energy > 0.08) {
          const rInStart = baseRadius - 2.5;
          const rInEnd = Math.max(10, rInStart - energy * 10);
          const ix0 = cx + cos * rInStart;
          const iy0 = cy + sin * rInStart;
          const ix1 = cx + cos * rInEnd;
          const iy1 = cy + sin * rInEnd;
          const inGrad = ctx.createLinearGradient(ix0, iy0, ix1, iy1);
          inGrad.addColorStop(0, `rgba(${primaryRgb}, ${0.28 + energy * 0.4})`);
          inGrad.addColorStop(1, `rgba(${primaryRgb}, 0)`);
          ctx.beginPath();
          ctx.moveTo(ix0, iy0);
          ctx.lineTo(ix1, iy1);
          ctx.strokeStyle = inGrad;
          ctx.lineWidth = spokeWidth * 0.75;
          ctx.stroke();
        }

        // Main radial spectrum spoke: accent at inner ring -> smooth transparent outward tip
        const alpha = playing ? Math.min(0.98, 0.35 + energy * 0.65) : 0.25;
        const spokeGrad = ctx.createLinearGradient(x0, y0, x1, y1);
        spokeGrad.addColorStop(0, `rgba(${primaryRgb}, ${alpha})`);
        spokeGrad.addColorStop(0.55, `rgba(${primaryRgb}, ${alpha * 0.6})`);
        spokeGrad.addColorStop(1, `rgba(${primaryRgb}, 0)`);

        ctx.beginPath();
        ctx.moveTo(x0, y0);
        ctx.lineTo(x1, y1);
        ctx.strokeStyle = spokeGrad;
        ctx.lineWidth = spokeWidth;
        ctx.stroke();

        // Subtle peak ember beyond the gradient fade on strong hits
        const peakVal = peaks[i];
        if (peakVal > 0.28) {
          const rPeak = rInner + peakVal * maxBarLen + 3;
          ctx.beginPath();
          ctx.arc(cx + cos * rPeak, cy + sin * rPeak, spokeWidth * 0.5, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${primaryRgb}, ${Math.min(0.45, peakVal * 0.5)})`;
          ctx.fill();
        }
      }

      if (playing || bassEnergyRef.current > 0.01 || bars.some(v => v > 0.015) || peaks.some(v => v > 0.015)) {
        animationRef.current = requestAnimationFrame(drawFrame);
      }
    };

    animationRef.current = requestAnimationFrame(drawFrame);

    return () => {
      if (animationRef.current) cancelAnimationFrame(animationRef.current);
    };
  }, [playing, analyser, theme, variant]);

  return <canvas ref={canvasRef} className="w-full h-full pointer-events-none" aria-hidden="true" />;
}