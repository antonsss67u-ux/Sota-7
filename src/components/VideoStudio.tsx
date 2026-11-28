import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  Film,
  Play,
  RefreshCw,
  Settings2,
  Shuffle,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  probeDedicatedVideoModel,
  requestRealVideoGeneration,
} from '../services/modelClient';
import type {
  CameraMotion,
  OperatingMode,
  VideoCinematicStyle,
  VideoDraft,
  VideoFormat,
  VideoGenerationMode,
  VideoModelConfig,
  VideoModelProtocol,
  VideoQuality,
  WatermarkConfig,
} from '../types/sota';
import { exportVideoWithWatermark } from '../utils/watermarkCompositor';
import { SotaButton } from './SotaButton';
import { SotaWatermarkOverlay } from './SotaWatermarkOverlay';

interface VideoStudioProps {
  videoDrafts: VideoDraft[];
  videoModelConfig: VideoModelConfig;
  operatingMode: OperatingMode;
  onlineVideoApiKey: string;
  watermarkConfig: WatermarkConfig;
  onSetOnlineVideoApiKey: (val: string) => void;
  onUpdateVideoModelConfig: (patch: Partial<VideoModelConfig>) => void;
  onAddVideoDraft: (draft: VideoDraft) => void;
  onDeleteVideoDraft: (id: string) => void;
  onOpenSettingsTab: () => void;
}

const CAMERA_MOTION_LABELS: Record<CameraMotion, string> = {
  static: 'Статичная камера',
  'pan-left': 'Панорама влево',
  'pan-right': 'Панорама вправо',
  'dolly-in': 'Плавный наезд',
  orbit: 'Облёт объекта',
};

const CINEMATIC_STYLE_LABELS: Record<VideoCinematicStyle, string> = {
  cinematic: 'Кинематограф',
  realistic: 'Фотореализм',
  'sci-fi': 'Научная фантастика',
  anime: 'Анимация',
  documentary: 'Документальная съёмка',
};

const QUALITY_LABELS: Record<VideoQuality, { label: string; res: VideoDraft['resolution'] }> = {
  'draft-480p': { label: '480p · Черновик', res: '480p' },
  'hd-720p': { label: '720p · HD', res: '720p' },
  'fhd-1080p': { label: '1080p · Full HD', res: '1080p' },
};

export const VideoStudio: React.FC<VideoStudioProps> = ({
  videoDrafts,
  videoModelConfig,
  operatingMode,
  onlineVideoApiKey,
  watermarkConfig,
  onSetOnlineVideoApiKey,
  onUpdateVideoModelConfig,
  onAddVideoDraft,
  onDeleteVideoDraft,
  onOpenSettingsTab,
}) => {
  const [generationMode, setGenerationMode] =
    useState<VideoGenerationMode>('text-to-video');
  const [cinematicStyle, setCinematicStyle] =
    useState<VideoCinematicStyle>('cinematic');
  const [prompt, setPrompt] = useState('');
  const [negativePrompt, setNegativePrompt] = useState('flickering, artifacts, stutter');
  const [aspectRatio, setAspectRatio] = useState<VideoDraft['aspectRatio']>(
    videoModelConfig.defaultAspectRatio
  );
  const [quality, setQuality] = useState<VideoQuality>(videoModelConfig.defaultQuality);
  const [format, setFormat] = useState<VideoFormat>(videoModelConfig.defaultFormat);
  const [durationSec, setDurationSec] = useState(videoModelConfig.defaultDurationSec);
  const [fps, setFps] = useState<VideoDraft['fps']>(videoModelConfig.defaultFps);
  const [cameraMotion, setCameraMotion] = useState<CameraMotion>('dolly-in');

  useEffect(() => {
    setAspectRatio(videoModelConfig.defaultAspectRatio);
  }, [videoModelConfig.defaultAspectRatio]);

  useEffect(() => {
    setQuality(videoModelConfig.defaultQuality);
  }, [videoModelConfig.defaultQuality]);

  useEffect(() => {
    setFormat(videoModelConfig.defaultFormat);
  }, [videoModelConfig.defaultFormat]);

  useEffect(() => {
    setDurationSec(videoModelConfig.defaultDurationSec);
  }, [videoModelConfig.defaultDurationSec]);

  useEffect(() => {
    setFps(videoModelConfig.defaultFps);
  }, [videoModelConfig.defaultFps]);
  const [motionIntensity, setMotionIntensity] = useState(5);
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 99999999));
  const [refFrameName, setRefFrameName] = useState<string | undefined>();
  const [refFrameDataUrl, setRefFrameDataUrl] = useState<string | undefined>();

  const [showModelBridge, setShowModelBridge] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationNotice, setGenerationNotice] = useState<string | null>(null);
  const [activeVideoUrl, setActiveVideoUrl] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [exportingVideo, setExportingVideo] = useState(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  const isOnline = operatingMode === 'online';
  const resolution = QUALITY_LABELS[quality].res;
  const totalFrames = durationSec * fps;

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setRefFrameName(file.name);
        setRefFrameDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleProbeVideoServer = async () => {
    onUpdateVideoModelConfig({
      connectionState: 'checking',
      lastProbeMessage: 'Проверка видео-узла...',
    });
    const res = await probeDedicatedVideoModel(
      videoModelConfig,
      operatingMode,
      onlineVideoApiKey
    );
    onUpdateVideoModelConfig({
      connectionState: res.ok ? 'connected' : 'unreachable',
      lastCheckedAt: new Date().toISOString(),
      lastProbeMessage: res.message,
      lastLatencyMs: res.latencyMs,
    });
  };

  const handleGenerateVideo = async () => {
    if (!prompt.trim() || isGenerating) return;
    if (generationMode === 'image-to-video' && !refFrameDataUrl) {
      setGenerationNotice(
        'Для режима «Из изображения (Image-to-Video)» загрузите стартовый опорный кадр или переключитесь на «По тексту».'
      );
      return;
    }
    setGenerationNotice(null);
    setIsGenerating(true);

    const draftPayload: Omit<VideoDraft, 'id' | 'status' | 'createdAt'> = {
      generationMode,
      cinematicStyle,
      prompt: prompt.trim(),
      negativePrompt: negativePrompt.trim(),
      aspectRatio,
      resolution,
      quality,
      format,
      durationSec,
      fps,
      cameraMotion,
      motionIntensity,
      seed,
      referenceFrameName: refFrameName,
      referenceFrameDataUrl: refFrameDataUrl,
    };

    const res = await requestRealVideoGeneration({
      videoConfig: videoModelConfig,
      operatingMode,
      onlineApiKey: onlineVideoApiKey,
      watermarkEnabled: watermarkConfig.enabled,
      draft: draftPayload,
    });

    if (res.ok && res.videoUrl) {
      setActiveVideoUrl(res.videoUrl);
      onAddVideoDraft({
        id: crypto.randomUUID(),
        ...draftPayload,
        status: 'completed',
        videoUrl: res.videoUrl,
        latencyMs: res.latencyMs,
        createdAt: new Date().toISOString(),
      });
      setPrompt('');
    } else {
      setGenerationNotice(res.message);
      onAddVideoDraft({
        id: crypto.randomUUID(),
        ...draftPayload,
        status: res.reason === 'not_configured' ? 'unconnected' : 'error',
        errorMessage: res.message,
        createdAt: new Date().toISOString(),
      });
    }

    setIsGenerating(false);
  };

  const copyPayload = async (id: string, item: VideoDraft) => {
    const cleanCopy = {
      ...item,
      referenceFrameDataUrl: item.referenceFrameDataUrl ? '[attached-base64]' : undefined,
      videoUrl: item.videoUrl ? '[generated-video]' : undefined,
    };
    try {
      await navigator.clipboard.writeText(JSON.stringify(cleanCopy, null, 2));
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // ignore
    }
  };

  const handleExportWatermarkedVideo = async () => {
    if (!activeVideoUrl || exportingVideo) return;
    setExportingVideo(true);
    setExportNotice(null);
    try {
      const { blobUrl } = await exportVideoWithWatermark(
        activeVideoUrl,
        watermarkConfig,
        Math.max(6, durationSec * 1.5)
      );
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = `sota_ai_7_video_${Date.now()}.webm`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 10000);
      setExportNotice(
        watermarkConfig.enabled
          ? 'Видео экспортировано с плавающей водяной меткой Sota AI 7.0.'
          : 'Видео экспортировано без водяной метки (отключена в настройках).'
      );
    } catch (err) {
      setExportNotice(
        err instanceof Error ? err.message : 'Не удалось экспортировать видео с меткой.'
      );
    } finally {
      setExportingVideo(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-[#080714] px-4 lg:px-8 pt-6 pb-24 lg:pb-10">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="pb-5 border-b border-indigo-400/15 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-white">
              Видео-студия (режим в стиле Sora 2)
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-[#9894C2]">
              Создание видео по тексту и из изображения через открытые видеомодели (LTX-Video / CogVideoX / Wan2.1) с плавающей меткой Sota AI 7.0. Не является оригинальной OpenAI Sora 2; платные облачные видеосервисы без разрешения не подключаются.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs text-[#9894C2] font-mono tabular-nums whitespace-nowrap">
              {format.toUpperCase()} · {resolution} · {fps} FPS · {durationSec}с
            </span>
            <button
              type="button"
              onClick={onOpenSettingsTab}
              className="inline-flex items-center gap-1.5 text-xs text-blue-400 hover:text-blue-300 underline underline-offset-4 cursor-pointer whitespace-nowrap"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>
                Метка Sota AI 7.0: {watermarkConfig.enabled ? 'вкл' : 'выкл'}
              </span>
            </button>
            <SotaButton
              variant="secondary"
              size="sm"
              icon={<Settings2 className="w-3.5 h-3.5" />}
              onClick={() => setShowModelBridge((v) => !v)}
            >
              Видеомодель
            </SotaButton>
          </div>
        </div>

        {/* Dedicated Video Model Connection Panel */}
        <AnimatePresence initial={false}>
          {showModelBridge && (
            <motion.section
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="rounded-2xl bg-[#0F0D22] border border-indigo-400/20 p-5 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-sm font-semibold text-white">
                    Подключение отдельной видеомодели ({isOnline ? 'Онлайн' : 'Офлайн'})
                  </h2>
                  <p className="text-xs text-[#9894C2] mt-0.5">
                    {isOnline
                      ? 'Укажите адрес облачного видео-сервера и при необходимости ключ доступа.'
                      : 'Запустите локальный сервер model_bridge/video_server.py (CogVideoX / LTX-Video / Wan2.1) на устройстве.'}
                  </p>
                </div>
                <span
                  className={`text-xs font-medium ${
                    videoModelConfig.connectionState === 'connected'
                      ? 'text-blue-400'
                      : videoModelConfig.connectionState === 'unreachable'
                      ? 'text-amber-300'
                      : 'text-[#9894C2]'
                  }`}
                >
                  {videoModelConfig.connectionState === 'connected'
                    ? 'Видеомодель готова'
                    : videoModelConfig.connectionState === 'checking'
                    ? 'Проверка...'
                    : videoModelConfig.connectionState === 'unreachable'
                    ? 'Узел не отвечает'
                    : 'Не подключена'}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                <div className="md:col-span-3">
                  <label className="block text-xs text-[#B4B0DA] mb-1">
                    Модель / пайплайн
                  </label>
                  <input
                    type="text"
                    value={videoModelConfig.modelName}
                    onChange={(e) =>
                      onUpdateVideoModelConfig({ modelName: e.target.value })
                    }
                    className="w-full min-h-[44px] rounded-lg bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs font-mono text-white focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs text-[#B4B0DA] mb-1">Протокол</label>
                  <select
                    value={videoModelConfig.protocol}
                    onChange={(e) =>
                      onUpdateVideoModelConfig({
                        protocol: e.target.value as VideoModelProtocol,
                      })
                    }
                    className="w-full min-h-[44px] rounded-lg bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-blue-500"
                  >
                    <option value="sota-video-native">Sota Video (/v1/video)</option>
                    <option value="comfyui-api">ComfyUI API</option>
                    <option value="custom-rest">Custom REST</option>
                  </select>
                </div>

                <div className={isOnline ? 'md:col-span-3' : 'md:col-span-5'}>
                  <label className="block text-xs text-[#B4B0DA] mb-1">
                    {isOnline ? 'URL облачной видеомодели' : 'URL локальной видеомодели'}
                  </label>
                  <input
                    type="url"
                    value={
                      isOnline
                        ? videoModelConfig.onlineEndpointUrl
                        : videoModelConfig.endpointUrl
                    }
                    onChange={(e) =>
                      onUpdateVideoModelConfig(
                        isOnline
                          ? {
                              onlineEndpointUrl: e.target.value,
                              connectionState: 'not_configured',
                            }
                          : {
                              endpointUrl: e.target.value,
                              connectionState: 'not_configured',
                            }
                      )
                    }
                    placeholder={
                      isOnline ? 'https://your-video-api.example' : 'http://127.0.0.1:8010'
                    }
                    className="w-full min-h-[44px] rounded-lg bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs font-mono text-white placeholder-[#666194] focus:outline-none focus:border-blue-500"
                  />
                </div>

                {isOnline && (
                  <div className="md:col-span-2">
                    <label className="block text-xs text-[#B4B0DA] mb-1">
                      API-ключ (в памяти)
                    </label>
                    <input
                      type="password"
                      value={onlineVideoApiKey}
                      onChange={(e) => onSetOnlineVideoApiKey(e.target.value)}
                      placeholder="Bearer..."
                      className="w-full min-h-[44px] rounded-lg bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs font-mono text-white placeholder-[#666194] focus:outline-none focus:border-blue-500"
                    />
                  </div>
                )}

                <div className="md:col-span-2">
                  <SotaButton
                    variant="secondary"
                    size="sm"
                    disabled={videoModelConfig.connectionState === 'checking'}
                    onClick={() => void handleProbeVideoServer()}
                    icon={
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${
                          videoModelConfig.connectionState === 'checking'
                            ? 'animate-spin'
                            : ''
                        }`}
                      />
                    }
                    className="w-full min-h-[44px] py-2"
                  >
                    Проверить узел
                  </SotaButton>
                </div>
              </div>

              {videoModelConfig.lastProbeMessage && (
                <p className="text-xs text-[#B4B0DA]">{videoModelConfig.lastProbeMessage}</p>
              )}
            </motion.section>
          )}
        </AnimatePresence>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Video Parameters */}
          <section className="lg:col-span-5 rounded-2xl bg-[#0F0D22] border border-indigo-400/15 p-5 space-y-4">
            {/* Sora 2-style Mode Switch: Text-to-Video / Image-to-Video */}
            <div>
              <span className="block text-xs font-medium text-[#B4B0DA] mb-1.5">
                Режим создания видео
              </span>
              <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#080714] border border-indigo-400/15">
                <button
                  type="button"
                  onClick={() => setGenerationMode('text-to-video')}
                  className={`min-h-[40px] rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    generationMode === 'text-to-video'
                      ? 'bg-indigo-500/25 border border-blue-500/50 text-white'
                      : 'text-[#9894C2] hover:text-white'
                  }`}
                >
                  По тексту (Text-to-Video)
                </button>
                <button
                  type="button"
                  onClick={() => setGenerationMode('image-to-video')}
                  className={`min-h-[40px] rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    generationMode === 'image-to-video'
                      ? 'bg-violet-500/25 border border-violet-400/50 text-white'
                      : 'text-[#9894C2] hover:text-white'
                  }`}
                >
                  Из изображения (Image-to-Video)
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#B4B0DA] mb-1.5">
                {generationMode === 'image-to-video'
                  ? 'Сценарий движения для опорного кадра (Prompt)'
                  : 'Текстовое описание сцены и раскадровки (Prompt)'}
              </label>
              <textarea
                rows={4}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder={
                  generationMode === 'image-to-video'
                    ? 'Опишите, что должно двигаться на загруженном кадре, направление ветра, света и камеры...'
                    : 'Опишите сцену, действие, атмосферу, освещение и движение камеры...'
                }
                className="w-full rounded-lg bg-[#080714] border border-indigo-400/20 px-3 py-2.5 text-base sm:text-sm text-white placeholder-[#666194] focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#B4B0DA] mb-1.5">
                Негативный промпт
              </label>
              <input
                type="text"
                value={negativePrompt}
                onChange={(e) => setNegativePrompt(e.target.value)}
                className="w-full min-h-[44px] rounded-lg bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-blue-500"
              />
            </div>

            {/* Keyframe Image Upload */}
            <div>
              <span className="block text-xs font-medium text-[#B4B0DA] mb-1.5">
                {generationMode === 'image-to-video'
                  ? 'Стартовый опорный кадр (обязательно для Image-to-Video)'
                  : 'Стартовый опорный кадр (опционально)'}
              </span>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileUpload}
                className="hidden"
              />
              {refFrameDataUrl ? (
                <div className="flex items-center justify-between gap-3 rounded-lg bg-[#080714] border border-indigo-400/20 px-3 py-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={refFrameDataUrl}
                      alt="Опорный кадр"
                      className="w-10 h-10 rounded object-cover shrink-0"
                    />
                    <span className="text-xs text-white truncate">{refFrameName}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setRefFrameName(undefined);
                      setRefFrameDataUrl(undefined);
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    aria-label="Удалить опорный кадр"
                    className="p-1.5 rounded text-[#9894C2] hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg bg-[#080714] hover:bg-[#14112E] border border-dashed border-indigo-400/25 text-xs text-[#9894C2] hover:text-white transition-colors cursor-pointer"
                >
                  <Upload className="w-4 h-4" />
                  <span>Загрузить стартовый кадр</span>
                </button>
              )}
            </div>

            <div>
              <span className="block text-xs font-medium text-[#B4B0DA] mb-1.5">
                Соотношение сторон
              </span>
              <div className="grid grid-cols-4 gap-2">
                {(['16:9', '9:16', '1:1', '21:9'] as const).map((ar) => (
                  <button
                    key={ar}
                    type="button"
                    onClick={() => setAspectRatio(ar)}
                    className={`min-h-[44px] py-2 rounded-lg text-xs font-mono tabular-nums border transition-colors cursor-pointer ${
                      aspectRatio === ar
                        ? 'bg-indigo-500/20 border-blue-500/50 text-white'
                        : 'bg-[#080714] border-indigo-400/15 text-[#9894C2] hover:text-white'
                    }`}
                  >
                    {ar}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label className="block text-xs font-medium text-[#B4B0DA] mb-1.5">
                  Качество
                </label>
                <select
                  value={quality}
                  onChange={(e) => setQuality(e.target.value as VideoQuality)}
                  className="w-full min-h-[44px] rounded-lg bg-[#080714] border border-indigo-400/20 px-2.5 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-blue-500"
                >
                  {Object.entries(QUALITY_LABELS).map(([k, info]) => (
                    <option key={k} value={k}>
                      {info.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#B4B0DA] mb-1.5">
                  Формат файла
                </label>
                <select
                  value={format}
                  onChange={(e) => setFormat(e.target.value as VideoFormat)}
                  className="w-full min-h-[44px] rounded-lg bg-[#080714] border border-indigo-400/20 px-2.5 py-2 text-base sm:text-xs font-mono text-white focus:outline-none focus:border-blue-500"
                >
                  <option value="mp4">MP4 (H.264)</option>
                  <option value="webm">WebM (VP9)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#B4B0DA] mb-1.5">
                  FPS
                </label>
                <select
                  value={fps}
                  onChange={(e) => setFps(Number(e.target.value) as VideoDraft['fps'])}
                  className="w-full min-h-[44px] rounded-lg bg-[#080714] border border-indigo-400/20 px-2.5 py-2 text-base sm:text-xs font-mono tabular-nums text-white focus:outline-none focus:border-blue-500"
                >
                  <option value={24}>24 FPS</option>
                  <option value={30}>30 FPS</option>
                  <option value={60}>60 FPS</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#B4B0DA] mb-1.5">
                  Стиль сцены
                </label>
                <select
                  value={cinematicStyle}
                  onChange={(e) =>
                    setCinematicStyle(e.target.value as VideoCinematicStyle)
                  }
                  className="w-full min-h-[44px] rounded-lg bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-blue-500"
                >
                  {Object.entries(CINEMATIC_STYLE_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#B4B0DA] mb-1.5">
                  Движение камеры
                </label>
                <select
                  value={cameraMotion}
                  onChange={(e) => setCameraMotion(e.target.value as CameraMotion)}
                  className="w-full min-h-[44px] rounded-lg bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-blue-500"
                >
                  {Object.entries(CAMERA_MOTION_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <div className="flex justify-between text-xs text-[#B4B0DA] mb-1">
                  <span>Длительность</span>
                  <span className="font-mono tabular-nums">{durationSec} с</span>
                </div>
                <input
                  type="range"
                  min={2}
                  max={10}
                  value={durationSec}
                  onChange={(e) => setDurationSec(Number(e.target.value))}
                  className="w-full h-7 accent-blue-500 cursor-pointer"
                />
              </div>
              <div>
                <div className="flex justify-between text-xs text-[#B4B0DA] mb-1">
                  <span>Динамика</span>
                  <span className="font-mono tabular-nums">{motionIntensity}/10</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={10}
                  value={motionIntensity}
                  onChange={(e) => setMotionIntensity(Number(e.target.value))}
                  className="w-full h-7 accent-violet-500 cursor-pointer"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#B4B0DA] mb-1.5">
                Seed воспроизводимости
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  value={seed}
                  onChange={(e) => setSeed(Number(e.target.value))}
                  className="w-full min-h-[44px] rounded-lg bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs font-mono tabular-nums text-white focus:outline-none focus:border-blue-500"
                />
                <button
                  type="button"
                  onClick={() => setSeed(Math.floor(Math.random() * 99999999))}
                  aria-label="Случайный Seed"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center p-2 rounded-lg bg-[#161332] border border-indigo-400/20 text-[#B4B0DA] hover:text-white cursor-pointer"
                >
                  <Shuffle className="w-4 h-4" />
                </button>
              </div>
            </div>

            {generationNotice && (
              <div className="rounded-xl bg-[#12102A] border border-amber-400/25 p-3 text-xs text-[#B4B0DA] flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="text-amber-300 font-medium">
                    Видеомодель не подключена — задача сохранена в очередь
                  </div>
                  <p>{generationNotice}</p>
                </div>
              </div>
            )}

            <SotaButton
              variant="primary"
              size="md"
              disabled={!prompt.trim() || isGenerating}
              onClick={() => void handleGenerateVideo()}
              icon={<Play className="w-4 h-4" />}
              className="w-full"
            >
              {isGenerating ? 'Генерация видео на сервере...' : 'Создать ИИ-видео'}
            </SotaButton>
          </section>

          {/* Right: Viewport Stage & Queue */}
          <section className="lg:col-span-7 space-y-5">
            <div className="rounded-2xl bg-[#0F0D22] border border-indigo-400/15 p-5 space-y-4">
              <div className="flex items-center justify-between text-xs text-[#9894C2]">
                <span>Экран воспроизведения · {CAMERA_MOTION_LABELS[cameraMotion]}</span>
                <span className="font-mono tabular-nums">
                  {aspectRatio} · {totalFrames} кадров · {format.toUpperCase()}
                </span>
              </div>

              <div className="rounded-xl bg-[#080714] border border-indigo-400/20 overflow-hidden flex items-center justify-center min-h-[300px] p-4">
                {activeVideoUrl ? (
                  <div className="relative w-full overflow-hidden rounded-lg">
                    <video
                      ref={videoRef}
                      src={activeVideoUrl}
                      controls
                      playsInline
                      className="w-full max-h-[340px] rounded-lg block"
                    />
                    <SotaWatermarkOverlay
                      variant="video"
                      enabled={watermarkConfig.enabled}
                      opacity={watermarkConfig.opacity}
                      videoRef={videoRef}
                      cycleDurationSec={Math.max(6, durationSec * 1.5)}
                    />
                  </div>
                ) : refFrameDataUrl ? (
                  <div className="relative inline-flex items-center justify-center overflow-hidden rounded-lg">
                    <img
                      src={refFrameDataUrl}
                      alt="Выбранный стартовый кадр"
                      className="max-h-[300px] rounded-lg object-contain block"
                    />
                    <SotaWatermarkOverlay
                      variant="image"
                      enabled={watermarkConfig.enabled}
                      corner={watermarkConfig.imageCorner}
                      opacity={watermarkConfig.opacity}
                      compact
                    />
                  </div>
                ) : (
                  <div className="text-center max-w-md space-y-2 py-8">
                    <Film className="w-9 h-9 text-[#666194] mx-auto" />
                    <div className="text-sm font-medium text-white">
                      Ожидается реальный поток от видеомодели
                    </div>
                    <p className="text-xs text-[#9894C2] leading-relaxed">
                      Фиктивная анимация вместо видео не показывается. Нажмите «Создать
                      ИИ-видео» после запуска <code className="font-mono text-[#D6D3FF]">video_server.py</code> или
                      подключения облачного видео-API — готовый ролик откроется здесь{' '}
                      {watermarkConfig.enabled
                        ? 'с плавающей водяной меткой Sota AI 7.0.'
                        : '(водяная метка сейчас отключена в настройках).'}
                    </p>
                  </div>
                )}
              </div>

              {activeVideoUrl && (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="text-[11px] text-[#9894C2]">
                    {watermarkConfig.enabled
                      ? 'Капсула и «Sota AI 7.0» плавно перемещаются между углами весь ролик'
                      : 'Водяная метка отключена в настройках'}
                  </span>
                  <SotaButton
                    variant="secondary"
                    size="sm"
                    disabled={exportingVideo}
                    onClick={() => void handleExportWatermarkedVideo()}
                    icon={<Download className="w-3.5 h-3.5" />}
                    className="min-h-[40px]"
                  >
                    {exportingVideo ? 'Запись видео с меткой...' : 'Скачать видео с меткой'}
                  </SotaButton>
                </div>
              )}

              {exportNotice && (
                <p className="text-xs text-blue-300">{exportNotice}</p>
              )}

              <div className="pt-2 border-t border-indigo-400/10">
                <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-[#666194] mb-1.5">
                  <span>00:00.00</span>
                  <span>00:{String(Math.floor(durationSec / 2)).padStart(2, '0')}.00</span>
                  <span>00:{String(durationSec).padStart(2, '0')}.00</span>
                </div>
                <div className="h-7 rounded-lg bg-[#080714] border border-indigo-400/15 flex items-center px-2">
                  <div className="h-3.5 w-full rounded bg-gradient-to-r from-blue-600/35 via-indigo-500/35 to-violet-600/35 border border-indigo-400/30" />
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-semibold text-white">
                  История и очередь видео-заданий
                </h2>
                <span className="text-xs text-[#9894C2] tabular-nums">
                  {videoDrafts.length} шт.
                </span>
              </div>

              {videoDrafts.length === 0 ? (
                <div className="rounded-2xl bg-[#0F0D22] border border-indigo-400/15 p-6 text-center text-xs text-[#9894C2]">
                  Очередь пуста. Введите описание сцены и параметры слева.
                </div>
              ) : (
                <AnimatePresence initial={false}>
                  {videoDrafts.map((job) => (
                    <motion.article
                      key={job.id}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                      className="rounded-xl bg-[#0F0D22] border border-indigo-400/15 p-4 flex items-start justify-between gap-4"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        {job.referenceFrameDataUrl && (
                          <img
                            src={job.referenceFrameDataUrl}
                            alt="Опорный кадр"
                            className="w-14 h-14 rounded-lg object-cover shrink-0 border border-indigo-400/20"
                          />
                        )}
                        <div className="min-w-0 space-y-1">
                          <div className="text-sm text-white leading-snug">{job.prompt}</div>
                          <div className="text-xs text-[#9894C2] font-mono tabular-nums">
                            {(job.format || 'mp4').toUpperCase()} · {job.resolution} ·{' '}
                            {job.aspectRatio} · {job.durationSec}с · {job.fps} FPS ·{' '}
                            {job.status === 'completed'
                              ? 'Готово'
                              : job.status === 'error'
                              ? 'Узел недоступен'
                              : 'Ожидает видеомодель'}
                          </div>
                          {job.videoUrl && (
                            <button
                              type="button"
                              onClick={() => setActiveVideoUrl(job.videoUrl ?? null)}
                              className="text-xs text-blue-400 hover:text-blue-300 underline underline-offset-4 cursor-pointer"
                            >
                              Открыть в плеере
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => void copyPayload(job.id, job)}
                          aria-label="Копировать параметры видео"
                          className="p-2 rounded-lg text-[#9894C2] hover:text-white hover:bg-indigo-500/15 cursor-pointer"
                        >
                          {copiedId === job.id ? (
                            <Check className="w-4 h-4 text-blue-400" />
                          ) : (
                            <Copy className="w-4 h-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteVideoDraft(job.id)}
                          aria-label="Удалить видео-задание"
                          className="p-2 rounded-lg text-[#9894C2] hover:text-red-300 hover:bg-red-500/15 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </motion.article>
                  ))}
                </AnimatePresence>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
