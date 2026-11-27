// Firebase AI Logic wiring. Two models on purpose:
//  - detector: ONLY_ON_DEVICE (Gemini Nano in Chrome) — sees raw transcript text
//  - analyst:  ONLY_IN_CLOUD  (Gemini via Firebase)   — only ever sees masked text
import { initializeApp, type FirebaseApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check';
import {
  getAI,
  getGenerativeModel,
  GoogleAIBackend,
  InferenceMode,
  Schema,
  type GenerativeModel,
} from 'firebase/ai';
import type { Entity } from './pseudonymize';

let app: FirebaseApp | null = null;
let detector: GenerativeModel | null = null;
let analyst: GenerativeModel | null = null;

const ENTITY_TYPES = ['PERSON', 'ORG', 'PLACE', 'CONTACT', 'ID', 'OTHER'];

const entityJsonSchema = {
  type: 'object',
  properties: {
    entities: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          text: { type: 'string' },
          type: { type: 'string', enum: ENTITY_TYPES },
        },
        required: ['text', 'type'],
      },
    },
  },
  required: ['entities'],
};

export const analysisSchema = Schema.object({
  properties: {
    summary: Schema.string(),
    themes: Schema.array({
      items: Schema.object({
        properties: {
          name: Schema.string(),
          description: Schema.string(),
          quotes: Schema.array({ items: Schema.string() }),
        },
      }),
    }),
    followUpQuestions: Schema.array({ items: Schema.string() }),
  },
});

export interface Analysis {
  summary: string;
  themes: { name: string; description: string; quotes: string[] }[];
  followUpQuestions: string[];
}

export function firebaseConfigured(): boolean {
  return Boolean(import.meta.env.VITE_FIREBASE_API_KEY);
}

export function initFirebase(): void {
  if (app || !firebaseConfigured()) return;
  app = initializeApp({
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
  });
  // App Check: the hackathon accepts debug tokens. The token comes from an env var
  // (.env.local, never committed) and is registered in Firebase console > App Check.
  const debugToken = import.meta.env.VITE_APPCHECK_DEBUG_TOKEN;
  if (debugToken || import.meta.env.DEV) {
    (self as unknown as { FIREBASE_APPCHECK_DEBUG_TOKEN: string | boolean }).FIREBASE_APPCHECK_DEBUG_TOKEN = debugToken || true;
  }
  initializeAppCheck(app, {
    provider: new ReCaptchaV3Provider(import.meta.env.VITE_RECAPTCHA_SITE_KEY ?? 'unset'),
    isTokenAutoRefreshEnabled: true,
  });
  const ai = getAI(app, { backend: new GoogleAIBackend() });
  detector = getGenerativeModel(ai, {
    mode: InferenceMode.ONLY_ON_DEVICE,
    onDeviceParams: { promptOptions: { responseConstraint: entityJsonSchema } },
  });
  analyst = getGenerativeModel(ai, {
    mode: InferenceMode.ONLY_IN_CLOUD,
    inCloudParams: {
      model: 'gemini-3.5-flash-lite',
      generationConfig: { responseMimeType: 'application/json', responseSchema: analysisSchema },
    },
  });
}

/** Must be called from a user gesture (button click). Starts the Gemini Nano download if needed. */
export function warmUpDevice(onProgress: (p: number) => void): void {
  detector?.initializeDeviceModel?.((p: number) => onProgress(p));
}

export type DeviceStatus = 'no-api' | 'unavailable' | 'downloadable' | 'downloading' | 'available' | 'error';

/** Reports Chrome's Prompt API status so the UI can explain what is missing. */
export async function onDeviceStatus(): Promise<DeviceStatus> {
  const lm = (globalThis as unknown as { LanguageModel?: { availability: (o?: unknown) => Promise<string> } }).LanguageModel;
  if (!lm) return 'no-api';
  try {
    const s = await lm.availability({
      expectedInputs: [{ type: 'text', languages: ['en'] }],
      expectedOutputs: [{ type: 'text', languages: ['en'] }],
    });
    return (s as DeviceStatus) ?? 'error';
  } catch {
    return 'error';
  }
}

export async function onDeviceAvailable(): Promise<boolean> {
  const s = await onDeviceStatus();
  return s === 'available' || s === 'downloadable' || s === 'downloading';
}

const DETECT_PROMPT = `You are a de-identification assistant for qualitative research.
List every span in the transcript below that could identify a real person or organisation:
person names (including nicknames and titles), organisations, schools, hospitals, companies,
specific places (cities, neighbourhoods, streets, buildings), contact details and ID numbers.
Do NOT list generic words (e.g. "my manager", "the hospital"), dates, or speaker labels like "Interviewer".
Copy each span exactly as it appears. Return JSON {"entities":[{"text":"...","type":"PERSON|ORG|PLACE|CONTACT|ID|OTHER"}]}.

Transcript:
"""
`;

export async function detectEntitiesOnDevice(chunk: string): Promise<{ entities: Entity[]; source: string }> {
  if (!detector) throw new Error('Firebase not configured');
  const res = await detector.generateContent(DETECT_PROMPT + chunk + '\n"""');
  const raw = res.response.text();
  const parsed = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1)) as { entities: Entity[] };
  // keep only spans that really occur in the chunk (guards against hallucinated names)
  const entities = (parsed.entities ?? []).filter((e) => e.text && chunk.includes(e.text));
  return { entities, source: String(res.response.inferenceSource ?? 'on_device') };
}

const ANALYSE_PROMPT = `You are helping a researcher with thematic analysis of a de-identified interview.
Placeholders like [PERSON_1] or [ORG_2] stand for real names that were removed on the researcher's device.
Keep every placeholder exactly as written; never guess who they are.
Return JSON with: summary (3-4 sentences), themes (3-6 items, each with name, description and 1-3 verbatim quotes
copied from the transcript), followUpQuestions (3 questions for the next interview).

Transcript:
"""
`;

export async function analyseInCloud(masked: string): Promise<{ analysis: Analysis; source: string }> {
  if (!analyst) throw new Error('Firebase not configured');
  const res = await analyst.generateContent(ANALYSE_PROMPT + masked + '\n"""');
  return { analysis: JSON.parse(res.response.text()) as Analysis, source: String(res.response.inferenceSource ?? 'in_cloud') };
}
