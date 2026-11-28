import type { ProbeResponse, ResponseLanguage, VoiceConfig } from '../types/sota';

export interface SystemVoiceOption {
  voiceURI: string;
  name: string;
  lang: string;
  localService: boolean;
  defaultVoice: boolean;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
  message?: string;
}

interface BrowserSpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => BrowserSpeechRecognitionLike;

export function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function isMediaRecorderSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined'
  );
}

export function mapResponseLangToBcp47(
  responseLang: ResponseLanguage,
  fallback: VoiceConfig['language']
): VoiceConfig['language'] {
  switch (responseLang) {
    case 'ru':
      return 'ru-RU';
    case 'en':
      return 'en-US';
    case 'de':
      return 'de-DE';
    case 'es':
      return 'es-ES';
    case 'fr':
      return 'fr-FR';
    case 'zh':
      return 'zh-CN';
    default:
      return fallback;
  }
}

export function getAvailableSystemVoices(): SystemVoiceOption[] {
  if (!isSpeechSynthesisSupported()) return [];
  const raw = window.speechSynthesis.getVoices();
  const mapped: SystemVoiceOption[] = raw.map((v) => ({
    voiceURI: v.voiceURI,
    name: v.name,
    lang: v.lang,
    localService: v.localService,
    defaultVoice: v.default,
  }));

  return mapped.sort((a, b) => {
    const aRu = a.lang.toLowerCase().startsWith('ru') ? 0 : 1;
    const bRu = b.lang.toLowerCase().startsWith('ru') ? 0 : 1;
    if (aRu !== bRu) return aRu - bRu;
    if (a.localService !== b.localService) return a.localService ? -1 : 1;
    return a.name.localeCompare(b.name, 'ru');
  });
}

export function sanitizeTextForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' Фрагмент кода. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/[#*_~>]+/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

let activeAudioEl: HTMLAudioElement | null = null;
let activeAudioUrl: string | null = null;

export function stopAllSpeechPlayback(): void {
  if (isSpeechSynthesisSupported()) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
  if (activeAudioEl) {
    try {
      activeAudioEl.pause();
      activeAudioEl.currentTime = 0;
    } catch {
      // ignore
    }
    activeAudioEl = null;
  }
  if (activeAudioUrl) {
    URL.revokeObjectURL(activeAudioUrl);
    activeAudioUrl = null;
  }
}

export async function speakReply(params: {
  text: string;
  voiceConfig: VoiceConfig;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (message: string) => void;
}): Promise<void> {
  const cleanText = sanitizeTextForSpeech(params.text);
  if (!cleanText) {
    params.onEnd?.();
    return;
  }

  stopAllSpeechPlayback();

  if (params.voiceConfig.ttsEngine === 'local-tts-server') {
    try {
      params.onStart?.();
      const res = await fetch('/api/voice/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          endpointUrl: params.voiceConfig.voiceServerUrl,
          text: cleanText,
          language: params.voiceConfig.language,
          voice: params.voiceConfig.localTtsVoice,
          rate: params.voiceConfig.speechRate,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        audioBase64?: string;
        mimeType?: string;
        message?: string;
      };
      if (!res.ok || !data.ok || !data.audioBase64) {
        params.onError?.(
          data.message || 'Локальный офлайн-сервер озвучивания недоступен.'
        );
        params.onEnd?.();
        return;
      }

      const bin = atob(data.audioBase64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) {
        bytes[i] = bin.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: data.mimeType || 'audio/wav' });
      const url = URL.createObjectURL(blob);
      activeAudioUrl = url;
      const audio = new Audio(url);
      activeAudioEl = audio;
      audio.onended = () => {
        stopAllSpeechPlayback();
        params.onEnd?.();
      };
      audio.onerror = () => {
        stopAllSpeechPlayback();
        params.onError?.('Не удалось воспроизвести аудиопоток от TTS-сервера.');
        params.onEnd?.();
      };
      await audio.play();
      return;
    } catch {
      params.onError?.('Ошибка воспроизведения через локальный TTS-сервер.');
      params.onEnd?.();
      return;
    }
  }

  if (!isSpeechSynthesisSupported()) {
    params.onError?.('Браузер на этом устройстве не поддерживает синтез речи.');
    params.onEnd?.();
    return;
  }

  const utterance = new SpeechSynthesisUtterance(cleanText);
  utterance.lang = params.voiceConfig.language;
  utterance.rate = params.voiceConfig.speechRate;
  utterance.pitch = params.voiceConfig.speechPitch;

  const voices = window.speechSynthesis.getVoices();
  const chosen =
    voices.find((v) => v.voiceURI === params.voiceConfig.selectedVoiceURI) ||
    voices.find(
      (v) =>
        v.lang.toLowerCase().startsWith(params.voiceConfig.language.slice(0, 2).toLowerCase()) &&
        v.localService
    ) ||
    voices.find((v) =>
      v.lang.toLowerCase().startsWith(params.voiceConfig.language.slice(0, 2).toLowerCase())
    );

  if (chosen) {
    utterance.voice = chosen;
    utterance.lang = chosen.lang;
  }

  utterance.onstart = () => params.onStart?.();
  utterance.onend = () => params.onEnd?.();
  utterance.onerror = (ev) => {
    if (ev.error !== 'interrupted' && ev.error !== 'canceled') {
      params.onError?.(`Ошибка системного озвучивания: ${ev.error}`);
    }
    params.onEnd?.();
  };

  window.speechSynthesis.speak(utterance);
}

export async function probeVoiceServer(endpointUrl: string): Promise<ProbeResponse> {
  try {
    const res = await fetch('/api/voice/probe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpointUrl }),
    });
    return (await res.json()) as ProbeResponse;
  } catch {
    return {
      ok: false,
      status: 0,
      latencyMs: 0,
      message: 'Не удалось выполнить запрос к шлюзу /api/voice/probe.',
    };
  }
}

export async function transcribeAudioViaServer(params: {
  endpointUrl: string;
  audioBlob: Blob;
  language: string;
}): Promise<{ ok: boolean; text?: string; message?: string }> {
  try {
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const result = typeof reader.result === 'string' ? reader.result : '';
        const idx = result.indexOf(',');
        resolve(idx >= 0 ? result.slice(idx + 1) : result);
      };
      reader.onerror = () => reject(new Error('read_failed'));
      reader.readAsDataURL(params.audioBlob);
    });

    const res = await fetch('/api/voice/stt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        endpointUrl: params.endpointUrl,
        audioBase64: base64,
        mimeType: params.audioBlob.type || 'audio/webm',
        language: params.language,
      }),
    });
    return (await res.json()) as { ok: boolean; text?: string; message?: string };
  } catch {
    return {
      ok: false,
      message: 'Не удалось отправить аудио на сервер распознавания речи.',
    };
  }
}

export function mapSpeechErrorToRussian(errorCode: string): string {
  switch (errorCode) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'Доступ к микрофону запрещён. Разрешите микрофон в настройках браузера или системы.';
    case 'audio-capture':
      return 'Микрофон не найден или занят другим приложением.';
    case 'no-speech':
      return 'Речь не обнаружена. Попробуйте говорить ближе к микрофону.';
    case 'network':
      return 'Встроенный распознаватель браузера требует интернет-соединение. Для работы офлайн подключите локальный сервер Whisper в Настройках.';
    case 'aborted':
      return 'Запись остановлена.';
    default:
      return `Ошибка распознавания речи: ${errorCode}`;
  }
}

export function pickSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return 'audio/webm';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return '';
}
