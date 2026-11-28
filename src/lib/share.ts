// Team sharing: store ONLY the veiled report in Firestore. The name <-> placeholder
// key never leaves the author's device, so teammates see [PERSON_1] while the
// author (who still has the key in this browser) sees real names.
import { addDoc, collection, doc, getDoc, getFirestore, serverTimestamp } from 'firebase/firestore';
import { firebaseApp, type ProjectAnalysis } from './ai';
import { leaks, type VeilMap } from './pseudonymize';

export interface SharedReport {
  analysis: ProjectAnalysis;
  participants: string[];
  createdAt?: unknown;
  app: 'veil';
  v: 1;
}

function db() {
  const app = firebaseApp();
  if (!app) throw new Error('Firebase not configured');
  return getFirestore(app);
}

/** Refuses to upload if any original identifier from the private key appears in the report. */
export async function shareReport(analysis: ProjectAnalysis, participants: string[], map: VeilMap): Promise<string> {
  const json = JSON.stringify(analysis);
  const leaked = leaks(json, map);
  if (leaked.length) throw new Error(`Blocked: the report still contains ${leaked.length} real identifier(s).`);
  const ref = await addDoc(collection(db(), 'reports'), {
    analysis,
    participants,
    createdAt: serverTimestamp(),
    app: 'veil',
    v: 1,
  } satisfies SharedReport);
  return ref.id;
}

export async function loadReport(id: string): Promise<SharedReport | null> {
  const snap = await getDoc(doc(db(), 'reports', id));
  return snap.exists() ? (snap.data() as SharedReport) : null;
}

export function reportUrl(id: string): string {
  return `${location.origin}${location.pathname}#/r/${id}`;
}

export function reportIdFromHash(hash: string): string | null {
  const m = /^#\/r\/([A-Za-z0-9]{10,40})$/.exec(hash);
  return m ? m[1] : null;
}
