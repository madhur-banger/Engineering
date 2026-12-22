# Brief: theory guide for the fundamentals interview page

Write ONE guide: `src/content/guides/interview-fundamentals.ts` (`export const guide: Guide`, slug `interview-fundamentals`, schema in `src/content/guide-schema.ts`). It is shown at the top of the page "Python, TypeScript, FastAPI, Express, Postgres and SQL: theory, then interview questions"; the 76 practice chains in `src/content/topics/interview-fundamentals.ts` sit below it. The reader has NO theory today on this page. The guide is the textbook, the chains are the drill.

## Reader and goal
A 2026 graduate whose resume lists Python, FastAPI, TypeScript, Express, Postgres, SQL and Redis (ChefPulse used FastAPI/Python; AstriX used Express/TypeScript/Postgres/Drizzle/Redis). They need to understand each area well enough to answer any basics, syntax or tactical interview question and then explain it using their own projects. Read the chain list in the topic file first: it is your syllabus checklist. Every subject those chains drill must be taught in the guide.

## Balance: theory and code EQUAL
About 50% explanation, 50% code (by words and by sections). Alternate: each concept gets a short explanation (why it exists, how it works, rule of thumb, the gotcha) immediately followed by runnable code with output. No theory-only block, no code-only dump. Include side-by-side comparisons (Python vs TypeScript, FastAPI vs Express, Postgres vs Redis) in `table` blocks.

## Coverage (one part per area, each 3-4 sections; ~16-20 sections in total, 12,000-16,000 words, readingMinutes 90)
1. Python: data model and types, mutability and references, scoping and closures, iterators and generators, decorators, context managers, OOP and dunder methods, exceptions, `functools`/`itertools`/`collections`, dataclasses, typing, GIL and threads vs processes vs asyncio, packaging and venvs, testing and mocking.
2. TypeScript and JavaScript: types vs interfaces, unions and narrowing, generics, utility types, `unknown` vs `any`, `readonly`, `as const`, enums vs unions, event loop and promises, `this`, modules (ESM vs CommonJS, NodeNext), tsconfig essentials, runtime validation with zod.
3. FastAPI and Pydantic: routing, path/query/body, Pydantic v2 models, dependency injection and `Annotated`, async vs sync endpoints and the thread pool, background tasks, middleware, streaming and WebSockets, lifespan, error handling, testing with TestClient.
4. Express and Node: middleware order, routers, error handlers, async errors, auth middleware (JWT, cookies), validation, streams, the event loop phases, clustering, supertest.
5. Postgres and SQL: joins, aggregation, window functions, CTEs, indexes (B-tree, partial, composite) and EXPLAIN, transactions, isolation levels and anomalies, locking and `SKIP LOCKED`, normalisation, migrations, pooling; the whiteboard classics (second highest salary, duplicates, gaps, running totals, top-N per group).
6. Redis and the basics around it: data structures, expiry, caching patterns, rate-limit algorithms, REST (idempotency, pagination, versioning), HTTP and status codes, auth basics, logging and observability, Docker basics.

Tie each part to the author's real projects where the repos show it, read-only: `/Users/madhur/Desktop/batch24-marmon` (ChefPulse), `/Users/madhur/Desktop/astrix` (AstriX), `/Users/madhur/Desktop/deep-research-agent`. Name the file for any real snippet. Never modify those repos. Do not copy secrets, keys or `.env` values into the guide. The AstriX `terraform.tfvars` holds a credential: do not read or quote it.

## Rules
- Real, runnable snippets. Python 3.12, Node 20, Postgres 17 (local psql), Docker are available: run every snippet you can and paste real, trimmed output; label anything unrun "you should see something like". Use a throwaway venv/directory under the session scratchpad or a temp dir you delete.
- Check version-specific facts against official docs (Python, TypeScript handbook, FastAPI, Pydantic v2, Express 4 vs 5, Postgres docs, MDN). Use Context7 and WebFetch. Do not cite a URL you did not open. Never invent versions, defaults or flags.
- Include the interview angle in the theory: "the one-line rule", "the usual trap", "what to say if pushed", but as statements, not question lists.
- Required by gates (`src/content/guides.test.ts`): >3,500 words, >=8 sections, >=8 code blocks, >=3 `example` and >=3 `practice` callouts, a `terms` block, >=5 sources with URLs, fewer than 12 question marks in total, unique lowercase section ids. Human voice, short paragraphs, no filler.
- Edit only that one file. No git. Run `npx vitest run src/content/guides.test.ts` and `npx tsc --noEmit -p .` and fix failures in your file.

## Report back (under 200 words)
Word count, code-block count, which snippets you ran, sources opened, claims you could not verify, and what you cut.
