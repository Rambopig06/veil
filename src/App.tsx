import { useEffect, useMemo, useState } from 'react';
import './App.css';
import { SAMPLE_INTERVIEWS } from './sample';
import { chunkTranscript } from './lib/chunk';
import { patternEntities, suspectNames } from './lib/patterns';
import { extendMap, mask, unmask, type Entity, type EntityType, type VeilMap } from './lib/pseudonymize';
import {
  analyseProjectInCloud,
  detectEntitiesOnDevice,
  firebaseConfigured,
  initFirebase,
  onDeviceStatus,
  warmUpDevice,
  type DeviceStatus,
  type ProjectAnalysis,
} from './lib/ai';
import { forgetProject, loadProject, newInterview, payloadLeaks, relabel, saveProject, tokenSpread, veiledPayload, type Interview } from './lib/project';
import { loadReport, reportIdFromHash, reportUrl, shareReport, type SharedReport } from './lib/share';

const TOKEN_SPLIT = /(\[(?:PERSON|ORG|PLACE|CONTACT|ID|OTHER)_\d+\])/g;
const IS_TOKEN = /^\[(PERSON|ORG|PLACE|CONTACT|ID|OTHER)_\d+\]$/;

function reverseMap(map: VeilMap): Record<string, string> {
  const r: Record<string, string> = {};
  for (const [o, t] of Object.entries(map)) if (!r[t] || o.length > r[t].length) r[t] = o;
  return r;
}

/** Text with placeholders drawn as chips. With `reveal`, chips show the real value (on this device only). */
function Veiled({ text, map, reveal = false }: { text: string; map: VeilMap; reveal?: boolean }) {
  const rev = useMemo(() => reverseMap(map), [map]);
  return (
    <>
      {text.split(TOKEN_SPLIT).map((p, i) => {
        if (!IS_TOKEN.test(p)) return <span key={i}>{p}</span>;
        const kind = p.slice(1, p.indexOf('_')).toLowerCase();
        const real = rev[p];
        return (
          <span key={i} className={`chip chip-${kind}${reveal && real ? ' revealed' : ''}`} title={real ? `On this device only: ${real}` : 'Name hidden'}>
            {reveal && real ? real : p}
          </span>
        );
      })}
    </>
  );
}

const STATUS_LABEL: Record<string, string> = {
  available: 'ready',
  downloadable: 'ready to download (click Veil)',
  downloading: 'downloading…',
  unavailable: 'not supported on this device',
  'no-api': 'Prompt API not enabled in this browser',
  error: 'error',
};

function Flow({ step }: { step: 0 | 1 | 2 | 3 }) {
  const items = [
    { where: 'On this device', model: 'Gemini Nano', what: 'finds every name, place and contact and swaps it for a placeholder' },
    { where: 'In the cloud', model: 'Gemini', what: 'finds themes across all interviews — it only ever sees placeholders' },
    { where: 'On this device', model: 'your private key', what: 'puts the real names back into the report' },
  ];
  return (
    <ol className="flow" aria-label="How Veil works">
      {items.map((it, i) => (
        <li key={i} className={`${i === 1 ? 'cloud' : 'device'} ${step === i + 1 ? 'on' : step > i + 1 ? 'done' : ''}`}>
          <span className="num">{i + 1}</span>
          <div>
            <strong>{it.where}</strong> <span className="model">· {it.model}</span>
            <p>{it.what}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

function Report({ a, map, total, reveal }: { a: ProjectAnalysis; map: VeilMap; total: number; reveal: boolean }) {
  const T = ({ t }: { t: string }) => <Veiled text={t} map={map} reveal={reveal} />;
  return (
    <div className="report">
      <p className="summary"><T t={a.summary} /></p>
      <h3>Themes across interviews</h3>
      <div className="themes">
        {a.themes.map((t, i) => (
          <article className="theme" key={i}>
            <header>
              <h4><T t={t.name} /></h4>
              <div className="spread" aria-label={`Appears in ${t.interviews.length} of ${total} interviews`}>
                <div className="bar"><span style={{ width: `${Math.min(100, (t.interviews.length / Math.max(1, total)) * 100)}%` }} /></div>
                <small>{t.interviews.length}/{total} · {t.interviews.join(' ')}</small>
              </div>
            </header>
            <p><T t={t.description} /></p>
            {t.quotes.map((q, j) => (
              <blockquote key={j}><span className="who">{q.interview}</span><T t={q.quote} /></blockquote>
            ))}
          </article>
        ))}
      </div>
      <div className="cols">
        <section>
          <h3>Each participant in one line</h3>
          <ul className="plain">{a.perInterview.map((p, i) => <li key={i}><span className="who">{p.interview}</span><T t={p.oneLine} /></li>)}</ul>
        </section>
        <section>
          <h3>Where they disagree</h3>
          <ul className="plain">{a.tensions.map((x, i) => <li key={i}><T t={x} /></li>)}</ul>
          <h3>Ask next time</h3>
          <ul className="plain">{a.followUpQuestions.map((x, i) => <li key={i}><T t={x} /></li>)}</ul>
        </section>
      </div>
    </div>
  );
}

function SharedView({ id }: { id: string }) {
  const [rep, setRep] = useState<SharedReport | null | undefined>(undefined);
  const [err, setErr] = useState('');
  const local = useMemo(() => loadProject(), []);
  const map = local?.map ?? {};
  const canReveal = !!rep && Object.values(map).some((t) => JSON.stringify(rep.analysis).includes(t));
  const [reveal, setReveal] = useState(false);
  useEffect(() => {
    initFirebase();
    loadReport(id).then(setRep).catch((e) => setErr((e as Error).message));
  }, [id]);
  return (
    <div className="app">
      <header className="top">
        <div className="brand"><span className="logo" aria-hidden>◐</span><div><h1>Veil</h1><p>Shared report · names hidden</p></div></div>
        <a className="btn ghost" href={location.pathname}>Open Veil</a>
      </header>
      {err && <p className="alert">{err}</p>}
      {rep === undefined && !err && <p className="muted">Loading report…</p>}
      {rep === null && <p className="alert">This report does not exist.</p>}
      {rep && (
        <section className="card">
          <div className="row between">
            <div>
              <h2>Interview study · {rep.participants.length} participants</h2>
              <p className="muted small">This link stores only placeholders. Real names exist only on the researcher's own device.</p>
            </div>
            {canReveal ? (
              <label className="toggle"><input type="checkbox" checked={reveal} onChange={(e) => setReveal(e.target.checked)} /> Show names with my key (this device)</label>
            ) : (
              <span className="pill lock">🔒 You don't hold the key</span>
            )}
          </div>
          <Report a={rep.analysis} map={map} total={rep.participants.length} reveal={reveal} />
        </section>
      )}
    </div>
  );
}

export default function App() {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => {
    const on = () => setHash(location.hash);
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const sharedId = reportIdFromHash(hash);
  if (sharedId) return <SharedView key={sharedId} id={sharedId} />;
  return <Workspace />;
}

function Workspace() {
  const initial = useMemo(() => loadProject(), []);
  const [interviews, setInterviews] = useState<Interview[]>(initial?.interviews?.length ? initial.interviews : [newInterview(0)]);
  const [map, setMap] = useState<VeilMap>(initial?.map ?? {});
  const [sel, setSel] = useState<string>(interviews[0].id);
  const [busy, setBusy] = useState('');
  const [log, setLog] = useState<string[]>([]);
  const [deviceStatus, setDeviceStatus] = useState<DeviceStatus | null>(null);
  const [online, setOnline] = useState(navigator.onLine);
  const [analysis, setAnalysis] = useState<ProjectAnalysis | null>(null);
  const [sent, setSent] = useState<{ label: string; text: string }[]>([]);
  const [reveal, setReveal] = useState(true);
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [deviceFailed, setDeviceFailed] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [manual, setManual] = useState('');
  const [manualType, setManualType] = useState<EntityType>('PERSON');
  const [shareLink, setShareLink] = useState('');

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
  useEffect(() => saveProject({ interviews, map }), [interviews, map]);

  const note = (m: string) => setLog((l) => [...l, m]);
  const current = interviews.find((i) => i.id === sel) ?? interviews[0];
  const withText = interviews.filter((i) => i.raw.trim());
  const allVeiled = withText.length > 0 && withText.every((i) => i.veiled);
  const suspects = useMemo(() => {
    const seen = new Map<string, Entity>();
    for (const it of interviews) if (it.veiled) for (const e of suspectNames(mask(it.raw, map))) if (!dismissed.includes(e.text)) seen.set(e.text, e);
    return Array.from(seen.values());
  }, [interviews, map, dismissed]);
  const leaked = useMemo(() => (allVeiled ? payloadLeaks(withText, map) : []), [allVeiled, withText, map]);
  const spread = useMemo(() => tokenSpread(withText, map), [withText, map]);
  const step: 0 | 1 | 2 | 3 = analysis ? 3 : allVeiled ? 2 : 1;

  function update(id: string, patch: Partial<Interview>) {
    setInterviews((l) => l.map((i) => (i.id === id ? { ...i, ...patch } : i)));
    setAnalysis(null);
    setShareLink('');
  }
  function addInterview() {
    const it = newInterview(interviews.length);
    setInterviews((l) => [...l, it]);
    setSel(it.id);
  }
  function removeInterview(id: string) {
    const left = relabel(interviews.filter((i) => i.id !== id));
    const next = left.length ? left : [newInterview(0)];
    setInterviews(next);
    if (sel === id) setSel(next[0].id);
    setAnalysis(null);
  }
  function loadSamples() {
    const list = SAMPLE_INTERVIEWS.map((s, i) => newInterview(i, s.text, s.title));
    setInterviews(list);
    setSel(list[0].id);
    setMap({});
    setAnalysis(null);
    setShareLink('');
    setDismissed([]);
    setLog([]);
  }
  function forget() {
    forgetProject();
    const it = newInterview(0);
    setInterviews([it]);
    setSel(it.id);
    setMap({});
    setAnalysis(null);
    setShareLink('');
    setLog(['Project and private key deleted from this device.']);
  }

  async function veilAll() {
    setLog([]);
    setAnalysis(null);
    setShareLink('');
    setBusy('Detecting identifiers on this device…');
    warmUpDevice((p) => setBusy(`Preparing on-device model… ${Math.round(p * 100)}%`));
    let next = { ...map };
    let failed = false;
    const done: string[] = [];
    for (const it of withText.filter((x) => !x.veiled)) {
      next = extendMap(next, patternEntities(it.raw));
      let found = 0;
      for (const [ci, c] of chunkTranscript(it.raw).entries()) {
        setBusy(`${it.label}: Gemini Nano reading part ${ci + 1} on this device…`);
        try {
          const { entities } = await detectEntitiesOnDevice(c);
          next = extendMap(next, entities);
          found += entities.length;
        } catch (e) {
          failed = true;
          note(`${it.label}: on-device model unavailable (${(e as Error).message}). Raw text was NOT sent anywhere.`);
          break;
        }
      }
      if (!failed) note(`${it.label}: Gemini Nano found ${found} identifiers (on device)`);
      done.push(it.id);
      if (failed) break;
    }
    const shared = Object.entries(tokenSpread(withText, next)).filter(([, n]) => n > 1).length;
    if (shared) note(`Shared key: ${shared} people/places appear in more than one interview and keep the same placeholder everywhere.`);
    if (failed) note('Add any remaining names in the private-key panel, then confirm the review.');
    setMap(next);
    setInterviews((l) => l.map((i) => (done.includes(i.id) || i.raw.trim() ? { ...i, veiled: true } : i)));
    setDeviceFailed(failed);
    setReviewed(false);
    setDismissed([]);
    setBusy('');
  }

  async function analyse() {
    if (leaked.length || suspects.length) {
      note(`Blocked: ${leaked.length + suspects.length} identifier(s) still visible. Nothing was sent.`);
      return;
    }
    const payload = veiledPayload(withText, map);
    setBusy(`Analysing ${payload.length} veiled interviews in the cloud…`);
    setSent(payload);
    try {
      const { analysis, source } = await analyseProjectInCloud(payload);
      setAnalysis(analysis);
      setReveal(true);
      note(`Cloud analysis done (${source}). Only placeholders and participant codes left this device.`);
    } catch (e) {
      note(`Cloud analysis failed: ${(e as Error).message}`);
    }
    setBusy('');
  }

  async function share() {
    if (!analysis) return;
    setBusy('Saving the veiled report for your team…');
    try {
      const id = await shareReport(analysis, withText.map((i) => i.label), map);
      setShareLink(reportUrl(id));
      note('Shared report saved in Firestore — placeholders only. Your key stayed on this device.');
    } catch (e) {
      note(`Share failed: ${(e as Error).message}`);
    }
    setBusy('');
  }

  function download(name: string, body: string, type: string) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([body], { type }));
    a.download = name;
    a.click();
  }
  function exportMarkdown() {
    if (!analysis) return;
    const u = (t: string) => unmask(t, map);
    const md = [
      `# Interview study — ${withText.length} participants (names restored locally by Veil)`,
      '',
      u(analysis.summary),
      '',
      '## Themes',
      ...analysis.themes.flatMap((t) => [`### ${u(t.name)} (${t.interviews.join(', ')})`, u(t.description), ...t.quotes.map((q) => `> **${q.interview}:** ${u(q.quote)}`), '']),
      '## Participants',
      ...analysis.perInterview.map((p) => `- **${p.interview}:** ${u(p.oneLine)}`),
      '',
      '## Where they disagree',
      ...analysis.tensions.map((x) => `- ${u(x)}`),
      '',
      '## Follow-up questions',
      ...analysis.followUpQuestions.map((x) => `- ${u(x)}`),
    ].join('\n');
    download('veil-report.md', md, 'text/markdown');
  }
  function exportCodebook() {
    if (!analysis) return;
    const esc = (s: string) => `"${s.replace(/"/g, '""')}"`;
    const rows = [['theme', 'participant', 'quote']];
    for (const t of analysis.themes) for (const q of t.quotes) rows.push([unmask(t.name, map), q.interview, unmask(q.quote, map)]);
    download('veil-codebook.csv', rows.map((r) => r.map(esc).join(',')).join('\n'), 'text/csv');
  }

  function addManual() {
    const t = manual.trim();
    if (!t || !interviews.some((i) => i.raw.includes(t))) return;
    setMap((m) => extendMap(m, [{ text: t, type: manualType }]));
    setManual('');
  }
  function removeEntity(orig: string) {
    setMap((m) => {
      const tok = m[orig];
      return Object.fromEntries(Object.entries(m).filter(([, t]) => t !== tok));
    });
  }

  const people = Object.entries(reverseMap(map));
  const canAnalyse = allVeiled && online && !busy && leaked.length === 0 && suspects.length === 0 && (!deviceFailed || reviewed);

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <span className="logo" aria-hidden>◐</span>
          <div>
            <h1>Veil</h1>
            <p>Analyse interview studies with AI — the names never leave your laptop.</p>
          </div>
        </div>
        <div className="status">
          <span className={`pill ${deviceStatus === 'available' ? 'ok' : 'warn'}`}>On-device Gemini Nano: {deviceStatus ? STATUS_LABEL[deviceStatus] : 'checking…'}</span>
          <span className={`pill ${online ? 'ok' : 'off'}`}>{online ? 'Online' : 'Offline — veiling still works'}</span>
          {!firebaseConfigured() && <span className="pill warn">Firebase not configured</span>}
        </div>
      </header>

      <Flow step={step} />

      <div className="workspace">
        <aside className="card list" aria-label="Interviews">
          <div className="row between tight">
            <h2>Interviews</h2>
            <button className="icon" onClick={addInterview} aria-label="Add interview">＋</button>
          </div>
          <ul>
            {interviews.map((it) => (
              <li key={it.id} className={it.id === current.id ? 'sel' : ''}>
                <button className="item" onClick={() => setSel(it.id)}>
                  <span className="who">{it.label}</span>
                  <span className="title">{it.title || (it.raw.trim() ? `${it.raw.trim().slice(0, 28)}…` : 'Empty')}</span>
                  <span className={`dot ${it.veiled ? 'ok' : it.raw.trim() ? 'warn' : ''}`} aria-label={it.veiled ? 'veiled' : 'not veiled'} />
                </button>
                <button className="icon small" onClick={() => removeInterview(it.id)} aria-label={`Remove ${it.label}`}>×</button>
              </li>
            ))}
          </ul>
          <button className="btn ghost wide" onClick={loadSamples}>Load fictional study (3 nurses)</button>
          <p className="muted small">Saved only in this browser. <button className="link" onClick={forget}>Forget project</button></p>
        </aside>

        <main className="card main">
          <div className="row between tight">
            <h2>
              {current.label}
              <input className="title-input" value={current.title} placeholder="private note (never sent)" onChange={(e) => update(current.id, { title: e.target.value })} aria-label="Private note" />
            </h2>
            {current.veiled && <button className="btn ghost small" onClick={() => update(current.id, { veiled: false })}>Edit text</button>}
          </div>
          {current.veiled ? (
            <>
              <p className="muted small">What the cloud will see for {current.label}:</p>
              <pre className="transcript"><Veiled text={mask(current.raw, map)} map={map} /></pre>
            </>
          ) : (
            <textarea value={current.raw} onChange={(e) => update(current.id, { raw: e.target.value })} placeholder="Paste an interview transcript… (stays on this device)" rows={16} aria-label={`Transcript ${current.label}`} />
          )}
          <div className="row">
            <button className="btn primary" disabled={!withText.length || !!busy || allVeiled} onClick={veilAll}>
              {allVeiled ? `✓ ${withText.length} interviews veiled on this device` : `Veil ${withText.length || ''} interview${withText.length === 1 ? '' : 's'} on this device`}
            </button>
            {deviceFailed && (
              <label className="confirm"><input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} /> I reviewed every interview and no real names remain</label>
            )}
            <button className="btn cloud" disabled={!canAnalyse} onClick={analyse}>
              {online ? `Analyse ${withText.length} veiled interviews in the cloud` : 'Connect to analyse'}
            </button>
          </div>
          {allVeiled && (leaked.length > 0 || suspects.length > 0) && <p className="alert small">Sending is blocked until every identifier is veiled or dismissed.</p>}
        </main>

        <aside className="card side" aria-label="Private key">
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
              <button className="btn primary small" onClick={() => setMap((m) => extendMap(m, suspects))}>Veil all {suspects.length}</button>
            </div>
          )}
          <h2>Private key <small>never uploaded</small></h2>
          <p className="muted small">One key for the whole study: the same person keeps the same placeholder in every interview.</p>
          <ul className="map">
            {people.map(([tok, orig]) => (
              <li key={tok}>
                <span className={`chip chip-${tok.slice(1, tok.indexOf('_')).toLowerCase()}`}>{tok}</span>
                <span className="orig">{orig}</span>
                {(spread[tok] ?? 0) > 1 && <span className="badge" title="Appears in several interviews">×{spread[tok]}</span>}
                <button className="icon small" aria-label={`Un-veil ${orig}`} onClick={() => removeEntity(orig)}>×</button>
              </li>
            ))}
            {people.length === 0 && <li className="muted small">Nothing veiled yet.</li>}
          </ul>
          <div className="add">
            <input value={manual} onChange={(e) => setManual(e.target.value)} placeholder="Missed something? Type it exactly" aria-label="Add identifier" />
            <select value={manualType} onChange={(e) => setManualType(e.target.value as EntityType)} aria-label="Type">
              {['PERSON', 'ORG', 'PLACE', 'CONTACT', 'ID', 'OTHER'].map((t) => <option key={t}>{t}</option>)}
            </select>
            <button onClick={addManual}>Veil</button>
          </div>
        </aside>
      </div>

      {analysis && (
        <section className="card result">
          <div className="row between">
            <h2>Study report</h2>
            <div className="seg" role="group" aria-label="View">
              <button className={!reveal ? 'on' : ''} onClick={() => setReveal(false)}>As the cloud saw it</button>
              <button className={reveal ? 'on' : ''} onClick={() => setReveal(true)}>Names restored on this device</button>
            </div>
          </div>
          <Report a={analysis} map={map} total={withText.length} reveal={reveal} />
          <div className="row actions">
            <button className="btn primary" onClick={exportMarkdown}>Download report (.md)</button>
            <button className="btn ghost" onClick={exportCodebook}>Export codebook (.csv)</button>
            <button className="btn cloud" disabled={!!busy} onClick={share}>Share veiled report with my team</button>
          </div>
          {shareLink && (
            <div className="share">
              <p><strong>Team link</strong> — teammates see placeholders only; you see names because your key is on this device.</p>
              <div className="row tight">
                <input readOnly value={shareLink} aria-label="Share link" onFocus={(e) => e.target.select()} />
                <button className="btn ghost small" onClick={() => navigator.clipboard?.writeText(shareLink)}>Copy</button>
                <a className="btn ghost small" href={shareLink} target="_blank" rel="noreferrer">Open</a>
              </div>
            </div>
          )}
          <details>
            <summary>Exactly what was sent to the cloud</summary>
            {sent.map((p) => (
              <div key={p.label}>
                <h4>{p.label}</h4>
                <pre className="transcript small">{p.text}</pre>
              </div>
            ))}
          </details>
        </section>
      )}

      {(busy || log.length > 0) && (
        <section className="log" aria-live="polite">
          {busy && <p className="busy">{busy}</p>}
          {log.map((l, i) => <p key={i}>{l}</p>)}
        </section>
      )}

      <footer>Fictional sample data. Veil keeps the name ↔ placeholder key only in this browser.</footer>
    </div>
  );
}
