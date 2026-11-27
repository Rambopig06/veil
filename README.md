# Veil — analyse interviews with AI, without the names ever leaving your laptop

**Live demo:** https://veil-hybrid-1e7d3.web.app  (Chrome with the Prompt API enabled, see below)

Researchers, nurses, HR teams and journalists sit on interview transcripts full of real names,
workplaces and phone numbers. Cloud AI would help them find themes in minutes, but pasting raw
transcripts into a chatbot breaks consent forms, ethics approvals and GDPR. So the work is still
done by hand.

Veil splits the job between two models with **Firebase AI Logic hybrid inference**:

| Step | Where | Model | Sees |
|---|---|---|---|
| 1. Detect identifiers | **On device** (`InferenceMode.ONLY_ON_DEVICE`) | Gemini Nano in Chrome | the raw transcript |
| 2. Replace them with placeholders (`[PERSON_1]`, `[ORG_2]`…) | On device | plain TypeScript | the raw transcript |
| 3. Thematic analysis | **In the cloud** (`InferenceMode.ONLY_IN_CLOUD`) | Gemini 3.5 Flash-Lite | **only the veiled text** |
| 4. Put the real names back into the results | On device | plain TypeScript | the private key |

The name ↔ placeholder key lives only in memory on the device. The cloud never sees a real name,
and the researcher still gets a report with real names in it.

## Why hybrid is the point (not a fallback)

- **Privacy:** the only model that ever sees raw text runs locally.
- **Capability:** long-transcript thematic analysis needs a cloud model; Nano does the narrow, sensitive part.
- **Offline:** veiling works with no network; analysis waits until you're back online.
- **Safety net:** before anything is sent, Veil checks the outgoing text for every known original and
  blocks the request if one is still there. Regex catches emails, phone numbers and long IDs even if
  the model misses them. First or last names used alone ("Gary said…") get the same placeholder as the full name.
  A second on-device safety net flags capitalised names still visible after veiling (e.g. a name the model missed) and blocks sending until each is veiled or dismissed.
- **Transparency:** the results page shows *exactly* what was sent to the cloud.

## Run it

```bash
npm install
cp .env.example .env.local   # Firebase web config + App Check debug token
npm run dev
```

On-device model (Chrome desktop):
1. `chrome://flags` → enable **Prompt API for Gemini Nano** and **Prompt API for Gemini Nano with Multimodal Input** → relaunch.
2. Click **Veil it on this device** once; Chrome downloads Gemini Nano on first use.

If the on-device model isn't available, Veil does **not** send raw text anywhere: you add identifiers
by hand in the private-key panel and must confirm a review before analysis.

### Firebase setup
- Firebase AI Logic with the Gemini Developer API (Spark plan).
- App Check enforced; this build uses an App Check **debug token** (`VITE_APPCHECK_DEBUG_TOKEN`), as allowed by the hackathon rules.
- Hosting: `npm run build && firebase deploy --only hosting`.

## Tests

```bash
npx vitest run
```

Property-based tests (fast-check) cover the core guarantees: `unmask(mask(x)) == x`, masked text
leaks none of the mapped originals, placeholders stay stable across chunks, and chunking respects
Gemini Nano's input limit.

## Code map
- `src/lib/ai.ts` — Firebase AI Logic: on-device detector + cloud analyst, App Check
- `src/lib/pseudonymize.ts` — reversible masking (pure functions)
- `src/lib/patterns.ts` — regex safety net
- `src/lib/chunk.ts` — splits long transcripts for the on-device context window
- `src/App.tsx` — UI

The sample transcript is fictional.

## License
MIT
