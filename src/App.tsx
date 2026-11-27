import { useEffect, useMemo, useState } from 'react';
import './App.css';
import { SAMPLE_TRANSCRIPT } from './sample';
import { chunkTranscript } from './lib/chunk';
import { patternEntities, suspectNames } from './lib/patterns';
import { extendMap, leaks, mask, unmask, type Entity, type EntityType, type VeilMap } from './lib/pseudonymize';
import {
  analyseInCloud,
  detectEntitiesOnDevice,
  firebaseConfigured,
  initFirebase,
  onDeviceStatus,
  type DeviceStatus,
  warmUpDevice,
  type Analysis,
} from './lib/ai';

type Stage = 'input' | 'veiled' | 'analysed';

function Highlighted({ text, map }: { text: string; map: VeilMap }) {
  const parts = text.split(/(\[(?:PERSON|ORG|PLACE|CONTACT|ID|OTHER)_\d+\])/g);
  const reverse = useMemo(() => {
    const r: Record<string, string> = {};
    for (const [o, t] of Object.entries(map)) if (!r[t] || o.length > r[t].length) r[t] = o;
    return r;
  }, [map]);
  return (
    <pre className="transcript">
      {parts.map((p, i) =>
        /^\[\w+_\d+\]$/.test(p) ? (
          <span key={i} className={`chip chip-${p.slice(1, p.indexOf('_')).toLowerCase()}`} title={`Only on this device: ${reverse[p] ?? ''}`}>
            {p}
          </span>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </pre>
  );
}

export default function App() {
  const [raw, setRaw] = useState('');
  const [map, setMap] = useState<VeilMap>({});
  const [stage, setStage] = useState<Stage>('input');
  const [busy, setBusy] = useState('');
  const [log, setLog] = useState<string[]>([]);
  const [deviceStatus, setDeviceStatus] = useState<DeviceStatus | null>(null);
  const [online, setOnline] = useState(navigator.onLine);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [manual, setManual] = useState('');
  const [manualType, setManualType] = useState<EntityType>('PERSON');
  const [sentPayload, setSentPayload] = useState('');
  const [deviceFailed, setDeviceFailed] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [dismissed, setDismissed] = useState<string[]>([]);

  useEffect(() => {
    initFirebase();
    onDeviceStatus().then(setDeviceStatus);
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  const masked = useMemo(() => mask(raw, map), [raw, map]);
  const suspects = useMemo(() => (stage === 'input' ? [] : suspectNames(masked).filter((e) => !dismissed.includes(e.text))), [masked, stage, dismissed]);
  const note = (m: string) => setLog((l) => [...l, m]);

  async function veil() {
    setBusy('Detecting identifiers on this device…');
    setLog([]);
    warmUpDevice((p) => setBusy(`Preparing on-device model… ${Math.round(p * 100)}%`));
    let next: VeilMap = extendMap({}, patternEntities(raw));
    note(`Pattern scan (on device): ${Object.keys(next).length} contact/ID items`);
    const chunks = chunkTranscript(raw);
    let deviceOk = true;
    for (const [i, c] of chunks.entries()) {
      try {
        const { entities } = await detectEntitiesOnDevice(c);
        next = extendMap(next, entities);
        note(`Chunk ${i + 1}/${chunks.length}: Gemini Nano found ${entities.length} identifiers (on device)`);
      } catch (e) {
        deviceOk = false;
        note(`Chunk ${i + 1}/${chunks.length}: on-device model unavailable (${(e as Error).message}). Raw text was NOT sent anywhere.`);
        break;
      }
    }
    if (!deviceOk) note('Names were not detected automatically. Add every name, place and organisation in the panel on the right, then confirm the review.');
    setDeviceFailed(!deviceOk);
    setReviewed(false);
    setDismissed([]);
    const missed = suspectNames(mask(raw, next));
    if (missed.length) note(`Safety net (on device): ${missed.length} possible name(s) the model missed — review them before sending.`);
    setMap(next);
    setStage('veiled');
    setBusy('');
  }

  function addManual() {
    const t = manual.trim();
    if (!t || !raw.includes(t)) return;
    setMap((m) => extendMap(m, [{ text: t, type: manualType } as Entity]));
    setManual('');
  }

  function removeEntity(orig: string) {
    setMap((m) => {
      // un-veiling a person also drops their first/last-name aliases (same token)
      const tok = m[orig];
      return Object.fromEntries(Object.entries(m).filter(([, t]) => t !== tok));
    });
  }

  async function analyse() {
    const leaked = leaks(masked, map);
    if (leaked.length || suspects.length) {
      note(`Blocked: ${leaked.length + suspects.length} identifier(s) still visible. Nothing was sent.`);
      return;
    }
    setBusy('Analysing the veiled transcript in the cloud…');
    setSentPayload(masked);
    try {
      const { analysis, source } = await analyseInCloud(masked);
      setAnalysis(analysis);
      setStage('analysed');
      note(`Cloud analysis done (${source}). Only the veiled text left this device.`);
    } catch (e) {
      note(`Cloud analysis failed: ${(e as Error).message}`);
    }
    setBusy('');
  }

  function downloadReport() {
    if (!analysis) return;
    const md = [
      '# Interview analysis (re-identified locally by Veil)',
      '',
      '## Summary',
      unmask(analysis.summary, map),
      '',
      '## Themes',
      ...analysis.themes.flatMap((t) => [`### ${unmask(t.name, map)}`, unmask(t.description, map), ...t.quotes.map((q) => `> ${unmask(q, map)}`), '']),
      '## Follow-up questions',
      ...analysis.followUpQuestions.map((q) => `- ${unmask(q, map)}`),
    ].join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([md], { type: 'text/markdown' }));
    a.download = 'veil-analysis.md';
    a.click();
  }

  const entries = Object.entries(map);

  return (
    <div className="app">
      <header>
        <div className="brand">
          <span className="logo" aria-hidden>◐</span>
          <div>
            <h1>Veil</h1>
            <p>Analyse interviews with AI — without the names ever leaving your laptop.</p>
          </div>
        </div>
        <div className="status">
          <span className={deviceStatus === 'available' ? 'ok' : 'warn'}>On-device Gemini Nano: {deviceStatus === null ? 'checking…' : ({ available: 'ready', downloadable: 'ready to download (click Veil)', downloading: 'downloading…', unavailable: 'not supported on this device', 'no-api': 'Prompt API not enabled in this browser', error: 'error' } as Record<string, string>)[deviceStatus]}</span>
          <span className={online ? 'ok' : 'off'}>{online ? 'Online' : 'Offline — veiling still works'}</span>
          {!firebaseConfigured() && <span className="warn">Firebase not configured (.env.local)</span>}
        </div>
      </header>

      <ol className="steps">
        <li className={stage === 'input' ? 'on' : 'done'}>1 · Paste transcript</li>
        <li className={stage === 'veiled' ? 'on' : stage === 'analysed' ? 'done' : ''}>2 · Veil on device</li>
        <li className={stage === 'analysed' ? 'on' : ''}>3 · Analyse in cloud → reveal locally</li>
      </ol>

      {stage === 'input' && (
        <section className="card">
          <label htmlFor="raw">Interview transcript (stays on this device)</label>
          <textarea id="raw" value={raw} onChange={(e) => setRaw(e.target.value)} placeholder="Paste an interview transcript…" rows={14} />
          <div className="row">
            <button className="ghost" onClick={() => setRaw(SAMPLE_TRANSCRIPT)}>Load fictional sample</button>
            <button className="primary" disabled={!raw.trim() || !!busy} onClick={veil}>Veil it on this device</button>
          </div>
        </section>
      )}

      {stage !== 'input' && (
        <div className="grid">
          <section className="card">
            <h2>What the cloud will see</h2>
            <Highlighted text={masked} map={map} />
            <div className="row">
              {deviceFailed && (
                <label className="confirm">
                  <input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} /> I reviewed the text above and no real names remain
                </label>
              )}
              <button className="primary" disabled={!!busy || !online || entries.length === 0 || suspects.length > 0 || (deviceFailed && !reviewed)} onClick={analyse}>
                {online ? 'Analyse veiled text in the cloud' : 'Connect to analyse'}
              </button>
              <button className="ghost" onClick={() => { setStage('input'); setMap({}); setAnalysis(null); setSentPayload(''); setDismissed([]); }}>Start over</button>
            </div>
          </section>
          <section className="card side">
            {suspects.length > 0 && (
              <div className="suspects" role="alert">
                <p><strong>Possible names the model missed</strong> — veil them or confirm they don't identify anyone.</p>
                <ul>
                  {suspects.map((e) => (
                    <li key={e.text}>
                      <span className="orig">{e.text}</span>
                      <button onClick={() => setMap((m) => extendMap(m, [e]))}>Veil</button>
                      <button className="ghost" onClick={() => setDismissed((d) => [...d, e.text])}>Not identifying</button>
                    </li>
                  ))}
                </ul>
                <button className="primary" onClick={() => setMap((m) => extendMap(m, suspects))}>Veil all {suspects.length}</button>
              </div>
            )}
            <h2>Your private key <small>(never uploaded)</small></h2>
            <ul className="map">
              {entries.map(([o, t]) => (
                <li key={o}>
                  <span className={`chip chip-${t.slice(1, t.indexOf('_')).toLowerCase()}`}>{t}</span>
                  <span className="orig">{o}</span>
                  <button aria-label={`Un-veil ${o}`} onClick={() => removeEntity(o)}>×</button>
                </li>
              ))}
            </ul>
            <div className="add">
              <input value={manual} onChange={(e) => setManual(e.target.value)} placeholder="Missed something? Type it exactly" aria-label="Add identifier" />
              <select value={manualType} onChange={(e) => setManualType(e.target.value as EntityType)} aria-label="Type">
                {['PERSON', 'ORG', 'PLACE', 'CONTACT', 'ID', 'OTHER'].map((t) => <option key={t}>{t}</option>)}
              </select>
              <button onClick={addManual}>Veil</button>
            </div>
          </section>
        </div>
      )}

      {analysis && (
        <section className="card result">
          <div className="row between">
            <h2>Analysis — names restored on this device</h2>
            <button className="primary" onClick={downloadReport}>Download report (.md)</button>
          </div>
          <p>{unmask(analysis.summary, map)}</p>
          {analysis.themes.map((t, i) => (
            <div className="theme" key={i}>
              <h3>{unmask(t.name, map)}</h3>
              <p>{unmask(t.description, map)}</p>
              {t.quotes.map((q, j) => <blockquote key={j}>{unmask(q, map)}</blockquote>)}
            </div>
          ))}
          <h3>Follow-up questions</h3>
          <ul>{analysis.followUpQuestions.map((q, i) => <li key={i}>{unmask(q, map)}</li>)}</ul>
          <details>
            <summary>Exactly what was sent to the cloud</summary>
            <pre className="transcript small">{sentPayload}</pre>
          </details>
        </section>
      )}

      {(busy || log.length > 0) && (
        <section className="log" aria-live="polite">
          {busy && <p className="busy">{busy}</p>}
          {log.map((l, i) => <p key={i}>{l}</p>)}
        </section>
      )}

      <footer>Fictional sample data. Veil keeps the name ↔ placeholder key in memory on your device only.</footer>
    </div>
  );
}
