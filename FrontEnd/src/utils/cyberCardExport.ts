import type { Song } from '../types/Song';
import { sanitizeFilename } from './security';

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timeout = window.setTimeout(() => resolve(null), 5000);
    img.onload = () => {
      window.clearTimeout(timeout);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timeout);
      resolve(null);
    };
    img.src = src;
  });
}

function formatDuration(secs?: number): string {
  if (!secs || !isFinite(secs) || secs <= 0) return '0:00';
  const m = Math.floor(secs / 60);
  const s = Math.floor(secs % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number
): number {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';

  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
      if (lines.length === maxLines) break;
    } else {
      line = test;
    }
  }
  if (line && lines.length < maxLines) lines.push(line);

  lines.forEach((ln, idx) => {
    let out = ln;
    if (idx === maxLines - 1 && words.join(' ').length > lines.join(' ').length) {
      while (out.length > 3 && ctx.measureText(`${out}...`).width > maxWidth) {
        out = out.slice(0, -1);
      }
      out = `${out}...`;
    }
    ctx.fillText(out, x, y + idx * lineHeight);
  });

  return lines.length * lineHeight;
}

/**
 * Generates and downloads a 1080x1350 cyberpunk story/share card PNG for the given track.
 */
export async function exportCyberStoryCard(song: Song, shareUrl: string, accentHex = '#00ffff'): Promise<void> {
  const W = 1080;
  const H = 1350;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unsupported');

  // 1. Dark Obsidian Backdrop & Ambient Accent Glow
  ctx.fillStyle = '#05080b';
  ctx.fillRect(0, 0, W, H);

  const glow = ctx.createRadialGradient(W * 0.5, 430, 40, W * 0.5, 430, 620);
  glow.addColorStop(0, `${accentHex}38`);
  glow.addColorStop(0.55, `${accentHex}10`);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // Subtle cyber grid
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.035)';
  ctx.lineWidth = 1;
  for (let x = 0; x < W; x += 54) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  for (let y = 0; y < H; y += 54) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }

  // Outer card frame + corner brackets
  const pad = 44;
  ctx.strokeStyle = `${accentHex}55`;
  ctx.lineWidth = 2;
  ctx.strokeRect(pad, pad, W - pad * 2, H - pad * 2);

  const bracket = 28;
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 4;
  const corners: Array<[number, number, number, number]> = [
    [pad, pad, 1, 1],
    [W - pad, pad, -1, 1],
    [pad, H - pad, 1, -1],
    [W - pad, H - pad, -1, -1],
  ];
  corners.forEach(([cx, cy, dx, dy]) => {
    ctx.beginPath();
    ctx.moveTo(cx, cy + dy * bracket);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx + dx * bracket, cy);
    ctx.stroke();
  });

  // 2. Top HUD Bar
  ctx.font = 'bold 22px "Fira Code", monospace';
  ctx.fillStyle = accentHex;
  ctx.textBaseline = 'top';
  ctx.fillText('FRONTO // NEURAL_AUDIO', 88, 84);

  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.fillText('NOW PLAYING', W - 88, 84);
  ctx.textAlign = 'left';

  // 3. Album Cover Art
  const coverSize = 620;
  const coverX = (W - coverSize) / 2;
  const coverY = 154;

  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.85)';
  ctx.fillRect(coverX - 10, coverY - 10, coverSize + 20, coverSize + 20);
  ctx.strokeStyle = `${accentHex}aa`;
  ctx.lineWidth = 2;
  ctx.strokeRect(coverX - 10, coverY - 10, coverSize + 20, coverSize + 20);

  const coverUrl = song.coverUrl || '/default-cover.png';
  let coverImg = await loadImage(coverUrl);
  if (!coverImg && coverUrl !== '/default-cover.png') {
    coverImg = await loadImage('/default-cover.png');
  }

  if (coverImg) {
    ctx.beginPath();
    ctx.rect(coverX, coverY, coverSize, coverSize);
    ctx.clip();
    const imgRatio = coverImg.width / Math.max(1, coverImg.height);
    let drawW = coverSize;
    let drawH = coverSize;
    let drawX = coverX;
    let drawY = coverY;
    if (imgRatio > 1) {
      drawW = coverSize * imgRatio;
      drawX = coverX - (drawW - coverSize) / 2;
    } else {
      drawH = coverSize / Math.max(0.01, imgRatio);
      drawY = coverY - (drawH - coverSize) / 2;
    }
    ctx.drawImage(coverImg, drawX, drawY, drawW, drawH);
  } else {
    ctx.fillStyle = '#0c1318';
    ctx.fillRect(coverX, coverY, coverSize, coverSize);
    ctx.fillStyle = accentHex;
    ctx.font = 'bold 48px "Fira Code", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('♪ FRONTO', W / 2, coverY + coverSize / 2);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
  }
  ctx.restore();

  // 4. Track Metadata
  const metaY = 825;
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 52px "Fira Code", monospace';
  const titleUsedH = drawWrappedText(ctx, (song.title || 'UNKNOWN TRACK').toUpperCase(), 92, metaY, W - 184, 62, 2);

  const artistY = metaY + titleUsedH + 14;
  ctx.fillStyle = accentHex;
  ctx.font = 'bold 28px "Fira Code", monospace';
  ctx.fillText((song.artist || 'UNKNOWN ARTIST').toUpperCase().slice(0, 38), 92, artistY);

  // Genre tags
  const tags = (song.category || 'GENERAL')
    .split(/[,/&|+]+|\band\b/i)
    .map((g) => g.trim().replace(/^#+/, ''))
    .filter(Boolean)
    .slice(0, 3);

  let tagX = 92;
  const tagY = artistY + 52;
  ctx.font = 'bold 20px "Fira Code", monospace';
  for (const tag of tags) {
    const label = `#${tag.toUpperCase()}`;
    const tw = ctx.measureText(label).width + 26;
    if (tagX + tw > W - 92) break;
    ctx.fillStyle = `${accentHex}1c`;
    ctx.fillRect(tagX, tagY, tw, 36);
    ctx.strokeStyle = `${accentHex}66`;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(tagX, tagY, tw, 36);
    ctx.fillStyle = accentHex;
    ctx.fillText(label, tagX + 13, tagY + 8);
    tagX += tw + 12;
  }

  // 5. Stylized Audio Waveform Bar + Duration
  const waveY = 1075;
  const bars = 38;
  const waveW = W - 410;
  const slot = waveW / bars;
  for (let i = 0; i < bars; i++) {
    const h = 14 + Math.abs(Math.sin(i * 0.65 + (song.id || 1))) * 34;
    ctx.fillStyle = i < 16 ? accentHex : 'rgba(255,255,255,0.25)';
    ctx.fillRect(92 + i * slot, waveY + (48 - h) / 2, Math.max(4, slot * 0.58), h);
  }
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = 'bold 22px "Fira Code", monospace';
  ctx.fillText(formatDuration(song.duration), 92, waveY + 66);

  // 6. Scannable QR Code + Footer Link
  const qrSize = 164;
  const qrX = W - 92 - qrSize;
  const qrY = 1075;
  const qrSrc = `https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(shareUrl)}`;
  const qrImg = await loadImage(qrSrc);

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(qrX - 10, qrY - 10, qrSize + 20, qrSize + 20);
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 3;
  ctx.strokeRect(qrX - 10, qrY - 10, qrSize + 20, qrSize + 20);

  if (qrImg) {
    ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);
  } else {
    ctx.fillStyle = '#090d10';
    ctx.font = 'bold 18px "Fira Code", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('SCAN LINK', qrX + qrSize / 2, qrY + qrSize / 2 - 8);
    ctx.textAlign = 'left';
  }

  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.font = '18px "Fira Code", monospace';
  ctx.fillText('SCAN QR TO LISTEN ON FRONTO', 92, H - 90);

  // 7. Download PNG
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Failed to export image');

  const blobUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = blobUrl;
  link.download = `${sanitizeFilename(song.title || 'fronto-track', 'fronto-track')}-cyber-card.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
}
