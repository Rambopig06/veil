// A Veil project = several interviews that share ONE private key, so the same
// person gets the same placeholder in every interview. Everything here stays on
// the device (localStorage). Nothing in this file talks to the network.
import { leaks, mask, type VeilMap } from './pseudonymize';

export interface Interview {
  id: string;
  label: string; // participant code shown to the cloud, e.g. "P1"
  title: string; // researcher's own note, never sent
  raw: string;
  veiled: boolean;
}

export interface Project {
  interviews: Interview[];
  map: VeilMap;
}

const KEY = 'veil.project.v1';

export function newInterview(index: number, raw = '', title = ''): Interview {
  return { id: `i${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, label: `P${index + 1}`, title, raw, veiled: false };
}

export function relabel(list: Interview[]): Interview[] {
  return list.map((it, i) => ({ ...it, label: `P${i + 1}` }));
}

/** The exact text that would be sent to the cloud for the given interviews. */
export function veiledPayload(list: Interview[], map: VeilMap): { label: string; text: string }[] {
  return list.map((it) => ({ label: it.label, text: mask(it.raw, map) }));
}

/** Originals still visible anywhere in the outgoing payload (must be empty to send). */
export function payloadLeaks(list: Interview[], map: VeilMap): string[] {
  const all = veiledPayload(list, map).map((p) => p.text).join('\n');
  return leaks(all, map);
}

/** How many interviews mention each placeholder — shows the key is shared across interviews. */
export function tokenSpread(list: Interview[], map: VeilMap): Record<string, number> {
  const out: Record<string, number> = {};
  const tokens = Array.from(new Set(Object.values(map)));
  for (const it of list) {
    const v = mask(it.raw, map);
    for (const t of tokens) if (v.includes(t)) out[t] = (out[t] ?? 0) + 1;
  }
  return out;
}

export function loadProject(): Project | null {
  try {
    const s = localStorage.getItem(KEY);
    if (!s) return null;
    const p = JSON.parse(s) as Project;
    if (!Array.isArray(p.interviews) || typeof p.map !== 'object') return null;
    return p;
  } catch {
    return null;
  }
}

export function saveProject(p: Project): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* storage full or blocked: the app keeps working in memory */
  }
}

export function forgetProject(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
