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
