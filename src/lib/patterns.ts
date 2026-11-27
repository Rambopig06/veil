// Deterministic safety net that runs before and after the on-device model.
// It catches identifiers a language model might miss (emails, phone numbers,
// URLs, long numeric IDs). Names and places are left to the on-device model.
import type { Entity } from './pseudonymize';

const RULES: { re: RegExp; type: Entity['type'] }[] = [
  { re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, type: 'CONTACT' },
  { re: /https?:\/\/[^\s)]+/g, type: 'CONTACT' },
  // phone numbers: +82 10-1234-5678, 010-1234-5678, (415) 555-0134, 415.555.0134
  { re: /(?:\+\d{1,3}[\s-]?)?(?:\(\d{2,4}\)|\d{2,4})[\s.-]\d{3,4}[\s.-]\d{4}/g, type: 'CONTACT' },
  // long digit runs such as student / patient / account numbers (7+ digits)
  { re: /\b\d{7,}\b/g, type: 'ID' },
];

export function patternEntities(text: string): Entity[] {
  const out: Entity[] = [];
  for (const { re, type } of RULES) {
    for (const m of text.matchAll(re)) out.push({ text: m[0], type });
  }
  return out;
}
