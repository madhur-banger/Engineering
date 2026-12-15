# Brief: Vertical 2 (Agentic engineering) teaching guides

Read `tasks/content-brief-guide.md` first (guide schema `src/content/guide-schema.ts`, quality bar, the gate in `src/content/guides.test.ts`). Everything there applies, with the changes below. The syllabus is `tasks/agentic-roadmap-source.md` (the user's own "AI Agents Roadmap", December 2026). Read the whole thing once so you know where your topics sit, then write only your assigned topics.

## The task
For each assigned topic, write ONE file: `src/content/guides/<slug>.ts` exporting `guide: Guide` with the slug of the topic. The topic stub files in `src/content/topics/agent-*.ts` already exist and must not be edited. Do not edit any other file. No git.

## Audience and goal
The reader is a 2026 graduate software engineer, strong on backend, infra and security (Vertical 1), **new to AI**. The syllabus lists "what to know" bullets and a "practical use case". Your guide must make that **explainable**: take every bullet and turn it into teaching. Define terms, explain the mechanism and the *why*, show a concrete example, show the failure, say what to do about it. The reader should finish able to explain the topic to someone else and to build the practical use case.

## Required shape (adapt to the topic; 8-11 sections)
1. Why this matters and where it sits in "Agent = Model + Harness" (with the syllabus priority tag stated honestly), plus a `terms` block of vocabulary.
2. The mechanism, built up from first principles, with a diagram in a `text` block where it helps.
3. One section per cluster of the syllabus bullets, each with a worked example (numbers, trace or small program).
4. Real code in Python (and TypeScript where natural) that actually runs against a **fake model** so no API key is needed: write a tiny scripted `FakeModel` for demos. Run it in a temp dir under the scratchpad and paste the REAL output into a caption or `text` block. Where you show a real provider call (Anthropic, OpenAI, Gemini, Bedrock), verify the request shape against the current official docs and mark it as not executed.
5. A "Build it" section that walks through the syllabus's practical use case step by step (architecture, key files, the test that proves it works, what to measure), concrete enough to follow.
6. Failure modes and a debugging walk-through on real-looking evidence.
7. "In practice" callouts reporting what real teams, products and docs do (Anthropic, OpenAI, Google, LangChain, Temporal, Pipecat, OWASP, etc.), each naming its source. Only claim what you read.
8. How it connects to the user's other verticals and their own projects where it genuinely fits (e.g. Vertical 1 reliability and security, Vertical 3 evals and graders, their Deep Research Agent and Verity builds), as short cross-references.
9. A closing "If you only remember five things" list.

## Rules
- **Research the current state (December 2026).** This field moves monthly. Use Context7/WebSearch/WebFetch to read primary sources (provider docs and engineering blogs, the MCP spec, OWASP, framework docs). Do not cite a page you did not open. Prefer primary over commentary.
- **No stale or invented specifics.** Never invent prices, benchmark scores, model names, version numbers, flags or API fields. Say "check current pricing" instead of quoting a price. If a model or SDK detail cannot be verified, describe the concept and say what to check.
- **Honest.** Mark what you ran versus what you only read. Mark anything unverified. Do not overclaim what a technique achieves (for example, detection is a layer, not a fix).
- **Defensive security** only (injection, tool poisoning, exfiltration): categories and defences, no working attacks against real systems.
- Tone: plain, direct, senior-to-new-colleague. No hype, no filler. The syllabus says "Nothing here is a list of interview questions": do not write Q&A or interview framing.
- The gate requires >3,500 words, ≥8 sections, ≥8 code blocks, ≥3 `example` and ≥3 `practice` callouts, a `terms` block, ≥5 sources with URLs, and fewer than 12 question marks. Meet it with substance, not padding. Aim for 7,000-10,000 words.
- Run `npm test` and `npx tsc --noEmit` at the end. Other writers' unfinished files can cause transient failures that are not yours: retry after a minute and fix only your own.

## Report back (under 200 words, per batch)
Word counts, what you ran (and its real output highlights) versus only read, claims you could not verify, what you cut.
