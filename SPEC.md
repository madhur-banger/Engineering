# Interview Trainer — Vertical 1 (Deep Engineering)

## Objective
A static, interactive site that drills backend / infra / cloud / DevOps / frontend topics the way a real
interviewer does: one opening question, then 2–3 follow-ups that build on the previous answer.
Source syllabus: the 28-topic "Deep Engineering Roadmap" (Tiers 1–6).

## Users
One learner: a 2026 grad preparing for backend/infra/platform interviews. Stack: Python, FastAPI, Express,
TypeScript, React, AWS, Terraform, GitHub Actions.

## Scope of build 1
- Full app shell: home, topic pages, chain player, spaced-repetition review, mock interview, stats.
- 3 topics fully written (8 chains each): 3 Databases, 4 Distributed systems, 5 System design.
- The other 25 topics appear as "coming soon" cards, driven by the same registry.

## Content model
Topic → Chain (an interview thread, 3–4 steps) → Step (opener + follow-ups).
Step kinds: `open` (model answer + self-grade), `mcq` (explains every option), `oneword`,
`code-bug` (click the buggy lines), `code-fill` (fill blanks).
Rules: every chain has ≥2 follow-ups; each follow-up has a `bridge` line reacting to the prior answer;
answers are written the way a person speaks; code uses FastAPI / Express / TypeScript / React / SQL / Terraform.

## Behaviour
- Progress and review state in localStorage only. No backend, no accounts.
- Leitner spaced repetition: grade nailed/partial/missed per step → box + due date.
- Light, warm palette (cream, blush, peach, sage, lavender). CSS-only animation. Respect `prefers-reduced-motion`.

## Non-goals
Backend, auth, sync across devices, user-generated content, the other two verticals.

## Success criteria
- `npm run typecheck`, `npm test`, `npm run build` pass.
- Content test validates every chain against the Zod schema and the follow-up rules.
- A full chain is playable end to end in the browser.

## Boundaries
- Ask before adding dependencies beyond react, react-router-dom, zod, vite, vitest, typescript.
- Never commit to main; work on a branch and open a PR.
