# Project memory

## Product intent & audience

- AI-powered app using Groq LPU as the LLM backend via an Express API server.
- Express server on port 3001 serves API routes; Vite dev server serves the frontend and proxies `/api` to it.
- `/api/health` endpoint reports Groq connectivity status and active model.
- App appears to be a shop/business management tool (rupee-denominated figures, shop names, payment-vs-invoice matching, aging pillars view) with an AI chat assistant branded "Ask Cadence."
- Four "rooms" serve as top-level navigation sections.

## Brand personality & voice

- Not yet inferred.

## Visual design & UX direction

- Status pill indicator: green + "Groq LPU" label when connected; "Offline Prototype" when not.
- Chat UI ("Ask Cadence") with suggestion chips; a floating Ask Cadence button is available outside chat.
- Theme toggle exists (light/dark).
- Mobile breakpoint at 640px; `prefers-reduced-motion` media query is used.
- Mobile optimizations applied:
  - Chat window goes full-screen edge-to-edge; composer sits above keyboard with iPhone safe-area padding.
  - Touch targets sized for fingers on buttons, chips, theme toggle, shop action buttons; tap-highlight removed.
  - Top room tabs scroll horizontally instead of wrapping.
  - Input font-size set to prevent iPhone auto-zoom on focus.
  - Aging pillars and payment-vs-invoice layouts stack vertically on narrow screens.
  - Floating Ask Cadence button no longer overlaps bottom content.

## Decisions, constraints & rationale

- Default `dev` script set to `dev:all` so Vite and Express start together (concurrent run).
- Vite proxies `/api` requests to `http://localhost:3001`.
- `.env` file required with `GROQ_API_KEY`; `.env.example` provided as template.
- Assistant environment blocks long-running dev servers; the preview panel manages its own server process.
- Mobile CSS lives at a single 640px breakpoint; edits there must preserve existing fine-tuning rules to avoid regressions.

## Open questions & assumptions

- No `.env` exists yet; user must create one with a Groq API key from console.groq.com/keys.
- Exact Groq models used and any API routes beyond `/api/health` not yet confirmed.
- Production deployment strategy for the Express server is undecided.
- Actual-device mobile testing not performed in assistant environment; user should verify on phone.