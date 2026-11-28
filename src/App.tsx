/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ChatWorkspace } from './components/ChatWorkspace';
import { ImagesWorkspace } from './components/ImagesWorkspace';
import { MemoryWorkspace } from './components/MemoryWorkspace';
import { MobileBottomNav } from './components/MobileBottomNav';
import { SettingsWorkspace } from './components/SettingsWorkspace';
import { Sidebar } from './components/Sidebar';
import { TextsWorkspace } from './components/TextsWorkspace';
import { TopBar } from './components/TopBar';
import { TransformerStudio } from './components/TransformerStudio';
import { VideoStudio } from './components/VideoStudio';
import { useSotaStore } from './hooks/useSotaStore';

export default function App() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const {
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
  } = useSotaStore();

  return (
    <div className="flex h-[100dvh] w-full overflow-hidden bg-[#080714] text-[#ECEBFF]">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        conversations={conversations}
        activeConversationId={resolvedActiveId}
        onSelectConversation={selectConversation}
        onCreateConversation={() => createConversation()}
        onRenameConversation={renameConversation}
        onTogglePinConversation={togglePinConversation}
        onDeleteConversation={deleteConversation}
        onClearAllConversations={clearAllConversations}
        transformerConfig={transformerConfig}
        onSetOperatingMode={setOperatingMode}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden pb-[calc(3.5rem+env(safe-area-inset-bottom))] lg:pb-0">
        <TopBar
          activeTab={activeTab}
          activeConversationTitle={activeConversation?.title}
          transformerConfig={transformerConfig}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onOpenSettingsTab={() => setActiveTab('settings')}
        />

        <main className="flex-1 min-h-0 overflow-hidden relative">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
              className="h-full w-full"
            >
              {activeTab === 'chat' && (
                <ChatWorkspace
                  conversation={activeConversation}
                  conversations={conversations}
                  transformerConfig={transformerConfig}
                  onlineApiKey={onlineApiKey}
                  onSelectConversation={selectConversation}
                  onAppendMessage={appendMessage}
                  onDeleteMessage={deleteMessage}
                  onReplaceMessage={replaceMessage}
                  onUpdateMessage={updateMessage}
                  onClearMessages={clearConversationMessages}
                  onUpdateSettings={updateConversationSettings}
                  onOpenTransformerTab={() => setActiveTab('transformer')}
                  onOpenTextsTab={() => setActiveTab('texts')}
                  onOpenImagesTab={() => setActiveTab('images')}
                  onOpenVideoTab={() => setActiveTab('video')}
                  onOpenMemoryTab={() => setActiveTab('memory')}
                  onSwitchToOnline={() => setOperatingMode('online')}
                  onSetSpeedMode={setSpeedMode}
                  memoryEntries={memoryEntries}
                  memoryConfig={memoryConfig}
                  onAddMemoryEntry={addMemoryEntry}
                  voiceConfig={voiceConfig}
                  onUpdateVoiceConfig={updateVoiceConfig}
                />
              )}

              {activeTab === 'memory' && (
                <MemoryWorkspace
                  memoryEntries={memoryEntries}
                  memoryConfig={memoryConfig}
                  operatingMode={transformerConfig.operatingMode}
                  conversations={conversations}
                  activeConversation={activeConversation}
                  onAddMemoryEntry={addMemoryEntry}
                  onUpdateMemoryEntry={updateMemoryEntry}
                  onToggleMemoryEntry={toggleMemoryEntry}
                  onDeleteMemoryEntry={deleteMemoryEntry}
                  onClearAllMemory={clearAllMemory}
                  onUpdateMemoryConfig={updateMemoryConfig}
                  onSelectConversation={selectConversation}
                />
              )}

              {activeTab === 'texts' && (
                <TextsWorkspace
                  textDrafts={textDrafts}
                  transformerConfig={transformerConfig}
                  onlineApiKey={onlineApiKey}
                  onAddTextDraft={addTextDraft}
                  onDeleteTextDraft={deleteTextDraft}
                  onOpenTransformerTab={() => setActiveTab('transformer')}
                />
              )}

              {activeTab === 'images' && (
                <ImagesWorkspace
                  imageDrafts={imageDrafts}
                  imageModelConfig={imageModelConfig}
                  operatingMode={transformerConfig.operatingMode}
                  onlineImageApiKey={onlineImageApiKey}
                  watermarkConfig={watermarkConfig}
                  onSetOnlineImageApiKey={setOnlineImageApiKey}
                  onUpdateImageModelConfig={updateImageModelConfig}
                  onAddImageDraft={addImageDraft}
                  onDeleteImageDraft={deleteImageDraft}
                  onOpenSettingsTab={() => setActiveTab('settings')}
                />
              )}

              {activeTab === 'video' && (
                <VideoStudio
                  videoDrafts={videoDrafts}
                  videoModelConfig={videoModelConfig}
                  operatingMode={transformerConfig.operatingMode}
                  onlineVideoApiKey={onlineVideoApiKey}
                  watermarkConfig={watermarkConfig}
                  onSetOnlineVideoApiKey={setOnlineVideoApiKey}
                  onUpdateVideoModelConfig={updateVideoModelConfig}
                  onAddVideoDraft={addVideoDraft}
                  onDeleteVideoDraft={deleteVideoDraft}
                  onOpenSettingsTab={() => setActiveTab('settings')}
                />
              )}

              {activeTab === 'transformer' && (
                <TransformerStudio
                  config={transformerConfig}
                  onlineApiKey={onlineApiKey}
                  onSetOnlineApiKey={setOnlineApiKey}
                  onSetOperatingMode={setOperatingMode}
                  onUpdateConfig={updateTransformerConfig}
                  onResetConfig={resetTransformerConfig}
                />
              )}

              {activeTab === 'settings' && (
                <SettingsWorkspace
                  transformerConfig={transformerConfig}
                  onlineApiKey={onlineApiKey}
                  onSetOnlineApiKey={setOnlineApiKey}
                  onSetOperatingMode={setOperatingMode}
                  onUpdateTransformerConfig={updateTransformerConfig}
                  textDefaults={textDefaults}
                  onUpdateTextDefaults={updateTextDefaults}
                  videoModelConfig={videoModelConfig}
                  onlineVideoApiKey={onlineVideoApiKey}
                  onSetOnlineVideoApiKey={setOnlineVideoApiKey}
                  onUpdateVideoModelConfig={updateVideoModelConfig}
                  localModelFiles={localModelFiles}
                  onAddLocalModelFile={addLocalModelFile}
                  onSetActiveLocalModelFile={setActiveLocalModelFile}
                  onRemoveLocalModelFile={removeLocalModelFile}
                  voiceConfig={voiceConfig}
                  onUpdateVoiceConfig={updateVoiceConfig}
                  memoryEntries={memoryEntries}
                  memoryConfig={memoryConfig}
                  onUpdateMemoryConfig={updateMemoryConfig}
                  watermarkConfig={watermarkConfig}
                  onUpdateWatermarkConfig={updateWatermarkConfig}
                  onOpenMemoryTab={() => setActiveTab('memory')}
                  onOpenTransformerTab={() => setActiveTab('transformer')}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      <MobileBottomNav activeTab={activeTab} onSelectTab={setActiveTab} />
    </div>
  );
}
