import type { WatermarkConfig, WatermarkCorner } from '../types/sota';

const CAPSULE_SVG_STRING = `<svg width="64" height="64" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="wm-shell" x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#93C5FD" stop-opacity="0.45" />
      <stop offset="50%" stop-color="#6366F1" stop-opacity="0.25" />
      <stop offset="100%" stop-color="#7C3AED" stop-opacity="0.55" />
    </linearGradient>
    <linearGradient id="wm-chamber-blue" x1="10" y1="10" x2="36" y2="56" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#60A5FA" />
      <stop offset="48%" stop-color="#2563EB" />
      <stop offset="100%" stop-color="#1E3A8A" />
    </linearGradient>
    <linearGradient id="wm-chamber-violet" x1="30" y1="8" x2="56" y2="34" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#A78BFA" />
      <stop offset="55%" stop-color="#7C3AED" />
      <stop offset="100%" stop-color="#4C1D95" />
    </linearGradient>
    <linearGradient id="wm-chamber-indigo" x1="28" y1="30" x2="56" y2="56" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#818CF8" />
      <stop offset="50%" stop-color="#4338CA" />
      <stop offset="100%" stop-color="#1E1B4B" />
    </linearGradient>
    <linearGradient id="wm-gloss" x1="12" y1="10" x2="34" y2="30" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.65" />
      <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0" />
    </linearGradient>
    <clipPath id="wm-pod-clip">
      <rect x="6" y="6" width="52" height="52" rx="17" />
    </clipPath>
  </defs>
  <rect x="4" y="4" width="56" height="56" rx="19" fill="#13102B" stroke="url(#wm-shell)" stroke-width="1.5" />
  <g clip-path="url(#wm-pod-clip)">
    <rect x="6" y="6" width="52" height="52" fill="url(#wm-chamber-indigo)" />
    <path d="M6 6H35C30.5 16.5 28 24.5 31.5 34.5C34.5 43 32 51 27 58H6V6Z" fill="url(#wm-chamber-blue)" />
    <path d="M35 6H58V31.5C49 34 40 33 32.5 29C27 26 28.5 14 35 6Z" fill="url(#wm-chamber-violet)" />
    <path d="M35 6C29.5 16 28 24.5 31.5 34.5C34.5 43 32 51 27 58" stroke="#E0E7FF" stroke-opacity="0.6" stroke-width="1.75" stroke-linecap="round" />
    <path d="M31 28.5C39.5 33 49 33.8 58 31.5" stroke="#E0E7FF" stroke-opacity="0.55" stroke-width="1.75" stroke-linecap="round" />
    <path d="M12 22C12 14.8 16.8 11 24 11H28.5C22.5 14 17.5 18.8 14.8 25.5C13.1 25.2 12 23.8 12 22Z" fill="url(#wm-gloss)" />
    <ellipse cx="44.5" cy="15.5" rx="5.5" ry="2.4" transform="rotate(-20 44.5 15.5)" fill="#FFFFFF" fill-opacity="0.22" />
  </g>
  <rect x="6" y="6" width="52" height="52" rx="17" stroke="#C7D2FE" stroke-opacity="0.24" stroke-width="1" />
</svg>`;

let cachedCapsuleImage: HTMLImageElement | null = null;
let cachedCapsulePromise: Promise<HTMLImageElement> | null = null;

export function getCapsuleSvgDataUrl(): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(CAPSULE_SVG_STRING)}`;
}

export function loadCapsuleImage(): Promise<HTMLImageElement> {
  if (cachedCapsuleImage && cachedCapsuleImage.complete) {
    return Promise.resolve(cachedCapsuleImage);
  }
  if (cachedCapsulePromise) {
    return cachedCapsulePromise;
  }
  cachedCapsulePromise = new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      cachedCapsuleImage = img;
      resolve(img);
    };
    img.onerror = (err) => {
      cachedCapsulePromise = null;
      reject(err);
    };
    img.src = getCapsuleSvgDataUrl();
  });
  return cachedCapsulePromise;
}

/**
 * Smooth, natural corner-to-corner trajectory inside [0..1, 0..1].
 * Visits all 4 corners smoothly with cosine ease-in-out and subtle organic arc
 * so the Sota AI 7.0 capsule stays visible throughout the entire video.
 */
export function getVideoWatermarkNormalizedPos(progress01: number): { x: number; y: number } {
  const wrapped = ((progress01 % 1) + 1) % 1;
  const waypoints: Array<[number, number]> = [
    [0, 0], // top-left
    [1, 1], // bottom-right
    [1, 0], // top-right
    [0, 1], // bottom-left
  ];

  const segCount = waypoints.length;
  const scaled = wrapped * segCount;
  const idx = Math.floor(scaled) % segCount;
  const nextIdx = (idx + 1) % segCount;
  const t = scaled - Math.floor(scaled);

  // Cosine ease-in-out for natural acceleration/deceleration into corners
  const ease = 0.5 - 0.5 * Math.cos(Math.PI * t);

  const [x0, y0] = waypoints[idx];
  const [x1, y1] = waypoints[nextIdx];

  // Subtle perpendicular curve so diagonal/edge passes feel organic
  const arc = Math.sin(Math.PI * t) * 0.045;
  const dx = x1 - x0;
  const dy = y1 - y0;

  const rawX = x0 + dx * ease - dy * arc;
  const rawY = y0 + dy * ease + dx * arc;

  return {
    x: Math.max(0, Math.min(1, rawX)),
    y: Math.max(0, Math.min(1, rawY)),
  };
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

export function drawWatermarkOnCanvas(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  capsuleImg: HTMLImageElement,
  options: {
    normX: number;
    normY: number;
    opacity: number;
    scaleFactor?: number;
  }
) {
  const minSide = Math.max(200, Math.min(canvasWidth, canvasHeight));
  const scaleFactor = options.scaleFactor ?? 1;
  const capsuleSize = Math.max(18, Math.min(44, Math.round(minSide * 0.048 * scaleFactor)));
  const fontSize = Math.max(11, Math.min(22, Math.round(capsuleSize * 0.56)));
  const padX = Math.round(capsuleSize * 0.42);
  const padY = Math.round(capsuleSize * 0.28);
  const gap = Math.round(capsuleSize * 0.34);

  ctx.save();
  ctx.font = `600 ${fontSize}px "Plus Jakarta Sans", "Outfit", system-ui, sans-serif`;
  const label = 'Sota AI 7.0';
  const textMetrics = ctx.measureText(label);
  const badgeWidth = padX * 2 + capsuleSize + gap + Math.ceil(textMetrics.width);
  const badgeHeight = padY * 2 + capsuleSize;

  const margin = Math.max(10, Math.round(minSide * 0.025));
  const usableW = Math.max(0, canvasWidth - margin * 2 - badgeWidth);
  const usableH = Math.max(0, canvasHeight - margin * 2 - badgeHeight);
  const bx = margin + usableW * Math.max(0, Math.min(1, options.normX));
  const by = margin + usableH * Math.max(0, Math.min(1, options.normY));

  ctx.globalAlpha = Math.max(0.25, Math.min(1, options.opacity));

  // Subtle dark violet-indigo backing for legibility on bright or dark areas
  drawRoundedRectPath(ctx, bx, by, badgeWidth, badgeHeight, Math.round(badgeHeight * 0.32));
  const bgGrad = ctx.createLinearGradient(bx, by, bx + badgeWidth, by + badgeHeight);
  bgGrad.addColorStop(0, 'rgba(13, 11, 32, 0.78)');
  bgGrad.addColorStop(1, 'rgba(22, 19, 50, 0.76)');
  ctx.fillStyle = bgGrad;
  ctx.fill();

  // Branded blue-violet hairline border
  const borderGrad = ctx.createLinearGradient(bx, by, bx + badgeWidth, by + badgeHeight);
  borderGrad.addColorStop(0, 'rgba(96, 165, 250, 0.55)');
  borderGrad.addColorStop(1, 'rgba(167, 139, 250, 0.55)');
  ctx.lineWidth = Math.max(1, capsuleSize * 0.055);
  ctx.strokeStyle = borderGrad;
  ctx.stroke();

  // Original capsule SVG
  const cx = bx + padX;
  const cy = by + padY;
  ctx.drawImage(capsuleImg, cx, cy, capsuleSize, capsuleSize);

  // Brand label next to capsule
  ctx.fillStyle = '#ECEBFF';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(8, 7, 20, 0.65)';
  ctx.shadowBlur = 4;
  ctx.fillText(label, cx + capsuleSize + gap, by + badgeHeight / 2 + 0.5);

  ctx.restore();
}

export function cornerToNormCoords(corner: WatermarkCorner): { x: number; y: number } {
  switch (corner) {
    case 'top-left':
      return { x: 0, y: 0 };
    case 'top-right':
      return { x: 1, y: 0 };
    case 'bottom-left':
      return { x: 0, y: 1 };
    case 'bottom-right':
    default:
      return { x: 1, y: 1 };
  }
}

export async function composeImageWithWatermark(
  imageSrc: string,
  config: WatermarkConfig
): Promise<string> {
  const [sourceImg, capsuleImg] = await Promise.all([
    new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = (err) => reject(err);
      img.src = imageSrc;
    }),
    loadCapsuleImage(),
  ]);

  const width = sourceImg.naturalWidth || sourceImg.width || 1024;
  const height = sourceImg.naturalHeight || sourceImg.height || 1024;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Не удалось инициализировать Canvas 2D для наложения метки.');
  }

  ctx.drawImage(sourceImg, 0, 0, width, height);

  if (config.enabled) {
    const { x, y } = cornerToNormCoords(config.imageCorner);
    drawWatermarkOnCanvas(ctx, width, height, capsuleImg, {
      normX: x,
      normY: y,
      opacity: config.opacity,
      scaleFactor: 0.9,
    });
  }

  return canvas.toDataURL('image/png');
}

export async function exportVideoWithWatermark(
  videoUrl: string,
  config: WatermarkConfig,
  cycleSeconds = 12
): Promise<{ blobUrl: string; mimeType: string }> {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Экспорт видео с водяной меткой не поддерживается вашим браузером.');
  }

  const capsuleImg = await loadCapsuleImage();

  const video = document.createElement('video');
  video.crossOrigin = 'anonymous';
  video.src = videoUrl;
  video.muted = true;
  video.playsInline = true;

  await new Promise<void>((resolve, reject) => {
    const onLoaded = () => {
      cleanup();
      resolve();
    };
    const onErr = () => {
      cleanup();
      reject(new Error('Не удалось загрузить видеопоток для наложения водяной метки.'));
    };
    const cleanup = () => {
      video.removeEventListener('loadeddata', onLoaded);
      video.removeEventListener('error', onErr);
    };
    video.addEventListener('loadeddata', onLoaded);
    video.addEventListener('error', onErr);
  });

  const width = video.videoWidth || 1280;
  const height = video.videoHeight || 720;
  const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 5;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D недоступен.');
  }

  const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
    ? 'video/webm;codecs=vp9'
    : 'video/webm';

  const stream = canvas.captureStream(30);
  const recorder = new MediaRecorder(stream, { mimeType });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };

  const stopped = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve();
  });

  recorder.start();
  video.currentTime = 0;
  await video.play();

  await new Promise<void>((resolve) => {
    let rafId = 0;
    const renderFrame = () => {
      ctx.drawImage(video, 0, 0, width, height);
      if (config.enabled) {
        const effectiveCycle = Math.max(4, Math.min(cycleSeconds, duration * 1.5));
        const progress = (video.currentTime / effectiveCycle) % 1;
        const pos = getVideoWatermarkNormalizedPos(progress);
        drawWatermarkOnCanvas(ctx, width, height, capsuleImg, {
          normX: pos.x,
          normY: pos.y,
          opacity: config.opacity,
          scaleFactor: 0.95,
        });
      }
      if (video.ended || video.currentTime >= duration - 0.02) {
        cancelAnimationFrame(rafId);
        resolve();
        return;
      }
      rafId = requestAnimationFrame(renderFrame);
    };
    rafId = requestAnimationFrame(renderFrame);
  });

  recorder.stop();
  await stopped;
  const blob = new Blob(chunks, { type: mimeType });
  return {
    blobUrl: URL.createObjectURL(blob),
    mimeType,
  };
}
