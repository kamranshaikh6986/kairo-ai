export interface ChatAttachment {
  name: string;
  mimeType: string;
  /** Raw base64 payload without the data URL prefix */
  data: string;
}

export type ImageStyle =
  | 'Realistic'
  | 'Anime'
  | '3D Render'
  | 'Digital Art'
  | 'Cinematic';

export type ImageAspectRatio = '1:1' | '16:9' | '9:16';

export interface GeneratedImageData {
  mimeType: string;
  data: string;
  style: ImageStyle;
  aspectRatio: ImageAspectRatio;
  prompt: string;
  isEdit?: boolean;
}

export interface SourceLink {
  url: string;
  title?: string;
}

export interface UrlContextItem {
  url: string;
  status: string;
}

export interface GroundingMetadata {
  sources: SourceLink[];
  searchQueries: string[];
  searchSuggestionsHtml?: string;
  urlContexts: UrlContextItem[];
  usedSearch?: boolean;
  usedUrlContext?: boolean;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: number;
  attachment?: ChatAttachment;
  urls?: string[];
  grounding?: GroundingMetadata;
  statusLabel?: string;
  generatedImage?: GeneratedImageData;
  imagePending?: {
    style: ImageStyle;
    aspectRatio: ImageAspectRatio;
    isEdit?: boolean;
  };
  imageRequest?: {
    prompt: string;
    style: ImageStyle;
    aspectRatio: ImageAspectRatio;
    sourceImage?: ChatAttachment;
  };
  error?: string;
}

export interface Conversation {
  id: string;
  title: string;
  messages: ChatMessage[];
  createdAt: number;
  updatedAt: number;
  titleGenerated?: boolean;
}

export type ThemeMode = 'light' | 'dark';
