import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const GEMINI_MODEL = 'gemini-4-hydrogen';

interface CapturedTextItem {
  app?: string;
  text: string;
  viewId?: string;
}

interface HttpError extends Error {
  statusCode?: number;
}

function createGeminiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function isQuotaOrRateLimitError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const record = err as Record<string, unknown>;
  const status = Number(record.status ?? record.statusCode ?? 0);
  if (status === 429) return true;
  const message = String(record.message ?? '').toUpperCase();
  return (
    message.includes('RESOURCE_EXHAUSTED') ||
    message.includes('QUOTA') ||
    message.includes('RATE LIMIT') ||
    message.includes('429')
  );
}

function getErrorStatusCode(err: unknown): number {
  if (!err || typeof err !== 'object') return 500;
  const record = err as Record<string, unknown>;
  const status = Number(record.statusCode ?? record.status ?? 0);
  if (status >= 400 && status < 600) return status;
  if (isQuotaOrRateLimitError(err)) return 429;
  return 500;
}

async function runWithQuotaFallback<T>(
  allowFallback: boolean,
  task: (ai: GoogleGenAI) => Promise<T>
): Promise<{ data: T; usedKey: 'primary' | 'fallback' }> {
  const primaryKey = process.env.GEMINI_API_KEY?.trim() || '';
  const fallbackKey = process.env.GEMINI_FALLBACK_API_KEY?.trim() || '';

  if (!primaryKey && (!allowFallback || !fallbackKey)) {
    const error: HttpError = new Error(
      'Aucune clé Gemini configurée côté serveur. Vérifiez GEMINI_API_KEY (et GEMINI_FALLBACK_API_KEY en secours) dans Settings > Secrets.'
    );
    error.statusCode = 503;
    throw error;
  }

  if (primaryKey) {
    try {
      const data = await task(createGeminiClient(primaryKey));
      return { data, usedKey: 'primary' };
    } catch (err) {
      if (allowFallback && fallbackKey && fallbackKey !== primaryKey && isQuotaOrRateLimitError(err)) {
        const data = await task(createGeminiClient(fallbackKey));
        return { data, usedKey: 'fallback' };
      }
      throw err;
    }
  }

  const data = await task(createGeminiClient(fallbackKey));
  return { data, usedKey: 'fallback' };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Allow requests from the embedded Android APK WebView (https://appassets.androidplatform.net)
  app.use('/api', (_req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (_req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/gemini/status', (_req, res) => {
    const primaryConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
    const fallbackConfigured = Boolean(process.env.GEMINI_FALLBACK_API_KEY?.trim());
    res.json({
      primaryConfigured,
      fallbackConfigured,
      model: GEMINI_MODEL,
    });
  });

  app.post('/api/gemini/analyze-captured', async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        texts?: CapturedTextItem[];
        tone?: string;
        language?: string;
        fastMode?: boolean;
        instruction?: string;
        allowFallback?: boolean;
      };

      const texts = Array.isArray(body.texts)
        ? body.texts
            .filter((t) => t && typeof t.text === 'string' && t.text.trim().length > 0)
            .slice(0, 35)
        : [];

      if (texts.length === 0) {
        res.status(400).json({
          error: 'Aucun texte capturé à analyser.',
        });
        return;
      }

      const tone = typeof body.tone === 'string' ? body.tone : 'professionnel';
      const language = typeof body.language === 'string' ? body.language : 'fr';
      const fastMode = body.fastMode !== false;
      const allowFallback = body.allowFallback !== false;
      const customInstruction =
        typeof body.instruction === 'string' ? body.instruction.trim() : '';

      const formattedContext = texts
        .map((item, idx) => {
          const appPrefix = item.app ? `[${item.app}] ` : '';
          const idSuffix = item.viewId ? ` (${item.viewId})` : '';
          return `${idx + 1}. ${appPrefix}${item.text.trim()}${idSuffix}`;
        })
        .join('\n');

      const langRule =
        language === 'auto'
          ? 'Rédige la réponse suggérée dans la même langue que le message principal capturé.'
          : language === 'en'
            ? 'Rédige la réponse suggérée en anglais.'
            : 'Rédige la réponse suggérée en français naturel.';

      const systemInstruction = [
        'Tu es l’assistant IA embarqué dans DroidFlow Studio (automatisation Android par accessibilité).',
        'Analyse les textes capturés sur l’écran d’une application Android, comprends le contexte et rédige une réponse courte, claire et prête à être collée.',
        `Ton souhaité : ${tone}.`,
        langRule,
        customInstruction ? `Consigne utilisateur supplémentaire : ${customInstruction}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      const { data, usedKey } = await runWithQuotaFallback(allowFallback, async (ai) => {
        const response = await ai.models.generateContent({
          model: GEMINI_MODEL,
          contents: `Textes capturés sur l'écran Android :\n${formattedContext}`,
          config: {
            systemInstruction,
            ...(fastMode
              ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
              : {}),
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                summary: {
                  type: Type.STRING,
                  description: 'Résumé bref et clair du contexte capturé.',
                },
                intent: {
                  type: Type.STRING,
                  description: 'Intention ou besoin principal détecté (ex. Question client, Confirmation, Demande de devis).',
                },
                suggestedReply: {
                  type: Type.STRING,
                  description: 'Réponse prête à coller dans le champ de saisie de l’application.',
                },
                recommendedAction: {
                  type: Type.STRING,
                  description: 'Prochaine action conseillée dans le script DroidFlow.',
                },
              },
              required: ['summary', 'intent', 'suggestedReply', 'recommendedAction'],
            },
          },
        });

        const rawJson = (response.text ?? '{}').trim();
        return JSON.parse(rawJson) as {
          summary: string;
          intent: string;
          suggestedReply: string;
          recommendedAction: string;
        };
      });

      res.json({
        ...data,
        usedKey,
        model: GEMINI_MODEL,
      });
    } catch (err) {
      const status = getErrorStatusCode(err);
      const rawMessage = err instanceof Error ? err.message : 'Erreur Gemini inconnue.';
      const friendlyMessage =
        status === 429
          ? 'Quota Gemini expiré (429 RESOURCE_EXHAUSTED). Vérifiez la clé de secours GEMINI_FALLBACK_API_KEY dans Settings > Secrets.'
          : rawMessage;
      res.status(status).json({ error: friendlyMessage });
    }
  });

  app.post('/api/gemini/draft-reply', async (req, res) => {
    try {
      const body = (req.body ?? {}) as {
        prompt?: string;
        contextText?: string;
        tone?: string;
        language?: string;
        fastMode?: boolean;
        instruction?: string;
        allowFallback?: boolean;
      };

      const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
      const contextText =
        typeof body.contextText === 'string' ? body.contextText.trim() : '';

      if (!prompt && !contextText) {
        res.status(400).json({ error: 'Saisissez un texte ou une consigne à rédiger.' });
        return;
      }

      const tone = typeof body.tone === 'string' ? body.tone : 'professionnel';
      const language = typeof body.language === 'string' ? body.language : 'fr';
      const fastMode = body.fastMode !== false;
      const allowFallback = body.allowFallback !== false;
      const customInstruction =
        typeof body.instruction === 'string' ? body.instruction.trim() : '';

      const langRule =
        language === 'auto'
          ? 'Réponds dans la langue du contexte fourni.'
          : language === 'en'
            ? 'Réponds en anglais.'
            : 'Réponds en français.';

      const systemInstruction = [
        'Tu rédiges des messages courts et naturels prêts à être collés sur Android (SMS, WhatsApp, CRM, formulaire web).',
        'Renvoie uniquement le texte final prêt à coller, sans guillemets ni préambule.',
        `Ton souhaité : ${tone}.`,
        langRule,
        customInstruction ? `Consigne supplémentaire : ${customInstruction}` : '',
      ]
        .filter(Boolean)
        .join('\n');

      const userPrompt = [
        contextText ? `Contexte / message reçu :\n${contextText}` : '',
        prompt ? `Demande :\n${prompt}` : 'Rédige une réponse claire et prête à envoyer.',
      ]
        .filter(Boolean)
        .join('\n\n');

      const { data, usedKey } = await runWithQuotaFallback(allowFallback, async (ai) => {
        const response = await ai.models.generateContent({
          model: GEMINI_MODEL,
          contents: userPrompt,
          config: {
            systemInstruction,
            ...(fastMode
              ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
              : {}),
          },
        });
        return (response.text ?? '').trim();
      });

      res.json({
        reply: data,
        usedKey,
        model: GEMINI_MODEL,
      });
    } catch (err) {
      const status = getErrorStatusCode(err);
      const rawMessage = err instanceof Error ? err.message : 'Erreur Gemini inconnue.';
      const friendlyMessage =
        status === 429
          ? 'Quota Gemini expiré (429 RESOURCE_EXHAUSTED). Vérifiez GEMINI_FALLBACK_API_KEY dans Settings > Secrets.'
          : rawMessage;
      res.status(status).json({ error: friendlyMessage });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`DroidFlow Studio server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
