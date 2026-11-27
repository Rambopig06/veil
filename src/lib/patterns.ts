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

// Words that often start a sentence or a speaker turn and are not part of a name.
const LEAD_WORDS = new Set(
  "I I'm I've I'd I'll My The A An And But So Then When If Our Their His Her We They You He She It This That Sure Yes No Honestly Interviewer Participant Later After Before At In On From To Of For With Dear Hi Hello Thanks Well Oh".split(' '),
);
const ORG_HINT = /\b(Hospital|University|College|School|General|Clinic|Collective|Group|Trust|Council|Ltd|Inc|Company|Centre|Center|Foundation|Association|Union)\b/;

/** Second safety net: runs of capitalised words still visible in the veiled text
 *  (e.g. "Tom Reyes") that the on-device model may have missed. The user decides. */
export function suspectNames(veiled: string): Entity[] {
  const seen = new Set<string>();
  const out: Entity[] = [];
  // words end at punctuation, so "Sure. I'm" is never read as one name
  for (const m of veiled.matchAll(/\b[A-Z][a-z'’-]*[a-z](?:[ \t]+[A-Z][a-z'’-]*[a-z])+\b/g)) {
    const words = m[0].split(/\s+/);
    while (words.length && LEAD_WORDS.has(words[0])) words.shift();
    if (words.length < 2) continue;
    const text = words.join(' ');
    if (seen.has(text)) continue;
    seen.add(text);
    out.push({ text, type: ORG_HINT.test(text) ? 'ORG' : 'PERSON' });
  }
  return out;
}
