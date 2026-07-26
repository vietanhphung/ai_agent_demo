# AI Agent Demo — Autonomous Web Form Filler

A minimal, working example of an LLM-driven browser agent: given a plain-English
goal and a set of structured data, the agent drives a real browser (via
Playwright) to read a web page, decide what to do, and fill out and submit a
form — with no site-specific scraping code and no fixed click-sequence script.

The target here is a small dummy site bundled with this repo (a fictional
conference registration form, "DevConf 2026"), so the whole thing runs
end-to-end with no external dependencies beyond an LLM API key.

## What it demonstrates

- **Perception → decision → action loop.** The agent doesn't get handed the
  page's HTML or a hardcoded field map. It calls a `snapshotPage` tool to read
  the page's accessibility tree, decides what to fill next, acts, and can
  re-snapshot to confirm state before moving on.
- **A small, generic tool set** (`snapshotPage`, `fillField`, `selectOption`,
  `expandSection`, `clickButton`) defined once in
  [src/agent/tools.ts](src/agent/tools.ts) and never touched when retargeting
  the agent at a different form — it addresses elements by their visible
  label/role, not by CSS selectors tied to one page.
- **Ground-truth success checking.** The agent's own closing summary is never
  trusted. Submission is only counted as successful if the tool-call history
  shows an actual `clickButton` call matching a submit-like label
  (submit/send/confirm/finish/complete/save/register) that didn't error — see
  `runRegistrationAgent` in [src/agent/loop.ts](src/agent/loop.ts). This
  catches both a step-budget cutoff and the model giving up or hallucinating
  completion.
- **Three ways to trigger the same workflow** — one-shot CLI, HTTP API, and a
  polling scheduler — all sharing one concurrency-safe entrypoint.

## Architecture

```mermaid
flowchart TB
    subgraph Triggers
        CLI["CLI (run.ts)\nnpm run dev"]
        API["HTTP API (server.ts)\nPOST /run"]
        SCHED["Scheduler (scheduler.ts)\nfires every 5 min"]
    end

    CLI --> MAIN
    API --> MAIN
    SCHED --> MAIN

    subgraph MAIN["main.ts — shared entrypoint"]
        LOCK["Hash-keyed concurrency lock\n(duplicate in-flight runs rejected,\ndistinct ones run in parallel)"]
    end

    MAIN --> SESSION["session.ts\nlaunch Chromium, open a Page"]
    SESSION --> SITE["dummy-site/server.ts\nlocal HTTP server hosting\nthe registration form"]
    SESSION --> LOOP

    subgraph LOOP["agent/loop.ts — the agent"]
        MODEL["Gemini (Vercel AI SDK)\ngenerateText + tools, capped\nat 30 steps"]
        TOOLS["agent/tools.ts\nsnapshotPage / fillField /\nselectOption / expandSection /\nclickButton"]
        MODEL <--> TOOLS
    end

    TOOLS -- "reads/writes DOM via Playwright" --> SITE
    LOOP --> CHECK["Ground-truth check:\ndid a real Submit-like\nclick succeed?"]
    CHECK --> RESULT["result: { text, submitted, finishReason }"]
```

## Agent loop, step by step

1. **Trigger.** A caller (CLI, `POST /run`, or the scheduler) calls `main(formData)`.
2. **Lock.** `main` hashes the form data and rejects the call with a
   `RunInProgressError` if an identical run is already in flight; different
   payloads run concurrently, each in its own browser.
3. **Session.** `session.ts` launches a Chromium instance and navigates to the
   form (the local dummy site in this demo).
4. **Reasoning loop.** `runRegistrationAgent` calls Gemini with:
   - a system instruction describing the tools and the goal,
   - a prompt containing the structured data to enter,
   - the five tools bound to the live Playwright `Page`.

   The model repeats *observe → act* until the form is filled and it clicks
   the submit-like button, or it hits the 30-step cap:
   - `snapshotPage` — read the current accessibility tree to see what's
     visible (including collapsed sections it hasn't opened yet).
   - `expandSection` — open a collapsed section by its heading text.
   - `fillField` / `selectOption` — fill a text input or dropdown by its
     visible label (with a date-format guard on `fillField`).
   - `clickButton` — click a button by its accessible name.
5. **Verification.** After the model stops, the code (not the model) scans
   `result.toolResults` for a successful `clickButton` call whose label
   matches a submit verb. That, not the model's prose, is what `submitted`
   reports.
6. **Result.** Callers get back `{ text, submitted, finishReason }` — the API
   turns an unsubmitted result into a `500`, not a false `200`.

## Project structure

```
src/
  _internal/
    setup.ts        # model provider setup (Gemini via @ai-sdk/google)
    run.ts           # CLI entrypoint — one run, then shuts down
  agent/
    loop.ts          # prompt, tool wiring, ground-truth submit check
    tools.ts         # generic browser-action tools (site-agnostic)
  dummy-site/
    index.html       # the demo form (DevConf 2026 registration)
    server.ts        # tiny local HTTP server hosting index.html
  session.ts         # Playwright: launch browser, open page, navigate
  main.ts            # shared entrypoint + concurrency lock + defaults
  server.ts           # HTTP API (POST /run) + starts the scheduler
  scheduler.ts        # re-runs the workflow on an interval
```

## Running it

Requires Node.js 20+.

```bash
npm install
npx playwright install
```

Create a `.env` with a Gemini key (free tier available via
[Google AI Studio](https://aistudio.google.com/apikey)):

```
GOOGLE_GENERATIVE_AI_API_KEY=your_key_here
```

Run once (fills out the form with the default attendee data, prints the
result, exits):

```bash
npm run dev
```

Or run the HTTP API + scheduler:

```bash
npm run serve
# in another terminal:
curl -X POST localhost:3000/run \
  -H 'Content-Type: application/json' \
  -d '{"fullName": "Grace Hopper", "email": "grace@example.com", "ticketType": "General"}'
```

Set `HEADLESS=true` to run Chromium headless instead of watching it drive the
browser live.

## Retargeting this at a different site

Nothing in `tools.ts`, `session.ts`, or the API/scheduler/lock scaffolding is
specific to the dummy form. To point this at a different form or workflow:

1. Swap `dummy-site/index.html` for the real target (or just change the URL
   `session.ts`/`main.ts` navigates to).
2. Update the data shape and prompt in `agent/loop.ts`.
3. Everything else — the tool set, the concurrency lock, the ground-truth
   submit check, the CLI/API/scheduler triggers — carries over unchanged.
