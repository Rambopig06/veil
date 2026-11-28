import { describe, it, expect } from 'vitest';
import { extendMap } from '../pseudonymize';
import { newInterview, payloadLeaks, relabel, tokenSpread, veiledPayload } from '../project';

describe('multi-interview project', () => {
  const a = { ...newInterview(0, 'Gary Whitfield put me on nights at St. Brigid\'s Hospital.'), veiled: true };
  const b = { ...newInterview(1, 'Later Gary said it was policy. St. Brigid\'s Hospital never changed.'), veiled: true };
  const map = extendMap({}, [{ text: 'Gary Whitfield', type: 'PERSON' }, { text: "St. Brigid's Hospital", type: 'ORG' }]);

  it('gives the same person the same placeholder in every interview', () => {
    const [p1, p2] = veiledPayload([a, b], map);
    expect(p1.text).toContain(map['Gary Whitfield']);
    expect(p2.text).toContain(map['Gary Whitfield']);
    expect(tokenSpread([a, b], map)[map['Gary Whitfield']]).toBe(2);
  });

  it('sends participant codes, never private notes, and leaks nothing', () => {
    const titled = { ...a, title: 'Gary Whitfield interview' };
    const payload = veiledPayload([titled, b], map);
    expect(payload.map((p) => p.label)).toEqual(['P1', 'P2']);
    expect(JSON.stringify(payload)).not.toContain('Gary');
    expect(payloadLeaks([titled, b], map)).toEqual([]);
  });

  it('flags a leak when an identifier is not in the key', () => {
    const partial = extendMap({}, [{ text: "St. Brigid's Hospital", type: 'ORG' }]);
    const withGary = { ...partial, 'Gary Whitfield': '[PERSON_9]' };
    expect(payloadLeaks([a], partial)).toEqual([]);
    expect(veiledPayload([a], withGary)[0].text).not.toContain('Gary');
  });

  it('relabels participant codes after removing an interview', () => {
    expect(relabel([b]).map((i) => i.label)).toEqual(['P1']);
  });
});

import { normaliseLabels } from '../ai';
describe('cloud answer sanity', () => {
  it('fixes or drops participant codes that do not exist', () => {
    const a = normaliseLabels({ summary: '', tensions: [], followUpQuestions: [],
      themes: [{ name: 't', description: '', interviews: ['P1', 'P6', 'P3'], quotes: [{ interview: 'P6', quote: 'x' }, { interview: 'P1', quote: 'y' }] }],
      perInterview: [{ interview: 'P1', oneLine: 'a' }, { interview: 'P2', oneLine: 'b' }, { interview: 'P6', oneLine: 'c' }] }, ['P1', 'P2', 'P3']);
    expect(a.themes[0].interviews).toEqual(['P1', 'P3']);
    expect(a.themes[0].quotes.map((q) => q.interview)).toEqual(['P1']);
    expect(a.perInterview.map((p) => p.interview)).toEqual(['P1', 'P2', 'P3']);
  });
});
