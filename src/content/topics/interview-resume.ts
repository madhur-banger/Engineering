import type { Chain, Step, Topic } from '../schema'

type Draft = Step extends infer S ? (S extends Step ? Omit<S, 'id'> : never) : never
type Lang = 'python' | 'typescript' | 'sql' | 'hcl' | 'yaml' | 'bash' | 'json' | 'dockerfile' | 'text'

const open = (interviewer: string, modelAnswer: string, keyPoints: string[], bridge?: string): Draft => ({
  kind: 'open', interviewer, modelAnswer, keyPoints, ...(bridge ? { bridge } : {}),
})

let mcqCount = 0

// Moves the correct option to a rotating position so the key is not always the same slot.
const mcq = (bridge: string, interviewer: string, options: [string, string][], answerIndex: number): Draft => {
  const slots = [2, 0, 3, 1]
  const target = (slots[mcqCount++ % slots.length] ?? 0) % options.length
  const rest = options.filter((_, i) => i !== answerIndex)
  const ordered = [...rest.slice(0, target), options[answerIndex] as [string, string], ...rest.slice(target)]
  return {
    kind: 'mcq', bridge, interviewer, options: ordered.map(([text, why]) => ({ text, why })), answerIndex: target,
  }
}

const word = (bridge: string, interviewer: string, accepted: string[], explanation: string): Draft => ({
  kind: 'oneword', bridge, interviewer, accepted, explanation,
})

const bug = (
  bridge: string, interviewer: string, lang: Lang, source: string, caption: string,
  bugLines: number[], explanation: string, fixedSource?: string,
): Draft => ({
  kind: 'code-bug', bridge, interviewer, code: { lang, source, caption }, bugLines, explanation,
  ...(fixedSource ? { fixedSource } : {}),
})

const fill = (
  bridge: string, interviewer: string, lang: Lang, template: string, blanks: string[][], explanation: string,
): Draft => ({ kind: 'code-fill', bridge, interviewer, lang, template, blanks, explanation })

type Enrich = {
  extra?: string
  pushbacks?: { challenge: string; answer: string }[]
  code?: { lang: Lang; source: string; caption: string }
}

const chain = (
  id: string, title: string, level: Chain['level'], setup: string, takeaway: string, drafts: Draft[],
): Chain => ({
  id, title, level, setup, takeaway,
  steps: drafts.map((d, i) => {
    const stepId = `${id}-${i + 1}`
    const more = d.kind === 'open' ? ENRICH[stepId] : undefined
    return { id: stepId, ...d, ...more } as Step
  }),
})

const ENRICH: Record<string, Enrich> = {
  'irs-ai-assisted-1': {
    extra: `Evidence: commits 3e75712 (migrate from Mongoose/MongoDB to Drizzle/Postgres), 57d744a (restore unique constraints lost in the Drizzle port) and 395290c (wire Postgres/Redis secrets in place of MONGO_URI) carry Co-Authored-By trailers for Claude. Say what you designed (auth model, session design, deployment layout), what you reviewed and ran, and what you verified. Many teams now expect AI-assisted work; the risk is not the tool but a candidate who cannot explain the code.`,
    pushbacks: [{
      challenge: `If an AI wrote it, what exactly can you do without it?`,
      answer: `Pick any file and I will explain it and change it in front of you. The refresh rotation is a good one: why the swap is a Lua compare-and-swap, why reuse kills the session, and what breaks if Redis is down. I use the assistant for speed, and the design and the checking stay mine.`,
    }, {
      challenge: `Your own repair commit says the assistant dropped constraints and you did not notice. Why would I trust your review?`,
      answer: `You should not take my review on trust, which is why I changed it. I now list the invariants the old model enforced and write a failing-insert test for each before accepting a port. I will not claim I caught that one in review; I found it in a later hardening pass and repaired it with a data-safe migration.`,
    }],
    code: {
      lang: 'bash',
      caption: `The command an interviewer would run; the three commit ids are from the AstriX history`,
      source: `git log --format='%h %ad %s' --date=short | grep -E '^(3e75712|57d744a|395290c)'\ngit show 57d744a --stat`,
    },
  },
  'irs-ai-assisted-2': {
    pushbacks: [{
      challenge: `A checklist after the fact is not a fix. How do you stop it happening on the next port?`,
      answer: `The checklist is the fix only if the tests exist. The rule is that a port is not accepted until every invariant in the old schema has a test that tries to violate it against a real Postgres. A missing test is then a visible gap in the diff, not a silent omission. I would also compare old and new schema definitions side by side in review.`,
    }],
  },
  'irs-ai-assisted-3': {
    extra: `If you used AI tools at Mercor or in Munich, say whether the engagement allowed it. Many contracts and client agreements forbid pasting code into external tools. [confirm: what tools you used there and what was permitted.]`,
    pushbacks: [{
      challenge: `That is a convenient list. Would you really read every line of generated auth code?`,
      answer: `For auth, yes: token creation, rotation, session checks and permission middleware are exactly where a plausible bug is expensive. For a CRUD controller I rely on the type checker and tests. If I am not willing to read a piece line by line, I should write it myself.`,
    }],
  },
  'irs-ai-assisted-4': {
    pushbacks: [{
      challenge: `Rotation stops theft how, exactly? An attacker who steals the newest token just uses it first.`,
      answer: `Correct, rotation does not stop that; it detects reuse. If the attacker uses the stolen token first, the real user's next refresh presents an old token, the server sees reuse and kills the session, which ends the attacker's access too. The remaining window is until that happens. Short access tokens and the per-request session check limit what the attacker gets in the meantime.`,
    }],
  },
  'irs-886-tautology-1': {
    extra: `Numbers (all simulated, fake model and fake search): 1,000 seeded runs; 886 of 886 injected crashes resumed; about 32.9% of a full run's calls repeated on resume, so about 67.1% saved against restarting. Separately, the source says a real kill-and-restart is covered by SQLite and Postgres restart tests, not by the simulation.`,
    pushbacks: [{
      challenge: `If it cannot fail, why put it on a resume?`,
      answer: `Because the figure that can vary is the 67 percent saving, not the 886. The 886 only says no injected crash broke resume in simulation. Put on a resume without the word simulated it would mislead, and I will make that line say so. The useful number is the repeated-call share, which depends on where the crash lands.`,
    }],
  },
  'irs-886-tautology-2': {
    pushbacks: [{
      challenge: `A Postgres test in CI costs time. Is it worth it for a portfolio project?`,
      answer: `For the claim on my resume, yes: it is the only test that exercises the thing I claim, real durable state surviving a real process death. If I cannot afford it in CI, I would run it before each release and say that, instead of letting the simulation stand in for it.`,
    }],
    code: {
      lang: 'bash',
      caption: `Illustrative kill-and-resume check (commands and paths are assumptions, not from the repo)`,
      source: `uvicorn app.main:app & PID=$!\ncurl -s -X POST localhost:8000/research -d '{"query":"..."}'   # returns a run id\nsleep 5 && kill -9 $PID                                       # real process death\nuvicorn app.main:app &                                        # new process, same Postgres\n# resume the run by its thread id and compare with an uninterrupted run`,
    },
  },
  'irs-title-30s-1': {
    extra: `Safe resume wording: "Software Engineer (contract), AI training and evaluation" or the exact contract title. Contractor is a status, not a downgrade; the risk is a mismatch that a verification call exposes.`,
    pushbacks: [{
      challenge: `Contractor or employee matters to us. Which was it, legally?`,
      answer: `Contractor. I was engaged through the platform for a defined project, and I was not an employee of the lab or of Mercor. If your process needs the contract terms, I can provide the engagement record.`,
    }],
  },
  'irs-title-30s-2': {
    pushbacks: [{
      challenge: `That is exactly the kind of title inflation we screen for.`,
      answer: `I understand, and the correction is the right response, not a defence. The work was software work, but the status was contract, and the line should say both. I would send you the corrected resume today.`,
    }],
  },
  'irs-explain-project-1': {
    extra: `Request path in the oven service: route, then orchestrator (two-layer cache, single-flight coalescing, history in a worker thread, context object), then agent (regressor prior, LLM, critic with retries, tiered failover to regressor then rules), then clamp, save, trace. All accuracy and throughput figures are from a synthetic benchmark with a simulated LLM and say nothing about the real provider. The first version was one Gemini prompt, a clamp and an in-memory cache; each addition came from a measured failure.`,
    pushbacks: [{
      challenge: `That is a lot of machinery for predicting an oven time. Is it over-engineered?`,
      answer: `Each piece answers a failure I measured: the critic and the tiers handle bad or missing LLM output, the cache and coalescing handle repeated requests, and the clamp enforces oven limits. I would agree that the benchmark is synthetic, so the case for each piece rests on my modelled faults, and I would revisit each with real traffic.`,
    }],
    code: {
      lang: 'text',
      caption: `Request flow of the oven prediction service, from the ChefPulse topic (condensed)`,
      source: `prediction route (path: [confirm])\n 1. route: load recipe, release the DB connection\n 2. orchestrator: cache (memory, then Redis) -> hit? return\n 3. coalesce identical in-flight requests (single flight)\n 4. load rated history, build one context object\n 5. agent: regressor prior -> LLM -> critic (retry with complaints)\n 6. still failing: fail over to regressor, then rule tier\n 7. blend with prior, clamp to oven limits, save\n 8. return program + trace (tier, retries, issues)`,
    },
  },
  'irs-explain-project-2': {
    extra: `Say the method more than the repo: the first traceback dates the code (np.int removed in NumPy 1.24; collections.Mapping removed in Python 3.10; distutils removed in Python 3.12), so Python and library pins are chosen as a set. The result is a baseline: measured once in a pinned Docker image, with residual failures documented. [confirm: that you can say 15 repos, 20-30 commits each, several hundred environments (no exact total), and the three confirmed rubric dimensions.]`,
    pushbacks: [{
      challenge: `You edited nothing in the libraries. Then you did not really restore them.`,
      answer: `I restored the environment, not the source, and that is deliberate: a baseline has to measure the code as it was, so changing the code would change what I measure. If the task were to maintain or upgrade a library, I would edit the code deliberately, with tests and a changelog.`,
    }],
    code: {
      lang: 'text',
      caption: `Illustrative Mercor workflow (method only; no task details)`,
      source: `1. run the suite on a modern setup           -> import and plugin errors\n2. read the first traceback, date the code   -> e.g. np.int means < NumPy 1.24\n3. choose pins as a set (Python, NumPy, Cython, pytest)\n4. Dockerfile with pinned base and constraints\n5. rerun until stable                         -> existing suite reaches 90-95% coverage\n6. document residual failures as known issues\n7. compare Grok 4 and its versions with Claude and OpenAI models\n   on a rubric, with a written justification for every score`,
    },
  },
  'irs-explain-project-3': {
    extra: `State in AstriX: Postgres holds users, workspaces, memberships with roles, projects, tasks and accounts, with unique indexes enforced by the database. Redis holds session hashes with a 7 day TTL, one-time reset tokens and rate-limit counters. The access token lives in browser memory; the refresh token is an httpOnly cookie. After the Drizzle port I lost three unique constraints and restored them later in commit 57d744a; say that before you are asked.`,
    pushbacks: [{
      challenge: `If every request reads Postgres and Redis, what is left of the JWT being stateless?`,
      answer: `Very little, and I said so. I traded statelessness for instant revocation: the session check is what makes logout and password change effective. The JWT still gives a cheap CPU-only rejection of garbage and expired tokens before any store is touched.`,
    }],
    code: {
      lang: 'text',
      caption: `AstriX login and protected request, from the routes and middleware (condensed)`,
      source: `POST /auth/login  (authLimiter)\n  loginController: bcrypt compare -> session in Redis -> access JWT + refresh cookie\nGET  /workspaces/...  (Authorization: Bearer)\n  authenticate: verify JWT -> user from Postgres -> session from Redis\n  permission middleware: role in this workspace\n  controller: Zod validation -> service: Drizzle -> Postgres\nPOST /auth/refresh  (refreshLimiter): rotate single-use token (Lua compare-and-swap)`,
    },
  },
  'irs-explain-project-5': {
    extra: `Graph from the source: input_guard, planner, approval (interrupt, first pass only), researcher x N via Send, critic, route_after_critic (stop if sufficient, at the iteration cap or when the next pass would bust the budget), synthesizer, output_guard. LangGraph re-runs an interrupted node from the top, so side effects need idempotency keys. Every metric is simulated: real graph, fake model and search calls, injected faults. Honest limits from the source: eight eval cases, an in-process concurrency tracker, no idempotency key on duplicate POSTs, prompt-injection exposure through retrieved text, and a projected budget cap rather than a hard one.`,
    pushbacks: [{
      challenge: `You said you would name the weakest part. Which single change would you make first?`,
      answer: `Run it once with real provider keys and measure live quality and cost, because every number I quote is simulated. After that, an idempotency key on run creation and a Redis-backed concurrency tracker so it scales past one replica. The first removes my biggest evidence gap; the others are known engineering gaps.`,
    }],
    code: {
      lang: 'text',
      caption: `Deep Research graph order, from the source's request-flow table (condensed)`,
      source: `input_guard -> planner -> approval (interrupt if HITL, first pass)\n   -> researcher x N (parallel, Send) -> critic -> route_after_critic\n        loop back to planner with gaps, or:\n   -> synthesizer -> output_guard (verify cited URLs)\n        fail -> back to synthesizer (bounded repairs) -> END`,
    },
  },
  'irs-intro-60-1': {
    extra: `Interviewers usually decide in the first minute whether you can be concise. Keep the intro to who, two jobs, two projects, what you want. Hold every number for the follow-ups, where you can attach its label and denominator. [confirm: the exact title and dates you will defend for Mercor and the Munich stint.]`,
    pushbacks: [{
      challenge: `That is a lot of buzzwords for sixty seconds. What did you personally build that I can look at?`,
      answer: `Look at the code, not my summary. The thing I would point you at is AstriX, because the code is public to you and I can open it: the auth flow, the Terraform and the migration history. I would rather you pick one file and ask me about it than take my summary.`,
    }],
  },
  'irs-intro-60-2': {
    extra: `Pick the project with a decision and a mistake in it. Interviewers trust "I changed databases midway and lost constraints in the port" more than a list of features, because it shows you look back at your own work.`,
    pushbacks: [{
      challenge: `A project with no users is a tutorial, not an achievement.`,
      answer: `I would not argue it is production experience; it is not. What it shows is design, testing and deployment habits, and I can show evidence of decisions I reversed. What it lacks is operating something real, which is exactly what I am looking for in a role.`,
    }],
  },
  'irs-intro-60-3': {
    pushbacks: [{
      challenge: `So how much of the oven agent is actually yours? Be exact.`,
      answer: `I can be exact about the pieces I name: the pool deadlock fix, the duration parser, and the benchmark harness. The overall agent design was a team effort and I will not claim it alone. If you want depth, pick one of my three pieces and I will go through the code.`,
    }],
  },
  'irs-intro-60-5': {
    pushbacks: [{
      challenge: `That is a very safe answer. What is your real ambition?`,
      answer: `Honestly, to be someone a team trusts with a production service, including the on-call and the mistakes. If I have a longer ambition it is to design reliable systems, but I would rather earn that than state it.`,
    }],
  },

  'irs-walkthrough-1': {
    extra: `A walk-through is a story with one reason per transition. A useful test: after each job, say what you learned that explains the next move. Mercor taught baselines and rubrics; the Munich programme taught measuring a design change; the projects were where you practised both without a client.`,
    pushbacks: [{
      challenge: `You skipped over why you only have short experiences. Do you want to go back to that?`,
      answer: `Yes. A contract that ended in August 2025 and a programme that ended in November 2025, both with an end date. After that I finished my degree and built the two projects, which are dated in their commit history.`,
    }],
  },
  'irs-walkthrough-2': {
    pushbacks: [{
      challenge: `A contract that is hard to compare with a normal job. Why should I count it?`,
      answer: `Count it for what it was: software work on old repositories, Docker, root-cause analysis and evaluation design. Do not count it as a team engineering job, because it was not. I can show the method, not the client or the project contents.`,
    }],
  },
  'irs-walkthrough-3': {
    extra: `The thread connecting the two jobs is baselines and measurement. Mercor: a coverage figure is only meaningful in a pinned environment with the failures recorded. Munich: a prediction number is only meaningful against a benchmark whose generator and limits you can name.`,
    pushbacks: [{
      challenge: `That sounds like a story you made up afterwards to connect the dots.`,
      answer: `Partly, and I will admit it: I did not plan it as a pivot. The habit is real, though, because I can point at the benchmark harness I wrote first in Munich and the pinned Dockerfiles I wrote first at Mercor. The story is the explanation; the artefacts are the evidence.`,
    }],
  },
  'irs-walkthrough-4': {
    pushbacks: [{
      challenge: `You told me your own weakness. Why did you not fix the resume before you came?`,
      answer: `Yes, that is on me. The MongoDB tech line and the missing synthetic label on the oven numbers are stale or incomplete on the version you have. I have the corrected wording and would rather have fixed it earlier.`,
    }],
  },

  'irs-why-role-1': {
    extra: `Prepare one concrete sentence from the job description and one from the company's own engineering writing or product. If you cannot find either, say so and ask. A researched, slightly imperfect answer beats a polished generic one.`,
    pushbacks: [{
      challenge: `Everyone says they want reliability. What have you actually done about it?`,
      answer: `Three things I can show. A pool deadlock reproduced with a pool of two and twelve requests, then fixed with a test first. A retry policy that took run success from 16.2% to 97.7% under 10% injected failures, simulated. And a budget cap bug I found with an adversarial test.`,
    }],
  },
  'irs-why-role-2': {
    pushbacks: [{
      challenge: `That sounds like a line from our website.`,
      answer: `If it sounded like that, I phrased it badly. What I actually care about is the work: you build backend systems where reliability matters, and I would like to ask how you handle it in practice, which is a better use of this time than my recitation.`,
    }],
  },
  'irs-why-role-3': {
    extra: `Do not claim equivalence with three years of experience. The credible pitch for a new graduate is specific evidence of good habits (test first, labelled numbers, own mistakes) plus honesty about the ramp-up needed.`,
    pushbacks: [{
      challenge: `Habits are cheap to claim. Show me.`,
      answer: `Open the AstriX commit history: the commit from 18 November 2026 restores unique constraints that my AI-assisted port dropped, and it dedupes existing rows before creating the indexes. That is a mistake, a diagnosis and a safe fix, all in the open.`,
    }],
  },
  'irs-why-role-4': {
    pushbacks: [{
      challenge: `Everyone says learning. What if the pay is bad?`,
      answer: `Then I would raise it as a pay conversation, not leave. I would not leave over pay in the first six months, but I would discuss it after I have shown value, with evidence. I am not saying pay does not matter, only that it is not the first thing that would make me go.`,
    }],
  },

  'irs-why-leave-1': {
    extra: `If the Munich stint was a fixed-length programme, say that in the first sentence. An interviewer who hears the structure first stops hearing "three months" as a failure. [confirm: whether it was a programme, an internship or employment, and whether an extension or offer was discussed.]`,
    pushbacks: [{
      challenge: `Programmes can usually be extended. Did you ask?`,
      answer: `The programme had a set period and it ended in November 2025. Whether to extend it was not my decision alone, and I would ask about it earlier next time.`,
    }],
  },
  'irs-why-leave-2': {
    pushbacks: [{
      challenge: `Contracts end when the client is unhappy or the money runs out. Which was it?`,
      answer: `The project scope ended in August 2025. I do not know more than that, so I will not guess at a reason.`,
    }],
  },
  'irs-why-leave-3': {
    pushbacks: [{
      challenge: `I will call them. What will they say about you?`,
      answer: `I would hope they say I wrote tests first, did not overclaim and finished what I started. Please do call, and if you are worried about a specific thing, tell me and I will address it now.`,
    }],
  },
  'irs-why-leave-5': {
    pushbacks: [{
      challenge: `That is not an answer. I asked how I know you will stay.`,
      answer: `You are right that I cannot prove it. What I can offer is a reason that is specific to this role being open-ended, and a way to check, such as references or a probation period. I would rather give you that than a promise.`,
    }],
  },

  'irs-mercor-title-1': {
    extra: `Safe wording options for the resume: "Software Engineer (contract), AI training and evaluation" or exactly the title on the contract. Both stay truthful about status and still describe the work. A background check typically verifies the platform and dates, so whichever wording you pick must match the contract record. [confirm: the exact title on your Mercor profile.]`,
    pushbacks: [{
      challenge: `So the resume was wrong. How do I trust anything else on it?`,
      answer: `It was imprecise, not invented, and I have told you before you found it. I have also gone through the numbers: I can tell you which are synthetic or simulated and how each was computed. If you find anything else, I would rather correct it now.`,
    }],
  },
  'irs-mercor-title-2': {
    pushbacks: [{
      challenge: `Contractor versus engineer is a legal and a pay difference. You hid it.`,
      answer: `I did not intend to hide it, and I should have written contract on the line. I understand that status matters for how you read the experience. I would rather you rate it for what it was: contract software work, not a permanent team role.`,
    }],
  },
  'irs-mercor-title-3': {
    extra: `Keep to techniques and categories. Safe: dependency forensics, Docker baselines, a rubric with named dimensions, written justifications. Unsafe: task content, rubric wording, model-specific scores, anything under the contract's confidentiality terms. [confirm: check your contract before naming xAI or Grok.] If asked something outside the line, say it is covered by the contract and offer the generic version.`,
    pushbacks: [{
      challenge: `I cannot assess what I cannot see. Give me one concrete example, even without names.`,
      answer: `Generic example: an old repository failed on a removed NumPy alias. I dated the code from the alias, pinned NumPy and Python to the era, put that in a Dockerfile and recorded the remaining failures. I can walk through that method in detail, and name one of the public repos if you want a specific one.`,
    }],
    code: {
      lang: 'bash',
      caption: `Illustrative only: the kind of check used to date old code by its removed aliases. Not from a specific library.`,
      source: `# Which removed NumPy aliases does this repo still use?\ngrep -rnE "np\\.(int|float|bool|object)\\b" --include=*.py . | head`,
    },
  },
  'irs-mercor-title-5': {
    pushbacks: [{
      challenge: `If you cannot remember which dimensions you used, how reliable were the scores?`,
      answer: `The dimensions were functional correctness, readability, and output quality and completeness. What made the scores reliable was the written justification for each, not my memory of the list.`,
    }],
  },

  'irs-timeline-1': {
    extra: `Do not guess here. A specific, checkable explanation (credit-bearing internship, final-year project semester, approved leave) is fine. A vague one reads as covering something. If you have a document, say you can provide it. [confirm: how the 2025 work fit the Bennett University calendar.]`,
    pushbacks: [{
      challenge: `The dates overlap with your degree. Were you enrolled full time?`,
      answer: `The Mercor contract and the Munich programme were in 2025 and I finished the degree in 2026. I can explain how I split the time and give you the paperwork if you want it.`,
    }],
  },
  'irs-timeline-2': {
    extra: `The AstriX history is dated: the first commit after a history reset is on 2026-09-16, earlier commits start on 2026-01-05, and the unique-constraints fix is dated 2026-11-18. Use these as evidence of work in 2026, and remember the history was reset once, so say it if asked.`,
    pushbacks: [{
      challenge: `Your repository history was reset in September. What are you hiding?`,
      answer: `Nothing: the first commit is literally titled "reset main history". I cleaned up the history before making the repo presentable, and earlier commits are still dated from January 2026. I can show you the dates. I would not do it to hide anything and I would not do it again without a reason.`,
    }],
  },
  'irs-timeline-3': {
    pushbacks: [{
      challenge: `You found a data-integrity bug in your own project eleven months in. That does not sound like careful engineering.`,
      answer: `You are right: a careful process would have caught it at the port, and mine did not, because I accepted an AI-assisted schema without a test per invariant. I will not describe it as a planned audit. What changed is the rule: every constraint in the old model gets a failing-insert test before a port is accepted, and the repair migration deduped first so it could not fail mid-deploy.`,
    }],
    code: {
      lang: 'sql',
      caption: `backend/src/db/migrations/0003_restore_unique_constraints.sql:5-8 (abridged): dedupe first, then the unique index can be created`,
      source: `UPDATE "tasks" SET "task_code" = 'task-' || substr(md5("id"::text), 1, 12)\nWHERE "task_code" IN (SELECT "task_code" FROM "tasks" GROUP BY "task_code" HAVING count(*) > 1);\nUPDATE "workspaces" SET "invite_code" = md5("id"::text)\nWHERE "invite_code" IN (SELECT "invite_code" FROM "workspaces" GROUP BY "invite_code" HAVING count(*) > 1);`,
    },
  },
  'irs-timeline-4': {
    pushbacks: [{
      challenge: `Other candidates were working. Why should I consider a gap year?`,
      answer: `Because the gap is filled with dated, inspectable work, and I am not asking you to take it on faith. If the concern is pace, I would point to the commit history and the tests; if it is current knowledge, I am glad to be tested on the stack I used.`,
    }],
  },

  'irs-education-1': {
    extra: `CGPA scales differ. 7.5 out of 10 is a common Indian-university way to report; non-Indian interviewers may not know the scale or any rough conversion. Do not invent an equivalent GPA or percentile. If there is a division or class rank, mention it. [confirm: the scale, rank and any official conversion.]`,
    pushbacks: [{
      challenge: `We have a 3.0 cutoff. Is a 7.5 enough?`,
      answer: `I would not claim a conversion because there is no single official one, and I do not want to guess. If the cutoff matters, I can provide the transcript and the university's own scale, and I am happy to be assessed on the technical interview instead of the number.`,
    }],
  },
  'irs-education-2': {
    pushbacks: [{
      challenge: `Which course did you use least? Is that a gap?`,
      answer: `Distributed systems was the one I only used as vocabulary at first. I closed the gap by building the research agent with checkpoints and breaking it on purpose with injected failures.`,
    }],
  },
  'irs-education-3': {
    extra: `Deadlock fundamentals: the four Coffman conditions are mutual exclusion, hold and wait, no preemption and circular wait. Prevent by breaking one: order locks (breaks circular wait), take all resources at once or release before waiting (breaks hold and wait), use timeouts (a form of preemption).`,
    pushbacks: [{
      challenge: `Your pool example is a resource starvation, not a deadlock. Are you sure?`,
      answer: `Reasonable distinction. In my case requests holding connections were waiting on a call that could not run because the event loop was blocked by requests waiting for a connection, so it was a circular dependency, and the stack dump showed the loop blocked in pool checkout. A pool timeout turns it into an error instead of an infinite wait.`,
    }],
    code: {
      lang: 'python',
      caption: `Illustrative hold-and-wait shape from the oven route, condensed (the repo version is in the ChefPulse topic)`,
      source: `async def handler(db):\n    recipe = db.query(Recipe).first()   # checks out a pooled connection\n    return await slow_llm_call(recipe)  # still holding it while waiting\n\n# fix: load, release, then await\n# recipe = load(db); db.rollback(); result = await slow_llm_call(recipe)`,
    },
  },
  'irs-education-4': {
    pushbacks: [{
      challenge: `That sounds rehearsed. Is it true?`,
      answer: `The shape is rehearsed because I thought about the question; the content is true. The subject I knew least in practice was distributed systems, and I closed that by injecting failures into my research agent and watching what repeated on resume.`,
    }],
  },

  'irs-skills-languages-1': {
    extra: `Rank yourself honestly. If you rank Bash second to last you will be asked a Bash question; that is fine if you can answer it. Overstating one language is how a one-line probe turns into a credibility problem for the whole list.`,
    pushbacks: [{
      challenge: `You listed JavaScript and TypeScript separately. Is that padding?`,
      answer: `Somewhat. TypeScript is a superset that compiles to JavaScript, so I would call it one skill with two names. I listed both because some teams ask for plain JavaScript experience. I would also be fine with a single line.`,
    }],
  },
  'irs-skills-languages-2': {
    extra: `Type erasure: TypeScript types do not exist at runtime. That is why input from the network must be validated, and why z.infer is useful: the schema validates at runtime and gives the compile-time type from the same source.`,
    pushbacks: [{
      challenge: `Zod adds overhead and duplicate definitions. Why not trust the type?`,
      answer: `Because the type is a promise the network does not keep. If a client sends a string where I expect a number, the type will not stop it. The overhead is small compared to the cost of a bad record, and with z.infer I do not duplicate the definition.`,
    }],
    code: {
      lang: 'typescript',
      caption: `Illustrative: one Zod schema gives both the runtime check and the compile-time type`,
      source: `import { z } from "zod";\n\nconst createTask = z.object({\n  title: z.string().min(1).max(200),\n  projectId: z.string().uuid(),\n});\n\ntype CreateTask = z.infer<typeof createTask>;\nconst input: CreateTask = createTask.parse(req.body); // throws ZodError on bad input`,
    },
  },
  'irs-skills-languages-3': {
    extra: `CPython 3.13 added an experimental free-threaded build (PEP 703), and later releases keep developing it. It is optional and many extension modules need updates. For services that wait on network calls, async or threads already work, so the GIL rarely matters. [confirm: which Python version your projects ran on.]`,
    pushbacks: [{
      challenge: `So async makes Python fast?`,
      answer: `No: async makes waiting efficient, not computing fast. If a handler does heavy CPU work, it blocks the event loop and everything stalls. The oven project moved blocking LLM calls off the loop, and the throughput gain is from a synthetic benchmark with a simulated LLM, not a production measurement.`,
    }],
  },
  'irs-skills-languages-5': {
    pushbacks: [{
      challenge: `set -e is considered harmful by many. Would you still use it?`,
      answer: `I would use it with care. It has surprising behaviour in conditionals, subshells and with commands in an if or after &&, so I check critical commands explicitly and keep scripts short. For CI glue scripts the benefit of stopping on the first error outweighs the surprises, but anything long I would write in Python.`,
    }],
    code: {
      lang: 'bash',
      caption: `Illustrative CI script header and an explicit check`,
      source: `#!/usr/bin/env bash\nset -euo pipefail\n\ncommand -v terraform >/dev/null || { echo "terraform missing" >&2; exit 1; }\nterraform fmt -check -recursive`,
    },
  },

  'irs-skills-backend-1': {
    extra: `Node's event loop hands I/O to libuv and the OS and runs your callbacks on one thread. CPU-heavy work should go to worker threads or another process. In Python asyncio the same rule holds: a blocking call inside async def freezes every other task on the loop.`,
    pushbacks: [{
      challenge: `You said 24 to 30 times throughput from moving off the event loop. That sounds too good.`,
      answer: `It is a synthetic benchmark with a simulated LLM and a closed-loop load, so it shows the shape: serial blocking was the bottleneck and removing it, plus caching and coalescing, changed the result. It is not a claim about production. The honest limit is that a closed-loop test hides overload latency, and I have not run an open-loop test.`,
    }],
    code: {
      lang: 'typescript',
      caption: `Illustrative: a synchronous loop blocks every request on a Node server`,
      source: `app.get("/report", (req, res) => {\n  let sum = 0;\n  for (let i = 0; i < 5e9; i++) sum += i; // nothing else is served meanwhile\n  res.json({ sum });\n});`,
    },
  },
  'irs-skills-backend-2': {
    pushbacks: [{
      challenge: `Does order really matter? I thought Express sorted it out.`,
      answer: `It does matter. Express runs middleware in registration order, so a body parser registered after the route never parses for it, and an error handler registered before the routes will not see their errors. That is why the error handler goes last.`,
    }],
  },
  'irs-skills-backend-3': {
    extra: `Express 4 does not forward a rejected promise from an async handler to the error middleware; Express 5 does. The AstriX package file lists Express ^4.22.3, and the repo wraps controllers in a small asyncHandler for exactly this reason.`,
    pushbacks: [{
      challenge: `Why not upgrade to Express 5 and delete the wrapper?`,
      answer: `I could, and it would remove the wrapper. Express 5 changes route path syntax and removes some deprecated methods, so I would upgrade on a branch and run the tests. I have not done it, so I do not know how much breaks.`,
    }],
    code: {
      lang: 'typescript',
      caption: `backend/src/middlewares/asyncHandler.middleware.ts:13-21`,
      source: `export const asyncHandler =\n  (controller: AsyncControllerType): AsyncControllerType =>\n  async (req, res, next) => {\n    try {\n      await controller(req, res, next);\n    } catch (error) {\n      next(error);\n    }\n  };`,
    },
  },
  'irs-skills-backend-5': {
    pushbacks: [{
      challenge: `Your own routes put verbs in the URL and use PUT for partial updates. Why should I trust your API design?`,
      answer: `You are right on both counts: .../create and .../update are RPC-style names, and a PUT that changes only some fields is not what PUT means. The behaviour is consistent and the permissions are enforced, but the naming is wrong, and I would not defend it as REST. The change is mechanical: collection POST, PATCH by id, and a deprecation period for the old paths.`,
    }, {
      challenge: `PATCH is not idempotent, so your design is unsafe for retries.`,
      answer: `Not necessarily. PATCH is not guaranteed idempotent by the spec, but a patch that sets status to done is idempotent in effect. A patch that increments a counter is not. For retry-safety on non-idempotent operations I would add an idempotency key.`,
    }],
  },

  'irs-db-mongo-pg-1': {
    extra: `Evidence in the AstriX repo: commit 3e75712 migrates from Mongoose/MongoDB to Drizzle ORM/Postgres, and infra commit 395290c replaces MONGO_URI with Postgres and Redis secrets. The README, docs/Architecture.md and infra/README still mention Mongo in places. Fix those before the interview, and change the resume tech line to PostgreSQL (Drizzle) and Redis.`,
    pushbacks: [{
      challenge: `If you cannot keep your resume in sync with your repo, why should I trust your documentation habits?`,
      answer: `You are right about this file. I will not argue it. The migration was documented in phased notes, but the top-level README and the resume line lagged behind it. I have corrected the resume and am fixing the README, and I would add a check to catch stale docs.`,
    }],
  },
  'irs-db-mongo-pg-2': {
    pushbacks: [{
      challenge: `Name one Mongo feature you used beyond find and insert.`,
      answer: `Mongoose schemas and references between collections, plus Mongo-backed rate limiting and TTL data, which is what I moved to Redis. I did not use aggregation pipelines and I have not run it in production.`,
    }],
  },
  'irs-db-mongo-pg-3': {
    extra: `Real trade-off: Mongo gives schema flexibility and nested documents; Postgres gives constraints, joins and multi-table transactions. For this domain (users, workspaces, memberships, projects, tasks) the relations are the point. The lost UNIQUE constraints in the port show that the database enforcing rules is a feature you must carry over deliberately.`,
    pushbacks: [{
      challenge: `Mongo supports transactions and unique indexes too. Your reason is weak.`,
      answer: `It does, and I would not call it impossible in Mongo. My reason is that I was reproducing relational integrity by hand: references, membership uniqueness and cross-collection consistency. In Postgres these are declared once. I would give a different answer for a document-shaped domain.`,
    }],
    code: {
      lang: 'typescript',
      caption: `backend/src/db/schema.ts:95,103-105 (abridged): the invite code is unique at the database level`,
      source: `inviteCode: text("invite_code").notNull(),\n// ...\n(t) => ({\n  inviteCodeIdx: uniqueIndex("workspaces_invite_code_idx").on(t.inviteCode),\n})`,
    },
  },
  'irs-db-mongo-pg-5': {
    pushbacks: [{
      challenge: `So you did a big-bang cutover. That would have been irresponsible in production.`,
      answer: `I agree, and I said so: with no users I could afford a cutover. In production I would use expand and contract with dual writes, backfill, comparison and a flagged read switch. I did the part I could: write a data-safe repair migration so index creation cannot fail mid-deploy.`,
    }],
  },

  'irs-dynamodb-1': {
    extra: `Terraform's DynamoDB lock table is a legitimate use but a tiny one: it has a single string key, LockID. Recent Terraform versions can lock with a lockfile in S3 and have deprecated the DynamoDB option; check the Terraform docs for your version before saying more. Consider moving DynamoDB to a Familiar line.`,
    pushbacks: [{
      challenge: `A lock table is not using DynamoDB. Be honest, have you used it?`,
      answer: `Only as that lock table, and I have not built an application on it. I have studied the key model and I can design with it, but I would not describe it as hands-on application experience.`,
    }],
    code: {
      lang: 'hcl',
      caption: `infra/environments/dev/backend.tf:9-26 (abridged; bucket name omitted)`,
      source: `terraform {\n  backend "s3" {\n    key            = "dev/infrastructure/terraform.tfstate"\n    region         = "us-east-1"\n    dynamodb_table = "terraform-locks"\n    encrypt        = true\n  }\n}`,
    },
  },
  'irs-dynamodb-2': {
    extra: `Key design is driven by access patterns, not entities. Typical sketch for a task board: PK = PROJECT#id, SK = TASK#id for tasks by project; a GSI with PK = ASSIGNEE#id, SK = due date for tasks by assignee. A GSI is eventually consistent. This is a design exercise, not something shipped.`,
    pushbacks: [{
      challenge: `In Postgres this is one join. Why would anyone choose DynamoDB?`,
      answer: `For scale and operational simplicity when access patterns are known and fixed, such as very high request rates with simple key lookups and no server to run. For a task board at this size I would choose Postgres, and I would say so. DynamoDB pays off when the access patterns are narrow and the volume is large.`,
    }],
    code: {
      lang: 'json',
      caption: `Illustrative item layout for a task board (a design sketch, not shipped code)`,
      source: `{\n  "PK": "PROJECT#p1",\n  "SK": "TASK#t42",\n  "GSI1PK": "ASSIGNEE#u7",\n  "GSI1SK": "2026-12-20",\n  "title": "Write regression test"\n}`,
    },
  },
  'irs-dynamodb-3': {
    pushbacks: [{
      challenge: `On-demand mode scales automatically, so hot partitions are no longer a problem. Correct?`,
      answer: `Not entirely. On-demand removes capacity planning, but a single partition still has per-partition throughput limits, so one very hot key can still be throttled. The fix is a better key or write sharding.`,
    }],
  },

  'irs-messaging-1': {
    extra: `Real SNS use in the AstriX Terraform: CloudWatch alarms for ECS and the ALB publish to one SNS topic with an email subscription, and the infra README warns that the subscription must be confirmed by email or nothing is delivered. That is genuine, small-scale SNS use.`,
    pushbacks: [{
      challenge: `An alarm email is not a messaging system. Do you have SQS or EventBridge experience?`,
      answer: `No, not in a shipped system, and I would not say otherwise. I have designed with them and I can explain the semantics, such as visibility timeout, dead-letter queues and event patterns, but my claim is study and design, not production.`,
    }],
    code: {
      lang: 'hcl',
      caption: `infra/environments/dev/main.tf:108-112`,
      source: `resource "aws_sns_topic" "alerts" {\n  name = "\${var.project_name}-\${var.environment}-alerts"\n\n  tags = local.common_tags\n}`,
    },
  },
  'irs-messaging-2': {
    pushbacks: [{
      challenge: `SNS and EventBridge overlap. Why would I pick one over the other?`,
      answer: `SNS is simple high-fanout push to many subscribers with optional filtering. EventBridge is richer routing: pattern rules, many targets, schemas, a scheduler and SaaS sources. For service-to-service domain events with routing I would use EventBridge; for a simple broadcast or alarm fan-out I would use SNS.`,
    }],
  },
  'irs-messaging-3': {
    extra: `Standard SQS queues deliver at least once and do not guarantee order; FIFO queues add ordering and deduplication within a window. The default visibility timeout is 30 seconds and the default retention is 4 days. Verify current limits on the AWS pages before quoting. A dead-letter queue is attached with a redrive policy and a maxReceiveCount.`,
    pushbacks: [{
      challenge: `Then use a FIFO queue and you get exactly-once. Problem solved.`,
      answer: `FIFO queues deduplicate sends within a window and preserve order per message group, which helps, but consumers can still process a message twice if they crash before deleting it. So the handler still needs to be idempotent. I would not call it end-to-end exactly-once.`,
    }],
    code: {
      lang: 'python',
      caption: `Illustrative idempotent consumer sketch (boto3). Not from a shipped system.`,
      source: `resp = sqs.receive_message(QueueUrl=url, MaxNumberOfMessages=1, WaitTimeSeconds=20)\nfor m in resp.get("Messages", []):\n    if not already_processed(m["MessageId"]):   # idempotency guard\n        handle(m["Body"])\n        mark_processed(m["MessageId"])\n    sqs.delete_message(QueueUrl=url, ReceiptHandle=m["ReceiptHandle"])`,
    },
  },
  'irs-messaging-5': {
    pushbacks: [{
      challenge: `Adding a queue is more infrastructure. Is an awaited email call not good enough?`,
      answer: `At this size it may be. The queue pays off when the email provider is slow or down and I do not want the request to fail or wait. I would measure that first. It is a design option I would argue for, not a requirement.`,
    }],
  },

  'irs-distributed-1': {
    extra: `Microservices need a reason: independent scaling, deployment cadence or team ownership. A monolith with clean module boundaries is a defensible choice for a small team, and honest candidates say so. [confirm: whether you touched any multi-service system at Munich or Mercor before you answer.]`,
    pushbacks: [{
      challenge: `So the System Design line on your resume is inflated.`,
      answer: `Partly, and I will say which part. Distributed-systems concepts are real in my work: retries, caching, failover and checkpoints. Microservices and event-driven architecture are not something I shipped, and I would rather move them to a Familiar line.`,
    }],
  },
  'irs-distributed-2': {
    pushbacks: [{
      challenge: `A cache and a retry in one service is not distributed systems.`,
      answer: `Taken alone, I agree. They are the building blocks, and what I exercised were the failure modes: partial failure, duplicate execution on resume, stale cache and thundering-herd, which coalescing addresses. I am not claiming multi-node consensus or partition handling, only these single-service patterns.`,
    }],
  },
  'irs-distributed-3': {
    extra: `LangGraph re-executes the interrupted node from the start on resume, and individual task writes within a superstep are saved, so completed siblings are not recomputed. Hence at-least-once within a node. Side-effecting tools need idempotency keys derived from the thread id and step.`,
    pushbacks: [{
      challenge: `You said resume saved about 67% of LLM calls. If nodes repeat, how is that a saving?`,
      answer: `Because most of the work completed before the crash is not repeated: only the node in flight reruns. In 1,000 seeded simulated runs, resumes re-executed about a third of a full run's calls, so the mean saving was about 67%. It is simulated with an in-process saver, not a real process kill.`,
    }],
    code: {
      lang: 'python',
      caption: `Illustrative idempotency key for a side-effecting tool. The research agent's tools are read-only, so it does not need this today.`,
      source: `def send_ticket(thread_id: str, step: int, payload: dict) -> None:\n    key = f"{thread_id}:{step}"\n    if store.seen(key):          # second execution becomes a no-op\n        return\n    ticket_api.create(payload)\n    store.mark(key)`,
    },
  },
  'irs-distributed-5': {
    pushbacks: [{
      challenge: `A modular monolith is just a monolith. Is that not the problem?`,
      answer: `It is a monolith, deliberately. The problems people blame on monoliths come mostly from missing boundaries, and I can enforce those inside one codebase with layers and module rules. I would split when a part has different scaling or ownership, not because the term is fashionable.`,
    }],
  },

  'irs-infra-docker-tf-1': {
    extra: `A Dockerfile pins the userland (OS packages, Python, libraries) but not the CPU. Numeric results can still differ between architectures or BLAS builds, and an x86 image on Apple Silicon runs under emulation. For a baseline, pin the base image by version or digest, install pinned requirements, and record the test command.`,
    pushbacks: [{
      challenge: `Pinning everything hides the problem. The library is still broken on modern Python.`,
      answer: `It is, and that is the point of a baseline: it measures the library as it was, with its remaining failures listed as known issues. Porting to modern Python is a separate, deliberate task, and it needs a trustworthy before-state to compare against.`,
    }],
    code: {
      lang: 'dockerfile',
      caption: `Illustrative baseline Dockerfile fragment. Versions are placeholders, not from a specific library.`,
      source: `FROM python:3.9-slim\nWORKDIR /repo\nCOPY constraints.txt requirements.txt ./\nRUN pip install --no-cache-dir -c constraints.txt -r requirements.txt\nCOPY . .\nCMD ["pytest", "-x", "-q"]`,
    },
  },
  'irs-infra-docker-tf-2': {
    pushbacks: [{
      challenge: `A container is a lightweight VM, right?`,
      answer: `Not quite. A VM has its own kernel on virtual hardware. A container is an isolated process using the host kernel, with namespaces and cgroups for isolation. That is why it starts fast and why a kernel-level issue affects all containers on the host.`,
    }],
  },
  'irs-infra-docker-tf-3': {
    extra: `State can contain secrets in plain text, so the bucket needs encryption, restricted access and versioning. Locking prevents two concurrent applies from corrupting state. Newer Terraform versions can use an S3 lockfile instead of DynamoDB, with the DynamoDB option deprecated; check the docs for your version. `,
    pushbacks: [{
      challenge: `If state is lost, what happens?`,
      answer: `Terraform no longer knows which real resources it manages, so a plan would try to create duplicates. With bucket versioning I can restore an older state file; without it I would have to import resources one by one. That is why I want versioning on and I have noted it to confirm.`,
    }],
    code: {
      lang: 'hcl',
      caption: `infra/environments/dev/backend.tf:9-26 (abridged; bucket name omitted)`,
      source: `terraform {\n  backend "s3" {\n    key            = "dev/infrastructure/terraform.tfstate"\n    region         = "us-east-1"\n    dynamodb_table = "terraform-locks"\n    encrypt        = true\n  }\n}`,
    },
  },
  'irs-infra-docker-tf-5': {
    pushbacks: [{
      challenge: `Modules add indirection. For one environment, is that over-engineering?`,
      answer: `Possibly. With a single dev environment the reuse benefit is small. I kept modules because each concern is testable on its own and a second environment becomes a new composition, not a copy. If I never add one, a flatter layout would have been simpler, and I would say that.`,
    }],
  },

  'irs-infra-aws-1': {
    extra: `Fargate removes server management but not networking: tasks get their own network interface (awsvpc), so security groups apply per task. Private-subnet tasks need a route to pull images and reach AWS APIs, through a NAT gateway or VPC endpoints, and NAT gateways carry an hourly and per-GB cost. Tasks run in private subnets (infra/modules/ecs/main.tf:257) with one shared NAT gateway by default.`,
    pushbacks: [{
      challenge: `Is it highly available? Show me.`,
      answer: `The service runs two tasks behind an ALB with health checks, so the loss of one task does not drop traffic. I would not call it proven: it is one environment, one region, with no real traffic, and the ALB certificate is self-signed today, which I track as a gap.`,
    }],
  },
  'irs-infra-aws-2': {
    pushbacks: [{
      challenge: `Why not put the tasks in public subnets? It is cheaper without a NAT.`,
      answer: `It is cheaper, and it is a legitimate trade-off for a small project, but tasks would get public IPs and rely only on security groups. AstriX runs them in private subnets with assign_public_ip set to false in the ECS module, with the ALB as the only entry, and accepts the NAT cost.`,
    }],
  },
  'irs-infra-aws-3': {
    extra: `Origin access control replaced origin access identity for S3 origins. The bucket policy allows the cloudfront.amazonaws.com service principal only when the request comes from your distribution (an AWS:SourceArn condition). Treat the snippet as illustrative and check the CloudFront docs before copying.`,
    pushbacks: [{
      challenge: `A user reports they still see the old app after a deploy. What do you check?`,
      answer: `First whether index.html was cached, since it is the entry point. In AstriX the deploy workflow uploads it with no-cache, uploads hashed assets as immutable and creates a CloudFront invalidation for all paths, so a stale page would point at a failed invalidation step or a browser or proxy cache in between. I would check the workflow run and the response headers.`,
    }],
    code: {
      lang: 'json',
      caption: `Illustrative OAC bucket policy shape (placeholders, not from the repo)`,
      source: `{\n  "Effect": "Allow",\n  "Principal": { "Service": "cloudfront.amazonaws.com" },\n  "Action": "s3:GetObject",\n  "Resource": "arn:aws:s3:::BUCKET/*",\n  "Condition": { "StringEquals": { "AWS:SourceArn": "arn:aws:cloudfront::ACCOUNT:distribution/ID" } }\n}`,
    },
  },
  'irs-infra-aws-5': {
    pushbacks: [{
      challenge: `So the Lambda on your resume is fiction.`,
      answer: `It is not fiction in the sense of a claim about a running system: I list it as knowledge, and the repo has the scaffolding for it. But I should present it as Familiar, not as used, and I will change the resume that way.`,
    }],
  },

  'irs-gha-ci-1': {
    extra: `The deploy workflows use OIDC: the workflow requests an id-token and assumes an AWS role, so no long-lived key is stored. Known weaknesses in my own notes: the stable wait can pass after an automatic rollback, and the rollback workflow did not repoint the service. Say them first.`,
    pushbacks: [{
      challenge: `Why is deploy on push to main? That is risky.`,
      answer: `It is risky if checks are skipped, so the deploy workflows run the verification first and gate on tests, and I do not rely on branch protection alone. It would be safer with an approval for production and a post-deploy check, which I have listed as improvements.`,
    }],
    code: {
      lang: 'yaml',
      caption: `.github/workflows/deploy-backend.yml:18-19`,
      source: `permissions:\n  id-token: write\n  contents: read`,
    },
  },
  'irs-gha-ci-3': {
    extra: `The trust policy on the IAM role is what limits OIDC; AstriX pins it to the main branch (infra/modules/iam/main.tf:424). A condition on the token's sub claim should name the repository and ref or environment, and the audience should be sts.amazonaws.com. A wildcard sub that accepts any repository or branch is the common mistake.`,
    pushbacks: [{
      challenge: `A pull request from a fork could trigger that workflow. How do you prevent a stolen role?`,
      answer: `In AstriX the role's trust policy accepts only repo:OWNER/REPO:ref:refs/heads/main, so a pull request branch cannot assume it, and the workflows request id-token write. Forked pull requests do not get secrets or an id-token by default.`,
    }],
    code: {
      lang: 'json',
      caption: `Illustrative IAM trust-policy condition for GitHub OIDC (placeholders)`,
      source: `"Condition": {\n  "StringEquals": { "token.actions.githubusercontent.com:aud": "sts.amazonaws.com" },\n  "StringLike":   { "token.actions.githubusercontent.com:sub": "repo:OWNER/REPO:ref:refs/heads/main" }\n}`,
    },
  },
  'irs-gha-ci-4': {
    pushbacks: [{
      challenge: `92% coverage with fake providers just proves your mocks work.`,
      answer: `It is a limit of what the number covers. It shows the orchestration code runs and regressions are caught, since the fakes are scripted to hit failure paths. It does not show real model quality, and I have not run a live-key evaluation yet. I would say both.`,
    }],
  },
  'irs-gha-ci-5': {
    pushbacks: [{
      challenge: `Alarms and smoke tests are what everybody says. What do you do first?`,
      answer: `Fix rollback so I can undo, then add a version endpoint to compare the running commit with the built one. Those two give a trustworthy answer to "what is running and can I undo it". Alarms come next, since they need baselines that I do not have yet.`,
    }],
  },

  'irs-practices-1': {
    extra: `Be specific per phase: requirements (chef interviews), design (AstriX schema and API), build, test, deploy (Terraform, GitHub Actions), operate (health checks and metrics, but no live users). The honest gap is operations with real traffic.`,
    pushbacks: [{
      challenge: `SDLC on a personal project is just coding. Where was the process?`,
      answer: `Mostly self-imposed, and I would not oversell it. The process was written plans, tests before fixes for bugs and a migration checklist. A team process, with review and on-call, is what I have little of and want to learn.`,
    }],
  },
  'irs-practices-2': {
    extra: `A regression test must fail for the right reason before the fix, or it proves nothing. For the parser, three boundary cases (20 s, 100 s, 20 min) cover rounding and the non-zero rule. Python's round uses round-half-to-even, so half-minute cases need explicit tests.`,
    pushbacks: [{
      challenge: `Test-first for a parser is easy. Show me a case where it was not.`,
      answer: `The pool deadlock was harder. I had to make it reproducible first, with a pool of two connections and twelve concurrent requests, and a timeout so the test fails instead of hanging. Making the failure deterministic took longer than the fix.`,
    }],
    code: {
      lang: 'python',
      caption: `Illustrative regression test for the duration parser (names assumed, not copied from the repo)`,
      source: `import pytest\n\n@pytest.mark.parametrize("raw,minutes", [\n    ("00:00:20", 1),   # seconds must not collapse to zero\n    ("00:01:40", 2),\n    ("00:20:00", 20),\n])\ndef test_parse_minutes(raw, minutes):\n    assert parse_minutes(raw) == minutes`,
    },
  },
  'irs-practices-3': {
    pushbacks: [{
      challenge: `Testcontainers are slow. Why not mock the database?`,
      answer: `Because the behaviour I most need to test, constraints, transactions and queries, lives in the database. A mock would pass while a missing unique index went unnoticed, which is what happened in my port. I keep pure logic as unit tests and use a real Postgres for the boundary.`,
    }],
  },
  'irs-practices-5': {
    pushbacks: [{
      challenge: `So you have no experience in agile teams.`,
      answer: `Limited, and I say so. I have worked in short feedback loops on my own projects and in the programmes, but I have not worked on a long-running team with sprints, reviews and on-call.`,
    }],
  },

  'irs-cert-saa-1': {
    extra: `SAA-C03 domain weights reported by several sources: secure architectures 30%, resilient 26%, high-performing 24%, cost-optimised 20%. I did not check AWS's own exam guide, so confirm there. Associate certifications are valid for three years, and Credly or the AWS certification portal verifies them. [confirm: the exam version, pass date and the verification link.]`,
    pushbacks: [{
      challenge: `Anyone can pass with a practice-test dump. What does it prove about you?`,
      answer: `On its own, only that I can choose between AWS options under constraints. What backs it is that I used several of the services in AstriX and can explain why: Fargate, an ALB, private S3 behind CloudFront and OIDC deploys. I would rather you test me on those than rely on the certificate.`,
    }],
  },
  'irs-cert-saa-2': {
    pushbacks: [{
      challenge: `You say resilient, but you run one region and one environment.`,
      answer: `Yes. Resilience in AstriX is multi-task behind an ALB, not multi-region or tested failover, and I have not run a game day. I would not describe it as highly available beyond that.`,
    }],
  },
  'irs-cert-saa-3': {
    pushbacks: [{
      challenge: `Why not multi-region for everything? Disasters happen.`,
      answer: `Because it costs real money and complexity, and the requirement decides it: if the recovery time and data-loss objectives allow hours, a backup-and-restore strategy in a second region may be enough. Multi-region active-active is for strict objectives, not a default.`,
    }],
  },
  'irs-cert-saa-5': {
    pushbacks: [{
      challenge: `Then why should I value the certificate at all?`,
      answer: `As a signal of breadth: it tells you I know which service fits which problem. I would not ask you to value it more than the code I can show.`,
    }],
  },

  'irs-cert-cb-1': {
    extra: `AWS describes Community Builders as an application-based programme for people who build on AWS and share knowledge, with benefits such as credits and access to AWS staff. Check the current AWS Builder Center page for terms. Keep the resume line short: "AWS Community Builder (cohort year)", under a community or programmes heading, not Certifications. [confirm: cohort year and what you published.]`,
    pushbacks: [{
      challenge: `That is a marketing programme. What did you actually build or write for it?`,
      answer: `I would open one and walk through it: what it explains, what I got wrong the first time and what I would change. If a contribution was modest, I would say that.`,
    }],
  },
  'irs-cert-cb-2': {
    pushbacks: [{
      challenge: `I cannot find those posts. Do they exist?`,
      answer: `Here they are, and if something has moved or been removed I will say so and send current links after the call.`,
    }],
  },
  'irs-cert-cb-3': {
    pushbacks: [{
      challenge: `That looks like an attempt to pad the certifications section.`,
      answer: `I can see why it reads that way. My intent was to group AWS items, but the effect is misleading, so I am moving it to a separate line. I would rather correct the presentation than defend it.`,
    }],
  },
  'irs-cert-cb-4': {
    pushbacks: [{
      challenge: `That is a generic benefit of writing. What is specific to you?`,
      answer: `Explaining a service forces you to state how it fails, and that is where I found gaps in my own understanding. I would walk you through the piece I wrote.`,
    }],
  },

  'irs-numbers-1': {
    extra: `Every resume figure for ChefPulse is from a synthetic benchmark with a simulated LLM: 5.7% to 0% gross errors and 78.5% to 99.1% in tolerance on 2,000 loads; 99% versus 61% under 3x injected faults. The throughput and p95 figures come from a closed-loop test at 32 concurrency with a simulated LLM. None are production figures, and the resume does not yet say synthetic: add it.`,
    pushbacks: [{
      challenge: `If it is all simulated, why put it on a resume?`,
      answer: `Because it is an honest measurement of the design under stated conditions, and the method is the valuable part. I should label it on the resume, and I will. Without the label it would overclaim; with it, it shows I can build a harness and compare designs.`,
    }],
  },
  'irs-numbers-2': {
    pushbacks: [{
      challenge: `So what did the agent add over the regressor alone? You just said the regressor scores 99.1% too.`,
      answer: `Not accuracy on this data, and I will not claim it. The regressor alone also scores 99.1% on the synthetic set, and on the cold-start test it scored 99.3% against 98.3% for the agent. What the agent adds is behaviour under faults, where the regressor-only path has no critic and no failover, plus an explanation and a trace. That case rests on my injected faults, and real history is what would settle accuracy.`,
    }, {
      challenge: `You generated the data and the rule. Of course your model learned it.`,
      answer: `Yes, and I said so. The regressor generalises easily because the generator's rule is shared across recipes. What the benchmark can show is that the verifying agent catches modelled errors and degrades gracefully, not that real recipes will behave the same. Real history is the next step.`,
    }],
    code: {
      lang: 'python',
      caption: `Illustrative reconstruction of the tolerance rule from the claims register (10 C, 15%, 1 fan step); names are assumed, not copied from backend/evalkit/pipelines.py`,
      source: `def in_tolerance(pred, target):\n    return (abs(pred.temp_c - target.temp_c) <= 10\n            and abs(pred.minutes - target.minutes) <= 0.15 * target.minutes\n            and abs(pred.fan_step - target.fan_step) <= 1)\n\nrate = sum(in_tolerance(p, t) for p, t in zip(preds, targets)) / len(targets)`,
    },
  },
  'irs-numbers-3': {
    pushbacks: [{
      challenge: `99 versus 61 is a huge gap. Is the old design a strawman?`,
      answer: `Partly, yes. The old design is the earlier version of my own system, and the faults are ones I chose, so the 61 reflects how much that design depended on a model I made flaky. I will not claim the real provider fails like that. The next step is to replay logged real failures against both designs; until then it is a simulated comparison.`,
    }],
  },

  'irs-claims-audit-1': {
    extra: `The count is reproducible: auth.route.ts 14, workspace.routes.ts 11, project.route.ts 6, task.route.ts 5, user.route.ts 3, member.route.ts 1. /health and /metrics are registered in app.ts, so a count including them is 42. State your definition, and run the command again before the interview.`,
    pushbacks: [{
      challenge: `Counting endpoints is vanity. A few well-designed ones beat forty.`,
      answer: `I agree: the count is an inventory, not a quality claim. I mention it to scale the surface area, and I would talk about how the permission check is enforced on each and what the gaps are.`,
    }],
    code: {
      lang: 'bash',
      caption: `The count command, run from the AstriX repo root (read-only)`,
      source: `grep -c -E "\\.(get|post|put|patch|delete)\\(" backend/src/routes/*.ts`,
    },
  },
  'irs-claims-audit-2': {
    pushbacks: [{
      challenge: `Three static roles is hardly granular RBAC. Your resume says granular.`,
      answer: `The roles are three, but permissions are a finer list that each role maps to, and the middleware checks the permission for the route, so enforcement is per permission. It is static, not user-defined, and I would not describe it as a full policy engine.`,
    }],
  },
  'irs-claims-audit-3': {
    pushbacks: [{
      challenge: `73 percent is low. Why not push it higher?`,
      answer: `It includes evaluation code and several paths that need real keys, which I would only cover with live integration tests. I would rather have meaningful tests on the agent logic than chase a number with shallow ones. If a team has a threshold, I would raise it where it matters.`,
    }],
  },
  'irs-claims-audit-5': {
    pushbacks: [{
      challenge: `Anything else?`,
      answer: `The Mercor line: I should say contract on it. Those three are the ones I know. I would also re-run the coverage numbers for both projects before an interview so I quote current figures.`,
    }],
  },

  'irs-dbg-npint-1': {
    extra: `Dating by symptom: np.int, np.float, np.bool, np.object were deprecated in NumPy 1.20 and removed in 1.24. Related breaks: collections.Mapping and friends were removed from collections in Python 3.10 (use collections.abc), and distutils was removed in Python 3.12. Each error tells you the era of the code, so the pins go together.`,
    pushbacks: [{
      challenge: `You pinned NumPy below 1.24. Python 3.12 will not even install that. Now what?`,
      answer: `Then the Python pin must come down with it: an old NumPy needs an older Python, so I pick an interpreter from the code's era, such as one of the 3.8 to 3.10 line, and verify that wheels exist. The pins are a set, not individual choices.`,
    }],
    code: {
      lang: 'text',
      caption: `Illustrative constraints file for an era-matched environment. Versions are examples, not from a specific library.`,
      source: `numpy<1.24\nscipy<1.10\nscikit-learn<1.2\ncython<3\npytest<7.2`,
    },
  },
  'irs-dbg-npint-3': {
    pushbacks: [{
      challenge: `Pinned environments rot. A baseline from last year will not build next year.`,
      answer: `True for anything that depends on unpinned downloads. That is why I pin the base image and packages and keep the built image, and I note the date. A baseline's value is that it was measured once under stated conditions; rebuilding it later needs the same pins and an archive if the sources have moved.`,
    }],
    code: {
      lang: 'dockerfile',
      caption: `Illustrative: pin Python and constraints so the environment reproduces. Not from a specific library.`,
      source: `FROM python:3.9.18-slim\nCOPY constraints.txt .\nRUN pip install --no-cache-dir -c constraints.txt numpy scipy pytest\nENV PYTHONHASHSEED=0`,
    },
  },
  'irs-dbg-npint-5': {
    extra: `A coverage figure needs a denominator. "90-95%" is coverage of the repository's existing suite once the environment was verified, not tests you wrote. Record which files the coverage settings omit and why, and the failing ids with causes. [confirm: how you recorded this for each repo.]`,
    pushbacks: [{
      challenge: `You said 90-95%. Of what, and what was excluded?`,
      answer: `It is coverage of the repository's own existing suite. I would name the files any coverage settings omitted and why, and point to the known-issues list for tests that could not run, such as network or display requirements. I would not quote a percentage without its denominator.`,
    }],
  },

  'irs-dbg-unique-1': {
    extra: `Facts from commit 57d744a on 18 November 2026: the Drizzle schema dropped UNIQUE on invite_code, task_code and (provider, provider_id); task codes were 3 hex characters, so collisions were likely; codes became 128-bit for invites and 48-bit for tasks; emails are lowercased; a hand-written prelude dedupes rows before the indexes are created.`,
    pushbacks: [{
      challenge: `Why were task codes only three hex characters? That is 4,096 values.`,
      answer: `That was a poor choice that I fixed: three hex characters give 4,096 possibilities, so collisions come quickly and the missing unique constraint hid them. The fix is a longer random code, now 48 bits for tasks, plus the unique index so a collision is an error and not a silent duplicate.`,
    }],
    code: {
      lang: 'typescript',
      caption: `backend/src/db/schema.ts:255-262 (abridged): the OAuth identity is unique per provider`,
      source: `(t) => ({\n  providerIdentityIdx: uniqueIndex("accounts_provider_provider_id_idx").on(\n    t.provider,\n    t.providerId\n  ),\n  userIdx: index("accounts_user_id_idx").on(t.userId),\n})`,
    },
  },
  'irs-dbg-unique-3': {
    extra: `A unique index must be built on data that already satisfies it. For existing duplicates you need a policy: here, rewrite duplicate codes deterministically from the row id and keep the oldest OAuth link. Rows that were not duplicates are untouched so foreign references still work. Email folding skips collisions because those need a human decision.`,
    pushbacks: [{
      challenge: `Deleting duplicate OAuth rows loses data. Why is that acceptable?`,
      answer: `Because a duplicate (provider, provider_id) pair is the same external identity linked twice, so keeping the oldest link keeps the account's identity and drops the redundant one. I would prefer to review them first in production, but with no real users the safe automatic rule was acceptable.`,
    }],
    code: {
      lang: 'sql',
      caption: `backend/src/db/migrations/0003_restore_unique_constraints.sql:9-12: keep the oldest OAuth link`,
      source: `DELETE FROM "accounts" a USING "accounts" b\nWHERE a."provider" = b."provider" AND a."provider_id" = b."provider_id"\n  AND (a."created_at", a."id") > (b."created_at", b."id");`,
    },
  },
  'irs-dbg-unique-4': {
    pushbacks: [{
      challenge: `Tests will not catch a missing index in production data. What would?`,
      answer: `A schema check in CI that compares the expected constraints with the live schema, and a periodic duplicate-detection query. Tests catch the rule at write time; data checks catch rows that slipped through. I have the first as a plan, not as a built check.`,
    }],
    code: {
      lang: 'typescript',
      caption: `Illustrative invariant test (Vitest style) against a real Postgres. Helper names are assumed.`,
      source: `it("rejects a second workspace with the same invite code", async () => {\n  await insertWorkspace({ inviteCode: "abc" });\n  await expect(insertWorkspace({ inviteCode: "abc" })).rejects.toThrow(/unique/i);\n});`,
    },
  },

  'irs-dbg-duration-1': {
    extra: `Parse, do not just validate: convert the untrusted string once at the boundary into a precise internal type, and make ambiguity visible. A parsed duration should never silently become zero.`,
    pushbacks: [{
      challenge: `Rounding 20 seconds up to a minute changes the recipe. Is that safe in an oven?`,
      answer: `It is a safe default for the system staying up, not a cooking decision. The prediction is advisory, and the probe and recipe target control doneness with the chef confirming. The parser also keeps the issue visible so the manufacturer can clarify the data.`,
    }],
  },
  'irs-dbg-duration-3': {
    extra: `Python's round() uses round-half-to-even: round(0.5) is 0, round(1.5) is 2, round(2.5) is 2. For a half-up rule use integer arithmetic: (seconds + 30) // 60. The max(1, ...) clamp is what stops 00:00:20 from collapsing to zero.`,
    pushbacks: [{
      challenge: `So your fix has a bug on half-minutes. Why not use ceil?`,
      answer: `ceil would never undercook the duration but would turn 61 seconds into two minutes. I chose nearest with a floor of one minute, and I would add tests for the half cases so the rule is explicit, not accidental. If the team prefers ceil, it is a one-line change.`,
    }],
    code: {
      lang: 'python',
      caption: `Illustrative: banker's rounding versus half-up with integer arithmetic`,
      source: `round(2.5)          # 2  (half to even)\n(150 + 30) // 60    # 3  (half up, for 150 seconds)\nmax(1, (20 + 30) // 60)  # 1  (never zero)`,
    },
  },
  'irs-dbg-duration-4': {
    pushbacks: [{
      challenge: `You did not decide. Isn't it your job to make a call?`,
      answer: `It is my job to make a safe call and to know what I cannot decide. The literal reading is seconds, but the data owner decides what the manufacturer meant. I flagged it and kept the system safe, and I would rather ask than silently guess in a food-safety adjacent context.`,
    }],
  },

  'irs-dbg-budget-1': {
    extra: `All figures are from simulated runs with a fake model and fake search calls: every adversarial run overshot a 22-call cap by up to 16 calls; after the fix, 0 of 1,000 seeded runs went over, with a maximum of 36 of 36 total calls. The source calls the cap a projection, not a hard limit.`,
    pushbacks: [{
      challenge: `A test you designed to fail, then fixed. That proves little about real behaviour.`,
      answer: `It proves the control works against a hostile model, which is the worst case for budget, and the method is the point: write the adversarial test first. It does not prove real cost, because every figure is simulated. A live run with real provider cost is the next measurement.`,
    }],
  },
  'irs-dbg-budget-3': {
    extra: `A hard cap enforced at the call site refuses the next model call when the counter is exhausted, so no run can exceed it, at the price of a run that may end mid-pass with a partial result. A projection avoids partial passes but can be wrong by one unusually costly pass. A layered design uses both.`,
    pushbacks: [{
      challenge: `If a hard cap is better, why did you not build it?`,
      answer: `Because ending a pass halfway leaves partial findings that the report must handle, and the projection met the simulated goal first. I would add the hard counter as a last-resort brake behind the projection, and I would test it with the same adversarial run.`,
    }],
    code: {
      lang: 'python',
      caption: `Illustrative hard budget at the call site. Class and names are assumed, not from the repo.`,
      source: `class Budget:\n    def __init__(self, cap: int):\n        self.cap, self.used = cap, 0\n\n    def spend(self) -> None:\n        if self.used >= self.cap:\n            raise BudgetExceeded()\n        self.used += 1`,
    },
  },
  'irs-dbg-budget-5': {
    pushbacks: [{
      challenge: `Alerts on budget use are generic. What is the one metric you would watch?`,
      answer: `Calls per completed run, as a distribution with the 95th percentile, because it exposes both loops that do not converge and a creeping cost change. I would alert on the tail, not the mean, since the budget problem lives in the tail.`,
    }],
  },

  'irs-strengths-weaknesses-1': {
    extra: `Choose a strength you can prove with two stories. Here: measuring before claiming, proved by the adversarial budget test and the schema invariants bug. A strength with no story is just an adjective.`,
    pushbacks: [{
      challenge: `Measuring is slow. Teams need people who ship.`,
      answer: `Agreed that it can be slow if it is done for its own sake. I keep it proportionate: a small harness first, then ship, and measure again when the risk is higher. The bugs I mentioned were cheap to find with a small test and expensive to find later.`,
    }],
  },
  'irs-strengths-weaknesses-2': {
    pushbacks: [{
      challenge: `No production experience is not a weakness, it is a fact. What is a skill weakness?`,
      answer: `Reading other people's large codebases quickly. My projects are ones I wrote, so my practice there is less than I want. I am addressing it by choosing a role where I read and change other people's code from day one.`,
    }],
  },
  'irs-strengths-weaknesses-3': {
    pushbacks: [{
      challenge: `That is a humble-brag.`,
      answer: `Possibly. The plainer cost is that I take longer to share a result I cannot label properly, and I am working on sharing early with the caveat attached.`,
    }],
  },
  'irs-strengths-weaknesses-4': {
    pushbacks: [{
      challenge: `Have you ever really changed your mind because of feedback?`,
      answer: `The case I can stand behind is my own review of the Postgres port: it missed three unique constraints, and I changed my process to a checklist of invariants with a test for each.`,
    }],
  },

  'irs-conflict-failure-1': {
    extra: `Use situation, task, action, result, and keep the person unnamed. The goal is to show you can disagree on evidence. If the honest answer is that you have had little conflict because of short stints, say that and give the closest real example. [confirm: a real story.]`,
    pushbacks: [{
      challenge: `That is not really a conflict. Did you ever disagree with someone and lose?`,
      answer: `The clearest disagreements I can claim are small, and I would not dress them up. When a decision goes the other way I commit, write down the risk and revisit it with data.`,
    }],
  },
  'irs-conflict-failure-2': {
    pushbacks: [{
      challenge: `No one was affected, so it is a small failure. What is a bigger one?`,
      answer: `It is the biggest one I can tell you truthfully with full evidence. A larger failure would be one where others depended on me, and I have not been in that position yet. I would rather give you an honest small one than invent a large one.`,
    }],
  },
  'irs-conflict-failure-3': {
    pushbacks: [{
      challenge: `You decided everything yourself. How would you work with a team that decides together?`,
      answer: `Differently: I would write the decision and its trade-offs down, ask for review before building, and accept that others may choose a different option. I used a documented migration plan in AstriX, which is the same habit, only with one reader.`,
    }],
  },
  'irs-conflict-failure-4': {
    pushbacks: [{
      challenge: `Chef interviews are easy to claim. What changed in your design because of them?`,
      answer: `I have no requirement recorded verbatim from the chefs, so I will not invent one. What I can say is how I treated the prediction: as advice, with the oven limits enforced by a clamp in code, which is the kind of constraint those conversations were meant to surface.`,
    }],
  },

  'irs-salary-notice-1': {
    extra: `Do not state a figure unless you have researched the market for the specific city and level. Compensation differs widely between India and Germany, and between gross and net. Ask for the range first if the company has one. [confirm: your range from real sources, and whether the offer is gross or net.]`,
    pushbacks: [{
      challenge: `We need a number now, or we cannot continue.`,
      answer: `Understood. I would be comfortable with the range I gave you, and I am open to discussion depending on the scope. I would still prefer to understand the level first, but I will not stall the process.`,
    }],
  },
  'irs-salary-notice-2': {
    pushbacks: [{
      challenge: `Can you start in two weeks?`,
      answer: `If I need a visa or relocation, the start date depends on those steps, and I would give you the earliest realistic window. I would not promise a date I cannot keep.`,
    }],
  },
  'irs-salary-notice-3': {
    pushbacks: [{
      challenge: `You are not telling me. Does that mean you have none?`,
      answer: `It means I prefer not to name other companies, which is normal. I will tell you if my timeline changes, and I will not invent a deadline.`,
    }],
  },
  'irs-salary-notice-4': {
    pushbacks: [{
      challenge: `Our budget is fixed. Take it or leave it.`,
      answer: `Then I would take time to consider it with the whole package in view. If the number is too far below what I need, I would tell you honestly rather than accept and regret it. I would ask whether there is a defined review point that could change it.`,
    }],
  },

  'irs-relocation-1': {
    extra: `Do not guess immigration rules. Germany has several routes for skilled workers, including the EU Blue Card, with salary and qualification conditions that change. State whether you need sponsorship and check the official sources. [confirm: your nationality, any current permit, and what covered your Munich stint.]`,
    pushbacks: [{
      challenge: `Sponsorship is a cost and a delay for us. Why would we take that on for a graduate?`,
      answer: `It is a fair concern. I would say that the value must outweigh it, and I would ask what the process looks like so I can make it easy: documents ready, the timing clear. I would not pretend it is nothing.`,
    }],
  },
  'irs-relocation-2': {
    pushbacks: [{
      challenge: `If we offered both, which would you pick?`,
      answer: `I would give you a real answer and a reason: the work and the team first, the city second. I am open to both, and I would choose based on the role and the support for the move.`,
    }],
  },
  'irs-relocation-3': {
    pushbacks: [{
      challenge: `Remote with your time zone would leave us no overlap. How would you handle it?`,
      answer: `I would offer to shift my hours for a defined overlap window and keep the rest asynchronous. If a role needs several hours of overlap each day, I would say honestly whether it is workable and propose a trial period.`,
    }],
  },
  'irs-relocation-4': {
    pushbacks: [{
      challenge: `That suggests you were not able to stay. Is that a visa problem?`,
      answer: `The programme had a set period and it ended in November 2025, so it was not a decision to leave the city. I am open to going back if the role makes sense.`,
    }],
  },

  'irs-ask-interviewer-1': {
    extra: `Good questions: how code is reviewed and released, what on-call looks like, what the first three months look like, the hardest technical problem. Avoid questions the website answers, and avoid leading with pay or perks. Take notes; asking a follow-up on their answer shows you listened.`,
    pushbacks: [{
      challenge: `Those are generic. What would you ask a team like ours specifically?`,
      answer: `I would ask about a specific system or constraint from your public writing, such as how you handle migrations or incidents. If I have not found something specific, I will say so and ask what the hardest current problem is.`,
    }],
  },
  'irs-ask-interviewer-2': {
    pushbacks: [{
      challenge: `On-call is not for juniors. Are you sure?`,
      answer: `I would not take the pager alone on day one. I would ask to shadow, read the runbooks and take a secondary role first. I ask because I want a team that has made it sustainable, not because I want to avoid it.`,
    }],
  },
  'irs-ask-interviewer-3': {
    pushbacks: [{
      challenge: `No team is perfect. Are you saying you would walk away?`,
      answer: `No. Imperfect is normal. What I would want is signs that the team is trying to improve: someone owns it and they want the help. If everyone said it could not change, I would weigh that as a risk, and I would say so.`,
    }],
  },
  'irs-ask-interviewer-4': {
    pushbacks: [{
      challenge: `Why would you invite criticism?`,
      answer: `Because I cannot answer an objection I do not hear. A concern raised in the room is something I can address with evidence; the same concern raised after I leave decides the outcome without me.`,
    }],
  },

  'irs-study-vs-shipped-1': {
    extra: `Three buckets from the repos and notes. Shipped: TypeScript, Python, SQL, Node and Express, FastAPI, PostgreSQL, Redis, Docker, Terraform, GitHub Actions, ECS Fargate, ALB, S3, VPC, CloudFront. Touched: MongoDB (first version of AstriX), SNS (alarm topic), DynamoDB (Terraform lock table). Studied only: SQS, EventBridge, Lambda, microservices, event-driven design. [confirm: any lab or work that changes a bucket.]`,
    pushbacks: [{
      challenge: `Redis is not on your skills list. Do you use it or not?`,
      answer: `I do: in AstriX it holds sessions, one-time tokens and rate-limit counters, and the oven project used it as a cache layer. It is missing from the list, which is the opposite error, and I would add it.`,
    }],
  },
  'irs-study-vs-shipped-2': {
    pushbacks: [{
      challenge: `If you are willing to cut the list, why is it so long in the first place?`,
      answer: `Because I wrote it to match the keywords on job postings, which is a bad reason. I would trim it to what I can defend and add a Familiar line for the rest. A shorter list I can defend is more useful to you.`,
    }],
  },
  'irs-study-vs-shipped-3': {
    extra: `An EventBridge rule matches events by pattern on fields such as source and detail-type, and routes to targets (SQS, Lambda, Step Functions and others). Each target can have a retry policy and a dead-letter queue. A custom event bus separates your application events from the default AWS service events.`,
    pushbacks: [{
      challenge: `You have never run it. How do you know it works that way?`,
      answer: `From the AWS documentation and the exam material, not from running it, and I said so. I would build the rule in a sandbox account with a test event before relying on it. I can explain the design but I would not claim operational experience.`,
    }],
    code: {
      lang: 'json',
      caption: `Illustrative EventBridge event pattern (a design example, not from a shipped system)`,
      source: `{\n  "source": ["astrix.orders"],\n  "detail-type": ["OrderCreated"]\n}`,
    },
  },
  'irs-study-vs-shipped-5': {
    pushbacks: [{
      challenge: `That is a lot of confidence for a new graduate.`,
      answer: `It is not a promise of speed. I know how I learn: build a small thing, break it on purpose and test the failure. A few days gets a working example, and I would need real time and a reviewer before I call it fluency.`,
    }],
  },
}

export const topic: Topic = {
  slug: 'interview-resume',
  number: 84,
  title: 'Interview: the resume line by line, skills and behavioural',
  tier: 'Interview',
  emoji: '📄',
  blurb: 'Skills-list probes (DynamoDB, SQS, Lambda, the certifications), education, why you, why now, and the gaps an interviewer will find.',
  chains: [
    chain(
      'irs-explain-project',
      'Explain it end to end: your four items in under two minutes each',
      'core',
      `The classic "walk me through it". The interviewer picks your resume's four items, ChefPulse, Mercor, AstriX and the Deep Research Agent, and wants each explained in under two minutes: what it is, the components, the main workflow and what fails. One item per step, in the same order as the resume.`,
      `For each item: purpose, the components with their real names, one traced run, where state lives, what fails and how it recovers. Label every synthetic or simulated number in the same sentence, and say the limit yourself.`,
      [
        open(
          `Explain your oven project end to end in under two minutes: what it does, the components, and how a request flows through it.`,
          `It predicts a cooking program for a commercial combi oven: temperature, fan, humidity and time phases for a recipe, weight and piece count. The route releases the database connection before anything slow. The orchestrator checks a two-layer cache and shares work between identical in-flight requests; on a miss it loads rated history and builds one context. The agent computes a regressor prior, asks the LLM, and a critic checks the answer. Rejected answers are re-prompted, and repeated failure fails over to the regressor and then to a rule tier. The orchestrator clamps every number to the oven limits and returns the program with a trace. Accuracy numbers like 5.7% to 0% gross errors are from a synthetic benchmark with a simulated LLM, not production.`,
          [
            `Components: route, orchestrator (cache, coalescing, history, clamp), agent (prior, LLM, critic), tiers, trace`,
            `Route releases the DB connection before any await`,
            `Failure story: critic retries, then regressor, then rule tier`,
            `Numbers carry synthetic benchmark and simulated LLM in the same sentence`,
            `Advisory only: the probe and the chef control doneness`,
            `[confirm: where the endpoint sat in the client platform and who consumed it]`,
          ],
        ),
        open(
          `Now the Mercor work, in under two minutes: what was the workflow, from a broken repository to a graded model?`,
          `Two stages. First, a contract for xAI: I built reproducible test environments for 15 open-source Python repositories, each pinned at historical commits, 20 to 30 per repo, so several hundred environments. I read the first traceback to date the code, for example a removed NumPy alias means it predates NumPy 1.24, then used commit history, CI configs and contributor discussions to choose Python and library versions together, pinned them in a Dockerfile and reran until stable. Once the environment was verified, the existing suite reached 90 to 95 percent coverage, and I documented the remaining failures as known issues. Second, evaluation: I contributed comparative evaluations of Grok 4 and its versions against Claude and OpenAI models on a written rubric, with a justification for each score.`,
          [
            `Stage 1: traceback to era, pins, Dockerfile, rerun, known issues`,
            `Stage 2: Grok 4 versus Claude and OpenAI models, rubric with written justifications`,
            `Say what the 90-95% is: coverage of the existing suite after verification, not tests you wrote`,
            `Confidentiality: no task content, rubric wording or model-specific scores`,
            `State that it was a contract, see the title chain`,
            `[confirm: how many tasks you can honestly count; say several hundred environments, never an exact total]`,
          ],
          `Fine. Now the Mercor work.`,
        ),
        open(
          `AstriX in under two minutes: components, a request through it, and where the state lives.`,
          `AstriX is a Jira-style task manager: a React app, an Express and TypeScript API, Postgres through Drizzle, Redis for sessions and rate limits, and AWS in Terraform. POST /auth/login checks the password with bcrypt, creates a session in Redis and returns a 15-minute access token, with a rotating refresh token in an httpOnly cookie. On every protected call, authenticate verifies the JWT, loads the user from Postgres and checks the session in Redis, so revoking the session kills the token at once. Then a workspace permission check, Zod validation and the service query. It deploys through GitHub Actions with OIDC to ECS Fargate behind an ALB, front end on S3 and CloudFront. One environment, no real users.`,
          [
            `Components: React, Express, Drizzle and Postgres, Redis, Terraform on AWS`,
            `Flow: login, session in Redis, JWT, authenticate, permission, Zod, service`,
            `State: durable in Postgres; sessions, tokens and counters in Redis`,
            `Deploy: OIDC, ECR, ECS Fargate behind an ALB; S3 and CloudFront for the SPA`,
            `Limit: one environment, no real users`,
          ],
          `Next one: AstriX, and tell me where the state lives.`,
        ),
        fill(
          `Order check on the research agent before the last item.`,
          `Fill in the two stages that are missing from the Deep Research Agent graph, in order.`,
          `text`,
          `input_guard -> planner -> ___ -> researchers (parallel) -> ___ -> synthesizer -> output_guard`,
          [[`approval`, `approval gate`, `human approval`], [`critic`]],
          `After the planner, an optional human approval gate pauses with interrupt() when human-in-the-loop is on. The researchers fan out in parallel with Send, and the critic decides whether to loop back to the planner or move on to the synthesizer. The output guard verifies citations and can send the report back for repair.`,
        ),
        open(
          `Last one, the Deep Research Agent in under two minutes, and then tell me the weakest part of all four.`,
          `It is a durable, citation-checked research agent: a LangGraph state machine behind FastAPI. A query goes through an input guardrail, a planner, an optional human approval gate, parallel ReAct researchers and a critic that decides whether to loop. A synthesizer writes a cited report, and the output guard checks that every cited URL was returned by a researcher, otherwise it goes back for repair. State is checkpointed at each superstep under a thread id, so a crash resumes from the last checkpoint. The numbers are all simulated, with a fake model and fake search: 16.2% to 97.7% run success under 10% injected failures, and 886 of 886 injected crashes resumed. Across all four items, none of my numbers is a live measurement.`,
          [
            `Nodes: input guard, planner, approval, parallel researchers, critic, synthesizer, output guard`,
            `State: checkpoint per superstep under a thread id; Postgres or SQLite`,
            `Resume is at-least-once inside the node, so side effects would need idempotency keys`,
            `Every number: simulated, 1,000 seeded runs, fake model and search`,
            `Weakest part: no live measurement; in-process concurrency tracker; no idempotency key on POST`,
            `[confirm: whether a live-key run has happened since the source was written]`,
          ],
          `Last one: the Deep Research Agent. Then tell me the weakest part of all four.`,
        ),
      ],
    ),

    chain(
      'irs-intro-60',
      'The 60-second introduction',
      'warmup',
      `Every loop starts here. The interviewer has your resume open and wants to hear, in a minute, who you are, what you have built and what you want next. Then they pick one thing you said and pull on it.`,
      `Sixty seconds is: who, two jobs, two projects, what you want. Never add a number you cannot label as synthetic or simulated, and never promise what the next two years look like beyond a direction.`,
      [
        open(
          `Tell me about yourself in about a minute.`,
          `I am a 2026 computer science graduate from Bennett University, and I like backend and infrastructure work where AI is in the loop. In 2025 I did two stints: at Mercor I built reproducible test environments for 15 open-source Python repositories and contributed model comparisons for xAI, and at UnternehmerTUM's Digital Product School in Munich I worked on a cooking-program predictor for a combi oven that we re-architected as a tool-using LLM agent. I also built two projects: AstriX, a task platform on Express, Postgres and AWS, and a Deep Research Agent in LangGraph and FastAPI that I tested with injected failures. I am looking for a backend or AI platform role where I own reliability and testing.`,
          [
            `Order: who, two jobs, two projects, what you want`,
            `Finish at about 60 seconds; the longer pitches are supersets`,
            `No numbers in the intro; they invite the denominator questions`,
            `[confirm: say the exact title and dates you will defend, see the title chain]`,
          ],
        ),
        open(
          `Which of those four things are you proudest of, and why?`,
          `AstriX, because it is the project I can show code for. I designed the architecture and the auth model: a short-lived access token, a rotating single-use refresh token, and server-side sessions so logout really revokes. I used Claude Code for parts of it, including the MongoDB-to-Postgres port, and I missed constraints that the port dropped; I found them later and repaired them. It has no real users, so it shows design and engineering habits, not operating experience at scale.`,
          [
            `Facts to fill in: what you wrote yourself versus what Claude Code wrote; whether AstriX was solo or coursework`,
            `Pick the one you can show code for and defend`,
            `Name a decision and a mistake you fixed, not only features`,
            `Say the limit yourself: no real users`,
          ],
          `Stay on that for a moment.`,
        ),
        open(
          `You said "we" for the oven work. What did you personally do?`,
          `The pieces I can claim are specific: I interviewed chefs for requirements, found and fixed the connection-pool deadlock and the duration-parsing bug, and wrote the regression tests first for both. The wider agent design was a team effort, and I say we for that. Pick any piece and I will go through the code.`,
          [
            `Facts to fill in: exact team size and who owned which part`,
            `Use I for what you did, we for team decisions`,
            `Name the three personal items: pool deadlock, duration parser, benchmark`,
            `[confirm: exact team size, who owned what, and whether you wrote the agent loop yourself]`,
            `Offer to go deep on one piece; it signals you can`,
          ],
          `Let me go one level deeper.`,
        ),
        mcq(
          `Now a quick judgement call on what belongs in the intro.`,
          `Which sentence should you leave out of a sixty-second introduction?`,
          [
            [`I raised in-tolerance predictions from 78.5% to 99.1%.`, `Correct to drop. That number comes from a synthetic benchmark with a simulated LLM; said bare in an intro it sounds like production performance, and it invites a ten-minute denominator probe you did not choose.`],
            [`I built a durable LangGraph research agent.`, `Fine: it is a plain description of what exists.`],
            [`I built reproducible test environments for 15 open-source Python repos and contributed Grok 4 versus Claude and OpenAI comparisons at Mercor.`, `Fine: it states the work and the scale without task content or scores.`],
            [`I am looking for a backend or AI platform role.`, `Fine: a direction is exactly what the close of an intro should be.`],
          ],
          0,
        ),
        open(
          `Where do you want to be in two years?`,
          `Honestly, I want to be a solid mid-level backend engineer who has run something in production and been on call for it. My projects taught me design and testing, but they have no real users, and that is the gap I most want to close. I would also like to go deeper on reliability and observability, because that is where my best stories came from.\n\nI do not have a title in mind. I care more about learning from the people I work with and owning a real service.`,
          [
            `Trap: ambition without a title obsession`,
            `Name your honest gap: production operations`,
            `Tie it to the role you are interviewing for`,
            `Avoid: "your job" or "CTO"`,
          ],
          `I want the mechanism or the number.`,
        ),
      ],
    ),

    chain(
      'irs-walkthrough',
      'Walk me through your resume',
      'core',
      `This is the most common opener after the intro. The interviewer wants chronology and judgement: why each step, what you chose, what you learned. They will interrupt at any bullet.`,
      `Tell it as one story with one reason per transition. Be ready for the interrupt: every line has a what, why, how-do-you-know and what-went-wrong.`,
      [
        open(
          `Walk me through your resume from the top.`,
          `Education first: B.Tech in computer science at Bennett University, 2022 to 2026. In 2025 I had two roles. A contract at Mercor from April to August, where I rebuilt test environments for 15 open-source Python repositories and contributed comparisons of Grok 4 against Claude and OpenAI models, which taught me what a trustworthy baseline means. Then September to November at UnternehmerTUM's Digital Product School in Munich, building a smart-oven predictor and turning it into an agent with a verifier and failover, which taught me reliability and measurement. Then the two projects: AstriX, to practise full-stack work and AWS with Terraform, and the Deep Research Agent, to learn durable agents and measure failure behaviour.`,
          [
            `Facts to fill in: exact dates and titles for both roles`,
            `Chronology with one reason per move`,
            `Mercor then DPS then projects then what you want`,
            `Say what each taught you, not only what you did`,
            `[confirm: the Mercor and DPS dates and titles as the user will defend them]`,
          ],
        ),
        open(
          `Why did you pick the Mercor contract at all?`,
          `It was a way to work on real software problems before I graduated, and the project was interesting: restoring old libraries is detective work, and grading models on coding tasks showed me how evaluation is designed. It was a contract, not a traditional software engineering job, and I say that on the first call.`,
          [
            `Facts to fill in: how you found the Mercor work; whether it ran alongside classes`,
            `Honest framing of the contract: see the title chain`,
            `The learning, not the logo`,
            `[confirm: how you got the Mercor work and whether it ran alongside classes]`,
          ],
          `Okay, but how does that work in practice?`,
        ),
        open(
          `Between Mercor and the oven project you changed domains completely. Why?`,
          `They are less different than they look. At Mercor I learned that a score is only meaningful on a baseline you can trust. At Digital Product School I applied the same instinct to the oven predictor: I built a benchmark first, then measured each change against it. The domain changed from libraries and graders to a chef-facing predictor, but the habit of measuring before claiming stayed.\n\nI would add that I did not plan the second move as a pivot. The programme in Munich was an opportunity I took.`,
          [
            `Common thread: measure before claiming`,
            `Do not oversell a plan that was really an opportunity`,
            `[confirm: how you got into Digital Product School]`,
          ],
          `Okay. What is the evidence?`,
        ),
        open(
          `Looking at the whole thing, what is the weakest part of your resume?`,
          `No production operating experience. My two jobs were short, one was a contract that is hard to compare with a normal job, and my projects have no real users. I tried to compensate by being exact: I label simulated numbers, I wrote regression tests first for the bugs I found, and I can show the code.\n\nIf you want a second answer: the skills list is wider than what I have shipped. I will tell you which skills I used in projects and which I studied.`,
          [
            `Say the weakness before the interviewer does`,
            `Pair it with the honest mitigation`,
            `Foreshadow the skills-gap answers on purpose`,
          ],
          `Where does that break?`,
        ),
      ],
    ),

    chain(
      'irs-why-role',
      'Why this role and why this company',
      'warmup',
      `A hiring manager asks why you want this job. A generic answer is the most common way strong candidates lose points.`,
      `Say what you can do for them, tied to something specific you read about the company. Never name a number or a fact you have not checked.`,
      [
        open(
          `Why do you want this role?`,
          `Because it sits where my best work has been: backend services that have to stay reliable, with some AI in the loop. My strongest stories are failure handling, testing and measuring: a connection-pool deadlock, a budget cap that every adversarial run overshot, and a migration that lost constraints. This role looks like it values that.`,
          [
            `Facts to fill in: one specific line from the job description`,
            `Link your best stories to the job description`,
            `Be specific: one line from the posting`,
            `[confirm: research the company before the interview and replace the placeholder]`,
          ],
        ),
        open(
          `Why this company and not another one in the same space?`,
          `My reason is the work and the people. The team builds backend systems where reliability matters, and I want engineers around me who are better than me and who will review my code. I have read what I could find about your product, and I have questions about the parts I could not.`,
          [
            `Facts to fill in: one concrete thing you read about the company`,
            `Concrete, verifiable reason beats flattery`,
            `[confirm: never claim you used their product unless you did]`,
            `Wanting strong reviewers is a credible reason for a new graduate`,
          ],
          `Let me push on that.`,
        ),
        open(
          `You are a new graduate. Why should we hire you over someone with three years of experience?`,
          `You probably should not hire me on years. You should hire me if the role values someone who writes tests first, measures, and labels what is simulated, because that is what my evidence shows. I can point at a deadlock I reproduced and fixed, a budget cap bug I found with an adversarial test, and a lost-constraint bug I found in my own migration.\n\nWhat I lack is operating experience, so I would expect a ramp-up on your systems and a strong reviewer.`,
          [
            `Do not claim equivalence with 3 years`,
            `Offer three concrete bug stories as evidence`,
            `State the ramp-up honestly`,
          ],
          `Right. And the limit of that?`,
        ),
        open(
          `What would make you leave this job after six months?`,
          `Mainly if I stopped learning, or if the work had no feedback loop: no tests, no review, no way to know whether something worked. I would try to fix that first by proposing it. I would not leave over pay or title in the first six months, because the learning is the point at this stage.`,
          [
            `Say what you would try first`,
            `Do not threaten or fish for a counter-offer`,
            `[confirm: only say what you actually believe]`,
          ],
          `Can you show me?`,
        ),
      ],
    ),

    chain(
      'irs-why-leave',
      'Why did you leave, and why only three months',
      'core',
      `Your resume shows a five-month contract followed by a three-month programme. Recruiters read short stints as a risk. You need a calm, true explanation that does not blame anyone.`,
      `Short stints need a plain reason: a fixed term, a programme with an end date. Never invent a reason, never criticise the previous place, and confirm the real one before the interview.`,
      [
        open(
          `You were at UnternehmerTUM for three months. Why so short?`,
          `It was a fixed-length programme, not a role I left. The Digital Product School runs a defined programme and my stint was September to November 2025. I tried to get as much measurable work done in it as possible: the benchmark, the agent re-architecture, the tests and the observability.`,
          [
            `If it was a fixed term, say so plainly`,
            `Point to what you finished, not what you wished`,
            `[confirm: the actual structure of the stint and whether anyone offered an extension]`,
            `Never imply you quit if you did not, or vice versa`,
          ],
        ),
        open(
          `And Mercor was five months. Why did that end?`,
          `It was a contract with an end, not a permanent role. The scope was a defined project and it concluded in August 2025. I would say the same thing to a reference.`,
          [
            `Say how the contract ended in one sentence`,
            `[confirm: real reason, since a reference may be asked]`,
            `Do not give details of the project beyond what the contract allows`,
          ],
          `Say more about the how.`,
        ),
        open(
          `Would your managers at both places say good things about you?`,
          `I would hope so on the specific things: that I wrote tests first, did not overclaim, and finished what I started. I would not promise a glowing reference, because I do not know what they would say.`,
          [
            `Do not promise what you cannot control`,
            `Name the behaviours you would expect a reference to mention`,
            `[confirm: have references lined up and briefed]`,
          ],
          `Give me the exact case.`,
        ),
        mcq(
          `Judgement on phrasing.`,
          `Which is the best way to explain a short stint you chose to end?`,
          [
            [`Say the old place was disorganised and you were underused.`, `Risky: it sounds like blame and a new employer will assume you will say that about them.`],
            [`State the real reason briefly, say what you got from it, and move to what you want next.`, `Correct: it is honest, short and forward-looking.`],
            [`Say it was a mutual decision if it was not.`, `Do not: a reference check can contradict you and then the lie becomes the story.`],
          ],
          1,
        ),
        open(
          `How do I know you will not leave this job after three months too?`,
          `You cannot know from my resume, and I will not pretend you can. What I can say is that both stints were fixed-length by design, this role is open-ended, and I want exactly what a longer stay gives me: owning something in production and learning from people who have done it. I would be glad to talk about how you would check that, for example through references or a probation plan.`,
          [
            `Concede the logic; do not get defensive`,
            `Contrast fixed-length with open-ended only if true`,
            `Offer a way to verify rather than a promise`,
          ],
          `Let me go one level deeper.`,
        ),
      ],
    ),

    chain(
      'irs-mercor-title',
      'The Mercor title: Software Engineer or AI training contractor',
      'deep',
      `Your resume says Software Engineer at Mercor. Your own notes call the role AI Training and Evaluation Contractor on an xAI project. A background check or a sharp interviewer will notice. This is the highest-risk gap on the resume.`,
      `Say the real structure first: a contract through Mercor doing software work on an xAI project. Make the resume match what you will say aloud. A mismatch found by the interviewer costs more than the honest title ever would.`,
      [
        open(
          `Your resume says Software Engineer at Mercor. What was your actual title?`,
          `The platform's role was AI training and evaluation contractor, on a project for xAI. The work itself was software engineering: reconstructing dependency sets for old open-source Python repositories, writing Dockerfiles, root-causing test failures, and scoring model attempts. I put Software Engineer on the resume as a description of the work, but I should be clear that I was a contractor and not an employee. If you want it as written on the contract, I can send that.`,
          [
            `Lead with the real structure: contractor on an AI training and evaluation project`,
            `Say the work was software work, then stop`,
            `[confirm: the exact contract title; change the resume to match it]`,
            `Never say employee`,
          ],
        ),
        open(
          `Why not write contractor on the resume then?`,
          `That was a mistake in presentation and I would fix it. I was trying to describe the work, and I should have put the contract status next to it. A cleaner line is "Software Engineer (contract), AI training and evaluation" or exactly the contract title.`,
          [
            `Own the issue in one sentence, without excuses`,
            `Offer the cleaner resume wording`,
            `Do not argue that the title is technically fine`,
          ],
          `Hold on, I want to test that claim.`,
        ),
        open(
          `What did a typical week look like? Be specific.`,
          `Two kinds of work. In the environment work, I took an old repository, found a dependency set where its tests ran, put that in a Docker image, and recorded which failures were left and why. In the evaluation work, I contributed to comparing Grok 4 and its versions against Claude and OpenAI models on coding tasks, scored with a rubric and a written justification for each score.\n\nI will not go into task contents or per-model scores, because of confidentiality.`,
          [
            `Two work types: environment restoration and evaluation`,
            `Keep to techniques and categories`,
            `State the confidentiality boundary yourself`,
            `[confirm: hours per week and how many tasks you can honestly count]`,
          ],
          `I want the mechanism or the number.`,
        ),
        mcq(
          `A confidentiality check.`,
          `The interviewer asks which model scored best on your rubric. What do you say?`,
          [
            [`Name the model and the scores; they asked politely.`, `Wrong: model-specific scores are confidential unless public. Politeness is not permission.`],
            [`Say you cannot share model-specific results, and describe what the rubric measured and how you scored.`, `Correct: it protects the contract and still shows your method.`],
            [`Say you do not remember.`, `Do not: that is dishonest and sounds evasive.`],
          ],
          1,
        ),
        open(
          `You list four rubric dimensions on the resume. Which were they?`,
          `The headline dimensions were functional correctness, readability, and output quality and completeness. The resume wording lists a longer set and I should align it with that. Whatever I list, I can explain each one and how I scored it.`,
          [
            `Confirmed dimensions: functional correctness, readability, output quality and completeness`,
            `Reword the resume list to match`,
            `[confirm: whether efficiency, regression safety and scope discipline were sub-criteria or not used]`,
          ],
          `Okay. What is the evidence?`,
        ),
      ],
    ),

    chain(
      'irs-title-30s',
      'Software Engineer on the resume, contractor in your notes',
      'warmup',
      `A short, speakable version of the title answer for the first screen. The longer title chain covers confidentiality and the rubric details.`,
      `One sentence on the structure, one on the work, one on the fix. Say contract before they ask.`,
      [
        open(
          `Quick one: was Software Engineer your actual title at Mercor?`,
          `No, I was a contractor on an AI training and evaluation project, and the work was software engineering: rebuilding environments for old Python libraries and scoring model attempts. The resume should say contract, and I am changing it.`,
          [
            `Facts to fill in: the exact title on your Mercor contract or profile`,
            `Three beats: structure, work, fix`,
            `Say contractor, not employee`,
          ],
        ),
        open(
          `So why did it say Software Engineer?`,
          `Because I was describing the work, and I should have put the contract status on the same line. A background check would show contractor, so I would rather the resume match it.`,
          [
            `One sentence of ownership, no excuses`,
            `Offer the corrected line: Software Engineer (contract), AI training and evaluation`,
          ],
          `Then why did it say Software Engineer?`,
        ),
        mcq(
          `Which resume line holds up best?`,
          `Which wording would survive a background check?`,
          [
            [`Software Engineer, Mercor`, `Matches the work but hides the contract status, which a check will show.`],
            [`Software Engineer (contract), AI training and evaluation, Mercor`, `Correct: it states both the work and the status.`],
            [`AI Research Scientist, Mercor`, `Overstated; nothing in the work supports it.`],
          ],
          1,
        ),
      ],
    ),

    chain(
      'irs-timeline',
      'Dates, overlap with your degree, and the gap since November 2025',
      'deep',
      `Mercor was April to August 2025 and the Munich programme September to November 2025, while the degree runs 2022 to 2026. Today is December 2026. An interviewer will ask about the overlap and about the year since the last role.`,
      `Have one plain sentence for each: how you worked while studying, and what you did since November 2025. If you cannot give dates, say so instead of guessing.`,
      [
        open(
          `Your degree runs until 2026 but you worked in 2025. How did that fit?`,
          `Yes, the dates fall inside my degree years, and I will not skip over that. Mercor was April to August 2025, the Munich programme September to November 2025, and I finished the degree in 2026. I can walk you through exactly how I split the time and send whatever paperwork you need.`,
          [
            `Facts to fill in: how the 2025 work fitted the Bennett University calendar: internship credit, leave, part time`,
            `Say the mechanism: internship credit, semester, leave or part time`,
            `[confirm: how the 2025 work fit with the Bennett University calendar]`,
            `Offer a document if it exists: a letter or certificate`,
          ],
        ),
        open(
          `What have you done since November 2025?`,
          `Finished my degree and built the two projects. AstriX has its commit history from January to November 2026, including the MongoDB-to-Postgres migration and the hardening pass. The Deep Research Agent I built and tested with fault injection. I also studied for the AWS Solutions Architect exam.`,
          [
            `Account for the year with dated, checkable work`,
            `AstriX git history starts 5 January 2026 and has a commit on 18 November 2026`,
            `[confirm: the exam date and anything else, such as study or applications]`,
          ],
          `And if that fails?`,
        ),
        open(
          `AstriX has a commit on 18 November 2026 about unique constraints. Why was that so late?`,
          `Because I found the problem late. In the AI-assisted Drizzle port, the schema lost the UNIQUE constraints on the invite code, task code and the OAuth provider identity. I found it while doing a hardening pass before writing about the project. The fix migrated the data first, deduplicating existing rows, then added the constraints, so the index creation could not fail during a deploy.\n\nThe honest lesson is that I should have had a test for each uniqueness rule from the start.`,
          [
            `Real commit 57d744a, 18 November 2026`,
            `Cause: UNIQUE dropped in the Drizzle port, 3-hex task codes could collide`,
            `Fix: dedupe first, then create unique indexes`,
            `Lesson: a test per invariant`,
          ],
          `Where does that break?`,
        ),
        open(
          `Is a year with no employer a red flag for us?`,
          `I understand why you would look at it. My answer is that I finished a degree and used the time to build things I can show and verify, rather than leave it blank. If the question is whether I can keep a pace at work, I would point to the dated commit history and the tests.`,
          [
            `Acknowledge the concern; do not argue`,
            `Evidence: dated commits and tests`,
            `[confirm: any freelance or contributions not on the resume]`,
          ],
          `Right. And the limit of that?`,
        ),
      ],
    ),

    chain(
      'irs-education',
      'Education, CGPA and what the degree gave you',
      'warmup',
      `Graduate hiring still starts with education. A 7.5 CGPA will be asked about, and some interviewers use it to test fundamentals.`,
      `State the number with its scale, do not apologise or inflate, and point to evidence of ability beyond the number.`,
      [
        open(
          `Your CGPA is 7.5. What does that mean?`,
          `It is 7.5 on a 10-point scale at Bennett University, a solid but not top mark. The number does not capture the projects and the bugs I found and fixed, and I am happy to be tested on fundamentals right now.`,
          [
            `Facts to fill in: the scale, class rank or division, official conversion`,
            `State the scale; not everyone knows it is out of 10`,
            `No apology and no excuse`,
            `Offer to be tested`,
            `[confirm: the scale, the class rank or division if you have one]`,
          ],
        ),
        open(
          `Which courses did you actually use in your projects?`,
          `Operating systems and networks for the deadlock and the load-balancer work, databases for the Postgres schema and transactions, and algorithms for reasoning about complexity. Distributed systems I used as concepts: at-least-once resume in the research agent, cache coalescing in the oven project.`,
          [
            `Map two or three courses to specific project work`,
            `Examples: pool deadlock = OS concepts, schema = databases`,
            `[confirm: exact course names]`,
          ],
          `What does that look like concretely?`,
        ),
        open(
          `Quick test: what is a deadlock and what are the four conditions?`,
          `A deadlock is when a set of tasks each wait for a resource another holds, so none can proceed. The four Coffman conditions are mutual exclusion, hold and wait, no preemption and circular wait; break any one and it cannot happen. In the oven project, the route held a pooled connection while awaiting the model call, which is hold and wait; the fix released the connection before the slow call.`,
          [
            `Four conditions: mutual exclusion, hold and wait, no preemption, circular wait`,
            `Tie to your real bug: hold and wait`,
            `Break one condition to prevent it`,
          ],
          `Can you show me?`,
        ),
        open(
          `Which part of your degree was the weakest, and what did you do about it?`,
          `Distributed systems, as a subject. The coursework gave me the vocabulary, but I only understood retries, idempotency and at-least-once by breaking my own research agent: I injected failures, watched runs resume from checkpoints and saw which calls repeated. I still have gaps in consensus and replication, which I have studied and never built.`,
          [
            `Facts to fill in: swap in your real weakest subject`,
            `Pick a real weak subject`,
            `Show the action you took, not the regret`,
            `[confirm: pick the real one; do not use the placeholder]`,
          ],
          `Give me the exact case.`,
        ),
      ],
    ),

    chain(
      'irs-skills-languages',
      'Languages line: JavaScript, TypeScript, Python, SQL, Bash',
      'warmup',
      `The skills list is a menu the interviewer orders from. Each item can be asked at the level of definitions. Be ready for a one-line probe on every language.`,
      `For each language, have one thing you wrote, one gotcha and one honest limit. Rank them: Python and TypeScript are strongest, Bash is working knowledge.`,
      [
        open(
          `Which of these five languages are you strongest in, and which would you not trust yourself with?`,
          `Python and TypeScript are the ones I use daily: FastAPI and LangGraph in Python, the Express API and React front end in TypeScript. SQL I write for Postgres through Drizzle and by hand in migrations. JavaScript I know as what TypeScript compiles to. Bash I use for scripts and CI, and I would not call myself an expert: I keep scripts short.`,
          [
            `Rank honestly: Python and TypeScript strongest`,
            `Name what you wrote in each`,
            `Bash: working knowledge, say so`,
            `[confirm: your real ranking]`,
          ],
        ),
        open(
          `TypeScript: what does it actually protect you from, and what does it not?`,
          `It checks types at compile time, so it catches wrong shapes and missing cases before the code runs. It does not check anything at runtime. If an API returns something different from the type, nothing stops it. That is why I validate input at the boundary with Zod in AstriX: the schema is the runtime check and the type is derived from it.\n\nIf pushed: type assertions and any bypass the checker, so I avoid them.`,
          [
            `Compile time only; types are erased`,
            `Validate at the boundary with Zod`,
            `Avoid any and assertions`,
          ],
          `Walk me through the detail.`,
        ),
        open(
          `Python: explain the GIL and why it matters for your FastAPI services.`,
          `The Global Interpreter Lock lets one thread run Python bytecode at a time in standard CPython. So threads do not give CPU parallelism, but they work well for I/O-bound waiting, because the lock is released while waiting. My services mostly wait on LLM and database calls, so async or threads suffice. For CPU-bound work I would use processes. Recent Python releases have an experimental free-threaded build, but I have not used it.`,
          [
            `One thread runs bytecode at a time in CPython`,
            `I/O-bound work is fine with threads or async`,
            `CPU-bound: use processes`,
            `Free-threaded build exists; say you have not used it`,
          ],
          `Let me go one level deeper.`,
        ),
        fill(
          `A SQL reflex check.`,
          `Fill in the clause that keeps only groups with more than one row.`,
          `sql`,
          `SELECT task_code, count(*) FROM tasks GROUP BY task_code ___ count(*) > 1;`,
          [[`HAVING`, `having`]],
          `HAVING filters after grouping and can use aggregates, WHERE filters rows before grouping. This is the same pattern as the dedupe query in the AstriX unique-constraint migration.`,
        ),
        open(
          `Bash: what does set -euo pipefail do, and why would you use it in CI?`,
          `-e exits on the first failing command, -u treats unset variables as errors and -o pipefail makes a pipeline fail if any stage fails, not only the last. Together they stop a script from carrying on after a hidden failure. I would still be careful: -e has surprising rules inside conditionals and subshells, so I check critical commands explicitly.`,
          [
            `e: exit on error; u: unset is an error; pipefail: any stage`,
            `Caveat: set -e has edge cases`,
            `Explicit checks for critical steps`,
          ],
          `I want the mechanism or the number.`,
        ),
      ],
    ),

    chain(
      'irs-skills-backend',
      'Backend line: Node.js, Express, FastAPI and REST',
      'core',
      `Three of these you used for real. Expect fundamentals on the event loop, middleware and async, then REST design.`,
      `Know the event loop, the middleware chain, async behaviour in both stacks and REST semantics. Use AstriX and the oven project as proof.`,
      [
        open(
          `Explain the Node.js event loop and why blocking it is dangerous.`,
          `Node runs your JavaScript on one thread. Asynchronous I/O is handed to the system and callbacks are queued, and the loop picks them up when the stack is free. If one request runs a long synchronous computation, the loop cannot serve anyone else, so all requests stall. The same idea bit me in Python: in the oven project, a blocking call on the async event loop serialised requests, and moving LLM calls off the loop is part of the throughput gain I measured on the synthetic benchmark with a simulated LLM.`,
          [
            `Single thread plus queued callbacks`,
            `Blocking the loop stalls every request`,
            `Same lesson in asyncio: do not block the loop`,
            `Label: throughput from a synthetic benchmark with a simulated LLM`,
          ],
        ),
        open(
          `Describe your Express middleware order in AstriX.`,
          `The app sets up parsing, security headers, CORS and logging first, then routes. Protected routes run an authenticate middleware that checks the JWT, loads the user and checks the session in Redis, then a permission middleware checks the role in the workspace. Controllers validate input with Zod, and services talk to Postgres through Drizzle. An error-handling middleware at the end turns thrown errors into responses. Order matters: a middleware registered after the route never runs for it.`,
          [
            `Order: parse, security, CORS, logging, routes, errors last`,
            `authenticate then permission then controller then service`,
            `Error middleware has four arguments and goes last`,
          ],
          `That is the headline. What is underneath it?`,
        ),
        open(
          `What happens if an async route handler throws in Express?`,
          `It depends on the major version. AstriX uses Express 4 according to its package file, where a rejected promise from an async handler is not caught by the framework: you must catch and pass the error to next, or use a wrapper. Express 5 handles rejected promises from handlers and middleware by forwarding them to the error handler.`,
          [
            `Express 4: async rejection is not forwarded automatically`,
            `Express 5: rejected promises go to the error handler`,
            `Show the wrapper or try/catch you used`,
            `[confirm: the wrapper in your controllers]`,
          ],
          `Okay. What is the evidence?`,
        ),
        mcq(
          `FastAPI behaviour.`,
          `In FastAPI, what happens to a route declared with plain def, not async def?`,
          [
            [`It runs on the event loop and blocks it.`, `Wrong: FastAPI knows it is synchronous and does not run it on the loop.`],
            [`It runs in a thread pool so it does not block the event loop.`, `Correct: sync endpoints are run in a worker thread. Blocking calls inside async def would block the loop.`],
            [`It is rejected at startup.`, `Both styles are supported.`],
          ],
          1,
        ),
        open(
          `Design question: PUT or PATCH to change a task's status, and what status code on success?`,
          `PATCH, because I am changing one field and not replacing the resource; PUT replaces the full representation. Success is 200 with the updated task. My own routes are not clean REST: they use POST .../create and PUT .../update, which put verbs in the URL and use PUT for a partial change. I would change them to POST on the tasks collection, PATCH on /tasks/:id and GET on the collection, with the workspace and project taken from the path or the session, and the permission check before validation.`,
          [
            `PATCH for partial update; PUT for full replace`,
            `PUT is idempotent by definition`,
            `200 with body or 204 without`,
            `[confirm: which verbs your task routes actually use]`,
          ],
          `Where does that break?`,
        ),
      ],
    ),

    chain(
      'irs-db-mongo-pg',
      'MongoDB on the resume, Postgres in the repo',
      'deep',
      `The AstriX bullet's tech line says MongoDB. The repository uses Postgres through Drizzle, with Redis. Interviewers who open GitHub will see it. This is the one gap you can fix tonight.`,
      `Say it first: it started on MongoDB, I migrated it to Postgres, and the resume line is out of date. Fix the resume, the README and docs before the interview.`,
      [
        open(
          `Your resume says AstriX uses MongoDB. I opened the repo and it is Postgres. Explain.`,
          `You are right, and the resume line is stale. AstriX started on MongoDB with Mongoose. Part-way through I migrated the data layer to Postgres through Drizzle, with Redis for sessions, one-time tokens and rate limiting. The commit is called "migrate from Mongoose/MongoDB to Drizzle ORM/Postgres", and there are migration notes from the planning phases. I should have updated the resume tech line, and I am correcting it. The README and some docs still mention Mongo, which I will also fix.`,
          [
            `Admit the stale line in the first sentence`,
            `Evidence: migration commit 3e75712 and the phased migration notes`,
            `Safe wording for the resume: PostgreSQL (Drizzle), Redis`,
            `The README, docs and infra README still say Mongo in places: fix before the interview`,
          ],
        ),
        open(
          `So do you actually know MongoDB, or only the word?`,
          `I used it in the first version of AstriX through Mongoose: schemas, documents, references between collections. I know its strengths: flexible shape, nested documents, and easy start. I would not call myself an expert and have not run it in production.`,
          [
            `Use of Mongoose in the first version is real and checkable`,
            `Do not claim production or aggregation depth unless true`,
            `[confirm: the Mongo features you actually used]`,
          ],
          `Why that way and not another?`,
        ),
        open(
          `Why did you leave MongoDB for Postgres?`,
          `The data is relational: users, workspaces, memberships with roles, projects and tasks. In Postgres I get foreign keys, unique constraints, transactions across tables and joins, and the database enforces consistency instead of my code. Mongo can do much of this, but I was emulating relations by hand. I also used Redis for the data that expires, such as sessions and one-time tokens, which Mongo TTL indexes were handling before.\n\nThe honest cost: I lost constraints in the port, which I fixed later.`,
          [
            `Relational data: foreign keys, uniqueness, multi-table transactions`,
            `Redis for expiring data: sessions, one-time tokens, rate limits`,
            `Admit the cost: lost UNIQUE constraints in the port`,
          ],
          `Right. And the limit of that?`,
        ),
        mcq(
          `Judgement on data stores.`,
          `Which workload would still push you toward MongoDB over Postgres?`,
          [
            [`Strongly relational data with multi-row transactions.`, `That favours Postgres.`],
            [`Large, schema-varied documents read and written as whole units, with little cross-document joining.`, `Correct: a document store fits when the unit of access is the whole document and the shape varies. Postgres JSONB covers part of it.`],
            [`Strict uniqueness across several tables.`, `Relational constraints are what Postgres is for.`],
          ],
          1,
        ),
        open(
          `How would you migrate live data without downtime?`,
          `Expand and contract. Write to both stores or replicate first, backfill the old data, compare, switch reads behind a flag, then stop writing the old one and remove it. AstriX had no real users, so my migration was a cutover, and I should not claim a live zero-downtime migration. What I did do was the dedupe-then-constrain step in the repair migration so the index creation could not fail mid-deploy.`,
          [
            `Expand and contract: dual-write, backfill, compare, switch, remove`,
            `Say yours was a cutover with no live users`,
            `Dedupe before creating unique indexes`,
          ],
          `Can you show me?`,
        ),
      ],
    ),

    chain(
      'irs-ai-assisted',
      'Did AI write AstriX? The Claude trailers in git log',
      'core',
      `The AstriX history has Co-Authored-By Claude trailers on the MongoDB-to-Postgres migration (3e75712), the constraint repair (57d744a) and the infra secrets change (395290c). An interviewer who runs git log will see them. Say it first, then say what you designed, reviewed and verified.`,
      `Own the assistance in the first sentence, name what you decided and checked, and use the missed constraints as the example of what review is for. Do not claim you wrote what the trailers say you did not.`,
      [
        open(
          `I ran git log on AstriX and I see Claude as co-author. Did AI write this project?`,
          `Parts of it, yes. I used Claude Code, and three commits carry the trailer: the MongoDB-to-Postgres migration, the repair of the constraints that port dropped, and the infra secrets change. The architecture, the auth design and the decisions are mine, and I reviewed and ran what it produced. I missed constraints in review on the port, which is why the repair commit exists.`,
          [
            `Facts to fill in: which files and modules you wrote yourself, and how much of the rest was generated`,
            `Admit it in the first sentence; the trailers are public`,
            `Separate designed, reviewed and verified`,
            `Use the missed constraints as evidence that review matters`,
          ],
        ),
        open(
          `What does reviewed mean in practice? Your review missed three constraints.`,
          `I read the diff, ran the tests and ran the migration against a real Postgres. That was not enough, because the generated schema dropped unique constraints on the invite code, the task code and the OAuth identity, and nothing failed. What I do now is list the invariants the old model enforced, write a test for each that inserts a duplicate and expects an error, and only then accept a port.`,
          [
            `Concede that the review missed it, in plain words`,
            `New process: invariant list plus a failing-insert test per rule`,
            `Do not claim the review was thorough`,
          ],
          `Hold on. What did reviewed mean in practice, given what you just said?`,
        ),
        open(
          `Where would you refuse to use an AI assistant?`,
          `I use it for ports, boilerplate, test scaffolding and exploring an unfamiliar API, always with tests. I would not accept its output on security-sensitive design, such as token rotation or permission checks, without reading every line and writing the tests myself. And I would not paste confidential code into it: the Mercor and ChefPulse work is covered by confidentiality, so none of that goes into a tool unless the client allows it.`,
          [
            `Use: ports, boilerplate, test scaffolding, API exploration`,
            `Do not accept unreviewed: auth, permissions, secrets`,
            `Confidentiality: no client code in tools without permission`,
            `[confirm: which AI tools you actually used at Mercor and in Munich, and whether they were allowed]`,
          ],
          `So where is the line? When would you not use it?`,
        ),
        open(
          `Prove you understand the auth code. Explain refresh token rotation in one breath.`,
          `Each refresh token is single use: using it issues a new one and invalidates the old one, and if an old token is presented again the whole session is killed, because that means a copy was stolen. In AstriX the swap is an atomic compare-and-swap in Redis, so two concurrent refreshes cannot both succeed.`,
          [
            `Single use, replace on every refresh`,
            `Reuse of an old token kills the session`,
            `Atomic swap in Redis (Lua compare-and-swap)`,
          ],
          `Fine. Then explain this one without notes.`,
        ),
      ],
    ),

    chain(
      'irs-dynamodb',
      'DynamoDB: listed, but where did you use it',
      'deep',
      `DynamoDB sits in your databases line. In the AstriX repo it appears as the Terraform state lock table and nowhere else. An interviewer will ask for a data model.`,
      `Say it plainly: studied and used as the Terraform lock table, not shipped as an application database. Then show you understand the model.`,
      [
        open(
          `Tell me where you used DynamoDB.`,
          `In practice only as the lock table for Terraform state in AstriX: the backend is an S3 bucket plus a DynamoDB table called terraform-locks. I have not built an application on it. I have studied the data model and I can design with it, but I would not claim production use.`,
          [
            `Real use: Terraform state lock table, in infra/environments/dev/backend.tf`,
            `Not used as an application database`,
            `[confirm: any other real use before you say none]`,
            `Consider moving DynamoDB to a Familiar line on the resume`,
          ],
        ),
        open(
          `Fine. Model a task board in DynamoDB. What are the keys?`,
          `I start from the access patterns, not the entities. Say I need tasks by project and tasks by assignee. A table with a partition key of the project id and a sort key of the task id serves the first. A global secondary index with the assignee as partition key and the due date as sort key serves the second. Each query then reads one partition, with no joins. If I needed cross-entity reads, I would think about putting related items under one key, the single-table approach, but only when the patterns justify it.`,
          [
            `Design from access patterns`,
            `Primary key: partition plus sort key`,
            `GSI for the second access pattern`,
            `No joins; denormalise`,
          ],
          `How do you know that is true?`,
        ),
        open(
          `What is a hot partition and how would you avoid it?`,
          `DynamoDB spreads data and throughput across partitions by the hash of the partition key. If most requests hit one key value, that partition is throttled while others idle. You avoid it with a high-cardinality, evenly used key, or by adding a shard suffix to a hot key and reading across shards. On-demand mode handles bursts but does not remove a single-key hotspot.`,
          [
            `Partition key hash decides placement`,
            `Hot key means throttling on one partition`,
            `Mitigate: high-cardinality key or write sharding`,
          ],
          `Give me the exact case.`,
        ),
        mcq(
          `Consistency.`,
          `What read consistency do you get by default in DynamoDB?`,
          [
            [`Strongly consistent`, `Not by default: strong reads must be requested, cost more and are not available on global secondary indexes.`],
            [`Eventually consistent`, `Correct: the default read can return slightly stale data; you can request a strongly consistent read on the base table.`],
            [`Serializable transactions`, `Transactions are an explicit API, not the default read behaviour.`],
          ],
          1,
        ),
      ],
    ),

    chain(
      'irs-messaging',
      'SQS, SNS and EventBridge: what you shipped and what you studied',
      'deep',
      `Your skills list says Data/Messaging: SQS, SNS, EventBridge. In the AstriX repo the only trace is an SNS topic for CloudWatch alarms. SQS and EventBridge do not appear in the code. Expect the interviewer to ask for a design.`,
      `Say what is true: SNS for alarm notifications, SQS and EventBridge studied. Then explain the three services and when to pick each, without claiming you ran them.`,
      [
        open(
          `Which of SQS, SNS and EventBridge have you actually used?`,
          `SNS, in a small way: AstriX has CloudWatch alarms for ECS CPU and memory and ALB errors that publish to one SNS topic with an email subscription. SQS and EventBridge I have studied and designed with, but not shipped. I can explain them and where each fits.`,
          [
            `Real: SNS topic for CloudWatch alarms, in the infra Terraform`,
            `SQS and EventBridge: studied, not in the repo`,
            `[confirm: any hands-on lab]`,
            `Option: move these to a Familiar line on the resume`,
          ],
        ),
        open(
          `Explain SQS, SNS and EventBridge to me in one answer.`,
          `SQS is a queue: producers send messages, a consumer pulls and deletes them, so it decouples producer and consumer and absorbs bursts. SNS is publish-subscribe: one message to a topic is pushed to many subscribers, such as SQS queues, Lambda functions, email or HTTP. EventBridge is an event bus with rules: events from AWS services or my apps are matched by pattern and routed to targets, and it adds scheduling and schema features.\n\nA common combination is SNS fanning out to several SQS queues, so each consumer has its own buffer and retries.`,
          [
            `SQS: pull-based queue; SNS: push pub/sub; EventBridge: rule-based routing`,
            `SNS to SQS fan-out`,
            `Pick by pattern: buffer, broadcast or route`,
          ],
          `Be specific for me.`,
        ),
        open(
          `A consumer reads a message from SQS and crashes halfway. What happens, and what does your code need to do about it?`,
          `With a standard queue, a received message becomes invisible for the visibility timeout, which defaults to 30 seconds. If the consumer does not delete it in that window, it reappears and is processed again. So delivery is at least once and my handler must be idempotent: for example key the effect by message id so the second run is a no-op. I would also set a dead-letter queue after a maximum receive count so a poison message does not loop forever.\n\nThe same thinking is in my research agent: a resumed node can repeat a call, so any side effect would need an idempotency key.`,
          [
            `Visibility timeout, default 30 s; reappears if not deleted`,
            `At-least-once, so idempotent handlers`,
            `Dead-letter queue after a max receive count`,
            `Tie back to the at-least-once resume in the research agent`,
          ],
          `Let me go one level deeper.`,
        ),
        word(
          `And the poison message that fails every time?`,
          `What is the name of the queue you attach to SQS so a message that keeps failing is moved aside after a maximum number of receives?`,
          [`dead-letter queue`, `dead letter queue`, `dlq`, `dead-letter`],
          `A dead-letter queue, attached through a redrive policy with a maxReceiveCount, holds messages that were received too many times without being deleted, so one poison message does not block or loop forever.`,
        ),
        open(
          `Would you add a queue to AstriX? Where?`,
          `Where work is slow or can fail independently of the request, such as sending email: today the email call is awaited in the request path. I would put a message on SQS, have a small worker send it, add retries and a dead-letter queue, and keep the request fast. I would not add a queue for the core task CRUD, because that adds complexity without a need. This is a design, not something I have built.`,
          [
            `Candidate: email and other slow side effects`,
            `Retries and DLQ in the worker`,
            `Say it is a design, not a build`,
          ],
          `I want the mechanism or the number.`,
        ),
      ],
    ),

    chain(
      'irs-distributed',
      'Distributed systems, microservices and event-driven: what the projects really are',
      'deep',
      `Your System Design line says Distributed Systems, Microservices, Event-Driven Architecture. AstriX is a monolithic API. The research agent is one service. ChefPulse is one service with a cache and fallbacks. An interviewer will ask which of these is real.`,
      `Claim the distributed-systems ideas you handled (retries, idempotency, caches, failover, checkpoints) and say plainly that you have not run microservices or event-driven systems in production.`,
      [
        open(
          `Which of your projects is a microservices architecture?`,
          `None of them, honestly. AstriX is a single Express API with a layered structure, and the research agent and the oven predictor are each one service. I have studied microservices and I know the trade-offs, but I would not claim I built one. What I did handle are distributed-systems problems inside single services: retries, caches, failover and resuming from checkpoints.`,
          [
            `Say none, then pivot to what you did handle`,
            `Consider rewording the skills line: Distributed systems concepts`,
            `[confirm: any multi-service work you did at DPS or Mercor]`,
          ],
        ),
        open(
          `So what distributed-systems problems did you actually deal with?`,
          `Four. Retries and layered failure handling: in the research agent, selective retries took run success from 16.2% to 97.7% under 10% injected failures, simulated. Caching and coalescing: the oven predictor used a Redis plus in-process cache with request coalescing, measured on a synthetic benchmark. Failover and circuit breaking: tiered failover in the oven agent. And checkpoint and resume: 886 of 886 injected crashes resumed, simulated, with at-least-once behaviour inside a node.`,
          [
            `Label every number: simulated or synthetic`,
            `Four themes: retries, caching and coalescing, failover with breaker, checkpoint resume`,
            `These are single-service resilience patterns`,
          ],
          `Stay on that for a moment.`,
        ),
        open(
          `What does at-least-once mean, and why does it force a design decision?`,
          `The system may deliver or execute an operation more than once but never loses it. So the operation has to be idempotent or guarded by an idempotency key. In my research agent, LangGraph restarts a failed node from the top, so a model call that finished before the crash is repeated. It is harmless there because the tools are read-only search and pure model calls. If a tool sent an email, I would key it by thread id and step.`,
          [
            `At-least-once: no loss, possible duplicates`,
            `Idempotency or a key per effect`,
            `Your example: node re-execution on resume`,
          ],
          `Okay. What is the evidence?`,
        ),
        mcq(
          `CAP and consistency.`,
          `During a network partition, a system that keeps accepting writes on both sides and reconciles later is choosing which of CAP?`,
          [
            [`Consistency over availability`, `That would refuse writes on one side.`],
            [`Availability over consistency`, `Correct: it stays available and accepts divergence, reconciled afterwards. Partition tolerance is not optional in a network.`],
            [`Neither; CAP does not apply`, `CAP applies exactly when a partition happens.`],
          ],
          1,
        ),
        open(
          `Would you split AstriX into microservices?`,
          `No. It is one small team's codebase with one data model, and the boundaries are not stable enough to pay the cost of network calls, separate deployments and distributed transactions. I would keep a modular monolith and split only if a part has different scaling, deployment cadence or ownership. The first candidate would be anything slow and independent, like email sending.`,
          [
            `Monolith first: small team, one data model`,
            `Split criteria: scaling, cadence, ownership`,
            `Cost: network failure, deployment, transactions`,
          ],
          `Where does that break?`,
        ),
      ],
    ),

    chain(
      'irs-886-tautology',
      'Why 886 of 886 is partly a tautology',
      'deep',
      `The resume says 886 of 886 injected crashes resumed from checkpoints, saving about 67% of LLM calls, simulated over 1,000 seeded runs. The perfect score invites the obvious attack: you built the crash and the saver.`,
      `Say it before they do: the crashes were injected into simulated runs with an in-process saver, so it tests the resume logic and the saving, not a real process kill.`,
      [
        open(
          `886 of 886 crashes resumed. That is suspiciously perfect, is it not?`,
          `It is partly a tautology and I say so. The crashes were injected into simulated runs with an in-process saver, so the checkpoint sits in the same memory as the crash; it is not a real process kill. What it does show is that the graph's resume logic and state merging work from a crash at any superstep, and that a resumed run repeats about a third of a full run's calls, 32.9 percent in the simulated runs, which is the 67 percent saving against restarting.`,
          [
            `Concede the tautology: injected crash plus in-process saver`,
            `What it does show: resume logic and reducers survive a crash at any superstep`,
            `32.9% of calls repeated, so about 67.1% saved, in simulation`,
            `[confirm: whether a real kill-and-restart test has run green against Postgres in CI]`,
          ],
        ),
        open(
          `So what would a real test look like?`,
          `Start the service against a Postgres checkpointer, start a run, kill the process with SIGKILL mid-run, start a new process, and resume with the same thread id. Assert that the final report matches an uninterrupted run and count how many model calls repeated. The repo has restart tests against real SQLite and Postgres; I would run the kill test in CI and report the repeated-call count from real runs.`,
          [
            `kill -9 mid-run, new process, same thread_id, resume`,
            `Assert the same final state and count repeated calls`,
            `[confirm: whether the Postgres CI job has ever run green]`,
          ],
          `Okay. What would the real version of that test be?`,
        ),
        open(
          `What is a checkpointer, in one sentence?`,
          `It saves a snapshot of the graph state after every superstep, keyed by a thread id, so a run can be resumed or inspected later by passing the same thread id.`,
          [
            `Snapshot per superstep, keyed by thread_id`,
            `Resume or inspect by reusing the thread_id`,
          ],
          `Back to basics for a second.`,
        ),
      ],
    ),

    chain(
      'irs-infra-docker-tf',
      'Docker and Terraform: the infrastructure line',
      'core',
      `Docker is in Mercor and all three projects. Terraform is AstriX. Expect definitions, then a specific Dockerfile or module you wrote.`,
      `Docker: image versus container, layers and reproducibility. Terraform: state, plan versus apply and modules. Use the Mercor baseline and the AstriX modules as evidence.`,
      [
        open(
          `Why did you package each restored library in Docker?`,
          `So the result reproduces on a clean machine. A pinned set of packages on my laptop proves nothing; a Dockerfile that builds the environment from the base image up, with pinned Python, pinned packages and a recorded test command, lets someone else get the same test results. It also lets me record the failures that remain, since they are measured against the same baseline.\n\nI would note that Docker pins userland, not the CPU, so numeric differences can still come from the architecture.`,
          [
            `Reproducibility on a clean machine`,
            `Pinned base, Python and packages`,
            `Limit: the CPU architecture is not pinned`,
          ],
        ),
        open(
          `What is the difference between an image and a container?`,
          `An image is a read-only, layered filesystem plus metadata, built from a Dockerfile. A container is a running instance of an image, with its own writable layer and isolated processes, using the host kernel. Layers are cached, so putting rarely changing steps first, such as installing dependencies, speeds rebuilds.`,
          [
            `Image: read-only layers; container: running instance`,
            `Shares the host kernel, not a VM`,
            `Layer caching order matters`,
          ],
          `Okay, but how does that work in practice?`,
        ),
        open(
          `Explain Terraform state and why you keep it in S3 with a lock.`,
          `State is Terraform's record of which real resources map to which configuration. Without it, Terraform cannot plan changes. Keeping it in S3 gives a shared, durable copy, and a lock stops two applies from writing at once. AstriX uses an S3 bucket with a DynamoDB table for locking. Newer Terraform versions can lock with a lockfile in S3 and treat the DynamoDB table as deprecated, so for a new setup I would use the lockfile.`,
          [
            `State maps config to real resources`,
            `Remote state plus lock prevents concurrent applies`,
            `Native S3 lockfile exists in newer versions; check the version`,
          ],
          `Right. And the limit of that?`,
        ),
        fill(
          `Fill in the locking line from the backend.`,
          `Complete the backend block so state is locked through the DynamoDB table AstriX uses.`,
          `hcl`,
          `terraform {\n  backend "s3" {\n    bucket         = "state-bucket"\n    key            = "dev/terraform.tfstate"\n    region         = "eu-central-1"\n    dynamodb_table = "___"\n  }\n}`,
          [[`terraform-locks`]],
          `The AstriX infra README names the table terraform-locks. The bucket, key and region here are placeholders, not the real values.`,
        ),
        open(
          `Why modules, and what did your modules separate?`,
          `Modules let me reuse and test one concern at a time with a clear input and output interface. In AstriX the modules cover networking, security groups, IAM, the load balancer, ECS, ECR, CloudFront and S3, with the dev environment composing them. The trade-off is indirection: a small change can span a module and its caller, and shared modules need versioning if more than one environment uses them.`,
          [
            `One concern per module: networking, security, IAM, ALB, ECS, CloudFront, S3`,
            `Environment composes modules`,
            `Cost: indirection and versioning`,
            `[confirm: module names from the infra directory]`,
          ],
          `Can you show me?`,
        ),
      ],
    ),

    chain(
      'irs-infra-aws',
      'AWS line: Lambda, ECS, S3, VPC, CloudFront',
      'core',
      `ECS, S3, VPC and CloudFront are in AstriX. Lambda is not: the Terraform has Lambda variables, a security group and an IAM role output, but no function. Expect each service defined and one trade-off per service.`,
      `Four are used; Lambda is scaffolding in the Terraform and studied. Know the sharp edges: Fargate networking, public versus private subnets, OAC for S3, and Lambda limits.`,
      [
        open(
          `Draw me the AstriX deployment and say why each piece is there.`,
          `CloudFront serves the React app from a private S3 bucket. The API runs as containers on ECS Fargate in a VPC behind an Application Load Balancer, and CloudFront or the ALB is the entry point. Images are in ECR, secrets come from SSM and Terraform builds all of it. Fargate means I do not manage servers; the ALB spreads traffic over tasks and checks health.\n\nIt is a single environment named dev, so de facto production, and I do not claim real traffic.`,
          [
            `S3 plus CloudFront for the SPA; ALB plus Fargate for the API`,
            `ECR, SSM, Terraform`,
            `One environment named dev; no traffic claim`,
          ],
        ),
        open(
          `What is in a VPC, and which of your subnets are public?`,
          `A VPC is my private network in AWS, split into subnets. A public subnet has a route to an internet gateway; a private subnet reaches the internet only through a NAT gateway. In AstriX the ALB sits in public subnets, the ECS tasks run in private subnets with no public IP, and one shared NAT gateway gives them outbound access. That saves money but means an outage in that NAT's availability zone cuts outbound traffic for both zones. Security groups are stateful firewalls on resources; network ACLs are stateless and on subnets.`,
          [
            `Public: route to an internet gateway; private: NAT or none`,
            `Security groups stateful; NACLs stateless`,
            `Verified in the repo: private subnets, assign_public_ip false, one shared NAT gateway by default.`,
          ],
          `Let me push on that.`,
        ),
        open(
          `How does CloudFront read a private S3 bucket?`,
          `With origin access control. The bucket blocks public access and its policy allows only the CloudFront distribution to read, so objects are reachable only through the CDN, which also gives edge caching and HTTPS. In the deploy workflow, hashed assets are synced with a one-year immutable cache header, index.html with no-cache, and then CloudFront is invalidated for all paths.`,
          [
            `Origin access control, bucket stays private`,
            `Edge caching and HTTPS`,
            `Invalidations or hashed file names`,
          ],
          `Give me the exact case.`,
        ),
        mcq(
          `Lambda limits.`,
          `What is the maximum run time of one AWS Lambda invocation?`,
          [
            [`5 minutes`, `That was the old limit; it has been longer for years.`],
            [`15 minutes`, `Correct: the maximum timeout is 15 minutes, which is why long jobs need another design.`],
            [`60 minutes`, `Lambda does not run that long.`],
          ],
          1,
        ),
        open(
          `You list Lambda. Where did you use it?`,
          `Honestly nowhere in a running system. The AstriX Terraform has variables and a security group and role for Lambda, a place to add it, but no function is deployed. I know the model: event-triggered functions with a max 15 minutes, cold starts, memory-linked CPU and a per-region concurrency limit. I would use it for small event-driven pieces like the email worker, not for the main API.`,
          [
            `Terraform scaffolding only; no function`,
            `Know cold starts, 15 minute limit, concurrency`,
            `[confirm: any real Lambda; otherwise say studied]`,
            `Fargate is the honest compute claim`,
          ],
          `Let me go one level deeper.`,
        ),
      ],
    ),

    chain(
      'irs-gha-ci',
      'GitHub Actions and CI',
      'core',
      `GitHub Actions appears in all three projects. Expect a workflow walk-through, security of deploy credentials and what your gates really check.`,
      `Know the pipeline order, OIDC versus long-lived keys, and what each gate does and does not prove.`,
      [
        open(
          `Walk me through the AstriX pipeline.`,
          `On a push, workflows run tests and checks. The deploy workflows build the Docker image, scan it, push it to ECR and update the ECS service, with a step that waits for the service to become stable. The deploy gates on tests passing and runs the database migrations. Credentials come from OIDC to an AWS role, not stored keys.\n\nI also know a weakness: the stable wait can pass after an automatic rollback, and the rollback workflow did not point the service at the earlier revision. Those are in my notes as things to fix.`,
          [
            `Test, build, scan, push, deploy, wait`,
            `OIDC to an AWS role, no stored keys`,
            `Known gaps: stable wait passes after rollback; rollback workflow incomplete`,
          ],
        ),
        fill(
          `Fill in the permission that makes OIDC work.`,
          `Complete the workflow permissions needed to request an OIDC token.`,
          `yaml`,
          `permissions:\n  id-token: ___\n  contents: read`,
          [[`write`]],
          `id-token: write lets the job request an OIDC token from GitHub, which AWS exchanges for temporary credentials through a role trust policy. contents: read is the least privilege for checking out code.`,
        ),
        open(
          `Why is OIDC better than an AWS access key in a GitHub secret?`,
          `A stored key is long-lived: if it leaks it works until someone rotates it. With OIDC, GitHub issues a short-lived token for each job, and AWS trusts it only for the repository, branch or environment named in the role's trust policy. So there is nothing to leak at rest and the permission is scoped. The risk to watch is a trust policy that is too broad, such as any branch of the repository.`,
          [
            `Short-lived and scoped vs long-lived`,
            `Trust policy conditions on the subject`,
            `Overly broad subject is the risk`,
          ],
          `Say more about the how.`,
        ),
        open(
          `Your Deep Research Agent has CI gates. What do they catch, and what do they not?`,
          `They run the tests, a type check with mypy and a Docker build, so they catch regressions, type errors and broken images. 117 tests at 92% line coverage is what the gate sees. They do not catch bad model behaviour, prompt injection or quality with a real model, because the tests use fake providers; a live-key evaluation is a separate thing I have not run yet.`,
          [
            `Gates: tests, mypy, Docker build`,
            `Coverage is line coverage unless you say otherwise`,
            `Does not prove live model quality`,
            `[confirm: re-run the numbers before the interview]`,
          ],
          `I want the mechanism or the number.`,
        ),
        open(
          `What does a green check mean in your pipeline, and what should it mean?`,
          `Today it means the tests passed and ECS says the service is stable. It should mean the artifact I built is the one answering requests, and a few real endpoints work. I would add a smoke test, a version check against the commit SHA and alarms over a short bake window, and make rollback something I have actually rehearsed.`,
          [
            `Green is weaker than it looks`,
            `Add smoke test, version check, alarms`,
            `Rehearse the rollback`,
          ],
          `Okay. What is the evidence?`,
        ),
      ],
    ),

    chain(
      'irs-practices',
      'Full SDLC, testing, code review and Agile',
      'core',
      `The Practices line is generic, which is why interviewers press on it. They want evidence: a test you wrote first, a review you gave or got, and how you worked with others.`,
      `Make each practice a specific story. Say how the projects were built, so your review and Agile evidence comes from the two roles. [confirm: what review you actually received.]`,
      [
        open(
          `What does Full SDLC mean for you, concretely?`,
          `Requirements, design, build, test, deploy and operate, and I touched each on some project. At the oven programme I interviewed chefs for requirements. In AstriX I designed the schema and API, wrote tests, deployed with Terraform and GitHub Actions and added health checks and metrics. The part I have least of is operating a live service with users.`,
          [
            `Name one activity per phase`,
            `Weakest phase: operating a live service`,
            `Do not equate SDLC with a diagram`,
          ],
        ),
        open(
          `You say test-first. Show me one bug you did that way.`,
          `The duration parser in the oven project. Two recipes had a phase with 00:00:20, and the old parser ignored seconds and returned zero minutes. I wrote tests first: 00:00:20 must give one minute, 00:01:40 two and 00:20:00 twenty. They failed for the right reason, then I changed the parser to round seconds and never let a non-zero duration become zero. The same approach found the pool deadlock: a pool of two and twelve concurrent requests as a failing test.`,
          [
            `Failing test first, for the right reason`,
            `Cases: 00:00:20 to 1, 00:01:40 to 2, 00:20:00 to 20`,
            `Pool deadlock: pool_size=2, 12 requests`,
          ],
          `Hold on, I want to test that claim.`,
        ),
        open(
          `Unit versus integration tests: give me one of each from your work.`,
          `Unit: the duration parser, or an agent test with a scripted fake provider so the output is deterministic. Integration: AstriX uses testcontainers against a real Postgres, so the schema, constraints and queries are exercised for real, and the research agent has tests that restart against real SQLite and Postgres checkpointers. The rule I follow is to test logic as units and to test boundaries with real infrastructure.`,
          [
            `Unit: parser, agent with fake provider`,
            `Integration: testcontainers Postgres, checkpointer restarts`,
            `Mock at the edge, not the thing under test`,
          ],
          `Where does that break?`,
        ),
        mcq(
          `Coverage judgement.`,
          `ChefPulse has 59 tests at about 73% line coverage. What does that number tell you?`,
          [
            [`73% of behaviours are correct.`, `No: coverage says lines ran, not that assertions were meaningful or behaviour is right.`],
            [`About 73% of lines were executed by tests, including evaluation code; it says nothing about branches or assertion quality.`, `Correct: the oven project reports 72.8% line coverage and says so.`],
            [`The remaining 27% are bugs.`, `Not necessarily; untested is not the same as buggy.`],
          ],
          1,
        ),
        open(
          `Tell me about a code review that changed your mind.`,
          `My projects were my own, so I do not have a long team review history. What I do is read my own diff before every commit, write the plan before building, and ask for review on risky parts such as auth and migrations. What I want from a reviewer is someone who challenges assumptions, for example a test that only passes because it mirrors the code's own bug.`,
          [
            `Facts to fill in: a real review you received at Mercor or Munich`,
            `Use a real review; do not invent one`,
            `Say who reviewed the projects`,
            `What you value in review`,
            `[confirm: a real story]`,
          ],
          `Right. And the limit of that?`,
        ),
      ],
    ),

    chain(
      'irs-cert-saa',
      'AWS Solutions Architect Associate: what it covers and what it proves',
      'core',
      `The certification line starts with AWS Solutions Architect Associate. An interviewer will ask what is on the exam, how it showed up in your work and what it proves.`,
      `Know the four exam domains and one design decision from each. The cert shows breadth of AWS knowledge, not hands-on production experience. [confirm: date passed, and the validation on Credly or the certificate.]`,
      [
        open(
          `What does the Solutions Architect Associate exam cover?`,
          `Four domains: design secure architectures, design resilient architectures, design high-performing architectures and design cost-optimised architectures. Security and resilience carry about 30 and 26 percent of the weight, performance about 24 and cost about 20. It is scenario-based: given requirements, choose the best architecture.`,
          [
            `Four domains: secure, resilient, high-performing, cost-optimised`,
            `Weights about 30, 26, 24, 20 percent: confirm with the official exam guide`,
            `Scenario-based multiple choice`,
            `[confirm: exam version and pass date; certificates are valid for 3 years]`,
          ],
        ),
        open(
          `Give me one decision from each domain that you applied in AstriX.`,
          `Secure: private S3 behind CloudFront, secrets in SSM and OIDC for deploys. Resilient: two Fargate tasks behind an ALB with health checks. High-performing: CloudFront caching for the front end. Cost: I know the cost lever, which is NAT gateways and always-on tasks, and I have not optimised it in AstriX. I would be careful to say these are design choices, not outcomes measured on real traffic.`,
          [
            `Secure: private bucket, SSM, OIDC`,
            `Resilient: two tasks across the ALB`,
            `Performance: CloudFront`,
            `Cost: name the lever honestly`,
          ],
          `And if that fails?`,
        ),
        open(
          `Multi-AZ versus multi-region: when do you need each?`,
          `Multi-AZ protects from the loss of one data centre in a region and is the default for high availability: tasks and databases spread across availability zones. Multi-region protects from a regional failure or serves users with lower latency, but costs more and brings data replication and consistency problems. For most applications multi-AZ is enough, and multi-region needs a stated recovery objective that justifies it. AstriX is one region.`,
          [
            `Multi-AZ: default HA inside a region`,
            `Multi-region: regional failure or latency; costs more`,
            `Tie to RTO and RPO`,
          ],
          `Can you show me?`,
        ),
        mcq(
          `Exam-style.`,
          `A web tier needs to stay online if an availability zone fails and must not be reachable directly from the internet. What is the best design?`,
          [
            [`One large instance in a public subnet.`, `A single AZ and publicly reachable: fails both requirements.`],
            [`Instances in private subnets across two AZs behind a load balancer in public subnets.`, `Correct: multi-AZ for resilience, private tasks, with the load balancer as the only entry point.`],
            [`Instances in a public subnet with a security group open to all.`, `Reachable from everywhere, and not resilient by itself.`],
          ],
          1,
        ),
        open(
          `Does the certificate make you able to run production AWS?`,
          `No, and I would not say it does. It shows I know the services and the trade-offs well enough to choose between them under constraints. Production skill is operating, debugging and paying the bill, and I have only done part of that in one environment. What the cert gives me is vocabulary and a map of the options, so I can learn the real system quickly.`,
          [
            `Cert is breadth, not operating experience`,
            `Offer what it does give: vocabulary, a map`,
            `Do not oversell`,
          ],
          `Give me the exact case.`,
        ),
      ],
    ),

    chain(
      'irs-cert-cb',
      'AWS Community Builders: what it is and how to frame it',
      'core',
      `The resume line was cut off at Builde and sits under Certifications. AWS Community Builders is a recognition programme, not a certification, so the placement can mislead. [confirm: your cohort year.]`,
      `Say what it is: an application-based community programme for people who share AWS knowledge. Move it out of Certifications on the resume, and be ready to name your contributions.`,
      [
        open(
          `What is AWS Community Builders?`,
          `It is a programme by AWS for people who build on AWS and share what they learn through blogs, talks or open source. You apply, and accepted members get a year of support such as credits and access to AWS staff and other builders. It is not a certification and not a job. I list it because it is evidence I was sharing technical content, not as a credential.`,
          [
            `Application-based community programme, not a certification`,
            `Evidence of sharing technical content`,
            `[confirm: cohort year, contribution links]`,
            `Move to a Community line on the resume`,
          ],
        ),
        open(
          `What did you contribute to be accepted?`,
          `I would rather show you than list it: I can open the two pieces I am proudest of from that programme and walk you through what each one explains and what I got wrong the first time. I can also send the links after this call.`,
          [
            `Facts to fill in: two real links to your Community Builders content`,
            `Have links ready`,
            `[confirm: the real contribution list]`,
            `Never invent a talk or a post`,
          ],
          `What does that look like concretely?`,
        ),
        open(
          `Why is it under Certifications on your resume then?`,
          `Because I grouped AWS items together, and that was imprecise. The line should read as a community programme. I am moving it to a separate line so it does not look like a second exam.`,
          [
            `Own the grouping in one sentence`,
            `Fix the resume`,
            `Do not argue that it counts as a certification`,
          ],
          `Let me go one level deeper.`,
        ),
        open(
          `What is the most useful thing you learned from it?`,
          `Explaining a service in public made me write down its failure behaviour, and that is where I found gaps: things I thought I knew, such as what happens to a message when a consumer crashes, I could not state precisely until I had to write it. I now write the failure case down for everything I build.`,
          [
            `Facts to fill in: a concrete example from your own content`,
            `Concrete example over generic benefit`,
            `[confirm: a real lesson from your own content]`,
            `Link it to how you learn`,
          ],
          `I want the mechanism or the number.`,
        ),
      ],
    ),

    chain(
      'irs-numbers',
      'Every number on the resume and its label',
      'deep',
      `The resume has many percentages. ChefPulse numbers come from a synthetic benchmark with a simulated LLM. Deep Research numbers are simulated. The ChefPulse bullets do not carry the label on the page. An interviewer will pull on each one.`,
      `Say the label in the same sentence every time: synthetic benchmark, simulated LLM, simulated runs. Fix the resume to say it too. Label every number.`,
      [
        open(
          `Your resume says 5.7% to 0% gross errors. Is that production?`,
          `No. It is from a synthetic benchmark of 2,000 loads with a simulated LLM, a harness I built to compare designs. In that setting, the old design had 5.7% gross errors and the new one had none. It shows the verifying agent catches the error classes I modelled. It does not say how the real model behaves, and the benchmark data is generated from my assumptions. I would have the resume say synthetic, and I will fix that.`,
          [
            `Say synthetic and simulated in the same sentence`,
            `Gross errors: 5.7% to 0% on a 2,000-load benchmark`,
            `What it proves: the design catches the modelled errors`,
            `Fix the resume line to carry the label`,
          ],
        ),
        open(
          `What is 78.5% to 99.1%? In tolerance of what?`,
          `On the same synthetic benchmark a prediction counts as in tolerance if the temperature is within 10 degrees C of the target, the duration within 15 percent and the fan within one step. The old design scored 78.5% and the agent 99.1%. The target comes from a rule I used to generate the data, so a regressor learns it easily; the regressor alone also scores 99.1% on this set. So it shows the architecture works on that data, not that real recipes will do equally well.`,
          [
            `In tolerance of the generated target`,
            `Shared generation rule makes learning easy`,
            `Does not transfer automatically to real recipes`,
            `Tolerance thresholds, 10 C, 15% on duration and one fan step, are definitions the author chose (claims register)`,
          ],
          `Walk me through the detail.`,
        ),
        open(
          `And 99% versus 61% under 3x faults?`,
          `On the simulated LLM, I multiplied the injected fault probabilities by three. The older design fell to about 61% in tolerance and the verifying design held 99%. It shows graceful degradation under the faults I modelled. It says nothing about the real provider's failure modes, which may differ in type and correlation.`,
          [
            `Fault sweep: multiples of simulated fault probabilities`,
            `Old about 61%, new about 99%, simulated`,
            `Limit: modelled faults only`,
          ],
          `Okay. What is the evidence?`,
        ),
        mcq(
          `Which sentence is safe to say aloud?`,
          `Pick the sentence about the Deep Research Agent that you can defend.`,
          [
            [`It resumed 886 of 886 crashes in production.`, `False: the crashes were injected in simulated runs, not production.`],
            [`In 1,000 seeded simulated runs, 886 of 886 injected crashes resumed from checkpoints, saving about 67% of LLM calls versus restarting.`, `Correct: it carries the simulated label and the denominator.`],
            [`It is 97.7% reliable.`, `Missing the context: 97.7% run success is under 10% injected provider failures in simulation.`],
          ],
          1,
        ),
      ],
    ),

    chain(
      'irs-claims-audit',
      'Count your own claims: 40 endpoints, 3 roles, 59 and 117 tests',
      'core',
      `An interviewer can ask you to open the repo and count. These claims were checked against the sources, and one needed a clarification.`,
      `Quote the numbers you have verified, with their definition. If a count depends on what you include, say what you included.`,
      [
        open(
          `You say 40 REST endpoints. How did you count?`,
          `I counted the route registrations in the six route files: 14 in auth, 11 in workspaces, 6 in projects, 5 in tasks, 3 in users and 1 for members, which is 40. Health and metrics are separate routes registered on the app, so including them it would be 42. I count business endpoints, and I would say the definition if asked.`,
          [
            `Route files: auth 14, workspace 11, project 6, task 5, user 3, member 1 = 40`,
            `/health and /metrics are on the app: 42 in total`,
            `Say what you counted`,
          ],
        ),
        open(
          `And three roles?`,
          `Owner, admin and member. They are stored on the workspace membership, each mapped to a static list of permissions, and a middleware checks the permission for the route. The roles are per workspace, so the same user can be an owner in one workspace and a member in another.`,
          [
            `OWNER, ADMIN, MEMBER`,
            `Role is per membership, not per user`,
            `Static role-to-permission map`,
          ],
          `That is the headline. What is underneath it?`,
        ),
        open(
          `59 tests at 73% for ChefPulse. What kind of coverage is that?`,
          `59 tests and 72.8% line coverage, rounded to 73% on the resume. It is line coverage, not branch coverage, and it includes the evaluation code. The real providers are only tested with fakes, so a real-key path is untested.`,
          [
            `72.8% line coverage rounded to 73%`,
            `Not branch coverage; includes evaluation code`,
            `Real provider paths untested live`,
            `[confirm: re-run before quoting]`,
          ],
          `Where does that break?`,
        ),
        mcq(
          `Which phrase on a resume is the most defensible?`,
          `Pick the best description of AstriX's authentication.`,
          [
            [`Dual-token JWT with refresh rotation, server-side session revocation and reuse detection.`, `Correct: the code rotates refresh tokens, stores sessions in Redis and kills the session on a reused token.`],
            [`Zero-trust enterprise authentication.`, `An unsupported buzzword.`],
            [`Unbreakable authentication.`, `No design is unbreakable, and the notes list known gaps such as no absolute session cap.`],
          ],
          0,
        ),
        open(
          `What is one claim on your resume you could not defend today?`,
          `The MongoDB tech line on AstriX, which I have corrected, and the ChefPulse bullets that lack the word synthetic. Both are presentation errors, not false results. I am also not certain a certificate or cohort detail is exactly right until I check. That is why I label things and check numbers.`,
          [
            `Volunteer the real ones: MongoDB line, missing synthetic label`,
            `Show you audited the resume`,
            `[confirm: any other claim you cannot defend]`,
          ],
          `Right. And the limit of that?`,
        ),
      ],
    ),

    chain(
      'irs-dbg-npint',
      'Debug: the NumPy alias that vanished',
      'core',
      `You said the failures were root-caused. The interviewer picks the most famous one and hands you a traceback. Source: your Mercor notes and NumPy release history.`,
      `Read the traceback, date the code by the removed alias, then choose between pinning the era or editing the code. For a baseline, pin.`,
      [
        open(
          `A test fails with "module numpy has no attribute int". What is going on?`,
          `The code uses np.int, an alias for the built-in int. It was deprecated in NumPy 1.20 and removed in 1.24, so the code predates 1.24 and the environment has a newer NumPy. That tells me when the code was written. For a baseline I would pin NumPy to an era-matching version below 1.24 and pin a Python version that still supports it. For a maintained code change, I would replace np.int with int or an explicit width like np.int64.`,
          [
            `np.int, np.float, np.bool: deprecated in 1.20, removed in 1.24`,
            `The error dates the code`,
            `Pin the era for a baseline; edit the code for a maintained change`,
          ],
        ),
        bug(
          `Find the line.`,
          `Which line breaks on NumPy 1.24 or later?`,
          `python`,
          `import numpy as np\n\ndef make_mask(n):\n    return np.zeros(n, dtype=np.int)`,
          `Reconstruction of the kind of line you hit, not copied from a specific library`,
          [4],
          `np.int was an alias for the built-in int and was removed in NumPy 1.24. Use int or an explicit width such as np.int64. np.int_ remains a different name for the platform integer type.`,
          `import numpy as np\n\ndef make_mask(n):\n    return np.zeros(n, dtype=int)`,
        ),
        open(
          `Why not just edit the code?`,
          `Because the goal of a baseline is to measure the code as it was, so editing it changes what I measure. If I edit the code, a passing test no longer tells me about the original. I pin the environment and record what still fails. Editing is the right call when I am maintaining or upgrading a library, and then I do it deliberately with a changelog. In a pinned baseline, my change is the dependency set, not the source.`,
          [
            `Baseline: change the environment, not the code`,
            `Edits are for maintenance with a deliberate review`,
            `Record residual failures as known issues`,
          ],
          `Why that way and not another?`,
        ),
        mcq(
          `Which pin is plausible?`,
          `The traceback shows np.int. Which NumPy pin is the best first guess?`,
          [
            [`numpy>=1.24`, `That is where the alias was removed, so it would still fail.`],
            [`numpy<1.24, together with a Python version that supports it`, `Correct: an older NumPy also constrains the Python version, so the two pins go together.`],
            [`Any newest version`, `That reproduces the failure.`],
          ],
          1,
        ),
        open(
          `How do you know the 90-95% coverage you reached is not just hiding failures?`,
          `By documenting the rest. Each remaining failure is recorded with its cause and symptom as a known issue, so the baseline is explicit about what it cannot cover. The 90-95% is coverage of the repository's existing suite in that pinned environment. It says the environment lets the suite reach the code, not that the repo has no bugs.`,
          [
            `Residual failures are listed as known issues`,
            `90-95% is coverage of the existing suite, in a pinned environment`,
            `[confirm: how you tracked the denominator]`,
          ],
          `Can you show me?`,
        ),
      ],
    ),

    chain(
      'irs-dbg-unique',
      'Debug: the unique constraints the migration lost',
      'deep',
      `Your own AstriX commit message says the Drizzle schema dropped UNIQUE on invite code, task code and the OAuth provider identity, and that 3-hex task codes were silently duplicated. Source: commit 57d744a.`,
      `Tell the story as evidence, cause, fix and prevention. The strongest part is that you found it yourself and fixed it with a safe migration.`,
      [
        open(
          `Tell me about a bug you introduced yourself.`,
          `While moving AstriX from MongoDB to Postgres with Claude Code's help, the Drizzle schema generated in the port left out unique constraints on the workspace invite code, the task code and the provider id pair for OAuth accounts. Task codes were only three hex characters, so duplicates were being stored silently, and a Google login could link twice. In a hardening pass I noticed and fixed it: longer random codes, lowercased emails, and a migration that deduplicates existing rows before creating the unique indexes so it cannot fail halfway through a deploy.`,
          [
            `Cause: UNIQUE lost in the schema port`,
            `Impact: duplicate task codes, double-linked OAuth identity`,
            `Fix: longer codes, dedupe, then unique index`,
            `Own it: found in my own hardening pass`,
          ],
        ),
        bug(
          `Here is a condensed schema.`,
          `Find the line that allows two workspaces with the same invite code.`,
          `typescript`,
          `export const workspaces = pgTable("workspaces", {\n  id: uuid("id").primaryKey().defaultRandom(),\n  inviteCode: text("invite_code").notNull(),\n  name: text("name").notNull(),\n});`,
          `Reconstruction of the faulty shape, not copied from the repo`,
          [3],
          `Nothing stops two rows from having the same invite_code, so joining by code can match the wrong workspace. The fix is a unique constraint, plus a migration that dedupes existing rows first.`,
          `export const workspaces = pgTable("workspaces", {\n  id: uuid("id").primaryKey().defaultRandom(),\n  inviteCode: text("invite_code").notNull().unique(),\n  name: text("name").notNull(),\n});`,
        ),
        open(
          `Why dedupe before the index? Walk me through it.`,
          `CREATE UNIQUE INDEX fails if duplicate values already exist, and in a deploy that would stop the release halfway. So the migration first rewrites only the duplicates, giving them a deterministic replacement derived from the row id, and for the OAuth table it keeps the oldest link. Only then does it create the unique indexes. Rows that were not duplicated stay unchanged so references keep working.`,
          [
            `CREATE UNIQUE INDEX fails on existing duplicates`,
            `Rewrite only the duplicates, deterministically`,
            `Keep the oldest OAuth link`,
          ],
          `How do you know that is true?`,
        ),
        open(
          `How would you prevent this class of bug next time?`,
          `Three things. A test per invariant that inserts a duplicate and expects a constraint violation, run against a real Postgres through testcontainers. A schema diff review during any migration, comparing old constraints with new. And treat the database as the authority: if a rule must always hold, it belongs in the schema, not only in application code.`,
          [
            `Test each invariant against a real Postgres`,
            `Review the schema diff at migration time`,
            `Database enforces what must always hold`,
          ],
          `Give me the exact case.`,
        ),
      ],
    ),

    chain(
      'irs-dbg-duration',
      'Debug: 00:00:20 became zero minutes',
      'core',
      `A real bug from the oven project: two manufacturer recipes had a phase with a duration of 00:00:20 and the first parser returned zero minutes. You wrote the regression test first. Source: the ChefPulse topic.`,
      `Evidence, mechanism, test first, fix, then the judgement call about whether 20 seconds is 20 seconds. Flag ambiguity instead of guessing.`,
      [
        open(
          `Tell me about the duration-parsing bug.`,
          `Two recipes had a phase with a cooking time of 00:00:20. The parser read hours and minutes and ignored seconds, so the phase became zero minutes, which fails validation downstream or gets silently raised to a minimum. I wrote tests first: 00:00:20 gives one minute, 00:01:40 gives two, 00:20:00 gives twenty. They failed for the right reason, and then I changed the parser to round seconds to the nearest minute and never collapse a non-zero duration to zero.`,
          [
            `Cause: seconds dropped`,
            `Test cases: 20 s to 1 min, 100 s to 2 min, 20 min to 20`,
            `Never let a non-zero duration become zero`,
          ],
        ),
        bug(
          `Find the line in the first version.`,
          `Which line ignores the seconds?`,
          `python`,
          `def parse_minutes(t: str) -> int:\n    h, m, _s = (int(x) for x in t.split(":"))\n    return h * 60 + m`,
          `Reconstruction of the first parser, not the repo code`,
          [3],
          `The seconds are unpacked into _s and never used, so 00:00:20 returns 0.`,
          `def parse_minutes(t: str) -> int:\n    h, m, s = (int(x) for x in t.split(":"))\n    total_seconds = h * 3600 + m * 60 + s\n    return max(1, round(total_seconds / 60)) if total_seconds else 0`,
        ),
        open(
          `Python's round(2.5) is 2. Does that matter for your parser?`,
          `Yes, it can. Python rounds halves to the nearest even number, so round(2.5) is 2 and round(1.5) is 2. For a duration of 00:02:30 that gives two minutes, not three. Whether that matters depends on whether I want round-half-up, in which case I would use integer arithmetic such as adding 30 seconds and floor dividing by 60, or use the decimal module. I should make the rounding rule explicit and tested, not leave it to the default.`,
          [
            `Banker's rounding: round half to even`,
            `Integer arithmetic gives round half up`,
            `Test the half cases explicitly`,
          ],
          `Let me go one level deeper.`,
        ),
        open(
          `Is 00:00:20 twenty seconds or twenty minutes? How did you decide?`,
          `I did not decide, and I think that is right. The literal reading is twenty seconds, but it might be a mislabelled twenty minutes, and only the manufacturer can confirm. I flagged it and made the parser safe, so the system keeps running and the issue stays visible.`,
          [
            `Flag ambiguity, do not guess`,
            `Parse once at the edge into a precise type`,
            `[confirm: whether the manufacturer clarified]`,
          ],
          `Be specific for me.`,
        ),
        mcq(
          `Safety.`,
          `Is the predicted cooking time the safety control in the oven?`,
          [
            [`Yes, the oven stops at the predicted time.`, `Wrong: the predicted time is a suggestion.`],
            [`No: the core-temperature probe and the recipe target decide doneness, and the chef confirms.`, `Correct: the prediction is advisory and never the safety mechanism.`],
            [`Only if confidence is above 90%.`, `Confidence does not turn a prediction into a safety control.`],
          ],
          1,
        ),
      ],
    ),

    chain(
      'irs-dbg-budget',
      'Debug: the call budget every adversarial run overshot',
      'core',
      `The research agent had a call cap. An adversarial soak test, with a critic that is never satisfied and the iteration cap removed, showed every simulated run over the cap. The snippet below is a reconstruction, not repo code.`,
      `Method first: write the adversarial test, watch it fail, then change the code. The fix projects the next pass instead of checking after the fact. The cap is a projection, not a hard guarantee.`,
      [
        open(
          `Tell me about a bug you found in your own project and how you found it.`,
          `The budget cap. I wrote an adversarial soak test where the critic is never satisfied, so only the budget can stop the loop. In simulated runs, every one went over a 22-call cap I set for the test, by up to 16 calls. The check ran after a full research pass, which costs about 14 calls, so a run at 21 was under the cap, started another pass and finished well over. I changed it to project the next pass from the average pass cost plus a reserve of one synthesis call and the allowed repairs. On 1,000 seeded simulated runs, none went over.`,
          [
            `Method: adversarial test first`,
            `Cause: the check ran after the pass, not before`,
            `Fix: project from average pass cost plus a reserve`,
            `Label: simulated runs`,
          ],
        ),
        bug(
          `Find the flaw in the first version.`,
          `Why does this routing function let a run exceed its cap?`,
          `python`,
          `def route_after_pass(state):\n    if state.calls_used >= state.call_cap:\n        return "synthesize"\n    return "research"`,
          `Reconstruction of the first version, not the repo code`,
          [2],
          `It compares calls already used with the cap, but a pass costs about 14 calls, so a run at 21 of 22 passes the check and then spends another 14. The check must project: calls_used plus the average pass cost plus a reserve must stay within the cap.`,
          `def route_after_pass(state):\n    projected = state.calls_used + state.avg_pass_cost + 1 + state.max_output_repairs\n    if projected > state.call_cap:\n        return "synthesize"\n    return "research"`,
        ),
        open(
          `Is your cap now a hard limit?`,
          `No, it is a projection. It assumes the next pass costs about the average, so one unusually costly pass can still go over. A hard limit would need the cap enforced inside the calls, for example a counter that refuses the next call once the budget is gone. I would say that in the same breath: a soft cap that was zero over in 1,000 simulated runs, not a guarantee.`,
          [
            `Soft projection versus hard enforcement`,
            `Hard cap: refuse the call at the counter`,
            `Zero over in 1,000 seeded simulated runs`,
          ],
          `Stay on that for a moment.`,
        ),
        fill(
          `Fill in the arithmetic.`,
          `With 21 calls used, an average pass of 14 and a reserve of 3, does the projection stay under the test cap of 22? Fill in the projected total.`,
          `text`,
          `projected = 21 + 14 + 3 = ___`,
          [[`38`]],
          `The projected total is 38, above the cap of 22, so the router sends the run to synthesis instead of another pass. The old check compared 21 with 22 and let it through.`,
        ),
        open(
          `What would you do differently with budget control in a real deployment?`,
          `Enforce a hard limit at the point of the call, expose the remaining budget as a metric and an alert, and set the cap per tenant or per request. I would also measure real pass costs from live runs instead of a simulated average. Everything I measured is on simulated model and search calls, so the cost numbers are not real-world yet.`,
          [
            `Hard enforcement at the call site`,
            `Metrics and alerts on budget use`,
            `Replace simulated costs with live measurements`,
          ],
          `I want the mechanism or the number.`,
        ),
      ],
    ),

    chain(
      'irs-strengths-weaknesses',
      'Strengths and weaknesses',
      'warmup',
      `The classic. A weak answer is a cliche weakness in disguise. A strong answer is specific, evidenced and shows the fix in progress.`,
      `Pick a strength you can prove with a story and a weakness you are actively fixing. Avoid "perfectionism".`,
      [
        open(
          `What is your biggest strength?`,
          `Measuring before claiming. When I changed the oven predictor, I built a benchmark first and compared each design on the same data, and I report what the numbers do and do not show. It led me to catch my own mistakes, like a budget cap that every adversarial run exceeded, and a schema that lost its unique constraints.`,
          [
            `One strength, two proofs`,
            `Measurement and honesty about limits`,
            `Specific bugs, not adjectives`,
          ],
        ),
        open(
          `And your biggest weakness?`,
          `I have only worked on short and solo efforts, so I have little experience with long-lived production systems and with review of my code by many people. I am also slow to say a number is good when it comes from a simulation, which is the right instinct but can make me hedge. I am dealing with the first by picking roles where I operate something real and the second by agreeing the wording before I present.`,
          [
            `Real weakness: no long-lived production experience`,
            `Action in progress`,
            `Avoid fake weaknesses`,
          ],
          `Okay, but how does that work in practice?`,
        ),
        open(
          `Give me an example where your caution cost you.`,
          `I sometimes polish a harness or a write-up before showing anyone, when a rough result with the caveat written in would let others react sooner. The cost is that feedback arrives late. I now share early and mark what is unverified.`,
          [
            `Facts to fill in: a real example from Mercor or Munich`,
            `Admit a cost of the strength`,
            `[confirm: a real example]`,
            `Show the adjustment`,
          ],
          `Okay. What is the evidence?`,
        ),
        open(
          `How do you handle feedback you disagree with?`,
          `I first ask for the evidence or an example, because I may have missed something. If I still disagree, I give my reasoning and a way to test it, such as a small experiment or a benchmark. If the decision still goes the other way, I commit to it and note the risk so we can revisit.`,
          [
            `Ask, test, then commit`,
            `Disagree with data, not volume`,
            `[confirm: a real example of feedback]`,
          ],
          `Where does that break?`,
        ),
      ],
    ),

    chain(
      'irs-conflict-failure',
      'Conflict, failure and ownership',
      'core',
      `Behavioural questions need real stories in a situation, action, result shape. Your two roles were short, so use ones you can honestly tell. The placeholders below must be replaced with your own.`,
      `One true story each, with your action and a result you can verify. If the work was done alone, say so. Never invent a person.`,
      [
        open(
          `Tell me about a time you disagreed with a teammate or a client.`,
          `My approach when I disagree is to turn it into something we can measure: I say what I think and why, ask what evidence would change the other person's mind, and propose the smallest test that would settle it. If the result goes against me I say so and move on; if the decision goes the other way without a test, I write down the risk so we can revisit it. My jobs were short, so I do not have a long conflict story, and I would rather give you the method than invent a dramatic one.`,
          [
            `Facts to fill in: a real disagreement from Munich or Mercor, and what the evidence showed; do not reuse the 00:00:20 ambiguity`,
            `Situation, action, result`,
            `Make it about evidence`,
            `[confirm: replace with your real conflict]`,
            `Never name or blame a person`,
          ],
        ),
        open(
          `Tell me about your biggest failure.`,
          `The lost unique constraints in the AstriX migration: I moved the data layer to Postgres with Claude Code's help and the generated schema dropped constraints the old model enforced, and I did not check every invariant in review, and duplicates were being stored silently. I found it later in a hardening pass and fixed it with a data-safe migration. What I took from it: write a test per invariant when porting, and never assume a port keeps the behaviour. It was my own project, so no user was affected.`,
          [
            `Own it: your mistake, your fix`,
            `Say no users were affected, if true`,
            `Concrete lesson: a test per invariant`,
          ],
          `Let me push on that.`,
        ),
        open(
          `Tell me about a time you owned something end to end.`,
          `AstriX: I decided the stack, designed the schema and auth, built the API and the front end with Claude Code's help, built the AWS infrastructure in Terraform, set up CI and deployed it. I made a hard call to change databases midway. The part I did not own is operating it with real users, because there are none.`,
          [
            `End to end: design, build, deploy`,
            `Include a decision you reversed`,
            `State the limit`,
          ],
          `Right. And the limit of that?`,
        ),
        open(
          `Tell me about a time the requirements were unclear.`,
          `At Digital Product School we started by interviewing professional chefs to learn what a useful cooking-program prediction means to them. Where a requirement stayed unclear I flagged it to whoever owned the answer and chose a safe default in the meantime. Two recipes with a phase of 00:00:20 are the example: I made the parser safe and left the question open.`,
          [
            `Facts to fill in: what the chefs actually said and one design decision it changed`,
            `Ambiguity: ask the users, flag, safe default`,
            `[confirm: one decision the chef interviews changed]`,
            `Ground it in the duration example`,
          ],
          `Say more about the how.`,
        ),
        mcq(
          `Story choice.`,
          `Which story is the strongest answer to "tell me about a failure"?`,
          [
            [`A deadline that slipped because a teammate was late.`, `Blames someone else.`],
            [`A bug you introduced, how you found it, the fix and the habit you changed.`, `Correct: ownership, evidence and a changed behaviour.`],
            [`I cannot think of any failures.`, `Not credible.`],
          ],
          1,
        ),
      ],
    ),

    chain(
      'irs-salary-notice',
      'Salary, notice period and start date',
      'core',
      `Recruiters ask these early and the answers anchor everything. Do not invent figures. These are scaffolds to fill in after research. [confirm: every value below.]`,
      `Know your range from research, give it with a reason, state your real notice and availability, and never lie about other offers.`,
      [
        open(
          `What are your salary expectations?`,
          `I would like to understand the level and the range for the role first. For a graduate backend role in this market I can give you a range once I know the scope, the on-call expectations and what the total package includes, and I am flexible within a fair band.`,
          [
            `Facts to fill in: your researched range for the specific city and level, gross or net`,
            `Ask for the range first if they have one`,
            `Give a researched range with a reason`,
            `[confirm: your number; compare gross and net, and India versus Germany bands]`,
            `Do not lie about other offers`,
          ],
        ),
        open(
          `What is your notice period and when can you start?`,
          `I can start as soon as any paperwork and relocation are sorted. For Germany the timing depends on work authorisation, and for India on whatever notice and joining formalities apply, and I will give you a realistic date as soon as I know what the process involves. I will not commit to a date I cannot keep.`,
          [
            `Facts to fill in: your real employment status, notice terms and start date`,
            `State the true availability`,
            `[confirm: current employment status and notice terms]`,
            `Tie the start date to visa or relocation steps if they apply`,
          ],
          `Hold on, I want to test that claim.`,
        ),
        open(
          `Do you have other offers or interviews?`,
          `I would rather not name other companies, and I will not invent a deadline. What matters to you is that this is a role I want for the reasons I gave, and I will tell you straight away if anything changes on my side.`,
          [
            `Facts to fill in: whether you have other processes or offers`,
            `Truth only`,
            `Do not invent competing offers as leverage`,
            `[confirm: current pipeline]`,
          ],
          `Can you show me?`,
        ),
        open(
          `If we offered the role below your range, what would you do?`,
          `I would ask what is driving it, such as the level or the budget, and whether there is flexibility in other parts of the package, like review timing, learning budget or a start date. If the gap is large, I would tell you honestly that it does not work. I would not accept and then keep looking.`,
          [
            `Ask what drives the number`,
            `Look at the whole package`,
            `Be honest if it does not work`,
          ],
          `Give me the exact case.`,
        ),
      ],
    ),

    chain(
      'irs-relocation',
      'Munich versus India, visa and relocation',
      'core',
      `Your phone number is Indian and you worked in Munich for three months. If the role is in Germany, the interviewer needs your work authorisation. If it is in India, they ask why you left Germany. [confirm: all work-authorisation facts; none are in the sources.]`,
      `Know your legal status and your preferred location, say it plainly, and do not guess at visa rules: state what you know and what you will check.`,
      [
        open(
          `Are you able to work in Germany, and do you need sponsorship?`,
          `I would raise it on the first call: if the role is in Germany, I need to know whether the company sponsors a work visa. I have read about the options, the EU Blue Card and the skilled-worker visa, which have salary and qualification conditions, and I would rather your HR tell me exactly what applies than have me guess. Whatever the answer, I will bring the documents quickly.`,
          [
            `Facts to fill in: your nationality, current permit and what covered the Munich stint`,
            `Say sponsorship status in the first screen`,
            `Do not guess visa rules; check the official requirements`,
            `[confirm: nationality, current visa, and what your DPS stint relied on]`,
          ],
        ),
        open(
          `Would you relocate? Munich or India?`,
          `Both work for me. I have worked in Munich and I would go back for the right role, and I am equally open to a role in India. What I need for either is a realistic window to move and clarity on the process. The work and the team decide it for me, not the city.`,
          [
            `Facts to fill in: your real preference`,
            `State a real preference and why`,
            `Say what you need to relocate`,
            `[confirm: which of the two you actually want]`,
          ],
          `And if that fails?`,
        ),
        open(
          `If the role is remote across time zones, what would you do differently?`,
          `I would write more down: decisions, status and questions, so people in other time zones can act without me. I would agree on an overlap window, keep pull requests small and give context in the description. And I would use async tools for design discussions, with a call when we are stuck.`,
          [
            `Written communication and small pull requests`,
            `Agree overlap hours`,
            `[confirm: your Mercor remote experience]`,
          ],
          `Let me go one level deeper.`,
        ),
        open(
          `Why did you leave Munich after three months if you liked it?`,
          `The programme ended in November 2025. It was a fixed-length stint, not a decision to leave the city. Since then I finished my degree and built the projects, and I am open to going back if the role makes sense.`,
          [
            `Fixed-length programme if true`,
            `[confirm: whether you could have stayed and what the visa allowed]`,
            `Do not imply a conflict`,
          ],
          `I want the mechanism or the number.`,
        ),
      ],
    ),

    chain(
      'irs-ask-interviewer',
      'Questions to ask the interviewer',
      'warmup',
      `The last five minutes. "Do you have questions?" is a test of curiosity and judgement. Avoid pay and perks as the first question, and avoid anything the website answers.`,
      `Prepare four questions that show you care about how the work is done: tests, review, on-call, onboarding. Ask about the team's reality, not the pitch.`,
      [
        open(
          `Do you have any questions for me?`,
          `Yes, a few. How does the team review code and ship changes, and how long does a typical change take from start to production? What does on-call look like and how do you handle incidents? What would a good first three months look like for this role? And what is the hardest technical problem the team has right now?`,
          [
            `Review and shipping`,
            `On-call and incidents`,
            `First three months`,
            `Hardest current problem`,
          ],
        ),
        open(
          `Why did you ask about on-call? You are new.`,
          `Because it is where my experience is thin, and I want to learn how a team makes it sustainable: runbooks, alerts that matter and a rotation that shares load. I am not trying to avoid it. I would like to shadow before I carry the pager.`,
          [
            `Learning, not avoiding`,
            `Mention shadowing`,
            `Runbooks and good alerts`,
          ],
          `What does that look like concretely?`,
        ),
        open(
          `What would worry you about joining a team?`,
          `No tests, no review and no way to tell if a change worked. I would also be wary of a team where nobody can say who owns a system. I would ask about those, and if they are weak I would want to be part of improving them, starting small.`,
          [
            `Tests, review, feedback loop`,
            `Ownership clarity`,
            `Offer to help, not just judge`,
          ],
          `Okay. What is the evidence?`,
        ),
        open(
          `Is there anything about my profile that concerns you?`,
          `I would ask it directly, because it lets me address a concern while I am in the room. I know the main ones: short stints, a year since my last role, and a skills list wider than what I have shipped. I can answer any of them. I would rather hear a concern now than not at all.`,
          [
            `Invite the objection`,
            `Name your known concerns calmly`,
            `Answer without defensiveness`,
          ],
          `Where does that break?`,
        ),
      ],
    ),

    chain(
      'irs-study-vs-shipped',
      'Skills I list but did not use in these projects',
      'deep',
      `The final probe: line by line, which skills did you use and which did you only study? The honest map below is built from the repos and notes. Say it before you are asked.`,
      `Three buckets: shipped (TypeScript, Python, Express, FastAPI, PostgreSQL, Redis, Docker, Terraform, GitHub Actions, ECS, S3, VPC, CloudFront), touched (MongoDB, SNS, DynamoDB as a lock table), studied (SQS, EventBridge, Lambda, microservices, event-driven).`,
      [
        open(
          `Go through your skills list. Which of these have you shipped and which have you only studied?`,
          `Shipped: JavaScript and TypeScript, Python, SQL, Bash scripts, Node with Express, FastAPI, PostgreSQL, Docker, Terraform, GitHub Actions, and on AWS ECS Fargate, S3, VPC and CloudFront. MongoDB I used in the first version of AstriX before migrating. SNS I used for CloudWatch alarm notifications and DynamoDB only as a Terraform lock table. SQS, EventBridge and Lambda, and microservices and event-driven design, I have studied and can design with but have not shipped.`,
          [
            `Shipped: TS, Python, SQL, Express, FastAPI, Postgres, Docker, Terraform, GitHub Actions, ECS, S3, VPC, CloudFront`,
            `Touched: MongoDB (earlier version), SNS (alarms), DynamoDB (lock table)`,
            `Studied: SQS, EventBridge, Lambda, microservices, event-driven`,
            `[confirm: any hands-on lab for the studied items]`,
          ],
        ),
        open(
          `Why list things you have not shipped?`,
          `Because I wanted to show breadth from the exam and study, and I should have separated them. A Familiar line next to a Proficient line is clearer. I am fixing the resume so the shipped and studied items are not mixed.`,
          [
            `Own the mixing in one sentence`,
            `Offer the two-line fix`,
            `Do not defend overstated breadth`,
          ],
          `Walk me through the detail.`,
        ),
        open(
          `Pick one you only studied and prove you understand it. EventBridge: design a rule.`,
          `Say orders are published as events with a detail type of "OrderCreated" on a custom event bus. I create a rule whose event pattern matches that detail type, and target an SQS queue for the billing service and a Lambda for notifications. Each target gets its own retry and dead-letter queue configuration. The producer does not know the consumers, which is the decoupling. I have not run this, so I would test it in a sandbox account with a test event first.`,
          [
            `Custom bus, event pattern on detail-type`,
            `Multiple targets with their own retries and DLQ`,
            `Decoupled producer; test in a sandbox`,
          ],
          `Right. And the limit of that?`,
        ),
        mcq(
          `The honest line.`,
          `What is the best way to present studied-but-not-shipped skills on a resume?`,
          [
            [`Mix them into the main skills list.`, `That invites exactly the probe you are facing.`],
            [`A separate Familiar or Studied line, kept short, so the main list shows what you used.`, `Correct: it is honest and still shows breadth.`],
            [`Remove them entirely.`, `Unnecessary: honest breadth is useful when labelled.`],
          ],
          1,
        ),
        open(
          `How fast could you get productive in a stack you have only studied?`,
          `My pattern is: build a small real thing, break it on purpose and write a test around the failure. For Lambda or SQS that would be a small worker with a dead-letter queue and a test that sends a poison message. A few days gets me to a working example; real fluency needs time on a live system with a reviewer. I would say that rather than promise speed.`,
          [
            `Small build, then break it, then test`,
            `Days for a working example; fluency needs real use`,
            `Do not over-promise`,
          ],
          `Can you show me?`,
        ),
      ],
    ),
  ],
}
