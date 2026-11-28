import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { getVideoWatermarkNormalizedPos } from '../utils/watermarkCompositor';
import type { WatermarkCorner } from '../types/sota';
import { SotaCapsuleLogo } from './SotaCapsuleLogo';

interface SotaWatermarkOverlayProps {
  variant: 'image' | 'video';
  enabled: boolean;
  corner?: WatermarkCorner;
  opacity?: number;
  videoRef?: React.RefObject<HTMLVideoElement | null>;
  cycleDurationSec?: number;
  compact?: boolean;
}

const CORNER_POSITION_CLASSES: Record<WatermarkCorner, string> = {
  'bottom-right': 'bottom-2.5 right-2.5',
  'bottom-left': 'bottom-2.5 left-2.5',
  'top-right': 'top-2.5 right-2.5',
  'top-left': 'top-2.5 left-2.5',
};

export const SotaWatermarkOverlay: React.FC<SotaWatermarkOverlayProps> = ({
  variant,
  enabled,
  corner = 'bottom-right',
  opacity = 0.88,
  videoRef,
  cycleDurationSec = 14,
  compact = false,
}) => {
  const stageRef = useRef<HTMLDivElement>(null);
  const markRef = useRef<HTMLDivElement>(null);
  const dimsRef = useRef({ stageW: 0, stageH: 0, markW: 0, markH: 0 });

  useLayoutEffect(() => {
    if (variant !== 'video' || !enabled) return;
    const stageEl = stageRef.current;
    const markEl = markRef.current;
    if (!stageEl || !markEl) return;

    const measure = () => {
      dimsRef.current = {
        stageW: stageEl.clientWidth,
        stageH: stageEl.clientHeight,
        markW: markEl.offsetWidth,
        markH: markEl.offsetHeight,
      };
    };

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(stageEl);
    ro.observe(markEl);
    return () => ro.disconnect();
  }, [variant, enabled]);

  useEffect(() => {
    if (variant !== 'video' || !enabled) return;
    const markEl = markRef.current;
    if (!markEl) return;

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (reducedMotion) {
      markEl.style.transform = 'translate3d(0px, 0px, 0)';
      return;
    }

    let rafId = 0;
    const startTs = performance.now();

    const tick = (now: number) => {
      const videoEl = videoRef?.current;
      const elapsedSec =
        videoEl && !videoEl.paused && Number.isFinite(videoEl.currentTime)
          ? videoEl.currentTime
          : (now - startTs) / 1000;

      const progress = (elapsedSec / Math.max(4, cycleDurationSec)) % 1;
      const { x, y } = getVideoWatermarkNormalizedPos(progress);

      const { stageW, stageH, markW, markH } = dimsRef.current;
      const maxTx = Math.max(0, stageW - markW);
      const maxTy = Math.max(0, stageH - markH);
      const tx = x * maxTx;
      const ty = y * maxTy;

      markEl.style.transform = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0)`;
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [variant, enabled, videoRef, cycleDurationSec]);

  if (!enabled) return null;

  const badgeSurface = (
    <div
      style={{ opacity }}
      className={`inline-flex items-center select-none rounded-lg bg-[#0D0B20]/75 backdrop-blur-sm border border-indigo-400/30 shadow-[0_2px_12px_rgba(37,99,235,0.22)] ${
        compact ? 'gap-1.5 px-2 py-1' : 'gap-2 px-2.5 py-1.5'
      }`}
    >
      <SotaCapsuleLogo size={compact ? 16 : 20} className="shrink-0" />
      <span
        className={`font-display font-semibold tracking-tight whitespace-nowrap bg-gradient-to-r from-[#E0E7FF] via-[#93C5FD] to-[#C4B5FD] bg-clip-text text-transparent ${
          compact ? 'text-[11px]' : 'text-xs'
        }`}
      >
        Sota AI 7.0
      </span>
    </div>
  );

  if (variant === 'image') {
    return (
      <div
        aria-label="Водяная метка Sota AI 7.0"
        className={`pointer-events-none absolute z-10 ${CORNER_POSITION_CLASSES[corner]}`}
      >
        {badgeSurface}
      </div>
    );
  }

  return (
    <div
      ref={stageRef}
      aria-label="Анимированная водяная метка Sota AI 7.0"
      className="pointer-events-none absolute inset-3 z-10 overflow-hidden"
    >
      <div ref={markRef} className="inline-block will-change-transform">
        {badgeSurface}
      </div>
    </div>
  );
};
