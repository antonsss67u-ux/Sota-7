import 'dotenv/config';
import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '12mb' }));

function normalizeEndpointUrl(raw: unknown): URL | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function buildAuthHeaders(apiKey: unknown): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (typeof apiKey === 'string' && apiKey.trim().length > 0) {
    headers.Authorization = `Bearer ${apiKey.trim()}`;
  }
  return headers;
}

const FREE_GEMINI_MODELS = new Set(['gemini-4-hydrogen', 'gemini-3.1-flash-lite']);
const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function resolveAllowedGeminiModel(raw: unknown): {
  ok: true;
  model: string;
} | {
  ok: false;
  message: string;
} {
  const requested = typeof raw === 'string' && raw.trim() ? raw.trim() : DEFAULT_GEMINI_MODEL;
  if (FREE_GEMINI_MODELS.has(requested)) {
    return { ok: true, model: requested };
  }
  return {
    ok: false,
    message: `Модель "${requested}" не входит в список бесплатных моделей онлайн-режима (${Array.from(FREE_GEMINI_MODELS).join(', ')}). Платные модели не подключаются без вашего разрешения.`,
  };
}

function formatGeminiError(err: unknown): { status: number; reason: 'not_configured' | 'upstream_error'; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  if (lower.includes('api_key_invalid') || lower.includes('permission_denied') || lower.includes('403') || lower.includes('401')) {
    return {
      status: 403,
      reason: 'not_configured',
      message: 'Серверный ключ доступа к онлайн-модели недействителен или отклонён. Проверьте настройку в Settings > Secrets или переключитесь на локальную модель.',
    };
  }
  if (lower.includes('resource_exhausted') || lower.includes('429')) {
    return {
      status: 429,
      reason: 'upstream_error',
      message: 'Превышен лимит запросов бесплатного онлайн-тарифа на стороне Google. Подождите немного или используйте локальную офлайн-модель.',
    };
  }
  if (
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('503')
  ) {
    return {
      status: 503,
      reason: 'upstream_error',
      message:
        'Серверы Google сейчас временно перегружены (HTTP 503 UNAVAILABLE). Повторите запрос через пару секунд или выберите модель gemini-3.1-flash-lite в Настройках.',
    };
  }
  if (lower.includes('not_found') || lower.includes('404')) {
    return {
      status: 404,
      reason: 'upstream_error',
      message: `Указанная онлайн-модель не найдена или не поддерживается. Выберите ${DEFAULT_GEMINI_MODEL}.`,
    };
  }
  return {
    status: 502,
    reason: 'upstream_error',
    message: `Ошибка онлайн-модели Google: ${raw.slice(0, 220)}`,
  };
}

function isTransientGoogleOverload(err: unknown): boolean {
  const lower = (err instanceof Error ? err.message : String(err)).toLowerCase();
  return (
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('503')
  );
}

function buildNormalizedGeminiContents(
  rawMessages: unknown[]
): Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> {
  const merged: Array<{ role: 'user' | 'model'; text: string }> = [];

  for (const item of rawMessages) {
    if (!item || typeof item !== 'object') continue;
    const roleRaw = (item as { role?: unknown }).role;
    const contentRaw = (item as { content?: unknown }).content;
    if (typeof contentRaw !== 'string') continue;
    const text = contentRaw.trim();
    if (!text) continue;
    if (roleRaw !== 'user' && roleRaw !== 'assistant') continue;

    const geminiRole: 'user' | 'model' = roleRaw === 'assistant' ? 'model' : 'user';
    const last = merged[merged.length - 1];
    if (last && last.role === geminiRole) {
      last.text = `${last.text}\n\n${text}`;
    } else {
      merged.push({ role: geminiRole, text });
    }
  }

  while (merged.length > 0 && merged[0].role === 'model') {
    merged.shift();
  }

  return merged.map((m) => ({
    role: m.role,
    parts: [{ text: m.text }],
  }));
}

function getGeminiThinkingConfig(
  model: string,
  speedMode: 'fast' | 'deep'
): { thinkingLevel: ThinkingLevel } | undefined {
  if (model === 'gemini-3.1-flash-lite') {
    return {
      thinkingLevel:
        speedMode === 'fast' ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW,
    };
  }
  if (model === 'gemini-4-hydrogen') {
    return {
      thinkingLevel:
        speedMode === 'fast' ? ThinkingLevel.LOW : ThinkingLevel.MEDIUM,
    };
  }
  return undefined;
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    app: 'Sota AI 7.0',
    modes: ['offline', 'online'],
    onlineGeminiAvailable: Boolean(process.env.GEMINI_API_KEY?.trim()),
    onlineDefaultModel: DEFAULT_GEMINI_MODEL,
    paidApisPreconnected: false,
  });
});

app.get('/api/model/training-status', (_req, res) => {
  const checkpointsDir = path.resolve(__dirname, 'model_bridge', 'checkpoints');
  const ckptPath = path.join(checkpointsDir, 'sota_7_latest.pt');
  const tokPath = path.join(checkpointsDir, 'tokenizer.json');
  const statePath = path.join(checkpointsDir, 'training_state.json');

  const filesOnServer: Array<{
    name: string;
    sizeBytes: number;
    modifiedAt: string;
  }> = [];

  if (fs.existsSync(checkpointsDir)) {
    try {
      for (const entry of fs.readdirSync(checkpointsDir)) {
        const full = path.join(checkpointsDir, entry);
        const stat = fs.statSync(full);
        if (stat.isFile()) {
          filesOnServer.push({
            name: entry,
            sizeBytes: stat.size,
            modifiedAt: stat.mtime.toISOString(),
          });
        }
      }
    } catch {
      // ignore read errors
    }
  }

  const ckptStat = fs.existsSync(ckptPath) ? fs.statSync(ckptPath) : null;
  const tokStat = fs.existsSync(tokPath) ? fs.statSync(tokPath) : null;

  let trainingState: 'not_started' | 'in_progress' | 'completed' = ckptStat
    ? 'completed'
    : 'not_started';
  let currentStep = 0;
  let maxSteps = 0;
  let lastLoss: number | null = null;
  let lastLr: number | null = null;

  if (fs.existsSync(statePath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(statePath, 'utf-8')) as Record<
        string,
        unknown
      >;
      if (
        parsed.status === 'in_progress' ||
        parsed.status === 'completed' ||
        parsed.status === 'not_started'
      ) {
        trainingState = parsed.status;
      }
      if (typeof parsed.step === 'number') currentStep = parsed.step;
      if (typeof parsed.max_steps === 'number') maxSteps = parsed.max_steps;
      if (typeof parsed.loss === 'number') lastLoss = parsed.loss;
      if (typeof parsed.lr === 'number') lastLr = parsed.lr;
    } catch {
      // ignore malformed training_state.json
    }
  }

  res.json({
    checkedAt: new Date().toISOString(),
    checkpointExists: Boolean(ckptStat),
    checkpointSizeBytes: ckptStat?.size ?? 0,
    checkpointUpdatedAt: ckptStat ? ckptStat.mtime.toISOString() : null,
    tokenizerExists: Boolean(tokStat),
    tokenizerSizeBytes: tokStat?.size ?? 0,
    trainingState,
    currentStep,
    maxSteps,
    lastLoss,
    lastLr,
    filesOnServer,
  });
});

app.post('/api/model/probe', async (req, res) => {
  const protocol =
    req.body?.protocol === 'gemini-server'
      ? 'gemini-server'
      : req.body?.protocol === 'openai-compatible'
      ? 'openai-compatible'
      : 'sota-native';

  if (protocol === 'gemini-server') {
    const startedAt = Date.now();
    const ai = getGeminiClient();
    if (!ai) {
      return res.status(400).json({
        ok: false,
        status: 400,
        latencyMs: 0,
        message:
          'Онлайн-модель не настроена: на сервере отсутствует ключ доступа (Settings > Secrets). Для работы без интернета выберите режим «Офлайн».',
      });
    }

    const modelCheck = resolveAllowedGeminiModel(req.body?.modelName);
    if (!modelCheck.ok) {
      return res.status(403).json({
        ok: false,
        status: 403,
        latencyMs: Date.now() - startedAt,
        message: modelCheck.message,
      });
    }

    try {
      await ai.models.get({ model: modelCheck.model });
      const latencyMs = Date.now() - startedAt;
      return res.json({
        ok: true,
        status: 200,
        latencyMs,
        message: `Онлайн-модель ${modelCheck.model} подключена и готова к работе (${latencyMs} мс).`,
        serverInfo: {
          model: modelCheck.model,
          device: 'cloud-gemini-free-tier',
        },
      });
    } catch (err) {
      const mapped = formatGeminiError(err);
      return res.status(mapped.status).json({
        ok: false,
        status: mapped.status,
        latencyMs: Date.now() - startedAt,
        message: mapped.message,
      });
    }
  }

  const parsedUrl = normalizeEndpointUrl(req.body?.endpointUrl);
  const apiKey = req.body?.apiKey;

  if (!parsedUrl) {
    return res.status(400).json({
      ok: false,
      status: 400,
      latencyMs: 0,
      message: 'Некорректный URL. Используйте формат http://127.0.0.1:8000 или https://...',
    });
  }

  const probePath = protocol === 'openai-compatible' ? '/v1/models' : '/health';
  const targetUrl = new URL(probePath, parsedUrl.origin).toString();
  const startedAt = Date.now();

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const upstream = await fetch(targetUrl, {
      method: 'GET',
      headers: buildAuthHeaders(apiKey),
      signal: controller.signal,
    });
    clearTimeout(timer);

    const latencyMs = Date.now() - startedAt;
    if (!upstream.ok) {
      return res.status(502).json({
        ok: false,
        status: upstream.status,
        latencyMs,
        message: `Сервер модели ответил кодом HTTP ${upstream.status}.`,
      });
    }

    let serverInfo: Record<string, unknown> | undefined;
    try {
      serverInfo = (await upstream.json()) as Record<string, unknown>;
    } catch {
      serverInfo = undefined;
    }

    return res.json({
      ok: true,
      status: upstream.status,
      latencyMs,
      message: `Узел модели отвечает (${latencyMs} мс).`,
      serverInfo,
    });
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    return res.status(503).json({
      ok: false,
      status: 503,
      latencyMs,
      message:
        err instanceof Error && err.name === 'AbortError'
          ? 'Превышен таймаут ожидания ответа от узла модели (5 с).'
          : `Не удалось подключиться к ${targetUrl}. Проверьте адрес и запуск локального сервера.`,
    });
  }
});

app.post('/api/model/generate', async (req, res) => {
  const protocol =
    req.body?.protocol === 'gemini-server'
      ? 'gemini-server'
      : req.body?.protocol === 'openai-compatible'
      ? 'openai-compatible'
      : 'sota-native';
  const operatingMode = req.body?.operatingMode === 'online' ? 'online' : 'offline';
  const rawMessages: unknown[] = Array.isArray(req.body?.messages)
    ? (req.body.messages as unknown[])
    : [];
  const systemPrompt = typeof req.body?.systemPrompt === 'string' ? req.body.systemPrompt : '';

  if (protocol === 'gemini-server') {
    const startedAt = Date.now();
    const ai = getGeminiClient();
    if (!ai) {
      return res.status(400).json({
        ok: false,
        reason: 'not_configured',
        message:
          'Онлайн-модель не настроена на сервере (отсутствует GEMINI_API_KEY в Settings > Secrets). Вы можете указать локальную модель в режиме «Офлайн».',
      });
    }

    const modelCheck = resolveAllowedGeminiModel(req.body?.modelName);
    if (!modelCheck.ok) {
      return res.status(403).json({
        ok: false,
        reason: 'not_configured',
        message: modelCheck.message,
      });
    }

    const geminiContents = buildNormalizedGeminiContents(rawMessages);

    if (geminiContents.length === 0) {
      return res.status(400).json({
        ok: false,
        reason: 'upstream_error',
        message: 'Не передано ни одного корректного сообщения для модели.',
      });
    }

    const speedMode: 'fast' | 'deep' =
      req.body?.speedMode === 'deep' ? 'deep' : 'fast';
    const temperature =
      typeof req.body?.temperature === 'number' ? req.body.temperature : undefined;
    const maxOutputTokens =
      typeof req.body?.maxTokens === 'number' ? req.body.maxTokens : undefined;

    const callGeminiModel = async (targetModel: string) => {
      const thinkingConfig = getGeminiThinkingConfig(targetModel, speedMode);
      return ai.models.generateContent({
        model: targetModel,
        contents: geminiContents,
        config: {
          ...(systemPrompt.trim()
            ? { systemInstruction: systemPrompt.trim() }
            : {}),
          ...(temperature !== undefined ? { temperature } : {}),
          ...(maxOutputTokens !== undefined ? { maxOutputTokens } : {}),
          ...(thinkingConfig ? { thinkingConfig } : {}),
        },
      });
    };

    try {
      let usedModel = modelCheck.model;
      let response;
      const primaryTimeoutMs = speedMode === 'fast' ? 3500 : 9000;
      try {
        if (
          usedModel === 'gemini-4-hydrogen' &&
          FREE_GEMINI_MODELS.has('gemini-3.1-flash-lite')
        ) {
          response = await Promise.race([
            callGeminiModel(usedModel),
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error('503_PRIMARY_TIMEOUT')), primaryTimeoutMs)
            ),
          ]);
        } else {
          response = await callGeminiModel(usedModel);
        }
      } catch (primaryErr) {
        const errMsg = primaryErr instanceof Error ? primaryErr.message : String(primaryErr);
        if (
          usedModel === 'gemini-4-hydrogen' &&
          (errMsg === '503_PRIMARY_TIMEOUT' || isTransientGoogleOverload(primaryErr)) &&
          FREE_GEMINI_MODELS.has('gemini-3.1-flash-lite')
        ) {
          usedModel = 'gemini-3.1-flash-lite';
          response = await callGeminiModel(usedModel);
        } else {
          throw primaryErr;
        }
      }

      const text = (response.text ?? '').trim();
      const latencyMs = Date.now() - startedAt;

      if (!text) {
        return res.status(502).json({
          ok: false,
          reason: 'upstream_error',
          message: 'Онлайн-модель не вернула текстовый ответ. Попробуйте переформулировать запрос.',
        });
      }

      const tokensCount =
        response.usageMetadata?.candidatesTokenCount ??
        response.usageMetadata?.totalTokenCount;

      return res.json({
        ok: true,
        message: 'OK',
        text,
        tokensCount,
        latencyMs,
        modelName: usedModel,
      });
    } catch (err) {
      const mapped = formatGeminiError(err);
      return res.status(mapped.status).json({
        ok: false,
        reason: mapped.reason,
        message: mapped.message,
      });
    }
  }

  const parsedUrl = normalizeEndpointUrl(req.body?.endpointUrl);
  const apiKey = req.body?.apiKey;

  if (!parsedUrl) {
    return res.status(400).json({
      ok: false,
      reason: 'not_configured',
      message:
        operatingMode === 'online'
          ? 'Онлайн-модель не настроена. Выберите встроенную онлайн-модель или укажите URL облачного API в разделе «Настройки».'
          : 'Локальная офлайн-модель не настроена. Укажите адрес локального сервера (например, http://127.0.0.1:8000) в разделе «Настройки».',
    });
  }

  const targetPath =
    protocol === 'openai-compatible' ? '/v1/chat/completions' : '/v1/generate';
  const targetUrl = new URL(targetPath, parsedUrl.origin).toString();
  const startedAt = Date.now();

  const messages = rawMessages;
  const temperature = typeof req.body?.temperature === 'number' ? req.body.temperature : 0.7;
  const maxTokens = typeof req.body?.maxTokens === 'number' ? req.body.maxTokens : 512;
  const modelName =
    typeof req.body?.modelName === 'string' ? req.body.modelName : 'sota-transformer-7.0';

  const payload =
    protocol === 'openai-compatible'
      ? {
          model: modelName,
          temperature,
          max_tokens: maxTokens,
          messages: [
            ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
            ...messages,
          ],
        }
      : {
          model: modelName,
          system_prompt: systemPrompt,
          temperature,
          max_tokens: maxTokens,
          messages,
        };

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45000);
    const upstream = await fetch(targetUrl, {
      method: 'POST',
      headers: buildAuthHeaders(apiKey),
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    clearTimeout(timer);

    const latencyMs = Date.now() - startedAt;

    if (!upstream.ok) {
      const errorText = await upstream.text().catch(() => '');
      return res.status(502).json({
        ok: false,
        reason: 'upstream_error',
        message: `Ошибка сервера модели (HTTP ${upstream.status})${
          errorText ? `: ${errorText.slice(0, 180)}` : ''
        }`,
      });
    }

    const data = (await upstream.json()) as Record<string, unknown>;
    let text = '';
    let tokensCount: number | undefined;

    if (protocol === 'openai-compatible') {
      const choices = data.choices as Array<{ message?: { content?: string } }> | undefined;
      text = choices?.[0]?.message?.content ?? '';
      const usage = data.usage as { completion_tokens?: number } | undefined;
      tokensCount = usage?.completion_tokens;
    } else {
      text = typeof data.text === 'string' ? data.text : '';
      tokensCount =
        typeof data.tokens_generated === 'number' ? data.tokens_generated : undefined;
    }

    if (!text) {
      return res.status(502).json({
        ok: false,
        reason: 'upstream_error',
        message: 'Сервер модели вернул пустой ответ без поля text/choices.',
      });
    }

    return res.json({
      ok: true,
      message: 'OK',
      text,
      tokensCount,
      latencyMs,
      modelName,
    });
  } catch (err) {
    return res.status(503).json({
      ok: false,
      reason: 'unreachable',
      message:
        err instanceof Error && err.name === 'AbortError'
          ? 'Модель не успела ответить за 45 секунд.'
          : `Узел модели (${targetUrl}) не запущен или недоступен.`,
    });
  }
});

app.post('/api/model/stream', async (req, res) => {
  const protocol =
    req.body?.protocol === 'gemini-server'
      ? 'gemini-server'
      : req.body?.protocol === 'openai-compatible'
      ? 'openai-compatible'
      : 'sota-native';
  const operatingMode = req.body?.operatingMode === 'online' ? 'online' : 'offline';
  const speedMode: 'fast' | 'deep' =
    req.body?.speedMode === 'deep' ? 'deep' : 'fast';
  const rawMessages: unknown[] = Array.isArray(req.body?.messages)
    ? (req.body.messages as unknown[])
    : [];
  const systemPrompt = typeof req.body?.systemPrompt === 'string' ? req.body.systemPrompt : '';
  const temperature = typeof req.body?.temperature === 'number' ? req.body.temperature : 0.7;
  const maxTokens = typeof req.body?.maxTokens === 'number' ? req.body.maxTokens : 768;

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  let clientClosed = false;
  res.on('close', () => {
    if (!res.writableEnded) {
      clientClosed = true;
    }
  });

  const sendSse = (payload: Record<string, unknown>) => {
    if (clientClosed || res.writableEnded) return;
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  if (protocol === 'gemini-server') {
    const startedAt = Date.now();
    const ai = getGeminiClient();
    if (!ai) {
      sendSse({
        type: 'error',
        reason: 'not_configured',
        message:
          'Онлайн-модель не настроена на сервере (отсутствует GEMINI_API_KEY в Settings > Secrets).',
      });
      res.end();
      return;
    }

    const modelCheck = resolveAllowedGeminiModel(req.body?.modelName);
    if (!modelCheck.ok) {
      sendSse({
        type: 'error',
        reason: 'not_configured',
        message: modelCheck.message,
      });
      res.end();
      return;
    }

    const geminiContents = buildNormalizedGeminiContents(rawMessages);
    if (geminiContents.length === 0) {
      sendSse({
        type: 'error',
        reason: 'upstream_error',
        message: 'Не передано ни одного корректного сообщения для модели.',
      });
      res.end();
      return;
    }

    const streamGeminiModel = async (targetModel: string, firstChunkTimeoutMs: number) => {
      const thinkingConfig = getGeminiThinkingConfig(targetModel, speedMode);
      const deadlineAt = firstChunkTimeoutMs > 0 ? Date.now() + firstChunkTimeoutMs : 0;
      const withDeadline = async <T>(promise: Promise<T>): Promise<T> => {
        if (deadlineAt <= 0) return promise;
        const remaining = deadlineAt - Date.now();
        if (remaining <= 0) {
          throw new Error('STREAM_FIRST_CHUNK_TIMEOUT');
        }
        return Promise.race([
          promise,
          new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error('STREAM_FIRST_CHUNK_TIMEOUT')), remaining)
          ),
        ]);
      };

      const stream = await withDeadline(
        ai.models.generateContentStream({
          model: targetModel,
          contents: geminiContents,
          config: {
            ...(systemPrompt.trim() ? { systemInstruction: systemPrompt.trim() } : {}),
            temperature,
            maxOutputTokens: maxTokens,
            ...(thinkingConfig ? { thinkingConfig } : {}),
          },
        })
      );

      const iterator = stream[Symbol.asyncIterator]();
      let fullText = '';
      let tokensCount: number | undefined;
      let emittedAny = false;

      sendSse({ type: 'start', modelName: targetModel });

      while (!clientClosed) {
        const nextPromise = iterator.next();
        const step = !emittedAny ? await withDeadline(nextPromise) : await nextPromise;

        if (step.done) break;
        const chunk = step.value;
        const chunkText = chunk.text ?? '';
        if (chunk.usageMetadata?.candidatesTokenCount !== undefined) {
          tokensCount = chunk.usageMetadata.candidatesTokenCount;
        } else if (chunk.usageMetadata?.totalTokenCount !== undefined) {
          tokensCount = chunk.usageMetadata.totalTokenCount;
        }

        if (chunkText) {
          emittedAny = true;
          fullText += chunkText;
          sendSse({
            type: 'delta',
            text: chunkText,
            modelName: targetModel,
          });
        }
      }

      return { fullText: fullText.trim(), tokensCount, emittedAny };
    };

    try {
      let usedModel = modelCheck.model;
      const canFallback =
        usedModel === 'gemini-4-hydrogen' &&
        FREE_GEMINI_MODELS.has('gemini-3.1-flash-lite');
      const firstChunkBudget = canFallback ? (speedMode === 'fast' ? 3200 : 8500) : 0;

      let result: { fullText: string; tokensCount?: number; emittedAny: boolean };
      try {
        result = await streamGeminiModel(usedModel, firstChunkBudget);
      } catch (primaryErr) {
        const errMsg =
          primaryErr instanceof Error ? primaryErr.message : String(primaryErr);
        if (
          canFallback &&
          (errMsg === 'STREAM_FIRST_CHUNK_TIMEOUT' ||
            isTransientGoogleOverload(primaryErr))
        ) {
          usedModel = 'gemini-3.1-flash-lite';
          result = await streamGeminiModel(usedModel, 0);
        } else {
          throw primaryErr;
        }
      }

      if (clientClosed) {
        res.end();
        return;
      }

      if (!result.fullText) {
        sendSse({
          type: 'error',
          reason: 'upstream_error',
          message:
            'Онлайн-модель не вернула текстовый ответ. Попробуйте переформулировать запрос.',
        });
        res.end();
        return;
      }

      sendSse({
        type: 'done',
        text: result.fullText,
        tokensCount: result.tokensCount,
        latencyMs: Date.now() - startedAt,
        modelName: usedModel,
      });
      res.end();
      return;
    } catch (err) {
      const mapped = formatGeminiError(err);
      sendSse({
        type: 'error',
        reason: mapped.reason,
        message: mapped.message,
      });
      res.end();
      return;
    }
  }

  const parsedUrl = normalizeEndpointUrl(req.body?.endpointUrl);
  const apiKey = req.body?.apiKey;
  if (!parsedUrl) {
    sendSse({
      type: 'error',
      reason: 'not_configured',
      message:
        operatingMode === 'online'
          ? 'Онлайн-модель не настроена. Выберите встроенную модель или укажите URL API в «Настройках».'
          : 'Локальная офлайн-модель не настроена. Укажите URL локального сервера в «Настройках».',
    });
    res.end();
    return;
  }

  const targetPath =
    protocol === 'openai-compatible' ? '/v1/chat/completions' : '/v1/generate';
  const targetUrl = new URL(targetPath, parsedUrl.origin).toString();
  const startedAt = Date.now();
  const modelName =
    typeof req.body?.modelName === 'string' ? req.body.modelName : 'sota-transformer-7.0';

  const payload =
    protocol === 'openai-compatible'
      ? {
          model: modelName,
          temperature,
          max_tokens: maxTokens,
          stream: true,
          messages: [
            ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
            ...rawMessages,
          ],
        }
      : {
          model: modelName,
          system_prompt: systemPrompt,
          temperature,
          max_tokens: maxTokens,
          messages: rawMessages,
        };

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45000);
    const upstream = await fetch(targetUrl, {
      method: 'POST',
      headers: buildAuthHeaders(apiKey),
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!upstream.ok) {
      const errorText = await upstream.text().catch(() => '');
      sendSse({
        type: 'error',
        reason: 'upstream_error',
        message: `Ошибка сервера модели (HTTP ${upstream.status})${
          errorText ? `: ${errorText.slice(0, 180)}` : ''
        }`,
      });
      res.end();
      return;
    }

    sendSse({ type: 'start', modelName });

    if (protocol === 'openai-compatible' && upstream.body) {
      const reader = upstream.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let fullText = '';

      while (!clientClosed) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (!line.startsWith('data:')) continue;
          const payloadStr = line.slice(5).trim();
          if (payloadStr === '[DONE]') continue;
          try {
            const parsed = JSON.parse(payloadStr) as {
              choices?: Array<{ delta?: { content?: string } }>;
            };
            const piece = parsed.choices?.[0]?.delta?.content ?? '';
            if (piece) {
              fullText += piece;
              sendSse({ type: 'delta', text: piece, modelName });
            }
          } catch {
            // ignore partial SSE line
          }
        }
      }

      if (!fullText.trim()) {
        sendSse({
          type: 'error',
          reason: 'upstream_error',
          message: 'Модель не вернула потоковых текстовых фрагментов.',
        });
      } else {
        sendSse({
          type: 'done',
          text: fullText.trim(),
          latencyMs: Date.now() - startedAt,
          modelName,
        });
      }
      res.end();
      return;
    }

    const data = (await upstream.json()) as Record<string, unknown>;
    const text = typeof data.text === 'string' ? data.text.trim() : '';
    const tokensCount =
      typeof data.tokens_generated === 'number' ? data.tokens_generated : undefined;
    if (!text) {
      sendSse({
        type: 'error',
        reason: 'upstream_error',
        message: 'Сервер модели вернул пустой ответ.',
      });
    } else {
      sendSse({ type: 'delta', text, modelName });
      sendSse({
        type: 'done',
        text,
        tokensCount,
        latencyMs: Date.now() - startedAt,
        modelName,
      });
    }
    res.end();
  } catch (err) {
    sendSse({
      type: 'error',
      reason: 'unreachable',
      message:
        err instanceof Error && err.name === 'AbortError'
          ? 'Модель не успела ответить за 45 секунд.'
          : `Узел модели (${targetUrl}) не запущен или недоступен.`,
    });
    res.end();
  }
});

app.post('/api/image/probe', async (req, res) => {
  const parsedUrl = normalizeEndpointUrl(req.body?.endpointUrl);
  const protocol =
    req.body?.protocol === 'a1111-webui'
      ? 'a1111-webui'
      : req.body?.protocol === 'comfyui-api'
      ? 'comfyui-api'
      : req.body?.protocol === 'custom-rest'
      ? 'custom-rest'
      : 'sota-image-native';
  const apiKey = req.body?.apiKey;

  if (!parsedUrl) {
    return res.status(400).json({
      ok: false,
      status: 400,
      latencyMs: 0,
      message: 'Укажите URL локального или пользовательского сервера изображений (например, http://127.0.0.1:8015).',
    });
  }

  const probePath =
    protocol === 'a1111-webui'
      ? '/sdapi/v1/sd-models'
      : protocol === 'comfyui-api'
      ? '/system_stats'
      : '/health';
  const targetUrl = new URL(probePath, parsedUrl.origin).toString();
  const startedAt = Date.now();

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const upstream = await fetch(targetUrl, {
      method: 'GET',
      headers: buildAuthHeaders(apiKey),
      signal: controller.signal,
    });
    clearTimeout(timer);

    const latencyMs = Date.now() - startedAt;
    if (!upstream.ok) {
      return res.status(502).json({
        ok: false,
        status: upstream.status,
        latencyMs,
        message: `Сервер изображений ответил кодом HTTP ${upstream.status}.`,
      });
    }

    let serverInfo: Record<string, unknown> | undefined;
    try {
      const body = await upstream.json();
      serverInfo =
        body && typeof body === 'object' && !Array.isArray(body)
          ? (body as Record<string, unknown>)
          : { modelsCount: Array.isArray(body) ? body.length : 1 };
    } catch {
      serverInfo = undefined;
    }

    return res.json({
      ok: true,
      status: upstream.status,
      latencyMs,
      message: `Движок изображений доступен (${latencyMs} мс).`,
      serverInfo,
    });
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    return res.status(503).json({
      ok: false,
      status: 503,
      latencyMs,
      message:
        err instanceof Error && err.name === 'AbortError'
          ? 'Таймаут проверки сервера изображений (5 с).'
          : `Сервер изображений ${targetUrl} не отвечает. Запустите model_bridge/image_server.py (порт 8015) или локальный SD WebUI.`,
    });
  }
});

app.post('/api/image/generate', async (req, res) => {
  const parsedUrl = normalizeEndpointUrl(req.body?.endpointUrl);
  const protocol =
    req.body?.protocol === 'a1111-webui'
      ? 'a1111-webui'
      : req.body?.protocol === 'comfyui-api'
      ? 'comfyui-api'
      : req.body?.protocol === 'custom-rest'
      ? 'custom-rest'
      : 'sota-image-native';
  const apiKey = req.body?.apiKey;

  if (!parsedUrl) {
    return res.status(400).json({
      ok: false,
      reason: 'not_configured',
      message:
        'Движок изображений не подключён. Запустите локальный бесплатный сервер model_bridge/image_server.py (http://127.0.0.1:8015) или Automatic1111. Платные облачные сервисы без вашего разрешения не подключаются.',
    });
  }

  const targetPath =
    protocol === 'a1111-webui' ? '/sdapi/v1/txt2img' : '/v1/image/generate';
  const targetUrl = new URL(targetPath, parsedUrl.origin).toString();
  const startedAt = Date.now();
  const width = typeof req.body?.width === 'number' ? req.body.width : 1024;
  const height = typeof req.body?.height === 'number' ? req.body.height : 576;
  const steps = typeof req.body?.steps === 'number' ? req.body.steps : 4;
  const cfgScale = typeof req.body?.cfgScale === 'number' ? req.body.cfgScale : 1.5;
  const seed = typeof req.body?.seed === 'number' ? req.body.seed : 42;
  const modelName =
    typeof req.body?.modelName === 'string' && req.body.modelName.trim()
      ? req.body.modelName.trim()
      : 'stabilityai/sd-turbo';

  const bodyPayload =
    protocol === 'a1111-webui'
      ? {
          prompt: req.body?.prompt || '',
          negative_prompt: req.body?.negativePrompt || '',
          width,
          height,
          steps,
          cfg_scale: cfgScale,
          seed,
        }
      : {
          model: modelName,
          prompt: req.body?.prompt || '',
          negative_prompt: req.body?.negativePrompt || '',
          width,
          height,
          steps,
          cfg_scale: cfgScale,
          seed,
          quality: req.body?.quality || 'fast',
          style_preset: req.body?.stylePreset || 'photoreal',
          reference_image_data_url: req.body?.referenceImageDataUrl,
          watermark_enabled:
            typeof req.body?.watermarkEnabled === 'boolean'
              ? req.body.watermarkEnabled
              : true,
        };

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 90000);
    const upstream = await fetch(targetUrl, {
      method: 'POST',
      headers: buildAuthHeaders(apiKey),
      body: JSON.stringify(bodyPayload),
      signal: controller.signal,
    });
    clearTimeout(timer);

    const latencyMs = Date.now() - startedAt;
    if (!upstream.ok) {
      const errorText = await upstream.text().catch(() => '');
      return res.status(502).json({
        ok: false,
        reason: 'upstream_error',
        message: `Ошибка сервера изображений (HTTP ${upstream.status})${
          errorText ? `: ${errorText.slice(0, 180)}` : ''
        }`,
      });
    }

    const data = (await upstream.json()) as Record<string, unknown>;
    let imageUrl = '';
    if (typeof data.image_url === 'string') {
      imageUrl = data.image_url;
    } else if (typeof data.imageUrl === 'string') {
      imageUrl = data.imageUrl;
    } else if (Array.isArray(data.images) && typeof data.images[0] === 'string') {
      const first = data.images[0];
      imageUrl = first.startsWith('data:') ? first : `data:image/png;base64,${first}`;
    }

    if (!imageUrl) {
      return res.status(502).json({
        ok: false,
        reason: 'upstream_error',
        message: 'Сервер изображений не вернул изображение (image_url/images).',
      });
    }

    return res.json({
      ok: true,
      imageUrl,
      latencyMs,
      modelName,
      message: `Изображение создано за ${(latencyMs / 1000).toFixed(1)} с.`,
    });
  } catch (err) {
    return res.status(503).json({
      ok: false,
      reason: 'unreachable',
      message:
        err instanceof Error && err.name === 'AbortError'
          ? 'Превышен таймаут генерации изображения (90 с).'
          : `Сервер изображений (${targetUrl}) не запущен или недоступен. Запустите model_bridge/image_server.py.`,
    });
  }
});

app.post('/api/video/probe', async (req, res) => {
  const parsedUrl = normalizeEndpointUrl(req.body?.endpointUrl);
  const protocol =
    req.body?.protocol === 'comfyui-api'
      ? 'comfyui-api'
      : req.body?.protocol === 'custom-rest'
      ? 'custom-rest'
      : 'sota-video-native';
  const apiKey = req.body?.apiKey;

  if (!parsedUrl) {
    return res.status(400).json({
      ok: false,
      status: 400,
      latencyMs: 0,
      message: 'Укажите URL видео-сервера (например, http://127.0.0.1:8010).',
    });
  }

  const probePath = protocol === 'comfyui-api' ? '/system_stats' : '/health';
  const targetUrl = new URL(probePath, parsedUrl.origin).toString();
  const startedAt = Date.now();

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const upstream = await fetch(targetUrl, {
      method: 'GET',
      headers: buildAuthHeaders(apiKey),
      signal: controller.signal,
    });
    clearTimeout(timer);

    const latencyMs = Date.now() - startedAt;
    if (!upstream.ok) {
      return res.status(502).json({
        ok: false,
        status: upstream.status,
        latencyMs,
        message: `Видео-сервер ответил кодом HTTP ${upstream.status}.`,
      });
    }

    return res.json({
      ok: true,
      status: upstream.status,
      latencyMs,
      message: `Видеомодель доступна (${latencyMs} мс).`,
    });
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    return res.status(503).json({
      ok: false,
      status: 503,
      latencyMs,
      message:
        err instanceof Error && err.name === 'AbortError'
          ? 'Таймаут проверки видео-сервера (5 с).'
          : `Видео-сервер ${targetUrl} не отвечает. Запустите model_bridge/video_server.py или укажите облачный адрес.`,
    });
  }
});

app.post('/api/video/generate', async (req, res) => {
  const parsedUrl = normalizeEndpointUrl(req.body?.endpointUrl);
  const apiKey = req.body?.apiKey;

  if (!parsedUrl) {
    return res.status(400).json({
      ok: false,
      reason: 'not_configured',
      message:
        'Отдельная видеомодель не подключена. Укажите адрес видео-сервера в настройках — фиктивное видео не создавалось.',
    });
  }

  const targetUrl = new URL('/v1/video/generate', parsedUrl.origin).toString();
  const startedAt = Date.now();

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 120000);
    const upstream = await fetch(targetUrl, {
      method: 'POST',
      headers: buildAuthHeaders(apiKey),
      body: JSON.stringify({
        model: req.body?.modelName || 'sota-video-local',
        prompt: req.body?.prompt || '',
        negative_prompt: req.body?.negativePrompt || '',
        duration_sec: req.body?.durationSec ?? 5,
        fps: req.body?.fps ?? 24,
        aspect_ratio: req.body?.aspectRatio ?? '16:9',
        quality: req.body?.quality ?? 'hd-720p',
        format: req.body?.format ?? 'mp4',
        camera_motion: req.body?.cameraMotion ?? 'static',
        motion_intensity: req.body?.motionIntensity ?? 5,
        seed: req.body?.seed ?? 42,
        reference_frame_data_url: req.body?.referenceFrameDataUrl,
        watermark_enabled:
          typeof req.body?.watermarkEnabled === 'boolean' ? req.body.watermarkEnabled : true,
      }),
      signal: controller.signal,
    });
    clearTimeout(timer);

    const latencyMs = Date.now() - startedAt;
    if (!upstream.ok) {
      const errorText = await upstream.text().catch(() => '');
      return res.status(502).json({
        ok: false,
        reason: 'upstream_error',
        message: `Ошибка видео-сервера (HTTP ${upstream.status})${
          errorText ? `: ${errorText.slice(0, 180)}` : ''
        }`,
      });
    }

    const data = (await upstream.json()) as Record<string, unknown>;
    const videoUrl =
      typeof data.video_url === 'string'
        ? data.video_url
        : typeof data.videoUrl === 'string'
        ? data.videoUrl
        : '';

    if (!videoUrl) {
      return res.status(502).json({
        ok: false,
        reason: 'upstream_error',
        message: 'Видео-сервер не вернул ссылку video_url на сгенерированный ролик.',
      });
    }

    return res.json({
      ok: true,
      videoUrl,
      latencyMs,
      message: 'Видео успешно сгенерировано.',
    });
  } catch (err) {
    return res.status(503).json({
      ok: false,
      reason: 'unreachable',
      message:
        err instanceof Error && err.name === 'AbortError'
          ? 'Превышен таймаут генерации видео (120 с).'
          : `Видео-сервер (${targetUrl}) не запущен или недоступен.`,
    });
  }
});

app.post('/api/voice/probe', async (req, res) => {
  const parsedUrl = normalizeEndpointUrl(req.body?.endpointUrl);
  if (!parsedUrl) {
    return res.status(400).json({
      ok: false,
      status: 400,
      latencyMs: 0,
      message: 'Укажите URL голосового сервера (например, http://127.0.0.1:8020).',
    });
  }

  const targetUrl = new URL('/health', parsedUrl.origin).toString();
  const startedAt = Date.now();
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const upstream = await fetch(targetUrl, {
      method: 'GET',
      signal: controller.signal,
    });
    clearTimeout(timer);
    const latencyMs = Date.now() - startedAt;

    if (!upstream.ok) {
      return res.status(502).json({
        ok: false,
        status: upstream.status,
        latencyMs,
        message: `Голосовой сервер ответил кодом HTTP ${upstream.status}.`,
      });
    }

    let serverInfo: Record<string, unknown> | undefined;
    try {
      serverInfo = (await upstream.json()) as Record<string, unknown>;
    } catch {
      serverInfo = undefined;
    }

    return res.json({
      ok: true,
      status: upstream.status,
      latencyMs,
      message: `Офлайн-сервер речи доступен (${latencyMs} мс).`,
      serverInfo,
    });
  } catch (err) {
    const latencyMs = Date.now() - startedAt;
    return res.status(503).json({
      ok: false,
      status: 503,
      latencyMs,
      message:
        err instanceof Error && err.name === 'AbortError'
          ? 'Таймаут проверки голосового сервера (5 с).'
          : `Голосовой сервер ${targetUrl} не отвечает. Запустите model_bridge/voice_server.py.`,
    });
  }
});

app.post('/api/voice/stt', async (req, res) => {
  const parsedUrl = normalizeEndpointUrl(req.body?.endpointUrl);
  const audioBase64 = typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64 : '';
  const mimeType =
    typeof req.body?.mimeType === 'string' ? req.body.mimeType : 'audio/webm';
  const language = typeof req.body?.language === 'string' ? req.body.language : 'ru';

  if (!parsedUrl) {
    return res.status(400).json({
      ok: false,
      message: 'URL офлайн-сервера речи (Whisper/Vosk) не настроен в «Настройках».',
    });
  }
  if (!audioBase64) {
    return res.status(400).json({
      ok: false,
      message: 'Не переданы аудиоданные для распознавания.',
    });
  }

  try {
    const buffer = Buffer.from(audioBase64, 'base64');
    const ext = mimeType.includes('mp4')
      ? 'm4a'
      : mimeType.includes('ogg')
      ? 'ogg'
      : mimeType.includes('wav')
      ? 'wav'
      : 'webm';
    const form = new FormData();
    form.append('file', new Blob([buffer], { type: mimeType }), `speech.${ext}`);
    form.append('language', language);

    const targetUrl = new URL('/v1/audio/transcriptions', parsedUrl.origin).toString();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    const upstream = await fetch(targetUrl, {
      method: 'POST',
      body: form,
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!upstream.ok) {
      const errText = await upstream.text().catch(() => '');
      return res.status(502).json({
        ok: false,
        message: `Ошибка сервера распознавания (HTTP ${upstream.status})${
          errText ? `: ${errText.slice(0, 180)}` : ''
        }`,
      });
    }

    const data = (await upstream.json()) as { text?: string; language?: string };
    return res.json({
      ok: true,
      text: typeof data.text === 'string' ? data.text.trim() : '',
      language: data.language || language,
    });
  } catch (err) {
    return res.status(503).json({
      ok: false,
      message:
        err instanceof Error && err.name === 'AbortError'
          ? 'Сервер распознавания речи не успел ответить за 30 с.'
          : 'Локальный офлайн-сервер речи не запущен или недоступен.',
    });
  }
});

app.post('/api/voice/tts', async (req, res) => {
  const parsedUrl = normalizeEndpointUrl(req.body?.endpointUrl);
  const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
  const language = typeof req.body?.language === 'string' ? req.body.language : 'ru';
  const voice = typeof req.body?.voice === 'string' ? req.body.voice : 'ru-default';
  const rate = typeof req.body?.rate === 'number' ? req.body.rate : 1.0;

  if (!parsedUrl) {
    return res.status(400).json({
      ok: false,
      message: 'URL офлайн-сервера озвучивания не настроен.',
    });
  }
  if (!text) {
    return res.status(400).json({
      ok: false,
      message: 'Пустой текст для озвучивания.',
    });
  }

  try {
    const targetUrl = new URL('/v1/audio/speech', parsedUrl.origin).toString();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    const upstream = await fetch(targetUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, language, voice, rate }),
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!upstream.ok) {
      const errText = await upstream.text().catch(() => '');
      return res.status(502).json({
        ok: false,
        message: `Ошибка локального TTS-сервера (HTTP ${upstream.status})${
          errText ? `: ${errText.slice(0, 180)}` : ''
        }`,
      });
    }

    const arrBuf = await upstream.arrayBuffer();
    const audioBase64 = Buffer.from(arrBuf).toString('base64');
    const contentType = upstream.headers.get('content-type') || 'audio/wav';
    return res.json({
      ok: true,
      audioBase64,
      mimeType: contentType,
    });
  } catch (err) {
    return res.status(503).json({
      ok: false,
      message:
        err instanceof Error && err.name === 'AbortError'
          ? 'Локальный TTS-сервер не успел ответить за 30 с.'
          : 'Локальный TTS-сервер не запущен или недоступен.',
    });
  }
});

app.use('/api', (_req, res) => {
  res.status(404).json({
    ok: false,
    reason: 'upstream_error',
    message: 'Запрошенный API-маршрут не найден на сервере Sota AI 7.0.',
  });
});

app.use(
  (
    err: unknown,
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) => {
    if (req.path.startsWith('/api')) {
      const msg = err instanceof Error ? err.message : 'Внутренняя ошибка шлюза.';
      res.status(400).json({
        ok: false,
        reason: 'upstream_error',
        message: `Ошибка обработки запроса на сервере: ${msg}`,
      });
      return;
    }
    next(err);
  }
);

async function start() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Sota AI 7.0 server listening on http://0.0.0.0:${PORT}`);
  });
}

start();
