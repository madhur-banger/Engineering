# Plan

1. Foundations: tsconfig, vite config, content schema (Zod) + types.
2. Pure logic with tests first: SRS scheduling, one-word answer matching, progress store reducer, content validation.
3. UI shell: theme CSS, layout, router, home, topic page.
4. Chain player: per-kind step components, bridge bubbles, self-grading, summary.
5. Review queue, mock interview, stats page.
6. Content (parallel, disjoint files, one agent per topic): databases, distributed-systems, system-design.
7. Verify: typecheck, tests, build, browser walkthrough with Playwright screenshot.
8. Later builds: remaining 25 topics, same schema.

Verification: content test gates agent output; Playwright walkthrough gates UI.
