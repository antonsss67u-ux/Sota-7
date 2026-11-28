export type WorkspaceTab =
  | 'chat'
  | 'texts'
  | 'images'
  | 'video'
  | 'transformer'
  | 'memory'
  | 'settings';

export type OperatingMode = 'offline' | 'online';
export type ResponseSpeedMode = 'fast' | 'deep';

export type ResponseLanguage = 'auto' | 'ru' | 'en' | 'de' | 'es' | 'fr' | 'zh';
export type ResponseStyle = 'detailed' | 'balanced' | 'concise';

export type MessageRole = 'user' | 'assistant' | 'system-notice';

export type MessageDeliveryStatus = 'streaming' | 'completed' | 'unconnected' | 'error';

export interface ChatMessage {
  id: string;
  role: MessageRole;
  content: string;
  createdAt: string;
  status: MessageDeliveryStatus;
  errorReason?: string;
  modelName?: string;
  tokensCount?: number;
  latencyMs?: number;
  attachmentName?: string;
  attachmentPreview?: string;
  retryPrompt?: string;
}

export interface Conversation {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  pinned: boolean;
  systemPrompt: string;
  responseLanguage: ResponseLanguage;
  responseStyle: ResponseStyle;
  temperature: number;
  maxTokens: number;
  messages: ChatMessage[];
}

export type TextFormat = 'article' | 'code' | 'script' | 'summary' | 'letter';
export type TextTone = 'neutral' | 'technical' | 'creative' | 'formal';

export interface TextDraft {
  id: string;
  title: string;
  format: TextFormat;
  tone: TextTone;
  targetLength: 'short' | 'medium' | 'long';
  systemInstruction: string;
  prompt: string;
  output: string | null;
  status: 'draft' | 'unconnected' | 'completed';
  createdAt: string;
}

export type ImageAspectRatio = '1:1' | '16:9' | '9:16' | '4:3' | '3:4';
export type ImageQualityPreset = 'fast' | 'balanced' | 'high';
export type ImageResolutionPreset =
  | '512x512'
  | '768x768'
  | '1024x1024'
  | '1024x576'
  | '576x1024'
  | '1024x768';
export type ImageModelProtocol =
  | 'sota-image-native'
  | 'a1111-webui'
  | 'comfyui-api'
  | 'custom-rest';

export interface ImageDraft {
  id: string;
  prompt: string;
  negativePrompt: string;
  aspectRatio: ImageAspectRatio;
  quality?: ImageQualityPreset;
  resolution?: ImageResolutionPreset;
  width?: number;
  height?: number;
  stylePreset: 'photoreal' | 'editorial' | 'concept-art' | 'architecture' | '3d-render';
  steps: number;
  cfgScale: number;
  seed: number;
  status: 'generating' | 'queued' | 'unconnected' | 'error' | 'completed';
  imageUrl?: string;
  errorMessage?: string;
  latencyMs?: number;
  referenceImageName?: string;
  referenceImageDataUrl?: string;
  createdAt: string;
}

export interface ImageModelConfig {
  modelName: string;
  endpointUrl: string;
  onlineEndpointUrl: string;
  protocol: ImageModelProtocol;
  defaultQuality: ImageQualityPreset;
  defaultResolution: ImageResolutionPreset;
  connectionState: ConnectionState;
  lastCheckedAt: string | null;
  lastProbeMessage: string | null;
  lastLatencyMs: number | null;
}

export interface ImageGenerationResponse {
  ok: boolean;
  reason?: 'not_configured' | 'unreachable' | 'upstream_error';
  message: string;
  imageUrl?: string;
  latencyMs?: number;
  modelName?: string;
}

export type CameraMotion = 'static' | 'pan-left' | 'pan-right' | 'dolly-in' | 'orbit';
export type VideoFormat = 'mp4' | 'webm';
export type VideoQuality = 'draft-480p' | 'hd-720p' | 'fhd-1080p';
export type VideoGenerationMode = 'text-to-video' | 'image-to-video';
export type VideoCinematicStyle =
  | 'cinematic'
  | 'realistic'
  | 'sci-fi'
  | 'anime'
  | 'documentary';

export interface VideoDraft {
  id: string;
  generationMode?: VideoGenerationMode;
  cinematicStyle?: VideoCinematicStyle;
  prompt: string;
  negativePrompt: string;
  aspectRatio: '16:9' | '9:16' | '1:1' | '21:9';
  resolution: '480p' | '720p' | '1080p';
  quality: VideoQuality;
  format: VideoFormat;
  durationSec: number;
  fps: 24 | 30 | 60;
  cameraMotion: CameraMotion;
  motionIntensity: number;
  seed: number;
  referenceFrameName?: string;
  referenceFrameDataUrl?: string;
  status: 'queued' | 'unconnected' | 'error' | 'completed';
  videoUrl?: string;
  errorMessage?: string;
  latencyMs?: number;
  createdAt: string;
}

export type VideoModelProtocol = 'sota-video-native' | 'comfyui-api' | 'custom-rest';

export interface VideoModelConfig {
  modelName: string;
  endpointUrl: string;
  onlineEndpointUrl: string;
  protocol: VideoModelProtocol;
  defaultQuality: VideoQuality;
  defaultFormat: VideoFormat;
  defaultAspectRatio: '16:9' | '9:16' | '1:1' | '21:9';
  defaultDurationSec: number;
  defaultFps: 24 | 30 | 60;
  connectionState: ConnectionState;
  lastCheckedAt: string | null;
  lastProbeMessage: string | null;
  lastLatencyMs: number | null;
}

export type LanguageModelProfileId =
  | 'sota-online-gemini'
  | 'sota-scratch-transformer'
  | 'local-ollama-runtime'
  | 'online-custom-cloud';

export interface TextGenerationDefaults {
  defaultLanguage: ResponseLanguage;
  defaultStyle: ResponseStyle;
  defaultTemperature: number;
  defaultMaxTokens: number;
  defaultSystemPrompt: string;
}

export interface LocalModelFileEntry {
  id: string;
  fileName: string;
  sizeBytes: number;
  kind: 'weights' | 'tokenizer' | 'config' | 'other';
  addedAt: string;
  lastModified: number;
  isActive: boolean;
}

export interface ServerTrainingStatus {
  checkedAt: string;
  checkpointExists: boolean;
  checkpointSizeBytes: number;
  checkpointUpdatedAt: string | null;
  tokenizerExists: boolean;
  tokenizerSizeBytes: number;
  trainingState: 'not_started' | 'in_progress' | 'completed';
  currentStep: number;
  maxSteps: number;
  lastLoss: number | null;
  lastLr: number | null;
  filesOnServer: Array<{
    name: string;
    sizeBytes: number;
    modifiedAt: string;
  }>;
}

export type TransformerProtocol = 'sota-native' | 'openai-compatible' | 'gemini-server';
export type TransformerPrecision = 'fp32' | 'bf16' | 'fp16' | 'int8';
export type TokenizerKind = 'BPE (Byte-Level)' | 'SentencePiece Unigram' | 'Tiktoken Custom';
export type ConnectionState = 'not_configured' | 'checking' | 'connected' | 'unreachable';

export interface TransformerConfig {
  operatingMode: OperatingMode;
  speedMode: ResponseSpeedMode;
  selectedProfile: LanguageModelProfileId;
  modelName: string;
  endpointUrl: string;
  protocol: TransformerProtocol;
  onlineModelName: string;
  onlineEndpointUrl: string;
  onlineProtocol: TransformerProtocol;
  checkpointPath: string;
  tokenizerType: TokenizerKind;
  vocabSize: number;
  contextLength: number;
  dModel: number;
  numLayers: number;
  numHeads: number;
  dFf: number;
  dropout: number;
  precision: TransformerPrecision;
  tieWeights: boolean;
  useRoPE: boolean;
  useSwiGLU: boolean;
  connectionState: ConnectionState;
  onlineConnectionState: ConnectionState;
  lastCheckedAt: string | null;
  lastProbeMessage: string | null;
  onlineLastProbeMessage: string | null;
  lastLatencyMs: number | null;
}

export interface ProbeResponse {
  ok: boolean;
  status: number;
  latencyMs: number;
  message: string;
  serverInfo?: {
    model?: string;
    device?: string;
    parameters?: number;
  };
}

export interface InferenceResponse {
  ok: boolean;
  reason?: 'not_configured' | 'unreachable' | 'upstream_error';
  message: string;
  text?: string;
  tokensCount?: number;
  latencyMs?: number;
  modelName?: string;
}

export interface VideoGenerationResponse {
  ok: boolean;
  reason?: 'not_configured' | 'unreachable' | 'upstream_error';
  message: string;
  videoUrl?: string;
  latencyMs?: number;
}

export type SttEngine = 'browser-speech' | 'local-whisper-server';
export type TtsEngine = 'browser-synthesis' | 'local-tts-server';
export type VoiceMicState =
  | 'idle'
  | 'requesting_permission'
  | 'listening'
  | 'transcribing'
  | 'error';

export interface VoiceConfig {
  sttEngine: SttEngine;
  ttsEngine: TtsEngine;
  language: 'ru-RU' | 'en-US' | 'de-DE' | 'es-ES' | 'fr-FR' | 'zh-CN';
  selectedVoiceURI: string;
  speechRate: number;
  speechPitch: number;
  autoSpeakReplies: boolean;
  autoSendAfterSpeech: boolean;
  voiceServerUrl: string;
  localTtsVoice: string;
  voiceServerState: ConnectionState;
  voiceServerMessage: string | null;
}

export type MemoryCategory = 'profile' | 'project' | 'preference' | 'fact';
export type MemoryAllowedModes = 'both' | 'offline-only' | 'online-only';

export interface MemoryEntry {
  id: string;
  content: string;
  category: MemoryCategory;
  enabled: boolean;
  allowedModes: MemoryAllowedModes;
  sourceConversationId?: string;
  sourceConversationTitle?: string;
  consentedAt: string;
  updatedAt: string;
}

export interface MemoryConfig {
  rememberCurrentConversation: boolean;
  maxContextTurns: number;
  useLongTermMemory: boolean;
  suggestMemorySave: boolean;
  allowInOfflineMode: boolean;
  allowInOnlineMode: boolean;
}

export interface PendingMemoryCandidate {
  id: string;
  suggestedContent: string;
  category: MemoryCategory;
  reason: string;
  allowedModes: MemoryAllowedModes;
  sourceConversationId: string;
  sourceConversationTitle: string;
}

export type WatermarkCorner =
  | 'bottom-right'
  | 'bottom-left'
  | 'top-right'
  | 'top-left';

export interface WatermarkConfig {
  enabled: boolean;
  imageCorner: WatermarkCorner;
  opacity: number;
}
