# MTMix

Live video production / switcher desktop app (Electron + React + TS). Full spec: `docs/SPEC.md` — read it first.

## Commands
- `npm run dev` — run the app
- `npm test` — vitest unit tests (must stay green)
- `npm run typecheck` — tsc for main + renderer
- `npm run build` — production build

## Rules
- UI text is Vietnamese. No emoji icons; use `lucide-react`.
- Business logic (transitions math, store reducers, ffmpeg arg builders) stays pure and unit-tested; write the test first (`tdd` skill).
- Renderer never touches Node directly; everything goes through the typed preload API `window.mtmix`.
- FFmpeg is the local binary (PATH or user setting). No paid APIs.
- Project skills live in `.claude/skills/` (ui-ux-pro-max, taste-skill, ui-styling, design-system, motion-design, accessible-animation, micro-interaction, tdd, diagnosing-bugs, codebase-design, mp-code-review). TokenEconomizer plugin is enabled in `.claude/settings.json`.
