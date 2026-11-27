import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { extendMap, mask, unmask, leaks, type Entity } from '../pseudonymize';
import { chunkTranscript } from '../chunk';
import { patternEntities, suspectNames } from '../patterns';

// Names made of letters (Latin + Hangul) so they never look like tokens.
const nameArb = fc
  .array(fc.constantFrom(...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ김이박민지서준하윤'.split('')), { minLength: 3, maxLength: 10 })
  .map((a) => a.join(''));
const typeArb = fc.constantFrom<Entity['type']>('PERSON', 'ORG', 'PLACE');

describe('pseudonymisation round trip', () => {
  it('Property 1: unmask(mask(x)) restores the original text', () => {
    fc.assert(
      fc.property(fc.uniqueArray(fc.record({ text: nameArb, type: typeArb }), { selector: (e) => e.text, minLength: 1, maxLength: 6 }), fc.array(fc.string({ maxLength: 12 }), { maxLength: 6 }), (ents, filler) => {
        // build a transcript that mentions every entity, separated by spaces
        const parts = ents.flatMap((e, i) => [e.text, filler[i] ?? '']);
        const text = parts.join(' ').replace(/\[/g, '(').replace(/\]/g, ')');
        // drop entities that are substrings of another to keep the oracle simple
        const clean = ents.filter((e) => !ents.some((o) => o !== e && o.text.includes(e.text)));
        const map = extendMap({}, clean);
        expect(unmask(mask(text, map), map)).toBe(text);
      }),
      { numRuns: 200 },
    );
  });

  it('Property 2: masked text leaks none of the mapped originals', () => {
    fc.assert(
      fc.property(fc.uniqueArray(fc.record({ text: nameArb, type: typeArb }), { selector: (e) => e.text, minLength: 1, maxLength: 6 }), (ents) => {
        const text = ents.map((e) => `${e.text} said hello.`).join(' ');
        const map = extendMap({}, ents);
        expect(leaks(mask(text, map), map)).toEqual([]);
      }),
      { numRuns: 200 },
    );
  });

  it('Property 3: tokens stay stable when the map is extended chunk by chunk', () => {
    fc.assert(
      fc.property(fc.uniqueArray(fc.record({ text: nameArb, type: typeArb }), { selector: (e) => e.text, minLength: 2, maxLength: 8 }), (ents) => {
        const half = Math.floor(ents.length / 2);
        const first = extendMap({}, ents.slice(0, half));
        const second = extendMap(first, ents);
        for (const [orig, tok] of Object.entries(first)) expect(second[orig]).toBe(tok);
        expect(new Set(Object.values(second)).size).toBe(Object.keys(second).length);
      }),
      { numRuns: 200 },
    );
  });

  it('masks first or last name used alone with the same token', () => {
    const map = extendMap({}, [{ text: 'Gary Whitfield', type: 'PERSON' }]);
    const out = mask('My manager Gary Whitfield said no. Later Gary said it was policy. Whitfield left.', map);
    expect(out).not.toMatch(/Gary|Whitfield/);
    expect(new Set(out.match(/\[PERSON_\d+\]/g))).toEqual(new Set(['[PERSON_1]']));
    expect(unmask('[PERSON_1] agreed', map)).toBe('Gary Whitfield agreed');
  });

  it('prefers the longest match', () => {
    const map = extendMap({}, [{ text: 'Kim', type: 'PERSON' }, { text: 'Kim Minji', type: 'PERSON' }]);
    expect(mask('Kim Minji met Kim.', map)).toBe(`${map['Kim Minji']} met ${map['Kim']}.`);
  });
});

describe('chunking', () => {
  it('Property 4: chunks respect the size limit and keep all text', () => {
    fc.assert(
      fc.property(fc.array(fc.string({ minLength: 1, maxLength: 900 }), { maxLength: 20 }), (paras) => {
        const text = paras.join('\n\n');
        const chunks = chunkTranscript(text, 1000);
        for (const c of chunks) expect(c.length).toBeLessThanOrEqual(1000);
        const strip = (s: string) => s.replace(/\s+/g, '');
        expect(strip(chunks.join(''))).toBe(strip(text.split(/\n\s*\n|\n(?=\S+\s*:)/).map((p) => p.trim()).join('')));
      }),
      { numRuns: 150 },
    );
  });
});

describe('pattern safety net', () => {
  it('finds emails, phones and long IDs', () => {
    const ents = patternEntities('mail me at jane.doe@uni.edu or call 010-1234-5678, student no 20231234');
    const texts = ents.map((e) => e.text);
    expect(texts).toContain('jane.doe@uni.edu');
    expect(texts).toContain('010-1234-5678');
    expect(texts).toContain('20231234');
  });
});

describe('missed-name safety net', () => {
  it('flags capitalised names the model missed, ignoring sentence starters', () => {
    const veiled = 'Participant: My friend Tom Reyes from the [ORG_3] set up a group. The [PERSON_1] said Riverside General does it better.';
    expect(suspectNames(veiled)).toEqual([
      { text: 'Tom Reyes', type: 'PERSON' },
      { text: 'Riverside General', type: 'ORG' },
    ]);
  });
  it('stays quiet when everything is veiled', () => {
    expect(suspectNames('Interviewer: How did that feel? Participant: Sure. I\'m [PERSON_1]. Honestly, terrifying. [PERSON_2] said no.')).toEqual([]);
  });
});
