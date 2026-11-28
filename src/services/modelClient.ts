import {
  generateImageWithModel,
  generateVideoWithModel,
  probeImageEndpoint,
  probeVideoEndpoint,
  sotaTransformerEngine,
  type TransformerStreamCallbacks,
} from '../modules/transformerEngine';
import type {
  ChatMessage,
  ImageDraft,
  ImageGenerationResponse,
  ImageModelConfig,
  InferenceResponse,
  OperatingMode,
  ProbeResponse,
  ResponseLanguage,
  ResponseStyle,
  ServerTrainingStatus,
  TransformerConfig,
  VideoDraft,
  VideoGenerationResponse,
  VideoModelConfig,
} from '../types/sota';

export async function probeTransformerEndpoint(
  config: TransformerConfig,
  onlineApiKey?: string
): Promise<ProbeResponse> {
  return sotaTransformerEngine.probe(config, onlineApiKey);
}

export async function sendToCustomTransformer(params: {
  config: TransformerConfig;
  onlineApiKey?: string;
  messages: Array<Pick<ChatMessage, 'role' | 'content'>>;
  systemPrompt?: string;
  memoryContextText?: string;
  rememberCurrentConversation?: boolean;
  maxContextTurns?: number;
  responseLanguage?: ResponseLanguage;
  responseStyle?: ResponseStyle;
  temperature?: number;
  maxTokens?: number;
}): Promise<InferenceResponse> {
  return sotaTransformerEngine.generate(params);
}

export async function streamToCustomTransformer(
  params: {
    config: TransformerConfig;
    onlineApiKey?: string;
    messages: Array<Pick<ChatMessage, 'role' | 'content'>>;
    systemPrompt?: string;
    memoryContextText?: string;
    rememberCurrentConversation?: boolean;
    maxContextTurns?: number;
    responseLanguage?: ResponseLanguage;
    responseStyle?: ResponseStyle;
    temperature?: number;
    maxTokens?: number;
  },
  callbacks?: TransformerStreamCallbacks
): Promise<InferenceResponse> {
  return sotaTransformerEngine.stream(params, callbacks);
}

export async function probeDedicatedImageModel(
  imageConfig: ImageModelConfig,
  operatingMode: OperatingMode,
  onlineApiKey?: string
): Promise<ProbeResponse> {
  return probeImageEndpoint(imageConfig, operatingMode, onlineApiKey);
}

export async function requestRealImageGeneration(params: {
  imageConfig: ImageModelConfig;
  operatingMode: OperatingMode;
  onlineApiKey?: string;
  watermarkEnabled?: boolean;
  draft: Omit<ImageDraft, 'id' | 'status' | 'createdAt'>;
}): Promise<ImageGenerationResponse> {
  return generateImageWithModel(params);
}

export async function probeDedicatedVideoModel(
  videoConfig: VideoModelConfig,
  operatingMode: OperatingMode,
  onlineApiKey?: string
): Promise<ProbeResponse> {
  return probeVideoEndpoint(videoConfig, operatingMode, onlineApiKey);
}

export async function requestRealVideoGeneration(params: {
  videoConfig: VideoModelConfig;
  operatingMode: OperatingMode;
  onlineApiKey?: string;
  watermarkEnabled?: boolean;
  draft: Omit<VideoDraft, 'id' | 'status' | 'createdAt'>;
}): Promise<VideoGenerationResponse> {
  return generateVideoWithModel(params);
}

export async function checkGatewayHealth(): Promise<{
  ok: boolean;
  latencyMs: number;
}> {
  const startedAt = Date.now();
  try {
    const res = await fetch('/api/health');
    return {
      ok: res.ok,
      latencyMs: Date.now() - startedAt,
    };
  } catch {
    return {
      ok: false,
      latencyMs: Date.now() - startedAt,
    };
  }
}

export async function fetchTrainingStatus(): Promise<ServerTrainingStatus | null> {
  try {
    const res = await fetch('/api/model/training-status');
    if (!res.ok) return null;
    return (await res.json()) as ServerTrainingStatus;
  } catch {
    return null;
  }
}
