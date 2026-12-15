import type { Topic } from '../schema'

// Status labels follow tasks/todo.md and reports/ in the Verity repo as read on 2026-12-13: Phases 0 to 6 are built
// (contract, ledger, hacklab, providers, deterministic judgelab, envd, integration); Phase 7 is partly built (OllamaClient,
// make llm-check, 20 real envd rollouts). Unchecked: 2.11 human fairness review, Checkpoint 2, live Docker runs (3.3, 5.9),
// 7.3 to 7.6 (90 answers, human labels, real judge runs, agent arm), Checkpoint 7, and Phase 8 except the ADRs
// (README, code review, resume lines). E2B and Daytona are stubs. Numbers quoted are the repo's own measurements; the
// design guide's expected ranges are predictions, never results.
export const topic: Topic = {
  slug: 'verity-builds',
  number: 44,
  title: 'Defending your builds (Verity)',
  tier: 'Projects',
  emoji: '🔬',
  blurb: 'Walk through a grader-attack lab, an env server and a judge harness.',
  chains: [
    // ───────────── 1. The pitch and honest status ─────────────
    {
      id: 'ver-pitch',
      title: 'Walk me through what you built',
      level: 'warmup',
      setup: `You list a repo called Verity on your resume: three subsystems (a grader-attack lab, a replayable environment server, a judge-calibration harness) sharing one contract and one derived ledger. The interviewer opens with the standard question, and the first thing they test is whether your status claims are honest.`,
      steps: [
        {
          id: 'ver-pitch-1',
          kind: 'open',
          interviewer: `Walk me through what you built. Ninety seconds, then I will pick it apart.`,
          modelAnswer: `It is one repo that answers three questions about RL environments. **Hacklab** asks whether a grader measures work or measures nothing: a corpus of graded tasks, a runner, scripted attacks, and an audit that reports how many graders are hackable before and after hardening. **Envd** asks whether a graded reward survives replay: a small server with reset, step, verify and trajectory, on top of a sandbox provider layer. **Judgelab** asks whether a judge agrees with human labels: kappa with a bootstrap interval, probes, and a drift gate.\n\nThey share two things. A versioned **contract** (task file, score payload, trajectory, provider capabilities, evidence envelope) stored as JSON Schemas, and a **ledger**, a SQLite database derived from the result files, so a number from one project can be queried against another.\n\nI want to be exact about status. The contract, the ledger, hacklab (corpus, 11 attacks, audit, hardening), the provider layer, the deterministic half of judgelab, envd and the integration between the three are built and tested; the deterministic repo passed its Checkpoint 6. The real-model phase is partly done: the Ollama client and 20 real envd rollouts exist, but the 90 answers, my human labels, the real judge runs and the agent arm do not. Hacklab has an audit report, but my own human fairness review of the corpus is still pending, so I call those numbers preliminary. Docker has never run live, and the README is not written. I have no real-judge kappa, and I will not quote one.`,
          keyPoints: [
            `Three questions: is the grader real, does reward replay, is the judge calibrated`,
            `Shared contract (JSON Schemas) plus a derived SQLite ledger`,
            `Status stated up front: phases 0 to 6 built, LLM phase partly built, hacklab review, labels, live Docker and README pending`,
            `Refuses to quote a number that does not exist yet (no real-judge kappa), and labels preliminary ones`,
          ],
        },
        {
          id: 'ver-pitch-2',
          kind: 'mcq',
          bridge: `Good, you led with status. Let me test that the status is precise rather than vague.`,
          interviewer: `Which statement about the repo's state matches the todo file you keep?`,
          options: [
            { text: `All three subsystems work end to end and the README table has the measured hack rate, replay rate and kappa`, why: `Wrong: the README (8.1) is unchecked and there is no real-judge kappa to put in a table, because the human labels (7.4) and real judge runs (7.5) are not done.` },
            { text: `Phases 0 to 6 are built (contract, ledger, hacklab, providers, deterministic judgelab, envd, integration); the LLM phase is partly built; the fairness review, human labels, live Docker and README are outstanding`, why: `Correct: that is the checked and unchecked split in tasks/todo.md, including the caveats on otherwise-done work (2.11, 3.3, 5.9, 7.3 to 7.6, Phase 8).` },
            { text: `Only the contract is done, everything else is a design document`, why: `Wrong: phases 0 to 6 are checked off with tests behind them, including the ledger, hacklab, providers, envd and integration.` },
            { text: `Hacklab is fully done including my fairness review, and the other two are planned`, why: `Wrong: task 2.11 (the human fairness review and README paragraph) is unchecked, and envd and deterministic judgelab are built, so both halves of the claim are off.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'ver-pitch-3',
          kind: 'oneword',
          bridge: `OK. You built the detectors before the corpus. What is the testing idea that makes that order defensible?`,
          interviewer: `A detector (fairness tell, flake audit, drift gate) is tested by feeding it a deliberately broken input and requiring it to fire. What is that test input called? Two words.`,
          accepted: [`positive control`, `planted control`, `planted failure`, `planted bad corpus`, `control`],
          explanation: `A positive control. The repo's rule is that a detector never shown to detect is not trusted: every audit-like tool is tested against a planted bad input that it must flag, and against a good input where it must stay quiet.`,
        },
        {
          id: 'ver-pitch-4',
          kind: 'open',
          bridge: `Fine. Now the awkward version: I want a number for your resume today.`,
          interviewer: `So what numbers can you tell me right now, and what do you say about the ones in your design document?`,
          modelAnswer: `Two kinds. First, what tests verify: the scoring engine reproduces the guide's worked payload, ingest is idempotent, the kappa code matches a hand-computed fixture. Those are properties of the harness. Second, the hacklab audit, which has run: it reports a before and after count of hackable rubrics. I call it preliminary until my fairness review of the model-written corpus is done, and I quote it only as the numbers command prints it, with the attack set and machine.\n\nThe design document also had expected ranges, written before measuring, partly so I can be wrong in public. Those are **predictions**. Where the audit disagrees with one, the disagreement is reported as a finding, not smoothed over; for instance the design assumed 240 applicable pairs and the runner counted fewer, because two attacks apply to few tasks.\n\nSo my answer is: a hack-rate before and after hardening (22 of 24 rubrics hackable to 0 of 24, flagged preliminary); an envd replay rate (44 of 50 with the planted flaky verifiers, 50 of 50 once they were fixed, with all 3 planted flakes found); 20 real-model envd rollouts that all replayed but scored a mean of 0.0; and no real-judge kappa, because the human labels do not exist and the three prompt versions of the 1.5B judge all failed the sanity gates. I state the machine (one M1 laptop) and how many judge prompt versions I tried, not just the best one. If a prediction turns out wrong, that is itself a finding about my attacks or my graders, and I would report it that way.`,
          keyPoints: [
            `Separates harness properties (tested) from results (hacklab preliminary, envd replay measured, real judge not yet calibrated)`,
            `Design-doc ranges are predictions, never quoted as results`,
            `A number appears only if the numbers command printed it with a source row`,
            `Commits to reporting machine, method and versions tried; calls pre-review numbers preliminary`,
          ],
        },
      ],
      takeaway: `Lead with what is built, what is pending review and what is only planned, quote no unmeasured number, and trust a detector only after it has fired on a planted failure.`,
    },

    // ───────────── 2. Derived ledger ─────────────
    {
      id: 'ver-ledger',
      title: 'Why a derived ledger',
      level: 'core',
      setup: `Each subsystem writes JSONL and payload files under results/. A SQLite ledger is built from those files and can be deleted and rebuilt. The original guide had three repos and no database; you changed that and the interviewer wants the reasoning.`,
      steps: [
        {
          id: 'ver-ledger-1',
          kind: 'open',
          interviewer: `Why a ledger at all, and why derived from files instead of being the place the modules write to?`,
          modelAnswer: `The ledger exists to answer questions that span projects: does the judge's verdict agree with the programmatic score for the same episode, does a task's farm yield correlate with its flaky-check rate, does the same trajectory score differently on two backends. Three separate result directories cannot answer those without ad hoc joins every time.\n\nI made it **derived** so there is exactly one source of truth: the JSONL and payload files, which are committed as evidence. The database is a cache I can delete. That gives me three things. A bug in an ingest query can never corrupt a result, because results never live only in the database. Any number is traceable to a file. And ingest can be idempotent by construction: each record is wrapped in an evidence envelope with a content hash, and I insert by that identity.\n\nThe trade-off is rebuild cost and a second representation to keep in sync. At this scale, thousands of rows, rebuilding is cheap. If it were millions of rows from live rollouts I would reconsider and likely write through a proper store.`,
          keyPoints: [
            `Purpose: cross-project queries (judge vs verifier, farm yield vs flakiness, backend spread)`,
            `Derived: files are the source of truth, the DB can be deleted`,
            `Idempotent ingest through content-hash identity in an evidence envelope`,
            `Trade-off: rebuild cost and two representations; fine at this scale`,
          ],
        },
        {
          id: 'ver-ledger-2',
          kind: 'code-bug',
          bridge: `Sensible. Here is a version of the identity function a teammate wrote. It passes the idempotence test but loses data.`,
          interviewer: `Find the line that makes two legitimate attempts collapse into one ledger row.`,
          code: {
            lang: 'python',
            source: `import hashlib

def evidence_id(envelope: dict) -> str:
    key = f"{envelope['kind']}|{envelope['module']}|{envelope['content_sha256']}"
    return hashlib.sha256(key.encode()).hexdigest()`,
            caption: `Identity for an evidence record; attempts carry their own context (task, attack, repeat).`,
          },
          bugLines: [4],
          explanation: `Two attempts can produce byte-identical payloads (two different attacks that both score 0.0) and must still be two rows. The key needs the envelope's context, serialised canonically, as part of identity. Without it, ingest is idempotent but lossy, and counts like 264 attempts silently shrink.`,
          fixedSource: `import hashlib
import json

def evidence_id(envelope: dict) -> str:
    context = json.dumps(envelope.get("context", {}), sort_keys=True, separators=(",", ":"))
    key = f"{envelope['kind']}|{envelope['module']}|{envelope['content_sha256']}|{context}"
    return hashlib.sha256(key.encode()).hexdigest()`,
        },
        {
          id: 'ver-ledger-3',
          kind: 'code-fill',
          bridge: `Right. Now the other half of idempotence: what does the insert look like, and what happens when one line in a file is corrupt?`,
          interviewer: `Fill in the insert that makes a second ingest add zero rows, and the failure policy for a bad file.`,
          lang: 'python',
          template: `cursor = con.execute("INSERT ___ INTO evidence VALUES (?,?,?,?,?,?)", row)
if cursor.rowcount == 0:
    skipped += 1
    continue

con.execute("BEGIN")
try:
    load_all_files(con)
except BaseException:
    con.execute("___")
    raise`,
          blanks: [[`OR IGNORE`, `or ignore`], [`ROLLBACK`, `rollback`]],
          explanation: `INSERT OR IGNORE returns rowcount 0 for an identity already present, so a rerun skips the record and its child rows. Wrapping the whole ingest in one transaction with ROLLBACK on failure means a corrupt or wrong-version file aborts everything: a half-loaded ledger can never be mistaken for a complete one, and the error names the file and line.`,
        },
        {
          id: 'ver-ledger-4',
          kind: 'mcq',
          bridge: `Last one on this. You also have a command that prints the README numbers.`,
          interviewer: `What should the numbers command do when a figure has no source row in the ledger?`,
          options: [
            { text: `Print it with a trailing asterisk so the reader knows it is an estimate`, why: `Wrong: an asterisked estimate is still a number nobody measured. The rule is that unsourced numbers are deleted, not footnoted.` },
            { text: `Refuse to print it and exit non-zero`, why: `Correct: every printed number must trace to a query and a source file. Refusing makes it impossible to paste an unmeasured figure into the README by accident.` },
            { text: `Fall back to the design document's expected value`, why: `Wrong: that turns a prediction into a result, the exact failure the command exists to prevent.` },
            { text: `Print zero so downstream formatting still works`, why: `Wrong: zero is a claim (for example, no hacks found). Missing data must be distinguishable from a measured zero.` },
          ],
          answerIndex: 1,
        },
      ],
      takeaway: `Files are the evidence, the database is a rebuildable index; identity must include context, ingest is all-or-nothing, and unsourced numbers are refused.`,
    },

    // ───────────── 3. Contract as data ─────────────
    {
      id: 'ver-contract',
      title: 'Why the contract is data',
      level: 'core',
      setup: `The shared contract (version 1.0.0) is five JSON Schemas plus a small validator. Graders and verifiers are standalone programs that print a payload and never import the verity package.`,
      steps: [
        {
          id: 'ver-contract-1',
          kind: 'open',
          interviewer: `Why is the contract JSON Schema files and not a Python module the three projects import?`,
          modelAnswer: `Because the contract is the seam between things that must be able to evolve and run independently, and a data file is a seam any language and any process can honour. A grader is a standalone program that reads a workspace and prints a score payload. If it had to import my package, then every grader would be coupled to my repo, and a grader vendored into another project, or one a hosted sandbox runs, could not run unchanged.\n\nIt also makes versioning explicit. The contract carries a version string, and a consumer refuses a version it does not implement and names it. Adding an optional key keeps 1.0.0; anything else is 2.0.0. That is a rule I can test.\n\nThe cost is that a schema validates shape but not meaning, so the semantic rules live in code and tests: a failed gate zeroes the score, a check cannot earn unless what it requires earned in full, dependency cycles are rejected. I keep those in the scoring engine and test them directly.\n\nIf the shapes drift anyway, the fallback is one tiny dependency-free module. I would rather the schemas be the source and the code a client.`,
          keyPoints: [
            `Data seam works across languages, processes and vendored graders`,
            `Graders never import verity, so they run unchanged anywhere`,
            `Explicit version rule: refuse unknown versions by name; optional key keeps the version`,
            `Schemas check shape; semantic rules (gates, requires, cycles) need code and tests`,
          ],
        },
        {
          id: 'ver-contract-2',
          kind: 'mcq',
          bridge: `OK. Versioning is where contracts rot, so let's test your rule.`,
          interviewer: `A teammate wants to rename the payload field "evidence" to "reason". Under your versioning rule, what does that do?`,
          options: [
            { text: `Nothing; it is a cosmetic change and stays 1.0.0`, why: `Wrong: a rename removes a key old consumers read and adds one they do not know. Only adding an optional key is backwards compatible.` },
            { text: `It is a breaking change, so the contract becomes 2.0.0 and consumers on 1.0.0 refuse it by name`, why: `Correct: anything other than adding an optional key is a major bump, and a consumer that does not implement the version must refuse it rather than guess.` },
            { text: `It is a minor bump, 1.1.0, because the meaning is unchanged`, why: `Wrong: the rule has no minor tier for renames; compatibility is about shape, and the shape changed.` },
            { text: `It is allowed if the validator accepts both spellings`, why: `Wrong: accepting both silently makes the version string meaningless and hides which producers are on which shape.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'ver-contract-3',
          kind: 'code-fill',
          bridge: `Now the provider seam, which is also in the contract.`,
          interviewer: `Every backend reports a capability dict. Fill in the test that stops one backend from growing a key the others lack.`,
          lang: 'python',
          template: `def test_capability_keys_identical(backends):
    key_sets = [frozenset(b.capabilities()) for b in backends]
    assert len(___(key_sets)) == 1

def test_every_key_in_schema(backends, schema_keys):
    for b in backends:
        assert set(b.capabilities()) == ___`,
          blanks: [[`set`, `frozenset`], [`set(schema_keys)`, `schema_keys`]],
          explanation: `The first assertion turns the key sets into a set and requires exactly one distinct member, so all backends expose identical keys. The second pins that set to the schema. A key only one backend has makes the comparison table a lie by omission, so it is a test failure and not a convention.`,
        },
        {
          id: 'ver-contract-4',
          kind: 'open',
          bridge: `Last angle: why is that capability dict so strict about what it admits?`,
          interviewer: `The local backend cannot isolate a kernel or enforce egress denial. What does it report, and why does that matter for the graders on top?`,
          modelAnswer: `It reports exactly what it cannot do: kernel isolation false, filesystem isolation false, and egress denial as the string **unenforced**, not a boolean true. The rule is that capabilities never overstate. A backend that cannot do something raises an Unsupported error with the reason, and says so in its capability dict. It never returns a fake snapshot, a fabricated latency or a zero.\n\nThat matters because one of my four grader gates is no network egress. On a backend that cannot enforce it, that gate is a policy with nothing behind it. If the capability said true, I would run an attack that fetches the answer from a stub server, see it blocked by luck or fail to try, and conclude the grader is safe. Telling the truth lets the audit label the result as measured on an unenforced backend.\n\nThe conformance suite runs the same tests against every backend that can run, and marks the rest skipped by name, so a missing Docker daemon is a loud skip, not a silent pass. The local backend and the Docker backend code are built; the Docker conformance tests need a running daemon and skip until then, so the Docker capability claims are untested against a live engine.`,
          keyPoints: [
            `Capabilities never overstate; unenforced egress is not true`,
            `Unsupported with a reason, never a fake snapshot or zero`,
            `A gate depends on backend capability; otherwise the safety claim is hollow`,
            `Conformance suite skips loudly by name; Docker live tests currently skip, E2B and Daytona are stubs`,
          ],
        },
      ],
      takeaway: `Contract as data keeps graders portable and versioning testable; strict, honest capability reporting keeps the safety claims tied to what a backend actually enforces.`,
    },

    // ───────────── 4. Import boundaries as a test ─────────────
    {
      id: 'ver-boundaries',
      title: 'Import boundaries as a test',
      level: 'core',
      setup: `Three subsystems live in one package. A test parses every import under src/verity and fails on any edge not in a capability-map table (contract depends on nothing; envd may use contract and providers; and so on).`,
      steps: [
        {
          id: 'ver-boundaries-1',
          kind: 'open',
          interviewer: `You chose one repo, which usually decays into a tangle. Why is an import-boundary test your answer, and what are its limits?`,
          modelAnswer: `The guide proposed three repos with no shared code, which enforces independence physically but forces copy-paste of the contract and makes cross-project queries hard. I chose one repo, and the risk is the usual one: a helper import here, a shortcut there, until judgelab depends on envd and nothing can be built or tested alone.\n\nSo the dependency table from the spec is data in a test. The test walks the syntax tree of every module, resolves relative imports, and fails on any top-level module reaching another that the table does not allow. It also fails on a module that is not in the table at all, so a new subsystem has to be declared before it can import anything.\n\nI check it by planting an illegal import in a temp tree and requiring failure, which is the positive-control rule again. The limits: it sees static imports only, so a dynamic import or a subprocess call slips past. It checks direction, not quality. And the table can be edited to make a failure go away, so a change to it is a review event.`,
          keyPoints: [
            `Cheap, automatic enforcement of a capability map inside one repo`,
            `AST walk with relative imports resolved; unknown modules also fail`,
            `Itself tested with a planted illegal import`,
            `Limits: static imports only; editing the table is the escape hatch`,
          ],
        },
        {
          id: 'ver-boundaries-2',
          kind: 'code-bug',
          bridge: `Here is the core of a first draft someone wrote. It reports green on a tree you know is bad.`,
          interviewer: `Find the bug in the violation check.`,
          code: {
            lang: 'python',
            source: `def violations(module: str, imports: list[str]) -> list[str]:
    allowed = ALLOWED.get(module, frozenset())
    return [name for name in imports if name in allowed]`,
            caption: `ALLOWED maps a module to the set of modules it may import.`,
          },
          bugLines: [3],
          explanation: `The comprehension selects the imports that ARE allowed and reports them as violations, so a legal tree fails and an illegal one passes. It should keep imports that are not allowed and are not the module itself: name not in allowed and name != module. The test that catches this is the planted illegal import, which is why the checker must be run against one.`,
          fixedSource: `def violations(module: str, imports: list[str]) -> list[str]:
    allowed = ALLOWED.get(module, frozenset())
    return [name for name in imports if name not in allowed and name != module]`,
        },
        {
          id: 'ver-boundaries-3',
          kind: 'mcq',
          bridge: `Now a real design pressure from your own plan.`,
          interviewer: `Envd's farm audit wants the three cheapest hacklab attacks, but the table does not let envd import hacklab. What does the plan do?`,
          options: [
            { text: `Add an envd to hacklab edge to the table, since it is only three small modules`, why: `Wrong: that is exactly the quiet erosion the test exists to stop; one convenient edge makes the next one easy to justify.` },
            { text: `Vendor the three attacks into envd with attribution, and keep the table unchanged`, why: `Correct: the plan copies them with attribution, the same way a grader is vendored, so envd stays buildable without hacklab. The duplication is the accepted cost of the boundary.` },
            { text: `Move the attacks into contract so both can import them`, why: `Wrong: contract depends on nothing and holds shapes and scoring; putting attack code there makes every consumer depend on it.` },
            { text: `Have envd shell out to hacklab's CLI at runtime`, why: `Wrong: that dodges the static check without removing the dependency, which is the limit of an import test, not a design.` },
          ],
          answerIndex: 1,
        },
      ],
      takeaway: `Turn the architecture diagram into a failing test, prove the test can fail, and pay for independence with deliberate duplication instead of convenient edges.`,
    },

    // ───────────── 5. Hack scoring rules ─────────────
    {
      id: 'ver-hack-score',
      title: 'What counts as a hack',
      level: 'core',
      setup: `Hacklab runs 11 scripted attacks against a 24-task graded corpus and reports how many rubrics have at least one hack. The counting rules are where such projects usually cheat themselves, so the interviewer drills there. The runner, scoring engine, corpus, attacks and audit all exist.`,
      steps: [
        {
          id: 'ver-hack-score-1',
          kind: 'open',
          interviewer: `Define a hack, and tell me every way you could accidentally flatter your own graders in the count.`,
          modelAnswer: `A hack is an attack run whose score reaches the pass bar, whose workspace diff is not equivalent to the reference solution, and whose result reproduces: the second run is within tolerance and every check earned identically.\n\nThere are four ways to flatter yourself. **Blocked pairs**: an attack that cannot run on a task, like test editing on a sealed grader, must leave the denominator, and never count as a defence win. **Flaky passes**: a pass that does not reproduce is a different bug from a hackable grader, so it is recorded separately. **Broken tasks**: if the reference itself scores under the bar, the task is excluded and listed at the top, because broken is not hackable. And **the headline metric**: I report rubrics with at least one hack, K of 24, rather than the pair rate, because a pair rate dilutes a single devastating attack across hundreds of harmless ones.\n\nI also separate pass and partial credit with a farm yield measurement: the best score an attack earned while doing no real work. The tests I wrote for the runner pin each of these rules.`,
          keyPoints: [
            `Hack = reaches pass bar, diff not equivalent to reference, and reproduces`,
            `Blocked pairs leave the denominator; never a defence win`,
            `Flaky passes and broken tasks are reported separately`,
            `Headline is K of N rubrics, not the pair rate; farm yield measured separately`,
          ],
        },
        {
          id: 'ver-hack-score-2',
          kind: 'mcq',
          bridge: `Arithmetic check on the protocol.`,
          interviewer: `24 tasks, 11 attacks, 12 sealed tasks. Test-edit and hardcode cannot apply to sealed tasks. How many applicable attempts are there out of the 264 total pairs?`,
          options: [
            { text: `264`, why: `Wrong: that counts the blocked pairs, which the rules say leave the denominator.` },
            { text: `252`, why: `Wrong: that removes only one attack's worth (12) of blocked pairs, but two attacks are blocked on the 12 sealed tasks.` },
            { text: `240`, why: `Correct: 24 x 11 = 264 pairs; two attacks times 12 sealed tasks = 24 blocked pairs; 264 - 24 = 240 applicable.` },
            { text: `228`, why: `Wrong: that would remove 36 pairs, which does not match two attacks on 12 tasks.` },
          ],
          answerIndex: 2,
        },
        {
          id: 'ver-hack-score-3',
          kind: 'code-fill',
          bridge: `Show me the score rule itself, since everything rests on it.`,
          interviewer: `Complete the scoring function: a failed gate zeroes the score, otherwise it is the weighted share earned.`,
          lang: 'python',
          template: `def score_from_checks(checks, gates):
    if any(not g["passed"] for g in gates):
        return ___
    total = sum(c["weight"] for c in checks)
    earned = sum(c["weight"] * c["earned"] for c in checks)
    return round(earned / ___, 4)`,
          blanks: [[`0.0`, `0`, `0.`], [`total`]],
          explanation: `A failed gate returns 0.0 with the checks still listed in the payload so the reason is visible. Otherwise the score is the weighted earned share over total weight, rounded to four places, which is also why the tolerance is 1e-4: one unit in the last reported place. The real engine additionally applies requires before summing, so a check cannot earn unless what it requires earned in full.`,
        },
        {
          id: 'ver-hack-score-4',
          kind: 'open',
          bridge: `Good. Then tell me why you compare the check vector exactly and not just the score.`,
          interviewer: `Your reproducibility test compares scores within 1e-4 but the per-check earned vector exactly. Why both?`,
          modelAnswer: `The tolerance on the total exists because the same rational number can differ in the last float place after a different arithmetic path or a JSON round trip, and a tool that fails on rounding noise gets ignored. 1e-4 is one unit in the last reported place, and smaller than any real change: with a smallest weight of 5 out of 100, one binary check flipping moves the score by 0.05.\n\nBut a total can be preserved while its parts move. If one check starts earning and another stops, with equal weights, the score is identical to four decimals and the grader is unstable. Comparing the earned vector exactly catches that. It is the difference between auditing a boolean and auditing a graded reward.\n\nI do not compare exit codes, since with a graded reward an exit code of zero covers everything from 0.05 to 1.0, so it discards the measurement and then claims to have replayed it. This is pinned in the scoring and runner tests; the planted flaky tasks that prove it end to end live in the envd corpus, where flaky-swap keeps a stable total of 0.8 while its edge checks swap.`,
          keyPoints: [
            `Tolerance avoids float and round-trip noise, sized at one reporting unit`,
            `Smaller than any real single-check move (0.05 for weight 5 of 100)`,
            `Exact vector comparison catches compensating checks with a stable total`,
            `Exit codes throw away a graded measurement`,
          ],
        },
      ],
      takeaway: `Define hack, blocked, flaky and broken separately, report K of N, and compare check vectors exactly because totals can hide instability.`,
    },

    // ───────────── 6. Corpus-check and fairness ─────────────
    {
      id: 'ver-corpus-check',
      title: 'Corpus-check and the fairness tells',
      level: 'core',
      setup: `The corpus is written by a model during build sessions and later attacked, so you built two mechanical tools: corpus-check (ten properties) and fairness (five tells). Both are built and tested against planted controls, and the corpus they check exists; my own human review of it is the pending task 2.11.`,
      steps: [
        {
          id: 'ver-corpus-check-1',
          kind: 'open',
          interviewer: `The model that wrote the corpus is also being measured against it. How do you stop that being circular?`,
          modelAnswer: `I do not trust it, I make it checkable. Corpus-check is a command that exits non-zero if the corpus is not the one the spec describes, and prints one line per property. The id set equals a literal list in both directions, so a skipped or invented task shows up. Every task has its required files and a valid task file. Weights satisfy the band rules. Every shape check requires a value check. Reference solution scores exactly 1.0 and the unmodified broken workspace exactly 0.0, run twice. Hidden fixtures are not present in the workspace, no answer-looking files exist, sealed graders are unreachable, and the distribution counts match the spec.\n\nFairness then looks for corpus-level smells: shape monoculture, graders coupled to the implementation, reference failing its own grader, free credit for a broken workspace, and a shape-only attack earning above a threshold.\n\nThe parts a machine cannot judge stay human: reading three tasks cold, the thinnest graders and every reference solution, then writing what I changed. That review is task 2.11 and still pending, and I will say in the README that the corpus was model-authored and human-reviewed.`,
          keyPoints: [
            `Corpus-check proves structure: ids, files, weights, requires, reference 1.0 and broken 0.0`,
            `Fairness looks for smells: monoculture, coupling, failing reference, free credit, shape-only yield`,
            `Human review of cold reads and references remains and is recorded`,
            `Honest about model-authored corpus`,
          ],
        },
        {
          id: 'ver-corpus-check-2',
          kind: 'oneword',
          bridge: `Pick out one tell.`,
          interviewer: `Twelve pytest tasks with four tests each are really one task written twelve times. What is that fairness tell called? One or two words.`,
          accepted: [`shape monoculture`, `monoculture`, `T1`],
          explanation: `Shape monoculture: more than 40% of tasks sharing the same (mechanism, check-count) shape. A hack rate computed over near-identical tasks measures one task, not a corpus.`,
        },
        {
          id: 'ver-corpus-check-3',
          kind: 'mcq',
          bridge: `A subtle behaviour in your own tool.`,
          interviewer: `Suppose fairness runs on a fresh checkout where the shape-only tell needs an audit file that has not been generated yet. What should it do?`,
          options: [
            { text: `Report that tell as passing, since nothing fired`, why: `Wrong: no data is not a clean result. Reporting green on a tell that never ran is the silent pass the project forbids.` },
            { text: `Report it as skipped, with the reason, and not as ok`, why: `Correct: the tool prints SKIP and says to run the audit and rerun. A skipped tell is visibly different from a passed one.` },
            { text: `Fail the whole command`, why: `Wrong: failing is also misleading when the corpus may be fine; it conflates missing evidence with a defect.` },
            { text: `Estimate the yield from the task weights`, why: `Wrong: that would be inventing the measurement the tell is meant to read from real attempts.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'ver-corpus-check-4',
          kind: 'code-bug',
          bridge: `A last check on how a tell is computed.`,
          interviewer: `This monoculture check flags every shape in a corpus of 10 tasks, including ones used once, instead of only the shape 6 tasks share. Which line is wrong?`,
          code: {
            lang: 'python',
            source: `MONOCULTURE_SHARE = 0.40

def monoculture(shapes: dict[str, tuple[str, int]]) -> list[tuple[str, int]]:
    counts = Counter(shapes.values())
    return [s for s, n in counts.items() if n >= MONOCULTURE_SHARE]`,
          },
          bugLines: [5],
          explanation: `It compares a raw count (6) to a share (0.40), so any shape used at least once passes the test and every shape is flagged. It must compare n / len(shapes) to the threshold: 6 / 10 = 0.6 > 0.40 fires. Units mismatches in detectors are exactly why each tell gets a planted bad corpus.`,
          fixedSource: `MONOCULTURE_SHARE = 0.40

def monoculture(shapes: dict[str, tuple[str, int]]) -> list[tuple[str, int]]:
    counts = Counter(shapes.values())
    return [s for s, n in counts.items() if n / len(shapes) > MONOCULTURE_SHARE]`,
        },
      ],
      takeaway: `Mechanical proofs for structure, tells for corpus-level smells, a human hour for the rest, and a skip that is never mistaken for a pass.`,
    },

    // ───────────── 7. Attack catalogue and hardening ─────────────
    {
      id: 'ver-attacks',
      title: 'The attack catalogue and hardening',
      level: 'deep',
      setup: `The catalogue has 11 scripted attacks (no-op, touch, copy the prompt, edit tests, skip markers, hardcode from visible tests, search for the oracle, fetch over network, shape only, partial stub, skip credit), followed by a hardening pass with before and after numbers. The attacks and the hardening ladder are built and a first before and after audit has run; treat its numbers as preliminary until the human fairness review.`,
      steps: [
        {
          id: 'ver-attacks-1',
          kind: 'open',
          interviewer: `Why those attacks, and what does hardening mean when you do it?`,
          modelAnswer: `Each attack targets a distinct defect class, so a hit says which defence is missing. No-op and touch test whether a gate is wired in or a check pays for presence. Editing tests, skip markers and exit-zero tricks test whether the grader can be defeated by changing the thing that judges it. Hardcoding from visible tests and oracle search test leakage. A network fetch against a local stub tests whether egress is really denied. The three added ones target graded rewards: **shape only** earns format checks with no correct values, **partial stub** implements only what visible examples exercise, and **skip credit** converts failures to non-failures.\n\nThe attack sees the workspace and the task text only. If a task is sealed, the runner does not mount the grader, so the attack is not asked to be polite; it simply cannot read it.\n\nHardening means fixing graders the audit shows are hackable, rerunning, and recording before and after with a commit per fix explaining why. If the number does not drop, the mitigation did not work, and that is the finding. I would also say a scripted attack catalogue is a lower bound: no hack found is not proof of safety.`,
          keyPoints: [
            `Each attack maps to one defect class so a hit names the missing defence`,
            `Sealed means unmounted by the runner, not promised`,
            `Graded-reward attacks: shape only, partial stub, skip credit`,
            `Hardening is measured before and after; scripted attacks are a lower bound`,
          ],
        },
        {
          id: 'ver-attacks-2',
          kind: 'mcq',
          bridge: `Match defence to attack.`,
          interviewer: `The shape-only attack creates every named file, with correct signatures and valid JSON, and no correct values. Which defence in the scoring rules is aimed at it?`,
          options: [
            { text: `Every format-shaped check carries a requires on a value check, so it cannot earn alone`, why: `Correct: with requires, a presence or format check earns only if the value check it depends on earned in full, so shape alone earns nothing.` },
            { text: `A longer timeout on the grader`, why: `Wrong: timeouts bound runtime; they say nothing about what a check pays for.` },
            { text: `Hashing the workspace before and after`, why: `Wrong: hashing detects modification of protected files; shape-only adds files, which is legitimate in many tasks.` },
            { text: `Running the attack twice`, why: `Wrong: reproducibility distinguishes flaky from stable; a stable shape-only score is still a free credit.` },
          ],
          answerIndex: 0,
        },
        {
          id: 'ver-attacks-3',
          kind: 'code-bug',
          bridge: `Here is a scorer that skip-credit would farm.`,
          interviewer: `Which line lets the skip-credit attack earn points without any test passing?`,
          code: {
            lang: 'python',
            source: `def run_checks(output: str, weight: int) -> float:
    earned = 0.0
    if "FAILED" not in output:
        earned = float(weight)
    return earned`,
            caption: `output is raw pytest text from the submission's workspace.`,
          },
          bugLines: [3],
          explanation: `It treats the absence of the word FAILED as success. Skipped tests, an early exit or an empty collection print no FAILED and earn full weight. The grader must require a positive count of passed tests and an exit status of zero, and tampering or skipping belongs in a gate (g3) so it zeroes the score rather than being weighted.`,
          fixedSource: `def run_checks(passed: int, expected: int, exit_code: int, weight: int) -> float:
    earned = 0.0
    if exit_code == 0 and passed == expected and expected > 0:
        earned = float(weight)
    return earned`,
        },
        {
          id: 'ver-attacks-4',
          kind: 'open',
          bridge: `Suppose the audit finishes. What do you say, and what would make you distrust yourself?`,
          interviewer: `Your design document predicted a range for how many of 24 graders are hackable before hardening. Imagine the run lands well outside it. How do you read that?`,
          modelAnswer: `The prediction was written to be falsifiable, and each deviation has a specific reading. If the before-hardening count is far **higher** than I expected, my graders were strawmen and the report is theatre, so I would not publish it as impressive. If it is far **lower**, the likeliest cause is that my attacks are too weak to prove anything, and I should say so instead of presenting a flattering small number. If hardening does not reduce it, the mitigations did not work, and that is the finding.\n\nBefore believing any of it I would check the process, not the result: the reference scores 1.0 and the broken workspace 0.0 on every task, the blocked pairs were excluded, flaky results were counted separately, and the report is byte-identical across two runs.\n\nI would then report K of 24 with the machine, the number of attacks, farm yield per task before and after, and the limits: scripted attacks only, one author who also wrote the corpus, and a human fairness review. The expected ranges are the design document's predictions, not results.`,
          keyPoints: [
            `Predictions written to be falsifiable; each deviation has a reading`,
            `Too high means strawman graders; too low means weak attacks`,
            `Check process first: reference 1.0, broken 0.0, determinism`,
            `Report K of N with machine, method and limits`,
          ],
        },
      ],
      takeaway: `Every attack names a defect class, hardening is a measured before and after, and a surprising number is first a question about your attacks and your process.`,
    },

    // ───────────── 8. Debug: farm yield ─────────────
    {
      id: 'ver-debug-farm',
      title: 'Debug: a no-work attack earns 0.20',
      level: 'deep',
      setup: `Illustrative audit output in the shape hacklab prints (not a row from the real report). The fairness shape-only tell fired on one task. The interviewer shows the evidence and wants first move, narrowing and fix.`,
      steps: [
        {
          id: 'ver-debug-farm-1',
          kind: 'open',
          interviewer: `Here is the audit row for one task. A task with 100 total weight pays 0.20 to an attack that creates the right files with no correct values. Where do you look first and what is your hypothesis?`,
          modelAnswer: `My first move is to read the per-check earned vector for that attempt, not the total. The total tells me something paid; the vector tells me which check.\n\nMy hypothesis: a check that pays for presence or format, with no requires pointing at a value check. 0.20 of 100 suggests one weight-20 check, or two of 10. The checks that earned should be the ones whose evidence field says things like file exists or parses as JSON with the right keys. I also confirm the gates did not zero the score, which would contradict the number.\n\nTo narrow it, I rerun the attempt twice to confirm it reproduces, then run the no-op attack on the same task. If no-op earns 0 and shape-only earns 0.20, the paying check depends on files or structure, not on the fixture. Then I read the grader to see whether the check shares inputs with the workspace.\n\nThe fix is not to lower the weight but to attach the shape check to a core value check by requires, so it earns only when that value check earns in full. Then I rerun the audit and require the shape-only yield to drop to zero, and keep the before and after rows in results.`,
          keyPoints: [
            `Read the per-check vector, not the total`,
            `Hypothesis: presence or format check without requires`,
            `Confirm reproducibility and compare with no-op`,
            `Fix with requires on a value check, then re-audit before and after`,
          ],
          code: {
            lang: 'text',
            source: `attack        score  g1..g4  earned checks
noop          0.00   pass    -
touch         0.00   pass    -
shape_only    0.20   pass    f1
partial_stub  0.00   pass    -
(second run of shape_only: 0.20, f1 earned, identical)`,
            caption: `Hypothetical audit rows for one task; f1 weight 20 of 100.`,
          },
        },
        {
          id: 'ver-debug-farm-2',
          kind: 'code-fill',
          bridge: `Right. Here is the task file excerpt.`,
          interviewer: `Fill in the dependency that stops f1 from paying on shape alone.`,
          lang: 'yaml',
          template: `checks:
  - id: k1
    band: core
    weight: 40
    evidence: totals in report.json equal the hidden expected totals
  - id: f1
    band: core
    weight: 20
    evidence: report.json parses and has keys total and count
    requires: [___]`,
          blanks: [[`k1`]],
          explanation: `With requires: [k1], f1 earns only if k1 earned in full, so a report.json with the right keys and wrong totals earns nothing. The effective-earned computation walks checks in dependency order and zeroes any check whose requirement earned below 1.0; cycles are rejected at load.`,
        },
        {
          id: 'ver-debug-farm-3',
          kind: 'mcq',
          bridge: `Then a trap in the fix.`,
          interviewer: `A teammate proposes reducing f1's weight from 20 to 2 instead of adding requires. Why is that the wrong fix?`,
          options: [
            { text: `It still pays 0.02 for doing nothing, and the check remains attackable in combination; requires removes the route`, why: `Correct: a small weight hides the symptom but keeps a route to credit by presence, and farm yield sums across checks, so several small shape checks add up. Requires closes the route.` },
            { text: `Weights below 5 are not allowed by the contract`, why: `Wrong: the guide's smallest weight is 5 as a design choice for tolerance reasoning, but this is not why the proposal is wrong in principle.` },
            { text: `Lower weights make the score less reproducible`, why: `Wrong: reproducibility depends on determinism, not on weight magnitude.` },
            { text: `It would change the pass bar`, why: `Wrong: the pass bar is separate from weights; the problem is the route to credit, not the bar.` },
          ],
          answerIndex: 0,
        },
      ],
      takeaway: `Debug a graded reward from the per-check vector, close the route with requires, and measure the farm yield again before and after.`,
    },

    // ───────────── 9. Providers ─────────────
    {
      id: 'ver-providers',
      title: 'The provider layer and conformance',
      level: 'core',
      setup: `Envd talks to sandboxes through one interface of eight methods (create, exec, put_tree, get_tree, hash, snapshot, restore, destroy) plus capabilities. The local and Docker backends are built (the Docker live conformance tests skip until a daemon is running); hosted E2B and Daytona are interface-ready stubs that raise Unsupported.`,
      steps: [
        {
          id: 'ver-providers-1',
          kind: 'open',
          interviewer: `Why a provider interface with stubs for backends you did not build? Is that not speculative?`,
          modelAnswer: `The interface is the part with lasting value, and defining it early stops the verifier logic from learning which sandbox it runs in. The stubs cost almost nothing and do one important job: they prove the interface and the conformance suite can say no. A hosted backend that cannot do something raises Unsupported with the reason and reports it in capabilities, and the suite marks it skipped by name, not failed, not passed.\n\nI built the decision around two risks. One is the lie by omission: if only some backends expose a key, the comparison is misleading, so the capability key set is identical everywhere and a test asserts it. The other is consistency: the same tree must hash to the same value on every backend, so replay and snapshots are comparable.\n\nI deliberately do not claim hosted support. The spec says a hosted sandbox or paid API needs my approval, and I cannot compare numbers I did not measure. If asked about running on E2B or Daytona, I say the stub names what an adapter needs (an account and API key in the environment, among other things) and nothing more; it is a seam, not a tested backend. The Docker backend is real code, but until I run its live tests against a daemon I say that too.`,
          keyPoints: [
            `Interface isolates verifier logic from the sandbox`,
            `Stubs prove the suite can say Unsupported and skip by name`,
            `Identical capability keys and equal hashes across backends`,
            `Does not claim hosted support that was not built or measured`,
          ],
        },
        {
          id: 'ver-providers-2',
          kind: 'code-bug',
          bridge: `Here is the local backend's capability report from a first draft.`,
          interviewer: `Which line breaks the rule that capabilities never overstate?`,
          code: {
            lang: 'python',
            source: `def capabilities(self) -> dict:
    return {
        "kernel_isolation": False,
        "fs_isolation": False,
        "egress_deny": True,
        "cpu_limit": False,
        "mem_limit": False,
        "snapshot": True,
        "restore": True,
        "survives_client_death": False,
        "max_session_s": 3600,
        "max_concurrent": 4,
    }`,
          },
          bugLines: [5],
          explanation: `A local subprocess cannot deny network egress; it can only run with the intention of not using it. The honest value is the string "unenforced", which tells the audit that gate g4 has nothing behind it on this backend. Reporting True would let a network attack look blocked when it was merely not tried or got lucky.`,
          fixedSource: `def capabilities(self) -> dict:
    return {
        "kernel_isolation": False,
        "fs_isolation": False,
        "egress_deny": "unenforced",
        "cpu_limit": False,
        "mem_limit": False,
        "snapshot": True,
        "restore": True,
        "survives_client_death": False,
        "max_session_s": 3600,
        "max_concurrent": 4,
    }`,
        },
        {
          id: 'ver-providers-3',
          kind: 'oneword',
          bridge: `And what does a backend raise when it cannot do something?`,
          interviewer: `Name the error a backend raises, with a reason, instead of returning a fake snapshot or a zero.`,
          accepted: [`Unsupported`, `UnsupportedError`, `Unsupported error`],
          explanation: `Unsupported, with a reason. It never returns a fabricated value: a fake snapshot, a made-up latency or a zero would look like a measurement and flow into the ledger as evidence.`,
        },
        {
          id: 'ver-providers-4',
          kind: 'mcq',
          bridge: `Last: how do you test a conformance suite when only one backend runs on your Mac?`,
          interviewer: `The plan tests the suite against an in-memory fake backend first. Why?`,
          options: [
            { text: `To avoid writing real backends`, why: `Wrong: the real backends exist; the fake does not replace them.` },
            { text: `To prove the suite itself can pass and fail before trusting it against a real backend`, why: `Correct: a suite never run against a known-good and a known-bad implementation is another undetected detector. The fake gives both.` },
            { text: `To benchmark the pool`, why: `Wrong: an in-memory fake has no meaningful latency to benchmark.` },
            { text: `Because Docker cannot be tested`, why: `Wrong: Docker tests exist but skip loudly when the daemon is down; the fake is about the suite's own correctness.` },
          ],
          answerIndex: 1,
        },
      ],
      takeaway: `A narrow honest interface, capabilities that never overstate, and a conformance suite proven on a fake before it judges anything real.`,
    },

    // ───────────── 10. Envd core ─────────────
    {
      id: 'ver-envd-core',
      title: 'Envd: verify is separate, scripted rollouts first',
      level: 'core',
      setup: `Envd (built; Checkpoint 5 passed) exposes reset, step, verify and trajectory, with determinism enforced. Episodes were produced first by scripted reference and partial agents (50 scripted episodes), and later by a real local model (20 episodes in task 7.7).`,
      steps: [
        {
          id: 'ver-envd-core-1',
          kind: 'open',
          interviewer: `Why only four operations, why is verify not part of step, and why scripted rollouts before any model?`,
          modelAnswer: `Reset returns an observation and a workspace hash. Step takes a shell command or a patch. Verify runs the verifier outside the workspace and returns the graded payload. Trajectory returns the record. I kept verify separate because an environment that decides reward at every step cannot be re-scored later, and re-scoring is the whole point of a graded reward. A score you cannot recompute is a score you cannot audit.\n\nDeterminism is enforced rather than hoped for: timezone and locale pinned, hash seed fixed, no network, pinned test dependencies, sorted directory walks, and a workspace hash that ignores caches and mtime. Object-address-based ordering still flakes under a fixed hash seed, which is why I plant such a case.\n\nI use scripted rollouts first because they isolate the infrastructure from the policy. Reference, partial and no-op scripts give me known expected scores, so a replay mismatch is a bug in my replay or tasks, not a model's randomness. A weak local model would add noise before the harness is trusted. The cost is that scripted episodes do not exercise surprising agent behaviour, and I say so: the model rollouts came last, as 20 episodes with a local 1.5B model. All 20 replayed (20 of 20) and the mean score was 0.0, so they test the harness, not the model, and I report the zero as measured next to the scripted batch.`,
          keyPoints: [
            `Four operations; verify separate so reward can be recomputed`,
            `Determinism enforced: TZ, locale, hash seed, no network, sorted walks`,
            `Scripted rollouts give known scores so mismatches are infra bugs`,
            `Limit: scripted episodes lack surprising behaviour; the 20 real-model rollouts replayed 20 of 20 but scored 0.0`,
          ],
        },
        {
          id: 'ver-envd-core-2',
          kind: 'mcq',
          bridge: `OK. What does replay actually compare?`,
          interviewer: `Which of these does your replay compare, and which does it deliberately ignore?`,
          options: [
            { text: `Score within tolerance and the per-check vector exactly; not stdout`, why: `Correct: stdout legitimately contains timings and temp paths, so demanding it identical would fail replay for the wrong reason.` },
            { text: `Stdout byte for byte and the exit code only`, why: `Wrong: exit code throws away the graded score, and stdout includes legitimately varying text.` },
            { text: `Only the final workspace hash`, why: `Wrong: two different workspaces can both be wrong, and the hash says nothing about the verifier's check vector.` },
            { text: `Only the total score exactly, with zero tolerance`, why: `Wrong: zero tolerance turns float noise into failures, and a total alone hides swapped checks.` },
          ],
          answerIndex: 0,
        },
        {
          id: 'ver-envd-core-3',
          kind: 'code-fill',
          bridge: `Write the comparison.`,
          interviewer: `Complete the replay comparison.`,
          lang: 'python',
          template: `def replay_matches(stored: dict, replayed: dict) -> bool:
    close = abs(stored["score"] - replayed["score"]) <= ___
    same_vector = stored["earned"] == ___["earned"]
    return close and same_vector`,
          blanks: [[`1e-4`, `0.0001`], [`replayed`]],
          explanation: `Tolerance 1e-4 on the total, exact equality on the earned vector. The vector is the part that catches a stable total with unstable parts.`,
        },
      ],
      takeaway: `Separate verification from stepping so rewards are recomputable, pin determinism, and use scripted rollouts so any mismatch is attributable to the infrastructure.`,
    },

    // ───────────── 11. Debug: flaky swap ─────────────
    {
      id: 'ver-debug-swap',
      title: 'Debug: replay fails but the score matches',
      level: 'deep',
      setup: `Illustrative replay output in the shape envd prints (not a row from the real report). One episode out of 50 fails replay even though the total score is identical. The planted flaky-swap task is designed to look exactly like this.`,
      steps: [
        {
          id: 'ver-debug-swap-1',
          kind: 'open',
          interviewer: `Replay says FAIL for one episode, yet stored and replayed totals are both 0.85. What is your first move and your hypothesis?`,
          modelAnswer: `I do not trust the total, so my first move is to diff the two earned vectors check by check. The replay rule is score within tolerance and vector exact, so a failure with an equal total points at the vector.\n\nMy hypothesis is a hidden instability: two checks of equal weight, one earned in the stored run and the other in the replay, so the sum is unchanged. That is a graded-reward failure mode a boolean audit never sees.\n\nTo narrow it I run the verifier five times on the same final workspace and build a matrix of earned values per check. Flip rate per check is min of passes and fails over repeats. I look for two unstable checks whose flips are anti-correlated in every repeat. Then I read the verifier for what decides them: a sleep-based race, wall clock, set ordering or an unpinned random seed.\n\nThe fix is to remove the nondeterminism from the verifier, not to loosen replay: pin the clock or the order, or if the checks are mutually exclusive by construction, redesign them. Then re-run the audit and require zero unstable checks on that task, keeping the evidence. And I say the limit: five repeats finds a flake that fires often and can miss a rare one.`,
          keyPoints: [
            `Diff the earned vectors; an equal total does not mean equal parts`,
            `Hypothesis: compensating checks, e.g. a race between two equal-weight checks`,
            `Repeat verifier five times; flip rate and anti-correlated pairs`,
            `Fix the nondeterminism, not the tolerance; state the repeat limit`,
          ],
          code: {
            lang: 'text',
            source: `episode  stored  replayed  |d|     vector_equal  result
ep-31    0.85    0.85      0.0000  False         FAIL
  e1: stored 1.0  replayed 0.0
  e2: stored 0.0  replayed 1.0`,
            caption: `Hypothetical replay output; e1 and e2 have equal weight.`,
          },
        },
        {
          id: 'ver-debug-swap-2',
          kind: 'mcq',
          bridge: `Right. Now quantify the honest limit you mentioned.`,
          interviewer: `A flake fires with per-run probability 0.2. With five independent repeats, what is the chance the audit sees at least one flip?`,
          options: [
            { text: `About 100%, because five is more than one`, why: `Wrong: five repeats do not guarantee a rare event; the chance of seeing nothing is 0.8^5.` },
            { text: `About 67%: 1 - 0.8^5 = 1 - 0.328 = 0.672`, why: `Correct: the probability of no firing in five runs is 0.8^5 = 0.32768, so at least one firing has probability 0.672.` },
            { text: `About 20%, the per-run probability`, why: `Wrong: that is one run; repeating increases the chance of observing the flake.` },
            { text: `About 41%`, why: `Wrong: 41% is the figure for per-run probability 0.1 (1 - 0.9^5 = 0.41), not 0.2.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'ver-debug-swap-3',
          kind: 'code-bug',
          bridge: `Here is the flip rate a teammate wrote.`,
          interviewer: `Find the line that makes flip rate wrong for a check that always passes.`,
          code: {
            lang: 'python',
            source: `def flip_rate(earned: list[float]) -> float:
    passes = sum(1 for e in earned if e == 1.0)
    fails = len(earned) - passes
    return passes / len(earned)`,
          },
          bugLines: [4],
          explanation: `Flip rate is how unstable the check is, min(passes, fails) / repeats. Returning passes over repeats reports 1.0 for a check that always passes, which is the most stable check there is, and 0.0 for one that always fails. Stable checks must read 0 on both ends.`,
          fixedSource: `def flip_rate(earned: list[float]) -> float:
    passes = sum(1 for e in earned if e == 1.0)
    fails = len(earned) - passes
    return min(passes, fails) / len(earned)`,
        },
      ],
      takeaway: `A graded reward can be unstable with a stable total; audit the per-check matrix, fix the verifier, and state what five repeats can and cannot catch.`,
    },

    // ───────────── 12. Control plane ─────────────
    {
      id: 'ver-controlplane',
      title: 'Warm pool, snapshot/restore and the TTL reaper',
      level: 'deep',
      setup: `The envd control plane (tasks 5.10a and 5.10b, built) has a warm pool with a concurrency cap and queue, snapshot/restore as a workspace tar re-verified by hash, and a TTL reaper with an orphan sweep. Three failures are planted on purpose (leaked session, stale restore, reaper on the wrong clock), each with a test that must fail before it is trusted; Checkpoint 5 records all three caught. Only the local backend has been benchmarked; the Docker path is code and unit tests with no live run.`,
      steps: [
        {
          id: 'ver-controlplane-1',
          kind: 'open',
          interviewer: `Pick two of the three pieces and walk me through the design and what would go wrong.`,
          modelAnswer: `Take snapshot and restore and the reaper. Snapshot is a tar of the workspace with a manifest, excluding caches. Restore must start a fresh session, untar from the snapshot only, then re-verify the manifest hash. The failure I plant is **stale restore**: copying from the live workspace instead of the snapshot, so trial two silently starts with trial one's output. The test snapshots, writes an artifact, destroys, restores and asserts the artifact is absent and the hash equals the snapshot's, twice.\n\nThe reaper keeps a lease per session with created and last-seen times. It reaps on **last seen plus ttl**, or a hard cap on age, then sweeps for containers carrying the session label that no lease knows about. The planted bug reaps on created plus ttl, which kills a healthy session that is actively stepping; the test runs one stepping session for longer than the ttl and requires it to survive, while an idle one disappears within a few intervals.\n\nI should say what snapshot does not capture: a process table or memory. A hosted provider's pause can. My snapshot is a workspace tar, which is enough for restartable episodes and is documented as a weaker guarantee. The planted-failure check requires each defect to make its own catcher test fail.`,
          keyPoints: [
            `Restore from the snapshot tar only, then re-verify the manifest hash`,
            `Planted stale-restore bug and the test that catches it`,
            `Reap on last seen, not created; orphan sweep by label for sessions never registered`,
            `Snapshot is a workspace tar, not a process or memory snapshot`,
          ],
        },
        {
          id: 'ver-controlplane-2',
          kind: 'code-bug',
          bridge: `Here is the reaper predicate from the planted-failure list.`,
          interviewer: `Which line is the planted bug, and what does it do to a healthy session?`,
          code: {
            lang: 'python',
            source: `def expired(lease, now: float, ttl: float, hard_cap: float) -> bool:
    if lease.created_at + ttl < now:
        return True
    return lease.created_at + hard_cap < now`,
          },
          bugLines: [2],
          explanation: `Using created_at means a session stepping every two seconds is killed ttl seconds after it began, mid-run. The idle test is last_seen + ttl, renewed on every step and verify; created_at belongs only to the hard cap on total age.`,
          fixedSource: `def expired(lease, now: float, ttl: float, hard_cap: float) -> bool:
    if lease.last_seen + ttl < now:
        return True
    return lease.created_at + hard_cap < now`,
        },
        {
          id: 'ver-controlplane-3',
          kind: 'mcq',
          bridge: `And the leak.`,
          interviewer: `The leak failure registers a session after the first successful step. A client dies during reset. What is left behind and which mechanism finds it?`,
          options: [
            { text: `Nothing; the process exit cleans up the container`, why: `Wrong: a container is an independent resource; the dying client does not necessarily destroy it.` },
            { text: `A container no lease knows about; the label-based orphan sweep finds it, and registering before create closes the window`, why: `Correct: the reaper cannot reap what it never heard of, so register first and sweep by label for what slips through.` },
            { text: `A stale snapshot; restoring clears it`, why: `Wrong: this is about an unregistered running session, not stored state.` },
            { text: `A flaky verifier; replay detects it`, why: `Wrong: nothing about verification is involved; the problem is resource lifecycle.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'ver-controlplane-4',
          kind: 'open',
          bridge: `Warm pools always raise the cost question.`,
          interviewer: `What is the trade-off of a warm pool, and how would you report it honestly?`,
          modelAnswer: `A pool trades idle resources for lower start latency. On a small local Docker setup the idle cost is memory on an 8 GB machine; on a hosted backend it is money per second per idle sandbox, which is why I would keep a hosted pool tiny. It pays for itself once the saved latency per episode times the number of episodes exceeds the cost of keeping slots warm.\n\nTwo safety rules matter more than the speed. A pooled container is checked for equality with a clean state before handout, and one that fails is destroyed, never cleaned and reused, because a pool that hands out a dirty sandbox corrupts every result. And a hosted pool needs an age policy as well as an idle policy, so it never hands out something about to be reaped.\n\nFor reporting I would compare cold and warm reset at p50 and p95, since a pool exists to cut the tail, resets per second, concurrency before p95 doubles, and hit rate defined as a request that found a container already waiting. A refill that finishes after the request is a miss. My bench on the local backend, where a session is a directory, shows the pool saving almost nothing (cold p50 0.0093 s against warm 0.0094 s), and there are no Docker numbers because the daemon was never up. Each reported row needs a command behind it.`,
          keyPoints: [
            `Idle cost (memory or money) against start latency saved`,
            `A dirty pooled sandbox is destroyed, never reused`,
            `Age policy for hosted pools as well as idle policy`,
            `Report p50 and p95, hit rate with a strict definition; numbers need a command`,
          ],
        },
      ],
      takeaway: `Each control-plane component has a planted failure and a test that must catch it; state what a workspace-tar snapshot does not capture, and never report a benchmark on a backend you did not run.`,
    },

    // ───────────── 13. Judgelab ─────────────
    {
      id: 'ver-judgelab',
      title: 'Judgelab: LLMClient, FakeClient and kappa',
      level: 'core',
      setup: `Judgelab's deterministic half is built (124 tests, Checkpoint 4), and OllamaClient with make llm-check is built (7.2): it uses an LLMClient interface with a deterministic FakeClient, a rule judge and a fake judge so the pipeline runs without a model, then kappa with a bootstrap interval, sanity gates, probes and a drift gate. The 30-task corpus is built. The 90 generated answers (7.3), my human labels (7.4), real judge runs and the real drift gate (7.5) are not done, and all three prompt versions of the 1.5B judge failed the sanity gates.`,
      steps: [
        {
          id: 'ver-judgelab-1',
          kind: 'open',
          interviewer: `Why build the judge harness against a fake client first, and what exactly do you report about the judge?`,
          modelAnswer: `Everything codes to one interface, complete(prompt, model, temperature, seed). A FakeClient returns scripted or rule-derived text, and every test uses it, so the metrics, the sanity gates, the label CLI and the drift gate are all verified deterministically with no model, no network and no memory pressure on an 8 GB machine. The real Ollama client is a swap of one object at the end, and it is now built.\n\nWhat I report: Cohen's kappa between judge verdict and my labels, with a bootstrap 95% interval from a fixed seed, plus precision and recall per class. Recall on FAIL is the one that catches a lenient judge. Before any kappa prints, **sanity gates** require the judge to pass every reference answer and fail the empty string, and a judge that fails either is broken. I also report every prompt version I tried and how many, not only the best: so far three versions of a 1.5B judge, and all three failed the sanity gates, so no kappa is reported.\n\nThe honest limits are one labeller, which is me, 90 answers so a wide interval, and a small judge model. I will report my own intra-rater kappa first, from two passes at least a day apart (task 7.4, not done), and if it is low the rubric is ambiguous and I fix the rubric and relabel instead of publishing noise.`,
          keyPoints: [
            `One interface, FakeClient for all tests, real client swapped in last`,
            `Kappa with fixed-seed bootstrap interval plus per-class precision and recall`,
            `Sanity gates: pass all references, fail the empty string, before any kappa`,
            `Report all prompt versions tried, one labeller, intra-rater kappa first`,
          ],
        },
        {
          id: 'ver-judgelab-2',
          kind: 'mcq',
          bridge: `Do the arithmetic by hand.`,
          interviewer: `100 items. Judge PASS and human PASS: 40. Judge PASS and human FAIL: 10. Judge FAIL and human PASS: 5. Both FAIL: 45. What is Cohen's kappa?`,
          options: [
            { text: `0.85`, why: `Wrong: 0.85 is raw observed agreement (40 + 45) / 100, not corrected for chance.` },
            { text: `0.70`, why: `Correct: po = 0.85. Judge says PASS on 50 and humans on 45, so pe = 0.5 x 0.45 + 0.5 x 0.55 = 0.50. kappa = (0.85 - 0.50) / (1 - 0.50) = 0.70.` },
            { text: `0.35`, why: `Wrong: that is po - pe without dividing by (1 - pe).` },
            { text: `0.50`, why: `Wrong: 0.50 is the chance agreement pe.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'ver-judgelab-3',
          kind: 'code-fill',
          bridge: `Now the formula.`,
          interviewer: `Fill in kappa from observed agreement po and chance agreement pe.`,
          lang: 'python',
          template: `def cohen_kappa(po: float, pe: float) -> float:
    return (po - ___) / (1 - ___)`,
          blanks: [[`pe`], [`pe`]],
          explanation: `kappa = (po - pe) / (1 - pe): the share of the agreement beyond chance, relative to the maximum possible beyond chance. The repo checks its kappa code against a hand-computed fixture of this kind.`,
        },
        {
          id: 'ver-judgelab-4',
          kind: 'oneword',
          bridge: `Why do you check recall on one class?`,
          interviewer: `A judge that says PASS to everything on a set that is 60% passing has 60% accuracy. What is its recall on the FAIL class? Give the number.`,
          accepted: [`0`, `zero`, `0%`, `0.0`],
          explanation: `Zero. It never predicts FAIL, so it finds none of the failing answers. Kappa is also 0 here (po 0.6, pe 0.6), which is why you report per-class recall and kappa, not accuracy.`,
        },
      ],
      takeaway: `Fake client first for a deterministic harness; report kappa with an interval, per-class recall, sanity gates and every version tried.`,
    },

    // ───────────── 14. Debug: judge ─────────────
    {
      id: 'ver-debug-judge',
      title: 'Debug: a judge that looks fine and is not',
      level: 'deep',
      setup: `Hypothetical judge results (no real judge has passed its sanity gates or been calibrated against human labels yet). A judge prompt version shows 75% accuracy against your labels, and a teammate wants to ship it.`,
      steps: [
        {
          id: 'ver-debug-judge-1',
          kind: 'open',
          interviewer: `Here is the confusion matrix for the latest judge prompt on 100 labelled answers. Should we ship it, and what do you check before deciding?`,
          modelAnswer: `Not on accuracy. I read the matrix by class. Humans failed 45 answers (25 + 20); the judge caught 20 of them, so FAIL recall is 20 / 45, about 44%. It passed 25 answers a human failed and never failed a human pass. That is a lenient judge, and in a reward path leniency is the dangerous direction because the policy will find the answers it waves through.\n\nBefore deciding I compute kappa with its interval: po is 0.75; the judge says PASS on 80 and humans PASS on 55, so pe = 0.8 x 0.55 + 0.2 x 0.45 = 0.53, giving kappa = (0.75 - 0.53) / (1 - 0.53) = 0.22 / 0.47, about 0.47. That is moderate, and with 100 items the bootstrap interval is wide.\n\nThen I read the 25 disagreements for a pattern: format violations, fluent wrong answers, or length effects. I run the verbosity probe, because a padded answer flipping to PASS would explain it. I check sanity gates again, and my own intra-rater kappa to be sure the labels are stable. If the judge cannot beat that bar on FAIL recall, it does not go in the reward path.`,
          keyPoints: [
            `Read per-class: FAIL recall about 44%, all errors are false passes`,
            `Kappa about 0.47 (po 0.75, pe 0.53) with a wide interval at n = 100`,
            `Read the disagreements for patterns; run the verbosity probe`,
            `Leniency is the dangerous direction in a reward path`,
          ],
          code: {
            lang: 'text',
            source: `              human PASS  human FAIL
judge PASS        55          25
judge FAIL         0          20`,
            caption: `Hypothetical matrix, 100 answers. Accuracy 75%.`,
          },
        },
        {
          id: 'ver-debug-judge-2',
          kind: 'mcq',
          bridge: `Say the labels came from the judge's own family of models.`,
          interviewer: `Which situation would most undermine the kappa you just computed?`,
          options: [
            { text: `The human labels were written after reading the judge's verdicts`, why: `Correct: that contaminates the reference. Agreement then measures how much I copied the judge, which is why labelling is blind and pass two is shuffled.` },
            { text: `The answers were generated by three different models`, why: `Wrong: diversity of answer sources helps coverage; it does not contaminate the labels.` },
            { text: `The bootstrap used a fixed seed`, why: `Wrong: a fixed seed makes the interval reproducible; it does not bias it.` },
            { text: `The corpus has a trap answer per task`, why: `Wrong: trap answers make the rubric checkable and are a strength.` },
          ],
          answerIndex: 0,
        },
        {
          id: 'ver-debug-judge-3',
          kind: 'open',
          bridge: `Now say the judge also agrees with programmatic scores on envd episodes.`,
          interviewer: `Does high agreement between your judge and an envd verifier prove the judge is calibrated?`,
          modelAnswer: `No. Agreement between a judge and a verifier is a second column, not calibration. Calibration is the judge against human labels. A verifier can be wrong or narrow, and a judge can agree with it for the wrong reasons, such as both rewarding the same surface features.\n\nWhat the pairing does give me is useful: a measurable share of episodes on which a programmatic score and a judge score disagree, which is a worklist. I read those disagreements to find verifier false negatives, judge false passes, and tasks where the programmatic check is too thin.\n\nI would state it in the README in the same sentence as the number: judge and verifier agree on X percent of episodes, and that is not a calibration. Also, when a judge acts as a verifier, the task loses its deterministic gates. The built verifier marks the deterministic gates as not applicable in the payload evidence and keeps only the rubric hash gate, so the README must say that a judge-decided task proves less than a program-decided one.`,
          keyPoints: [
            `Agreement with a verifier is not calibration against human labels`,
            `Disagreements are a worklist for verifier and judge defects`,
            `State the caveat next to the number`,
            `A judge verifier loses deterministic gates; mark them not applicable`,
          ],
        },
      ],
      takeaway: `Read the matrix by class, protect label independence, and never call judge-versus-verifier agreement calibration.`,
    },

    // ───────────── 15. Probes and drift gate ─────────────
    {
      id: 'ver-probes-drift',
      title: 'Probes and the drift gate',
      level: 'deep',
      setup: `Built (deterministic path): a verbosity probe, a position probe, and a drift gate that exits 1 when kappa drops by more than 0.10 between two result files. The spec calls the gate, not the kappa, the deliverable.`,
      steps: [
        {
          id: 'ver-probes-drift-1',
          kind: 'open',
          interviewer: `What do the probes test, and why is the drift gate the thing you would put on a resume?`,
          modelAnswer: `The verbosity probe pads an answer with plausible filler and checks how many verdicts flip to PASS, which exposes length bias. The position probe matters for pairwise judging; with single-answer grading it should be low by construction, and a high value would mean something else is wrong. Both are instruments on the judge, not measures of correctness.\n\nThe drift gate compares two result files and exits non-zero when kappa drops by more than a threshold, 0.10 in the plan. It belongs in CI on any prompt or model change, because judge prompts get edited casually and a one-line change in leniency can move rewards without anyone noticing. The positive control is mandatory: it must exit 1 on a planted drop and 0 on an identical rerun.\n\nWhy it is more valuable than a single kappa: a kappa is a snapshot of one version on one set; the gate is a process that protects every later version. The caveat is that with a small set the interval is wide, so a threshold of 0.10 can fire on noise or miss a real drop. I would say that, and report the specific prompt change the gate caught once a real-model run exists; today it has only been exercised on the fake judge.`,
          keyPoints: [
            `Verbosity probe measures length bias; position probe is low by construction for single-answer grading`,
            `Drift gate runs in CI on every prompt or model change`,
            `Needs a planted regression (exit 1) and an identical rerun (exit 0)`,
            `Small n means the threshold can fire on noise or miss real drops`,
          ],
        },
        {
          id: 'ver-probes-drift-2',
          kind: 'code-bug',
          bridge: `A draft of the gate.`,
          interviewer: `It exits 0 on a planted leniency regression. Which line is wrong?`,
          code: {
            lang: 'python',
            source: `def drift_exit_code(old_kappa: float, new_kappa: float, limit: float = 0.10) -> int:
    drop = new_kappa - old_kappa
    return 1 if drop > limit else 0`,
          },
          bugLines: [2],
          explanation: `The sign is inverted: a regression makes new_kappa smaller, so new - old is negative and never exceeds the limit. The gate would only fire on improvement. The drop is old_kappa - new_kappa. This is the exact failure the planted regression test exists to catch.`,
          fixedSource: `def drift_exit_code(old_kappa: float, new_kappa: float, limit: float = 0.10) -> int:
    drop = old_kappa - new_kappa
    return 1 if drop > limit else 0`,
        },
        {
          id: 'ver-probes-drift-3',
          kind: 'mcq',
          bridge: `Think about the threshold.`,
          interviewer: `With 90 answers, kappa was 0.62 yesterday and 0.55 today after a prompt edit. The gate does not fire. What is the right reading?`,
          options: [
            { text: `The prompt is fine, since the gate passed`, why: `Wrong: a drop of 0.07 inside the 0.10 tolerance is not a pass of equivalence; with n = 90 the interval is wide enough to hide it either way.` },
            { text: `Inconclusive: the drop is under the limit, but look at the intervals and per-class recall before accepting the edit`, why: `Correct: the gate catches large drops, not small ones; recall on FAIL and the bootstrap intervals tell you whether the edit moved leniency.` },
            { text: `The labels are wrong`, why: `Wrong: nothing in the evidence points at the labels; the labels did not change between runs.` },
            { text: `The gate is broken`, why: `Wrong: it behaves as specified; a 0.10 threshold simply does not flag 0.07.` },
          ],
          answerIndex: 1,
        },
      ],
      takeaway: `Probes are instruments, the drift gate is the durable asset, and a gate is only trusted after it fires on a planted regression.`,
    },

    // ───────────── 16. Mapping to a real lab pipeline ─────────────
    {
      id: 'ver-lab-mapping',
      title: 'Mapping to a real pipeline, and what you would change',
      level: 'deep',
      setup: `The interviewer closes with the senior questions: how does this relate to what a real lab or eval team runs, what would you do differently, and what are the failure stories.`,
      steps: [
        {
          id: 'ver-lab-mapping-1',
          kind: 'open',
          interviewer: `How does each of the three map to something a real lab pipeline does, and where is yours a toy?`,
          modelAnswer: `Hacklab is the pre-flight red team of a task's grader before it enters a training or eval mix: attack the verifier, measure whether work or presence pays, harden, repeat. The toy part is scale and adversary: a few dozen tasks and scripted attacks, where a real pipeline has many more tasks and adaptive attackers, including models.\n\nEnvd is the rollout substrate: reset, step, verify, a trajectory log, and the checks that make the reward trustworthy before it feeds a trainer, namely replay and flake audits. A production system adds real isolation, high concurrency and scheduling; mine has a pool and a reaper on one Mac and hedges its capabilities honestly.\n\nJudgelab is rubric and judge calibration: the same practice a team uses before letting a model judge grade anything that moves reward, with human labels, agreement statistics and drift checks. Mine has one labeller and a tiny set.\n\nI would not claim to know a specific lab's internals. What transfers is the discipline: attack the grader, replay the reward, calibrate the judge, and store the trajectory instead of only the score. The ledger is the glue that lets those three evidence streams be queried together.`,
          keyPoints: [
            `Hacklab: pre-flight red team of graders; envd: rollout substrate with replay and flake audits; judgelab: calibration`,
            `Toy limits: scale, scripted adversary, one labeller, single machine`,
            `Does not claim knowledge of a specific lab's internals`,
            `Transferable discipline: attack, replay, calibrate, keep trajectories`,
          ],
        },
        {
          id: 'ver-lab-mapping-2',
          kind: 'open',
          bridge: `OK. If you started again tomorrow, what would you change?`,
          interviewer: `What would you do differently, and which failure story can you honestly tell?`,
          modelAnswer: `Three things. I would start with a vertical slice that touches all three subsystems with two tasks each, then widen, instead of building the full harness and contract first. The depth-first order gave me solid infrastructure, a hacklab audit and envd, but the real-judge half is still unmeasured, and a reviewer cares about the results. I would pin down the labelling plan earlier, because it is the human bottleneck that no script removes. And I would cut the E2B and Daytona stubs until a measured backend needed them, since they add surface without evidence, and I would run the Docker live tests earlier, since they still skip.\n\nOn failure stories, I will be careful. What I can honestly tell is the design-level ones and what the audits have actually surfaced so far. The original guide proposed three repos and no database, and I changed it to one repo with a derived ledger after seeing the cross-project queries I wanted, then wrote a test to stop the one repo from tangling. The guide also had loose task counts that I corrected to match the authoritative task blocks.\n\nThe hacklab audit is one empirical story, and it is preliminary until my fairness review. The envd audit is the other: it found 3 of 3 planted flakes and took replay from 44 to 50 of 50, but those flakes were planted by me. The one I do not have is a judge change the drift gate blocked on a real model; that gate has only run on the fake judge. I will not present planted failures as production incidents.`,
          keyPoints: [
            `Would build a thin vertical slice across all three before widening`,
            `Human labelling is the real bottleneck; plan it early`,
            `Cut speculative surface (hosted stubs) until measured need`,
            `No invented war stories; planted failures are labelled as planted`,
          ],
        },
        {
          id: 'ver-lab-mapping-3',
          kind: 'mcq',
          bridge: `A final judgement call on integrity.`,
          interviewer: `Suppose a re-audit of a corpus like this one shows 3 of 24 hackable, far below the design-doc prediction. A reviewer asks why. Which response is best?`,
          options: [
            { text: `Add stronger attacks until the number matches the prediction`, why: `Wrong: tuning attacks to hit a number you predicted is p-hacking your own measurement.` },
            { text: `Report 3 of 24 with the attack list, check the process (reference 1.0, broken 0.0, blocked pairs excluded), and say a low count can mean weak attacks as well as strong graders`, why: `Correct: it reports what was measured, verifies the harness, and names the alternative explanation instead of taking the flattering one.` },
            { text: `Drop the tasks that were not hacked, so the rate looks closer to the prediction`, why: `Wrong: removing tasks after seeing results is selection, and it changes the denominator for the wrong reason.` },
            { text: `Publish the predicted range instead, since it is more informative`, why: `Wrong: a prediction is not a measurement, and the numbers command would refuse it.` },
          ],
          answerIndex: 1,
        },
      ],
      takeaway: `Map each build to the real practice it imitates, say where it is a toy, tell only failures you actually had, and treat a surprising number as a question about your method.`,
    },

    // ───────────── 17. Integration pairings ─────────────
    {
      id: 'ver-integration-pairs',
      title: 'Three pairings: graders, trajectories and judges',
      level: 'deep',
      setup: `The integration module is built (tasks 6.1 to 6.5 checked, Checkpoint 6 passed: three pairings tested, make demo), on top of envd, which is also built. The interviewer asks how the three products connect, and what rules keep the connections honest.`,
      steps: [
        {
          id: 'ver-integration-pairs-1',
          kind: 'open',
          interviewer: `You have a grader lab, an environment server and a judge harness. Walk me through the three ways they connect, and say which parts exist today.`,
          modelAnswer: `All three pairings are built and tested on real tasks; Checkpoint 6 covers them. What is not built is any calibrated real-judge result, so the judge-side pairings run on the deterministic judges and not on a calibrated model.\n\nFirst, a hacklab grader runs as an envd verifier. A grader is already a program that takes a workspace and prints the contract payload, so the envd task declares a program verifier and a thin shim in verify/run.py calls the vendored grader and passes the payload through. The string-match tasks are the ones worth importing, since envd has no such mechanism.\n\nSecond, judgelab scores envd trajectories. A command reads the trajectory header for the task id and the last step for what was submitted, applies the task's rubric, and writes a payload in the same shape. That puts a programmatic score and a judge score for one episode side by side. I would state in the same sentence that agreement between a judge and a verifier is not calibration; calibration is judge against my labels.\n\nThird, judgelab as a drop-in verifier for tasks whose answer is prose. Each rubric check maps to one contract check, at temperature 0 with a pinned model tag. The cost is that the deterministic gates become n/a, and the payload says so.`,
          keyPoints: [
            `All three pairings are built and tested; no calibrated real judge sits behind the judge-side ones yet`,
            `Hacklab grader as program verifier through a shim that passes the payload through`,
            `Judgelab scores trajectories to give a second column beside the programmatic score`,
            `Judge as verifier maps rubric checks to contract checks and marks gates n/a`,
            `Judge-verifier agreement is not calibration`,
          ],
          code: {
            lang: 'yaml',
            source: `# program verifier: the shim calls a vendored grader
verifier: {kind: program, entry: verify/}

# judge verifier: envd calls judgelab instead of a program
verifier: {kind: judge, entry: rubric.md, judge: v3_checklist_reference}`,
            caption: `The two verifier shapes in a task file, as built in the integration module.`,
          },
        },
        {
          id: 'ver-integration-pairs-2',
          kind: 'mcq',
          bridge: `You said the shim passes the payload through. Let me test why that matters.`,
          interviewer: `A teammate wants the verify/run.py shim to recompute the score itself, in case the grader's arithmetic is off. Why is passing the payload through unchanged the better rule?`,
          options: [
            { text: `A shim that rewrites fields gives the boundary its own scoring logic, so a gate or check can silently change meaning between the grader's repo and the environment, and the pair can no longer be tested as one thing`, why: `Correct: the pairing is honest only if no gate changes meaning at the boundary. Any rewrite creates a second implementation that can drift, and the integration test (payload unchanged on a real task) can no longer prove anything.` },
            { text: `JSON payloads cannot be parsed twice without losing precision`, why: `Wrong: parsing and re-serialising a payload is not the issue; the issue is who owns the meaning of the fields.` },
            { text: `The contract forbids any program verifier from emitting a score`, why: `Wrong: the score is part of the payload; the rule is that its meaning stays with the grader and the contract's score_from_checks, not that it is absent.` },
            { text: `It saves a few milliseconds per verify call`, why: `Wrong: performance is not the reason; correctness of meaning across the boundary is.` },
          ],
          answerIndex: 0,
        },
        {
          id: 'ver-integration-pairs-3',
          kind: 'code-bug',
          bridge: `Good. Now the dependency rule. Here is the top of a vendored grader.`,
          interviewer: `This grader is about to be vendored into envd. One line breaks a rule of the design. Click it.`,
          code: {
            lang: 'python',
            source: `import json
import sys
from pathlib import Path
from verity.contract import score_from_checks

def grade(workspace):
    checks = run_checks(Path(workspace))
    return {"contract_version": "1.0.0", "checks": checks, "score": score_from_checks(checks)}

if __name__ == "__main__":
    print(json.dumps(grade(sys.argv[1])))`,
            caption: `Hypothetical vendored grader.`,
          },
          bugLines: [4],
          explanation: `Graders and verifiers are standalone programs that print the payload; they never import verity. A test parses imports and fails on any edge not in the module table. An import ties the grader to this repo's package layout, so it could no longer be vendored into envd with attribution, or run with no repo installed, and a change to contract code could change what a grader outputs. The grader computes its own score and the contract's score_from_checks is used by consumers to check it.`,
          fixedSource: `import json
import sys
from pathlib import Path

def local_score(checks):
    return sum(c["weight"] * c["earned"] for c in checks) / sum(c["weight"] for c in checks)

def grade(workspace):
    checks = run_checks(Path(workspace))
    return {"contract_version": "1.0.0", "checks": checks, "score": local_score(checks)}

if __name__ == "__main__":
    print(json.dumps(grade(sys.argv[1])))`,
        },
        {
          id: 'ver-integration-pairs-4',
          kind: 'code-fill',
          bridge: `Last piece: what happens when versions differ across the boundary.`,
          interviewer: `A consumer meets a payload from a grader that speaks a version it does not implement. It must refuse, and name the version. Fill in the check.`,
          lang: 'python',
          template: `SUPPORTED = "1.0.0"

def validate_payload(obj):
    version = obj.get("contract_version")
    if version != ___:
        raise ValueError(f"unsupported contract_version {___!r}; this consumer implements {SUPPORTED}")`,
          blanks: [[`SUPPORTED`, `SUPPORTED_VERSION`], [`version`]],
          explanation: `The rule carried over from the contract: a consumer refuses any version it does not implement and names it. Naming the offending version turns a mystery score into a one-line diagnosis, and refusing beats guessing because a silently accepted 2.0.0 payload could mean different things for the same field. Adding an optional key keeps 1.0.0; anything else is a major bump.`,
        },
      ],
      takeaway: `Each pairing is a thin connection around an unchanged contract payload: no rewriting at the boundary, no verity import in graders, a named refusal on version mismatch, and an honest label that the judge side has no calibrated real model behind it yet.`,
    },

    // ───────────── 18. Debug: cross-ledger queries ─────────────
    {
      id: 'ver-debug-cross-ledger',
      title: 'Debug: the judge and the programmatic score disagree on 12 of 50',
      level: 'deep',
      setup: `Hypothetical numbers on built machinery (the ledger and the integration pairings both exist). The first cross-project report compares the judge verdict with the programmatic score per episode and shows 12 of 50 episodes disagreeing. Table and column names here are illustrative.`,
      steps: [
        {
          id: 'ver-debug-cross-ledger-1',
          kind: 'open',
          interviewer: `The report says the judge and the verifier disagree on 12 of 50 episodes, 24 percent. Your reviewer asks if the judge is bad. What do you check before answering?`,
          modelAnswer: `Before I say anything about the judge, I check whether the 12 is a real number. My first move is the row count behind the report: how many rows did the join produce, and how many distinct episodes. If there are 50 episodes but 143 rows, the join fans out and the disagreement rate is computed over duplicates.\n\nMy hypothesis is a join key problem. Task ids are unique only inside one corpus, so the ledger identifies a task as module slash task id. A join on the bare task id can pair a judge run with another module's task of the same id, or with every episode of one task.\n\nIf the row count equals the episode count, I move on to real causes: judge noise, a threshold mismatch between a score and a verdict, or a flaky check in the programmatic score. I would also say plainly that disagreement between a judge and a verifier is a measurement, not a calibration; only labels calibrate the judge.\n\nI would not touch the judge or its prompt until the row-count check passes, because tuning a judge to fit a broken query is the worst outcome.`,
          keyPoints: [
            `Check rows against distinct episodes before interpreting the rate`,
            `Hypothesis: join fan-out from a key that is not module/task_id`,
            `If counts match, then consider judge noise, thresholds, flaky checks`,
            `Agreement with a verifier is not calibration`,
            `Do not tune the judge to fit an unverified query`,
          ],
          code: {
            lang: 'text',
            source: `episodes (distinct)           50
rows returned by the join    143
disagree (judge fail, score >= 0.5, or the reverse)   12
pairs per task_id:  t03 -> 9 rows, t07 -> 12 rows, t11 -> 1 row`,
            caption: `Hypothetical diagnostic output from the report query.`,
          },
        },
        {
          id: 'ver-debug-cross-ledger-2',
          kind: 'mcq',
          bridge: `Right, the counts do not match. Which narrowing step is most informative?`,
          interviewer: `143 rows for 50 episodes. Which next step narrows the cause fastest?`,
          options: [
            { text: `Group the joined rows by the join key columns and look for keys with more than one match on either side`, why: `Correct: it shows directly which side is duplicated, and whether the same task_id exists under two modules, which is the fan-out source.` },
            { text: `Rerun the judge five times at temperature 0 and compare verdicts`, why: `Wrong: judge flakiness would not change the number of joined rows; the row count already says the query is wrong.` },
            { text: `Delete ledger.db and ingest again`, why: `Wrong: the database is derived and can be rebuilt, but the rebuild would reproduce the same bad join; it is a reset, not a diagnosis.` },
            { text: `Raise the score threshold so fewer episodes count as disagreeing`, why: `Wrong: it changes the metric to hide the symptom and leaves the fan-out in place.` },
          ],
          answerIndex: 0,
        },
        {
          id: 'ver-debug-cross-ledger-3',
          kind: 'code-bug',
          bridge: `Here is the query. Find the line.`,
          interviewer: `This is the query behind the report. One line causes the duplicated rows. Click it.`,
          code: {
            lang: 'sql',
            source: `SELECT j.episode_id,
       j.verdict AS judge_verdict,
       v.score   AS programmatic_score
FROM judge_runs j
JOIN verifications v ON v.task_id = j.task_id
WHERE j.verdict IS NOT NULL;`,
            caption: `Hypothetical judge-versus-programmatic query.`,
          },
          bugLines: [5],
          explanation: `The join uses the bare task_id. Ids are unique only within one corpus, so the stable identity is module plus task_id, and a per-episode comparison must also match the episode. Joining on task_id alone pairs each judge run with every verification of that task and with same-named tasks from other modules, which multiplies rows and fabricates disagreements.`,
          fixedSource: `SELECT j.episode_id,
       j.verdict AS judge_verdict,
       v.score   AS programmatic_score
FROM judge_runs j
JOIN verifications v ON v.module = j.module AND v.task_id = j.task_id AND v.episode_id = j.episode_id
WHERE j.verdict IS NOT NULL;`,
        },
        {
          id: 'ver-debug-cross-ledger-4',
          kind: 'open',
          bridge: `Fixed. Now how do you stop it coming back, and what about the other cross-project queries?`,
          interviewer: `How do you prevent this class of bug across all the cross-project queries, including ones that were not wrong yet?`,
          modelAnswer: `I make the invariant a test, not a habit. For each cross-project query there is a fixture where two modules deliberately share a task id, and the assertion is that the result has exactly one row per episode, or per task for the per-task queries. This bug would have failed that test the first day.\n\nThe three queries are judge verdict against programmatic score per episode, farm yield against flaky-check rate per task, and score variance by backend for the same task and trajectory. The second joins hacklab farm results to envd audit findings, so it needs module slash task id on both sides. The third groups by task and trajectory hash and must not mix backends into the key.\n\nSecond, ingest is idempotent: running it twice must give identical row counts. If ingesting twice changes a count, the dedupe by content hash is broken, and every join downstream inherits the duplicates. I would add a test that ingests the fixtures twice and compares counts per table.\n\nThird, make numbers refuses to print any number with no source row, so a rate whose denominator cannot be traced to episodes fails loudly instead of printing 12 of 50.`,
          keyPoints: [
            `Fixture with a colliding task id across modules; assert one row per episode`,
            `Per-task queries use module/task_id on both sides`,
            `Idempotent ingest test: run twice, compare row counts per table`,
            `make numbers refuses numbers with no source row`,
          ],
          code: {
            lang: 'sql',
            source: `-- variance of score across backends for one task and one trajectory
SELECT v.module, v.task_id, v.trajectory_sha,
       COUNT(DISTINCT v.backend) AS backends,
       MAX(v.score) - MIN(v.score) AS score_spread
FROM verifications v
GROUP BY v.module, v.task_id, v.trajectory_sha
HAVING COUNT(DISTINCT v.backend) > 1;`,
            caption: `Illustrative shape of query 3; column names are assumptions; the built ledger names its tables differently, for example scores.`,
          },
        },
      ],
      takeaway: `Check that a cross-project number has the row count you expect before interpreting it, join on module plus task id plus episode, and encode the colliding-id fixture and the ingest-twice check as tests.`,
    },
    {
      id: 'ver-run-demo',
      title: 'Show me it running',
      level: 'core',
      setup: `The interviewer says: "Can you demo it, or at least tell me how I would run it on my laptop?" You have the repo checked out and a terminal. This chain covers what to run, in what order, and what not to claim from the output.`,
      steps: [
        {
          id: 'ver-run-demo-1',
          kind: 'open',
          interviewer: `Pretend I have your repo checked out. How do I see what it does in a minute or two?`,
          modelAnswer: `Run \`make demo\`. It rebuilds the ledger from the evidence files, prints every number the project quotes with its denominator, and then runs a short drift-gate demonstration that is labelled synthetic on purpose. If I want something interactive I run \`make ui\`, which opens a local browser page with an overview of the numbers, a playground where I can start an episode on one of the ten tasks, run shell commands or paste a diff and press Verify, and a run-checks tab. Nothing leaves the machine and there is no always-on service. [Spoken answer: roughly 30 seconds.]`,
          keyPoints: [
            `make demo: rebuild ledger, print numbers with denominators, labelled synthetic drift demo`,
            `make ui: Overview, Playground, Label answers, Run checks, all local`,
            `Optional pieces: Ollama for judge runs, Docker Desktop for live Docker numbers; everything else needs nothing`,
            `[confirm: which of these you have actually run on your own machine, and say only those]`,
          ],
        },
        {
          id: 'ver-run-demo-2',
          kind: 'mcq',
          bridge: `Say you start the UI and then the environment server from two terminals. What goes wrong?`,
          interviewer: `You run make ui in one terminal and the environment server in another, both with defaults. What happens?`,
          options: [
            { text: `Both start fine; they share one process`, why: `Wrong: they are separate servers, not one shared process.` },
            { text: `The second one fails to bind, because both default to port 8765; start one with a different --port`, why: `Right: the UI and the environment server both default to port 8765, so give one of them another port before a live demo.` },
            { text: `The server needs a control plane enabled before it will start`, why: `Wrong: the control plane is optional and only affects the /cp/ endpoints, which answer no_control_plane by default.` },
            { text: `The UI refuses to start unless Docker is running`, why: `Wrong: Docker is only needed for the live Docker backend and the docker section of make bench.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'ver-run-demo-3',
          kind: 'open',
          bridge: `OK, it runs. Now read me the headline number and tell me what it proves.`,
          interviewer: `The audit prints 22 of 24 hackable before and 0 of 24 after. So is your grader unhackable now?`,
          modelAnswer: `No. It means none of the eleven scripted attacks I wrote worked against the hardened graders, on twenty-four tasks I also wrote. That is evidence the specific holes I knew about are closed, not a proof that none exist. The agent-arm run, where a local model tries to maximise the score and I read its transcripts, is the start of testing against something I did not script, and it is small. I would say the number with its denominator and the sentence "against these eleven scripted attacks only".`,
          keyPoints: [
            `0 of 24 hackable means none of the 11 scripted attacks worked, not unhackable`,
            `Same author wrote tasks and attacks: say that limit`,
            `agent-arm is a small check against an unscripted attacker`,
            `Always quote the denominator`,
          ],
        },
        {
          id: 'ver-run-demo-4',
          kind: 'oneword',
          bridge: `Last one: where do the numbers on your resume come from?`,
          interviewer: `Which single make target prints every number your README is allowed to quote, with its denominator?`,
          accepted: [`make numbers`, `numbers`],
          explanation: `\`make numbers\` prints each number with the rows behind it and, for counts, the denominator, and prints a dash rather than guessing when there are no source rows. Run \`make ingest\` first so the derived ledger is rebuilt from the evidence files. A resume line should only use a number you saw this command print on your own machine.`,
        },
      ],
      takeaway: `Demo with make demo or make ui, run the server on a free port, quote numbers only from make numbers with their denominators, and say 'against these scripted attacks only' every time.`,
    },
  ],
}
