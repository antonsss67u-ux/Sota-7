import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ChatMessage,
  Conversation,
  ImageDraft,
  ImageModelConfig,
  LocalModelFileEntry,
  MemoryAllowedModes,
  MemoryCategory,
  MemoryConfig,
  MemoryEntry,
  OperatingMode,
  ResponseSpeedMode,
  TextDraft,
  TextGenerationDefaults,
  TransformerConfig,
  VideoDraft,
  VideoModelConfig,
  VoiceConfig,
  WatermarkConfig,
  WorkspaceTab,
} from '../types/sota';

const STORAGE_KEYS = {
  conversations: 'sota_ai_7_conversations_v1',
  activeConversationId: 'sota_ai_7_active_conv_v1',
  textDrafts: 'sota_ai_7_text_drafts_v1',
  imageDrafts: 'sota_ai_7_image_drafts_v1',
  videoDrafts: 'sota_ai_7_video_drafts_v1',
  transformerConfig: 'sota_ai_7_transformer_cfg_v1',
  imageModelConfig: 'sota_ai_7_image_model_cfg_v1',
  videoModelConfig: 'sota_ai_7_video_model_cfg_v1',
  textDefaults: 'sota_ai_7_text_defaults_v1',
  localModelFiles: 'sota_ai_7_local_files_v1',
  voiceConfig: 'sota_ai_7_voice_cfg_v1',
  memoryEntries: 'sota_ai_7_memory_entries_v1',
  memoryConfig: 'sota_ai_7_memory_cfg_v1',
  watermarkConfig: 'sota_ai_7_watermark_cfg_v1',
};

const DEFAULT_TEXT_DEFAULTS: TextGenerationDefaults = {
  defaultLanguage: 'auto',
  defaultStyle: 'detailed',
  defaultTemperature: 0.7,
  defaultMaxTokens: 768,
  defaultSystemPrompt:
    'Ты — Sota AI 7.0, персональный ассистент. Помни контекст разговора и давай точные, связные ответы.',
};

const DEFAULT_TRANSFORMER_CONFIG: TransformerConfig = {
  operatingMode: 'online',
  speedMode: 'fast',
  selectedProfile: 'sota-online-gemini',
  modelName: 'sota-transformer-7.0',
  endpointUrl: 'http://127.0.0.1:8000',
  protocol: 'sota-native',
  onlineModelName: 'gemini-4-hydrogen',
  onlineEndpointUrl: '',
  onlineProtocol: 'gemini-server',
  checkpointPath: 'checkpoints/sota_7_latest.pt',
  tokenizerType: 'BPE (Byte-Level)',
  vocabSize: 32000,
  contextLength: 2048,
  dModel: 768,
  numLayers: 12,
  numHeads: 12,
  dFf: 2048,
  dropout: 0.0,
  precision: 'bf16',
  tieWeights: true,
  useRoPE: true,
  useSwiGLU: true,
  connectionState: 'not_configured',
  onlineConnectionState: 'checking',
  lastCheckedAt: null,
  lastProbeMessage: null,
  onlineLastProbeMessage: null,
  lastLatencyMs: null,
};

const DEFAULT_IMAGE_MODEL_CONFIG: ImageModelConfig = {
  modelName: 'stabilityai/sd-turbo',
  endpointUrl: 'http://127.0.0.1:8015',
  onlineEndpointUrl: '',
  protocol: 'sota-image-native',
  defaultQuality: 'fast',
  defaultResolution: '1024x576',
  connectionState: 'not_configured',
  lastCheckedAt: null,
  lastProbeMessage: null,
  lastLatencyMs: null,
};

const DEFAULT_VIDEO_MODEL_CONFIG: VideoModelConfig = {
  modelName: 'sota-video-local',
  endpointUrl: '',
  onlineEndpointUrl: '',
  protocol: 'sota-video-native',
  defaultQuality: 'hd-720p',
  defaultFormat: 'mp4',
  defaultAspectRatio: '16:9',
  defaultDurationSec: 5,
  defaultFps: 24,
  connectionState: 'not_configured',
  lastCheckedAt: null,
  lastProbeMessage: null,
  lastLatencyMs: null,
};

const DEFAULT_VOICE_CONFIG: VoiceConfig = {
  sttEngine: 'browser-speech',
  ttsEngine: 'browser-synthesis',
  language: 'ru-RU',
  selectedVoiceURI: '',
  speechRate: 1.0,
  speechPitch: 1.0,
  autoSpeakReplies: true,
  autoSendAfterSpeech: false,
  voiceServerUrl: 'http://127.0.0.1:8020',
  localTtsVoice: 'ru-default',
  voiceServerState: 'not_configured',
  voiceServerMessage: null,
};

const DEFAULT_MEMORY_CONFIG: MemoryConfig = {
  rememberCurrentConversation: true,
  maxContextTurns: 20,
  useLongTermMemory: true,
  suggestMemorySave: true,
  allowInOfflineMode: true,
  allowInOnlineMode: false,
};

const DEFAULT_WATERMARK_CONFIG: WatermarkConfig = {
  enabled: true,
  imageCorner: 'bottom-right',
  opacity: 0.88,
};

function createEmptyConversation(
  title = 'Новый диалог',
  defaults: TextGenerationDefaults = DEFAULT_TEXT_DEFAULTS
): Conversation {
  const now = new Date().toISOString();
  return {
    id: crypto.randomUUID(),
    title,
    createdAt: now,
    updatedAt: now,
    pinned: false,
    systemPrompt: defaults.defaultSystemPrompt,
    responseLanguage: defaults.defaultLanguage,
    responseStyle: defaults.defaultStyle,
    temperature: defaults.defaultTemperature,
    maxTokens: defaults.defaultMaxTokens,
    messages: [],
  };
}

function normalizeConversation(raw: Conversation): Conversation {
  const rawMessages = Array.isArray(raw.messages) ? raw.messages : [];
  const sanitizedMessages: ChatMessage[] = rawMessages
    .filter(
      (m): m is ChatMessage =>
        Boolean(m) &&
        typeof m === 'object' &&
        typeof m.content === 'string' &&
        (m.role === 'user' || m.role === 'assistant' || m.role === 'system-notice')
    )
    .map((m) => ({
      ...m,
      id: typeof m.id === 'string' && m.id ? m.id : crypto.randomUUID(),
      createdAt:
        typeof m.createdAt === 'string' && !Number.isNaN(Date.parse(m.createdAt))
          ? m.createdAt
          : new Date().toISOString(),
      status:
        m.status === 'completed' || m.status === 'unconnected' || m.status === 'error'
          ? m.status
          : 'completed',
    }));

  return {
    ...raw,
    id: typeof raw.id === 'string' && raw.id ? raw.id : crypto.randomUUID(),
    title: typeof raw.title === 'string' && raw.title.trim() ? raw.title : 'Новый диалог',
    systemPrompt:
      typeof raw.systemPrompt === 'string'
        ? raw.systemPrompt
        : DEFAULT_TEXT_DEFAULTS.defaultSystemPrompt,
    responseLanguage: raw.responseLanguage ?? 'auto',
    responseStyle: raw.responseStyle ?? 'detailed',
    temperature:
      typeof raw.temperature === 'number' && Number.isFinite(raw.temperature)
        ? raw.temperature
        : DEFAULT_TEXT_DEFAULTS.defaultTemperature,
    maxTokens:
      typeof raw.maxTokens === 'number' && Number.isFinite(raw.maxTokens)
        ? raw.maxTokens
        : DEFAULT_TEXT_DEFAULTS.defaultMaxTokens,
    messages: sanitizedMessages,
  };
}

function safeLoad<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function useSotaStore() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('chat');

  const [onlineApiKey, setOnlineApiKey] = useState<string>('');
  const [onlineImageApiKey, setOnlineImageApiKey] = useState<string>('');
  const [onlineVideoApiKey, setOnlineVideoApiKey] = useState<string>('');

  const [textDefaults, setTextDefaults] = useState<TextGenerationDefaults>(() => ({
    ...DEFAULT_TEXT_DEFAULTS,
    ...safeLoad<Partial<TextGenerationDefaults>>(STORAGE_KEYS.textDefaults, {}),
  }));

  const [conversations, setConversations] = useState<Conversation[]>(() => {
    const stored = safeLoad<Conversation[]>(STORAGE_KEYS.conversations, []);
    if (stored.length > 0) return stored.map(normalizeConversation);
    return [createEmptyConversation('Новый диалог')];
  });

  const [activeConversationId, setActiveConversationId] = useState<string>(() => {
    const storedId = localStorage.getItem(STORAGE_KEYS.activeConversationId);
    if (storedId) return storedId;
    return '';
  });

  const [textDrafts, setTextDrafts] = useState<TextDraft[]>(() =>
    safeLoad<TextDraft[]>(STORAGE_KEYS.textDrafts, [])
  );

  const [imageDrafts, setImageDrafts] = useState<ImageDraft[]>(() =>
    safeLoad<ImageDraft[]>(STORAGE_KEYS.imageDrafts, [])
  );

  const [videoDrafts, setVideoDrafts] = useState<VideoDraft[]>(() =>
    safeLoad<VideoDraft[]>(STORAGE_KEYS.videoDrafts, [])
  );

  const [transformerConfig, setTransformerConfig] = useState<TransformerConfig>(() => {
    const stored = safeLoad<Partial<TransformerConfig>>(
      STORAGE_KEYS.transformerConfig,
      {}
    );
    const merged: TransformerConfig = {
      ...DEFAULT_TRANSFORMER_CONFIG,
      ...stored,
    };

    // Migrate unconfigured v1 storage so Online mode uses built-in gemini-4-hydrogen
    if (!stored.onlineEndpointUrl && !stored.onlineModelName) {
      merged.onlineProtocol = 'gemini-server';
      merged.onlineModelName = 'gemini-4-hydrogen';
    }
    if (!stored.endpointUrl) {
      merged.endpointUrl = 'http://127.0.0.1:8000';
    }
    if (
      stored.operatingMode === 'offline' &&
      !stored.endpointUrl &&
      stored.connectionState === 'not_configured' &&
      !stored.onlineEndpointUrl
    ) {
      merged.operatingMode = 'online';
      merged.selectedProfile = 'sota-online-gemini';
    }
    if (!stored.speedMode) {
      merged.speedMode = 'fast';
    }

    return merged;
  });

  const [imageModelConfig, setImageModelConfig] = useState<ImageModelConfig>(() => ({
    ...DEFAULT_IMAGE_MODEL_CONFIG,
    ...safeLoad<Partial<ImageModelConfig>>(STORAGE_KEYS.imageModelConfig, {}),
  }));

  const [videoModelConfig, setVideoModelConfig] = useState<VideoModelConfig>(() => ({
    ...DEFAULT_VIDEO_MODEL_CONFIG,
    ...safeLoad<Partial<VideoModelConfig>>(STORAGE_KEYS.videoModelConfig, {}),
  }));

  const [localModelFiles, setLocalModelFiles] = useState<LocalModelFileEntry[]>(() =>
    safeLoad<LocalModelFileEntry[]>(STORAGE_KEYS.localModelFiles, [])
  );

  const [voiceConfig, setVoiceConfig] = useState<VoiceConfig>(() => ({
    ...DEFAULT_VOICE_CONFIG,
    ...safeLoad<Partial<VoiceConfig>>(STORAGE_KEYS.voiceConfig, {}),
  }));

  const [memoryEntries, setMemoryEntries] = useState<MemoryEntry[]>(() =>
    safeLoad<MemoryEntry[]>(STORAGE_KEYS.memoryEntries, [])
  );

  const [memoryConfig, setMemoryConfig] = useState<MemoryConfig>(() => ({
    ...DEFAULT_MEMORY_CONFIG,
    ...safeLoad<Partial<MemoryConfig>>(STORAGE_KEYS.memoryConfig, {}),
  }));

  const [watermarkConfig, setWatermarkConfig] = useState<WatermarkConfig>(() => ({
    ...DEFAULT_WATERMARK_CONFIG,
    ...safeLoad<Partial<WatermarkConfig>>(STORAGE_KEYS.watermarkConfig, {}),
  }));

  const resolvedActiveId =
    conversations.find((c) => c.id === activeConversationId)?.id ?? conversations[0]?.id ?? '';

  const activeConversation =
    conversations.find((c) => c.id === resolvedActiveId) ?? null;

  const saveConversationsTimerRef = useRef<number | null>(null);
  useEffect(() => {
    if (saveConversationsTimerRef.current !== null) {
      window.clearTimeout(saveConversationsTimerRef.current);
    }
    saveConversationsTimerRef.current = window.setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEYS.conversations, JSON.stringify(conversations));
      } catch {
        // ignore
      }
      saveConversationsTimerRef.current = null;
    }, 280);
    return () => {
      if (saveConversationsTimerRef.current !== null) {
        window.clearTimeout(saveConversationsTimerRef.current);
      }
    };
  }, [conversations]);

  useEffect(() => {
    if (resolvedActiveId) {
      localStorage.setItem(STORAGE_KEYS.activeConversationId, resolvedActiveId);
    }
  }, [resolvedActiveId]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.textDrafts, JSON.stringify(textDrafts));
    } catch {
      // ignore
    }
  }, [textDrafts]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.imageDrafts, JSON.stringify(imageDrafts));
    } catch {
      // ignore
    }
  }, [imageDrafts]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.videoDrafts, JSON.stringify(videoDrafts));
    } catch {
      // ignore
    }
  }, [videoDrafts]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEYS.transformerConfig,
        JSON.stringify(transformerConfig)
      );
    } catch {
      // ignore
    }
  }, [transformerConfig]);

  // Verify built-in online model readiness cleanly on startup
  useEffect(() => {
    if (transformerConfig.onlineProtocol !== 'gemini-server') return;
    let cancelled = false;
    const checkOnline = async () => {
      try {
        const res = await fetch('/api/model/probe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            protocol: 'gemini-server',
            modelName: transformerConfig.onlineModelName || 'gemini-4-hydrogen',
          }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          message?: string;
          latencyMs?: number;
        };
        if (cancelled) return;
        setTransformerConfig((prev) => ({
          ...prev,
          onlineConnectionState: data.ok ? 'connected' : 'not_configured',
          onlineLastProbeMessage: data.message ?? null,
          lastCheckedAt: new Date().toISOString(),
          lastLatencyMs: typeof data.latencyMs === 'number' ? data.latencyMs : prev.lastLatencyMs,
        }));
      } catch {
        if (cancelled) return;
        setTransformerConfig((prev) => ({
          ...prev,
          onlineConnectionState: 'unreachable',
          onlineLastProbeMessage: 'Не удалось связаться со шлюзом приложения.',
        }));
      }
    };
    void checkOnline();
    return () => {
      cancelled = true;
    };
  }, [transformerConfig.onlineProtocol, transformerConfig.onlineModelName]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEYS.imageModelConfig,
        JSON.stringify(imageModelConfig)
      );
    } catch {
      // ignore
    }
  }, [imageModelConfig]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEYS.videoModelConfig,
        JSON.stringify(videoModelConfig)
      );
    } catch {
      // ignore
    }
  }, [videoModelConfig]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.textDefaults, JSON.stringify(textDefaults));
    } catch {
      // ignore
    }
  }, [textDefaults]);

  useEffect(() => {
    try {
      localStorage.setItem(
        STORAGE_KEYS.localModelFiles,
        JSON.stringify(localModelFiles)
      );
    } catch {
      // ignore
    }
  }, [localModelFiles]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.voiceConfig, JSON.stringify(voiceConfig));
    } catch {
      // ignore
    }
  }, [voiceConfig]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.memoryEntries, JSON.stringify(memoryEntries));
    } catch {
      // ignore
    }
  }, [memoryEntries]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.memoryConfig, JSON.stringify(memoryConfig));
    } catch {
      // ignore
    }
  }, [memoryConfig]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.watermarkConfig, JSON.stringify(watermarkConfig));
    } catch {
      // ignore
    }
  }, [watermarkConfig]);

  const createConversation = useCallback(
    (initialTitle?: string) => {
      const conv = createEmptyConversation(initialTitle || 'Новый диалог', textDefaults);
      setConversations((prev) => [conv, ...prev]);
      setActiveConversationId(conv.id);
      setActiveTab('chat');
      return conv;
    },
    [textDefaults]
  );

  const selectConversation = useCallback((id: string) => {
    setActiveConversationId(id);
    setActiveTab('chat');
  }, []);

  const renameConversation = useCallback((id: string, title: string) => {
    const clean = title.trim();
    if (!clean) return;
    setConversations((prev) =>
      prev.map((c) =>
        c.id === id ? { ...c, title: clean, updatedAt: new Date().toISOString() } : c
      )
    );
  }, []);

  const togglePinConversation = useCallback((id: string) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === id ? { ...c, pinned: !c.pinned } : c))
    );
  }, []);

  const deleteConversation = useCallback(
    (id: string) => {
      setConversations((prev) => {
        const next = prev.filter((c) => c.id !== id);
        if (next.length === 0) {
          const fresh = createEmptyConversation('Новый диалог', textDefaults);
          setActiveConversationId(fresh.id);
          return [fresh];
        }
        return next;
      });
    },
    [textDefaults]
  );

  const clearAllConversations = useCallback(() => {
    const fresh = createEmptyConversation('Новый диалог', textDefaults);
    setConversations([fresh]);
    setActiveConversationId(fresh.id);
  }, [textDefaults]);

  const updateConversationSettings = useCallback(
    (
      id: string,
      patch: Partial<
        Pick<
          Conversation,
          'systemPrompt' | 'responseLanguage' | 'responseStyle' | 'temperature' | 'maxTokens'
        >
      >
    ) => {
      setConversations((prev) =>
        prev.map((c) =>
          c.id === id ? { ...c, ...patch, updatedAt: new Date().toISOString() } : c
        )
      );
    },
    []
  );

  const updateTextDefaults = useCallback(
    (patch: Partial<TextGenerationDefaults>) => {
      setTextDefaults((prev) => {
        const next = { ...prev, ...patch };
        if (resolvedActiveId) {
          setConversations((convs) =>
            convs.map((c) =>
              c.id === resolvedActiveId
                ? {
                    ...c,
                    systemPrompt: next.defaultSystemPrompt,
                    responseLanguage: next.defaultLanguage,
                    responseStyle: next.defaultStyle,
                    temperature: next.defaultTemperature,
                    maxTokens: next.defaultMaxTokens,
                    updatedAt: new Date().toISOString(),
                  }
                : c
            )
          );
        }
        return next;
      });
    },
    [resolvedActiveId]
  );

  const appendMessage = useCallback((conversationId: string, message: ChatMessage) => {
    setConversations((prev) =>
      prev.map((c) => {
        if (c.id !== conversationId) return c;
        const shouldAutoTitle =
          c.messages.length === 0 &&
          message.role === 'user' &&
          (c.title === 'Новый диалог' || !c.title);
        const derivedTitle = shouldAutoTitle
          ? message.content.trim().slice(0, 44) + (message.content.trim().length > 44 ? '…' : '')
          : c.title;
        return {
          ...c,
          title: derivedTitle,
          updatedAt: new Date().toISOString(),
          messages: [...c.messages, message],
        };
      })
    );
  }, []);

  const deleteMessage = useCallback((conversationId: string, messageId: string) => {
    setConversations((prev) =>
      prev.map((c) => {
        if (c.id !== conversationId) return c;
        return {
          ...c,
          updatedAt: new Date().toISOString(),
          messages: c.messages.filter((m) => m.id !== messageId),
        };
      })
    );
  }, []);

  const replaceMessage = useCallback(
    (conversationId: string, messageId: string, replacement: ChatMessage) => {
      setConversations((prev) =>
        prev.map((c) => {
          if (c.id !== conversationId) return c;
          return {
            ...c,
            updatedAt: new Date().toISOString(),
            messages: c.messages.map((m) => (m.id === messageId ? replacement : m)),
          };
        })
      );
    },
    []
  );

  const updateMessage = useCallback(
    (conversationId: string, messageId: string, patch: Partial<ChatMessage>) => {
      setConversations((prev) =>
        prev.map((c) => {
          if (c.id !== conversationId) return c;
          return {
            ...c,
            updatedAt: new Date().toISOString(),
            messages: c.messages.map((m) =>
              m.id === messageId ? { ...m, ...patch } : m
            ),
          };
        })
      );
    },
    []
  );

  const clearConversationMessages = useCallback((conversationId: string) => {
    setConversations((prev) =>
      prev.map((c) =>
        c.id === conversationId
          ? { ...c, updatedAt: new Date().toISOString(), messages: [] }
          : c
      )
    );
  }, []);

  const setOperatingMode = useCallback((mode: OperatingMode) => {
    setTransformerConfig((prev) => ({ ...prev, operatingMode: mode }));
  }, []);

  const setSpeedMode = useCallback((speedMode: ResponseSpeedMode) => {
    setTransformerConfig((prev) => ({ ...prev, speedMode }));
  }, []);

  const updateTransformerConfig = useCallback((patch: Partial<TransformerConfig>) => {
    setTransformerConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const resetTransformerConfig = useCallback(() => {
    setTransformerConfig(DEFAULT_TRANSFORMER_CONFIG);
    setOnlineApiKey('');
  }, []);

  const updateImageModelConfig = useCallback((patch: Partial<ImageModelConfig>) => {
    setImageModelConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const updateVideoModelConfig = useCallback((patch: Partial<VideoModelConfig>) => {
    setVideoModelConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const addLocalModelFile = useCallback((entry: LocalModelFileEntry) => {
    setLocalModelFiles((prev) => {
      const deactivated = entry.isActive
        ? prev.map((f) => ({ ...f, isActive: false }))
        : prev;
      return [entry, ...deactivated];
    });
  }, []);

  const setActiveLocalModelFile = useCallback((id: string) => {
    setLocalModelFiles((prev) => {
      const target = prev.find((f) => f.id === id);
      if (target && target.kind === 'weights') {
        setTransformerConfig((cfg) => ({
          ...cfg,
          checkpointPath: target.fileName,
        }));
      }
      return prev.map((f) => ({ ...f, isActive: f.id === id }));
    });
  }, []);

  const removeLocalModelFile = useCallback((id: string) => {
    setLocalModelFiles((prev) => prev.filter((f) => f.id !== id));
  }, []);

  const addTextDraft = useCallback((draft: TextDraft) => {
    setTextDrafts((prev) => [draft, ...prev]);
  }, []);

  const deleteTextDraft = useCallback((id: string) => {
    setTextDrafts((prev) => prev.filter((d) => d.id !== id));
  }, []);

  const addImageDraft = useCallback((draft: ImageDraft) => {
    setImageDrafts((prev) => [draft, ...prev]);
  }, []);

  const deleteImageDraft = useCallback((id: string) => {
    setImageDrafts((prev) => prev.filter((d) => d.id !== id));
  }, []);

  const addVideoDraft = useCallback((draft: VideoDraft) => {
    setVideoDrafts((prev) => [draft, ...prev]);
  }, []);

  const deleteVideoDraft = useCallback((id: string) => {
    setVideoDrafts((prev) => prev.filter((d) => d.id !== id));
  }, []);

  const updateVoiceConfig = useCallback((patch: Partial<VoiceConfig>) => {
    setVoiceConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const addMemoryEntry = useCallback(
    (payload: {
      content: string;
      category: MemoryCategory;
      allowedModes: MemoryAllowedModes;
      sourceConversationId?: string;
      sourceConversationTitle?: string;
    }) => {
      const clean = payload.content.trim();
      if (!clean) return;
      const now = new Date().toISOString();
      const entry: MemoryEntry = {
        id: crypto.randomUUID(),
        content: clean,
        category: payload.category,
        enabled: true,
        allowedModes: payload.allowedModes,
        sourceConversationId: payload.sourceConversationId,
        sourceConversationTitle: payload.sourceConversationTitle,
        consentedAt: now,
        updatedAt: now,
      };
      setMemoryEntries((prev) => [entry, ...prev]);
    },
    []
  );

  const updateMemoryEntry = useCallback(
    (
      id: string,
      patch: Partial<Pick<MemoryEntry, 'content' | 'category' | 'enabled' | 'allowedModes'>>
    ) => {
      setMemoryEntries((prev) =>
        prev.map((m) =>
          m.id === id ? { ...m, ...patch, updatedAt: new Date().toISOString() } : m
        )
      );
    },
    []
  );

  const toggleMemoryEntry = useCallback((id: string) => {
    setMemoryEntries((prev) =>
      prev.map((m) =>
        m.id === id
          ? { ...m, enabled: !m.enabled, updatedAt: new Date().toISOString() }
          : m
      )
    );
  }, []);

  const deleteMemoryEntry = useCallback((id: string) => {
    setMemoryEntries((prev) => prev.filter((m) => m.id !== id));
  }, []);

  const clearAllMemory = useCallback(() => {
    setMemoryEntries([]);
  }, []);

  const updateMemoryConfig = useCallback((patch: Partial<MemoryConfig>) => {
    setMemoryConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const updateWatermarkConfig = useCallback((patch: Partial<WatermarkConfig>) => {
    setWatermarkConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  return {
    activeTab,
    setActiveTab,
    conversations,
    activeConversation,
    resolvedActiveId,
    createConversation,
    selectConversation,
    renameConversation,
    togglePinConversation,
    deleteConversation,
    clearAllConversations,
    updateConversationSettings,
    textDefaults,
    updateTextDefaults,
    appendMessage,
    deleteMessage,
    replaceMessage,
    updateMessage,
    clearConversationMessages,
    textDrafts,
    addTextDraft,
    deleteTextDraft,
    imageDrafts,
    addImageDraft,
    deleteImageDraft,
    videoDrafts,
    addVideoDraft,
    deleteVideoDraft,
    transformerConfig,
    setOperatingMode,
    setSpeedMode,
    updateTransformerConfig,
    resetTransformerConfig,
    onlineApiKey,
    setOnlineApiKey,
    imageModelConfig,
    updateImageModelConfig,
    onlineImageApiKey,
    setOnlineImageApiKey,
    videoModelConfig,
    updateVideoModelConfig,
    onlineVideoApiKey,
    setOnlineVideoApiKey,
    localModelFiles,
    addLocalModelFile,
    setActiveLocalModelFile,
    removeLocalModelFile,
    voiceConfig,
    updateVoiceConfig,
    memoryEntries,
    memoryConfig,
    addMemoryEntry,
    updateMemoryEntry,
    toggleMemoryEntry,
    deleteMemoryEntry,
    clearAllMemory,
    updateMemoryConfig,
    watermarkConfig,
    updateWatermarkConfig,
  };
}
