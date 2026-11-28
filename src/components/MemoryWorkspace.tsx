import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Brain,
  Check,
  Download,
  Globe,
  HardDrive,
  MessageSquare,
  Pencil,
  Pin,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { estimateTokens } from '../modules/transformerEngine';
import type {
  Conversation,
  MemoryAllowedModes,
  MemoryCategory,
  MemoryConfig,
  MemoryEntry,
  OperatingMode,
} from '../types/sota';
import {
  getActiveMemoriesForMode,
  MEMORY_CATEGORY_LABELS,
} from '../utils/memoryDetector';
import { SotaButton } from './SotaButton';

interface MemoryWorkspaceProps {
  memoryEntries: MemoryEntry[];
  memoryConfig: MemoryConfig;
  operatingMode: OperatingMode;
  conversations: Conversation[];
  activeConversation: Conversation | null;
  onAddMemoryEntry: (payload: {
    content: string;
    category: MemoryCategory;
    allowedModes: MemoryAllowedModes;
    sourceConversationId?: string;
    sourceConversationTitle?: string;
  }) => void;
  onUpdateMemoryEntry: (
    id: string,
    patch: Partial<Pick<MemoryEntry, 'content' | 'category' | 'enabled' | 'allowedModes'>>
  ) => void;
  onToggleMemoryEntry: (id: string) => void;
  onDeleteMemoryEntry: (id: string) => void;
  onClearAllMemory: () => void;
  onUpdateMemoryConfig: (patch: Partial<MemoryConfig>) => void;
  onSelectConversation: (id: string) => void;
}

const MODE_LABELS: Record<MemoryAllowedModes, string> = {
  both: 'Офлайн и Онлайн',
  'offline-only': 'Только Офлайн',
  'online-only': 'Только Онлайн',
};

export const MemoryWorkspace: React.FC<MemoryWorkspaceProps> = ({
  memoryEntries,
  memoryConfig,
  operatingMode,
  conversations,
  activeConversation,
  onAddMemoryEntry,
  onUpdateMemoryEntry,
  onToggleMemoryEntry,
  onDeleteMemoryEntry,
  onClearAllMemory,
  onUpdateMemoryConfig,
  onSelectConversation,
}) => {
  const [section, setSection] = useState<'facts' | 'dialogs' | 'settings'>('facts');
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<MemoryCategory | 'all'>('all');

  const [newContent, setNewContent] = useState('');
  const [newCategory, setNewCategory] = useState<MemoryCategory>('fact');
  const [newAllowedModes, setNewAllowedModes] =
    useState<MemoryAllowedModes>('offline-only');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const [dialogSearch, setDialogSearch] = useState('');

  const activeForCurrentMode = useMemo(
    () => getActiveMemoriesForMode(memoryEntries, memoryConfig, operatingMode),
    [memoryEntries, memoryConfig, operatingMode]
  );

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return memoryEntries.filter((entry) => {
      if (categoryFilter !== 'all' && entry.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        entry.content.toLowerCase().includes(q) ||
        MEMORY_CATEGORY_LABELS[entry.category].toLowerCase().includes(q)
      );
    });
  }, [memoryEntries, categoryFilter, searchQuery]);

  const sortedDialogs = useMemo(() => {
    const q = dialogSearch.trim().toLowerCase();
    const list = q
      ? conversations.filter(
          (c) =>
            c.title.toLowerCase().includes(q) ||
            c.messages.some((m) => m.content.toLowerCase().includes(q))
        )
      : conversations;
    return [...list].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
  }, [conversations, dialogSearch]);

  const handleManualAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newContent.trim()) return;
    onAddMemoryEntry({
      content: newContent.trim(),
      category: newCategory,
      allowedModes: newAllowedModes,
      sourceConversationId: activeConversation?.id,
      sourceConversationTitle: activeConversation?.title,
    });
    setNewContent('');
  };

  const handleExportMemory = () => {
    const payload = {
      app: 'Sota AI 7.0',
      exportedAt: new Date().toISOString(),
      memoryConfig,
      memoryEntries,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sota-memory-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const currentDialogMessages =
    activeConversation?.messages.filter(
      (m) => m.role === 'user' || m.role === 'assistant'
    ) ?? [];
  const currentDialogTokens = currentDialogMessages.reduce(
    (sum, m) => sum + estimateTokens(m.content),
    0
  );

  return (
    <div className="h-full overflow-y-auto bg-[#080714] px-4 lg:px-8 pt-6 pb-24 lg:pb-10">
      <div className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <div className="pb-5 border-b border-indigo-400/15 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-white">
              Память и продолжение диалогов
            </h1>
            <p className="mt-1 text-xs sm:text-sm text-[#9894C2]">
              Контекст текущей беседы, сохранённые с вашего согласия сведения и быстрое продолжение прошлых переписок.
            </p>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-[#9894C2] whitespace-nowrap">
              Режим: {operatingMode === 'online' ? 'Онлайн' : 'Офлайн'}
            </span>
            {memoryEntries.length > 0 && (
              <SotaButton
                variant="secondary"
                size="sm"
                icon={<Download className="w-3.5 h-3.5" />}
                onClick={handleExportMemory}
                className="min-h-[40px]"
              >
                Экспорт JSON
              </SotaButton>
            )}
          </div>
        </div>

        {/* Summary Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-2xl bg-[#0F0D22] border border-indigo-400/15 p-4">
            <div className="text-xs text-[#9894C2]">Сохранённые сведения</div>
            <div className="mt-1.5 font-display text-2xl font-bold text-white tabular-nums">
              {memoryEntries.length}
            </div>
            <div className="mt-1 text-xs text-[#7C77AD] tabular-nums">
              Активно в режиме «{operatingMode === 'online' ? 'Онлайн' : 'Офлайн'}»:{' '}
              {activeForCurrentMode.length}
            </div>
          </div>

          <div className="rounded-2xl bg-[#0F0D22] border border-indigo-400/15 p-4">
            <div className="text-xs text-[#9894C2]">Контекст текущего разговора</div>
            <div className="mt-1.5 font-display text-2xl font-bold text-white tabular-nums">
              {memoryConfig.rememberCurrentConversation
                ? `${currentDialogMessages.length} репл.`
                : 'Отключён'}
            </div>
            <div className="mt-1 text-xs text-[#7C77AD] tabular-nums">
              {memoryConfig.rememberCurrentConversation
                ? `~${currentDialogTokens} токенов · глубина до ${memoryConfig.maxContextTurns} пар`
                : 'Передаётся только последнее сообщение'}
            </div>
          </div>

          <div className="rounded-2xl bg-[#0F0D22] border border-indigo-400/15 p-4">
            <div className="text-xs text-[#9894C2]">Сохранённые диалоги</div>
            <div className="mt-1.5 font-display text-2xl font-bold text-white tabular-nums">
              {conversations.length}
            </div>
            <div className="mt-1 text-xs text-[#7C77AD]">
              Готовы к продолжению в любой момент
            </div>
          </div>
        </div>

        {/* Segmented Sub-Navigation */}
        <div
          role="tablist"
          aria-label="Разделы памяти"
          className="inline-flex flex-wrap p-1 rounded-xl bg-[#0F0D22] border border-indigo-400/15 gap-1"
        >
          {(
            [
              ['facts', `Сохранённые сведения (${memoryEntries.length})`],
              ['dialogs', `Продолжить диалоги (${conversations.length})`],
              ['settings', 'Настройки памяти'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={section === id}
              onClick={() => setSection(id)}
              className={`min-h-[42px] px-4 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                section === id
                  ? 'bg-gradient-to-r from-blue-600/35 to-violet-600/35 border border-blue-400/35 text-white'
                  : 'text-[#9894C2] hover:text-white border border-transparent'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* SECTION 1: Saved Long-Term Memory Facts */}
        {section === 'facts' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left: Manual Consent-Based Add */}
            <form
              onSubmit={handleManualAdd}
              className="lg:col-span-5 rounded-2xl bg-[#0F0D22] border border-indigo-400/15 p-5 space-y-4"
            >
              <div className="flex items-center gap-2.5">
                <Brain className="w-4 h-4 text-blue-400 shrink-0" />
                <h2 className="font-display text-base font-semibold text-white">
                  Добавить сведение вручную
                </h2>
              </div>

              <p className="text-xs text-[#9894C2] leading-relaxed">
                Личные данные не сохраняются автоматически без вашего согласия. Добавляйте
                сюда только то, что хотите передавать ассистенту в будущих диалогах.
              </p>

              <div>
                <label className="block text-xs text-[#B4B0DA] mb-1.5">
                  Что запомнить
                </label>
                <textarea
                  rows={3}
                  value={newContent}
                  onChange={(e) => setNewContent(e.target.value)}
                  placeholder="Например: Меня зовут Алексей, я разрабатываю проект на TypeScript и Python..."
                  className="w-full rounded-xl bg-[#080714] border border-indigo-400/20 px-3 py-2.5 text-base sm:text-sm text-white placeholder-[#666194] focus:outline-none focus:border-blue-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-[#B4B0DA] mb-1.5">
                    Категория
                  </label>
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value as MemoryCategory)}
                    className="w-full min-h-[44px] rounded-xl bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-blue-500"
                  >
                    {Object.entries(MEMORY_CATEGORY_LABELS).map(([k, label]) => (
                      <option key={k} value={k}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-[#B4B0DA] mb-1.5">
                    Где использовать
                  </label>
                  <select
                    value={newAllowedModes}
                    onChange={(e) =>
                      setNewAllowedModes(e.target.value as MemoryAllowedModes)
                    }
                    className="w-full min-h-[44px] rounded-xl bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-blue-500"
                  >
                    <option value="offline-only">Только Офлайн (на устройстве)</option>
                    <option value="both">Офлайн и Онлайн</option>
                    <option value="online-only">Только Онлайн</option>
                  </select>
                </div>
              </div>

              <SotaButton
                type="submit"
                variant="primary"
                size="md"
                disabled={!newContent.trim()}
                icon={<Plus className="w-4 h-4" />}
                className="w-full min-h-[44px]"
              >
                Разрешить и сохранить
              </SotaButton>
            </form>

            {/* Right: Saved Memory List */}
            <section className="lg:col-span-7 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-[#666194] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Поиск по сохранённым сведениям..."
                    className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-xl bg-[#0F0D22] border border-indigo-400/20 text-base sm:text-xs text-white placeholder-[#666194] focus:outline-none focus:border-blue-500"
                  />
                </div>

                {memoryEntries.length > 0 && (
                  <div className="shrink-0">
                    {confirmClearAll ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            onClearAllMemory();
                            setConfirmClearAll(false);
                          }}
                          className="min-h-[44px] px-3 rounded-xl bg-red-600/25 border border-red-400/40 text-xs font-medium text-red-200 cursor-pointer"
                        >
                          Удалить всё
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmClearAll(false)}
                          className="min-h-[44px] px-3 rounded-xl bg-[#0F0D22] border border-indigo-400/20 text-xs text-[#9894C2] hover:text-white cursor-pointer"
                        >
                          Отмена
                        </button>
                      </div>
                    ) : (
                      <SotaButton
                        variant="ghost"
                        size="sm"
                        icon={<Trash2 className="w-3.5 h-3.5" />}
                        onClick={() => setConfirmClearAll(true)}
                        className="min-h-[44px]"
                      >
                        Очистить память
                      </SotaButton>
                    )}
                  </div>
                )}
              </div>

              {/* Category filter */}
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setCategoryFilter('all')}
                  className={`min-h-[38px] px-3 rounded-lg text-xs font-medium border cursor-pointer ${
                    categoryFilter === 'all'
                      ? 'bg-indigo-500/25 border-blue-400/40 text-white'
                      : 'bg-[#0F0D22] border-indigo-400/15 text-[#9894C2] hover:text-white'
                  }`}
                >
                  Все
                </button>
                {(Object.entries(MEMORY_CATEGORY_LABELS) as Array<[MemoryCategory, string]>).map(
                  ([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setCategoryFilter(key)}
                      className={`min-h-[38px] px-3 rounded-lg text-xs font-medium border cursor-pointer ${
                        categoryFilter === key
                          ? 'bg-indigo-500/25 border-blue-400/40 text-white'
                          : 'bg-[#0F0D22] border-indigo-400/15 text-[#9894C2] hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  )
                )}
              </div>

              {filteredEntries.length === 0 ? (
                <div className="rounded-2xl bg-[#0F0D22] border border-indigo-400/15 p-8 text-center">
                  <Brain className="w-8 h-8 text-[#666194] mx-auto mb-3" />
                  <div className="text-sm font-medium text-white">
                    {memoryEntries.length === 0
                      ? 'В долговременной памяти пока ничего не сохранено'
                      : 'Ничего не найдено по фильтру'}
                  </div>
                  <p className="mt-1.5 text-xs text-[#9894C2] max-w-md mx-auto leading-relaxed">
                    Вы можете сохранять важные сведения вручную слева или разрешить сохранение прямо во время общения в чате.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  <AnimatePresence initial={false}>
                    {filteredEntries.map((entry) => {
                      const isEditing = editingId === entry.id;
                      return (
                        <motion.article
                          key={entry.id}
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -6 }}
                          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                          className={`rounded-2xl bg-[#0F0D22] border p-4 space-y-3 ${
                            entry.enabled
                              ? 'border-indigo-400/20'
                              : 'border-indigo-400/10 opacity-70'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0 flex-1 space-y-1.5">
                              <div className="flex flex-wrap items-center gap-2 text-xs text-[#9894C2] tabular-nums">
                                <span className="text-blue-300 font-medium">
                                  {MEMORY_CATEGORY_LABELS[entry.category]}
                                </span>
                                <span aria-hidden="true">·</span>
                                <span>{MODE_LABELS[entry.allowedModes]}</span>
                                <span aria-hidden="true">·</span>
                                <span>
                                  {new Date(entry.consentedAt).toLocaleDateString('ru-RU')}
                                </span>
                              </div>

                              {isEditing ? (
                                <div className="space-y-2 pt-1">
                                  <textarea
                                    rows={2}
                                    value={editValue}
                                    onChange={(e) => setEditValue(e.target.value)}
                                    className="w-full rounded-xl bg-[#080714] border border-blue-500/50 px-3 py-2 text-base sm:text-sm text-white focus:outline-none"
                                  />
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (editValue.trim()) {
                                          onUpdateMemoryEntry(entry.id, {
                                            content: editValue.trim(),
                                          });
                                        }
                                        setEditingId(null);
                                      }}
                                      className="min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-lg bg-blue-600/30 border border-blue-400/40 text-xs text-white cursor-pointer"
                                    >
                                      <Check className="w-3.5 h-3.5" />
                                      <span>Сохранить</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingId(null)}
                                      className="min-h-[38px] inline-flex items-center gap-1.5 px-3 rounded-lg bg-[#080714] border border-indigo-400/20 text-xs text-[#9894C2] hover:text-white cursor-pointer"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                      <span>Отмена</span>
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <p className="text-sm text-[#ECEBFF] leading-relaxed">
                                  {entry.content}
                                </p>
                              )}

                              {entry.sourceConversationTitle && (
                                <div className="text-[11px] text-[#7C77AD]">
                                  Источник:{' '}
                                  {entry.sourceConversationId ? (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onSelectConversation(entry.sourceConversationId!)
                                      }
                                      className="text-blue-400 hover:text-blue-300 underline underline-offset-2 cursor-pointer"
                                    >
                                      {entry.sourceConversationTitle}
                                    </button>
                                  ) : (
                                    entry.sourceConversationTitle
                                  )}
                                </div>
                              )}
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingId(entry.id);
                                  setEditValue(entry.content);
                                }}
                                aria-label="Редактировать сведение"
                                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#9894C2] hover:text-white hover:bg-indigo-500/15 cursor-pointer"
                              >
                                <Pencil className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => onDeleteMemoryEntry(entry.id)}
                                aria-label="Удалить сведение"
                                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-[#9894C2] hover:text-red-300 hover:bg-red-500/15 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>

                          <div className="pt-2 border-t border-indigo-400/10 flex flex-wrap items-center justify-between gap-3 text-xs">
                            <label className="inline-flex items-center gap-2 text-[#B4B0DA] cursor-pointer min-h-[36px]">
                              <input
                                type="checkbox"
                                checked={entry.enabled}
                                onChange={() => onToggleMemoryEntry(entry.id)}
                                className="w-4 h-4 accent-blue-500"
                              />
                              <span>
                                {entry.enabled
                                  ? 'Учитывать в диалогах'
                                  : 'Отключено (не передаётся модели)'}
                              </span>
                            </label>

                            <select
                              value={entry.allowedModes}
                              onChange={(e) =>
                                onUpdateMemoryEntry(entry.id, {
                                  allowedModes: e.target.value as MemoryAllowedModes,
                                })
                              }
                              aria-label="Режим доступа для записи памяти"
                              className="min-h-[36px] rounded-lg bg-[#080714] border border-indigo-400/20 px-2.5 py-1 text-xs text-white focus:outline-none focus:border-blue-500"
                            >
                              <option value="offline-only">Только Офлайн</option>
                              <option value="both">Офлайн и Онлайн</option>
                              <option value="online-only">Только Онлайн</option>
                            </select>
                          </div>
                        </motion.article>
                      );
                    })}
                  </AnimatePresence>
                </div>
              )}
            </section>
          </div>
        )}

        {/* SECTION 2: Continue Previous Dialogs */}
        {section === 'dialogs' && (
          <section className="space-y-4">
            <div className="relative max-w-md">
              <Search className="w-4 h-4 text-[#666194] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={dialogSearch}
                onChange={(e) => setDialogSearch(e.target.value)}
                placeholder="Найти диалог для продолжения..."
                className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-xl bg-[#0F0D22] border border-indigo-400/20 text-base sm:text-xs text-white placeholder-[#666194] focus:outline-none focus:border-blue-500"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {sortedDialogs.map((conv) => {
                const lastMsg = [...conv.messages]
                  .reverse()
                  .find((m) => m.role === 'user' || m.role === 'assistant');
                const isCurrent = conv.id === activeConversation?.id;

                return (
                  <article
                    key={conv.id}
                    className={`rounded-2xl bg-[#0F0D22] border p-5 flex flex-col justify-between gap-4 ${
                      isCurrent ? 'border-blue-500/45' : 'border-indigo-400/15'
                    }`}
                  >
                    <div className="space-y-2 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          {conv.pinned && (
                            <Pin className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                          )}
                          <h3 className="text-sm font-semibold text-white truncate">
                            {conv.title}
                          </h3>
                        </div>
                        <span className="text-xs text-[#7C77AD] tabular-nums shrink-0">
                          {new Date(conv.updatedAt).toLocaleDateString('ru-RU')}
                        </span>
                      </div>

                      <div className="text-xs text-[#9894C2] tabular-nums">
                        {conv.messages.length} сообщений
                        {isCurrent ? ' · Текущий активный диалог' : ''}
                      </div>

                      <p className="text-xs text-[#B4B0DA] line-clamp-2 leading-relaxed">
                        {lastMsg
                          ? lastMsg.content
                          : 'Сообщений пока нет — начните или продолжите диалог.'}
                      </p>
                    </div>

                    <div className="pt-2 border-t border-indigo-400/10 flex justify-end">
                      <SotaButton
                        variant={isCurrent ? 'secondary' : 'primary'}
                        size="sm"
                        icon={<ArrowRight className="w-3.5 h-3.5" />}
                        onClick={() => onSelectConversation(conv.id)}
                        className="min-h-[44px]"
                      >
                        {isCurrent ? 'Вернуться в чат' : 'Продолжить диалог'}
                      </SotaButton>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        {/* SECTION 3: Memory Settings & Online/Offline Readiness */}
        {section === 'settings' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
            <section className="rounded-2xl bg-[#0F0D22] border border-indigo-400/15 p-5 space-y-4">
              <h2 className="font-display text-base font-semibold text-white">
                Правила и глубина памяти
              </h2>

              <label className="flex items-start gap-3 p-3 rounded-xl bg-[#080714] border border-indigo-400/15 cursor-pointer">
                <input
                  type="checkbox"
                  checked={memoryConfig.rememberCurrentConversation}
                  onChange={(e) =>
                    onUpdateMemoryConfig({
                      rememberCurrentConversation: e.target.checked,
                    })
                  }
                  className="mt-0.5 w-4 h-4 accent-blue-500"
                />
                <div className="text-xs space-y-0.5">
                  <div className="text-white font-medium">
                    Запоминать контекст текущего разговора
                  </div>
                  <p className="text-[#9894C2]">
                    Предыдущие реплики беседы передаются модели для связного продолжения диалога.
                  </p>
                </div>
              </label>

              <div>
                <label className="block text-xs text-[#B4B0DA] mb-1.5">
                  Глубина памяти в текущем диалоге
                </label>
                <select
                  value={memoryConfig.maxContextTurns}
                  onChange={(e) =>
                    onUpdateMemoryConfig({ maxContextTurns: Number(e.target.value) })
                  }
                  className="w-full min-h-[44px] rounded-xl bg-[#080714] border border-indigo-400/20 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-blue-500"
                >
                  <option value={6}>Последние 6 пар сообщений</option>
                  <option value={12}>Последние 12 пар сообщений</option>
                  <option value={20}>Последние 20 пар сообщений</option>
                  <option value={40}>Последние 40 пар сообщений</option>
                  <option value={0}>Максимум по окну токенов модели</option>
                </select>
              </div>

              <label className="flex items-start gap-3 p-3 rounded-xl bg-[#080714] border border-indigo-400/15 cursor-pointer">
                <input
                  type="checkbox"
                  checked={memoryConfig.useLongTermMemory}
                  onChange={(e) =>
                    onUpdateMemoryConfig({ useLongTermMemory: e.target.checked })
                  }
                  className="mt-0.5 w-4 h-4 accent-blue-500"
                />
                <div className="text-xs space-y-0.5">
                  <div className="text-white font-medium">
                    Использовать сохранённые сведения в новых и прошлых диалогах
                  </div>
                  <p className="text-[#9894C2]">
                    Включённые записи из памяти добавляются в системный контекст модели.
                  </p>
                </div>
              </label>

              <label className="flex items-start gap-3 p-3 rounded-xl bg-[#080714] border border-indigo-400/15 cursor-pointer">
                <input
                  type="checkbox"
                  checked={memoryConfig.suggestMemorySave}
                  onChange={(e) =>
                    onUpdateMemoryConfig({ suggestMemorySave: e.target.checked })
                  }
                  className="mt-0.5 w-4 h-4 accent-violet-500"
                />
                <div className="text-xs space-y-0.5">
                  <div className="text-white font-medium">
                    Предлагать сохранение важных сведений по разрешению
                  </div>
                  <p className="text-[#9894C2]">
                    Если в чате встречаются важные факты, система спросит ваше согласие. Без подтверждения ничего не сохраняется.
                  </p>
                </div>
              </label>
            </section>

            <section className="rounded-2xl bg-[#0F0D22] border border-indigo-400/15 p-5 space-y-4">
              <h2 className="font-display text-base font-semibold text-white">
                Работа памяти в режимах «Офлайн» и «Онлайн»
              </h2>

              <label className="flex items-start gap-3 p-3.5 rounded-xl bg-[#080714] border border-indigo-400/15 cursor-pointer">
                <input
                  type="checkbox"
                  checked={memoryConfig.allowInOfflineMode}
                  onChange={(e) =>
                    onUpdateMemoryConfig({ allowInOfflineMode: e.target.checked })
                  }
                  className="mt-0.5 w-4 h-4 accent-violet-500"
                />
                <div className="text-xs space-y-1">
                  <div className="flex items-center gap-2 text-white font-medium">
                    <HardDrive className="w-3.5 h-3.5 text-violet-400" />
                    <span>Офлайн-режим (локальное устройство)</span>
                  </div>
                  <p className="text-[#9894C2] leading-relaxed">
                    Данные хранятся локально в браузере на этом устройстве и работают без интернета. Разрешённые сведения передаются вашей локальной модели.
                  </p>
                </div>
              </label>

              <label className="flex items-start gap-3 p-3.5 rounded-xl bg-[#080714] border border-indigo-400/15 cursor-pointer">
                <input
                  type="checkbox"
                  checked={memoryConfig.allowInOnlineMode}
                  onChange={(e) =>
                    onUpdateMemoryConfig({ allowInOnlineMode: e.target.checked })
                  }
                  className="mt-0.5 w-4 h-4 accent-blue-500"
                />
                <div className="text-xs space-y-1">
                  <div className="flex items-center gap-2 text-white font-medium">
                    <Globe className="w-3.5 h-3.5 text-blue-400" />
                    <span>Онлайн-режим (облачная модель)</span>
                  </div>
                  <p className="text-[#9894C2] leading-relaxed">
                    По умолчанию выключено для защиты приватности. Включите, если хотите передавать сохранённые сведения выбранному вами облачному API.
                  </p>
                </div>
              </label>

              <div className="rounded-xl bg-[#080714] border border-amber-400/20 p-3.5 text-xs text-[#9894C2] flex items-start gap-2.5 leading-relaxed">
                <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <div>
                  Межустройственная облачная синхронизация памяти между телефоном и ПК пока
                  не подключена и не имитируется; все записи надёжно сохраняются локально на
                  устройстве с поддержкой экспорта JSON.
                </div>
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
};
