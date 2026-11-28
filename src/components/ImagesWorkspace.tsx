import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  Image as ImageIcon,
  Play,
  Plus,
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
  probeDedicatedImageModel,
  requestRealImageGeneration,
} from '../services/modelClient';
import type {
  ImageAspectRatio,
  ImageDraft,
  ImageModelConfig,
  ImageModelProtocol,
  ImageQualityPreset,
  ImageResolutionPreset,
  OperatingMode,
  WatermarkConfig,
} from '../types/sota';
import { composeImageWithWatermark } from '../utils/watermarkCompositor';
import { SotaButton } from './SotaButton';
import { SotaWatermarkOverlay } from './SotaWatermarkOverlay';

interface ImagesWorkspaceProps {
  imageDrafts: ImageDraft[];
  imageModelConfig: ImageModelConfig;
  operatingMode: OperatingMode;
  onlineImageApiKey: string;
  watermarkConfig: WatermarkConfig;
  onSetOnlineImageApiKey: (val: string) => void;
  onUpdateImageModelConfig: (patch: Partial<ImageModelConfig>) => void;
  onAddImageDraft: (draft: ImageDraft) => void;
  onDeleteImageDraft: (id: string) => void;
  onOpenSettingsTab: () => void;
}

const STYLE_LABELS: Record<ImageDraft['stylePreset'], string> = {
  photoreal: 'Фотореализм',
  editorial: 'Редакционный кадр',
  'concept-art': 'Концепт-арт',
  architecture: 'Архитектура',
  '3d-render': '3D-рендер',
};

const QUALITY_PRESETS: Record<
  ImageQualityPreset,
  { label: string; steps: number; cfg: number }
> = {
  fast: { label: 'Быстрое · Turbo (4 шага)', steps: 4, cfg: 1.5 },
  balanced: { label: 'Сбалансированное (16 шагов)', steps: 16, cfg: 5.5 },
  high: { label: 'Высокое качество (30 шагов)', steps: 30, cfg: 7.5 },
};

const RESOLUTION_PRESETS: Record<
  ImageResolutionPreset,
  { label: string; width: number; height: number; aspect: ImageAspectRatio }
> = {
  '512x512': { label: '512×512 (1:1 · Быстро)', width: 512, height: 512, aspect: '1:1' },
  '768x768': { label: '768×768 (1:1 · Чётко)', width: 768, height: 768, aspect: '1:1' },
  '1024x1024': { label: '1024×1024 (1:1 · 1K)', width: 1024, height: 1024, aspect: '1:1' },
  '1024x576': { label: '1024×576 (16:9 · Экран)', width: 1024, height: 576, aspect: '16:9' },
  '576x1024': { label: '576×1024 (9:16 · Сторис)', width: 576, height: 1024, aspect: '9:16' },
  '1024x768': { label: '1024×768 (4:3 · Кадр)', width: 1024, height: 768, aspect: '4:3' },
};

export const ImagesWorkspace: React.FC<ImagesWorkspaceProps> = ({
  imageDrafts,
  imageModelConfig,
  operatingMode,
  onlineImageApiKey,
  watermarkConfig,
  onSetOnlineImageApiKey,
  onUpdateImageModelConfig,
  onAddImageDraft,
  onDeleteImageDraft,
  onOpenSettingsTab,
}) => {
  const [imgPrompt, setImgPrompt] = useState('');
  const [imgNegative, setImgNegative] = useState('blurry, low contrast, distorted geometry');
  const [imgStyle, setImgStyle] = useState<ImageDraft['stylePreset']>('photoreal');
  const [quality, setQuality] = useState<ImageQualityPreset>(
    imageModelConfig.defaultQuality
  );
  const [resolution, setResolution] = useState<ImageResolutionPreset>(
    imageModelConfig.defaultResolution
  );
  const [imgSteps, setImgSteps] = useState(
    QUALITY_PRESETS[imageModelConfig.defaultQuality].steps
  );
  const [imgCfg, setImgCfg] = useState(
    QUALITY_PRESETS[imageModelConfig.defaultQuality].cfg
  );
  const [imgSeed, setImgSeed] = useState(() => Math.floor(Math.random() * 99999999));
  const [refImageName, setRefImageName] = useState<string | undefined>();
  const [refImageDataUrl, setRefImageDataUrl] = useState<string | undefined>();
  const [activeGeneratedUrl, setActiveGeneratedUrl] = useState<string | null>(null);
  const [showEnginePanel, setShowEnginePanel] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationNotice, setGenerationNotice] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [exportingImage, setExportingImage] = useState(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setQuality(imageModelConfig.defaultQuality);
    setImgSteps(QUALITY_PRESETS[imageModelConfig.defaultQuality].steps);
    setImgCfg(QUALITY_PRESETS[imageModelConfig.defaultQuality].cfg);
  }, [imageModelConfig.defaultQuality]);

  useEffect(() => {
    setResolution(imageModelConfig.defaultResolution);
  }, [imageModelConfig.defaultResolution]);

  const isOnline = operatingMode === 'online';
  const resMeta = RESOLUTION_PRESETS[resolution];
  const latestCompleted = imageDrafts.find(
    (d) => d.status === 'completed' && Boolean(d.imageUrl)
  );
  const previewImageSrc =
    activeGeneratedUrl ?? latestCompleted?.imageUrl ?? refImageDataUrl;
  const isPreviewRealGenerated = Boolean(
    activeGeneratedUrl ?? latestCompleted?.imageUrl
  );

  const handleSelectQuality = (q: ImageQualityPreset) => {
    setQuality(q);
    setImgSteps(QUALITY_PRESETS[q].steps);
    setImgCfg(QUALITY_PRESETS[q].cfg);
    onUpdateImageModelConfig({ defaultQuality: q });
  };

  const handleSelectResolution = (r: ImageResolutionPreset) => {
    setResolution(r);
    onUpdateImageModelConfig({ defaultResolution: r });
  };

  const handleAttachRef = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setRefImageName(file.name);
        setRefImageDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleProbeImageServer = async () => {
    onUpdateImageModelConfig({
      connectionState: 'checking',
      lastProbeMessage: 'Проверка движка изображений...',
    });
    const res = await probeDedicatedImageModel(
      imageModelConfig,
      operatingMode,
      onlineImageApiKey
    );
    onUpdateImageModelConfig({
      connectionState: res.ok ? 'connected' : 'unreachable',
      lastCheckedAt: new Date().toISOString(),
      lastProbeMessage: res.message,
      lastLatencyMs: res.latencyMs,
    });
  };

  const handleGenerateImage = async () => {
    if (!imgPrompt.trim() || isGenerating) return;
    setGenerationNotice(null);
    setIsGenerating(true);

    const draftPayload: Omit<ImageDraft, 'id' | 'status' | 'createdAt'> = {
      prompt: imgPrompt.trim(),
      negativePrompt: imgNegative.trim(),
      aspectRatio: resMeta.aspect,
      quality,
      resolution,
      width: resMeta.width,
      height: resMeta.height,
      stylePreset: imgStyle,
      steps: imgSteps,
      cfgScale: imgCfg,
      seed: imgSeed,
      referenceImageName: refImageName,
      referenceImageDataUrl: refImageDataUrl,
    };

    const res = await requestRealImageGeneration({
      imageConfig: imageModelConfig,
      operatingMode,
      onlineApiKey: onlineImageApiKey,
      watermarkEnabled: watermarkConfig.enabled,
      draft: draftPayload,
    });

    if (res.ok && res.imageUrl) {
      setActiveGeneratedUrl(res.imageUrl);
      onAddImageDraft({
        id: crypto.randomUUID(),
        ...draftPayload,
        status: 'completed',
        imageUrl: res.imageUrl,
        latencyMs: res.latencyMs,
        createdAt: new Date().toISOString(),
      });
      setGenerationNotice(res.message);
      setImgPrompt('');
    } else {
      setGenerationNotice(res.message);
      onAddImageDraft({
        id: crypto.randomUUID(),
        ...draftPayload,
        status: res.reason === 'not_configured' ? 'unconnected' : 'error',
        errorMessage: res.message,
        createdAt: new Date().toISOString(),
      });
    }

    setIsGenerating(false);
  };

  const handleQueueImage = () => {
    if (!imgPrompt.trim()) return;
    onAddImageDraft({
      id: crypto.randomUUID(),
      prompt: imgPrompt.trim(),
      negativePrompt: imgNegative.trim(),
      aspectRatio: resMeta.aspect,
      quality,
      resolution,
      width: resMeta.width,
      height: resMeta.height,
      stylePreset: imgStyle,
      steps: imgSteps,
      cfgScale: imgCfg,
      seed: imgSeed,
      referenceImageName: refImageName,
      referenceImageDataUrl: refImageDataUrl,
      status: 'queued',
      createdAt: new Date().toISOString(),
    });
    setImgPrompt('');
  };

  const copyValue = async (id: string, item: ImageDraft) => {
    const cleanPayload = {
      ...item,
      referenceImageDataUrl: item.referenceImageDataUrl ? '[attached-base64]' : undefined,
      imageUrl: item.imageUrl ? '[generated-image]' : undefined,
    };
    try {
      await navigator.clipboard.writeText(JSON.stringify(cleanPayload, null, 2));
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // ignore
    }
  };

  const handleDownloadImage = async (
    src: string,
    withWatermark: boolean,
    filePrefix = 'sota_ai_7_image'
  ) => {
    setExportingImage(true);
    setExportNotice(null);
    try {
      const outputUrl = withWatermark
        ? await composeImageWithWatermark(src, watermarkConfig)
        : src;
      const a = document.createElement('a');
      a.href = outputUrl;
      a.download = `${filePrefix}_${Date.now()}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setExportNotice(
        withWatermark && watermarkConfig.enabled
          ? 'PNG скачан с фирменной водяной меткой Sota AI 7.0.'
          : 'Изображение сохранено.'
      );
    } catch (err) {
      setExportNotice(
        err instanceof Error ? err.message : 'Не удалось сохранить изображение.'
      );
    } finally {
      setExportingImage(false);
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-[#080714] px-4 lg:px-8 pt-6 pb-24 lg:pb-10">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="pb-5 border-b border-indigo-400/15 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-white">
              Быстрая генерация изображений
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-[#9894C2]">
              Настоящее создание изображений по описанию через бесплатный локальный сервер{' '}
              <code className="font-mono text-[#D6D3FF]">SD-Turbo / Automatic1111</code> или ваш URL ({isOnline ? 'Онлайн' : 'Офлайн'}). Платные API без разрешения не подключены.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-xs text-[#9894C2] font-mono tabular-nums whitespace-nowrap">
              {resMeta.width}×{resMeta.height} · {imgSteps} шагов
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
              onClick={() => setShowEnginePanel((v) => !v)}
            >
              Движок изображений
            </SotaButton>
          </div>
        </div>

        {/* Dedicated Local/Free Image Model Bridge */}
        <AnimatePresence initial={false}>
          {showEnginePanel && (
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
                    Подключение модели изображений ({isOnline ? 'Онлайн' : 'Офлайн'})
                  </h2>
                  <p className="text-xs text-[#9894C2] mt-0.5">
                    {isOnline
                      ? 'Укажите URL вашего облачного/удалённого сервера генерации (платные сервисы Google/OpenAI без разрешения не используются).'
                      : 'Запустите бесплатный сервер model_bridge/image_server.py (SD-Turbo / SDXL-Turbo) на порту 8015 или Automatic1111 WebUI.'}
                  </p>
                </div>
                <span
                  className={`text-xs font-medium ${
                    imageModelConfig.connectionState === 'connected'
                      ? 'text-blue-400'
                      : imageModelConfig.connectionState === 'unreachable'
                      ? 'text-amber-300'
                      : 'text-[#9894C2]'
                  }`}
                >
                  {imageModelConfig.connectionState === 'connected'
                    ? 'Движок готов'
                    : imageModelConfig.connectionState === 'checking'
                    ? 'Проверка...'
                    : imageModelConfig.connectionState === 'unreachable'
                    ? 'Узел не отвечает'
                    : 'Не подключён'}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                <div className="md:col-span-3">
                  <label className="block text-xs text-[#B4B0DA] mb-1">
                    Модель (напр. SD-Turbo)
                  </label>
                  <input
                    type="text"
                    value={imageModelConfig.modelName}
                    onChange={(e) =>
                      onUpdateImageModelConfig({ modelName: e.target.value })
                    }
                    className="w-full min-h-[44px] rounded-lg bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs font-mono text-white focus:outline-none focus:border-blue-500"
                  />
                </div>

                <div className="md:col-span-2">
                  <label className="block text-xs text-[#B4B0DA] mb-1">Протокол</label>
                  <select
                    value={imageModelConfig.protocol}
                    onChange={(e) =>
                      onUpdateImageModelConfig({
                        protocol: e.target.value as ImageModelProtocol,
                      })
                    }
                    className="w-full min-h-[44px] rounded-lg bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-blue-500"
                  >
                    <option value="sota-image-native">Sota Image (/v1/image)</option>
                    <option value="a1111-webui">Automatic1111 WebUI</option>
                    <option value="comfyui-api">ComfyUI API</option>
                    <option value="custom-rest">Custom REST</option>
                  </select>
                </div>

                <div className={isOnline ? 'md:col-span-3' : 'md:col-span-5'}>
                  <label className="block text-xs text-[#B4B0DA] mb-1">
                    {isOnline ? 'URL сервера изображений' : 'URL локального сервера'}
                  </label>
                  <input
                    type="url"
                    value={
                      isOnline
                        ? imageModelConfig.onlineEndpointUrl
                        : imageModelConfig.endpointUrl
                    }
                    onChange={(e) =>
                      onUpdateImageModelConfig(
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
                      isOnline ? 'https://your-image-api.example' : 'http://127.0.0.1:8015'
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
                      value={onlineImageApiKey}
                      onChange={(e) => onSetOnlineImageApiKey(e.target.value)}
                      placeholder="Bearer..."
                      className="w-full min-h-[44px] rounded-lg bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs font-mono text-white placeholder-[#666194] focus:outline-none focus:border-blue-500"
                    />
                  </div>
                )}

                <div className="md:col-span-2">
                  <SotaButton
                    variant="secondary"
                    size="sm"
                    disabled={imageModelConfig.connectionState === 'checking'}
                    onClick={() => void handleProbeImageServer()}
                    icon={
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${
                          imageModelConfig.connectionState === 'checking'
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

              {imageModelConfig.lastProbeMessage && (
                <p className="text-xs text-[#B4B0DA]">{imageModelConfig.lastProbeMessage}</p>
              )}
            </motion.section>
          )}
        </AnimatePresence>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Image Studio Controls */}
          <section className="lg:col-span-5 rounded-2xl bg-[#0F0D22] border border-indigo-400/15 p-5 space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#B4B0DA] mb-1.5">
                Описание изображения (Prompt)
              </label>
              <textarea
                rows={4}
                value={imgPrompt}
                onChange={(e) => setImgPrompt(e.target.value)}
                placeholder="Опишите сцену, освещение, материалы, ракурс и композицию..."
                className="w-full rounded-lg bg-[#080714] border border-indigo-400/20 px-3 py-2.5 text-base sm:text-sm text-white placeholder-[#666194] focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#B4B0DA] mb-1.5">
                Исключения (Negative Prompt)
              </label>
              <input
                type="text"
                value={imgNegative}
                onChange={(e) => setImgNegative(e.target.value)}
                className="w-full min-h-[44px] rounded-lg bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-blue-500"
              />
            </div>

            {/* Quality & Resolution Presets */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#B4B0DA] mb-1.5">
                  Качество и скорость
                </label>
                <select
                  value={quality}
                  onChange={(e) =>
                    handleSelectQuality(e.target.value as ImageQualityPreset)
                  }
                  className="w-full min-h-[44px] rounded-lg bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-blue-500"
                >
                  {Object.entries(QUALITY_PRESETS).map(([k, info]) => (
                    <option key={k} value={k}>
                      {info.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#B4B0DA] mb-1.5">
                  Разрешение
                </label>
                <select
                  value={resolution}
                  onChange={(e) =>
                    handleSelectResolution(e.target.value as ImageResolutionPreset)
                  }
                  className="w-full min-h-[44px] rounded-lg bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs font-mono text-white focus:outline-none focus:border-blue-500"
                >
                  {Object.entries(RESOLUTION_PRESETS).map(([k, info]) => (
                    <option key={k} value={k}>
                      {info.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Optional Reference Image */}
            <div>
              <span className="block text-xs font-medium text-[#B4B0DA] mb-1.5">
                Референс-изображение (Image-to-Image, опционально)
              </span>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleAttachRef}
                className="hidden"
              />
              {refImageDataUrl ? (
                <div className="flex items-center justify-between gap-3 rounded-lg bg-[#080714] border border-indigo-400/20 px-3 py-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={refImageDataUrl}
                      alt="Референс"
                      className="w-10 h-10 rounded object-cover shrink-0"
                    />
                    <span className="text-xs text-white truncate">{refImageName}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setRefImageName(undefined);
                      setRefImageDataUrl(undefined);
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    aria-label="Удалить референс"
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
                  <span>Загрузить референс</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#B4B0DA] mb-1.5">
                  Стиль
                </label>
                <select
                  value={imgStyle}
                  onChange={(e) =>
                    setImgStyle(e.target.value as ImageDraft['stylePreset'])
                  }
                  className="w-full min-h-[44px] rounded-lg bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-blue-500"
                >
                  {Object.entries(STYLE_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#B4B0DA] mb-1.5">
                  Seed
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    value={imgSeed}
                    onChange={(e) => setImgSeed(Number(e.target.value))}
                    className="w-full min-h-[44px] rounded-lg bg-[#080714] border border-indigo-400/20 px-2.5 py-2 text-base sm:text-xs font-mono tabular-nums text-white focus:outline-none focus:border-blue-500"
                  />
                  <button
                    type="button"
                    onClick={() => setImgSeed(Math.floor(Math.random() * 99999999))}
                    aria-label="Случайный Seed"
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center p-2 rounded-lg bg-[#161332] border border-indigo-400/20 text-[#B4B0DA] hover:text-white cursor-pointer"
                  >
                    <Shuffle className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 pt-1">
              <div>
                <div className="flex justify-between text-xs text-[#B4B0DA] mb-1">
                  <span>Шаги (Steps)</span>
                  <span className="font-mono tabular-nums">{imgSteps}</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={50}
                  value={imgSteps}
                  onChange={(e) => setImgSteps(Number(e.target.value))}
                  className="w-full h-7 accent-blue-500 cursor-pointer"
                />
              </div>
              <div>
                <div className="flex justify-between text-xs text-[#B4B0DA] mb-1">
                  <span>CFG Scale</span>
                  <span className="font-mono tabular-nums">{imgCfg.toFixed(1)}</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={15}
                  step={0.5}
                  value={imgCfg}
                  onChange={(e) => setImgCfg(Number(e.target.value))}
                  className="w-full h-7 accent-violet-500 cursor-pointer"
                />
              </div>
            </div>

            {generationNotice && (
              <div className="rounded-xl bg-[#12102A] border border-amber-400/25 p-3 text-xs text-[#B4B0DA] flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="text-amber-300 font-medium">
                    Статус движка изображений
                  </div>
                  <p>{generationNotice}</p>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5">
              <SotaButton
                variant="primary"
                size="md"
                disabled={!imgPrompt.trim() || isGenerating}
                onClick={() => void handleGenerateImage()}
                icon={<Play className="w-4 h-4" />}
                className="flex-1 min-h-[44px]"
              >
                {isGenerating ? 'Генерация...' : 'Создать изображение'}
              </SotaButton>
              <SotaButton
                variant="secondary"
                size="md"
                disabled={!imgPrompt.trim()}
                onClick={handleQueueImage}
                icon={<Plus className="w-4 h-4" />}
                className="min-h-[44px]"
              >
                В очередь
              </SotaButton>
            </div>
          </section>

          {/* Right: Canvas & Queue */}
          <section className="lg:col-span-7 space-y-5">
            <div className="rounded-2xl bg-[#0F0D22] border border-indigo-400/15 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#B4B0DA]">
                  {isPreviewRealGenerated
                    ? `Сгенерированное изображение · ${resMeta.width}×${resMeta.height}`
                    : refImageDataUrl
                    ? 'Предпросмотр загруженного референса (локальный файл)'
                    : `Холст предпросмотра · ${resMeta.width}×${resMeta.height} · ${STYLE_LABELS[imgStyle]}`}
                </span>
                <span className="text-xs text-[#666194] font-mono tabular-nums">
                  Seed {imgSeed}
                </span>
              </div>

              <div className="flex items-center justify-center rounded-xl bg-[#080714] border border-dashed border-indigo-400/20 min-h-[280px] p-4 text-center">
                {previewImageSrc ? (
                  <div className="relative inline-block overflow-hidden rounded-lg">
                    <img
                      src={previewImageSrc}
                      alt={
                        isPreviewRealGenerated
                          ? 'Сгенерированное изображение Sota AI 7.0'
                          : 'Загруженный референс'
                      }
                      className="max-h-[320px] rounded-lg object-contain block"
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
                  <div className="max-w-md space-y-2 py-6">
                    <ImageIcon className="w-8 h-8 text-[#666194] mx-auto" />
                    <div className="text-sm font-medium text-white">
                      Ожидается ответ локального или пользовательского генератора
                    </div>
                    <p className="text-xs text-[#9894C2] leading-relaxed">
                      Фиктивные изображения не подставляются. Запустите бесплатный сервер{' '}
                      <code className="font-mono text-[#D6D3FF]">
                        model_bridge/image_server.py
                      </code>{' '}
                      (SD-Turbo, ~2–4 с) или Automatic1111, либо подключите свой бесплатный
                      URL в панели «Движок изображений». Платные облачные модели Google не
                      подключаются без вашего разрешения.
                    </p>
                  </div>
                )}
              </div>

              {previewImageSrc && (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <span className="text-[11px] text-[#9894C2]">
                    {watermarkConfig.enabled
                      ? 'Капсула и «Sota AI 7.0» в углу включены'
                      : 'Водяная метка отключена в настройках'}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <SotaButton
                      variant="secondary"
                      size="sm"
                      disabled={exportingImage}
                      onClick={() => void handleDownloadImage(previewImageSrc, false)}
                      icon={<Download className="w-3.5 h-3.5" />}
                      className="min-h-[40px]"
                    >
                      Скачать PNG
                    </SotaButton>
                    <SotaButton
                      variant="primary"
                      size="sm"
                      disabled={exportingImage}
                      onClick={() => void handleDownloadImage(previewImageSrc, true)}
                      icon={<Download className="w-3.5 h-3.5" />}
                      className="min-h-[40px]"
                    >
                      {exportingImage ? 'Сохранение...' : 'Скачать с меткой'}
                    </SotaButton>
                  </div>
                </div>
              )}

              {exportNotice && (
                <p className="text-xs text-blue-300">{exportNotice}</p>
              )}
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-semibold text-white">
                  История и очередь изображений
                </h2>
                <span className="text-xs text-[#9894C2] tabular-nums">
                  {imageDrafts.length} шт.
                </span>
              </div>

              {imageDrafts.length === 0 ? (
                <div className="rounded-2xl bg-[#0F0D22] border border-indigo-400/15 p-6 text-center text-xs text-[#9894C2]">
                  Список пуст. Опишите сцену слева и нажмите «Создать изображение» или «В очередь».
                </div>
              ) : (
                <AnimatePresence initial={false}>
                  {imageDrafts.map((item) => (
                    <motion.div
                      key={item.id}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                      className="rounded-xl bg-[#0F0D22] border border-indigo-400/15 p-4 flex items-start justify-between gap-4"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        {(item.imageUrl || item.referenceImageDataUrl) && (
                          <img
                            src={item.imageUrl || item.referenceImageDataUrl}
                            alt="Превью"
                            className="w-14 h-14 rounded-lg object-cover shrink-0 border border-indigo-400/20"
                          />
                        )}
                        <div className="min-w-0 space-y-1">
                          <div className="text-sm text-white leading-snug">{item.prompt}</div>
                          <div className="text-xs text-[#9894C2] font-mono tabular-nums">
                            {item.width && item.height
                              ? `${item.width}×${item.height}`
                              : item.aspectRatio}{' '}
                            · {STYLE_LABELS[item.stylePreset]} · Steps {item.steps} ·{' '}
                            {item.status === 'completed'
                              ? `Готово${item.latencyMs ? ` (${(item.latencyMs / 1000).toFixed(1)} с)` : ''}`
                              : item.status === 'error'
                              ? 'Ошибка сервера'
                              : item.status === 'queued'
                              ? 'В очереди'
                              : 'Ожидает движок'}
                          </div>
                          {item.imageUrl && (
                            <button
                              type="button"
                              onClick={() => setActiveGeneratedUrl(item.imageUrl ?? null)}
                              className="text-xs text-blue-400 hover:text-blue-300 underline underline-offset-4 cursor-pointer"
                            >
                              Показать на холсте
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => void copyValue(item.id, item)}
                          aria-label="Копировать JSON задания"
                          className="p-2 rounded-lg text-[#9894C2] hover:text-white hover:bg-indigo-500/15 cursor-pointer"
                        >
                          {copiedId === item.id ? (
                            <Check className="w-4 h-4 text-blue-400" />
                          ) : (
                            <Copy className="w-4 h-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteImageDraft(item.id)}
                          aria-label="Удалить задание"
                          className="p-2 rounded-lg text-[#9894C2] hover:text-red-300 hover:bg-red-500/15 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </motion.div>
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
