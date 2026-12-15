# Todo
- [x] Shell, review queue, mock interview, mobile layout (verified at 390px: 591 threads, 0 overflow)
- [x] Vertical 1: 34 topics (Tiers 1-7, incl. language/framework fundamentals with Debug threads)
- [x] Vertical 3: 10 topics (Tier 8) from the PDF and RL guide, incl. Verity builds
- [x] Per-vertical pages; product docs in docs/products/
- [ ] Vertical 2 (agentic): waiting for the user's guide; page says "not written yet"
- [ ] Review pass in a fresh context: spot-check technical claims against official docs (all tiers)
- [ ] Push branch and open PR (not done; user has not asked)
- [ ] Keep Verity topic 44 in step with RL-Env tasks/todo.md as phases land

## Update 2026-12-13
- [x] Independent review of V1 and V3 (9 reviewers); committed as 43e28ab.
- [x] Completed chains get a darker cream card.
- [x] Guide format (`src/content/guide-schema.ts`, `guides/`, `GuidePage`) and 10 Tier 8 guides; reviewed by 2 fresh-context reviewers; practice chains kept below the guide.
- [x] `topics/verity-builds.ts` status synced with RL-Env `tasks/todo.md` (re-sync when RL-Env items 2.11, 7.3-7.6, Phase 8 change).
- [ ] Guides not yet verified: Docker/Harbor snippets unrun; Inspect log format, Firecracker snapshots, garak, Daytona specifics unchecked.
- [ ] Optional: guides for Vertical 1 topics (same format); Vertical 2 still waiting for the user's syllabus.
- [ ] Push branch and open PR (not requested yet).

## Update 2026-12-14
- [x] Vertical 4 "My interviews" with Jobs and Projects headings; Verity moved from V3 to Projects (tier 'Projects'); Mercor topic + guide (`mercor-experience`).
- [ ] User must read every `[confirm: ...]` in the Mercor keyPoints/guide and swap in real details; invented examples (patch A/B/C, cost sketches) are labelled illustrative.
- [ ] Unverified: Dockerfiles unbuilt (daemon was down), Rosetta/QEMU AVX wording, MKL-on-Conda.
- [ ] Future: more Jobs/Projects topics (e.g. other roles), V2 syllabus, push + PR.

## Update 2026-12-14 (later)
- [x] ChefPulse (UnternehmerTUM x Marmon) added to Vertical 4 Jobs: 28 practice chains + 12-section guide. All accuracy/load numbers are synthetic/simulated and must be spoken with that label.
- [x] Verity guide gained sections 10-12 (running Verity, workflows, human steps) from the repo's docs/GUIDE.md; one new practice chain 'ver-run-demo'.
- [ ] User must fill every `[confirm: ...]` (role, dates, team size, what the client saw) for Mercor and ChefPulse.
- [ ] Unverified: Gemini 2.5 Flash thinking/2048-token cap, google-generativeai deprecation, top-k/top-p order, default NMS IoU by Ultralytics version, thread-pool size formula.
- [ ] Not pushed: commits after a3422b6 are local on feat/guides-and-interviews.

## Update 2026-12-15
- [x] Deep Research Agent (Projects): 30 chains + 16-section guide.
- [x] AstriX (Projects, one card -> /group/astrix hub with 9 parts): each part has a guide and 22-27 practice chains. src/content/groups.ts, GroupPage.
- [x] Vertical 2 live: 23 guide-only topics (22 roadmap topics + flagship), Tier A-D headings. Schema allows chains: [] and topic number up to 200.
- [ ] Possible bug in the user's AstriX code: member.service.ts catches Postgres 23505 via error.code, but drizzle-orm 0.45.2 wraps it in DrizzleQueryError (code lives in .cause). Unverified at runtime; not fixed (repo read-only for us).
- [ ] User must fill every `[confirm: ...]` in Mercor, ChefPulse, Deep Research Agent, AstriX content.
- [ ] Not pushed: commits after 314208b are local on feat/guides-and-interviews.

- [x] 2026-12-15: Vertical 4 'Interview' group (tier Interview): 5 topics (ChefPulse, Mercor, AstriX, Deep Research, resume) of 25-31 chains each, matrix question -> follow-up -> follow-up on follow-up, with code snippets, 'extra' and interviewer pushbacks (schema fields `extra`, `pushbacks`; gate `interview.test.ts`).
- [ ] User: fix resume (AstriX says MongoDB but repo is Postgres+Drizzle since commit 3e75712; Community Builders is a programme not a cert; label ChefPulse numbers synthetic; Mercor title is a contract); fill every `[confirm: ...]`.

- [x] 2026-12-15: independent review of Interview topics (6-7.5/10) and guides (8/10); fixes applied (see tasks/review-fixes.md): factual errors, invented specifics, spoken length, AI-authorship honesty, ~35 new chains.
