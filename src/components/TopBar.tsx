import React from 'react';
import { Menu, Settings } from 'lucide-react';
import type { TransformerConfig, WorkspaceTab } from '../types/sota';
import { SotaButton } from './SotaButton';

interface TopBarProps {
  activeTab: WorkspaceTab;
  activeConversationTitle?: string;
  transformerConfig: TransformerConfig;
  onOpenMobileMenu: () => void;
  onOpenSettingsTab: () => void;
}

const TAB_TITLES: Record<WorkspaceTab, string> = {
  chat: 'Чат с ИИ',
  memory: 'Память и диалоги',
  texts: 'Тексты',
  images: 'Изображения',
  video: 'Видео',
  transformer: 'Модель Transformer',
  settings: 'Настройки',
};

export const TopBar: React.FC<TopBarProps> = ({
  activeTab,
  activeConversationTitle,
  transformerConfig,
  onOpenMobileMenu,
  onOpenSettingsTab,
}) => {
  const isOnline = transformerConfig.operatingMode === 'online';
  const activeState = isOnline
    ? transformerConfig.onlineConnectionState
    : transformerConfig.connectionState;
  const modeName = isOnline ? 'Онлайн' : 'Офлайн';
  const statusText =
    activeState === 'connected'
      ? `${modeName} · Подключено`
      : `${modeName} · Модель не подключена`;

  return (
    <header className="h-13 lg:h-14 shrink-0 flex items-center justify-between gap-3 px-3 sm:px-4 lg:px-6 bg-[#0C0A1C] border-b border-indigo-400/15">
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Открыть навигацию и историю"
          className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center -ml-1 rounded-lg text-[#9894C2] hover:text-white hover:bg-indigo-500/15 cursor-pointer"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2 min-w-0 text-sm">
          <span className="font-display font-semibold text-white whitespace-nowrap shrink-0">
            {TAB_TITLES[activeTab]}
          </span>
          {activeTab === 'chat' && activeConversationTitle && (
            <>
              <span className="text-[#666194] shrink-0 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="text-[#9894C2] truncate max-w-[140px] sm:max-w-[300px] hidden sm:inline">
                {activeConversationTitle}
              </span>
            </>
          )}
        </div>
      </div>

      <div className="hidden md:flex items-center gap-2 text-xs text-[#9894C2] whitespace-nowrap shrink-0">
        <span>{statusText}</span>
        <span aria-hidden="true">·</span>
        <span className="font-mono tabular-nums">
          d={transformerConfig.dModel} · L={transformerConfig.numLayers}
        </span>
      </div>

      <div className="shrink-0">
        <SotaButton
          variant="secondary"
          size="sm"
          icon={<Settings className="w-3.5 h-3.5" />}
          onClick={onOpenSettingsTab}
          className="min-h-[38px]"
        >
          Настройки
        </SotaButton>
      </div>
    </header>
  );
};
