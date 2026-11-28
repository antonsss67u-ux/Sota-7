import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Brain,
  CheckCircle2,
  Cpu,
  FileText,
  Film,
  FolderOpen,
  Globe,
  HardDrive,
  Mic,
  Monitor,
  Package,
  RefreshCw,
  Smartphone,
  Stamp,
  Trash2,
  Volume2,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import { motion } from 'motion/react';
import {
  checkGatewayHealth,
  fetchTrainingStatus,
  probeDedicatedVideoModel,
  probeTransformerEndpoint,
} from '../services/modelClient';
import {
  getAvailableSystemVoices,
  getSpeechRecognitionCtor,
  isSpeechSynthesisSupported,
  probeVoiceServer,
  speakReply,
  stopAllSpeechPlayback,
  type SystemVoiceOption,
} from '../services/voiceEngine';
import type {
  LanguageModelProfileId,
  LocalModelFileEntry,
  MemoryConfig,
  MemoryEntry,
  OperatingMode,
  ResponseLanguage,
  ResponseStyle,
  ServerTrainingStatus,
  TextGenerationDefaults,
  TransformerConfig,
  TransformerProtocol,
  VideoFormat,
  VideoModelConfig,
  VideoModelProtocol,
  VideoQuality,
  VoiceConfig,
  WatermarkConfig,
  WatermarkCorner,
} from '../types/sota';
import { SotaButton } from './SotaButton';
import { SotaCapsuleLogo } from './SotaCapsuleLogo';
import { SotaWatermarkOverlay } from './SotaWatermarkOverlay';

interface SettingsWorkspaceProps {
  transformerConfig: TransformerConfig;
  onlineApiKey: string;
  onSetOnlineApiKey: (key: string) => void;
  onSetOperatingMode: (mode: OperatingMode) => void;
  onUpdateTransformerConfig: (patch: Partial<TransformerConfig>) => void;
  textDefaults: TextGenerationDefaults;
  onUpdateTextDefaults: (patch: Partial<TextGenerationDefaults>) => void;
  videoModelConfig: VideoModelConfig;
  onlineVideoApiKey: string;
  onSetOnlineVideoApiKey: (key: string) => void;
  onUpdateVideoModelConfig: (patch: Partial<VideoModelConfig>) => void;
  localModelFiles: LocalModelFileEntry[];
  onAddLocalModelFile: (entry: LocalModelFileEntry) => void;
  onSetActiveLocalModelFile: (id: string) => void;
  onRemoveLocalModelFile: (id: string) => void;
  voiceConfig: VoiceConfig;
  onUpdateVoiceConfig: (patch: Partial<VoiceConfig>) => void;
  memoryEntries: MemoryEntry[];
  memoryConfig: MemoryConfig;
  onUpdateMemoryConfig: (patch: Partial<MemoryConfig>) => void;
  watermarkConfig: WatermarkConfig;
  onUpdateWatermarkConfig: (patch: Partial<WatermarkConfig>) => void;
  onOpenMemoryTab: () => void;
  onOpenTransformerTab: () => void;
}

const MODEL_PROFILES: Array<{
  id: LanguageModelProfileId;
  title: string;
  subtitle: string;
  mode: OperatingMode;
  protocol: TransformerProtocol;
  defaultUrl: string;
  defaultModel: string;
}> = [
  {
    id: 'sota-online-gemini',
    title: 'Онлайн LLM (gemini-4-hydrogen)',
    subtitle: 'Встроенная бесплатная онлайн-модель через сервер Sota AI',
    mode: 'online',
    protocol: 'gemini-server',
    defaultUrl: '',
    defaultModel: 'gemini-4-hydrogen',
  },
  {
    id: 'sota-scratch-transformer',
    title: 'Sota Transformer 7.0 (своя модель)',
    subtitle: 'Обучаемая с нуля локальная архитектура в model_bridge/',
    mode: 'offline',
    protocol: 'sota-native',
    defaultUrl: 'http://127.0.0.1:8000',
    defaultModel: 'sota-transformer-7.0',
  },
  {
    id: 'local-ollama-runtime',
    title: 'Локальный движок (Ollama / llama.cpp)',
    subtitle: 'Офлайн-работа на устройстве через OpenAI-совместимый API',
    mode: 'offline',
    protocol: 'openai-compatible',
    defaultUrl: 'http://127.0.0.1:11434',
    defaultModel: 'llama3.1',
  },
  {
    id: 'online-custom-cloud',
    title: 'Свой облачный API (Онлайн)',
    subtitle: 'Подключение стороннего OpenAI-совместимого URL по вашему ключу',
    mode: 'online',
    protocol: 'openai-compatible',
    defaultUrl: '',
    defaultModel: '',
  },
];

function formatBytes(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} ГБ`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} МБ`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  return `${bytes} Б`;
}

export const SettingsWorkspace: React.FC<SettingsWorkspaceProps> = ({
  transformerConfig,
  onlineApiKey,
  onSetOnlineApiKey,
  onSetOperatingMode,
  onUpdateTransformerConfig,
  textDefaults,
  onUpdateTextDefaults,
  videoModelConfig,
  onlineVideoApiKey,
  onSetOnlineVideoApiKey,
  onUpdateVideoModelConfig,
  localModelFiles,
  onAddLocalModelFile,
  onSetActiveLocalModelFile,
  onRemoveLocalModelFile,
  voiceConfig,
  onUpdateVoiceConfig,
  memoryEntries,
  memoryConfig,
  onUpdateMemoryConfig,
  watermarkConfig,
  onUpdateWatermarkConfig,
  onOpenMemoryTab,
  onOpenTransformerTab,
}) => {
  const [browserOnline, setBrowserOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [gatewayReachable, setGatewayReachable] = useState<boolean | null>(null);
  const [gatewayLatency, setGatewayLatency] = useState<number | null>(null);
  const [checkingNet, setCheckingNet] = useState(false);

  const [trainingStatus, setTrainingStatus] = useState<ServerTrainingStatus | null>(null);
  const [checkingTraining, setCheckingTraining] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [systemVoices, setSystemVoices] = useState<SystemVoiceOption[]>(() =>
    getAvailableSystemVoices()
  );
  const [testingVoice, setTestingVoice] = useState(false);
  const [previewMotionMode, setPreviewMotionMode] = useState<'image' | 'video'>('image');

  const fileInputRef = useRef<HTMLInputElement>(null);

  const refreshNetwork = async () => {
    setCheckingNet(true);
    setBrowserOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);
    const res = await checkGatewayHealth();
    setGatewayReachable(res.ok);
    setGatewayLatency(res.latencyMs);
    setCheckingNet(false);
  };

  const refreshTrainingStatus = async () => {
    setCheckingTraining(true);
    const status = await fetchTrainingStatus();
    setTrainingStatus(status);
    setCheckingTraining(false);
  };

  useEffect(() => {
    const onUp = () => setBrowserOnline(true);
    const onDown = () => setBrowserOnline(false);
    window.addEventListener('online', onUp);
    window.addEventListener('offline', onDown);
    void refreshNetwork();
    void refreshTrainingStatus();

    const syncVoices = () => setSystemVoices(getAvailableSystemVoices());
    if (isSpeechSynthesisSupported()) {
      syncVoices();
      window.speechSynthesis.addEventListener('voiceschanged', syncVoices);
    }

    return () => {
      window.removeEventListener('online', onUp);
      window.removeEventListener('offline', onDown);
      if (isSpeechSynthesisSupported()) {
        window.speechSynthesis.removeEventListener('voiceschanged', syncVoices);
      }
      stopAllSpeechPlayback();
    };
  }, []);

  const isOnlineMode = transformerConfig.operatingMode === 'online';

  const handleSelectProfile = (profile: (typeof MODEL_PROFILES)[number]) => {
    onSetOperatingMode(profile.mode);
    if (profile.mode === 'offline') {
      onUpdateTransformerConfig({
        selectedProfile: profile.id,
        protocol: profile.protocol,
        modelName: profile.defaultModel,
        endpointUrl:
          profile.defaultUrl || transformerConfig.endpointUrl || 'http://127.0.0.1:8000',
      });
    } else if (profile.protocol === 'gemini-server') {
      onUpdateTransformerConfig({
        selectedProfile: profile.id,
        onlineProtocol: 'gemini-server',
        onlineModelName: profile.defaultModel,
      });
    } else {
      onUpdateTransformerConfig({
        selectedProfile: profile.id,
        onlineProtocol: profile.protocol,
      });
    }
  };

  const handleProbeLanguageModel = async () => {
    if (isOnlineMode) {
      onUpdateTransformerConfig({
        onlineConnectionState: 'checking',
        onlineLastProbeMessage: 'Проверка облачной модели...',
      });
      const res = await probeTransformerEndpoint(transformerConfig, onlineApiKey);
      onUpdateTransformerConfig({
        onlineConnectionState: res.ok ? 'connected' : 'unreachable',
        onlineLastProbeMessage: res.message,
        lastCheckedAt: new Date().toISOString(),
        lastLatencyMs: res.latencyMs,
      });
    } else {
      onUpdateTransformerConfig({
        connectionState: 'checking',
        lastProbeMessage: 'Проверка локальной модели...',
      });
      const res = await probeTransformerEndpoint(transformerConfig);
      onUpdateTransformerConfig({
        connectionState: res.ok ? 'connected' : 'unreachable',
        lastProbeMessage: res.message,
        lastCheckedAt: new Date().toISOString(),
        lastLatencyMs: res.latencyMs,
      });
    }
  };

  const handleProbeVideo = async () => {
    onUpdateVideoModelConfig({
      connectionState: 'checking',
      lastProbeMessage: 'Проверка видеомодели...',
    });
    const res = await probeDedicatedVideoModel(
      videoModelConfig,
      transformerConfig.operatingMode,
      onlineVideoApiKey
    );
    onUpdateVideoModelConfig({
      connectionState: res.ok ? 'connected' : 'unreachable',
      lastProbeMessage: res.message,
      lastCheckedAt: new Date().toISOString(),
      lastLatencyMs: res.latencyMs,
    });
  };

  const handleProbeVoiceServer = async () => {
    onUpdateVoiceConfig({
      voiceServerState: 'checking',
      voiceServerMessage: 'Проверка голосового сервера...',
    });
    const res = await probeVoiceServer(voiceConfig.voiceServerUrl);
    onUpdateVoiceConfig({
      voiceServerState: res.ok ? 'connected' : 'unreachable',
      voiceServerMessage: res.message,
    });
  };

  const handleTestVoice = () => {
    if (testingVoice) {
      stopAllSpeechPlayback();
      setTestingVoice(false);
      return;
    }
    setTestingVoice(true);
    void speakReply({
      text: 'Здравствуйте! Голосовая система Sota AI 7.0 готова к работе на русском языке.',
      voiceConfig,
      onEnd: () => setTestingVoice(false),
      onError: (msg) => {
        onUpdateVoiceConfig({ voiceServerMessage: msg });
        setTestingVoice(false);
      },
    });
  };

  const handlePickLocalModelFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    Array.from(files).forEach((file) => {
      const lower = file.name.toLowerCase();
      const kind: LocalModelFileEntry['kind'] =
        lower.endsWith('.pt') ||
        lower.endsWith('.pth') ||
        lower.endsWith('.safetensors') ||
        lower.endsWith('.gguf') ||
        lower.endsWith('.onnx')
          ? 'weights'
          : lower.includes('tokenizer') || lower.endsWith('.model')
          ? 'tokenizer'
          : lower.endsWith('.json')
          ? 'config'
          : 'other';

      onAddLocalModelFile({
        id: crypto.randomUUID(),
        fileName: file.name,
        sizeBytes: file.size,
        kind,
        addedAt: new Date().toISOString(),
        lastModified: file.lastModified,
        isActive: kind === 'weights',
      });

      if (kind === 'weights') {
        onUpdateTransformerConfig({ checkpointPath: file.name });
      }
    });
    e.target.value = '';
    setSavedNotice('Файл модели добавлен в локальный реестр.');
    setTimeout(() => setSavedNotice(null), 2500);
  };

  const trainingPercent =
    trainingStatus && trainingStatus.maxSteps > 0
      ? Math.min(
          100,
          Math.round((trainingStatus.currentStep / trainingStatus.maxSteps) * 100)
        )
      : trainingStatus?.checkpointExists
      ? 100
      : 0;

  return (
    <div className="h-full overflow-y-auto bg-[#080714] px-4 lg:px-8 pt-5 pb-24 lg:pb-10">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Header */}
        <div className="pb-4 border-b border-indigo-400/15 flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-white">
              Настройки Sota AI 7.0
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-[#9894C2]">
              Управление режимом работы, сетью, моделями текста и видео, а также локальными весами Transformer.
            </p>
          </div>
          {savedNotice && (
            <span className="text-xs font-medium text-blue-400">{savedNotice}</span>
          )}
        </div>

        {/* 1 & 2: Mode Switcher + Real Internet Connection Indicator */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* 1. Online / Offline Switcher */}
          <section className="rounded-2xl bg-[#0F0D22] border border-indigo-400/15 p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-semibold text-white">
                  1. Режим работы «Онлайн / Офлайн»
                </h2>
                <p className="mt-1 text-xs text-[#9894C2] leading-relaxed">
                  Офлайн использует модели на устройстве без интернета. Онлайн разрешает
                  подключать выбранные вами облачные API.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 p-1.5 rounded-xl bg-[#080714] border border-indigo-400/15">
              <button
                type="button"
                onClick={() => onSetOperatingMode('offline')}
                className={`relative min-h-[48px] flex items-center justify-center gap-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  !isOnlineMode ? 'text-white' : 'text-[#9894C2] hover:text-white'
                }`}
              >
                {!isOnlineMode && (
                  <motion.span
                    layoutId="settings-mode-pill"
                    transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                    className="absolute inset-0 rounded-lg bg-gradient-to-r from-violet-600/45 to-indigo-600/45 border border-violet-400/40"
                  />
                )}
                <HardDrive className="relative z-10 w-4 h-4 shrink-0" />
                <span className="relative z-10">Офлайн</span>
              </button>

              <button
                type="button"
                onClick={() => onSetOperatingMode('online')}
                className={`relative min-h-[48px] flex items-center justify-center gap-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                  isOnlineMode ? 'text-white' : 'text-[#9894C2] hover:text-white'
                }`}
              >
                {isOnlineMode && (
                  <motion.span
                    layoutId="settings-mode-pill"
                    transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                    className="absolute inset-0 rounded-lg bg-gradient-to-r from-blue-600/45 to-indigo-600/45 border border-blue-400/40"
                  />
                )}
                <Globe className="relative z-10 w-4 h-4 shrink-0" />
                <span className="relative z-10">Онлайн</span>
              </button>
            </div>
          </section>

          {/* 2. Real Internet Connection Indicator */}
          <section className="rounded-2xl bg-[#0F0D22] border border-indigo-400/15 p-5 flex flex-col justify-between gap-4">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <h2 className="font-display text-base font-semibold text-white">
                  2. Подключение к интернету
                </h2>
                <div className="flex items-center gap-2 text-sm font-medium">
                  {browserOnline ? (
                    <>
                      <Wifi className="w-4 h-4 text-blue-400 shrink-0" />
                      <span className="text-blue-300">Сеть доступна (Online)</span>
                    </>
                  ) : (
                    <>
                      <WifiOff className="w-4 h-4 text-amber-400 shrink-0" />
                      <span className="text-amber-300">Нет подключения (Offline)</span>
                    </>
                  )}
                </div>
                <p className="text-xs text-[#9894C2] tabular-nums">
                  Локальный шлюз приложения:{' '}
                  {gatewayReachable === null
                    ? 'проверка...'
                    : gatewayReachable
                    ? `отвечает (${gatewayLatency} мс)`
                    : 'недоступен'}
                </p>
              </div>

              <SotaButton
                variant="secondary"
                size="sm"
                disabled={checkingNet}
                onClick={() => void refreshNetwork()}
                icon={
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${checkingNet ? 'animate-spin' : ''}`}
                  />
                }
                className="min-h-[44px]"
              >
                Проверить
              </SotaButton>
            </div>

            {!browserOnline && isOnlineMode && (
              <div className="rounded-lg bg-amber-500/10 border border-amber-400/25 px-3 py-2 text-xs text-amber-200">
                Выбран режим «Онлайн», но интернет отключён. Переключитесь в «Офлайн» для
                работы с локальной моделью.
              </div>
            )}
          </section>
        </div>

        {/* 3. Language Model Selection */}
        <section className="rounded-2xl bg-[#0F0D22] border border-indigo-400/15 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                3. Выбор языковой модели
              </h2>
              <p className="text-xs text-[#9894C2] mt-0.5">
                Выберите профиль движка и проверьте реальную доступность узла.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenTransformerTab}
              className="text-xs text-blue-400 hover:text-blue-300 underline underline-offset-4 self-start sm:self-auto cursor-pointer min-h-[36px] flex items-center"
            >
              Архитектура Transformer и код
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {MODEL_PROFILES.map((profile) => {
              const selected = transformerConfig.selectedProfile === profile.id;
              return (
                <button
                  key={profile.id}
                  type="button"
                  onClick={() => handleSelectProfile(profile)}
                  className={`min-h-[88px] p-4 rounded-xl border text-left transition-colors cursor-pointer ${
                    selected
                      ? 'bg-indigo-500/20 border-blue-500/50 text-white'
                      : 'bg-[#080714] border-indigo-400/15 text-[#B4B0DA] hover:border-indigo-400/35 hover:text-white'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-white">
                      {profile.title}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#9894C2] leading-relaxed">
                    {profile.subtitle}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Connection Parameters for Active Mode */}
          {isOnlineMode && transformerConfig.onlineProtocol === 'gemini-server' ? (
            <div className="pt-2 border-t border-indigo-400/10 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-5">
                <label className="block text-xs text-[#B4B0DA] mb-1.5">
                  Доступная онлайн-модель (бесплатный тариф)
                </label>
                <select
                  value={transformerConfig.onlineModelName || 'gemini-4-hydrogen'}
                  onChange={(e) =>
                    onUpdateTransformerConfig({
                      onlineModelName: e.target.value,
                      onlineConnectionState: 'checking',
                    })
                  }
                  className="w-full min-h-[44px] rounded-xl bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-blue-500"
                >
                  <option value="gemini-4-hydrogen">gemini-4-hydrogen (рекомендуется)</option>
                  <option value="gemini-3.1-flash-lite">gemini-3.1-flash-lite (облегчённая)</option>
                </select>
              </div>

              <div className="sm:col-span-4 text-xs text-[#9894C2] min-h-[44px] flex items-center">
                Работает через серверный шлюз Sota AI без передачи ключа в браузер.
              </div>

              <div className="sm:col-span-3">
                <SotaButton
                  variant="primary"
                  size="md"
                  onClick={() => void handleProbeLanguageModel()}
                  icon={<RefreshCw className="w-4 h-4" />}
                  className="w-full min-h-[44px]"
                >
                  Проверить
                </SotaButton>
              </div>
            </div>
          ) : (
            <div className="pt-2 border-t border-indigo-400/10 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-3">
                <label className="block text-xs text-[#B4B0DA] mb-1.5">
                  Имя модели
                </label>
                <input
                  type="text"
                  value={
                    isOnlineMode
                      ? transformerConfig.onlineModelName
                      : transformerConfig.modelName
                  }
                  onChange={(e) =>
                    onUpdateTransformerConfig(
                      isOnlineMode
                        ? { onlineModelName: e.target.value }
                        : { modelName: e.target.value }
                    )
                  }
                  placeholder={isOnlineMode ? 'llama-3.3-70b' : 'sota-transformer-7.0'}
                  className="w-full min-h-[44px] rounded-xl bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className={isOnlineMode ? 'sm:col-span-4' : 'sm:col-span-6'}>
                <label className="block text-xs text-[#B4B0DA] mb-1.5">
                  {isOnlineMode ? 'URL облачного API' : 'URL локального сервера'}
                </label>
                <input
                  type="url"
                  value={
                    isOnlineMode
                      ? transformerConfig.onlineEndpointUrl
                      : transformerConfig.endpointUrl
                  }
                  onChange={(e) =>
                    onUpdateTransformerConfig(
                      isOnlineMode
                        ? {
                            onlineEndpointUrl: e.target.value,
                            onlineConnectionState: 'not_configured',
                          }
                        : {
                            endpointUrl: e.target.value,
                            connectionState: 'not_configured',
                          }
                    )
                  }
                  placeholder={
                    isOnlineMode ? 'https://your-cloud-api.example' : 'http://127.0.0.1:8000'
                  }
                  className="w-full min-h-[44px] rounded-xl bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs font-mono text-white placeholder-[#666194] focus:outline-none focus:border-blue-500"
                />
              </div>

              {isOnlineMode && (
                <div className="sm:col-span-3">
                  <label className="block text-xs text-[#B4B0DA] mb-1.5">
                    API-ключ (в памяти)
                  </label>
                  <input
                    type="password"
                    value={onlineApiKey}
                    onChange={(e) => onSetOnlineApiKey(e.target.value)}
                    placeholder="Bearer..."
                    className="w-full min-h-[44px] rounded-xl bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs font-mono text-white placeholder-[#666194] focus:outline-none focus:border-blue-500"
                  />
                </div>
              )}

              <div className={isOnlineMode ? 'sm:col-span-2' : 'sm:col-span-3'}>
                <SotaButton
                  variant="primary"
                  size="md"
                  onClick={() => void handleProbeLanguageModel()}
                  icon={<RefreshCw className="w-4 h-4" />}
                  className="w-full min-h-[44px]"
                >
                  Проверить
                </SotaButton>
              </div>
            </div>
          )}

          {(isOnlineMode
            ? transformerConfig.onlineLastProbeMessage
            : transformerConfig.lastProbeMessage) && (
            <p className="text-xs text-[#B4B0DA]">
              {isOnlineMode
                ? transformerConfig.onlineLastProbeMessage
                : transformerConfig.lastProbeMessage}
            </p>
          )}

          {/* Speed Mode Selector */}
          <div className="pt-3 border-t border-indigo-400/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Zap className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-medium text-white">
                  Скорость ответа и потоковая выдача
                </div>
                <div className="text-[11px] text-[#9894C2] mt-0.5">
                  Быстрый режим снижает задержку размышления модели (цель 1–4 с) и выводит текст по мере генерации.
                </div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#080714] border border-indigo-400/15 shrink-0">
              <button
                type="button"
                onClick={() => onUpdateTransformerConfig({ speedMode: 'fast' })}
                className={`min-h-[38px] px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  transformerConfig.speedMode === 'fast'
                    ? 'bg-blue-600/35 border border-blue-400/45 text-white'
                    : 'text-[#9894C2] hover:text-white'
                }`}
              >
                Быстро (1–4 с)
              </button>
              <button
                type="button"
                onClick={() => onUpdateTransformerConfig({ speedMode: 'deep' })}
                className={`min-h-[38px] px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  transformerConfig.speedMode === 'deep'
                    ? 'bg-violet-600/35 border border-violet-400/45 text-white'
                    : 'text-[#9894C2] hover:text-white'
                }`}
              >
                Глубокий анализ
              </button>
            </div>
          </div>
        </section>

        {/* 4 & 5: Text Generation Settings + Video Generation Settings */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          {/* 4. Text Generation Settings */}
          <section className="rounded-2xl bg-[#0F0D22] border border-indigo-400/15 p-5 space-y-4">
            <div className="flex items-center gap-2.5">
              <FileText className="w-4 h-4 text-blue-400 shrink-0" />
              <h2 className="font-display text-base font-semibold text-white">
                4. Настройки генерации текста
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[#B4B0DA] mb-1.5">
                  Язык ответов по умолчанию
                </label>
                <select
                  value={textDefaults.defaultLanguage}
                  onChange={(e) =>
                    onUpdateTextDefaults({
                      defaultLanguage: e.target.value as ResponseLanguage,
                    })
                  }
                  className="w-full min-h-[44px] rounded-xl bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-blue-500"
                >
                  <option value="auto">Автоопределение</option>
                  <option value="ru">Русский</option>
                  <option value="en">English</option>
                  <option value="de">Deutsch</option>
                  <option value="es">Español</option>
                  <option value="fr">Français</option>
                  <option value="zh">中文</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-[#B4B0DA] mb-1.5">
                  Стиль изложения
                </label>
                <select
                  value={textDefaults.defaultStyle}
                  onChange={(e) =>
                    onUpdateTextDefaults({
                      defaultStyle: e.target.value as ResponseStyle,
                    })
                  }
                  className="w-full min-h-[44px] rounded-xl bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-blue-500"
                >
                  <option value="detailed">Подробный и связный</option>
                  <option value="balanced">Сбалансированный</option>
                  <option value="concise">Краткий</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <div>
                <div className="flex justify-between text-xs text-[#B4B0DA] mb-1.5">
                  <span>Температура</span>
                  <span className="font-mono tabular-nums">
                    {textDefaults.defaultTemperature.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.05}
                  value={textDefaults.defaultTemperature}
                  onChange={(e) =>
                    onUpdateTextDefaults({ defaultTemperature: Number(e.target.value) })
                  }
                  className="w-full h-7 accent-blue-500 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs text-[#B4B0DA] mb-1.5">
                  <span>Лимит токенов ответа</span>
                  <span className="font-mono tabular-nums">
                    {textDefaults.defaultMaxTokens}
                  </span>
                </div>
                <input
                  type="range"
                  min={64}
                  max={4096}
                  step={64}
                  value={textDefaults.defaultMaxTokens}
                  onChange={(e) =>
                    onUpdateTextDefaults({ defaultMaxTokens: Number(e.target.value) })
                  }
                  className="w-full h-7 accent-violet-500 cursor-pointer"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-[#B4B0DA] mb-1.5">
                Системный промпт по умолчанию
              </label>
              <textarea
                rows={3}
                value={textDefaults.defaultSystemPrompt}
                onChange={(e) =>
                  onUpdateTextDefaults({ defaultSystemPrompt: e.target.value })
                }
                className="w-full rounded-xl bg-[#080714] border border-indigo-400/20 px-3 py-2.5 text-base sm:text-xs text-white focus:outline-none focus:border-blue-500"
              />
            </div>
          </section>

          {/* 5. Video Generation Settings */}
          <section className="rounded-2xl bg-[#0F0D22] border border-indigo-400/15 p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <Film className="w-4 h-4 text-violet-400 shrink-0" />
                <h2 className="font-display text-base font-semibold text-white">
                  5. Настройки генерации видео
                </h2>
              </div>
              <span
                className={`text-xs font-medium ${
                  videoModelConfig.connectionState === 'connected'
                    ? 'text-blue-400'
                    : 'text-amber-300'
                }`}
              >
                {videoModelConfig.connectionState === 'connected'
                  ? 'Подключена'
                  : 'Ожидает видеомодель'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs text-[#B4B0DA] mb-1.5">Качество</label>
                <select
                  value={videoModelConfig.defaultQuality}
                  onChange={(e) =>
                    onUpdateVideoModelConfig({
                      defaultQuality: e.target.value as VideoQuality,
                    })
                  }
                  className="w-full min-h-[44px] rounded-xl bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-blue-500"
                >
                  <option value="draft-480p">480p Черновик</option>
                  <option value="hd-720p">720p HD</option>
                  <option value="fhd-1080p">1080p Full HD</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-[#B4B0DA] mb-1.5">Формат</label>
                <select
                  value={videoModelConfig.defaultFormat}
                  onChange={(e) =>
                    onUpdateVideoModelConfig({
                      defaultFormat: e.target.value as VideoFormat,
                    })
                  }
                  className="w-full min-h-[44px] rounded-xl bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs font-mono text-white focus:outline-none focus:border-blue-500"
                >
                  <option value="mp4">MP4 (H.264)</option>
                  <option value="webm">WebM (VP9)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-[#B4B0DA] mb-1.5">Кадров/сек</label>
                <select
                  value={videoModelConfig.defaultFps}
                  onChange={(e) =>
                    onUpdateVideoModelConfig({
                      defaultFps: Number(e.target.value) as 24 | 30 | 60,
                    })
                  }
                  className="w-full min-h-[44px] rounded-xl bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs font-mono tabular-nums text-white focus:outline-none focus:border-blue-500"
                >
                  <option value={24}>24 FPS</option>
                  <option value={30}>30 FPS</option>
                  <option value={60}>60 FPS</option>
                </select>
              </div>

              <div>
                <label className="block text-xs text-[#B4B0DA] mb-1.5">Пропорции</label>
                <select
                  value={videoModelConfig.defaultAspectRatio}
                  onChange={(e) =>
                    onUpdateVideoModelConfig({
                      defaultAspectRatio: e.target.value as VideoModelConfig['defaultAspectRatio'],
                    })
                  }
                  className="w-full min-h-[44px] rounded-xl bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs font-mono tabular-nums text-white focus:outline-none focus:border-blue-500"
                >
                  <option value="16:9">16:9</option>
                  <option value="9:16">9:16</option>
                  <option value="1:1">1:1</option>
                  <option value="21:9">21:9</option>
                </select>
              </div>
            </div>

            <div>
              <div className="flex justify-between text-xs text-[#B4B0DA] mb-1.5">
                <span>Длительность по умолчанию</span>
                <span className="font-mono tabular-nums">
                  {videoModelConfig.defaultDurationSec} сек
                </span>
              </div>
              <input
                type="range"
                min={2}
                max={10}
                value={videoModelConfig.defaultDurationSec}
                onChange={(e) =>
                  onUpdateVideoModelConfig({
                    defaultDurationSec: Number(e.target.value),
                  })
                }
                className="w-full h-7 accent-violet-500 cursor-pointer"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pt-2 border-t border-indigo-400/10 items-end">
              <div className="sm:col-span-4">
                <label className="block text-xs text-[#B4B0DA] mb-1.5">Протокол</label>
                <select
                  value={videoModelConfig.protocol}
                  onChange={(e) =>
                    onUpdateVideoModelConfig({
                      protocol: e.target.value as VideoModelProtocol,
                    })
                  }
                  className="w-full min-h-[44px] rounded-xl bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-blue-500"
                >
                  <option value="sota-video-native">Sota Video</option>
                  <option value="comfyui-api">ComfyUI API</option>
                  <option value="custom-rest">Custom REST</option>
                </select>
              </div>

              <div className="sm:col-span-5">
                <label className="block text-xs text-[#B4B0DA] mb-1.5">
                  URL видеомодели
                </label>
                <input
                  type="url"
                  value={
                    isOnlineMode
                      ? videoModelConfig.onlineEndpointUrl
                      : videoModelConfig.endpointUrl
                  }
                  onChange={(e) =>
                    onUpdateVideoModelConfig(
                      isOnlineMode
                        ? { onlineEndpointUrl: e.target.value }
                        : { endpointUrl: e.target.value }
                    )
                  }
                  placeholder={
                    isOnlineMode ? 'https://video-api.example' : 'http://127.0.0.1:8010'
                  }
                  className="w-full min-h-[44px] rounded-xl bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs font-mono text-white placeholder-[#666194] focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="sm:col-span-3">
                <SotaButton
                  variant="secondary"
                  size="md"
                  onClick={() => void handleProbeVideo()}
                  className="w-full min-h-[44px]"
                >
                  Проверить
                </SotaButton>
              </div>
            </div>

            {videoModelConfig.lastProbeMessage && (
              <p className="text-xs text-[#B4B0DA]">{videoModelConfig.lastProbeMessage}</p>
            )}
          </section>
        </div>

        {/* 6. Local Model Upload & Management */}
        <section className="rounded-2xl bg-[#0F0D22] border border-indigo-400/15 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                6. Загрузка и управление локальной моделью
              </h2>
              <p className="text-xs text-[#9894C2] mt-0.5">
                Выберите файлы весов (.pt, .safetensors, .gguf, .onnx) и токенизатора с
                устройства. Загрузка моделей напрямую из интернета в браузер пока не реализована.
              </p>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".pt,.pth,.safetensors,.gguf,.onnx,.json,.model"
              onChange={handlePickLocalModelFile}
              className="hidden"
            />
            <SotaButton
              variant="primary"
              size="md"
              icon={<FolderOpen className="w-4 h-4" />}
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[44px]"
            >
              Выбрать файл модели
            </SotaButton>
          </div>

          <div className="rounded-xl bg-[#080714] border border-indigo-400/15 p-3.5 text-xs text-[#9894C2] flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div>
              Браузер регистрирует метаданные и путь выбранного файла; для запуска
              инференса поместите веса в{' '}
              <code className="font-mono text-[#D6D3FF]">model_bridge/checkpoints/</code>{' '}
              и запустите <code className="font-mono text-[#D6D3FF]">server.py</code>.
            </div>
          </div>

          {localModelFiles.length === 0 ? (
            <div className="rounded-xl bg-[#080714] border border-dashed border-indigo-400/20 p-6 text-center text-xs text-[#9894C2]">
              Локальные файлы весов ещё не добавлены.
            </div>
          ) : (
            <div className="divide-y divide-indigo-400/10 rounded-xl bg-[#080714] border border-indigo-400/15">
              {localModelFiles.map((file) => (
                <div
                  key={file.id}
                  className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-mono text-white truncate">
                        {file.fileName}
                      </span>
                      {file.isActive && (
                        <span className="text-xs font-medium text-blue-400 shrink-0">
                          · Активна
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-xs text-[#9894C2] tabular-nums">
                      {formatBytes(file.sizeBytes)} ·{' '}
                      {file.kind === 'weights'
                        ? 'Веса модели'
                        : file.kind === 'tokenizer'
                        ? 'Токенизатор'
                        : 'Конфигурация'}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {!file.isActive && (
                      <SotaButton
                        variant="secondary"
                        size="sm"
                        onClick={() => onSetActiveLocalModelFile(file.id)}
                        className="min-h-[40px]"
                      >
                        Сделать активной
                      </SotaButton>
                    )}
                    <button
                      type="button"
                      onClick={() => onRemoveLocalModelFile(file.id)}
                      aria-label="Удалить файл из списка"
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#9894C2] hover:text-red-300 hover:bg-red-500/15 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 7. Own Transformer Model Training Status Indicator */}
        <section className="rounded-2xl bg-[#0F0D22] border border-indigo-400/15 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Cpu className="w-4 h-4 text-blue-400 shrink-0" />
              <div>
                <h2 className="font-display text-base font-semibold text-white">
                  7. Состояние обучения собственной модели Transformer
                </h2>
                <p className="text-xs text-[#9894C2]">
                  Реальная проверка файлов <code className="font-mono">model_bridge/checkpoints/</code> на диске.
                </p>
              </div>
            </div>

            <SotaButton
              variant="secondary"
              size="sm"
              disabled={checkingTraining}
              onClick={() => void refreshTrainingStatus()}
              icon={
                <RefreshCw
                  className={`w-3.5 h-3.5 ${checkingTraining ? 'animate-spin' : ''}`}
                />
              }
              className="min-h-[44px]"
            >
              Обновить статус
            </SotaButton>
          </div>

          <div className="rounded-xl bg-[#080714] border border-indigo-400/15 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-medium">
                {trainingStatus?.trainingState === 'completed' ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-blue-400 shrink-0" />
                    <span className="text-blue-300">
                      Обучение завершено · чекпоинт готов
                    </span>
                  </>
                ) : trainingStatus?.trainingState === 'in_progress' ? (
                  <>
                    <RefreshCw className="w-4 h-4 text-violet-400 animate-spin shrink-0" />
                    <span className="text-violet-300">
                      Идёт обучение: шаг {trainingStatus.currentStep} из{' '}
                      {trainingStatus.maxSteps}
                    </span>
                  </>
                ) : (
                  <>
                    <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                    <span className="text-amber-300">
                      Обучение не запускалось — веса модели ещё не созданы
                    </span>
                  </>
                )}
              </div>

              <span className="text-xs font-mono tabular-nums text-[#9894C2]">
                {trainingPercent}%
              </span>
            </div>

            {/* Real progress bar (0% when not started) */}
            <div className="h-2.5 w-full rounded-full bg-[#12102A] overflow-hidden border border-indigo-400/15">
              <div
                className="h-full bg-gradient-to-r from-blue-600 to-violet-600 transition-all duration-300"
                style={{ width: `${trainingPercent}%` }}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 text-xs text-[#9894C2] tabular-nums">
              <div>
                Чекпоинт (.pt):{' '}
                <span className="text-white">
                  {trainingStatus?.checkpointExists
                    ? `Найден (${formatBytes(trainingStatus.checkpointSizeBytes)})`
                    : 'Отсутствует'}
                </span>
              </div>
              <div>
                Токенизатор:{' '}
                <span className="text-white">
                  {trainingStatus?.tokenizerExists
                    ? `Найден (${formatBytes(trainingStatus.tokenizerSizeBytes)})`
                    : 'Отсутствует'}
                </span>
              </div>
              <div>
                Последний loss:{' '}
                <span className="font-mono text-white">
                  {trainingStatus?.lastLoss !== null &&
                  trainingStatus?.lastLoss !== undefined
                    ? trainingStatus.lastLoss.toFixed(4)
                    : '—'}
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* 8. Voice Communication, Russian STT & TTS Voice Selection */}
        <section className="rounded-2xl bg-[#0F0D22] border border-indigo-400/15 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Mic className="w-4 h-4 text-violet-400 shrink-0" />
              <div>
                <h2 className="font-display text-base font-semibold text-white">
                  8. Голосовое общение, речь (STT) и выбор голоса (TTS)
                </h2>
                <p className="text-xs text-[#9894C2]">
                  Распознавание речи на русском языке и озвучивание ответов на iPhone, Android и ПК.
                </p>
              </div>
            </div>

            <SotaButton
              variant="secondary"
              size="sm"
              icon={<Volume2 className="w-3.5 h-3.5" />}
              onClick={handleTestVoice}
              className="min-h-[44px]"
            >
              {testingVoice ? 'Остановить тест' : 'Проверить голос'}
            </SotaButton>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-[#B4B0DA] mb-1.5">
                Движок распознавания речи (STT)
              </label>
              <select
                value={voiceConfig.sttEngine}
                onChange={(e) =>
                  onUpdateVoiceConfig({
                    sttEngine: e.target.value as VoiceConfig['sttEngine'],
                  })
                }
                className="w-full min-h-[44px] rounded-xl bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-blue-500"
              >
                <option value="browser-speech">
                  Встроенное распознавание браузера (ru-RU)
                  {getSpeechRecognitionCtor() ? '' : ' · недоступно в этом браузере'}
                </option>
                <option value="local-whisper-server">
                  Офлайн-сервер Whisper (model_bridge/voice_server.py)
                </option>
              </select>
            </div>

            <div>
              <label className="block text-xs text-[#B4B0DA] mb-1.5">
                Движок озвучивания ответов (TTS)
              </label>
              <select
                value={voiceConfig.ttsEngine}
                onChange={(e) =>
                  onUpdateVoiceConfig({
                    ttsEngine: e.target.value as VoiceConfig['ttsEngine'],
                  })
                }
                className="w-full min-h-[44px] rounded-xl bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-blue-500"
              >
                <option value="browser-synthesis">
                  Системный синтезатор устройства (работает офлайн)
                </option>
                <option value="local-tts-server">
                  Локальный офлайн-сервер озвучивания (voice_server.py)
                </option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-[#B4B0DA] mb-1.5">
                Голос озвучивания
              </label>
              {voiceConfig.ttsEngine === 'browser-synthesis' ? (
                <select
                  value={voiceConfig.selectedVoiceURI}
                  onChange={(e) =>
                    onUpdateVoiceConfig({ selectedVoiceURI: e.target.value })
                  }
                  className="w-full min-h-[44px] rounded-xl bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-blue-500"
                >
                  <option value="">Автовыбор русского голоса устройства</option>
                  {systemVoices.map((v) => (
                    <option key={v.voiceURI} value={v.voiceURI}>
                      {v.name} ({v.lang} · {v.localService ? 'локальный' : 'сетевой'})
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  value={voiceConfig.localTtsVoice}
                  onChange={(e) =>
                    onUpdateVoiceConfig({ localTtsVoice: e.target.value })
                  }
                  placeholder="ru-default"
                  className="w-full min-h-[44px] rounded-xl bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-blue-500"
                />
              )}
            </div>

            <div>
              <label className="block text-xs text-[#B4B0DA] mb-1.5">
                Язык распознавания и озвучивания
              </label>
              <select
                value={voiceConfig.language}
                onChange={(e) =>
                  onUpdateVoiceConfig({
                    language: e.target.value as VoiceConfig['language'],
                  })
                }
                className="w-full min-h-[44px] rounded-xl bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-blue-500"
              >
                <option value="ru-RU">Русский (ru-RU)</option>
                <option value="en-US">English (en-US)</option>
                <option value="de-DE">Deutsch (de-DE)</option>
                <option value="es-ES">Español (es-ES)</option>
                <option value="fr-FR">Français (fr-FR)</option>
                <option value="zh-CN">中文 (zh-CN)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <div className="flex justify-between text-xs text-[#B4B0DA] mb-1.5">
                <span>Скорость речи</span>
                <span className="font-mono tabular-nums">
                  {voiceConfig.speechRate.toFixed(2)}x
                </span>
              </div>
              <input
                type="range"
                min={0.7}
                max={1.5}
                step={0.05}
                value={voiceConfig.speechRate}
                onChange={(e) =>
                  onUpdateVoiceConfig({ speechRate: Number(e.target.value) })
                }
                className="w-full h-7 accent-blue-500 cursor-pointer"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs text-[#B4B0DA] mb-1.5">
                <span>Высота тона</span>
                <span className="font-mono tabular-nums">
                  {voiceConfig.speechPitch.toFixed(2)}
                </span>
              </div>
              <input
                type="range"
                min={0.8}
                max={1.2}
                step={0.05}
                value={voiceConfig.speechPitch}
                onChange={(e) =>
                  onUpdateVoiceConfig({ speechPitch: Number(e.target.value) })
                }
                className="w-full h-7 accent-violet-500 cursor-pointer"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-5 pt-1 text-xs text-[#B4B0DA]">
            <label className="inline-flex items-center gap-2 min-h-[40px] cursor-pointer">
              <input
                type="checkbox"
                checked={voiceConfig.autoSpeakReplies}
                onChange={(e) =>
                  onUpdateVoiceConfig({ autoSpeakReplies: e.target.checked })
                }
                className="w-4 h-4 accent-blue-500"
              />
              <span>Автоматически озвучивать ответы ИИ</span>
            </label>

            <label className="inline-flex items-center gap-2 min-h-[40px] cursor-pointer">
              <input
                type="checkbox"
                checked={voiceConfig.autoSendAfterSpeech}
                onChange={(e) =>
                  onUpdateVoiceConfig({ autoSendAfterSpeech: e.target.checked })
                }
                className="w-4 h-4 accent-violet-500"
              />
              <span>Автоматически отправлять фразу после выключения микрофона</span>
            </label>
          </div>

          <div className="pt-2 border-t border-indigo-400/10 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-9">
              <label className="block text-xs text-[#B4B0DA] mb-1.5">
                URL локального офлайн-сервера речи (Whisper STT + pyttsx3 TTS)
              </label>
              <input
                type="url"
                value={voiceConfig.voiceServerUrl}
                onChange={(e) =>
                  onUpdateVoiceConfig({
                    voiceServerUrl: e.target.value,
                    voiceServerState: 'not_configured',
                  })
                }
                placeholder="http://127.0.0.1:8020"
                className="w-full min-h-[44px] rounded-xl bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs font-mono text-white focus:outline-none focus:border-blue-500"
              />
            </div>
            <div className="sm:col-span-3">
              <SotaButton
                variant="secondary"
                size="md"
                onClick={() => void handleProbeVoiceServer()}
                className="w-full min-h-[44px]"
              >
                Проверить узел
              </SotaButton>
            </div>
          </div>

          {voiceConfig.voiceServerMessage && (
            <p className="text-xs text-[#B4B0DA]">{voiceConfig.voiceServerMessage}</p>
          )}

          <div className="rounded-xl bg-[#080714] border border-indigo-400/15 p-3.5 text-xs text-[#9894C2] flex items-start gap-2.5 leading-relaxed">
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div>
              Для работы голосового ввода требуется разрешение браузера на микрофон.
              Системное озвучивание устройства (<code className="font-mono text-[#D6D3FF]">speechSynthesis</code>) с локальными голосами работает без интернета, а для полностью офлайн-распознавания речи запустите <code className="font-mono text-[#D6D3FF]">model_bridge/voice_server.py</code> с моделью faster-whisper.
            </div>
          </div>
        </section>

        {/* 9. Memory Settings (Context, Consent & Online/Offline) */}
        <section className="rounded-2xl bg-[#0F0D22] border border-indigo-400/15 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Brain className="w-4 h-4 text-blue-400 shrink-0" />
              <div>
                <h2 className="font-display text-base font-semibold text-white">
                  9. Настройки памяти и личных сведений
                </h2>
                <p className="text-xs text-[#9894C2] tabular-nums">
                  Сохранено фактов: {memoryEntries.length} · личные сведения сохраняются только с вашего согласия.
                </p>
              </div>
            </div>

            <SotaButton
              variant="secondary"
              size="sm"
              icon={<Brain className="w-3.5 h-3.5" />}
              onClick={onOpenMemoryTab}
              className="min-h-[44px]"
            >
              Открыть менеджер памяти
            </SotaButton>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2 rounded-xl bg-[#080714] border border-indigo-400/15 p-4">
              <label className="flex items-start gap-3 min-h-[44px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={memoryConfig.rememberCurrentConversation}
                  onChange={(e) =>
                    onUpdateMemoryConfig({ rememberCurrentConversation: e.target.checked })
                  }
                  className="mt-0.5 w-4 h-4 accent-blue-500 shrink-0"
                />
                <div>
                  <div className="text-xs font-medium text-white">
                    Запоминать контекст текущего разговора
                  </div>
                  <div className="text-[11px] text-[#9894C2] mt-0.5">
                    Передавать предыдущие сообщения этого чата в модель.
                  </div>
                </div>
              </label>

              <div>
                <label className="block text-xs text-[#B4B0DA] mb-1.5">
                  Глубина контекста текущего диалога
                </label>
                <select
                  value={memoryConfig.maxContextTurns}
                  disabled={!memoryConfig.rememberCurrentConversation}
                  onChange={(e) =>
                    onUpdateMemoryConfig({ maxContextTurns: Number(e.target.value) })
                  }
                  className="w-full min-h-[44px] rounded-xl bg-[#0F0D22] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs text-white disabled:opacity-50 focus:outline-none focus:border-blue-500"
                >
                  <option value={6}>Последние 6 пар реплик</option>
                  <option value={12}>Последние 12 пар реплик</option>
                  <option value={20}>Последние 20 пар реплик</option>
                  <option value={40}>Последние 40 пар реплик</option>
                  <option value={0}>Весь диалог (в пределах окна модели)</option>
                </select>
              </div>
            </div>

            <div className="space-y-2 rounded-xl bg-[#080714] border border-indigo-400/15 p-4">
              <label className="flex items-start gap-3 min-h-[44px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={memoryConfig.useLongTermMemory}
                  onChange={(e) =>
                    onUpdateMemoryConfig({ useLongTermMemory: e.target.checked })
                  }
                  className="mt-0.5 w-4 h-4 accent-violet-500 shrink-0"
                />
                <div>
                  <div className="text-xs font-medium text-white">
                    Учитывать сохранённые сведения в ответах
                  </div>
                  <div className="text-[11px] text-[#9894C2] mt-0.5">
                    Добавлять разрешённые факты в системный контекст.
                  </div>
                </div>
              </label>

              <label className="flex items-start gap-3 min-h-[44px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={memoryConfig.suggestMemorySave}
                  onChange={(e) =>
                    onUpdateMemoryConfig({ suggestMemorySave: e.target.checked })
                  }
                  className="mt-0.5 w-4 h-4 accent-blue-500 shrink-0"
                />
                <div>
                  <div className="text-xs font-medium text-white">
                    Предлагать сохранение сведений по разрешению
                  </div>
                  <div className="text-[11px] text-[#9894C2] mt-0.5">
                    Показывать запрос подтверждения; без вашего нажатия ничего не сохраняется.
                  </div>
                </div>
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="flex items-start gap-3 rounded-xl bg-[#080714] border border-indigo-400/15 p-4 min-h-[44px] cursor-pointer">
              <input
                type="checkbox"
                checked={memoryConfig.allowInOfflineMode}
                onChange={(e) =>
                  onUpdateMemoryConfig({ allowInOfflineMode: e.target.checked })
                }
                className="mt-0.5 w-4 h-4 accent-violet-500 shrink-0"
              />
              <div>
                <div className="text-xs font-medium text-white">
                  Использовать память в режиме «Офлайн»
                </div>
                <div className="text-[11px] text-[#9894C2] mt-0.5">
                  Сведения передаются только локальной модели на вашем устройстве.
                </div>
              </div>
            </label>

            <label className="flex items-start gap-3 rounded-xl bg-[#080714] border border-indigo-400/15 p-4 min-h-[44px] cursor-pointer">
              <input
                type="checkbox"
                checked={memoryConfig.allowInOnlineMode}
                onChange={(e) =>
                  onUpdateMemoryConfig({ allowInOnlineMode: e.target.checked })
                }
                className="mt-0.5 w-4 h-4 accent-blue-500 shrink-0"
              />
              <div>
                <div className="text-xs font-medium text-white">
                  Передавать память в облачные модели «Онлайн»
                </div>
                <div className="text-[11px] text-[#9894C2] mt-0.5">
                  По умолчанию выключено для защиты приватности при работе с внешними API.
                </div>
              </div>
            </label>
          </div>
        </section>

        {/* 10. Branded Sota AI 7.0 Watermark Settings */}
        <section className="rounded-2xl bg-[#0F0D22] border border-indigo-400/15 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Stamp className="w-4 h-4 text-violet-400 shrink-0" />
              <div>
                <h2 className="font-display text-base font-semibold text-white">
                  10. Фирменная водяная метка Sota AI 7.0
                </h2>
                <p className="text-xs text-[#9894C2] mt-0.5">
                  Оригинальная капсула и подпись «Sota AI 7.0» в углу создаваемых изображений и
                  плавное перемещение из угла в угол на видео.
                </p>
              </div>
            </div>

            <span
              className={`text-xs font-medium whitespace-nowrap ${
                watermarkConfig.enabled ? 'text-blue-400' : 'text-[#9894C2]'
              }`}
            >
              {watermarkConfig.enabled ? 'Метка включена' : 'Метка отключена'}
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-7 space-y-4">
              <label className="flex items-start gap-3 rounded-xl bg-[#080714] border border-indigo-400/15 p-4 min-h-[44px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={watermarkConfig.enabled}
                  onChange={(e) =>
                    onUpdateWatermarkConfig({ enabled: e.target.checked })
                  }
                  className="mt-0.5 w-4 h-4 accent-violet-500 shrink-0"
                />
                <div>
                  <div className="text-xs font-medium text-white">
                    Наносить водяную метку Sota AI 7.0 на создаваемые изображения и видео
                  </div>
                  <div className="text-[11px] text-[#9894C2] mt-0.5 leading-relaxed">
                    На изображениях уменьшенная капсула размещается в выбранном углу. В видео
                    метка остаётся видимой весь ролик и плавно скользит между углами.
                  </div>
                </div>
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs text-[#B4B0DA] mb-1.5">
                    Угол на изображениях
                  </label>
                  <select
                    value={watermarkConfig.imageCorner}
                    disabled={!watermarkConfig.enabled}
                    onChange={(e) =>
                      onUpdateWatermarkConfig({
                        imageCorner: e.target.value as WatermarkCorner,
                      })
                    }
                    className="w-full min-h-[44px] rounded-xl bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs text-white disabled:opacity-50 focus:outline-none focus:border-blue-500"
                  >
                    <option value="bottom-right">Правый нижний</option>
                    <option value="bottom-left">Левый нижний</option>
                    <option value="top-right">Правый верхний</option>
                    <option value="top-left">Левый верхний</option>
                  </select>
                </div>

                <div>
                  <div className="flex justify-between text-xs text-[#B4B0DA] mb-1.5">
                    <span>Прозрачность метки</span>
                    <span className="font-mono tabular-nums">
                      {Math.round(watermarkConfig.opacity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.4}
                    max={1}
                    step={0.04}
                    disabled={!watermarkConfig.enabled}
                    value={watermarkConfig.opacity}
                    onChange={(e) =>
                      onUpdateWatermarkConfig({ opacity: Number(e.target.value) })
                    }
                    className="w-full h-7 accent-blue-500 cursor-pointer disabled:opacity-50"
                  />
                </div>
              </div>
            </div>

            {/* Brand Watermark Specimen (Not fake media generation) */}
            <div className="lg:col-span-5 rounded-xl bg-[#080714] border border-indigo-400/15 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[#B4B0DA]">
                  Образец фирменной метки
                </span>
                <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#0F0D22] border border-indigo-400/15">
                  <button
                    type="button"
                    onClick={() => setPreviewMotionMode('image')}
                    className={`px-2.5 py-1 text-[11px] rounded-md transition-colors cursor-pointer ${
                      previewMotionMode === 'image'
                        ? 'bg-indigo-500/25 text-white'
                        : 'text-[#9894C2] hover:text-white'
                    }`}
                  >
                    Фото (угол)
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewMotionMode('video')}
                    className={`px-2.5 py-1 text-[11px] rounded-md transition-colors cursor-pointer ${
                      previewMotionMode === 'video'
                        ? 'bg-violet-500/25 text-white'
                        : 'text-[#9894C2] hover:text-white'
                    }`}
                  >
                    Видео (движение)
                  </button>
                </div>
              </div>

              <div className="relative h-36 rounded-lg overflow-hidden border border-indigo-400/20 bg-[radial-gradient(circle_at_25%_25%,rgba(37,99,235,0.22),transparent_55%),radial-gradient(circle_at_80%_75%,rgba(124,58,237,0.24),transparent_55%),#0B0A1B] flex items-center justify-center">
                <div className="flex flex-col items-center gap-1.5 text-center opacity-50 pointer-events-none select-none">
                  <SotaCapsuleLogo size={28} />
                  <span className="text-[11px] text-[#9894C2]">
                    {watermarkConfig.enabled
                      ? previewMotionMode === 'video'
                        ? 'Плавное движение по углам'
                        : 'Размещение в углу кадра'
                      : 'Водяная метка выключена'}
                  </span>
                </div>

                <SotaWatermarkOverlay
                  variant={previewMotionMode}
                  enabled={watermarkConfig.enabled}
                  corner={watermarkConfig.imageCorner}
                  opacity={watermarkConfig.opacity}
                  cycleDurationSec={8}
                  compact
                />
              </div>
            </div>
          </div>
        </section>

        {/* 11. Installers Preparation (APK / IPA / EXE) */}
        <section className="rounded-2xl bg-[#0F0D22] border border-indigo-400/15 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Package className="w-4 h-4 text-blue-400 shrink-0" />
              <div>
                <h2 className="font-display text-base font-semibold text-white">
                  11. Подготовка установочных файлов (APK / IPA / EXE)
                </h2>
                <p className="text-xs text-[#9894C2] mt-0.5">
                  Конфигурации и скрипты упаковки подготовлены в проекте. Финальные бинарники
                  собираются на целевой ОС (Android SDK, macOS+Xcode, Windows).
                </p>
              </div>
            </div>
            <span className="text-xs font-mono text-blue-300 whitespace-nowrap">
              BUILD_INSTALLERS.md
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-xl bg-[#080714] border border-indigo-400/15 p-4 space-y-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Smartphone className="w-4 h-4 text-blue-400 shrink-0" />
                <span>Android (.apk)</span>
              </div>
              <p className="text-xs text-[#9894C2] leading-relaxed">
                Подготовлен <code className="font-mono text-[#D6D3FF]">capacitor.config.ts</code> и
                скрипт <code className="font-mono text-[#D6D3FF]">npm run cap:sync</code>.
              </p>
              <div className="text-[11px] text-amber-200/90 pt-1">
                Для выпуска .apk: Android Studio + JDK 17 + keytool keystore +{' '}
                <code className="font-mono">./gradlew assembleRelease</code>.
              </div>
            </div>

            <div className="rounded-xl bg-[#080714] border border-indigo-400/15 p-4 space-y-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Smartphone className="w-4 h-4 text-violet-400 shrink-0" />
                <span>iPhone / iOS (.ipa)</span>
              </div>
              <p className="text-xs text-[#9894C2] leading-relaxed">
                Подготовлен <code className="font-mono text-[#D6D3FF]">capacitor.config.ts</code> (Bundle{' '}
                <code className="font-mono text-[#D6D3FF]">ai.sota.assistant7</code>).
              </p>
              <div className="text-[11px] text-amber-200/90 pt-1">
                Для выпуска .ipa: macOS + Xcode + Apple Developer Provisioning Profile (Archive).
              </div>
            </div>

            <div className="rounded-xl bg-[#080714] border border-indigo-400/15 p-4 space-y-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <Monitor className="w-4 h-4 text-blue-400 shrink-0" />
                <span>Windows (.exe)</span>
              </div>
              <p className="text-xs text-[#9894C2] leading-relaxed">
                Подготовлены <code className="font-mono text-[#D6D3FF]">electron/main.cjs</code>,{' '}
                <code className="font-mono text-[#D6D3FF]">preload.cjs</code> и{' '}
                <code className="font-mono text-[#D6D3FF]">electron-builder.json</code>.
              </p>
              <div className="text-[11px] text-amber-200/90 pt-1">
                Для выпуска .exe: установить Electron +{' '}
                <code className="font-mono">npm run build:win-exe</code> (+ .pfx для подписи).
              </div>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
