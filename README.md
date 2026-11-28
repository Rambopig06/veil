# Veil — analyse interview studies with AI, without the names ever leaving your laptop

**Live app:** https://veil-hybrid-1e7d3.web.app  (desktop Chrome with the Prompt API enabled — see below; installable as an app)

Researchers, nurses, HR teams and journalists sit on interview studies full of real names,
workplaces and phone numbers. Cloud AI would find the patterns across those interviews in minutes,
but pasting raw transcripts into a chatbot breaks consent forms, ethics approvals and GDPR.
So the work is still done by hand.

Veil splits the job between two models with **Firebase AI Logic hybrid inference**:

| Step | Where | Model | Sees |
|---|---|---|---|
| 1. Detect identifiers in every interview | **On device** (`InferenceMode.ONLY_ON_DEVICE`) | Gemini Nano in Chrome | raw transcripts |
| 2. Replace them with placeholders using **one key for the whole study** | On device | TypeScript | raw transcripts |
| 3. Cross-interview thematic analysis | **In the cloud** (`InferenceMode.ONLY_IN_CLOUD`) | Gemini 3.5 Flash-Lite | **only veiled text + participant codes** |
| 4. Put the real names back into the report | On device | TypeScript | the private key |
| 5. Share with the team | Cloud Firestore | — | **only the veiled report** |

## Features
- **Studies, not single files.** Add several interviews (P1, P2, …). The same person keeps the same
  placeholder in every interview, so the cloud can connect the dots without learning who anyone is.
- **Cross-interview report:** themes with how many participants raised them, quotes tagged by participant,
  one line per participant, where participants disagree, and questions for the next round.
- **One-click switch** between “as the cloud saw it” (placeholders) and “names restored on this device”.
- **Two safety nets before anything is sent:** a regex pass for emails, phone numbers and IDs, and an
  on-device check for capitalised names still visible after veiling. Sending is blocked until every
  identifier is veiled or explicitly dismissed. The outgoing payload is checked for every known original.
- **Team link (Firestore):** stores only the veiled report. Teammates see placeholders; the author, whose key
  is on their own device, can reveal names. Firestore rules allow create/get only — no listing, edits or deletes.
- **Exports:** Markdown report and a CSV codebook for qualitative-analysis tools.
- **Installable & offline:** a PWA with an offline shell. Veiling runs without a network; analysis waits until
  you're back online. Projects and the key live only in this browser (“Forget project” deletes them).
- **Transparency:** “Exactly what was sent to the cloud” shows the payload, interview by interview.

If the on-device model isn't available, Veil does **not** send raw text anywhere: you add identifiers by hand
and must confirm a review before analysis.

## Run it

```bash
npm install
cp .env.example .env.local   # Firebase web config + App Check debug token
npm run dev
```

On-device model (Chrome desktop):
1. `chrome://flags` → enable **Prompt API for Gemini Nano** and **Prompt API for Gemini Nano with Multimodal Input** → relaunch.
2. Click **Load fictional study**, then **Veil … on this device**; Chrome downloads Gemini Nano on first use.

### Firebase
- **AI Logic** (Gemini Developer API) — on-device detector + cloud analyst, both in `src/lib/ai.ts`.
- **App Check** — enforced; this build uses a debug token (`VITE_APPCHECK_DEBUG_TOKEN`), as allowed by the hackathon rules.
- **Cloud Firestore** — veiled team reports (`src/lib/share.ts`, `firestore.rules`).
- **Hosting** — `npm run build && firebase deploy --only hosting,firestore:rules`.

## Tests

```bash
npx vitest run
```

Property-based tests (fast-check) cover the core guarantees: `unmask(mask(x)) == x`, masked text leaks none of
the mapped originals, placeholders stay stable as the key grows, chunking respects Gemini Nano's input limit,
the same person gets the same placeholder across interviews, private notes never reach the payload, and
participant codes from the cloud are sanitised.

## Code map
- `src/lib/ai.ts` — Firebase AI Logic: on-device detector, cloud analysts, App Check
- `src/lib/pseudonymize.ts` — reversible masking (pure functions)
- `src/lib/patterns.ts` — regex safety net + missed-name safety net
- `src/lib/chunk.ts` — splits long transcripts for the on-device context window
- `src/lib/project.ts` — multi-interview study, shared key, payload checks, local persistence
- `src/lib/share.ts` — veiled team reports in Firestore
- `src/App.tsx` — UI

All sample interviews are fictional.

## License
MIT
