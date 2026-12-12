# Addendum for Tier 7 (language and framework fundamentals)

Read `tasks/content-brief.md` first; everything there applies. These topics differ in three ways.

1. They test syntax, semantics and "what happens when" knowledge, the stuff screening rounds and the first 15 minutes of onboarding interviews ask.
   Interviewers say things like "what's the difference between X and Y", "what does this print", "why does this bug happen", "how would you write this".
2. Follow-ups still escalate: definition -> a concrete example / output prediction -> the gotcha or edge case -> how it bites in production or how you'd use it in a real FastAPI/Express/React codebase.
3. Code is the main medium. Target mix per file: ~30% open (with code in at least 60% of them), ~25% mcq (MOST mcq steps carry a `code` snippet and ask "what does this print / return / raise / log" or "which line is the bug"; every option's `why` explains the real behaviour), ~10% oneword,
   ~17% code-bug, ~18% code-fill.
   Output-prediction mcq: show 4-12 lines, ask for the output, make the distractors the classic wrong guesses. You MUST be certain of the real output; mentally execute the code and keep the examples deterministic (no dict-ordering surprises you are unsure of, no timing races).

Rules specific to these files
- Use realistic, modern syntax: Python 3.12+ (type hints, f-strings, match, dataclasses, pathlib, `X | None`), TypeScript 5.x strict, Node 20/22 LTS, Express 4/5 (hedge where they differ), FastAPI with Pydantic v2 (hedge v1 vs v2 differences, e.g. `model_dump`, `field_validator`).
- Every `code-bug` must be a bug that genuinely happens (mutable default argument, late-binding closures, `==` vs `is`, forgetting `await`, `this` binding, unhandled promise rejection, missing `next()`, response model leaking fields, blocking call in `async def`, etc.). `bugLines` 1-based and on ONE line where possible.
- Include "explain it simply" open questions with a short spoken analogy-free answer, plus a comparison question (X vs Y) per cluster.
- Go DEEP across the syllabus bullets given in your prompt: 12-16 chains, 3-4 steps each. Mix `warmup` (basic screening), `core`, and `deep` (internals/gotchas).
- Code languages allowed: python, typescript, tsx, sql, bash, yaml, text. Use `typescript` for plain JavaScript snippets too.
- If you are not 100% sure of an output or behaviour, change the example to one you are sure about.

## Debugging chains (REQUIRED in every Tier 7 topic)
At least 4 of your 12-16 chains must be debugging situations, titled "Debug: ..." (e.g. "Debug: KeyError in a request handler"). Pick the most COMMON real-world failures for your topic, the ones every engineer hits in their first year,
not exotic ones. They should cover both reading the evidence and the method.

Shape of a debugging chain (4 steps):
1. Symptom. The interviewer hands over evidence: a traceback, an HTTP error with logs, a console error, or "works locally, fails in CI". Show it as a `code` snippet (`lang: 'text'` for tracebacks/logs/curl output, or the failing code) on an `mcq` or `open` step: "What does this tell you, and what is your first move?"
2. Narrow it down. Tools and method: reading the traceback bottom-up, `pdb`/`breakpoint()`, logging, `curl -v`, browser Network/Console tab, Node `--inspect`, `git bisect`, minimal reproduction, checking versions/environment, printing types. Ask which tool or hypothesis fits.
3. Root cause. A `code-bug` (single bug line) or `code-fill` where the learner finds or completes the fix. `explanation` states the root cause, not just the patch.
4. Prevention. An `open` step: the regression test you'd write, the type/lint rule, the log line or alert that would have caught it sooner.

Common failures to draw from (use the ones matching your topic):
- Python: reading tracebacks, `KeyError`/`IndexError`/`AttributeError: 'NoneType'`, `UnboundLocalError`, `TypeError` from wrong arg counts or `None`, mutable default arguments, late-binding closures in loops, shadowing a stdlib module name, `ModuleNotFoundError` vs wrong venv, circular imports, `RuntimeWarning: coroutine was never awaited`, `asyncio.run` inside a running loop, encoding errors, `pip` vs `python -m pip`, memory growth from unbounded caches, using `is` for value comparison.
- FastAPI: 422 Unprocessable Entity (reading the `loc`/`msg` detail), 500 with response_model validation errors, CORS errors that look like network errors (preflight, credentials with wildcard origin), 404/405 from route order or trailing slash redirects, dependency injection not firing, blocking call inside `async def` freezing the app, DB session leaks / "too many connections", background tasks not running, Pydantic v1 vs v2 migration errors, `Depends` caching, request body read twice, uvicorn reload and env var differences, gunicorn worker timeouts, startup/lifespan failures.
- TypeScript / JavaScript: `undefined is not a function`, `Cannot read properties of undefined`, `this` binding loss, `==` coercion, async/await in `forEach`, unhandled promise rejections, stale `Promise` without `await`, type errors vs runtime errors (types are erased), `as` casts hiding bugs, `any` leakage, JSON parse of `undefined`, floating-point surprises, module resolution (ESM vs CJS, `__dirname`), `tsconfig` strictness surprises, source maps not loaded.
- Node / Express: "Cannot set headers after they are sent", request hangs because `next()`/`res.send()` never called, async errors not reaching the error handler (Express 4), body undefined (missing `express.json()` or wrong order), CORS preflight, `EADDRINUSE`, `ECONNREFUSED`, unhandled rejections crashing the process, event loop blocked by sync work, memory leak from listeners, middleware order bugs, env var undefined, trust proxy / IP behind a load balancer, 502 from keep-alive timeout mismatch.
- JS/TS runtime in React-adjacent code if relevant: state updates not reflecting, infinite effect loops (only if it fits your topic).

Debugging answers must be concrete: name the exact command, flag, log line or tool panel you'd open, not "check the logs".
