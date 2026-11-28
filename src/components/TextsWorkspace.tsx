import React, { useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Download,
  FileText,
  Send,
  Trash2,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { estimateTokens } from '../modules/transformerEngine';
import { streamToCustomTransformer } from '../services/modelClient';
import type { TextDraft, TextFormat, TextTone, TransformerConfig } from '../types/sota';
import { SotaButton } from './SotaButton';

interface TextsWorkspaceProps {
  textDrafts: TextDraft[];
  transformerConfig: TransformerConfig;
  onlineApiKey: string;
  onAddTextDraft: (draft: TextDraft) => void;
  onDeleteTextDraft: (id: string) => void;
  onOpenTransformerTab: () => void;
}

const FORMAT_LABELS: Record<TextFormat, string> = {
  article: 'Статья',
  code: 'Код и документация',
  script: 'Сценарий',
  summary: 'Конспект',
  letter: 'Деловое письмо',
};

const TONE_LABELS: Record<TextTone, string> = {
  neutral: 'Нейтральный',
  technical: 'Технический',
  creative: 'Креативный',
  formal: 'Официальный',
};

export const TextsWorkspace: React.FC<TextsWorkspaceProps> = ({
  textDrafts,
  transformerConfig,
  onlineApiKey,
  onAddTextDraft,
  onDeleteTextDraft,
  onOpenTransformerTab,
}) => {
  const [textTitle, setTextTitle] = useState('');
  const [textFormat, setTextFormat] = useState<TextFormat>('article');
  const [textTone, setTextTone] = useState<TextTone>('technical');
  const [targetLength, setTargetLength] = useState<TextDraft['targetLength']>('medium');
  const [systemInstruction, setSystemInstruction] = useState(
    'Пиши структурированно, без воды, с чёткими заголовками.'
  );
  const [textPrompt, setTextPrompt] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [streamingOutput, setStreamingOutput] = useState<string>('');
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCreateText = async (saveOnly: boolean) => {
    if (!textPrompt.trim()) return;
    setNotice(null);

    const draftTitle =
      textTitle.trim() || `${FORMAT_LABELS[textFormat]} · ${textPrompt.trim().slice(0, 32)}`;

    if (saveOnly) {
      onAddTextDraft({
        id: crypto.randomUUID(),
        title: draftTitle,
        format: textFormat,
        tone: textTone,
        targetLength,
        systemInstruction,
        prompt: textPrompt.trim(),
        output: null,
        status: 'draft',
        createdAt: new Date().toISOString(),
      });
      setTextPrompt('');
      setTextTitle('');
      return;
    }

    setIsGenerating(true);
    setStreamingOutput('');
    const fullPrompt = `Формат: ${FORMAT_LABELS[textFormat]}. Тон: ${TONE_LABELS[textTone]}. Объём: ${targetLength}.\n\nЗадача:\n${textPrompt.trim()}`;

    const res = await streamToCustomTransformer(
      {
        config: transformerConfig,
        onlineApiKey,
        messages: [{ role: 'user', content: fullPrompt }],
        systemPrompt: systemInstruction,
        responseLanguage: 'auto',
        responseStyle: 'detailed',
        temperature: 0.7,
        maxTokens: targetLength === 'long' ? 1500 : targetLength === 'medium' ? 800 : 350,
      },
      {
        onDelta: (_delta, accumulated) => {
          setStreamingOutput(accumulated);
        },
      }
    );

    onAddTextDraft({
      id: crypto.randomUUID(),
      title: draftTitle,
      format: textFormat,
      tone: textTone,
      targetLength,
      systemInstruction,
      prompt: textPrompt.trim(),
      output: res.ok ? res.text ?? null : null,
      status: res.ok ? 'completed' : 'unconnected',
      createdAt: new Date().toISOString(),
    });

    if (!res.ok) {
      setNotice(res.message);
    }
    setStreamingOutput('');
    setIsGenerating(false);
  };

  const copyValue = async (id: string, content: string) => {
    try {
      await navigator.clipboard.writeText(content);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // ignore
    }
  };

  const downloadMarkdown = (draft: TextDraft) => {
    const body = `# ${draft.title}\n\nФормат: ${FORMAT_LABELS[draft.format]} · Тон: ${TONE_LABELS[draft.tone]}\n\n## Задание\n${draft.prompt}\n\n## Результат\n${draft.output ?? 'Ожидает подключения модели Transformer.'}\n`;
    const blob = new Blob([body], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sota-text-${draft.id.slice(0, 8)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="h-full overflow-y-auto bg-[#080714] px-4 lg:px-8 pt-6 pb-24 lg:pb-10">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="pb-5 border-b border-indigo-400/15 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-white">
              Тексты
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-[#9894C2]">
              Создание статей, кода, сценариев и конспектов через выбранный режим ({transformerConfig.operatingMode === 'online' ? 'Онлайн' : 'Офлайн'}).
            </p>
          </div>
          <div className="text-xs text-[#9894C2] font-mono tabular-nums whitespace-nowrap">
            Черновиков: {textDrafts.length} · ~{estimateTokens(textPrompt)} токенов в задании
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-5 rounded-2xl bg-[#0F0D22] border border-indigo-400/15 p-5 space-y-4">
            <div>
              <label className="block text-xs font-medium text-[#B4B0DA] mb-1.5">
                Название документа
              </label>
              <input
                type="text"
                value={textTitle}
                onChange={(e) => setTextTitle(e.target.value)}
                placeholder="Например: Техническая спецификация Sota"
                className="w-full min-h-[44px] rounded-lg bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-sm text-white placeholder-[#666194] focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[#B4B0DA] mb-1.5">
                  Формат
                </label>
                <select
                  value={textFormat}
                  onChange={(e) => setTextFormat(e.target.value as TextFormat)}
                  className="w-full min-h-[44px] rounded-lg bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-blue-500"
                >
                  {Object.entries(FORMAT_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#B4B0DA] mb-1.5">
                  Тональность
                </label>
                <select
                  value={textTone}
                  onChange={(e) => setTextTone(e.target.value as TextTone)}
                  className="w-full min-h-[44px] rounded-lg bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-blue-500"
                >
                  {Object.entries(TONE_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium text-[#B4B0DA] mb-1.5">
                Целевой объём
              </span>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    ['short', 'Короткий'],
                    ['medium', 'Средний'],
                    ['long', 'Подробный'],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setTargetLength(val)}
                    className={`min-h-[44px] py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                      targetLength === val
                        ? 'bg-indigo-500/20 border-blue-500/50 text-white'
                        : 'bg-[#080714] border-indigo-400/15 text-[#9894C2] hover:text-white'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#B4B0DA] mb-1.5">
                Системная инструкция
              </label>
              <input
                type="text"
                value={systemInstruction}
                onChange={(e) => setSystemInstruction(e.target.value)}
                className="w-full min-h-[44px] rounded-lg bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#B4B0DA] mb-1.5">
                Задание (Prompt)
              </label>
              <textarea
                rows={5}
                value={textPrompt}
                onChange={(e) => setTextPrompt(e.target.value)}
                placeholder="Опишите тему, структуру, тезисы или фрагмент кода..."
                className="w-full rounded-lg bg-[#080714] border border-indigo-400/20 px-3 py-2.5 text-base sm:text-sm text-white placeholder-[#666194] focus:outline-none focus:border-blue-500 resize-y"
              />
            </div>

            {notice && (
              <div className="rounded-xl bg-[#12102A] border border-amber-400/25 p-3 text-xs text-[#B4B0DA] flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-1.5">
                  <div className="text-amber-300 font-medium">
                    Черновик сохранён, но модель не подключена
                  </div>
                  <p>{notice}</p>
                  <button
                    type="button"
                    onClick={onOpenTransformerTab}
                    className="text-blue-400 hover:text-blue-300 underline underline-offset-4 cursor-pointer"
                  >
                    Настроить модель
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <SotaButton
                variant="primary"
                size="md"
                disabled={!textPrompt.trim() || isGenerating}
                onClick={() => void handleCreateText(false)}
                icon={<Send className="w-3.5 h-3.5" />}
                className="flex-1"
              >
                {isGenerating ? 'Запрос к модели...' : 'Отправить в модель'}
              </SotaButton>
              <SotaButton
                variant="secondary"
                size="md"
                disabled={!textPrompt.trim()}
                onClick={() => void handleCreateText(true)}
              >
                В черновики
              </SotaButton>
            </div>
          </section>

          <section className="lg:col-span-7 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-white">
                Сохранённые тексты и заготовки
              </h2>
              <span className="text-xs text-[#9894C2] tabular-nums">
                {textDrafts.length} шт.
              </span>
            </div>

            {isGenerating && (
              <div className="rounded-2xl bg-[#12102A] border border-blue-400/30 p-5 space-y-2.5">
                <div className="flex items-center justify-between text-xs text-blue-300">
                  <span>Потоковая генерация текста...</span>
                  <span className="font-mono tabular-nums">
                    ~{estimateTokens(streamingOutput)} токенов
                  </span>
                </div>
                <div className="text-xs text-[#ECEBFF] whitespace-pre-wrap leading-relaxed">
                  {streamingOutput || 'Ожидание первых фрагментов...'}
                </div>
              </div>
            )}

            {textDrafts.length === 0 && !isGenerating ? (
              <div className="rounded-2xl bg-[#0F0D22] border border-indigo-400/15 p-10 text-center">
                <FileText className="w-8 h-8 text-[#666194] mx-auto mb-3" />
                <div className="text-sm font-medium text-white">
                  Список текстовых задач пуст
                </div>
                <p className="mt-1.5 text-xs text-[#9894C2] max-w-md mx-auto leading-relaxed">
                  Заполните задание слева, чтобы сохранить структуру текста локально или
                  отправить её в подключённую языковую модель.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <AnimatePresence initial={false}>
                  {textDrafts.map((draft) => (
                    <motion.article
                      key={draft.id}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                      className="rounded-2xl bg-[#0F0D22] border border-indigo-400/15 p-5 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h3 className="text-sm font-semibold text-white truncate">
                            {draft.title}
                          </h3>
                          <div className="mt-1 text-xs text-[#9894C2] tabular-nums">
                            {FORMAT_LABELS[draft.format]} · {TONE_LABELS[draft.tone]} ·{' '}
                            {draft.status === 'completed'
                              ? 'Готово'
                              : draft.status === 'unconnected'
                              ? 'Ожидает подключения модели'
                              : 'Черновик'}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => downloadMarkdown(draft)}
                            aria-label="Скачать Markdown"
                            className="p-2 rounded-lg text-[#9894C2] hover:text-white hover:bg-indigo-500/15 cursor-pointer"
                          >
                            <Download className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void copyValue(draft.id, draft.output || draft.prompt)
                            }
                            aria-label="Копировать текст"
                            className="p-2 rounded-lg text-[#9894C2] hover:text-white hover:bg-indigo-500/15 cursor-pointer"
                          >
                            {copiedId === draft.id ? (
                              <Check className="w-4 h-4 text-blue-400" />
                            ) : (
                              <Copy className="w-4 h-4" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteTextDraft(draft.id)}
                            aria-label="Удалить черновик"
                            className="p-2 rounded-lg text-[#9894C2] hover:text-red-300 hover:bg-red-500/15 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      <div className="pt-3 border-t border-indigo-400/10 text-xs text-[#B4B0DA] whitespace-pre-wrap leading-relaxed">
                        {draft.output ? draft.output : `Промпт: ${draft.prompt}`}
                      </div>
                    </motion.article>
                  ))}
                </AnimatePresence>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
