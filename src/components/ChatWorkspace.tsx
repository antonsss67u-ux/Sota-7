import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  ArrowUp,
  AudioLines,
  BookmarkPlus,
  Brain,
  Check,
  Copy,
  Cpu,
  Download,
  Globe,
  Mic,
  MicOff,
  Paperclip,
  RotateCcw,
  SlidersHorizontal,
  Square,
  Trash2,
  User,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import {
  buildSmartSystemPrompt,
  estimateTokens,
  fitMessagesToContextWindow,
} from '../modules/transformerEngine';
import { streamToCustomTransformer } from '../services/modelClient';
import {
  getSpeechRecognitionCtor,
  isMediaRecorderSupported,
  mapResponseLangToBcp47,
  mapSpeechErrorToRussian,
  pickSupportedAudioMimeType,
  speakReply,
  stopAllSpeechPlayback,
  transcribeAudioViaServer,
} from '../services/voiceEngine';
import type {
  ChatMessage,
  Conversation,
  MemoryAllowedModes,
  MemoryCategory,
  MemoryConfig,
  MemoryEntry,
  PendingMemoryCandidate,
  ResponseLanguage,
  ResponseSpeedMode,
  ResponseStyle,
  TransformerConfig,
  VoiceConfig,
  VoiceMicState,
} from '../types/sota';
import {
  detectMemoryCandidate,
  formatMemoriesForPrompt,
  getActiveMemoriesForMode,
  MEMORY_CATEGORY_LABELS,
} from '../utils/memoryDetector';
import { SotaButton } from './SotaButton';
import { SotaCapsuleLogo } from './SotaCapsuleLogo';
import { VoicePanel } from './VoicePanel';

interface ChatWorkspaceProps {
  conversation: Conversation | null;
  conversations: Conversation[];
  transformerConfig: TransformerConfig;
  onlineApiKey: string;
  onSelectConversation: (id: string) => void;
  onAppendMessage: (conversationId: string, message: ChatMessage) => void;
  onDeleteMessage: (conversationId: string, messageId: string) => void;
  onReplaceMessage: (
    conversationId: string,
    messageId: string,
    replacement: ChatMessage
  ) => void;
  onUpdateMessage: (
    conversationId: string,
    messageId: string,
    patch: Partial<ChatMessage>
  ) => void;
  onClearMessages: (conversationId: string) => void;
  onUpdateSettings: (
    id: string,
    patch: Partial<
      Pick<
        Conversation,
        'systemPrompt' | 'responseLanguage' | 'responseStyle' | 'temperature' | 'maxTokens'
      >
    >
  ) => void;
  onOpenTransformerTab: () => void;
  onOpenTextsTab: () => void;
  onOpenImagesTab: () => void;
  onOpenVideoTab: () => void;
  onOpenMemoryTab: () => void;
  onSwitchToOnline: () => void;
  onSetSpeedMode: (mode: ResponseSpeedMode) => void;
  memoryEntries: MemoryEntry[];
  memoryConfig: MemoryConfig;
  onAddMemoryEntry: (payload: {
    content: string;
    category: MemoryCategory;
    allowedModes: MemoryAllowedModes;
    sourceConversationId?: string;
    sourceConversationTitle?: string;
  }) => void;
  voiceConfig: VoiceConfig;
  onUpdateVoiceConfig: (patch: Partial<VoiceConfig>) => void;
}

const LANGUAGE_LABELS: Record<ResponseLanguage, string> = {
  auto: 'Автоопределение',
  ru: 'Русский',
  en: 'English',
  de: 'Deutsch',
  es: 'Español',
  fr: 'Français',
  zh: '中文',
};

const STYLE_LABELS: Record<ResponseStyle, string> = {
  detailed: 'Подробный и связный',
  balanced: 'Сбалансированный',
  concise: 'Краткий',
};

const STARTER_PROMPTS = [
  {
    title: 'Многоязычный разбор',
    prompt:
      'Объясни подробно на русском и английском, как механизм внимания Self-Attention сохраняет контекст длинного диалога.',
  },
  {
    title: 'Подготовка корпуса',
    prompt:
      'Составь пошаговый план сбора и очистки текстов для обучения моей модели Sota Transformer с нуля.',
  },
  {
    title: 'Контекст проекта',
    prompt:
      'Я разрабатываю собственного ИИ-помощника. Запомни цель и предложи структуру модулей для инференса.',
  },
];

export const ChatWorkspace: React.FC<ChatWorkspaceProps> = ({
  conversation,
  conversations,
  transformerConfig,
  onlineApiKey,
  onSelectConversation,
  onAppendMessage,
  onDeleteMessage,
  onReplaceMessage,
  onUpdateMessage,
  onClearMessages,
  onUpdateSettings,
  onOpenTransformerTab,
  onOpenTextsTab,
  onOpenImagesTab,
  onOpenVideoTab,
  onOpenMemoryTab,
  onSwitchToOnline,
  onSetSpeedMode,
  memoryEntries,
  memoryConfig,
  onAddMemoryEntry,
  voiceConfig,
  onUpdateVoiceConfig,
}) => {
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [showParams, setShowParams] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [attachment, setAttachment] = useState<{ name: string; content: string } | null>(
    null
  );
  const [pendingMemoryCandidate, setPendingMemoryCandidate] =
    useState<PendingMemoryCandidate | null>(null);

  // Voice state
  const [voiceModeOpen, setVoiceModeOpen] = useState(false);
  const [micState, setMicState] = useState<VoiceMicState>('idle');
  const [micError, setMicError] = useState<string | null>(null);
  const [micLevel, setMicLevel] = useState(0);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const streamAbortRef = useRef<AbortController | null>(null);
  const recognitionRef = useRef<{ stop: () => void; abort: () => void } | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const handleSendRef = useRef<(customText?: string) => Promise<void>>(async () => {});

  const cleanupVoiceCapture = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    mediaRecorderRef.current = null;
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setMicLevel(0);
    setInterimTranscript('');
  }, []);

  useEffect(() => {
    return () => {
      streamAbortRef.current?.abort();
      cleanupVoiceCapture();
      stopAllSpeechPlayback();
    };
  }, [cleanupVoiceCapture]);

  const lastMessageContentLen =
    conversation?.messages[conversation.messages.length - 1]?.content.length ?? 0;

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({
      behavior: isSending ? 'auto' : 'smooth',
    });
  }, [conversation?.messages.length, lastMessageContentLen, isSending]);

  const memoryContextText = useMemo(
    () =>
      formatMemoriesForPrompt(
        memoryEntries,
        memoryConfig,
        transformerConfig.operatingMode
      ),
    [memoryEntries, memoryConfig, transformerConfig.operatingMode]
  );

  const activeMemoryCount = useMemo(
    () =>
      getActiveMemoriesForMode(
        memoryEntries,
        memoryConfig,
        transformerConfig.operatingMode
      ).length,
    [memoryEntries, memoryConfig, transformerConfig.operatingMode]
  );

  const resumableDialogs = useMemo(() => {
    if (!conversation) return [];
    return conversations
      .filter((c) => c.id !== conversation.id && c.messages.length > 0)
      .sort(
        (a, b) =>
          new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
      )
      .slice(0, 3);
  }, [conversations, conversation]);

  const contextStats = useMemo(() => {
    if (!conversation) {
      return { keptCount: 0, usedInputTokens: 0, droppedCount: 0 };
    }
    const composedPrompt = buildSmartSystemPrompt(
      conversation.systemPrompt,
      conversation.responseLanguage,
      conversation.responseStyle,
      memoryContextText
    );
    const fit = fitMessagesToContextWindow(
      conversation.messages,
      composedPrompt,
      transformerConfig.contextLength,
      conversation.maxTokens,
      memoryConfig.rememberCurrentConversation,
      memoryConfig.maxContextTurns
    );
    return {
      keptCount: fit.trimmedMessages.length,
      usedInputTokens: fit.usedInputTokens,
      droppedCount: fit.droppedCount,
    };
  }, [
    conversation,
    transformerConfig.contextLength,
    memoryContextText,
    memoryConfig.rememberCurrentConversation,
    memoryConfig.maxContextTurns,
  ]);

  if (!conversation) {
    return null;
  }

  const isOnline = transformerConfig.operatingMode === 'online';
  const activeConnState = isOnline
    ? transformerConfig.onlineConnectionState
    : transformerConfig.connectionState;
  const activeEndpoint = isOnline
    ? transformerConfig.onlineEndpointUrl
    : transformerConfig.endpointUrl;

  const handleAttachFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setAttachment({
          name: file.name,
          content: reader.result.slice(0, 12000),
        });
      }
    };
    reader.readAsText(file);
  };

  const handleSend = async (customText?: string) => {
    const baseText = (customText ?? input).trim();
    if ((!baseText && !attachment) || isSending) return;

    const fullContent = attachment
      ? `${baseText ? `${baseText}\n\n` : ''}[Файл: ${attachment.name}]\n${attachment.content}`
      : baseText;

    const userMsg: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: baseText || `Прикреплён файл: ${attachment?.name}`,
      createdAt: new Date().toISOString(),
      status: 'completed',
      attachmentName: attachment?.name,
      attachmentPreview: attachment?.content.slice(0, 220),
    };

    onAppendMessage(conversation.id, userMsg);

    if (memoryConfig.suggestMemorySave && baseText) {
      const candidate = detectMemoryCandidate(baseText, memoryEntries);
      if (candidate) {
        setPendingMemoryCandidate({
          id: crypto.randomUUID(),
          suggestedContent: candidate.suggestedContent,
          category: candidate.category,
          reason: candidate.reason,
          allowedModes: memoryConfig.allowInOnlineMode ? 'both' : 'offline-only',
          sourceConversationId: conversation.id,
          sourceConversationTitle: conversation.title,
        });
      }
    }

    if (!customText) {
      setInput('');
      setAttachment(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
    setIsSending(true);

    const historyForModel = [
      ...conversation.messages
        .filter(
          (m) =>
            (m.role === 'user' || m.role === 'assistant') &&
            typeof m.content === 'string' &&
            m.content.trim().length > 0
        )
        .map((m) => ({ role: m.role, content: m.content })),
      { role: 'user' as const, content: fullContent },
    ];

    const assistantId = crypto.randomUUID();
    const initialModelName = isOnline
      ? transformerConfig.onlineModelName || 'gemini-4-hydrogen'
      : transformerConfig.modelName || 'sota-transformer-7.0';

    onAppendMessage(conversation.id, {
      id: assistantId,
      role: 'assistant',
      content: '',
      createdAt: new Date().toISOString(),
      status: 'streaming',
      modelName: initialModelName,
    });

    const controller = new AbortController();
    streamAbortRef.current = controller;
    let latestAccumulated = '';

    const result = await streamToCustomTransformer(
      {
        config: transformerConfig,
        onlineApiKey,
        messages: historyForModel,
        systemPrompt: conversation.systemPrompt,
        memoryContextText,
        rememberCurrentConversation: memoryConfig.rememberCurrentConversation,
        maxContextTurns: memoryConfig.maxContextTurns,
        responseLanguage: conversation.responseLanguage,
        responseStyle: conversation.responseStyle,
        temperature: conversation.temperature,
        maxTokens: conversation.maxTokens,
      },
      {
        signal: controller.signal,
        onStart: ({ modelName }) => {
          if (modelName) {
            onUpdateMessage(conversation.id, assistantId, { modelName });
          }
        },
        onDelta: (_delta, accumulated, modelName) => {
          latestAccumulated = accumulated;
          onUpdateMessage(conversation.id, assistantId, {
            content: accumulated,
            status: 'streaming',
            ...(modelName ? { modelName } : {}),
          });
        },
      }
    );

    streamAbortRef.current = null;

    if (result.ok && result.text) {
      onReplaceMessage(conversation.id, assistantId, {
        id: assistantId,
        role: 'assistant',
        content: result.text,
        createdAt: new Date().toISOString(),
        status: 'completed',
        modelName: result.modelName || initialModelName,
        tokensCount: result.tokensCount,
        latencyMs: result.latencyMs,
      });

      if (voiceConfig.autoSpeakReplies) {
        setSpeakingMessageId(assistantId);
        void speakReply({
          text: result.text,
          voiceConfig: {
            ...voiceConfig,
            language: mapResponseLangToBcp47(
              conversation.responseLanguage,
              voiceConfig.language
            ),
          },
          onEnd: () => setSpeakingMessageId(null),
          onError: (errMsg) => {
            setMicError(errMsg);
            setSpeakingMessageId(null);
          },
        });
      }
    } else if (controller.signal.aborted && latestAccumulated.trim()) {
      onReplaceMessage(conversation.id, assistantId, {
        id: assistantId,
        role: 'assistant',
        content: latestAccumulated.trim(),
        createdAt: new Date().toISOString(),
        status: 'completed',
        modelName: initialModelName,
      });
    } else {
      onReplaceMessage(conversation.id, assistantId, {
        id: assistantId,
        role: 'system-notice',
        content: result.message,
        createdAt: new Date().toISOString(),
        status: result.reason === 'not_configured' ? 'unconnected' : 'error',
        errorReason: result.reason,
        retryPrompt: fullContent,
      });
    }

    setIsSending(false);
  };

  const handleStopStreaming = () => {
    streamAbortRef.current?.abort();
  };

  handleSendRef.current = handleSend;

  const stopSpeaking = () => {
    stopAllSpeechPlayback();
    setSpeakingMessageId(null);
  };

  const handleToggleSpeakMessage = (msg: ChatMessage) => {
    if (speakingMessageId === msg.id) {
      stopSpeaking();
      return;
    }
    setMicError(null);
    setSpeakingMessageId(msg.id);
    void speakReply({
      text: msg.content,
      voiceConfig: {
        ...voiceConfig,
        language: mapResponseLangToBcp47(
          conversation.responseLanguage,
          voiceConfig.language
        ),
      },
      onEnd: () => setSpeakingMessageId(null),
      onError: (errMsg) => {
        setMicError(errMsg);
        setSpeakingMessageId(null);
      },
    });
  };

  const handleToggleMicrophone = async () => {
    setMicError(null);

    if (micState === 'listening') {
      if (voiceConfig.sttEngine === 'local-whisper-server' && mediaRecorderRef.current) {
        if (mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.stop();
        }
        return;
      }
      if (recognitionRef.current) {
        recognitionRef.current.stop();
      } else {
        cleanupVoiceCapture();
        setMicState('idle');
      }
      return;
    }

    if (micState === 'requesting_permission' || micState === 'transcribing') {
      return;
    }

    stopSpeaking();
    const speechLang = mapResponseLangToBcp47(
      conversation.responseLanguage,
      voiceConfig.language
    );

    if (voiceConfig.sttEngine === 'local-whisper-server') {
      if (!isMediaRecorderSupported()) {
        setMicState('error');
        setMicError(
          'Запись аудио с микрофона не поддерживается этим браузером или заблокирована политикой безопасности.'
        );
        return;
      }

      try {
        setMicState('requesting_permission');
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaStreamRef.current = stream;

        // Real Web Audio API analyser for live mic level meter
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext;
        if (AudioCtx) {
          const ctx = new AudioCtx();
          audioCtxRef.current = ctx;
          const src = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          src.connect(analyser);
          const dataArray = new Uint8Array(analyser.frequencyBinCount);
          const tick = () => {
            analyser.getByteFrequencyData(dataArray);
            let sum = 0;
            for (let i = 0; i < dataArray.length; i += 1) {
              sum += dataArray[i];
            }
            const avg = sum / dataArray.length / 255;
            setMicLevel(Math.min(1, avg * 2.4));
            rafRef.current = requestAnimationFrame(tick);
          };
          rafRef.current = requestAnimationFrame(tick);
        }

        const mimeType = pickSupportedAudioMimeType();
        const recorder = mimeType
          ? new MediaRecorder(stream, { mimeType })
          : new MediaRecorder(stream);
        chunksRef.current = [];

        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) {
            chunksRef.current.push(ev.data);
          }
        };

        recorder.onstop = async () => {
          const finalMime = recorder.mimeType || mimeType || 'audio/webm';
          const blob = new Blob(chunksRef.current, { type: finalMime });
          chunksRef.current = [];
          if (rafRef.current !== null) {
            cancelAnimationFrame(rafRef.current);
            rafRef.current = null;
          }
          if (mediaStreamRef.current) {
            mediaStreamRef.current.getTracks().forEach((t) => t.stop());
            mediaStreamRef.current = null;
          }
          if (audioCtxRef.current) {
            void audioCtxRef.current.close().catch(() => {});
            audioCtxRef.current = null;
          }
          setMicLevel(0);

          if (blob.size < 256) {
            setMicState('idle');
            return;
          }

          setMicState('transcribing');
          const res = await transcribeAudioViaServer({
            endpointUrl: voiceConfig.voiceServerUrl,
            audioBlob: blob,
            language: speechLang.slice(0, 2),
          });
          setMicState('idle');

          if (!res.ok) {
            setMicError(
              res.message || 'Не удалось распознать речь через офлайн-сервер Whisper.'
            );
            return;
          }

          const recognized = (res.text || '').trim();
          if (!recognized) {
            setMicError('Речь не распознана. Попробуйте говорить ближе к микрофону.');
            return;
          }

          if (voiceConfig.autoSendAfterSpeech) {
            await handleSendRef.current(recognized);
          } else {
            setInput((prev) => (prev ? `${prev.trim()} ${recognized}` : recognized));
          }
        };

        mediaRecorderRef.current = recorder;
        recorder.start();
        setMicState('listening');
      } catch (err) {
        cleanupVoiceCapture();
        setMicState('error');
        const msg =
          err instanceof Error && err.name === 'NotAllowedError'
            ? 'Доступ к микрофону запрещён. Разрешите микрофон для сайта в настройках браузера.'
            : 'Не удалось получить доступ к микрофону на устройстве.';
        setMicError(msg);
      }
      return;
    }

    // Browser Web Speech API (ru-RU)
    const RecognitionCtor = getSpeechRecognitionCtor();
    if (!RecognitionCtor) {
      setMicState('error');
      setMicError(
        'Встроенное распознавание речи не поддерживается этим браузером. Используйте Safari (iOS), Chrome (Android/Desktop) или подключите офлайн-сервер Whisper в Настройках.'
      );
      return;
    }

    try {
      setMicState('requesting_permission');
      const recognition = new RecognitionCtor();
      recognition.lang = speechLang;
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;

      let accumulatedFinal = '';

      recognition.onstart = () => {
        setMicState('listening');
        setMicLevel(0.28);
      };

      recognition.onresult = (ev) => {
        let finalPart = '';
        let interimPart = '';
        for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
          const phrase = ev.results[i][0]?.transcript ?? '';
          if (ev.results[i].isFinal) {
            finalPart += `${phrase} `;
          } else {
            interimPart += phrase;
          }
        }
        if (finalPart.trim()) {
          accumulatedFinal = `${accumulatedFinal} ${finalPart.trim()}`.trim();
          setInput((prev) => {
            const base = prev.trim();
            return base ? `${base} ${finalPart.trim()}` : finalPart.trim();
          });
          setMicLevel(0.75);
        } else if (interimPart.trim()) {
          setMicLevel(0.55);
        }
        setInterimTranscript(interimPart.trim());
      };

      recognition.onerror = (ev) => {
        const mapped = mapSpeechErrorToRussian(ev.error);
        setMicError(mapped);
        setInterimTranscript('');
        setMicLevel(0);
        setMicState(ev.error === 'aborted' ? 'idle' : 'error');
        recognitionRef.current = null;
      };

      recognition.onend = () => {
        recognitionRef.current = null;
        setInterimTranscript('');
        setMicLevel(0);
        setMicState((prev) => (prev === 'error' ? 'error' : 'idle'));
        if (voiceConfig.autoSendAfterSpeech && accumulatedFinal.trim()) {
          const textToSend = accumulatedFinal.trim();
          setInput('');
          void handleSendRef.current(textToSend);
        }
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      cleanupVoiceCapture();
      setMicState('error');
      setMicError('Не удалось запустить распознавание речи. Проверьте доступ к микрофону.');
    }
  };

  const handleRetryNotice = async (notice: ChatMessage) => {
    if (!notice.retryPrompt || isSending) return;
    setIsSending(true);

    const noticeIdx = conversation.messages.findIndex((m) => m.id === notice.id);
    const messagesUpToNotice =
      noticeIdx >= 0 ? conversation.messages.slice(0, noticeIdx) : conversation.messages;
    const historyForModel = messagesUpToNotice
      .filter(
        (m) =>
          (m.role === 'user' || m.role === 'assistant') &&
          typeof m.content === 'string' &&
          m.content.trim().length > 0
      )
      .map((m) => ({ role: m.role, content: m.content }));
    const lastTurn = historyForModel[historyForModel.length - 1];
    if (!lastTurn || lastTurn.role !== 'user' || lastTurn.content !== notice.retryPrompt) {
      historyForModel.push({ role: 'user', content: notice.retryPrompt });
    }

    const initialModelName = isOnline
      ? transformerConfig.onlineModelName || 'gemini-4-hydrogen'
      : transformerConfig.modelName || 'sota-transformer-7.0';

    onReplaceMessage(conversation.id, notice.id, {
      id: notice.id,
      role: 'assistant',
      content: '',
      createdAt: new Date().toISOString(),
      status: 'streaming',
      modelName: initialModelName,
    });

    const controller = new AbortController();
    streamAbortRef.current = controller;
    let latestAccumulated = '';

    const result = await streamToCustomTransformer(
      {
        config: transformerConfig,
        onlineApiKey,
        messages: historyForModel,
        systemPrompt: conversation.systemPrompt,
        memoryContextText,
        rememberCurrentConversation: memoryConfig.rememberCurrentConversation,
        maxContextTurns: memoryConfig.maxContextTurns,
        responseLanguage: conversation.responseLanguage,
        responseStyle: conversation.responseStyle,
        temperature: conversation.temperature,
        maxTokens: conversation.maxTokens,
      },
      {
        signal: controller.signal,
        onDelta: (_delta, accumulated, modelName) => {
          latestAccumulated = accumulated;
          onUpdateMessage(conversation.id, notice.id, {
            content: accumulated,
            status: 'streaming',
            ...(modelName ? { modelName } : {}),
          });
        },
      }
    );

    streamAbortRef.current = null;

    if (result.ok && result.text) {
      onReplaceMessage(conversation.id, notice.id, {
        id: notice.id,
        role: 'assistant',
        content: result.text,
        createdAt: new Date().toISOString(),
        status: 'completed',
        modelName: result.modelName || initialModelName,
        tokensCount: result.tokensCount,
        latencyMs: result.latencyMs,
      });

      if (voiceConfig.autoSpeakReplies) {
        setSpeakingMessageId(notice.id);
        void speakReply({
          text: result.text,
          voiceConfig: {
            ...voiceConfig,
            language: mapResponseLangToBcp47(
              conversation.responseLanguage,
              voiceConfig.language
            ),
          },
          onEnd: () => setSpeakingMessageId(null),
          onError: (errMsg) => {
            setMicError(errMsg);
            setSpeakingMessageId(null);
          },
        });
      }
    } else if (controller.signal.aborted && latestAccumulated.trim()) {
      onReplaceMessage(conversation.id, notice.id, {
        id: notice.id,
        role: 'assistant',
        content: latestAccumulated.trim(),
        createdAt: new Date().toISOString(),
        status: 'completed',
        modelName: initialModelName,
      });
    } else {
      onReplaceMessage(conversation.id, notice.id, {
        ...notice,
        content: result.message,
        createdAt: new Date().toISOString(),
        status: result.reason === 'not_configured' ? 'unconnected' : 'error',
        errorReason: result.reason,
      });
    }

    setIsSending(false);
  };

  const handleCopyMessage = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // ignore
    }
  };

  const handleExportChat = () => {
    const payload = {
      app: 'Sota AI 7.0',
      exportedAt: new Date().toISOString(),
      conversation,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sota-chat-${conversation.id.slice(0, 8)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const estimatedPromptTokens = estimateTokens(
    input + (attachment ? attachment.content : '')
  );

  return (
    <div className="flex flex-col h-full bg-[#080714]">
      {/* Toolbar sub-strip with Context Memory & Language */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 lg:px-8 py-2.5 border-b border-indigo-400/10 bg-[#0B091B]">
        <div className="flex flex-wrap items-center gap-2.5 text-xs text-[#9894C2] tabular-nums">
          <span>{isOnline ? 'Режим: Онлайн' : 'Режим: Офлайн'}</span>
          <span aria-hidden="true">·</span>
          <span>
            {memoryConfig.rememberCurrentConversation
              ? `Контекст: ${contextStats.keptCount} репл. (~${contextStats.usedInputTokens} / ${transformerConfig.contextLength} ток.)`
              : 'Контекст диалога отключён'}
          </span>
          <span aria-hidden="true">·</span>
          <span>Язык: {LANGUAGE_LABELS[conversation.responseLanguage]}</span>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <SotaButton
            variant={transformerConfig.speedMode === 'fast' ? 'primary' : 'secondary'}
            size="sm"
            icon={<Zap className="w-3.5 h-3.5" />}
            onClick={() =>
              onSetSpeedMode(
                transformerConfig.speedMode === 'fast' ? 'deep' : 'fast'
              )
            }
            className="min-h-[38px]"
            title="Переключить режим скорости (Быстрый: потоковый ответ за 1–4 сек)"
          >
            {transformerConfig.speedMode === 'fast'
              ? 'Быстро · 1–4с'
              : 'Глубоко'}
          </SotaButton>

          <SotaButton
            variant="secondary"
            size="sm"
            icon={<Brain className="w-3.5 h-3.5" />}
            onClick={onOpenMemoryTab}
            className="min-h-[38px]"
          >
            Память · {activeMemoryCount}
          </SotaButton>

          <SotaButton
            variant={voiceModeOpen ? 'primary' : 'secondary'}
            size="sm"
            icon={<AudioLines className="w-3.5 h-3.5" />}
            onClick={() => setVoiceModeOpen((v) => !v)}
            className="min-h-[38px]"
          >
            Голос
          </SotaButton>

          <SotaButton
            variant={showParams ? 'secondary' : 'ghost'}
            size="sm"
            icon={<SlidersHorizontal className="w-3.5 h-3.5" />}
            onClick={() => setShowParams((v) => !v)}
            className="min-h-[38px]"
          >
            Язык и параметры
          </SotaButton>

          {conversation.messages.length > 0 && (
            <>
              <SotaButton
                variant="ghost"
                size="sm"
                icon={<Download className="w-3.5 h-3.5" />}
                onClick={handleExportChat}
              >
                Экспорт
              </SotaButton>
              <SotaButton
                variant="ghost"
                size="sm"
                icon={<Trash2 className="w-3.5 h-3.5" />}
                onClick={() => onClearMessages(conversation.id)}
              >
                Очистить
              </SotaButton>
            </>
          )}
        </div>
      </div>

      {/* Collapsible Multilingual, Style & Sampling Panel */}
      <AnimatePresence initial={false}>
        {showParams && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="px-4 lg:px-8 py-4 bg-[#0F0D22] border-b border-indigo-400/15"
          >
            <div className="max-w-4xl mx-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="chat-lang-select"
                    className="block text-xs font-medium text-[#B4B0DA] mb-1.5"
                  >
                    Язык ответов
                  </label>
                  <select
                    id="chat-lang-select"
                    value={conversation.responseLanguage}
                    onChange={(e) =>
                      onUpdateSettings(conversation.id, {
                        responseLanguage: e.target.value as ResponseLanguage,
                      })
                    }
                    className="w-full rounded-lg bg-[#080714] border border-indigo-400/20 px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
                  >
                    {Object.entries(LANGUAGE_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="chat-style-select"
                    className="block text-xs font-medium text-[#B4B0DA] mb-1.5"
                  >
                    Глубина и связность ответа
                  </label>
                  <select
                    id="chat-style-select"
                    value={conversation.responseStyle}
                    onChange={(e) =>
                      onUpdateSettings(conversation.id, {
                        responseStyle: e.target.value as ResponseStyle,
                      })
                    }
                    className="w-full rounded-lg bg-[#080714] border border-indigo-400/20 px-3 py-2 text-xs text-white focus:outline-none focus:border-blue-500"
                  >
                    {Object.entries(STYLE_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="md:col-span-2">
                  <label
                    htmlFor="system-prompt-input"
                    className="block text-xs font-medium text-[#B4B0DA] mb-1.5"
                  >
                    Системная инструкция (System Prompt)
                  </label>
                  <textarea
                    id="system-prompt-input"
                    rows={2}
                    value={conversation.systemPrompt}
                    onChange={(e) =>
                      onUpdateSettings(conversation.id, { systemPrompt: e.target.value })
                    }
                    className="w-full rounded-lg bg-[#080714] border border-indigo-400/20 px-3 py-2 text-xs text-[#ECEBFF] focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div className="space-y-3">
                  <div>
                    <div className="flex justify-between text-xs text-[#B4B0DA] mb-1">
                      <span>Температура</span>
                      <span className="font-mono tabular-nums">
                        {conversation.temperature.toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1.5}
                      step={0.05}
                      value={conversation.temperature}
                      onChange={(e) =>
                        onUpdateSettings(conversation.id, {
                          temperature: Number(e.target.value),
                        })
                      }
                      className="w-full accent-blue-500"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-xs text-[#B4B0DA] mb-1">
                      <span>Лимит токенов ответа</span>
                      <span className="font-mono tabular-nums">
                        {conversation.maxTokens}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={64}
                      max={4096}
                      step={64}
                      value={conversation.maxTokens}
                      onChange={(e) =>
                        onUpdateSettings(conversation.id, {
                          maxTokens: Number(e.target.value),
                        })
                      }
                      className="w-full accent-violet-500"
                    />
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Message Stream */}
      <div className="flex-1 overflow-y-auto px-4 lg:px-8 py-6">
        <div className="max-w-3xl mx-auto">
          {conversation.messages.length === 0 ? (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="py-8 sm:py-12 flex flex-col items-center text-center"
            >
              <motion.div
                whileHover={{ rotate: -6, scale: 1.05 }}
                transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              >
                <SotaCapsuleLogo size={64} className="mb-5" />
              </motion.div>

              <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
                Sota AI 7.0 — рабочий экран чата
              </h1>
              <p className="mt-3 max-w-xl text-sm sm:text-base text-[#9894C2] leading-relaxed">
                Поддерживаются русский и другие языки, память предыдущих сообщений в
                контекстном окне и два режима: «Офлайн» (локальная модель на устройстве)
                и «Онлайн» (облачная модель по вашему выбору).
              </p>

              {/* Honest Mode & Connection Banner */}
              <div className="mt-6 w-full max-w-xl rounded-xl bg-[#12102A] border border-indigo-400/20 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-left">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-white">
                    {activeConnState === 'connected'
                      ? `${isOnline ? 'Онлайн' : 'Офлайн'} · Подключена модель ${
                          isOnline
                            ? transformerConfig.onlineModelName || 'gemini-4-hydrogen'
                            : transformerConfig.modelName
                        }`
                      : activeConnState === 'checking'
                      ? `${isOnline ? 'Онлайн' : 'Офлайн'} · Проверка доступности модели...`
                      : isOnline
                      ? transformerConfig.onlineProtocol === 'gemini-server'
                        ? 'Режим «Онлайн»: требуется проверка или ключ сервера'
                        : 'Режим «Онлайн»: облачная модель ещё не настроена'
                      : 'Режим «Офлайн»: локальная модель на устройстве не запущена'}
                  </div>
                  <div className="mt-1 text-xs text-[#9894C2]">
                    {isOnline && transformerConfig.onlineProtocol === 'gemini-server'
                      ? transformerConfig.onlineLastProbeMessage ||
                        `Серверный шлюз Sota AI (${transformerConfig.onlineModelName || 'gemini-4-hydrogen'})`
                      : activeEndpoint
                      ? `Узел: ${activeEndpoint}`
                      : isOnline
                      ? 'Укажите URL облачного API или выберите встроенную модель в разделе «Настройки».'
                      : 'Запустите локальный сервер model_bridge/server.py или переключитесь в «Онлайн».'}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {!isOnline && (
                    <SotaButton
                      variant="primary"
                      size="sm"
                      icon={<Globe className="w-3.5 h-3.5" />}
                      onClick={onSwitchToOnline}
                    >
                      Включить Онлайн
                    </SotaButton>
                  )}
                  <SotaButton
                    variant={isOnline ? 'primary' : 'secondary'}
                    size="sm"
                    onClick={onOpenTransformerTab}
                  >
                    Настроить модель
                  </SotaButton>
                </div>
              </div>

              {/* Starter Prompts */}
              <div className="mt-8 w-full grid grid-cols-1 sm:grid-cols-3 gap-3 text-left">
                {STARTER_PROMPTS.map((item) => (
                  <motion.button
                    key={item.title}
                    type="button"
                    whileHover={{ y: -2 }}
                    whileTap={{ scale: 0.99 }}
                    transition={{ duration: 0.14 }}
                    onClick={() => setInput(item.prompt)}
                    className="p-4 rounded-xl bg-[#0F0D22] hover:bg-[#161332] border border-indigo-400/15 hover:border-indigo-400/35 transition-colors text-left cursor-pointer"
                  >
                    <div className="text-xs font-semibold text-white mb-1.5">
                      {item.title}
                    </div>
                    <div className="text-xs text-[#9894C2] leading-relaxed line-clamp-3">
                      {item.prompt}
                    </div>
                  </motion.button>
                ))}
              </div>

              {resumableDialogs.length > 0 && (
                <div className="mt-8 w-full text-left space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-xs font-semibold text-[#B4B0DA]">
                      Продолжить предыдущие диалоги
                    </h2>
                    <button
                      type="button"
                      onClick={onOpenMemoryTab}
                      className="text-xs text-blue-400 hover:text-blue-300 underline underline-offset-4 cursor-pointer"
                    >
                      Все диалоги и память
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {resumableDialogs.map((dialog) => {
                      const lastMsg = dialog.messages[dialog.messages.length - 1];
                      return (
                        <button
                          key={dialog.id}
                          type="button"
                          onClick={() => onSelectConversation(dialog.id)}
                          className="p-3.5 rounded-xl bg-[#0F0D22] hover:bg-[#161332] border border-indigo-400/15 hover:border-blue-400/40 transition-colors text-left cursor-pointer flex flex-col justify-between gap-2 min-h-[96px]"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-white truncate">
                                {dialog.title}
                              </span>
                              <ArrowRight className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                            </div>
                            {lastMsg && (
                              <p className="mt-1 text-xs text-[#9894C2] line-clamp-2 leading-relaxed">
                                {lastMsg.content}
                              </p>
                            )}
                          </div>
                          <div className="text-[11px] text-[#666194] tabular-nums">
                            {dialog.messages.length} сообщ. ·{' '}
                            {new Date(dialog.updatedAt).toLocaleDateString('ru-RU')}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="mt-6 flex flex-wrap items-center justify-center gap-4 text-xs text-[#9894C2]">
                <button
                  type="button"
                  onClick={onOpenMemoryTab}
                  className="hover:text-white underline underline-offset-4 cursor-pointer"
                >
                  Раздел «Память»
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={onOpenTextsTab}
                  className="hover:text-white underline underline-offset-4 cursor-pointer"
                >
                  Раздел «Тексты»
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={onOpenImagesTab}
                  className="hover:text-white underline underline-offset-4 cursor-pointer"
                >
                  Раздел «Изображения»
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={onOpenVideoTab}
                  className="hover:text-white underline underline-offset-4 cursor-pointer"
                >
                  Раздел «Видео»
                </button>
              </div>
            </motion.div>
          ) : (
            <div className="space-y-6">
              <AnimatePresence initial={false}>
                {conversation.messages.map((msg) => {
                  if (msg.role === 'user') {
                    return (
                      <motion.div
                        key={msg.id}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                        className="group flex items-start gap-3.5 justify-end"
                      >
                        <div className="max-w-[82%] space-y-1.5">
                          <div className="rounded-2xl rounded-tr-sm bg-gradient-to-br from-blue-600/30 to-violet-600/30 border border-blue-400/25 px-4 py-3 text-sm text-white leading-relaxed whitespace-pre-wrap">
                            {msg.content}
                            {msg.attachmentName && (
                              <div className="mt-2 pt-2 border-t border-blue-300/20 text-xs text-blue-200 font-mono">
                                Файл: {msg.attachmentName}
                              </div>
                            )}
                          </div>
                          <div className="flex items-center justify-end gap-2 opacity-90 sm:opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity text-[11px] text-[#8F8BB8]">
                            <span className="tabular-nums">
                              {new Date(msg.createdAt).toLocaleTimeString('ru-RU', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                setPendingMemoryCandidate({
                                  id: crypto.randomUUID(),
                                  suggestedContent: msg.content.slice(0, 260),
                                  category: 'fact',
                                  reason: 'Вы выбрали это сообщение для сохранения в память',
                                  allowedModes: memoryConfig.allowInOnlineMode
                                    ? 'both'
                                    : 'offline-only',
                                  sourceConversationId: conversation.id,
                                  sourceConversationTitle: conversation.title,
                                })
                              }
                              aria-label="Сохранить в память с подтверждением"
                              title="Запомнить с подтверждением"
                              className="inline-flex items-center gap-1 p-1 rounded hover:text-blue-300 cursor-pointer"
                            >
                              <BookmarkPlus className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleCopyMessage(msg.id, msg.content)}
                              aria-label="Копировать сообщение"
                              className="p-1 rounded hover:text-white cursor-pointer"
                            >
                              {copiedId === msg.id ? (
                                <Check className="w-3.5 h-3.5 text-blue-400" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteMessage(conversation.id, msg.id)}
                              aria-label="Удалить сообщение"
                              className="p-1 rounded hover:text-red-300 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        <div className="w-8 h-8 rounded-lg bg-[#161332] border border-indigo-400/20 flex items-center justify-center shrink-0 mt-0.5">
                          <User className="w-4 h-4 text-[#B4B0DA]" />
                        </div>
                      </motion.div>
                    );
                  }

                  if (msg.role === 'system-notice') {
                    const noticeHeading =
                      msg.errorReason === 'unreachable'
                        ? 'Сервер модели недоступен'
                        : msg.errorReason === 'upstream_error'
                        ? 'Ошибка ответа модели'
                        : msg.errorReason === 'not_configured'
                        ? 'Модель не настроена'
                        : 'Ответ не сформирован';
                    return (
                      <motion.div
                        key={msg.id}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                        className="flex items-start gap-3.5"
                      >
                        <div className="w-8 h-8 rounded-lg bg-[#161332] border border-amber-400/25 flex items-center justify-center shrink-0 mt-0.5">
                          <AlertCircle className="w-4 h-4 text-amber-400" />
                        </div>
                        <div className="flex-1 rounded-xl bg-[#12102A] border border-amber-400/20 px-4 py-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-semibold text-amber-300">
                              {noticeHeading}
                            </span>
                            <span className="text-[11px] text-[#666194] tabular-nums">
                              {new Date(msg.createdAt).toLocaleTimeString('ru-RU', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>
                          <p className="mt-1.5 text-xs text-[#B4B0DA] leading-relaxed">
                            {msg.content}
                          </p>
                          <div className="mt-3 flex flex-wrap items-center gap-2">
                            {!isOnline && (
                              <SotaButton
                                variant="primary"
                                size="sm"
                                icon={<Globe className="w-3.5 h-3.5" />}
                                onClick={onSwitchToOnline}
                              >
                                Включить Онлайн-режим
                              </SotaButton>
                            )}
                            <SotaButton
                              variant="secondary"
                              size="sm"
                              icon={<Cpu className="w-3.5 h-3.5" />}
                              onClick={onOpenTransformerTab}
                            >
                              Настроить модель
                            </SotaButton>
                            {msg.retryPrompt && (
                              <SotaButton
                                variant="ghost"
                                size="sm"
                                disabled={isSending}
                                icon={<RotateCcw className="w-3.5 h-3.5" />}
                                onClick={() => void handleRetryNotice(msg)}
                              >
                                Повторить запрос
                              </SotaButton>
                            )}
                          </div>
                        </div>
                      </motion.div>
                    );
                  }

                  return (
                    <motion.div
                      key={msg.id}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                      className="group flex items-start gap-3.5"
                    >
                      <SotaCapsuleLogo size={32} className="shrink-0 mt-0.5" />
                      <div className="flex-1 min-w-0 space-y-1.5">
                        <div className="rounded-2xl rounded-tl-sm bg-[#12102A] border border-indigo-400/15 px-4 py-3">
                          <div className="flex items-center gap-2 text-[11px] text-[#9894C2] mb-1.5 tabular-nums">
                            <span className="font-medium text-white">
                              {msg.modelName || 'Sota AI 7.0'}
                            </span>
                            {msg.status === 'streaming' && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-blue-400">Потоковый ответ...</span>
                              </>
                            )}
                            {msg.tokensCount !== undefined && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{msg.tokensCount} токенов</span>
                              </>
                            )}
                            {msg.latencyMs !== undefined && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{msg.latencyMs} мс</span>
                              </>
                            )}
                          </div>
                          <div className="text-sm text-[#ECEBFF] leading-relaxed whitespace-pre-wrap">
                            {msg.content || (
                              <span className="text-[#9894C2] animate-pulse">
                                Формирование ответа...
                              </span>
                            )}
                            {msg.status === 'streaming' && msg.content && (
                              <span
                                aria-hidden="true"
                                className="inline-block w-1.5 h-4 ml-1 align-middle bg-blue-400 animate-pulse rounded-xs"
                              />
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-3 opacity-90 sm:opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity text-[11px] text-[#8F8BB8]">
                          <button
                            type="button"
                            onClick={() =>
                              setPendingMemoryCandidate({
                                id: crypto.randomUUID(),
                                suggestedContent: msg.content.slice(0, 260),
                                category: 'fact',
                                reason: 'Вы выбрали этот ответ для сохранения в память',
                                allowedModes: memoryConfig.allowInOnlineMode
                                  ? 'both'
                                  : 'offline-only',
                                sourceConversationId: conversation.id,
                                sourceConversationTitle: conversation.title,
                              })
                            }
                            className="inline-flex items-center gap-1 hover:text-blue-300 cursor-pointer py-1"
                          >
                            <BookmarkPlus className="w-3.5 h-3.5" />
                            <span>Запомнить</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleSpeakMessage(msg)}
                            className="inline-flex items-center gap-1 hover:text-white cursor-pointer py-1"
                          >
                            {speakingMessageId === msg.id ? (
                              <>
                                <Square className="w-3.5 h-3.5 text-blue-400" />
                                <span className="text-blue-300">Остановить</span>
                              </>
                            ) : (
                              <>
                                <Volume2 className="w-3.5 h-3.5" />
                                <span>Озвучить</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleCopyMessage(msg.id, msg.content)}
                            className="inline-flex items-center gap-1 hover:text-white cursor-pointer py-1"
                          >
                            {copiedId === msg.id ? (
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
                          <button
                            type="button"
                            onClick={() => onDeleteMessage(conversation.id, msg.id)}
                            className="inline-flex items-center gap-1 hover:text-red-300 cursor-pointer py-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Удалить</span>
                          </button>
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
              <div ref={messagesEndRef} />
            </div>
          )}
        </div>
      </div>

      {/* Dedicated Voice Dialog Panel */}
      <AnimatePresence initial={false}>
        {voiceModeOpen && (
          <VoicePanel
            voiceConfig={voiceConfig}
            micState={micState}
            micError={micError}
            micLevel={micLevel}
            transcript={input}
            interimTranscript={interimTranscript}
            isSpeaking={speakingMessageId !== null}
            isSending={isSending}
            onToggleMic={() => void handleToggleMicrophone()}
            onStopSpeaking={stopSpeaking}
            onUpdateVoiceConfig={onUpdateVoiceConfig}
            onChangeTranscript={setInput}
            onSendTranscript={() => void handleSend()}
            onClose={() => setVoiceModeOpen(false)}
          />
        )}
      </AnimatePresence>

      {/* Composer */}
      <div className="px-4 lg:px-8 py-3 sm:py-4 border-t border-indigo-400/10 bg-[#0B091B]">
        <div className="max-w-3xl mx-auto">
          <AnimatePresence>
            {pendingMemoryCandidate && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 8 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className="mb-3 rounded-2xl bg-[#12102A] border border-violet-400/35 p-3.5 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <Brain className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
                    <div>
                      <div className="text-xs font-semibold text-white">
                        Разрешить сохранение в память?
                      </div>
                      <div className="text-[11px] text-[#9894C2] mt-0.5">
                        {pendingMemoryCandidate.reason}. Без вашего подтверждения личные сведения не сохраняются.
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPendingMemoryCandidate(null)}
                    aria-label="Закрыть запрос памяти"
                    className="p-1 text-[#9894C2] hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <input
                  type="text"
                  value={pendingMemoryCandidate.suggestedContent}
                  onChange={(e) =>
                    setPendingMemoryCandidate((prev) =>
                      prev ? { ...prev, suggestedContent: e.target.value } : null
                    )
                  }
                  aria-label="Текст сведения для памяти"
                  className="w-full min-h-[44px] rounded-xl bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-blue-500"
                />

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="grid grid-cols-2 gap-2 flex-1">
                    <select
                      value={pendingMemoryCandidate.category}
                      onChange={(e) =>
                        setPendingMemoryCandidate((prev) =>
                          prev
                            ? { ...prev, category: e.target.value as MemoryCategory }
                            : null
                        )
                      }
                      aria-label="Категория сведения"
                      className="min-h-[44px] rounded-xl bg-[#080714] border border-indigo-400/20 px-2.5 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-blue-500"
                    >
                      {(Object.keys(MEMORY_CATEGORY_LABELS) as MemoryCategory[]).map(
                        (cat) => (
                          <option key={cat} value={cat}>
                            {MEMORY_CATEGORY_LABELS[cat]}
                          </option>
                        )
                      )}
                    </select>

                    <select
                      value={pendingMemoryCandidate.allowedModes}
                      onChange={(e) =>
                        setPendingMemoryCandidate((prev) =>
                          prev
                            ? {
                                ...prev,
                                allowedModes: e.target.value as MemoryAllowedModes,
                              }
                            : null
                        )
                      }
                      aria-label="Допустимый режим использования"
                      className="min-h-[44px] rounded-xl bg-[#080714] border border-indigo-400/20 px-2.5 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-blue-500"
                    >
                      <option value="offline-only">Только Офлайн</option>
                      <option value="both">Офлайн и Онлайн</option>
                      <option value="online-only">Только Онлайн</option>
                    </select>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <SotaButton
                      variant="ghost"
                      size="sm"
                      onClick={() => setPendingMemoryCandidate(null)}
                      className="min-h-[44px] flex-1 sm:flex-initial"
                    >
                      Не сохранять
                    </SotaButton>
                    <SotaButton
                      variant="primary"
                      size="sm"
                      disabled={!pendingMemoryCandidate.suggestedContent.trim()}
                      icon={<Check className="w-3.5 h-3.5" />}
                      onClick={() => {
                        onAddMemoryEntry({
                          content: pendingMemoryCandidate.suggestedContent,
                          category: pendingMemoryCandidate.category,
                          allowedModes: pendingMemoryCandidate.allowedModes,
                          sourceConversationId:
                            pendingMemoryCandidate.sourceConversationId,
                          sourceConversationTitle:
                            pendingMemoryCandidate.sourceConversationTitle,
                        });
                        setPendingMemoryCandidate(null);
                      }}
                      className="min-h-[44px] flex-1 sm:flex-initial"
                    >
                      Разрешить и сохранить
                    </SotaButton>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {micError && !voiceModeOpen && (
            <div className="mb-2 rounded-xl bg-[#12102A] border border-amber-400/25 px-3 py-2 text-xs text-amber-200 flex items-center justify-between gap-2">
              <span>{micError}</span>
              <button
                type="button"
                onClick={() => setMicError(null)}
                aria-label="Скрыть уведомление"
                className="p-1 text-[#9894C2] hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="rounded-2xl bg-[#12102A] border border-indigo-400/20 focus-within:border-blue-500/60 transition-colors p-3">
            {attachment && (
              <div className="mb-2 flex items-center justify-between gap-2 rounded-lg bg-[#080714] border border-indigo-400/20 px-3 py-1.5 text-xs">
                <span className="font-mono text-blue-300 truncate">
                  Прикреплён: {attachment.name}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setAttachment(null);
                    if (fileInputRef.current) fileInputRef.current.value = '';
                  }}
                  aria-label="Убрать файл"
                  className="text-[#9894C2] hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            <textarea
              rows={2}
              value={interimTranscript ? `${input}${input ? ' ' : ''}${interimTranscript}` : input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              placeholder={
                micState === 'listening'
                  ? 'Говорите на русском — микрофон включён...'
                  : 'Напишите сообщение или нажмите микрофон...'
              }
              aria-label="Поле ввода сообщения"
              className="w-full resize-none bg-transparent text-base sm:text-sm text-white placeholder-[#666194] focus:outline-none leading-relaxed"
            />
            <div className="mt-2 pt-2 border-t border-indigo-400/10 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 sm:gap-3">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".txt,.md,.py,.ts,.tsx,.js,.json,.csv"
                  onChange={handleAttachFile}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-2 rounded-lg text-xs text-[#9894C2] hover:text-white hover:bg-indigo-500/10 transition-colors cursor-pointer"
                >
                  <Paperclip className="w-4 h-4" />
                  <span className="hidden sm:inline">Прикрепить текст/код</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleToggleMicrophone()}
                  disabled={micState === 'requesting_permission' || micState === 'transcribing'}
                  aria-label={
                    micState === 'listening' ? 'Выключить микрофон' : 'Включить микрофон'
                  }
                  className={`min-h-[44px] inline-flex items-center gap-1.5 px-3 rounded-xl text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    micState === 'listening'
                      ? 'bg-gradient-to-r from-blue-600/35 to-violet-600/35 border-blue-400/50 text-white'
                      : 'bg-[#0D0B20] border-indigo-400/20 text-[#B4B0DA] hover:text-white hover:border-indigo-400/40'
                  }`}
                >
                  {micState === 'listening' ? (
                    <>
                      <MicOff className="w-4 h-4 text-blue-300" />
                      <span>Выкл. микрофон</span>
                    </>
                  ) : micState === 'transcribing' ? (
                    <span>Распознавание...</span>
                  ) : (
                    <>
                      <Mic className="w-4 h-4" />
                      <span>Микрофон</span>
                    </>
                  )}
                </button>

                {speakingMessageId !== null && (
                  <button
                    type="button"
                    onClick={stopSpeaking}
                    aria-label="Остановить озвучивание"
                    className="min-h-[44px] inline-flex items-center gap-1.5 px-2.5 rounded-xl bg-indigo-500/20 border border-blue-400/30 text-xs text-blue-300 hover:text-white cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Square className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Стоп голос</span>
                  </button>
                )}

                <span className="hidden md:inline text-[11px] text-[#666194] tabular-nums">
                  {input.length > 0 || attachment
                    ? `~${estimatedPromptTokens} токенов`
                    : `Контекст: ${contextStats.keptCount} репл.`}
                </span>
              </div>

              {isSending ? (
                <SotaButton
                  variant="secondary"
                  size="sm"
                  onClick={handleStopStreaming}
                  icon={<Square className="w-3.5 h-3.5 text-blue-300" />}
                  className="min-h-[44px]"
                >
                  Стоп
                </SotaButton>
              ) : (
                <SotaButton
                  variant="primary"
                  size="sm"
                  disabled={!input.trim() && !attachment}
                  onClick={() => void handleSend()}
                  icon={<ArrowUp className="w-3.5 h-3.5" />}
                  className="min-h-[44px]"
                >
                  Отправить
                </SotaButton>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
