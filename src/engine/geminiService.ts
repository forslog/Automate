import type { GeminiSettings } from './types';

export const DEFAULT_GEMINI_SETTINGS: GeminiSettings = {
  enabled: true,
  fastMode: true,
  autoFallbackOnQuota: true,
  replyTone: 'professionnel',
  replyLanguage: 'fr',
  customInstruction: '',
  serverBaseUrl:
    (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim() ?? '',
};

export interface GeminiServerStatus {
  primaryConfigured: boolean;
  fallbackConfigured: boolean;
  model: string;
}

export interface CapturedAnalysisResult {
  summary: string;
  intent: string;
  suggestedReply: string;
  recommendedAction: string;
  usedKey: 'primary' | 'fallback';
  model: string;
}

export interface DraftReplyResult {
  reply: string;
  usedKey: 'primary' | 'fallback';
  model: string;
}

function buildApiUrl(path: string, serverBaseUrl?: string): string {
  const base = (serverBaseUrl ?? '').trim().replace(/\/+$/, '');
  if (!base) return path;
  return `${base}${path}`;
}

export async function fetchGeminiServerStatus(
  settings: GeminiSettings
): Promise<GeminiServerStatus> {
  const res = await fetch(
    buildApiUrl('/api/gemini/status', settings.serverBaseUrl),
    { method: 'GET' }
  );
  if (!res.ok) {
    throw new Error(`Statut Gemini indisponible (${res.status}).`);
  }
  return (await res.json()) as GeminiServerStatus;
}

export async function analyzeCapturedTextsWithGemini(
  texts: Array<{ app?: string; text: string; viewId?: string }>,
  settings: GeminiSettings
): Promise<CapturedAnalysisResult> {
  const res = await fetch(
    buildApiUrl('/api/gemini/analyze-captured', settings.serverBaseUrl),
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        texts,
        tone: settings.replyTone,
        language: settings.replyLanguage,
        fastMode: settings.fastMode,
        instruction: settings.customInstruction,
        allowFallback: settings.autoFallbackOnQuota,
      }),
    }
  );
  const payload = (await res.json().catch(() => ({}))) as Partial<
    CapturedAnalysisResult & { error?: string }
  >;
  if (!res.ok) {
    throw new Error(payload.error || `Erreur Gemini (${res.status})`);
  }
  return payload as CapturedAnalysisResult;
}

export async function draftReplyWithGemini(
  params: { prompt: string; contextText?: string },
  settings: GeminiSettings
): Promise<DraftReplyResult> {
  const res = await fetch(
    buildApiUrl('/api/gemini/draft-reply', settings.serverBaseUrl),
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: params.prompt,
        contextText: params.contextText,
        tone: settings.replyTone,
        language: settings.replyLanguage,
        fastMode: settings.fastMode,
        instruction: settings.customInstruction,
        allowFallback: settings.autoFallbackOnQuota,
      }),
    }
  );
  const payload = (await res.json().catch(() => ({}))) as Partial<
    DraftReplyResult & { error?: string }
  >;
  if (!res.ok) {
    throw new Error(payload.error || `Erreur Gemini (${res.status})`);
  }
  return payload as DraftReplyResult;
}
