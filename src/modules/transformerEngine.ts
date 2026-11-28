import type {
  ChatMessage,
  ImageDraft,
  ImageGenerationResponse,
  ImageModelConfig,
  InferenceResponse,
  OperatingMode,
  ProbeResponse,
  ResponseLanguage,
  ResponseStyle,
  TransformerConfig,
  VideoDraft,
  VideoGenerationResponse,
  VideoModelConfig,
} from '../types/sota';

export interface TransformerGeneratePayload {
  config: TransformerConfig;
  onlineApiKey?: string;
  messages: Array<Pick<ChatMessage, 'role' | 'content'>>;
  systemPrompt?: string;
  memoryContextText?: string;
  rememberCurrentConversation?: boolean;
  maxContextTurns?: number;
  responseLanguage?: ResponseLanguage;
  responseStyle?: ResponseStyle;
  temperature?: number;
  maxTokens?: number;
}

export interface TransformerArchitectureMetrics {
  totalParams: number;
  embParams: number;
  layersParams: number;
  headDim: number;
  weightsBytes: number;
  trainingBytes: number;
  kvCacheBytes: number;
}

export interface TransformerStreamCallbacks {
  signal?: AbortSignal;
  onStart?: (info: { modelName?: string }) => void;
  onDelta?: (deltaText: string, accumulatedText: string, modelName?: string) => void;
}

export interface TransformerAdapter {
  readonly adapterId: string;
  readonly label: string;
  probe(config: TransformerConfig, onlineApiKey?: string): Promise<ProbeResponse>;
  generate(payload: TransformerGeneratePayload): Promise<InferenceResponse>;
  stream(
    payload: TransformerGeneratePayload,
    callbacks?: TransformerStreamCallbacks
  ): Promise<InferenceResponse>;
}

const LANGUAGE_DIRECTIVES: Record<ResponseLanguage, string> = {
  auto: 'Отвечай на том же языке, на котором написан последний запрос пользователя (поддерживай русский, английский и другие языки естественно).',
  ru: 'Отвечай на грамотном, ясном русском языке.',
  en: 'Respond in clear, natural English.',
  de: 'Antworte auf klarem, natürlichem Deutsch.',
  es: 'Responde en español claro y natural.',
  fr: 'Réponds en français clair et naturel.',
  zh: '请用清晰自然的中文回答。',
};

const STYLE_DIRECTIVES: Record<ResponseStyle, string> = {
  detailed:
    'Давай связные, осмысленные и подробные ответы с логической структурой, примерами и опорой на предыдущие сообщения диалога.',
  balanced:
    'Давай чёткие, связные и практичные ответы, сохраняя контекст всей беседы.',
  concise:
    'Отвечай лаконично и по делу, сохраняя точность и контекст предыдущих реплик.',
};

export function buildSmartSystemPrompt(
  basePrompt: string,
  language: ResponseLanguage = 'auto',
  style: ResponseStyle = 'detailed',
  memoryContextText = ''
): string {
  const parts = [
    basePrompt.trim(),
    LANGUAGE_DIRECTIVES[language],
    STYLE_DIRECTIVES[style],
    memoryContextText.trim(),
  ].filter(Boolean);
  return parts.join('\n\n');
}

export function estimateTokens(text: string): number {
  const clean = text.trim();
  if (!clean) return 0;
  return Math.max(1, Math.ceil(clean.length / 3.4));
}

export function fitMessagesToContextWindow(
  messages: Array<Pick<ChatMessage, 'role' | 'content'>>,
  systemPrompt: string,
  contextLength: number,
  maxOutputTokens: number,
  rememberCurrentConversation = true,
  maxContextTurns = 0
): {
  trimmedMessages: Array<{ role: 'user' | 'assistant'; content: string }>;
  usedInputTokens: number;
  droppedCount: number;
} {
  const normalizedAll: Array<{ role: 'user' | 'assistant'; content: string }> = [];
  for (const m of messages) {
    if (!m || (m.role !== 'user' && m.role !== 'assistant')) continue;
    if (typeof m.content !== 'string') continue;
    const clean = m.content.trim();
    if (!clean) continue;
    const prev = normalizedAll[normalizedAll.length - 1];
    if (prev && prev.role === m.role) {
      prev.content = `${prev.content}\n\n${clean}`;
    } else {
      normalizedAll.push({ role: m.role, content: clean });
    }
  }

  while (normalizedAll.length > 0 && normalizedAll[0].role === 'assistant') {
    normalizedAll.shift();
  }

  let valid = normalizedAll;
  if (!rememberCurrentConversation) {
    const lastUser = [...normalizedAll].reverse().find((m) => m.role === 'user');
    valid = lastUser ? [lastUser] : normalizedAll.slice(-1);
  } else if (maxContextTurns > 0) {
    valid = normalizedAll.slice(-(maxContextTurns * 2));
    while (valid.length > 0 && valid[0].role === 'assistant') {
      valid.shift();
    }
  }

  const budget = Math.max(
    128,
    contextLength - maxOutputTokens - estimateTokens(systemPrompt)
  );
  let used = 0;
  const keptReversed: Array<{ role: 'user' | 'assistant'; content: string }> = [];

  for (let i = valid.length - 1; i >= 0; i--) {
    const item = valid[i];
    const cost = estimateTokens(item.content) + 4;
    if (keptReversed.length > 0 && used + cost > budget) {
      break;
    }
    used += cost;
    keptReversed.push(item);
  }

  const trimmedMessages = keptReversed.reverse();
  while (trimmedMessages.length > 1 && trimmedMessages[0].role === 'assistant') {
    trimmedMessages.shift();
  }

  return {
    trimmedMessages,
    usedInputTokens: used + estimateTokens(systemPrompt),
    droppedCount: normalizedAll.length - trimmedMessages.length,
  };
}

export function computeTransformerMetrics(
  config: TransformerConfig
): TransformerArchitectureMetrics {
  const {
    vocabSize,
    dModel,
    numLayers,
    dFf,
    contextLength,
    precision,
    tieWeights,
    useSwiGLU,
  } = config;

  const embParams = vocabSize * dModel;
  const lmHeadParams = tieWeights ? 0 : vocabSize * dModel;
  const attnPerLayer = 4 * dModel * dModel;
  const mlpPerLayer = (useSwiGLU ? 3 : 2) * dModel * dFf;
  const normPerLayer = 2 * dModel;
  const layersParams = numLayers * (attnPerLayer + mlpPerLayer + normPerLayer);
  const totalParams = embParams + lmHeadParams + layersParams + dModel;

  const bytesPerWeight = precision === 'fp32' ? 4 : precision === 'int8' ? 1 : 2;
  const weightsBytes = totalParams * bytesPerWeight;
  const trainingBytes = totalParams * 16;
  const kvCacheBytes = 2 * numLayers * contextLength * dModel * bytesPerWeight;

  return {
    totalParams,
    embParams,
    layersParams,
    headDim: config.numHeads > 0 ? Math.floor(dModel / config.numHeads) : 0,
    weightsBytes,
    trainingBytes,
    kvCacheBytes,
  };
}

async function postJsonWithNonJsonGuard<T>(
  url: string,
  body: unknown
): Promise<{ ok: true; data: T; status: number } | { ok: false; status: number; isHtmlOrRedirect: boolean; detail: string }> {
  const attempt = async () => {
    const res = await fetch(url, {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
    });
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    const textBody = await res.text();
    return { res, contentType, textBody };
  };

  let result = await attempt();
  let trimmed = result.textBody.trim();
  const looksLikeHtml =
    result.contentType.includes('text/html') ||
    trimmed.startsWith('<!') ||
    trimmed.startsWith('<html') ||
    trimmed.startsWith('<HTML');

  // Retry once automatically if an upstream proxy returned an empty/HTML HTTP 200 hiccup
  if (result.res.status === 200 && (!trimmed || looksLikeHtml)) {
    result = await attempt();
    trimmed = result.textBody.trim();
  }

  try {
    const parsed = JSON.parse(trimmed) as T;
    return { ok: true, data: parsed, status: result.res.status };
  } catch {
    const finalHtml =
      result.contentType.includes('text/html') ||
      trimmed.startsWith('<!') ||
      trimmed.startsWith('<html') ||
      trimmed.startsWith('<HTML');
    const isHtmlOrRedirect = finalHtml || result.res.redirected;
    console.warn('[Sota AI] Non-JSON gateway response', {
      url,
      status: result.res.status,
      redirected: result.res.redirected,
      contentType: result.contentType,
      snippet: trimmed.slice(0, 120),
    });
    return {
      ok: false,
      status: result.res.status,
      isHtmlOrRedirect,
      detail: trimmed.slice(0, 160),
    };
  }
}

export class DualModeTransformerAdapter implements TransformerAdapter {
  readonly adapterId = 'sota-dual-mode-bridge';
  readonly label = 'Sota AI 7.0 Dual-Mode Engine (Онлайн / Офлайн)';

  async probe(
    config: TransformerConfig,
    onlineApiKey?: string
  ): Promise<ProbeResponse> {
    const isOnline = config.operatingMode === 'online';
    const endpointUrl = (isOnline ? config.onlineEndpointUrl : config.endpointUrl).trim();
    const protocol = isOnline ? config.onlineProtocol : config.protocol;
    const modelName = isOnline ? config.onlineModelName : config.modelName;

    if (!(isOnline && protocol === 'gemini-server') && !endpointUrl) {
      return {
        ok: false,
        status: 0,
        latencyMs: 0,
        message: isOnline
          ? 'Укажите URL облачной модели для режима «Онлайн» или выберите встроенную модель gemini-4-hydrogen.'
          : 'Укажите URL локального сервера модели на устройстве (например, http://127.0.0.1:8000).',
      };
    }

    try {
      const parsed = await postJsonWithNonJsonGuard<ProbeResponse>('/api/model/probe', {
        endpointUrl: isOnline && protocol === 'gemini-server' ? undefined : endpointUrl,
        protocol,
        modelName,
        apiKey: isOnline && protocol !== 'gemini-server' ? onlineApiKey : undefined,
      });
      if (!parsed.ok) {
        return {
          ok: false,
          status: parsed.status,
          latencyMs: 0,
          message: parsed.isHtmlOrRedirect
            ? `Прокси Google AI Studio вернул HTML вместо ответа сервера (HTTP ${parsed.status}). Обновите страницу или откройте Development-предпросмотр.`
            : `Шлюз проверки вернул некорректный ответ (HTTP ${parsed.status}).`,
        };
      }
      return parsed.data;
    } catch (err) {
      return {
        ok: false,
        status: 0,
        latencyMs: 0,
        message:
          err instanceof Error
            ? `Ошибка соединения со шлюзом: ${err.message}`
            : 'Не удалось связаться со шлюзом модели.',
      };
    }
  }

  async generate(payload: TransformerGeneratePayload): Promise<InferenceResponse> {
    const isOnline = payload.config.operatingMode === 'online';
    const endpointUrl = (
      isOnline ? payload.config.onlineEndpointUrl : payload.config.endpointUrl
    ).trim();
    const protocol = isOnline ? payload.config.onlineProtocol : payload.config.protocol;
    const modelName = isOnline
      ? payload.config.onlineModelName || 'gemini-4-hydrogen'
      : payload.config.modelName || 'sota-transformer-7.0';

    if (!(isOnline && protocol === 'gemini-server') && !endpointUrl) {
      return {
        ok: false,
        reason: 'not_configured',
        message: isOnline
          ? 'Включён режим «Онлайн» (пользовательский API), но не указан URL облачного сервера. Выберите встроенную модель gemini-4-hydrogen или укажите URL в Настройках.'
          : 'Включён режим «Офлайн», но локальная модель на устройстве не запущена или не указан её адрес (например, http://127.0.0.1:8000 для model_bridge/server.py). Переключитесь в «Онлайн» или запустите локальный сервер.',
      };
    }

    const composedSystemPrompt = buildSmartSystemPrompt(
      payload.systemPrompt ?? '',
      payload.responseLanguage ?? 'auto',
      payload.responseStyle ?? 'detailed',
      payload.memoryContextText ?? ''
    );

    const { trimmedMessages } = fitMessagesToContextWindow(
      payload.messages,
      composedSystemPrompt,
      payload.config.contextLength,
      payload.maxTokens ?? 512,
      payload.rememberCurrentConversation ?? true,
      payload.maxContextTurns ?? 0
    );

    try {
      const parsed = await postJsonWithNonJsonGuard<InferenceResponse>('/api/model/generate', {
        operatingMode: payload.config.operatingMode,
        speedMode: payload.config.speedMode ?? 'fast',
        endpointUrl: isOnline && protocol === 'gemini-server' ? undefined : endpointUrl,
        protocol,
        modelName,
        apiKey:
          isOnline && protocol !== 'gemini-server'
            ? payload.onlineApiKey
            : undefined,
        systemPrompt: composedSystemPrompt,
        temperature: payload.temperature ?? 0.7,
        maxTokens: payload.maxTokens ?? 512,
        messages: trimmedMessages,
      });

      if (!parsed.ok) {
        return {
          ok: false,
          reason: 'upstream_error',
          message: parsed.isHtmlOrRedirect
            ? `Прокси Google AI Studio / Cloud Run перехватил запрос и вернул HTML-страницу вместо JSON (HTTP ${parsed.status}). Обычно это происходит при истечении сессии в окне предпросмотра — обновите страницу или откройте вкладку предпросмотра заново.`
            : `Шлюз сервера вернул некорректный ответ (HTTP ${parsed.status})${
                parsed.detail ? `: ${parsed.detail}` : '.'
              }`,
        };
      }

      return parsed.data;
    } catch (err) {
      return {
        ok: false,
        reason: 'unreachable',
        message:
          err instanceof Error
            ? `Шлюз модели недоступен: ${err.message}`
            : 'Шлюз модели недоступен.',
      };
    }
  }

  async stream(
    payload: TransformerGeneratePayload,
    callbacks: TransformerStreamCallbacks = {}
  ): Promise<InferenceResponse> {
    const isOnline = payload.config.operatingMode === 'online';
    const endpointUrl = (
      isOnline ? payload.config.onlineEndpointUrl : payload.config.endpointUrl
    ).trim();
    const protocol = isOnline ? payload.config.onlineProtocol : payload.config.protocol;
    const modelName = isOnline
      ? payload.config.onlineModelName || 'gemini-4-hydrogen'
      : payload.config.modelName || 'sota-transformer-7.0';

    if (!(isOnline && protocol === 'gemini-server') && !endpointUrl) {
      return {
        ok: false,
        reason: 'not_configured',
        message: isOnline
          ? 'Включён режим «Онлайн» (пользовательский API), но не указан URL облачного сервера. Выберите встроенную модель gemini-4-hydrogen или укажите URL в Настройках.'
          : 'Включён режим «Офлайн», но локальная модель на устройстве не запущена или не указан её адрес (например, http://127.0.0.1:8000 для model_bridge/server.py). Переключитесь в «Онлайн» или запустите локальный сервер.',
      };
    }

    const composedSystemPrompt = buildSmartSystemPrompt(
      payload.systemPrompt ?? '',
      payload.responseLanguage ?? 'auto',
      payload.responseStyle ?? 'detailed',
      payload.memoryContextText ?? ''
    );

    const { trimmedMessages } = fitMessagesToContextWindow(
      payload.messages,
      composedSystemPrompt,
      payload.config.contextLength,
      payload.maxTokens ?? 512,
      payload.rememberCurrentConversation ?? true,
      payload.maxContextTurns ?? 0
    );

    const requestBody = JSON.stringify({
      operatingMode: payload.config.operatingMode,
      speedMode: payload.config.speedMode ?? 'fast',
      endpointUrl: isOnline && protocol === 'gemini-server' ? undefined : endpointUrl,
      protocol,
      modelName,
      apiKey:
        isOnline && protocol !== 'gemini-server'
          ? payload.onlineApiKey
          : undefined,
      systemPrompt: composedSystemPrompt,
      temperature: payload.temperature ?? 0.7,
      maxTokens: payload.maxTokens ?? 512,
      messages: trimmedMessages,
    });

    try {
      const res = await fetch('/api/model/stream', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
        },
        body: requestBody,
        signal: callbacks.signal,
      });

      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (contentType.includes('text/html') || res.redirected) {
        return this.generate(payload);
      }

      if (!res.ok && !contentType.includes('text/event-stream')) {
        return this.generate(payload);
      }

      if (!res.body) {
        return this.generate(payload);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let accumulated = '';
      let resolvedModel = modelName;
      let doneResult: InferenceResponse | null = null;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() ?? '';

        for (const block of events) {
          const lines = block.split('\n');
          for (const rawLine of lines) {
            const line = rawLine.trim();
            if (!line.startsWith('data:')) continue;
            const jsonStr = line.slice(5).trim();
            if (!jsonStr) continue;
            try {
              const ev = JSON.parse(jsonStr) as {
                type?: string;
                text?: string;
                modelName?: string;
                tokensCount?: number;
                latencyMs?: number;
                reason?: InferenceResponse['reason'];
                message?: string;
              };
              if (ev.type === 'start') {
                if (ev.modelName) resolvedModel = ev.modelName;
                callbacks.onStart?.({ modelName: resolvedModel });
              } else if (ev.type === 'delta' && ev.text) {
                if (ev.modelName) resolvedModel = ev.modelName;
                accumulated += ev.text;
                callbacks.onDelta?.(ev.text, accumulated, resolvedModel);
              } else if (ev.type === 'done') {
                doneResult = {
                  ok: true,
                  message: 'OK',
                  text: ev.text || accumulated,
                  tokensCount: ev.tokensCount,
                  latencyMs: ev.latencyMs,
                  modelName: ev.modelName || resolvedModel,
                };
              } else if (ev.type === 'error') {
                doneResult = {
                  ok: false,
                  reason: ev.reason || 'upstream_error',
                  message: ev.message || 'Ошибка потокового ответа модели.',
                };
              }
            } catch {
              // ignore partial frame
            }
          }
        }
      }

      if (doneResult) {
        return doneResult;
      }

      if (accumulated.trim()) {
        return {
          ok: true,
          message: 'OK',
          text: accumulated.trim(),
          modelName: resolvedModel,
        };
      }

      return this.generate(payload);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return {
          ok: false,
          reason: 'upstream_error',
          message: 'Генерация остановлена пользователем.',
        };
      }
      return {
        ok: false,
        reason: 'unreachable',
        message:
          err instanceof Error
            ? `Шлюз потоковой передачи недоступен: ${err.message}`
            : 'Шлюз потоковой передачи недоступен.',
      };
    }
  }
}

export async function probeVideoEndpoint(
  videoConfig: VideoModelConfig,
  operatingMode: 'offline' | 'online',
  onlineApiKey?: string
): Promise<ProbeResponse> {
  const endpointUrl = (
    operatingMode === 'online'
      ? videoConfig.onlineEndpointUrl
      : videoConfig.endpointUrl
  ).trim();

  if (!endpointUrl) {
    return {
      ok: false,
      status: 0,
      latencyMs: 0,
      message:
        operatingMode === 'online'
          ? 'Укажите URL облачной видеомодели.'
          : 'Укажите URL локальной видеомодели (например, http://127.0.0.1:8010).',
    };
  }

  try {
    const res = await fetch('/api/video/probe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        endpointUrl,
        protocol: videoConfig.protocol,
        apiKey: operatingMode === 'online' ? onlineApiKey : undefined,
      }),
    });
    return (await res.json()) as ProbeResponse;
  } catch (err) {
    return {
      ok: false,
      status: 0,
      latencyMs: 0,
      message:
        err instanceof Error
          ? `Ошибка проверки видео-узла: ${err.message}`
          : 'Видео-узел недоступен.',
    };
  }
}

export async function generateVideoWithModel(params: {
  videoConfig: VideoModelConfig;
  operatingMode: 'offline' | 'online';
  onlineApiKey?: string;
  watermarkEnabled?: boolean;
  draft: Omit<VideoDraft, 'id' | 'status' | 'createdAt'>;
}): Promise<VideoGenerationResponse> {
  const endpointUrl = (
    params.operatingMode === 'online'
      ? params.videoConfig.onlineEndpointUrl
      : params.videoConfig.endpointUrl
  ).trim();

  if (!endpointUrl) {
    return {
      ok: false,
      reason: 'not_configured',
      message:
        params.operatingMode === 'online'
          ? 'В режиме «Онлайн» не указан URL облачной видеомодели. Фиктивное видео не генерировалось.'
          : 'В режиме «Офлайн» не запущена локальная видеомодель (model_bridge/video_server.py). Фиктивное видео не генерировалось.',
    };
  }

  try {
    const res = await fetch('/api/video/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        endpointUrl,
        modelName: params.videoConfig.modelName,
        apiKey: params.operatingMode === 'online' ? params.onlineApiKey : undefined,
        watermarkEnabled: params.watermarkEnabled ?? true,
        ...params.draft,
      }),
    });
    return (await res.json()) as VideoGenerationResponse;
  } catch (err) {
    return {
      ok: false,
      reason: 'unreachable',
      message:
        err instanceof Error
          ? `Видео-сервер недоступен: ${err.message}`
          : 'Видео-сервер недоступен.',
    };
  }
}

export async function probeImageEndpoint(
  imageConfig: ImageModelConfig,
  operatingMode: OperatingMode,
  onlineApiKey?: string
): Promise<ProbeResponse> {
  const endpointUrl = (
    operatingMode === 'online'
      ? imageConfig.onlineEndpointUrl
      : imageConfig.endpointUrl
  ).trim();

  if (!endpointUrl) {
    return {
      ok: false,
      status: 0,
      latencyMs: 0,
      message:
        operatingMode === 'online'
          ? 'Укажите URL пользовательского сервера изображений для режима «Онлайн» (платные API Google без разрешения не используются).'
          : 'Укажите URL локального сервера изображений (например, http://127.0.0.1:8015 для model_bridge/image_server.py).',
    };
  }

  try {
    const parsed = await postJsonWithNonJsonGuard<ProbeResponse>('/api/image/probe', {
      endpointUrl,
      protocol: imageConfig.protocol,
      apiKey: operatingMode === 'online' ? onlineApiKey : undefined,
    });
    if (!parsed.ok) {
      return {
        ok: false,
        status: parsed.status,
        latencyMs: 0,
        message: `Сервер проверки вернул некорректный ответ (HTTP ${parsed.status}).`,
      };
    }
    return parsed.data;
  } catch (err) {
    return {
      ok: false,
      status: 0,
      latencyMs: 0,
      message:
        err instanceof Error
          ? `Ошибка проверки движка изображений: ${err.message}`
          : 'Сервер изображений недоступен.',
    };
  }
}

export async function generateImageWithModel(params: {
  imageConfig: ImageModelConfig;
  operatingMode: OperatingMode;
  onlineApiKey?: string;
  watermarkEnabled?: boolean;
  draft: Omit<ImageDraft, 'id' | 'status' | 'createdAt'>;
}): Promise<ImageGenerationResponse> {
  const endpointUrl = (
    params.operatingMode === 'online'
      ? params.imageConfig.onlineEndpointUrl
      : params.imageConfig.endpointUrl
  ).trim();

  if (!endpointUrl) {
    return {
      ok: false,
      reason: 'not_configured',
      message:
        params.operatingMode === 'online'
          ? 'В режиме «Онлайн» не указан URL бесплатного/пользовательского сервера изображений. Платные облачные сервисы не подключаются без вашего разрешения.'
          : 'Локальный сервер изображений (http://127.0.0.1:8015) не указан или не запущен. Задание сохранено локально — фиктивная картинка не создавалась.',
    };
  }

  try {
    const parsed = await postJsonWithNonJsonGuard<ImageGenerationResponse>(
      '/api/image/generate',
      {
        endpointUrl,
        protocol: params.imageConfig.protocol,
        modelName: params.imageConfig.modelName,
        apiKey: params.operatingMode === 'online' ? params.onlineApiKey : undefined,
        watermarkEnabled: params.watermarkEnabled ?? true,
        ...params.draft,
      }
    );
    if (!parsed.ok) {
      return {
        ok: false,
        reason: 'upstream_error',
        message: `Шлюз изображений вернул некорректный ответ (HTTP ${parsed.status}).`,
      };
    }
    return parsed.data;
  } catch (err) {
    return {
      ok: false,
      reason: 'unreachable',
      message:
        err instanceof Error
          ? `Сервер изображений недоступен: ${err.message}`
          : 'Сервер изображений недоступен.',
    };
  }
}

export const sotaTransformerEngine = new DualModeTransformerAdapter();
