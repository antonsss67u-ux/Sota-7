import React, { useMemo, useState } from 'react';
import {
  Brain,
  Check,
  Cpu,
  FileText,
  Film,
  Globe,
  HardDrive,
  Image as ImageIcon,
  MessageSquare,
  Pencil,
  Pin,
  Plus,
  Search,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type {
  Conversation,
  OperatingMode,
  TransformerConfig,
  WorkspaceTab,
} from '../types/sota';
import { SotaButton } from './SotaButton';
import { SotaCapsuleLogo } from './SotaCapsuleLogo';

interface SidebarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  conversations: Conversation[];
  activeConversationId: string;
  onSelectConversation: (id: string) => void;
  onCreateConversation: () => void;
  onRenameConversation: (id: string, title: string) => void;
  onTogglePinConversation: (id: string) => void;
  onDeleteConversation: (id: string) => void;
  onClearAllConversations: () => void;
  transformerConfig: TransformerConfig;
  onSetOperatingMode: (mode: OperatingMode) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: WorkspaceTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'chat', label: 'Чат', icon: MessageSquare },
  { id: 'memory', label: 'Память', icon: Brain },
  { id: 'texts', label: 'Тексты', icon: FileText },
  { id: 'images', label: 'Изображения', icon: ImageIcon },
  { id: 'video', label: 'Видео', icon: Film },
  { id: 'transformer', label: 'Модель Transformer', icon: Cpu },
  { id: 'settings', label: 'Настройки', icon: Settings },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  conversations,
  activeConversationId,
  onSelectConversation,
  onCreateConversation,
  onRenameConversation,
  onTogglePinConversation,
  onDeleteConversation,
  onClearAllConversations,
  transformerConfig,
  onSetOperatingMode,
  mobileOpen,
  onCloseMobile,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  const filteredConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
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
  }, [conversations, searchQuery]);

  const startEditing = (conv: Conversation, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingId(conv.id);
    setEditValue(conv.title);
  };

  const commitEditing = (id: string) => {
    if (editValue.trim()) {
      onRenameConversation(id, editValue.trim());
    }
    setEditingId(null);
  };

  const isOnline = transformerConfig.operatingMode === 'online';
  const activeConnState = isOnline
    ? transformerConfig.onlineConnectionState
    : transformerConfig.connectionState;
  const activeModelName = isOnline
    ? transformerConfig.onlineModelName || 'Облачная модель'
    : transformerConfig.modelName;

  const connectionLabel =
    activeConnState === 'connected'
      ? isOnline
        ? 'Онлайн · подключено'
        : 'Офлайн · на устройстве'
      : activeConnState === 'unreachable'
      ? 'Узел недоступен'
      : isOnline
      ? 'Онлайн · не настроено'
      : 'Офлайн · не запущено';

  const sidebarContent = (
    <div className="flex h-full flex-col bg-[#0C0A1C] text-[#ECEBFF] border-r border-indigo-400/15">
      {/* Brand Lockup */}
      <div className="flex items-center justify-between px-4 py-4 border-b border-indigo-400/10">
        <button
          type="button"
          onClick={() => {
            onSelectTab('chat');
            onCloseMobile();
          }}
          className="flex items-center gap-3 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-lg cursor-pointer"
        >
          <motion.div
            whileHover={{ rotate: -6, scale: 1.04 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
          >
            <SotaCapsuleLogo size={36} className="shrink-0" />
          </motion.div>
          <div className="min-w-0">
            <div className="font-display text-base font-bold tracking-tight text-white whitespace-nowrap">
              Sota AI 7.0
            </div>
            <div className="text-xs text-[#9894C2] whitespace-nowrap">
              Персональный ассистент
            </div>
          </div>
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Закрыть меню"
          className="lg:hidden p-2 rounded-lg text-[#9894C2] hover:text-white hover:bg-indigo-500/15 transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Primary Action + Online / Offline Mode Switcher */}
      <div className="px-4 pt-4 pb-3 space-y-3">
        <SotaButton
          variant="primary"
          size="md"
          icon={<Plus className="w-4 h-4" />}
          onClick={() => {
            onCreateConversation();
            onCloseMobile();
          }}
          className="w-full"
        >
          Новый диалог
        </SotaButton>

        {/* Online / Offline Switcher */}
        <div
          role="group"
          aria-label="Режим работы ИИ"
          className="grid grid-cols-2 p-1 rounded-xl bg-[#12102A] border border-indigo-400/15"
        >
          <button
            type="button"
            onClick={() => onSetOperatingMode('offline')}
            className={`relative flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              !isOnline ? 'text-white' : 'text-[#9894C2] hover:text-white'
            }`}
          >
            {!isOnline && (
              <motion.span
                layoutId="sota-mode-pill"
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className="absolute inset-0 rounded-lg bg-violet-600/35 border border-violet-400/35"
              />
            )}
            <HardDrive className="relative z-10 w-3.5 h-3.5 shrink-0" />
            <span className="relative z-10">Офлайн</span>
          </button>

          <button
            type="button"
            onClick={() => onSetOperatingMode('online')}
            className={`relative flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              isOnline ? 'text-white' : 'text-[#9894C2] hover:text-white'
            }`}
          >
            {isOnline && (
              <motion.span
                layoutId="sota-mode-pill"
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                className="absolute inset-0 rounded-lg bg-blue-600/35 border border-blue-400/35"
              />
            )}
            <Globe className="relative z-10 w-3.5 h-3.5 shrink-0" />
            <span className="relative z-10">Онлайн</span>
          </button>
        </div>
      </div>

      {/* Separate Studio Sections */}
      <nav aria-label="Разделы студии" className="px-3 pb-3 border-b border-indigo-400/10 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectTab(item.id);
                onCloseMobile();
              }}
              className={`relative w-full min-h-[44px] flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                isActive ? 'text-white' : 'text-[#9894C2] hover:text-white hover:bg-indigo-500/10'
              }`}
            >
              {isActive && (
                <motion.span
                  layoutId="sota-nav-active"
                  transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
                  className="absolute inset-0 rounded-lg bg-gradient-to-r from-blue-600/20 to-violet-600/20 border border-indigo-400/25"
                />
              )}
              <Icon
                className={`relative z-10 w-4 h-4 shrink-0 ${
                  isActive ? 'text-blue-400' : 'text-[#7C77AD]'
                }`}
              />
              <span className="relative z-10 truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Conversation History Header + Search */}
      <div className="px-4 pt-4 pb-2 flex items-center justify-between">
        <span className="text-xs font-medium text-[#9894C2]">История переписок</span>
        <span className="text-xs text-[#666194] tabular-nums">{conversations.length}</span>
      </div>

      <div className="px-3 pb-2">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[#666194] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Поиск по истории..."
            aria-label="Поиск по истории переписок"
            className="w-full min-h-[42px] pl-8 pr-3 py-2 text-base sm:text-xs rounded-lg bg-[#12102A] border border-indigo-400/15 text-[#ECEBFF] placeholder-[#666194] focus:outline-none focus:border-blue-500/60"
          />
        </div>
      </div>

      {/* History List */}
      <div className="flex-1 overflow-y-auto px-3 py-1 space-y-1">
        {filteredConversations.length === 0 ? (
          <div className="px-3 py-6 text-center text-xs text-[#666194]">
            Диалоги по запросу не найдены
          </div>
        ) : (
          filteredConversations.map((conv) => {
            const isSelected = activeTab === 'chat' && conv.id === activeConversationId;
            const isEditing = editingId === conv.id;

            return (
              <div
                key={conv.id}
                onClick={() => {
                  if (!isEditing) {
                    onSelectConversation(conv.id);
                    onCloseMobile();
                  }
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !isEditing) {
                    onSelectConversation(conv.id);
                    onCloseMobile();
                  }
                }}
                className={`group flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-sm transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-violet-600/20 text-white border border-violet-400/25'
                    : 'text-[#B4B0DA] hover:bg-indigo-500/10 hover:text-white border border-transparent'
                }`}
              >
                <div className="min-w-0 flex-1">
                  {isEditing ? (
                    <div
                      className="flex items-center gap-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="text"
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') commitEditing(conv.id);
                          if (e.key === 'Escape') setEditingId(null);
                        }}
                        autoFocus
                        className="w-full bg-[#080714] border border-blue-500/50 rounded px-2 py-1 text-xs text-white focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => commitEditing(conv.id)}
                        aria-label="Сохранить название"
                        className="p-1 text-blue-400 hover:text-blue-300 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="flex items-center gap-1.5 min-w-0">
                        {conv.pinned && (
                          <Pin className="w-3 h-3 text-violet-400 shrink-0" />
                        )}
                        <span className="truncate text-xs font-medium">{conv.title}</span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-[#666194] tabular-nums truncate">
                        {conv.messages.length} сообщ. ·{' '}
                        {new Date(conv.updatedAt).toLocaleDateString('ru-RU', {
                          day: '2-digit',
                          month: '2-digit',
                        })}
                      </div>
                    </>
                  )}
                </div>

                {!isEditing && (
                  <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onTogglePinConversation(conv.id);
                      }}
                      title={conv.pinned ? 'Открепить' : 'Закрепить'}
                      aria-label={conv.pinned ? 'Открепить диалог' : 'Закрепить диалог'}
                      className="p-1 rounded hover:bg-indigo-500/20 text-[#9894C2] hover:text-white cursor-pointer"
                    >
                      <Pin className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => startEditing(conv, e)}
                      title="Переименовать"
                      aria-label="Переименовать диалог"
                      className="p-1 rounded hover:bg-indigo-500/20 text-[#9894C2] hover:text-white cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteConversation(conv.id);
                      }}
                      title="Удалить"
                      aria-label="Удалить диалог"
                      className="p-1 rounded hover:bg-red-500/20 text-[#9894C2] hover:text-red-300 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Footer Actions & Model Link */}
      <div className="p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] lg:pb-3 border-t border-indigo-400/10 space-y-2">
        {conversations.length > 1 && (
          <div className="flex items-center justify-between px-1">
            {confirmClear ? (
              <div className="flex items-center gap-2 w-full">
                <button
                  type="button"
                  onClick={() => {
                    onClearAllConversations();
                    setConfirmClear(false);
                  }}
                  className="flex-1 py-1.5 text-xs font-medium rounded-lg bg-red-600/20 text-red-300 border border-red-500/30 hover:bg-red-600/30 cursor-pointer"
                >
                  Подтвердить
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="px-2.5 py-1.5 text-xs rounded-lg text-[#9894C2] hover:text-white cursor-pointer"
                >
                  Отмена
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="text-xs text-[#666194] hover:text-[#B4B0DA] transition-colors cursor-pointer"
              >
                Очистить историю
              </button>
            )}
          </div>
        )}

        <motion.button
          type="button"
          whileHover={{ y: -1 }}
          whileTap={{ scale: 0.99 }}
          transition={{ duration: 0.14 }}
          onClick={() => {
            onSelectTab('transformer');
            onCloseMobile();
          }}
          className="w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-[#12102A] border border-indigo-400/15 hover:border-indigo-400/35 transition-colors text-left cursor-pointer"
        >
          <div className="min-w-0">
            <div className="text-xs font-medium text-white truncate">
              {activeModelName}
            </div>
            <div className="text-[11px] text-[#9894C2] truncate">{connectionLabel}</div>
          </div>
          {isOnline ? (
            <Globe
              className={`w-4 h-4 shrink-0 ${
                activeConnState === 'connected' ? 'text-blue-400' : 'text-[#7C77AD]'
              }`}
            />
          ) : (
            <Cpu
              className={`w-4 h-4 shrink-0 ${
                activeConnState === 'connected' ? 'text-violet-400' : 'text-[#7C77AD]'
              }`}
            />
          )}
        </motion.button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block w-[276px] shrink-0 h-full">
        {sidebarContent}
      </aside>

      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              className="fixed inset-0 bg-black/70 backdrop-blur-xs"
              onClick={onCloseMobile}
            />
            <motion.aside
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 w-[280px] max-w-[85vw] h-full"
            >
              {sidebarContent}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
};
