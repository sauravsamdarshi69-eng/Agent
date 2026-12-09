import { GoogleGenAI, Type } from '@google/genai';

function getConfiguredApiKey(): string | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return key;
}

export function isGeminiConfigured(): boolean {
  return getConfiguredApiKey() !== null;
}

function createClient(): GoogleGenAI | null {
  const apiKey = getConfiguredApiKey();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface PrepContextualInput {
  targetDate: string;
  dayOfWeek: string;
  eventNotes: string;
  items: Array<{
    menuItemId: number;
    name: string;
    category: string;
    baselinePredicted: number;
    stockConstrainedMax: number;
    recentWastePortions: number;
    avgErrorBiasPct: number;
    lowStockIngredients: string[];
    expiringSoonIngredients: string[];
  }>;
}

export interface PrepContextualOutput {
  menuItemId: number;
  contextualMultiplier: number;
  aiReason: string;
  aiContextNote: string;
}

export async function analyzePrepWithGemini(
  input: PrepContextualInput,
): Promise<{ mode: 'live_ai' | 'deterministic'; insights: PrepContextualOutput[]; error?: string }> {
  const ai = createClient();
  if (!ai) {
    return {
      mode: 'deterministic',
      insights: [],
    };
  }

  try {
    const prompt = [
      `Target Prep Date: ${input.targetDate} (${input.dayOfWeek})`,
      `Restaurant Event / Calendar Context: ${input.eventNotes}`,
      `Deterministic Prep Data per Menu Item:`,
      JSON.stringify(input.items, null, 2),
      `For each menu item, return a conservative contextualMultiplier between 0.90 and 1.12 (keep near 1.00 unless day-of-week/event/expiring stock/waste warrants trimming or modest uplift), a crisp 1-2 sentence operational reason referencing exact figures from the input, and a short aiContextNote.`,
    ].join('\n\n');

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction:
          'You are an expert restaurant kitchen operations analyst focused on reducing food waste without causing stockouts. Base every explanation strictly on the provided numbers—never invent sales numbers or ingredients.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              menuItemId: { type: Type.INTEGER },
              contextualMultiplier: { type: Type.NUMBER },
              aiReason: { type: Type.STRING },
              aiContextNote: { type: Type.STRING },
            },
            required: ['menuItemId', 'contextualMultiplier', 'aiReason', 'aiContextNote'],
          },
        },
      },
    });

    const raw = (response.text ?? '[]').trim();
    const parsed = JSON.parse(raw) as PrepContextualOutput[];
    return {
      mode: 'live_ai',
      insights: Array.isArray(parsed) ? parsed : [],
    };
  } catch (err: any) {
    console.error('Gemini prep analysis failed:', err);
    return {
      mode: 'deterministic',
      insights: [],
      error: err?.message || 'Gemini analysis unavailable; using deterministic baseline.',
    };
  }
}

export async function chatWithPrepWiseAI(params: {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  liveContext: Record<string, unknown>;
}): Promise<{ reply: string; mode: 'live_ai' | 'deterministic'; error?: string }> {
  const ai = createClient();

  if (!ai) {
    return {
      mode: 'deterministic',
      reply:
        'Live Gemini AI chat is currently in Deterministic Demo Mode because GEMINI_API_KEY is not configured in Settings > Secrets. Based on your live PostgreSQL records, you can inspect exact prep recommendations, low-stock items, and waste totals in the dashboard modules.',
    };
  }

  try {
    const contextBlock = JSON.stringify(params.liveContext, null, 2);
    const conversationText = params.history
      .slice(-8)
      .map((m) => `${m.role === 'user' ? 'Manager' : 'PrepWise AI'}: ${m.content}`)
      .join('\n');

    const prompt = [
      `LIVE RESTAURANT DATABASE SNAPSHOT (JSON):`,
      contextBlock,
      conversationText ? `RECENT CONVERSATION:\n${conversationText}` : '',
      `MANAGER QUESTION: ${params.message}`,
    ]
      .filter(Boolean)
      .join('\n\n');

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction:
          'You are PrepWise AI, an authoritative restaurant kitchen operations and waste-reduction assistant. Answer the manager directly using ONLY facts, menu item names, quantities, dollar amounts, and alerts present in the LIVE RESTAURANT DATABASE SNAPSHOT. Never invent or hallucinate numbers. Keep answers practical, concise, and formatted with clear bullet points when listing items.',
      },
    });

    const text = response.text?.trim();
    if (!text) {
      throw new Error('Empty response received from Gemini.');
    }

    return {
      mode: 'live_ai',
      reply: text,
    };
  } catch (err: any) {
    console.error('Gemini PrepWise chat failed:', err);
    return {
      mode: 'deterministic',
      reply:
        'Unable to reach Gemini right now. Please verify your GEMINI_API_KEY in Settings > Secrets or check the dashboard tables for live figures.',
      error: err?.message || 'Gemini request failed',
    };
  }
}
