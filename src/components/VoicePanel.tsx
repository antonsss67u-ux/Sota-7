import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowUp,
  Mic,
  MicOff,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import {
  getAvailableSystemVoices,
  getSpeechRecognitionCtor,
  isMediaRecorderSupported,
  isSpeechSynthesisSupported,
  type SystemVoiceOption,
} from '../services/voiceEngine';
import type { VoiceConfig, VoiceMicState } from '../types/sota';
import { SotaButton } from './SotaButton';

interface VoicePanelProps {
  voiceConfig: VoiceConfig;
  micState: VoiceMicState;
  micError: string | null;
  micLevel: number;
  transcript: string;
  interimTranscript: string;
  isSpeaking: boolean;
  isSending: boolean;
  onToggleMic: () => void;
  onStopSpeaking: () => void;
  onUpdateVoiceConfig: (patch: Partial<VoiceConfig>) => void;
  onChangeTranscript: (text: string) => void;
  onSendTranscript: () => void;
  onClose: () => void;
}

const METER_BAR_WEIGHTS = [0.35, 0.55, 0.78, 1.0, 0.85, 0.65, 0.42, 0.7, 0.9, 0.5, 0.35];

export const VoicePanel: React.FC<VoicePanelProps> = ({
  voiceConfig,
  micState,
  micError,
  micLevel,
  transcript,
  interimTranscript,
  isSpeaking,
  isSending,
  onToggleMic,
  onStopSpeaking,
  onUpdateVoiceConfig,
  onChangeTranscript,
  onSendTranscript,
  onClose,
}) => {
  const [voices, setVoices] = useState<SystemVoiceOption[]>(() =>
    getAvailableSystemVoices()
  );

  useEffect(() => {
    if (!isSpeechSynthesisSupported()) return;
    const syncVoices = () => {
      setVoices(getAvailableSystemVoices());
    };
    syncVoices();
    window.speechSynthesis.addEventListener('voiceschanged', syncVoices);
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', syncVoices);
    };
  }, []);

  const isListening = micState === 'listening';
  const isBusy = micState === 'requesting_permission' || micState === 'transcribing';
  const hasBrowserStt = Boolean(getSpeechRecognitionCtor());
  const hasRecorder = isMediaRecorderSupported();
  const combinedText = [transcript, interimTranscript].filter(Boolean).join(' ').trim();

  const micLabel =
    micState === 'listening'
      ? 'Микрофон включён · говорите по-русски'
      : micState === 'requesting_permission'
      ? 'Запрос доступа к микрофону...'
      : micState === 'transcribing'
      ? 'Распознавание речи...'
      : isSpeaking
      ? 'Идёт озвучивание ответа'
      : 'Нажмите на микрофон и говорите';

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 12 }}
      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
      aria-label="Голосовое общение"
      className="border-t border-indigo-400/20 bg-[#0D0B20] px-4 lg:px-8 py-4"
    >
      <div className="max-w-3xl mx-auto space-y-4">
        {/* Header Row */}
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-sm sm:text-base font-semibold text-white">
              Голосовое общение с Sota AI 7.0
            </h2>
            <p className="text-xs text-[#9894C2] truncate">{micLabel}</p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isSpeaking && (
              <SotaButton
                variant="secondary"
                size="sm"
                icon={<Square className="w-3.5 h-3.5" />}
                onClick={onStopSpeaking}
                className="min-h-[44px]"
              >
                Стоп голос
              </SotaButton>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Закрыть голосовой режим"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[#161332] border border-indigo-400/20 text-[#9894C2] hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Real Mic Level Meter + Central Mobile Thumb-Zone Mic Button */}
        <div className="flex flex-col sm:flex-row items-center gap-4 rounded-2xl bg-[#080714] border border-indigo-400/15 p-4">
          <div className="flex items-center gap-4 w-full sm:w-auto justify-center">
            <motion.button
              type="button"
              whileTap={{ scale: 0.95 }}
              transition={{ duration: 0.12 }}
              disabled={isBusy}
              onClick={onToggleMic}
              aria-label={isListening ? 'Выключить микрофон' : 'Включить микрофон'}
              className={`w-[72px] h-[72px] rounded-full flex items-center justify-center border transition-colors cursor-pointer shrink-0 ${
                isListening
                  ? 'bg-gradient-to-br from-blue-600 to-violet-600 border-blue-300/60 text-white shadow-lg shadow-blue-600/30'
                  : 'bg-[#161332] hover:bg-[#1E1A42] border-indigo-400/30 text-[#ECEBFF]'
              }`}
            >
              {isListening ? (
                <MicOff className="w-7 h-7" />
              ) : (
                <Mic className="w-7 h-7" />
              )}
            </motion.button>

            {/* Real Web Audio level bars (driven strictly by real mic input) */}
            <div
              aria-hidden="true"
              className="flex items-center gap-1.5 h-12 px-2"
            >
              {METER_BAR_WEIGHTS.map((weight, idx) => {
                const activeScale = isListening
                  ? Math.max(0.14, Math.min(1, micLevel * weight * 1.45 + 0.14))
                  : 0.14;
                return (
                  <span
                    key={idx}
                    className={`w-1.5 h-10 rounded-full origin-center transition-transform duration-75 ${
                      isListening
                        ? 'bg-gradient-to-t from-blue-500 to-violet-400'
                        : 'bg-indigo-400/25'
                    }`}
                    style={{ transform: `scaleY(${activeScale})` }}
                  />
                );
              })}
            </div>
          </div>

          <div className="flex-1 w-full space-y-2">
            <textarea
              rows={2}
              value={combinedText}
              onChange={(e) => onChangeTranscript(e.target.value)}
              placeholder="Распознанный текст на русском появится здесь..."
              className="w-full rounded-xl bg-[#0F0D22] border border-indigo-400/20 px-3 py-2 text-base sm:text-sm text-white placeholder-[#666194] focus:outline-none focus:border-blue-500"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-3 text-xs text-[#9894C2]">
                <label className="inline-flex items-center gap-2 min-h-[36px] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={voiceConfig.autoSpeakReplies}
                    onChange={(e) =>
                      onUpdateVoiceConfig({ autoSpeakReplies: e.target.checked })
                    }
                    className="w-4 h-4 accent-blue-500"
                  />
                  <span>Озвучивать ответы</span>
                </label>

                <label className="inline-flex items-center gap-2 min-h-[36px] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={voiceConfig.autoSendAfterSpeech}
                    onChange={(e) =>
                      onUpdateVoiceConfig({ autoSendAfterSpeech: e.target.checked })
                    }
                    className="w-4 h-4 accent-violet-500"
                  />
                  <span>Автоотправка</span>
                </label>
              </div>

              <SotaButton
                variant="primary"
                size="sm"
                disabled={!combinedText || isSending}
                onClick={onSendTranscript}
                icon={<ArrowUp className="w-3.5 h-3.5" />}
                className="min-h-[44px]"
              >
                {isSending ? 'Отправка...' : 'Отправить'}
              </SotaButton>
            </div>
          </div>
        </div>

        {/* Quick Voice & Engine Controls */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-[#B4B0DA] mb-1">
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
                Браузер (ru-RU){hasBrowserStt ? '' : ' · не поддерживается'}
              </option>
              <option value="local-whisper-server">
                Офлайн-сервер Whisper ({voiceConfig.voiceServerUrl})
              </option>
            </select>
          </div>

          <div>
            <label className="block text-xs text-[#B4B0DA] mb-1">
              Голос озвучивания (TTS)
            </label>
            <div className="flex items-center gap-2">
              <Volume2 className="w-4 h-4 text-blue-400 shrink-0" />
              {voiceConfig.ttsEngine === 'browser-synthesis' ? (
                <select
                  value={voiceConfig.selectedVoiceURI}
                  onChange={(e) =>
                    onUpdateVoiceConfig({ selectedVoiceURI: e.target.value })
                  }
                  className="w-full min-h-[44px] rounded-xl bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-blue-500"
                >
                  <option value="">Автовыбор русского голоса устройства</option>
                  {voices.map((v) => (
                    <option key={v.voiceURI} value={v.voiceURI}>
                      {v.name} ({v.lang} · {v.localService ? 'офлайн' : 'сетевой'})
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
          </div>
        </div>

        {/* Honest Capability & Error Notice */}
        {(micError ||
          (voiceConfig.sttEngine === 'browser-speech' && !hasBrowserStt) ||
          (voiceConfig.sttEngine === 'local-whisper-server' && !hasRecorder)) && (
          <div className="rounded-xl bg-[#12102A] border border-amber-400/25 p-3 text-xs text-[#B4B0DA] flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              {micError ? (
                <p className="text-amber-200">{micError}</p>
              ) : voiceConfig.sttEngine === 'browser-speech' && !hasBrowserStt ? (
                <p>
                  Этот браузер не поддерживает встроенный Web Speech API. Переключите
                  распознавание на «Офлайн-сервер Whisper» или откройте приложение в Safari
                  (iOS) / Chrome (Android / Desktop).
                </p>
              ) : (
                <p>
                  Браузер заблокировал доступ к MediaRecorder. Проверьте разрешение
                  микрофона в настройках устройства.
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    </motion.section>
  );
};
