import React, { useMemo, useState } from 'react';
import { Check, Copy, Globe, HardDrive, RefreshCw, RotateCcw } from 'lucide-react';
import { computeTransformerMetrics } from '../modules/transformerEngine';
import { probeTransformerEndpoint } from '../services/modelClient';
import type {
  OperatingMode,
  TokenizerKind,
  TransformerConfig,
  TransformerPrecision,
  TransformerProtocol,
} from '../types/sota';
import { SotaButton } from './SotaButton';

interface TransformerStudioProps {
  config: TransformerConfig;
  onlineApiKey: string;
  onSetOnlineApiKey: (key: string) => void;
  onSetOperatingMode: (mode: OperatingMode) => void;
  onUpdateConfig: (patch: Partial<TransformerConfig>) => void;
  onResetConfig: () => void;
}

const SNIPPET_TRANSFORMER = `# model_bridge/transformer.py — архитектура Decoder-Only Transformer с нуля
from transformer import SotaTransformer, SotaTransformerConfig

cfg = SotaTransformerConfig(
    vocab_size=32000,
    context_length=2048,
    d_model=768,
    n_layers=12,
    n_heads=12,
    d_ff=2048,
)
model = SotaTransformer(cfg)`;

const SNIPPET_TRAIN = `# model_bridge/train.py — обучение с нуля (AdamW + Cosine LR + bf16)
# 1. Обучите мультиязычный BPE-токенизатор:
python tokenizer_train.py
# 2. Запустите обучение весов модели:
python train.py
# Веса сохранятся в checkpoints/sota_7_latest.pt`;

const SNIPPET_RUN = `# Запуск офлайн-серверов на вашем устройстве:
cd model_bridge
pip install -r requirements.txt

# Текстовая модель Sota Transformer (порт 8000):
uvicorn server:app --host 127.0.0.1 --port 8000

# Отдельная видеомодель (порт 8010):
uvicorn video_server:app --host 127.0.0.1 --port 8010

# Офлайн-сервер речи Whisper + TTS (порт 8020):
uvicorn voice_server:app --host 127.0.0.1 --port 8020`;

const MODULE_READINESS = [
  {
    name: 'Чат, память контекста и мультиязычность',
    state: 'ready' as const,
    detail: 'Скользящее окно контекста, выбор языка, температура и экспорт работают локально.',
  },
  {
    name: 'Сохранение и поиск истории переписок',
    state: 'ready' as const,
    detail: 'Полное локальное хранение диалогов, закрепление, переименование и удаление.',
  },
  {
    name: 'Режимы Онлайн / Офлайн и проверка узлов',
    state: 'ready' as const,
    detail: 'Переключение режимов и реальная HTTP-проверка серверов через /api/model/probe.',
  },
  {
    name: 'Пайплайн обучения Transformer с нуля',
    state: 'ready' as const,
    detail: 'Готовы transformer.py, tokenizer_train.py, train.py и FastAPI-мост server.py.',
  },
  {
    name: 'Онлайн-режим чата и «Тексты» (gemini-4-hydrogen)',
    state: 'ready' as const,
    detail: 'Работает через серверный маршрут /api/model/generate без платных ключей и без фиктивных ответов.',
  },
  {
    name: 'Локальная модель Sota Transformer (Офлайн)',
    state: 'needs_model' as const,
    detail: 'Требует запуска model_bridge/server.py (порт 8000) или Ollama (порт 11434) на устройстве.',
  },
  {
    name: 'Создание ИИ-видео',
    state: 'needs_model' as const,
    detail: 'Интерфейс и шлюз /api/video/generate готовы; требуется запуск video_server.py или облачного видео-API.',
  },
  {
    name: 'Голосовое общение на русском (микрофон и озвучивание)',
    state: 'ready' as const,
    detail: 'Распознавание речи (ru-RU), выбор голоса и локальный офлайн-мост voice_server.py.',
  },
  {
    name: 'Система памяти с согласия пользователя и продолжение диалогов',
    state: 'ready' as const,
    detail: 'Память текущего разговора, сохранение фактов только по подтверждению, раздельная работа для Офлайн/Онлайн и возврат к прошлым беседам (облачная синхронизация памяти между устройствами не подключена).',
  },
  {
    name: 'Генерация изображений',
    state: 'in_dev' as const,
    detail: 'Очередь заданий и параметры работают; подключение локального бэкенда изображений в разработке.',
  },
];

function formatParamCount(n: number): string {
  if (n >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  return `${(n / 1e3).toFixed(1)}K`;
}

function formatGb(bytes: number): string {
  return `${(bytes / 1024 ** 3).toFixed(2)} ГБ`;
}

export const TransformerStudio: React.FC<TransformerStudioProps> = ({
  config,
  onlineApiKey,
  onSetOnlineApiKey,
  onSetOperatingMode,
  onUpdateConfig,
  onResetConfig,
}) => {
  const [activeCodeTab, setActiveCodeTab] = useState<'arch' | 'train' | 'run'>('arch');
  const [copiedCode, setCopiedCode] = useState(false);

  const metrics = useMemo(() => computeTransformerMetrics(config), [config]);
  const isOnline = config.operatingMode === 'online';

  const handleProbe = async () => {
    if (isOnline) {
      onUpdateConfig({
        onlineConnectionState: 'checking',
        onlineLastProbeMessage: 'Проверка облачного узла...',
      });
      const result = await probeTransformerEndpoint(config, onlineApiKey);
      onUpdateConfig({
        onlineConnectionState: result.ok ? 'connected' : 'unreachable',
        lastCheckedAt: new Date().toISOString(),
        onlineLastProbeMessage: result.message,
        lastLatencyMs: result.latencyMs,
      });
    } else {
      onUpdateConfig({
        connectionState: 'checking',
        lastProbeMessage: 'Проверка локального узла...',
      });
      const result = await probeTransformerEndpoint(config);
      onUpdateConfig({
        connectionState: result.ok ? 'connected' : 'unreachable',
        lastCheckedAt: new Date().toISOString(),
        lastProbeMessage: result.message,
        lastLatencyMs: result.latencyMs,
      });
    }
  };

  const currentSnippet =
    activeCodeTab === 'arch'
      ? SNIPPET_TRANSFORMER
      : activeCodeTab === 'train'
      ? SNIPPET_TRAIN
      : SNIPPET_RUN;

  const copySnippet = async () => {
    try {
      await navigator.clipboard.writeText(currentSnippet);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1500);
    } catch {
      // ignore
    }
  };

  const headDivisible = config.numHeads > 0 && config.dModel % config.numHeads === 0;
  const activeConnState = isOnline ? config.onlineConnectionState : config.connectionState;
  const activeProbeMsg = isOnline ? config.onlineLastProbeMessage : config.lastProbeMessage;

  return (
    <div className="h-full overflow-y-auto bg-[#080714] px-4 lg:px-8 pt-6 pb-24 lg:pb-10">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="pb-5 border-b border-indigo-400/15 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-white">
              Модель Transformer и режимы работы
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-[#9894C2]">
              Настройка режимов «Онлайн / Офлайн», подготовка собственной модели Transformer с нуля и статус готовности функций.
            </p>
          </div>
          <SotaButton
            variant="secondary"
            size="sm"
            icon={<RotateCcw className="w-3.5 h-3.5" />}
            onClick={onResetConfig}
          >
            Сбросить настройки
          </SotaButton>
        </div>

        {/* Real Computed Parameter Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-2xl bg-[#0F0D22] border border-indigo-400/15 p-4">
            <div className="text-xs text-[#9894C2]">Всего параметров</div>
            <div className="mt-1.5 font-display text-2xl font-bold text-white tabular-nums">
              {formatParamCount(metrics.totalParams)}
            </div>
            <div className="mt-1 text-[11px] text-[#666194] tabular-nums">
              Эмбеддинги: {formatParamCount(metrics.embParams)}
            </div>
          </div>

          <div className="rounded-2xl bg-[#0F0D22] border border-indigo-400/15 p-4">
            <div className="text-xs text-[#9894C2]">Веса ({config.precision.toUpperCase()})</div>
            <div className="mt-1.5 font-display text-2xl font-bold text-white tabular-nums">
              {formatGb(metrics.weightsBytes)}
            </div>
            <div className="mt-1 text-[11px] text-[#666194] tabular-nums">
              Без активаций
            </div>
          </div>

          <div className="rounded-2xl bg-[#0F0D22] border border-indigo-400/15 p-4">
            <div className="text-xs text-[#9894C2]">Память обучения (AdamW)</div>
            <div className="mt-1.5 font-display text-2xl font-bold text-white tabular-nums">
              {formatGb(metrics.trainingBytes)}
            </div>
            <div className="mt-1 text-[11px] text-[#666194] tabular-nums">
              Оценка под fp32 состояния
            </div>
          </div>

          <div className="rounded-2xl bg-[#0F0D22] border border-indigo-400/15 p-4">
            <div className="text-xs text-[#9894C2]">KV-кэш (1 контекст)</div>
            <div className="mt-1.5 font-display text-2xl font-bold text-white tabular-nums">
              {formatGb(metrics.kvCacheBytes)}
            </div>
            <div className="mt-1 text-[11px] text-[#666194] tabular-nums">
              Контекст {config.contextLength} токенов
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Online / Offline Connection Bridge */}
          <section className="lg:col-span-6 rounded-2xl bg-[#0F0D22] border border-indigo-400/15 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="font-display text-base font-semibold text-white">
                Подключение модели ({isOnline ? 'Онлайн' : 'Офлайн'})
              </h2>

              <div className="inline-flex p-1 rounded-lg bg-[#080714] border border-indigo-400/15">
                <button
                  type="button"
                  onClick={() => onSetOperatingMode('offline')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium cursor-pointer ${
                    !isOnline ? 'bg-violet-600/35 text-white' : 'text-[#9894C2] hover:text-white'
                  }`}
                >
                  <HardDrive className="w-3.5 h-3.5" />
                  <span>Офлайн</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSetOperatingMode('online')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium cursor-pointer ${
                    isOnline ? 'bg-blue-600/35 text-white' : 'text-[#9894C2] hover:text-white'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>Онлайн</span>
                </button>
              </div>
            </div>

            {!isOnline ? (
              <div className="space-y-4">
                <p className="text-xs text-[#9894C2] leading-relaxed">
                  Офлайн-режим работает полностью без интернета с моделью, установленной на
                  вашем устройстве (собственный PyTorch-сервер <code className="font-mono text-[#D6D3FF]">model_bridge/server.py</code> или Ollama / LM Studio).
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#B4B0DA] mb-1.5">
                      Имя локальной модели
                    </label>
                    <input
                      type="text"
                      value={config.modelName}
                      onChange={(e) => onUpdateConfig({ modelName: e.target.value })}
                      className="w-full min-h-[44px] rounded-lg bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#B4B0DA] mb-1.5">
                      Протокол API
                    </label>
                    <select
                      value={config.protocol}
                      onChange={(e) =>
                        onUpdateConfig({ protocol: e.target.value as TransformerProtocol })
                      }
                      className="w-full min-h-[44px] rounded-lg bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-blue-500"
                    >
                      <option value="sota-native">Sota Native (/v1/generate)</option>
                      <option value="openai-compatible">
                        OpenAI-Compatible / Ollama (/v1/chat/completions)
                      </option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#B4B0DA] mb-1.5">
                    URL локального сервера на устройстве
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="url"
                      value={config.endpointUrl}
                      onChange={(e) =>
                        onUpdateConfig({
                          endpointUrl: e.target.value,
                          connectionState: 'not_configured',
                        })
                      }
                      placeholder="http://127.0.0.1:8000"
                      className="flex-1 min-h-[44px] rounded-lg bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs font-mono text-white placeholder-[#666194] focus:outline-none focus:border-blue-500"
                    />
                    <SotaButton
                      variant="primary"
                      size="sm"
                      disabled={activeConnState === 'checking'}
                      onClick={() => void handleProbe()}
                      icon={
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${
                            activeConnState === 'checking' ? 'animate-spin' : ''
                          }`}
                        />
                      }
                      className="min-h-[44px]"
                    >
                      Проверить
                    </SotaButton>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-indigo-400/10">
                  <div>
                    <label className="block text-xs font-medium text-[#B4B0DA] mb-1.5">
                      Путь к весам (Checkpoint)
                    </label>
                    <input
                      type="text"
                      value={config.checkpointPath}
                      onChange={(e) => onUpdateConfig({ checkpointPath: e.target.value })}
                      className="w-full min-h-[44px] rounded-lg bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs font-mono text-white focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#B4B0DA] mb-1.5">
                      Токенизатор
                    </label>
                    <select
                      value={config.tokenizerType}
                      onChange={(e) =>
                        onUpdateConfig({ tokenizerType: e.target.value as TokenizerKind })
                      }
                      className="w-full min-h-[44px] rounded-lg bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-blue-500"
                    >
                      <option value="BPE (Byte-Level)">BPE (Byte-Level)</option>
                      <option value="SentencePiece Unigram">SentencePiece Unigram</option>
                      <option value="Tiktoken Custom">Tiktoken Custom</option>
                    </select>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <p className="text-xs text-[#9894C2] leading-relaxed">
                  В режиме «Онлайн» доступна встроенная бесплатная модель{' '}
                  <code className="font-mono text-[#D6D3FF]">gemini-4-hydrogen</code> через
                  серверный шлюз Sota AI, а также подключение собственного облачного API по
                  вашему URL. Платные сервисы не подключаются без вашего разрешения.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-[#B4B0DA] mb-1.5">
                      Протокол онлайн-режима
                    </label>
                    <select
                      value={config.onlineProtocol}
                      onChange={(e) => {
                        const nextProto = e.target.value as TransformerProtocol;
                        onUpdateConfig({
                          onlineProtocol: nextProto,
                          selectedProfile:
                            nextProto === 'gemini-server'
                              ? 'sota-online-gemini'
                              : 'online-custom-cloud',
                          onlineModelName:
                            nextProto === 'gemini-server'
                              ? 'gemini-4-hydrogen'
                              : config.onlineModelName,
                        });
                      }}
                      className="w-full min-h-[44px] rounded-lg bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-blue-500"
                    >
                      <option value="gemini-server">
                        Встроенный сервер Sota AI (gemini-4-hydrogen)
                      </option>
                      <option value="openai-compatible">
                        Свой OpenAI-Compatible API (/v1/chat/completions)
                      </option>
                      <option value="sota-native">Свой Sota Native API (/v1/generate)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#B4B0DA] mb-1.5">
                      Модель
                    </label>
                    {config.onlineProtocol === 'gemini-server' ? (
                      <select
                        value={config.onlineModelName || 'gemini-4-hydrogen'}
                        onChange={(e) =>
                          onUpdateConfig({ onlineModelName: e.target.value })
                        }
                        className="w-full min-h-[44px] rounded-lg bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-blue-500"
                      >
                        <option value="gemini-4-hydrogen">gemini-4-hydrogen</option>
                        <option value="gemini-3.1-flash-lite">gemini-3.1-flash-lite</option>
                      </select>
                    ) : (
                      <input
                        type="text"
                        value={config.onlineModelName}
                        onChange={(e) =>
                          onUpdateConfig({ onlineModelName: e.target.value })
                        }
                        placeholder="Например: llama-3.3-70b"
                        className="w-full min-h-[44px] rounded-lg bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs text-white placeholder-[#666194] focus:outline-none focus:border-blue-500"
                      />
                    )}
                  </div>
                </div>

                {config.onlineProtocol === 'gemini-server' ? (
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <span className="text-xs text-[#9894C2]">
                      Серверный шлюз использует системное подключение без ввода ключа в браузере.
                    </span>
                    <SotaButton
                      variant="primary"
                      size="sm"
                      disabled={activeConnState === 'checking'}
                      onClick={() => void handleProbe()}
                      icon={
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${
                            activeConnState === 'checking' ? 'animate-spin' : ''
                          }`}
                        />
                      }
                      className="min-h-[44px]"
                    >
                      Проверить
                    </SotaButton>
                  </div>
                ) : (
                  <>
                    <div>
                      <label className="block text-xs font-medium text-[#B4B0DA] mb-1.5">
                        URL облачного API-сервера
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="url"
                          value={config.onlineEndpointUrl}
                          onChange={(e) =>
                            onUpdateConfig({
                              onlineEndpointUrl: e.target.value,
                              onlineConnectionState: 'not_configured',
                            })
                          }
                          placeholder="https://your-cloud-endpoint.example"
                          className="flex-1 min-h-[44px] rounded-lg bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs font-mono text-white placeholder-[#666194] focus:outline-none focus:border-blue-500"
                        />
                        <SotaButton
                          variant="primary"
                          size="sm"
                          disabled={activeConnState === 'checking'}
                          onClick={() => void handleProbe()}
                          icon={
                            <RefreshCw
                              className={`w-3.5 h-3.5 ${
                                activeConnState === 'checking' ? 'animate-spin' : ''
                              }`}
                            />
                          }
                          className="min-h-[44px]"
                        >
                          Проверить
                        </SotaButton>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#B4B0DA] mb-1.5">
                        API-ключ доступа (опционально, только для сессии)
                      </label>
                      <input
                        type="password"
                        value={onlineApiKey}
                        onChange={(e) => onSetOnlineApiKey(e.target.value)}
                        placeholder="Bearer token..."
                        className="w-full min-h-[44px] rounded-lg bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs font-mono text-white placeholder-[#666194] focus:outline-none focus:border-blue-500"
                      />
                    </div>
                  </>
                )}
              </div>
            )}

            {activeProbeMsg && (
              <p className="text-xs text-[#B4B0DA] pt-1">{activeProbeMsg}</p>
            )}
          </section>

          {/* Right: Hyperparameters Blueprint */}
          <section className="lg:col-span-6 rounded-2xl bg-[#0F0D22] border border-indigo-400/15 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-white">
                Архитектура Decoder-Only Transformer
              </h2>
              <span className="text-xs font-mono tabular-nums text-[#9894C2]">
                head_dim = {metrics.headDim}
              </span>
            </div>

            {!headDivisible && (
              <div className="rounded-lg bg-red-500/10 border border-red-400/25 px-3 py-2 text-xs text-red-300">
                Размерность d_model ({config.dModel}) должна делиться нацело на число голов
                внимания ({config.numHeads}).
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-[#B4B0DA] mb-1">vocab_size</label>
                <input
                  type="number"
                  min={1000}
                  step={1000}
                  value={config.vocabSize}
                  onChange={(e) =>
                    onUpdateConfig({ vocabSize: Number(e.target.value) || 32000 })
                  }
                  className="w-full rounded-lg bg-[#080714] border border-indigo-400/20 px-3 py-2 text-xs font-mono tabular-nums text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs text-[#B4B0DA] mb-1">context_length</label>
                <input
                  type="number"
                  min={128}
                  step={128}
                  value={config.contextLength}
                  onChange={(e) =>
                    onUpdateConfig({ contextLength: Number(e.target.value) || 2048 })
                  }
                  className="w-full rounded-lg bg-[#080714] border border-indigo-400/20 px-3 py-2 text-xs font-mono tabular-nums text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs text-[#B4B0DA] mb-1">d_model</label>
                <input
                  type="number"
                  min={64}
                  step={64}
                  value={config.dModel}
                  onChange={(e) =>
                    onUpdateConfig({ dModel: Number(e.target.value) || 768 })
                  }
                  className="w-full rounded-lg bg-[#080714] border border-indigo-400/20 px-3 py-2 text-xs font-mono tabular-nums text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs text-[#B4B0DA] mb-1">n_layers</label>
                <input
                  type="number"
                  min={1}
                  max={96}
                  value={config.numLayers}
                  onChange={(e) =>
                    onUpdateConfig({ numLayers: Number(e.target.value) || 12 })
                  }
                  className="w-full rounded-lg bg-[#080714] border border-indigo-400/20 px-3 py-2 text-xs font-mono tabular-nums text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs text-[#B4B0DA] mb-1">n_heads</label>
                <input
                  type="number"
                  min={1}
                  max={64}
                  value={config.numHeads}
                  onChange={(e) =>
                    onUpdateConfig({ numHeads: Number(e.target.value) || 12 })
                  }
                  className="w-full rounded-lg bg-[#080714] border border-indigo-400/20 px-3 py-2 text-xs font-mono tabular-nums text-white focus:outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs text-[#B4B0DA] mb-1">d_ff (MLP)</label>
                <input
                  type="number"
                  min={128}
                  step={128}
                  value={config.dFf}
                  onChange={(e) =>
                    onUpdateConfig({ dFf: Number(e.target.value) || 2048 })
                  }
                  className="w-full rounded-lg bg-[#080714] border border-indigo-400/20 px-3 py-2 text-xs font-mono tabular-nums text-white focus:outline-none focus:border-blue-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-xs text-[#B4B0DA] mb-1">Точность весов</label>
                <select
                  value={config.precision}
                  onChange={(e) =>
                    onUpdateConfig({ precision: e.target.value as TransformerPrecision })
                  }
                  className="w-full rounded-lg bg-[#080714] border border-indigo-400/20 px-3 py-2 text-xs font-mono text-white focus:outline-none focus:border-blue-500"
                >
                  <option value="bf16">bf16 (рекомендуется для обучения)</option>
                  <option value="fp16">fp16</option>
                  <option value="fp32">fp32</option>
                  <option value="int8">int8 (квантизация)</option>
                </select>
              </div>

              <div className="flex flex-col justify-end space-y-2 text-xs text-[#B4B0DA]">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.useRoPE}
                    onChange={(e) => onUpdateConfig({ useRoPE: e.target.checked })}
                    className="accent-blue-500"
                  />
                  <span>Rotary Embeddings (RoPE)</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.useSwiGLU}
                    onChange={(e) => onUpdateConfig({ useSwiGLU: e.target.checked })}
                    className="accent-violet-500"
                  />
                  <span>SwiGLU активация + Weight Tying</span>
                </label>
              </div>
            </div>
          </section>
        </div>

        {/* Transparent Feature Readiness Table */}
        <section className="rounded-2xl bg-[#0F0D22] border border-indigo-400/15 p-5 space-y-4">
          <div>
            <h2 className="font-display text-base font-semibold text-white">
              Статус модулей Sota AI 7.0
            </h2>
            <p className="text-xs text-[#9894C2] mt-0.5">
              Честное состояние каждой функции: что уже работает локально, а для чего требуется
              подключение обученных весов или сервера.
            </p>
          </div>

          <div className="divide-y divide-indigo-400/10">
            {MODULE_READINESS.map((mod) => (
              <div
                key={mod.name}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium text-white">{mod.name}</div>
                  <div className="text-xs text-[#9894C2] mt-0.5">{mod.detail}</div>
                </div>
                <span
                  className={`text-xs font-medium whitespace-nowrap shrink-0 ${
                    mod.state === 'ready'
                      ? 'text-blue-400'
                      : mod.state === 'needs_model'
                      ? 'text-amber-300'
                      : 'text-[#9894C2]'
                  }`}
                >
                  {mod.state === 'ready'
                    ? 'Работает сейчас'
                    : mod.state === 'needs_model'
                    ? 'Ожидает подключения модели'
                    : 'В разработке'}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* Project Scaffold & Training Scripts */}
        <section className="rounded-2xl bg-[#0F0D22] border border-indigo-400/15 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-white">
                Обучение с нуля и локальные серверы (model_bridge/)
              </h2>
              <p className="text-xs text-[#9894C2] mt-0.5">
                Файлы для обучения собственного мультиязычного Transformer и запуска офлайн-серверов.
              </p>
            </div>

            <div className="inline-flex items-center p-1 rounded-xl bg-[#080714] border border-indigo-400/15 self-start sm:self-auto">
              {(
                [
                  ['arch', 'transformer.py'],
                  ['train', 'Обучение с нуля'],
                  ['run', 'Запуск Офлайн'],
                ] as const
              ).map(([tabId, label]) => (
                <button
                  key={tabId}
                  type="button"
                  onClick={() => setActiveCodeTab(tabId)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    activeCodeTab === tabId
                      ? 'bg-indigo-500/25 text-white'
                      : 'text-[#9894C2] hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="relative rounded-xl bg-[#080714] border border-indigo-400/15 p-4">
            <button
              type="button"
              onClick={() => void copySnippet()}
              aria-label="Копировать код"
              className="absolute right-3 top-3 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#161332] hover:bg-[#1D1942] border border-indigo-400/20 text-[11px] text-[#ECEBFF] cursor-pointer"
            >
              {copiedCode ? (
                <>
                  <Check className="w-3.5 h-3.5 text-blue-400" />
                  <span>Скопировано</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span>Копировать</span>
                </>
              )}
            </button>
            <pre className="text-xs font-mono text-[#D6D3FF] overflow-x-auto leading-relaxed pr-24">
              <code>{currentSnippet}</code>
            </pre>
          </div>
        </section>
      </div>
    </div>
  );
};
