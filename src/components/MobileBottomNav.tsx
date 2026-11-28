import React from 'react';
import {
  FileText,
  Film,
  Image as ImageIcon,
  MessageSquare,
  Settings,
} from 'lucide-react';
import type { WorkspaceTab } from '../types/sota';

interface MobileBottomNavProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
}

const MOBILE_TABS: Array<{
  id: WorkspaceTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'chat', label: 'Чат', icon: MessageSquare },
  { id: 'texts', label: 'Тексты', icon: FileText },
  { id: 'images', label: 'Фото', icon: ImageIcon },
  { id: 'video', label: 'Видео', icon: Film },
  { id: 'settings', label: 'Настройки', icon: Settings },
];

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  activeTab,
  onSelectTab,
}) => {
  return (
    <nav
      aria-label="Мобильная навигация"
      className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#0C0A1C]/95 backdrop-blur-md border-t border-indigo-400/20 pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-5 items-center h-14">
        {MOBILE_TABS.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 px-1 transition-colors cursor-pointer ${
                isActive ? 'text-white' : 'text-[#8F8BB8] hover:text-white'
              }`}
            >
              <Icon
                className={`w-5 h-5 shrink-0 ${
                  isActive ? 'text-blue-400' : 'text-[#7C77AD]'
                }`}
              />
              <span className="text-[10px] font-medium leading-none tracking-tight whitespace-nowrap">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
