// Veil core: reversible pseudonymisation that never leaves the device.
// Pure functions only (no DOM, no network) so they can be property-tested.

export type EntityType =
  | 'PERSON'
  | 'ORG'
  | 'PLACE'
  | 'CONTACT'
  | 'ID'
  | 'OTHER';

export interface Entity {
  text: string;
  type: EntityType;
}

/** original text -> token, e.g. "Dr. Kim Minji" -> "[PERSON_1]" */
export type VeilMap = Record<string, string>;

const TOKEN_RE = /\[(PERSON|ORG|PLACE|CONTACT|ID|OTHER)_(\d+)\]/g;

export function normaliseEntities(entities: Entity[]): Entity[] {
  const seen = new Set<string>();
  const out: Entity[] = [];
  for (const e of entities) {
    const text = e.text.trim();
    // ignore empty, one-character and token-looking strings
    if (text.length < 2 || TOKEN_RE.test(text)) {
      TOKEN_RE.lastIndex = 0;
      continue;
    }
    TOKEN_RE.lastIndex = 0;
    if (seen.has(text)) continue;
    seen.add(text);
    out.push({ text, type: e.type });
  }
  return out;
}

/** Extend an existing map with new entities, keeping tokens stable across chunks. */
export function extendMap(map: VeilMap, entities: Entity[]): VeilMap {
  const next: VeilMap = { ...map };
  const counters: Record<string, number> = {};
  for (const token of Object.values(next)) {
    const m = /\[(\w+)_(\d+)\]/.exec(token);
    if (m) counters[m[1]] = Math.max(counters[m[1]] ?? 0, Number(m[2]));
  }
  for (const e of normaliseEntities(entities)) {
    if (next[e.text]) continue;
    counters[e.type] = (counters[e.type] ?? 0) + 1;
    const token = `[${e.type}_${counters[e.type]}]`;
    next[e.text] = token;
    // Interviews often refer to people by first or last name only ("Gary said…").
    // Map each part of a multi-word person name to the same token.
    if (e.type === 'PERSON') {
      for (const part of personNameParts(e.text)) if (!next[part]) next[part] = token;
    }
  }
  return next;
}

const TITLES = new Set(['dr', 'dr.', 'mr', 'mr.', 'mrs', 'mrs.', 'ms', 'ms.', 'prof', 'prof.', 'sir', 'nurse']);

/** Capitalised parts of a multi-word name, minus titles and very short pieces. */
export function personNameParts(name: string): string[] {
  const parts = name.split(/\s+/).filter(Boolean);
  if (parts.length < 2) return [];
  return parts.filter((p) => p.length >= 3 && /^[A-Z]/.test(p) && !TITLES.has(p.toLowerCase()));
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Replace every original with its token. Longest originals first so
 *  "Kim Minji" wins over "Kim". */
export function mask(text: string, map: VeilMap): string {
  const originals = Object.keys(map).sort((a, b) => b.length - a.length);
  if (originals.length === 0) return text;
  const re = new RegExp(originals.map(escapeRe).join('|'), 'g');
  return text.replace(re, (hit) => map[hit] ?? hit);
}

/** Put the real values back, on the device, after the cloud has answered. */
export function unmask(text: string, map: VeilMap): string {
  // several originals can share a token (full name + first name); restore the longest
  const reverse: Record<string, string> = {};
  for (const [orig, token] of Object.entries(map)) {
    if (!reverse[token] || orig.length > reverse[token].length) reverse[token] = orig;
  }
  return text.replace(TOKEN_RE, (tok) => reverse[tok] ?? tok);
}

/** Originals that would still leak if `text` were sent as-is. */
export function leaks(text: string, map: VeilMap): string[] {
  return Object.keys(map).filter((orig) => text.includes(orig));
}
