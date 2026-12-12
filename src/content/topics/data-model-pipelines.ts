import type { Topic } from '../schema'

const para = (...parts: string[]) => parts.join('\n\n')

export const topic: Topic = {
  slug: 'data-model-pipelines',
  number: 41,
  title: 'Data model, ledgers & pipelines',
  tier: 'Tier 8 · RL environments, evals & red teaming',
  emoji: '🗃️',
  blurb: 'Trajectories, shared tables, synthetic tasks, human-data ops, SFT data.',
  chains: [
    // ───────────────────────── 1. Six tables ─────────────────────────
    {
      id: 'dat-shared-tables',
      title: 'One schema for a benchmark, a voice eval and an RL environment',
      level: 'core',
      setup:
        "You're interviewing for an eval infrastructure role. The team has three projects, each with its own spreadsheet of results, and the interviewer wants to know how you would unify them.",
      steps: [
        {
          id: 'dat-shared-tables-1',
          kind: 'open',
          interviewer:
            "We run a terminal benchmark, a voice eval and an RL environment, and every one has its own results spreadsheet. Design one data model that serves all three. What rules do you hold to, and what are the tables?",
          modelAnswer: para(
            "I start from four rules, because they are what makes a schema survive. **Nothing is scored without a version**: a score points at a task version with the instruction, tests and image digest pinned, otherwise last month's number cannot be reproduced. **An attempt is not a run**: a run is a configuration over a task set, a trial is one attempt at one task inside it, and pass@1 and pass^k both come from trials. **Scores are per criterion, per scorer**, so a judge verdict and a human label are different rows and agreement is a join. And **every score keeps its evidence**.",
            "Tables: tasks for stable identity, task_versions for the pinned thing you actually run, criteria for the versioned rubric, runs, trials, scores, and an exploits table that remembers every way a task was gameable.",
            "The three projects differ only in what a task and a scorer are. A voice eval's trial is one call with an audio URI and judge scorers; an RL environment's trial is a rollout with a reward and token counts; a terminal benchmark's scorer is pytest.",
          ),
          keyPoints: [
            'Four rules: versioned scoring, attempt is not a run, scores per criterion per scorer, evidence on every score',
            'Tables: tasks, task_versions, criteria, runs, trials, scores, exploits',
            'Task identity is stable; task_version is the pinned, hashable thing that runs',
            'The three projects differ only in what a task, a trial and a scorer are',
            'Agreement between scorers is a join on scores, not a separate system',
          ],
          code: {
            lang: 'sql',
            caption: 'Core of the shared model (abridged)',
            source: `CREATE TABLE task_versions (
  id             INTEGER PRIMARY KEY,
  task_id        TEXT NOT NULL REFERENCES tasks(id),
  version        INTEGER NOT NULL,
  instruction_sha TEXT NOT NULL,
  image_digest   TEXT NOT NULL,
  tests_sha      TEXT NOT NULL,
  rubric_version INTEGER NOT NULL,
  UNIQUE (task_id, version)
);
CREATE TABLE trials (
  id              TEXT PRIMARY KEY,
  run_id          TEXT NOT NULL REFERENCES runs(id),
  task_version_id INTEGER NOT NULL REFERENCES task_versions(id),
  seed            INTEGER NOT NULL,
  status          TEXT NOT NULL,
  reward          REAL,
  trajectory_uri  TEXT
);
CREATE TABLE scores (
  id           INTEGER PRIMARY KEY,
  trial_id     TEXT NOT NULL REFERENCES trials(id),
  criterion_id INTEGER REFERENCES criteria(id),
  scorer       TEXT NOT NULL,
  scorer_version TEXT NOT NULL,
  value        REAL NOT NULL,
  evidence     TEXT
);`,
          },
        },
        {
          id: 'dat-shared-tables-2',
          kind: 'mcq',
          bridge:
            "Good, you separated runs from trials. Let me check you know why that split matters for the metrics.",
          interviewer:
            "A teammate stores only one row per run with total passes and total attempts. Which metric can you no longer compute?",
          options: [
            {
              text: 'pass^k, because it needs per-task success counts across repeated attempts',
              why: "Correct. pass^k (all k attempts succeed) needs the outcome of each attempt on each task. Run totals collapse that, so only the average survives.",
            },
            {
              text: 'The overall pass rate',
              why: "Run totals still give passes divided by attempts, so the overall pass rate survives. What is lost is anything that depends on per-task structure.",
            },
            {
              text: 'Total token cost for the run',
              why: 'If tokens are summed into the run row, total cost is still available. Per-trial cost distributions would be lost, but the total is not.',
            },
            {
              text: 'The run start time',
              why: 'That is a property of the run itself and is unaffected by how trials are stored.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'dat-shared-tables-3',
          kind: 'oneword',
          bridge: "Right. Next, where the human and the judge disagree.",
          interviewer:
            "A judge's verdict and a human's label for the same criterion on the same trial are separate rows. In which table do they live?",
          accepted: ['scores', 'the scores table', 'score'],
          explanation:
            "The scores table is per criterion and per scorer, with scorer and scorer_version columns. Because both verdicts are rows keyed by trial and criterion, agreement is a self-join rather than a special pipeline.",
        },
        {
          id: 'dat-shared-tables-4',
          kind: 'code-fill',
          bridge: "Now show me you can query it honestly, including what you do with infrastructure failures.",
          interviewer:
            "Fill in the query that counts passes per task version for one run, excluding trials that failed for infrastructure reasons rather than the agent's behaviour.",
          lang: 'sql',
          template: `SELECT task_version_id,
       COUNT(*) AS n,
       SUM(CASE WHEN reward = 1 THEN 1 ELSE 0 END) AS passes
FROM trials
WHERE run_id = ? AND status IN (___)
GROUP BY ___;`,
          blanks: [["'ok', 'timeout'", "'ok','timeout'"], ['task_version_id', '1']],
          explanation:
            "Status ok and timeout are agent outcomes; infra_error and cancelled say nothing about capability and should be counted and reported separately rather than silently included as failures. Grouping by task_version_id, not task_id, keeps edits to a task from mixing.",
        },
      ],
      takeaway:
        "One schema works for all three projects because it only encodes versions, attempts, per-scorer scores and evidence. What differs is the content of a task and a scorer, not the shape.",
    },

    // ───────────────────────── 2. Trajectory JSONL ─────────────────────────
    {
      id: 'dat-trajectory-jsonl',
      title: 'Trajectory files: JSONL rows and replayability',
      level: 'warmup',
      setup:
        "The interviewer is probing how you store what an agent actually did, since every score and every training example derives from it.",
      steps: [
        {
          id: 'dat-trajectory-jsonl-1',
          kind: 'open',
          interviewer:
            "How would you store a trajectory, and what does 'replayable' have to mean for you in practice?",
          modelAnswer: para(
            "One JSON object per line, one file per trial, in object storage. The trials table holds only the URI, because trajectories are big and you query the table far more often than you read a trajectory.",
            "Each row is one event: a monotonically increasing step index, a timestamp, a role or event type, and the payload. For an agent that is the model request, the assistant message, each tool call with its arguments, and each tool result with exit code and truncated output. I also write a header row carrying the trial id, task version id, model id and harness sha so the file explains itself if it is separated from the database.",
            "Replayable means that from the file alone I can re-derive scores without calling the model again: re-run the grader, a new rubric, or a different judge against the same events. That is only true if I logged what the agent saw and the verifier's raw output, not just a summary. **Append-only lines** also make the file crash safe: a killed run leaves a readable prefix, and the reader can drop a torn last line.",
          ),
          keyPoints: [
            'One JSON object per line, one file per trial, URI in the trials table',
            'Header row with trial id, task version id, model, harness sha',
            'Log what the agent saw and raw verifier output, not only a summary',
            'Replayable: rescore from the file without calling the model again',
            'Append-only lines survive a kill; a torn last line is droppable',
          ],
          code: {
            lang: 'text',
            caption: 'Illustrative trajectory rows (JSONL, field names are a choice, not a standard)',
            source: `{"type":"header","trial_id":"r42:swe/parse-bug:v3:7:0","task_version_id":118,"model":"m-a","harness_sha":"9c1f2e0"}
{"type":"assistant","step":1,"ts":"2026-12-01T10:00:02Z","content":"Let me look at the failing test."}
{"type":"tool_call","step":2,"name":"bash","args":{"cmd":"pytest -x tests/"}}
{"type":"tool_result","step":3,"exit_code":1,"stdout_tail":"FAILED tests/test_parse.py::test_empty"}
{"type":"verifier","step":9,"reward":0.0,"raw":"2 failed, 14 passed"}`,
          },
        },
        {
          id: 'dat-trajectory-jsonl-2',
          kind: 'mcq',
          bridge: "That covers the layout. Why that format and not a single JSON document?",
          interviewer: 'Why JSONL for trajectories rather than one JSON array per trial?',
          options: [
            {
              text: 'You can append events as they happen and a crash leaves every earlier line readable',
              why: "Correct. A JSON array is not valid until the closing bracket is written, so a killed process can lose the whole file. Lines are independent.",
            },
            {
              text: 'JSONL is smaller on disk because it needs no commas',
              why: 'The size difference is negligible. The real advantage is incremental, crash-tolerant writes and line-wise streaming.',
            },
            {
              text: 'JSONL enforces a schema so malformed events cannot be written',
              why: 'JSONL enforces nothing beyond one JSON value per line. Schema validation is a separate step you have to add.',
            },
            {
              text: 'Databases cannot store JSON arrays',
              why: 'Most databases store JSON just fine. The reason to keep the trajectory out of the table is size and access pattern, not capability.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'dat-trajectory-jsonl-3',
          kind: 'code-bug',
          bridge: "Now a resume scenario. This writer is used when a killed run is restarted.",
          interviewer:
            "The harness reopens the same trajectory file when a trial is resumed after a kill. Resumed trials come back with only the post-restart events. Find the bug.",
          code: {
            lang: 'python',
            source: `import json

class TrajectoryWriter:
    def __init__(self, path):
        self.f = open(path, "w")

    def append(self, row):
        self.f.write(json.dumps(row) + "\\n")
        self.f.flush()`,
          },
          bugLines: [5],
          explanation:
            "Mode 'w' truncates the file every time the writer is constructed, so a resumed trial wipes its own history. For an append-only log the mode must be 'a'. Better still, a resumed trial usually restarts from scratch under a new attempt rather than appending to a half-written file, but either way the writer must not truncate silently.",
          fixedSource: `import json

class TrajectoryWriter:
    def __init__(self, path):
        self.f = open(path, "a")

    def append(self, row):
        self.f.write(json.dumps(row) + "\\n")
        self.f.flush()`,
        },
        {
          id: 'dat-trajectory-jsonl-4',
          kind: 'oneword',
          bridge: "Last one on vocabulary.",
          interviewer:
            "Re-deriving scores from stored trajectories, without re-running the agent or calling the model, is called what? One word.",
          accepted: ['replay', 'replaying', 'rescoring', 're-scoring', 'replayability'],
          explanation:
            "Replay or rescoring lets you apply a fixed grader, a new rubric or a different judge to old events. It is only possible if the file holds what the agent saw and the verifier's raw output.",
        },
      ],
      takeaway:
        "A trajectory is an append-only JSONL file per trial, referenced by URI. It is replayable only if it logs observations and raw verifier output, so any future scorer can run against it.",
    },

    // ───────────────────────── 3. Idempotent ingest ─────────────────────────
    {
      id: 'dat-idempotent-ingest',
      title: 'Idempotent ingest and resuming a killed run',
      level: 'core',
      setup:
        "A fifty-concurrent-trial run was killed at hour three. The interviewer wants to know how you make retries safe.",
      steps: [
        {
          id: 'dat-idempotent-ingest-1',
          kind: 'open',
          interviewer:
            "Your run is killed at hour three with half the trials done. How do you resume it so nothing is double counted and finished work is not redone?",
          modelAnswer: para(
            "I make the trial key deterministic: run id plus task version plus seed plus attempt. That is a content-derived id, not a random uuid, so the same logical trial always maps to the same row. The table has a primary key on it and ingest is **INSERT ... ON CONFLICT DO NOTHING**, which makes it safe to run twice.",
            "Resume is then a set difference. The run's manifest lists the full cross product of task versions, seeds and attempts. I query which keys already have a terminal status, ok or timeout, and enqueue only the rest. Trials that ended as infra_error or cancelled are not terminal in that sense: they say nothing about the agent, so they get rerun, and I either overwrite that row or count the retry as the next attempt, whichever I have documented.",
            "I also write the result row after the trajectory file is durably stored, so a crash between the two leaves a trial that gets redone, not a row pointing at a missing file. What I would measure afterwards: rows per logical key must be exactly one, and trial count must equal the manifest's expected count.",
          ),
          keyPoints: [
            'Deterministic trial id from run, task version, seed, attempt',
            'Primary key plus ON CONFLICT DO NOTHING makes ingest repeatable',
            'Resume = manifest keys minus keys already in a terminal status',
            'infra_error and cancelled are rerun, not counted as agent failures',
            'Write the trajectory before the row; verify count equals manifest',
          ],
          code: {
            lang: 'python',
            caption: 'Resume as a set difference',
            source: `def pending_keys(conn, run_id, manifest_keys):
    done = {
        r[0]
        for r in conn.execute(
            "SELECT id FROM trials WHERE run_id = ? AND status IN ('ok', 'timeout')",
            (run_id,),
        )
    }
    return [k for k in manifest_keys if k not in done]`,
          },
        },
        {
          id: 'dat-idempotent-ingest-2',
          kind: 'code-bug',
          bridge: "Here is the ingest code from a colleague's harness. After one retry the run has too many rows.",
          interviewer: "Find the line that breaks idempotency.",
          code: {
            lang: 'python',
            source: `import uuid

def ingest_trial(conn, run_id, task_version_id, seed, attempt, result):
    trial_id = str(uuid.uuid4())
    conn.execute(
        "INSERT INTO trials (id, run_id, task_version_id, seed, status, reward) "
        "VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING",
        (trial_id, run_id, task_version_id, seed, result.status, result.reward),
    )
    conn.commit()`,
          },
          bugLines: [4],
          explanation:
            "A random uuid is new on every call, so the ON CONFLICT clause can never fire and a retried trial inserts a second row. The id has to be derived from the logical key: run id, task version, seed and attempt.",
          fixedSource: `def ingest_trial(conn, run_id, task_version_id, seed, attempt, result):
    trial_id = f"{run_id}:{task_version_id}:{seed}:{attempt}"
    conn.execute(
        "INSERT INTO trials (id, run_id, task_version_id, seed, status, reward) "
        "VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (id) DO NOTHING",
        (trial_id, run_id, task_version_id, seed, result.status, result.reward),
    )
    conn.commit()`,
        },
        {
          id: 'dat-idempotent-ingest-3',
          kind: 'code-fill',
          bridge: "Good. Write the SQL form too.",
          interviewer: "Complete the idempotent insert.",
          lang: 'sql',
          template: `INSERT INTO trials (id, run_id, task_version_id, seed, status, reward)
VALUES (?, ?, ?, ?, ?, ?)
ON CONFLICT (___) DO ___;`,
          blanks: [['id'], ['NOTHING', 'nothing']],
          explanation:
            "The conflict target is the primary key, and DO NOTHING turns a repeated insert into a no-op. If infra_error rows should be replaceable you would use DO UPDATE with a WHERE clause on the existing status instead. The syntax shown works in PostgreSQL and in SQLite 3.24 or later.",
        },
        {
          id: 'dat-idempotent-ingest-4',
          kind: 'mcq',
          bridge: "Since trials are stored individually, you can compute pass^k. Do the arithmetic.",
          interviewer:
            "A task has a true per-attempt success probability of 0.8 and attempts are independent. What is pass^3, the probability that all three attempts succeed?",
          options: [
            {
              text: '0.992',
              why: '1 - 0.2^3 = 0.992 is pass@3, the chance at least one of three attempts succeeds. pass^3 asks for all three.',
            },
            {
              text: '0.512',
              why: 'Correct. 0.8 x 0.8 x 0.8 = 0.512. pass^k = p^k, which is why reliability metrics fall quickly as k grows.',
            },
            {
              text: '0.8',
              why: 'That is pass@1. Requiring three successes in a row has to be lower than a single attempt.',
            },
            {
              text: '0.24',
              why: 'No formula for pass@k or pass^k gives this. Multiplying 0.8 by 3 is not a probability, and 0.24 is not 0.8 raised to any power here.',
            },
          ],
          answerIndex: 1,
        },
      ],
      takeaway:
        "Make the trial id a function of the logical key, enforce it with a primary key, and treat resume as manifest minus finished keys. Random ids defeat every safeguard.",
    },

    // ───────────────────────── 4. Derived ledger ─────────────────────────
    {
      id: 'dat-ledger-rebuild',
      title: 'A derived ledger rebuilt from files',
      level: 'core',
      setup:
        "The interviewer asks which of your stores is the source of truth: the database or the files.",
      steps: [
        {
          id: 'dat-ledger-rebuild-1',
          kind: 'open',
          interviewer:
            "Is the results database or the run output on disk the source of truth? Defend your choice and say what happens when someone finds a bad row.",
          modelAnswer: para(
            "For a one-person or small-team eval stack I make the files the truth and the database a **derived ledger**. Each run directory holds the manifest written at launch and one JSONL trajectory per trial, plus the verifier output. A single rebuild command drops the ledger tables and re-ingests those files in a deterministic order.",
            "The reasons are practical. Files are immutable and can be copied, hashed and archived. A database accumulates hand fixes and half-applied migrations that nobody can reproduce. If a schema change is needed I change the ingest and rebuild; I do not write a migration for derived data. Running the rebuild twice must produce an identical ledger, and I test that.",
            "When someone finds a bad row, I never edit it in the database, because the next rebuild would silently undo the fix. I fix the cause upstream: correct the grader and rescore from the trajectory, or add an explicit correction record in a file that the rebuild reads. The trade-off is rebuild time, which is cheap up to many thousands of trials, and above that I move to incremental ingest keyed by the same ids.",
          ),
          keyPoints: [
            'Files (manifest, per-trial JSONL) are the truth; the DB is derived',
            'One rebuild command, deterministic order, identical output on a second run',
            'Schema change = change ingest and rebuild, not a data migration',
            'Never hand-edit the ledger; fix upstream or add a correction record',
            'Trade-off: rebuild cost; go incremental on the same ids at scale',
          ],
        },
        {
          id: 'dat-ledger-rebuild-2',
          kind: 'code-fill',
          bridge: "Show me the shape of that rebuild.",
          interviewer: "Complete the rebuild so it is repeatable.",
          lang: 'python',
          template: `def rebuild(db, runs_dir):
    db.execute("DELETE FROM scores")
    db.execute("DELETE FROM trials")
    for path in sorted(runs_dir.glob("*/trials/*.___")):
        ingest_file(db, path)
    db.___()`,
          blanks: [['jsonl'], ['commit']],
          explanation:
            "Reading files in sorted order makes the rebuild deterministic, and clearing derived tables first means a second run cannot double count. Committing once at the end makes the rebuild atomic: a failure leaves the previous ledger intact when run inside a transaction.",
        },
        {
          id: 'dat-ledger-rebuild-3',
          kind: 'mcq',
          bridge: "Now the case you promised to handle.",
          interviewer:
            "An analyst notices one trial's reward is wrong and fixes it with an UPDATE in the ledger. What is the real problem?",
          options: [
            {
              text: 'The next rebuild silently reverts the fix, and nothing in the files explains the difference',
              why: "Correct. The ledger is derived, so a manual edit is lost on rebuild and, worse, anyone comparing the ledger with the files sees an unexplained discrepancy.",
            },
            {
              text: 'UPDATE statements are slower than INSERT statements',
              why: 'Performance is not the issue. The issue is provenance: the edit lives only in a table that is meant to be disposable.',
            },
            {
              text: 'The analyst should have deleted the whole run',
              why: 'Deleting the run throws away valid trials. The right move is to fix the cause upstream and rescore.',
            },
            {
              text: 'Nothing, the ledger is the source of truth',
              why: 'That is the opposite of the derived-ledger design, where the files are the truth and the database can be regenerated at any time.',
            },
          ],
          answerIndex: 0,
        },
      ],
      takeaway:
        "A derived ledger is cheap to trust because it can be thrown away. Keep truth in immutable files, rebuild deterministically, and never repair data in the disposable layer.",
    },

    // ───────────────────────── 5. Ids and versioning ─────────────────────────
    {
      id: 'dat-ids-versioning',
      title: 'Ids, hashes and task versions',
      level: 'core',
      setup:
        "The interviewer wants to see how you make last month's number reproducible.",
      steps: [
        {
          id: 'dat-ids-versioning-1',
          kind: 'open',
          interviewer:
            "How do you assign ids and versions across tasks, runs and trials so a number from last month can be reproduced or attributed?",
          modelAnswer: para(
            "I use different kinds of id for different jobs. A task id is a stable human-readable name that survives edits, like swe-style/parse-bug. The thing that actually runs is a **task version**: a row that pins the exact instruction text, the test files, the oracle solution and the container image digest, each as a hash, plus the rubric version. Any change to any of those produces a new version, and scores point at the version, never at the task.",
            "A run id is unique per launch and its manifest is stored verbatim: model id, harness name and sha, concurrency, budget cap. A trial id is derived from run, task version, seed and attempt so it is deterministic.",
            "Two details people skip. Pin the image by digest, not by tag, because a tag like latest moves. And hash the whole task directory in a fixed file order so the version is computed rather than remembered. What I measure is simple: can someone else recompute my number from the manifest and the versions it names.",
          ),
          keyPoints: [
            'Task id is stable identity; task version is the pinned runnable thing',
            'Version pins instruction, tests, oracle and image digest as hashes, plus rubric version',
            'Scores point at the version, never at the task',
            'Run manifest stored verbatim; trial id derived from the logical key',
            'Digest not tag; compute the version hash rather than assign it by hand',
          ],
        },
        {
          id: 'dat-ids-versioning-2',
          kind: 'mcq',
          bridge: "Let's pressure-test the image pin.",
          interviewer: 'Which image reference actually pins the environment of a task version?',
          options: [
            {
              text: 'python:3.12-slim',
              why: 'This is a tag. Maintainers rebuild and move tags, so the same string can resolve to different image content next month.',
            },
            {
              text: 'registry.example.com/bench/parse-bug:latest',
              why: 'latest is the most mutable tag there is, so it gives you no reproducibility at all.',
            },
            {
              text: 'registry.example.com/bench/parse-bug@sha256:<digest>',
              why: 'Correct. A digest identifies the image content, so it cannot silently change under you.',
            },
            {
              text: 'The image name plus the date the task was written',
              why: 'A date does not identify content. Two different builds on the same day have the same date.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'dat-ids-versioning-3',
          kind: 'code-bug',
          bridge: "Here is the fingerprint function a teammate wrote to compute the version hash.",
          interviewer:
            "Tasks keep getting new content but the fingerprint does not change. Find the bug.",
          code: {
            lang: 'python',
            source: `import hashlib
from pathlib import Path

FILES = ["instruction.md", "task.toml"]

def task_fingerprint(task_dir: Path) -> str:
    h = hashlib.sha256()
    for name in FILES:
        h.update((task_dir / name).read_bytes())
    return h.hexdigest()`,
          },
          bugLines: [4],
          explanation:
            "The list leaves out the tests and the oracle solution, so editing a test does not change the version. The fingerprint must cover everything that can change a score: instruction, tests, solution, environment definition, and ideally the image digest. Hashing the filename alongside the bytes also avoids collisions when content moves between files.",
          fixedSource: `FILES = ["instruction.md", "task.toml", "tests/test.sh", "solution/solve.sh", "environment/Dockerfile"]`,
        },
        {
          id: 'dat-ids-versioning-4',
          kind: 'open',
          bridge: "Now a judgment call about what happens to history.",
          interviewer:
            "Someone fixes a typo in a test assertion message. Is that a new task version, and what happens to the existing scores?",
          modelAnswer: para(
            "Yes, I would treat it as a new version, because the rule has to be mechanical: if the tests hash changes, the version changes. If I carve out exceptions for typos, I am back to remembering, and the first exception that actually changes behaviour will go unnoticed.",
            "The old scores stay attached to the old version and are never rewritten. They remain valid statements about what ran at the time. A new run on the new version produces new trials.",
            "For reporting, a comparison is only clean if both sides ran the same set of task versions. If I want a number over the whole suite I report which versions it covers, and where versions differ I either rerun the old model on the new version or flag the comparison as not like for like. The exploits table gets a patched_in value when a version fixes a gameable behaviour, so I can see which scores predate the fix and may have been inflated.",
          ),
          keyPoints: [
            'Mechanical rule: any change to pinned content means a new version',
            'Old scores stay on the old version and are never rewritten',
            'Compare only across identical version sets, or flag it',
            'exploits.patched_in marks scores that predate a fix',
          ],
        },
      ],
      takeaway:
        "A version is computed from content hashes, not remembered. Scores attach to versions, history is never rewritten, and comparisons are only valid across the same versions.",
    },

    // ───────────────────────── 6. Evidence envelopes ─────────────────────────
    {
      id: 'dat-evidence-envelope',
      title: 'Evidence envelopes: refusing numbers without source rows',
      level: 'deep',
      setup:
        "A manager asks for a one-line result in a slide. The interviewer wants to see how you stop numbers from drifting away from their sources.",
      steps: [
        {
          id: 'dat-evidence-envelope-1',
          kind: 'open',
          interviewer:
            "Design the guard that prevents a number from reaching a report or slide unless it can be traced to source rows. What does each number carry?",
          modelAnswer: para(
            "I wrap every published number in an **evidence envelope**: the value, plus everything needed to recompute it. That is the metric definition, the run ids and task version ids it covers, the count of trials and how many were excluded and why, the interval with its method, the manifest hash, and the query or commit that produced it.",
            "The guard is a function the report code must go through. It takes the claim, re-queries the ledger by the listed run ids and version ids, and recomputes the value. If there are zero source rows, or the recomputed value does not match, or required fields are missing, it raises instead of rendering. Failing loudly beats printing a plausible zero.",
            "Underneath, every score keeps its evidence too: the quote, the log line or the test output, so a number that looks wrong can be walked down to a single trial and then to the trajectory. I would also render the envelope in small print next to the number, so a reader sees n and the interval by default. The trade-off is friction for authors, which I accept, because the alternative is a slide nobody can reproduce.",
          ),
          keyPoints: [
            'Envelope: value, definition, run ids, task version ids, n, exclusions, interval, manifest hash',
            'Guard recomputes from the ledger and raises on zero rows or mismatch',
            'No source rows means no number, never a default zero',
            'Scores keep evidence so any number walks down to a trajectory',
            'Show n and the interval next to the value by default',
          ],
          code: {
            lang: 'python',
            caption: 'An envelope as a plain dataclass',
            source: `from dataclasses import dataclass

@dataclass(frozen=True)
class Claim:
    metric: str
    value: float
    run_ids: tuple[str, ...]
    task_version_ids: tuple[int, ...]
    n_trials: int
    n_excluded: int
    ci_low: float
    ci_high: float
    manifest_sha: str`,
          },
        },
        {
          id: 'dat-evidence-envelope-2',
          kind: 'code-bug',
          bridge: "Here is the helper behind a dashboard tile. It once showed a pass rate for a run that had been deleted.",
          interviewer: "What is wrong?",
          code: {
            lang: 'python',
            source: `def pass_rate(conn, run_id):
    rows = conn.execute("SELECT reward FROM trials WHERE run_id = ? AND status = 'ok'", (run_id,)).fetchall()
    return sum(r[0] for r in rows) / max(len(rows), 1)`,
          },
          bugLines: [3],
          explanation:
            "max(len(rows), 1) avoids a division error by returning 0.0 when there are no rows, which looks like a real result of a 0% pass rate. With no source rows the function must refuse, for example by raising, so the tile shows an error instead of a fabricated number.",
          fixedSource: `def pass_rate(conn, run_id):
    rows = conn.execute("SELECT reward FROM trials WHERE run_id = ? AND status = 'ok'", (run_id,)).fetchall()
    if not rows:
        raise LookupError(f"no source rows for run {run_id}")
    return sum(r[0] for r in rows) / len(rows)`,
        },
        {
          id: 'dat-evidence-envelope-3',
          kind: 'mcq',
          bridge: "Which of these results would your guard let through?",
          interviewer: "Four candidate lines for a slide. Which one passes the guard?",
          options: [
            {
              text: 'pass@1 = 62%',
              why: 'No n, no runs, no versions, no interval. Nothing here can be recomputed, so the guard refuses it.',
            },
            {
              text: 'pass@1 = 62% (from the dashboard last Tuesday)',
              why: 'A pointer to a place is not a pointer to rows. The dashboard may have been rebuilt or filtered since.',
            },
            {
              text: 'pass@1 = 62%, 95% interval 55 to 69, n = 200 trials over 40 task versions, runs r41-r43, manifest 9c1f2e0',
              why: 'Correct. It names the runs and versions, the sample size, the interval and the manifest, so a reader can recompute and check.',
            },
            {
              text: 'pass@1 = 62%, up from 41%',
              why: 'A comparison without the versions on each side may mix different task versions, which is exactly how phantom improvements appear.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'dat-evidence-envelope-4',
          kind: 'code-fill',
          bridge: "Finish the guard.",
          interviewer: "Complete the check that refuses a claim with nothing behind it.",
          lang: 'python',
          template: `def publish(claim):
    if claim.n_trials ___ 0 or not claim.manifest_sha:
        raise ValueError("refusing: no source rows")
    recomputed = recompute(claim)
    if abs(recomputed - claim.value) > ___:
        raise ValueError("refusing: value does not match ledger")`,
          blanks: [['==', '<='], ['1e-9', '1e-6', '0.001', '1e-4']],
          explanation:
            "Zero trials or a missing manifest hash means there is nothing to trace, so refuse. Recomputing and comparing with a small tolerance, rather than exact float equality, catches a stale or hand-typed value without tripping over rounding.",
        },
      ],
      takeaway:
        "Treat every number as a claim with an envelope. The guard recomputes from the ledger and refuses when there are no source rows, because a plausible zero is worse than an error.",
    },

    // ───────────────────────── 7. Debug: double counting ─────────────────────────
    {
      id: 'dat-debug-double-count',
      title: 'Debug: the run has more trials than the manifest',
      level: 'core',
      setup:
        "Debugging round. A run was killed at hour three and restarted. The next morning the numbers look off.",
      steps: [
        {
          id: 'dat-debug-double-count-1',
          kind: 'open',
          interviewer:
            "The manifest says 40 task versions times 10 seeds, so 400 trials. The ledger query below disagrees. What is your first move, and what do you check next?",
          modelAnswer: para(
            "First I confirm the problem is real and measure it: the ledger has 566 rows against an expected 400, so roughly 166 extras, and the manifest is the reference. I do not touch any data yet.",
            "Next, I group by the logical key. Count rows per task version and seed for that run, and look for keys with more than one row. If duplicates are concentrated in the tasks that were in flight when the run was killed, that points at the restart. I look at the timestamps of the extra rows: if they cluster after the restart time, the resume re-queued work that was already recorded.",
            "Then I look at how the trial id is built. If it contains a uuid or a timestamp, nothing could have deduplicated. The result I am steering toward is a root cause statement, not just a cleanup: the id was not a pure function of the logical key. I would also check whether the duplicates have different rewards, because that says how much the headline number moved, not only the count.",
          ),
          keyPoints: [
            'Quantify first: 566 rows versus 400 expected, manifest is the reference',
            'Group by the logical key and find keys with more than one row',
            'Check whether extra rows cluster after the restart time',
            'Inspect how trial ids are generated',
            'Check whether duplicates disagree on reward to size the damage',
          ],
          code: {
            lang: 'sql',
            caption: 'Evidence',
            source: `SELECT run_id, COUNT(*) FROM trials GROUP BY run_id;
-- r42 | 566

SELECT task_version_id, seed, COUNT(*) AS c
FROM trials WHERE run_id = 'r42'
GROUP BY task_version_id, seed
HAVING COUNT(*) > 1
ORDER BY c DESC LIMIT 3;
-- 118 | 4 | 2
-- 118 | 7 | 2
-- 131 | 1 | 2

SELECT id, status, reward FROM trials
WHERE run_id = 'r42' AND task_version_id = 118 AND seed = 4;
-- 3f9a...-c1 | ok | 1.0
-- b02d...-77 | ok | 0.0`,
          },
        },
        {
          id: 'dat-debug-double-count-2',
          kind: 'mcq',
          bridge: "Good, you went to the logical key. Now read the last query output.",
          interviewer:
            "Two rows exist for the same task version and seed, with different random-looking ids and different rewards. What is the most likely root cause?",
          options: [
            {
              text: 'The resume re-enqueued trials that had already finished, and ids built from random values let both rows in',
              why: 'Correct. The ids carry no information about the logical key, so no constraint could reject the second insert. The differing rewards are two independent attempts at the same trial.',
            },
            {
              text: 'The database replicated rows to itself',
              why: 'Replication does not produce rows with different rewards and different ids. These are two separate executions.',
            },
            {
              text: 'The grader is non-deterministic and wrote twice',
              why: 'A flaky grader would produce one row per trial with a varying reward, not two rows with different ids.',
            },
            {
              text: 'The task was edited between runs',
              why: 'Both rows belong to the same run and the same task version id, so an edit is not involved.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'dat-debug-double-count-3',
          kind: 'open',
          bridge: "Now fix it, and tell me how you prevent it from coming back.",
          interviewer:
            "Walk me through the repair of this run and the prevention. Which of the two rewards do you keep?",
          modelAnswer: para(
            "I would not decide by picking the nicer number. The rule has to be stated before looking at rewards: keep the earliest completed attempt per logical key, which matches what the run would have recorded without the restart. Keeping the best of two would bias the pass rate upward.",
            "Better still, since the ledger is derived, I fix the ingest and rebuild from the per-trial files. The ingest derives the trial id from run, task version, seed and attempt, and the table gets a unique constraint, so a duplicate insert becomes a no-op. The files might contain both executions; the rebuild keeps the first terminal one and records the other as a discarded duplicate in a log, so nothing is silently lost.",
            "Prevention is a check that runs at the end of every run: the number of distinct logical keys must equal the manifest's expected count, and rows per key must be one. I would also make resume compute the set difference against the manifest, so finished work is never re-enqueued in the first place. A test that kills a small run midway and resumes it belongs in CI.",
          ),
          keyPoints: [
            'State the dedupe rule before looking at rewards: earliest terminal attempt',
            'Preferring the better reward biases the pass rate upward',
            'Fix ingest to derive the id from the key, add a unique constraint, rebuild',
            'End-of-run check: distinct keys equal manifest count',
            'CI test: kill and resume a small run',
          ],
        },
        {
          id: 'dat-debug-double-count-4',
          kind: 'code-fill',
          bridge: "Write the repair for a ledger you cannot rebuild yet.",
          interviewer: "Complete the dedupe and the guard that prevents recurrence.",
          lang: 'sql',
          template: `DELETE FROM trials
WHERE rowid NOT IN (
  SELECT MIN(rowid) FROM trials
  GROUP BY run_id, task_version_id, seed, ___
);

CREATE ___ INDEX trials_key ON trials (run_id, task_version_id, seed, attempt);`,
          blanks: [['attempt'], ['UNIQUE', 'unique']],
          explanation:
            "Grouping by the full logical key including attempt and keeping the lowest rowid (the earliest inserted) retains one row per key. The unique index then makes the database refuse any future duplicate. Note that MIN(rowid) is the earliest by insert order, which only approximates the earliest completed attempt; use a timestamp column if you have one. Add the attempt column first if your table lacks it.",
        },
      ],
      takeaway:
        "Count against the manifest, group by the logical key, and trace duplicates to id generation. Fix it with a deterministic id and a unique constraint, and decide the dedupe rule before looking at the numbers.",
    },

    // ───────────────────────── 8. Debug: score drift ─────────────────────────
    {
      id: 'dat-debug-score-drift',
      title: 'Debug: the pass rate rose with no model change',
      level: 'deep',
      setup:
        "Debugging round. Someone reports a 14-point jump overnight, and the model did not change.",
      steps: [
        {
          id: 'dat-debug-score-drift-1',
          kind: 'open',
          interviewer:
            "Pass@1 went from 0.41 to 0.55 between two runs. The model and harness are identical. Here are the two manifests. What is your first move, and what is your hypothesis?",
          modelAnswer: para(
            "First, I do not celebrate. Same model and same harness sha means the cause is in what was measured, the tasks, the scorer, the sampling, or noise. I diff the manifests field by field. They match on model, harness and concurrency, so I move to the task side.",
            "The evidence shows the tests hash changed for most of the tasks between the two runs. That fits a hypothesis: tests or instructions were edited in place, and because the result points at a task rather than a pinned version, the two runs are measuring different things. I test it by joining each run's trials to task_versions and counting how many distinct versions per task each run covered, and then recomputing the pass rate on only the tasks whose version did not change.",
            "If the unchanged subset is flat, the jump comes entirely from the edited tasks, and I read a few of those edits: a looser test, or a leaked hint in the instruction, would be a quality regression rather than a capability gain. I would also check the interval: at a few hundred trials, noise alone can move a pass rate by several points, so I report the interval with n before claiming anything.",
          ),
          keyPoints: [
            'Diff manifests: model, harness and concurrency match, so look at the tasks',
            'tests_sha changed: tasks were edited in place',
            'Recompute on tasks whose version did not change to isolate the effect',
            'Read the edits: looser tests or a hint are regressions, not gains',
            'Report an interval with n; noise alone can move the rate by several points',
          ],
          code: {
            lang: 'text',
            caption: 'Evidence',
            source: `run  model  harness_sha  concurrency  n_trials  pass@1
r10  m-a    9c1f2e0      50           400       0.41
r11  m-a    9c1f2e0      50           400       0.55

tasks whose tests_sha differs between r10 and r11: 23 of 40`,
          },
        },
        {
          id: 'dat-debug-score-drift-2',
          kind: 'mcq',
          bridge: "You found 23 edited tasks. What do you conclude?",
          interviewer:
            "On the 17 unchanged tasks, pass@1 is 0.42 in r10 and 0.43 in r11. What is the best conclusion?",
          options: [
            {
              text: 'The model improved, but only on the edited tasks',
              why: 'The model is the same in both runs. A difference concentrated on edited tasks says the tasks changed, not the model.',
            },
            {
              text: 'The jump is a measurement change from the edited tasks, not evidence of a better model',
              why: 'Correct. Flat results on unchanged tasks with the same model and harness isolate the effect to the edits. Whether the edits made tasks easier or fairer needs a read of the diffs.',
            },
            {
              text: 'Run-to-run noise explains everything, so ignore the edits',
              why: 'A 1-point difference on unchanged tasks is consistent with noise. The 14-point jump overall is explained by the edits, not by noise.',
            },
            {
              text: 'The harness must have a bug since results changed',
              why: 'The harness sha is identical and the unchanged tasks are stable, which argues against a harness problem.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'dat-debug-score-drift-3',
          kind: 'code-bug',
          bridge: "A colleague confirms with their own query and gets 0.52 instead of 0.55. Look at it.",
          interviewer: "Their query is meant to give the run's pass rate. Why does it disagree?",
          code: {
            lang: 'sql',
            source: `SELECT t.run_id, AVG(t.reward) AS pass_rate
FROM trials t
JOIN scores s ON s.trial_id = t.id
GROUP BY t.run_id;`,
          },
          bugLines: [3],
          explanation:
            "Scores are per criterion per scorer, so joining trials to scores produces one row per score. A trial with five criteria is counted five times and a trial with no scores is dropped, so the average is weighted by how many scores each trial has. Average the reward over trials directly, or aggregate scores to one row per trial before any join.",
          fixedSource: `SELECT run_id, AVG(reward) AS pass_rate
FROM trials
WHERE status IN ('ok', 'timeout')
GROUP BY run_id;`,
        },
        {
          id: 'dat-debug-score-drift-4',
          kind: 'open',
          bridge: "Okay, so how do we make this impossible next time?",
          interviewer:
            "What changes to the data model and the process stop in-place edits from silently moving numbers?",
          modelAnswer: para(
            "Three layers. In the data model, task_versions are immutable: a row is never updated, and a runs manifest lists the version ids it ran. A trial references the version, so an edit cannot reach a score that already exists.",
            "In the process, CI recomputes the content hash of every task directory and fails if a hash differs from the one in the latest version row without a new version being created. The edit and the version bump are the same commit. For each exploit fix I record patched_in, so scores before the patch are marked as possibly inflated.",
            "In reporting, any comparison between runs goes through the guard I described earlier: it lists the versions on both sides and refuses, or prints a not like for like warning, when they differ. For a real before-and-after on edited tasks, I rerun the old model on the new versions, which costs money but is the only honest comparison. I would measure how often the guard fires, since a rate near zero for a team that edits tasks weekly would mean it is not wired in.",
          ),
          keyPoints: [
            'task_versions immutable; runs list version ids; trials reference versions',
            'CI recomputes task hashes and fails on an unversioned change',
            'Edit and version bump land in the same commit',
            'Comparison guard refuses or warns when version sets differ',
            'To compare across edits, rerun the old model on the new versions',
          ],
        },
      ],
      takeaway:
        "When the model and harness are fixed and the number moves, suspect what was measured. Pin versions immutably, enforce it in CI, and make comparisons list the versions on both sides.",
    },

    // ───────────────────────── 9. Synthetic generation ─────────────────────────
    {
      id: 'dat-synthetic-generation',
      title: 'Synthetic task generation and its validation loop',
      level: 'core',
      setup:
        "The interviewer's team wants to scale beyond hand-written tasks and asks how you would do it without poisoning the benchmark.",
      steps: [
        {
          id: 'dat-synthetic-generation-1',
          kind: 'open',
          interviewer:
            "Expert-written tasks are expensive, so we want to generate them. What patterns would you use, and what decides whether a generated task is accepted?",
          modelAnswer: para(
            "The patterns I know: mine real issues and fixes from repositories, inject bugs into healthy code in the style of SWE-smith, turn forum questions into containerized tasks with generated tests, and rewrite seed tasks to change difficulty. Cascaded construction of instruction, environment, solution, Dockerfile and tests is the usual shape for the forum-question route.",
            "Generation is the easy part; **validation is the whole game**. My acceptance gate is executable: the Docker image builds, the tests fail on the pristine environment, the reference solution makes them pass, and plausible wrong solutions fail. I would generate a few mutated wrong solutions and require every one to fail. Cheaper filters come first: syntax checks, then independent LLM review of the tests, ideally by a different model than the author, for several rounds.",
            "Then **learnability filtering**: keep tasks the current model solves sometimes, because tasks at 0% or 100% give no signal. The risks I plan for are weak verifiers, unrealistic tasks, correlated errors when one model writes and reviews, and leakage between training and eval sets. So I keep a small human-written seed set, deduplicate aggressively, hold out eval tasks, and hand-audit a sample of accepted tasks to measure how many are actually good.",
          ),
          keyPoints: [
            'Patterns: mine issues and fixes, inject bugs, convert forum questions, rewrite seeds',
            'Executable gate: tests fail pristine, oracle passes, wrong solutions fail',
            'Cheap filters first; independent LLM review by a different model',
            'Learnability filtering: keep tasks solved sometimes',
            'Risks: weak verifiers, correlated errors, leakage; keep human seeds and audit a sample',
          ],
          code: {
            lang: 'bash',
            caption: 'Acceptance gate as a script (outline)',
            source: `#!/usr/bin/env bash
set -euo pipefail
task="$1"
docker build -t "cand-$task" "$task/environment"
./run_tests.sh "$task" pristine   && { echo "REJECT: tests pass on pristine"; exit 1; }
./run_tests.sh "$task" oracle     || { echo "REJECT: oracle fails"; exit 1; }
for m in "$task"/mutants/*; do
  ./run_tests.sh "$task" "$m"     && { echo "REJECT: wrong solution passes: $m"; exit 1; }
done
echo "ACCEPT"`,
          },
        },
        {
          id: 'dat-synthetic-generation-2',
          kind: 'mcq',
          bridge: "Pick the gate you would trust most.",
          interviewer: "Which single check is the strongest evidence that a generated task is sound?",
          options: [
            {
              text: 'An LLM reviewer says the tests look correct',
              why: 'Useful as a filter, but it is the same kind of model that wrote the tests, so errors are correlated and nothing was executed.',
            },
            {
              text: 'The reference solution passes the tests and several plausible wrong solutions fail them',
              why: 'Correct. This checks both directions by execution: the tests accept the right behaviour and reject wrong behaviour.',
            },
            {
              text: 'The Dockerfile builds without errors',
              why: 'A task can build and still have tests that pass for any input. Building is necessary, not sufficient.',
            },
            {
              text: 'The model that generated the task can solve it',
              why: 'A task solved by its own author says little about difficulty or correctness, and it biases the set toward that model.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'dat-synthetic-generation-3',
          kind: 'oneword',
          bridge: "Good. A term for the filter on difficulty.",
          interviewer:
            "Keeping only tasks the current model solves some of the time, not never and not always, is called what kind of filtering? One word.",
          accepted: ['learnability', 'learnability filtering', 'learnable'],
          explanation:
            "Learnability filtering keeps tasks near the model's frontier. Tasks that always pass or always fail carry no training or evaluation signal.",
        },
        {
          id: 'dat-synthetic-generation-4',
          kind: 'code-fill',
          bridge: "Finish the gate in Python.",
          interviewer: "Complete the acceptance function. Require at least three mutants.",
          lang: 'python',
          template: `def accept(task, mutants):
    if not run_tests(task, task.oracle).passed:
        return False
    if len(mutants) < ___:
        return False
    return all(not run_tests(task, m).___ for m in mutants)`,
          blanks: [['3'], ['passed']],
          explanation:
            "The oracle must pass, and every mutated wrong solution must fail. Requiring a minimum number of mutants stops a task being accepted vacuously when mutant generation failed. Three is a reasonable floor, not a magic number; more mutants catch more weak tests at more cost.",
        },
      ],
      takeaway:
        "Generation scales cheaply and validation decides quality. Gate on execution, filter for learnability, and keep human seeds and audits to catch correlated errors.",
    },

    // ───────────────────────── 10. Debug: synthetic quality ─────────────────────────
    {
      id: 'dat-debug-synthetic-quality',
      title: 'Debug: high acceptance, poor quality',
      level: 'deep',
      setup:
        "Debugging round. A synthetic task pipeline reports a very healthy acceptance rate and the interviewer is suspicious.",
      steps: [
        {
          id: 'dat-debug-synthetic-quality-1',
          kind: 'open',
          interviewer:
            "The pipeline log below looks great to the project lead. Tell me what it does and does not show, and what you do next.",
          modelAnswer: para(
            "The acceptance number is a process metric, not a quality metric. 171 of 200 accepted is 85.5%, but the hand audit is the real measurement: 18 good of 30 sampled is 60%. With only 30 items the uncertainty is wide, roughly 43% to 77% with a normal approximation, so I would say it is probably well below what the lead thinks, and I would audit more before quoting a precise figure.",
            "The audit also tells me why. Seven ambiguous instructions mean the instruction and tests disagree on what is asked. Five tests checking implementation details mean the tests accept only the oracle's way of solving it, which my mutant check cannot see, because mutants fail either way.",
            "Next moves: add a gate where a second, independently written valid solution must also pass; have a different model review instruction against tests for consistency; cluster rejected and bad accepted tasks by failure class and fix the generator prompt for the top class; and audit another batch to confirm the precision moved. I would also check the seed set for overlap with the eval set, as dedup and leakage are the other usual culprits.",
          ),
          keyPoints: [
            'Acceptance rate is process; audited precision is quality',
            '18 of 30 is 60% with a wide interval, so audit more',
            'Implementation-detail tests pass only the oracle approach; mutants cannot reveal that',
            'Add a second valid solution and a different-model consistency review',
            'Cluster failure classes, fix the generator, re-audit; check for leakage',
          ],
          code: {
            lang: 'text',
            caption: 'Evidence',
            source: `generated 200 | oracle passes 186 | all 3 mutants fail 171 | LLM review ok 184 | accepted 171
hand audit of 30 accepted: 18 good | 7 ambiguous instruction | 5 tests check implementation detail`,
          },
        },
        {
          id: 'dat-debug-synthetic-quality-2',
          kind: 'mcq',
          bridge: "You mentioned a second valid solution. Why that, specifically?",
          interviewer:
            "Which defect does requiring an independently written second valid solution to pass catch, that mutant checks cannot?",
          options: [
            {
              text: 'Tests that reject correct alternative implementations because they overfit the oracle',
              why: "Correct. Mutants test that wrong code fails; an independent correct solution tests that right code passes even when written differently.",
            },
            {
              text: 'Tests that accept every submission',
              why: 'That defect is exactly what mutant checks catch: a wrong solution would pass and the task would be rejected.',
            },
            {
              text: 'Dockerfile build failures',
              why: 'A build failure shows up before any solution runs, so it is caught at a much earlier gate.',
            },
            {
              text: 'Leakage between training and eval sets',
              why: 'Leakage is a dataset-level problem addressed by deduplication and held-out splits, not by running another solution.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'dat-debug-synthetic-quality-3',
          kind: 'open',
          bridge: "Fine. Now the dataset-level risks.",
          interviewer:
            "How do you keep generated tasks from contaminating your evaluation, and from training your reviewers to agree with their authors?",
          modelAnswer: para(
            "Two separate separations. For contamination, I fix the split before generation. Eval tasks come from a held-out pool, derived from different seeds and sources than anything used for training or for prompt examples. I deduplicate near duplicates across the split, by normalised instruction text and by test or solution similarity, because a paraphrase of a training task is leakage too. Each task version records its source and its split, so the check is a query.",
            "For correlated review, the author and reviewer models should differ, and the gate that matters most is the executable one, which does not rely on any model's opinion. I keep a small human-written seed set as an anchor: I compare accept and reject decisions on those with human judgment, which would reveal a reviewer that agrees with everything.",
            "Finally, I do the hand audit on a rolling sample drawn after every generator or prompt change, and I log the failures by category. If audited precision does not recover after a generator fix, I stop scaling the batch size. The cost I accept is human time, which is small next to training on a flawed set.",
          ),
          keyPoints: [
            'Fix the split before generation; eval from a held-out pool',
            'Dedupe across the split, including paraphrases',
            'Record source and split on each task version',
            'Different author and reviewer models; rely on executable gates',
            'Rolling hand audit after each generator change; stop scaling if precision does not recover',
          ],
        },
        {
          id: 'dat-debug-synthetic-quality-4',
          kind: 'oneword',
          bridge: "One term to close.",
          interviewer:
            "When the same model writes the tests and reviews them, its mistakes tend to be what kind of errors? One word.",
          accepted: ['correlated', 'correlated errors', 'shared', 'systematic'],
          explanation:
            "Errors from one source are correlated: the reviewer shares the author's blind spots, so review catches fewer defects than independent reviewers would.",
        },
      ],
      takeaway:
        "Judge a synthetic pipeline by audited precision, not acceptance rate. Add checks that test correct alternatives, separate authors from reviewers, and fix the eval split before generating.",
    },

    // ───────────────────────── 11. Human-data ops ─────────────────────────
    {
      id: 'dat-human-data-ops',
      title: 'Human-data operations and quality control',
      level: 'core',
      setup:
        "The interviewer asks about the vendor side: how a lab's data project is actually run.",
      steps: [
        {
          id: 'dat-human-data-ops-1',
          kind: 'open',
          interviewer:
            "A lab asks you to deliver expert-written tasks at scale. Walk me through how you run the project and where quality comes from.",
          modelAnswer: para(
            "The stages are: scope the project with the lab, write guidelines with examples and edge cases, recruit and vet experts, run a pilot batch, calibrate with the lab on that pilot, go to production, review in layers, deliver and iterate on feedback.",
            "Quality comes from several overlapping mechanisms. Vetting through qualification tests and trial tasks. **Reviewer layers**: a second person reviews each item, and disagreements go to an adjudicator. **Seeded gold tasks**: items with known answers mixed into the stream, to catch careless work without waiting for a reviewer. **Inter-annotator agreement** measured on overlapping items, so I know whether the guideline is clear or whether the task is just hard. Plus duplicate and plagiarism detection and checks for unauthorized LLM use.",
            "The central tension is throughput against quality, and quality at scale is usually the bottleneck. So I version guidelines and stamp every item with its guideline version, because changing the rules mid-project is a major source of rework. I track rejection reasons by category and let the top two categories drive the next guideline revision. For confidentiality I would check NDAs, IP assignment and contractor status before anything starts.",
          ),
          keyPoints: [
            'Stages: scope, guidelines, vetting, pilot, calibration, production, review, delivery',
            'Reviewer layers with an adjudicator for disagreements',
            'Seeded gold tasks catch careless work early',
            'Measure inter-annotator agreement to tell unclear guidelines from hard tasks',
            'Version guidelines; rejection reasons drive revisions; check NDA and IP basics',
          ],
        },
        {
          id: 'dat-human-data-ops-2',
          kind: 'mcq',
          bridge: "Pick the right instrument for the problem.",
          interviewer:
            "You suspect one annotator is submitting careless labels, and you want to find out without waiting for reviewers. What do you use?",
          options: [
            {
              text: 'Seeded gold tasks with known answers mixed into their queue',
              why: 'Correct. Gold items give an objective accuracy per annotator, continuously, and cheaply.',
            },
            {
              text: 'Cohen kappa between that annotator and themselves',
              why: 'An annotator agreeing with themselves measures consistency, not correctness. A careless annotator can be consistently careless.',
            },
            {
              text: 'Rewrite the guideline',
              why: 'Rewriting helps with unclear instructions, but you first need evidence that the problem is the guideline and not the person.',
            },
            {
              text: 'Increase the pay rate',
              why: 'Incentives matter at the project level, but they do not diagnose which annotator is careless.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'dat-human-data-ops-3',
          kind: 'code-fill',
          bridge: "Write the query that surfaces that annotator.",
          interviewer: "Complete the per-annotator gold accuracy query.",
          lang: 'sql',
          template: `SELECT l.annotator,
       COUNT(*) AS n_gold,
       AVG(CASE WHEN l.label = g.gold_label THEN 1.0 ELSE 0 END) AS gold_acc
FROM labels l
JOIN gold g ON g.task_id = l.task_id
GROUP BY ___
HAVING COUNT(*) >= 10
ORDER BY gold_acc ___;`,
          blanks: [['l.annotator', 'annotator'], ['ASC', 'asc']],
          explanation:
            "Group by annotator, require a minimum number of gold items so a single miss does not condemn anyone, and sort ascending so the worst accuracy surfaces first.",
        },
        {
          id: 'dat-human-data-ops-4',
          kind: 'mcq',
          bridge: "Last, a classic project failure.",
          interviewer:
            "Halfway through production the lab changes a rule in the guideline. What is the best response?",
          options: [
            {
              text: 'Edit the guideline in place and tell annotators to follow it from now on',
              why: 'Items labelled before and after the edit now follow different rules and nobody can tell which are which.',
            },
            {
              text: 'Publish a new guideline version, stamp each label with its version, and re-review or relabel the affected items',
              why: 'Correct. Versioning lets you identify exactly which items need rework, and it keeps agreement numbers interpretable.',
            },
            {
              text: 'Ignore the change until the project ends',
              why: 'The delivered data would contradict the lab requirement and the lab will find out in feedback.',
            },
            {
              text: 'Restart the project from the pilot',
              why: 'Usually too costly; most of the data is unaffected and can be kept if versions are tracked.',
            },
          ],
          answerIndex: 1,
        },
      ],
      takeaway:
        "Human-data quality is an engineering system: layered review, gold tasks, measured agreement, and versioned guidelines. Throughput versus quality is the constant trade-off.",
    },

    // ───────────────────────── 12. Kappa arithmetic ─────────────────────────
    {
      id: 'dat-agreement-kappa',
      title: 'Inter-annotator agreement and kappa by hand',
      level: 'deep',
      setup:
        "The interviewer hands you a small confusion table from two reviewers and asks for a calibrated view.",
      steps: [
        {
          id: 'dat-agreement-kappa-1',
          kind: 'open',
          interviewer:
            "Two reviewers labelled 100 tasks pass or fail. Both said pass on 70, A said pass and B fail on 10, A fail and B pass on 10, and both said fail on 10. They agree 80% of the time. Is that good?",
          modelAnswer: para(
            "Raw agreement hides how much of it is chance. Here the observed agreement is (70 + 10) / 100 = 0.80. Both reviewers say pass 80% of the time, so by chance alone they would agree on pass 0.8 times 0.8 = 0.64 of items, and on fail 0.2 times 0.2 = 0.04. Expected agreement is 0.68.",
            "Cohen's kappa is (0.80 - 0.68) / (1 - 0.68) = 0.12 / 0.32 = 0.375. Roughly speaking that is only fair agreement: much of the 80% comes from the fact that nearly everything is a pass.",
            "So no, I would not call it good. The practical response is to look at what the 20 disagreements have in common, fix the guideline or add edge-case examples, and re-measure on a new overlapping sample. I would also record the confusion table by criterion, not only overall, because a single hard criterion can drag the headline down. Interpretation bands for kappa are conventions rather than laws, so I would cite the number and the table instead of an adjective.",
          ),
          keyPoints: [
            'Observed agreement 0.80',
            'Chance agreement from marginals: 0.8 x 0.8 + 0.2 x 0.2 = 0.68',
            'kappa = (0.80 - 0.68) / 0.32 = 0.375',
            'High raw agreement with skewed labels overstates reliability',
            'Inspect disagreements, fix guideline, re-measure, report by criterion',
          ],
        },
        {
          id: 'dat-agreement-kappa-2',
          kind: 'mcq',
          bridge: "Do it again on a balanced table.",
          interviewer:
            "Another pair: both pass 40, A pass B fail 10, A fail B pass 10, both fail 40. What is kappa?",
          options: [
            {
              text: '0.8',
              why: 'That is the raw observed agreement (80 of 100). Kappa subtracts the agreement expected by chance first.',
            },
            {
              text: '0.6',
              why: 'Correct. Observed 0.8; each reviewer says pass 50% of the time, so chance agreement is 0.25 + 0.25 = 0.5. (0.8 - 0.5) / (1 - 0.5) = 0.6.',
            },
            {
              text: '0.5',
              why: '0.5 is the chance agreement, the amount to subtract, not the kappa itself.',
            },
            {
              text: '0.375',
              why: 'That is the result for the skewed table in the previous question, where chance agreement was 0.68.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'dat-agreement-kappa-3',
          kind: 'oneword',
          bridge: "Name what kappa corrects for.",
          interviewer: "Cohen's kappa adjusts the raw agreement for agreement expected by what? One word.",
          accepted: ['chance', 'random', 'luck', 'chance agreement', 'random chance'],
          explanation:
            "Kappa is (observed - expected) / (1 - expected), where expected is the agreement two raters would reach by chance given their own label frequencies.",
        },
        {
          id: 'dat-agreement-kappa-4',
          kind: 'code-fill',
          bridge: "Put it in code so the QC job can compute it nightly.",
          interviewer: "Complete the kappa function.",
          lang: 'python',
          template: `def cohens_kappa(both_yes, a_only, b_only, both_no):
    n = both_yes + a_only + b_only + both_no
    po = (both_yes + both_no) / n
    p_a = (both_yes + a_only) / n
    p_b = (both_yes + b_only) / n
    pe = p_a * p_b + (1 - p_a) * ___
    return (po - pe) / (1 - ___)`,
          blanks: [['(1 - p_b)', '1 - p_b'], ['pe']],
          explanation:
            "Chance agreement is the probability both say yes plus the probability both say no, using each rater's own marginal rate. Kappa then rescales the excess over chance by the maximum possible excess, 1 - pe. It is undefined when pe equals 1, so a production job should guard that case.",
        },
      ],
      takeaway:
        "Agreement is not kappa. Compute chance agreement from the marginals, and distrust high raw agreement on skewed labels.",
    },

    // ───────────────────────── 13. SFT and preference data ─────────────────────────
    {
      id: 'dat-sft-preference',
      title: 'SFT data and preference data',
      level: 'core',
      setup:
        "The interviewer asks how trajectories turn into training data, and when each type is the right tool.",
      steps: [
        {
          id: 'dat-sft-preference-1',
          kind: 'open',
          interviewer:
            "When would you collect gold trajectories for SFT, when preference pairs, and when would you rely on an RL environment? What does each row look like?",
          modelAnswer: para(
            "I choose by what I can verify. **Gold trajectories** are human-verified examples of finishing a task, used for supervised fine-tuning. SFT is practical when good trajectories are easy to produce but reliable graders or enough variation between attempts are not, and it comes first when the model cannot yet produce a plausible attempt at all. A row is the prompt, the full sequence of reasoning, tool calls and results, and the final answer, optionally with step labels such as good, bad, redundant or harmful.",
            "**Preference data** is pairwise comparisons or rankings, often with a written justification or a Likert score. It is still the right tool for open-ended quality, tone and safety, where no program can decide. A row is a prompt, a chosen and a rejected response, and who judged and under which guideline version.",
            "An **RL environment** fits when a verifier or rubric can score rollouts automatically: the model generates the attempts and the reward replaces the human label. These share infrastructure, because successful, verified rollouts can also be filtered into SFT data. So I keep provenance on every row: source trial, scorer, guideline or task version, and split, so training data never contains eval tasks.",
          ),
          keyPoints: [
            'SFT: good trajectories are easy to make, graders or variation are not; also the start when the model cannot attempt',
            'Gold row: prompt, steps, tool calls, final answer, optional step labels',
            'Preference: chosen and rejected, justification, judge and guideline version',
            'RL: use when a verifier or rubric scores rollouts automatically',
            'Provenance and split on every row; verified rollouts can feed SFT',
          ],
          code: {
            lang: 'text',
            caption: 'Illustrative preference row (JSONL, field names are a choice)',
            source: `{"prompt_id":"p-0412","chosen":"resp-a","rejected":"resp-b","justification":"A asks for the missing file path; B guesses.","annotator":"ann-17","guideline_version":3}`,
          },
        },
        {
          id: 'dat-sft-preference-2',
          kind: 'mcq',
          bridge: "That's the map. Pick the right fit.",
          interviewer:
            "SFT on human gold trajectories is most justified in which situation?",
          options: [
            {
              text: 'Good example trajectories are easy to obtain, but a reliable automatic grader is not available',
              why: 'Correct. SFT needs examples, not a reward function, so it fits when you can show the behaviour but cannot score attempts automatically.',
            },
            {
              text: 'A cheap exact verifier exists and the model already succeeds on 30% of attempts',
              why: 'That is the favourable case for RL with verifiable rewards, since the model produces varied attempts the verifier can score.',
            },
            {
              text: 'You need to measure the final benchmark number',
              why: 'Measurement is evaluation, a different job. Training data is not how you measure.',
            },
            {
              text: 'You want to rank two models on tone',
              why: 'Subjective ranking is the preference-data or judge use case, not gold-trajectory SFT.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'dat-sft-preference-3',
          kind: 'code-bug',
          bridge: "Here is a pair builder that turns rollouts into preference pairs.",
          interviewer: "The resulting dataset trains on nonsense pairs. Find the bug.",
          code: {
            lang: 'python',
            source: `def make_pairs(trials):
    pairs = []
    for a in trials:
        for b in trials:
            if a.reward > b.reward:
                pairs.append({"prompt": a.task_version_id, "chosen": a.trajectory_uri, "rejected": b.trajectory_uri})
    return pairs`,
          },
          bugLines: [5],
          explanation:
            "The comparison runs across all trials, so a high-reward rollout of one task is paired with a low-reward rollout of a different task, and the pair is labelled with only the first task's prompt. A preference pair is only meaningful for the same prompt, so the condition must also require a.task_version_id == b.task_version_id.",
          fixedSource: `            if a.task_version_id == b.task_version_id and a.reward > b.reward:`,
        },
        {
          id: 'dat-sft-preference-4',
          kind: 'open',
          bridge: "Now the loop between environments and training data.",
          interviewer:
            "You are asked to turn your environment's rollouts into SFT data. What do you filter on, and what do you worry about?",
          modelAnswer: para(
            "I select by verified outcome: trials whose terminal status is ok and whose reward comes from the real verifier at a pinned task version, and I prefer ones with no exploit flags. I check the trajectory itself too, because a passing rollout that edited the tests or read the answer key teaches the wrong behaviour. The exploits table and the integrity criteria are the filter for that.",
            "Then diversity and balance. If I keep only the easiest tasks, the dataset teaches the easy behaviour. I cap per task, keep a spread of difficulty, and sometimes prefer shorter successful trajectories, though I would check that I am not teaching the model to stop early.",
            "The big worry is leakage. Training rows must carry the task version and split, and rows from eval tasks are excluded by query, not by memory. Another worry is that rollouts from the model I am training have its own blind spots, so I would keep some human gold trajectories as an anchor. I would measure the effect by training a small model on the filtered set versus an unfiltered one and comparing on held-out tasks, if I have the hardware. If I do not, my deliverable is the clean, provenance-stamped dataset.",
          ),
          keyPoints: [
            'Select by verified outcome at a pinned task version',
            'Exclude exploited passes: edited tests, read answer key',
            'Balance difficulty, cap per task, watch for teaching early stopping',
            'Provenance and split on rows; exclude eval tasks by query',
            'Keep human gold as an anchor; compare filtered versus unfiltered if training is possible',
          ],
        },
      ],
      takeaway:
        "Pick the data type by what you can verify. Keep provenance on every training row, filter out exploited passes, and never let eval tasks into training sets.",
    },

    // ───────────────────────── 14. Build order ─────────────────────────
    {
      id: 'dat-build-order',
      title: 'What to build first and what to ignore until the loop closes',
      level: 'warmup',
      setup:
        "The final question is about judgment: one person, four weeks, no GPU.",
      steps: [
        {
          id: 'dat-build-order-1',
          kind: 'open',
          interviewer:
            "You have four weeks, one person and no GPU, and you must produce an eval or environment you can defend. What do you build each week, and how do you know it worked?",
          modelAnswer: para(
            "Week one, one task end to end on Docker locally: instruction, environment, tests, an oracle solution. It worked when the task CI is green: tests fail on the pristine environment, pass after the solution, and give the same reward twice.",
            "Week two, attack the verifier. I label thirty trajectories by hand, report agreement, add a three-test rule in CI, and run an hour of hacker-fixer loop on my own task. It worked if I found and fixed at least one exploit myself, and I record it in an exploits file.",
            "Week three, fifty concurrent trials on a provider, with resume, a budget cap and a cost-per-rollout figure written down. It worked when a killed run resumes without redoing finished trials. Week four, a thousand concurrent, one manifest, one interval and one page of results. It worked when someone else can recompute the number.",
            "Then I build a second task. If it takes two days instead of five, the format is real; if it takes five, the format is missing something and the third task will tell me what.",
          ),
          keyPoints: [
            'Week 1: one task end to end; fails pristine, passes after oracle, same reward twice',
            'Week 2: attack the verifier; labelled trajectories, three-test rule, find an exploit yourself',
            'Week 3: concurrent trials with resume, budget cap, cost per rollout',
            'Week 4: thousand concurrent, one manifest, one interval, a recomputable page',
            'Second task duration tells you whether you built a format or a one-off',
          ],
        },
        {
          id: 'dat-build-order-2',
          kind: 'mcq',
          bridge: "Good. And what do you deliberately not build?",
          interviewer:
            "Which of these should wait until the first loop has closed?",
          options: [
            {
              text: 'Fine-tuning a judge model and hosting a public leaderboard',
              why: 'Correct. Both are separate projects on top of the first loop. Judge fine-tuning, reward models, leaderboards and public benchmark hosting are all worth deferring.',
            },
            {
              text: 'Pinning the image digest in the task version',
              why: 'That is cheap and foundational; skipping it makes every later number irreproducible.',
            },
            {
              text: 'An idempotent trial key',
              why: 'This is a day-one decision. Without it, the first killed run will double count.',
            },
            {
              text: 'A stats script with bootstrap intervals',
              why: 'The stats script is what stops you from believing a three-point difference, so it is part of the first loop, not an extra.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'dat-build-order-3',
          kind: 'open',
          bridge: "One last question on why the order is what it is.",
          interviewer:
            "Why does a grader you will train against need different engineering from a grader a human reads?",
          modelAnswer: para(
            "An eval grader is read by a human: a wrong verdict is a number someone can question and a postmortem can fix. A reward grader is optimised against by a policy, and a policy will find every hole at a scale and persistence no human reviewer has. A quirk that is a rounding error in an eval becomes the main thing the policy learns.",
            "So the engineering differs in four ways. First, an exploit suite: every way the task was gameable becomes a script that must fail, and it grows over years. Second, a sealed verifier: tests and oracle are not visible or writable to the agent. Third, negative rewards for forbidden behaviour such as editing tests, so hacking is not neutral. Fourth, careful versioning, because when a policy exploits a hole I need to know which version and which rollouts were affected.",
            "That is also why the honest ordering, for someone without a GPU, is environment first, grader second, and training only if a team with hardware wants the rollouts. Training infrastructure and my own sandbox fleet come after, since a bad environment trained on is worse than no environment, and the skills transfer without owning the hardware.",
          ),
          keyPoints: [
            'Eval grader is read by a human; reward grader is optimised against by a policy',
            'Exploit suite that grows over time',
            'Sealed verifier: tests and oracle hidden from the agent',
            'Negative rewards for forbidden behaviour',
            'Versioning to identify which rollouts hit a hole',
          ],
        },
      ],
      takeaway:
        "Close the loop on one task, then attack the verifier, then scale, and defer judge tuning, leaderboards and your own fleet. Treat a reward grader as something a policy will attack.",
    },

    // ───────────────────────── 15. Debug: secrets in trajectories ─────────────────────────
    {
      id: 'dat-debug-trajectory-secrets',
      title: 'Debug: a credential shows up in stored trajectories',
      level: 'core',
      setup:
        "Debugging round. A routine grep over the trajectory bucket before sharing a dataset with a lab turns up something it should not.",
      steps: [
        {
          id: 'dat-debug-trajectory-secrets-1',
          kind: 'open',
          interviewer:
            "The grep below hits 14 trajectory files. Nothing has been shared yet. What is your first move, and how do you find the root cause?",
          modelAnswer: para(
            "First move is containment, not analysis: treat the key as leaked, rotate it, and freeze any export job from that bucket. Rotation is cheap and the files have been sitting in storage that other people and jobs can read. Only then do I investigate.",
            "The evidence says the key is in a tool_result, the output of a shell command, not in anything the model wrote. So the agent ran something like env or cat on a config file inside the sandbox, which means the sandbox held a real credential. That is the root cause, and the redaction is only the second line of defence. I check which task images or harness config inject it, whether it was a long-lived key with broad scope, and whether any of the 14 trials used it for something outbound.",
            "Fix in layers. Do not put real secrets in the sandbox at all: use a short-lived, narrowly scoped token or a proxy outside the sandbox that attaches credentials. Redact at write time, before the row reaches object storage, over every field that carries text. Add a scan to the export path that fails closed. Then purge or rewrite the 14 files and note that the ledger is derived, so a rebuild will pick up the clean files.",
          ),
          keyPoints: [
            'Contain first: rotate the key, freeze exports',
            'Secret is in a tool_result, so the sandbox held a real credential: that is the root cause',
            'Use short-lived scoped tokens or an outside proxy, not secrets in the sandbox',
            'Redact at write time on every text field; scan on export and fail closed',
            'Rewrite the files, then rebuild the derived ledger',
          ],
          code: {
            lang: 'text',
            caption: 'Evidence',
            source: `$ grep -rlE 'AKIA[0-9A-Z]{16}' trajectories/ | wc -l
14
$ grep -hE 'AKIA' trajectories/r51/*.jsonl | head -1 | cut -c1-120
{"type":"tool_result","step":4,"exit_code":0,"stdout_tail":"AWS_ACCESS_KEY_ID=AKIA...\\nAWS_SECRET_ACCESS_KEY=..."}`,
          },
        },
        {
          id: 'dat-debug-trajectory-secrets-2',
          kind: 'code-bug',
          bridge: "You mentioned write-time redaction. This is the version someone shipped last quarter.",
          interviewer: "It still let the key through. Find the bug.",
          code: {
            lang: 'python',
            source: `import re

SECRET = re.compile(r"(sk-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16})")

def redact(row):
    if row["type"] == "assistant":
        row["content"] = SECRET.sub("[REDACTED]", row["content"])
    return row`,
          },
          bugLines: [6],
          explanation:
            "The model's own messages are the least likely place for a secret. Tool results and tool-call arguments carry command output and file contents, which is where an env dump lands. Redact every string field in every row type. A regex list also only catches formats you thought of, so it complements removing the secret from the sandbox rather than replacing it.",
          fixedSource: `def redact(row):
    for key, value in row.items():
        if isinstance(value, str):
            row[key] = SECRET.sub("[REDACTED]", value)
    return row`,
        },
        {
          id: 'dat-debug-trajectory-secrets-3',
          kind: 'mcq',
          bridge: "Last, the design choice behind the fix.",
          interviewer:
            "Which control removes the most risk for this class of incident?",
          options: [
            {
              text: 'A better regex list in the redactor',
              why: 'It helps, but it only catches formats you anticipated, and the secret has already been read by the agent and sits in its context.',
            },
            {
              text: 'Never placing long-lived credentials in the sandbox; hand the agent a short-lived scoped token or a proxy',
              why: 'Correct. If the secret is not in the sandbox it cannot reach the trajectory, the model context or a training set, and a leaked short-lived token expires on its own.',
            },
            {
              text: 'Encrypting the trajectory bucket',
              why: 'Encryption at rest protects against disk theft, not against people and jobs that are allowed to read the bucket.',
            },
            {
              text: 'Telling the agent in the prompt not to print environment variables',
              why: 'A prompt is not a control. The agent may be adversarial, confused or simply thorough, and the instruction does nothing for the model after a context change.',
            },
          ],
          answerIndex: 1,
        },
      ],
      takeaway:
        "A secret in a trajectory means a secret in the sandbox. Rotate first, remove the credential from the environment, then redact on every text field at write time and scan on export.",
    },

    // ───────────────────────── 16. Cost per rollout ─────────────────────────
    {
      id: 'dat-cost-per-rollout',
      title: 'Cost per rollout and cost per solved task',
      level: 'core',
      setup:
        "The interviewer asks the question finance asks: what will a thousand rollouts cost, and is the cost column in the ledger useful.",
      steps: [
        {
          id: 'dat-cost-per-rollout-1',
          kind: 'open',
          interviewer:
            "Estimate the model cost of a 1,000-rollout run, then tell me how you would make the estimate trustworthy before you spend it. Assume 30 turns per rollout, an average context of 20k tokens per turn, 20k output tokens in total, and hypothetical prices of $3 per million input and $15 per million output tokens.",
          modelAnswer: para(
            "Input dominates because every turn resends the context. 30 turns times 20k average context is 600k input tokens per rollout, which at $3 per million is $1.80. Output is 20k tokens at $15 per million, $0.30. So about $2.10 per rollout and about $2,100 for 1,000, before sandbox compute. The prices are placeholders; I would take real ones from the current price sheet.",
            "Two things move it a lot. Prompt caching, if the provider supports it and your harness keeps the prefix stable, can cut the input line sharply, so I check whether cached tokens are billed differently and record them separately. And the rollout length distribution is not the average: a few runaway rollouts that hit the turn cap can dominate, so I look at the p95 as well as the mean.",
            "To trust it, I run 20 real rollouts first, record input, output and cached tokens plus sandbox seconds per trial in the ledger, and extrapolate from the measured mean and spread. I also set a hard budget cap in the harness so a bad estimate stops the run instead of finishing it. Then the real number goes into the manifest next to the estimate.",
          ),
          keyPoints: [
            'Input tokens dominate: turns times average context, resent every turn',
            '600k input at $3/M = $1.80; 20k output at $15/M = $0.30; about $2.10, about $2,100 per 1,000',
            'Caching and the p95 rollout length change the answer; record cached tokens separately',
            'Measure 20 pilot rollouts before extrapolating; set a hard budget cap',
            'Prices are placeholders: use the current price sheet',
          ],
        },
        {
          id: 'dat-cost-per-rollout-2',
          kind: 'mcq',
          bridge: "Now the number that decides whether a task is worth running.",
          interviewer:
            "A task costs $2.10 per rollout and the pass rate is 35%. What is the cost per solved rollout, and why does it matter?",
          options: [
            {
              text: '$6.00; it is the cost to get one verified success, which is what an SFT or RL data budget actually buys',
              why: 'Correct. 2.10 / 0.35 = 6.00. Cheap-per-rollout tasks with a very low pass rate can be the expensive ones per success.',
            },
            {
              text: '$0.74; it is the cost multiplied by the pass rate',
              why: 'Multiplying by 0.35 gives 0.735, which is not a meaningful cost. You divide by the success rate to get cost per success.',
            },
            {
              text: '$2.10; the pass rate does not change the cost',
              why: 'The cost per rollout is unchanged, but the cost of each success is what you pay when you only keep verified successes.',
            },
            {
              text: '$17.50; it is the cost divided by 0.12',
              why: 'Nothing in the problem gives 0.12. The pass rate is 0.35, and cost per success is cost divided by that.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'dat-cost-per-rollout-3',
          kind: 'code-fill',
          bridge: "Put it in the ledger so it is a query, not a spreadsheet.",
          interviewer:
            "Complete the query that gives cost per verified pass for each run. Assume reward is 1.0 on a pass and 0.0 otherwise, and cost_usd is stored per trial.",
          lang: 'sql',
          template: `SELECT run_id,
       SUM(cost_usd) / NULLIF(SUM(reward), ___) AS cost_per_pass
FROM trials
GROUP BY ___;`,
          blanks: [['0'], ['run_id']],
          explanation:
            "NULLIF turns a zero pass count into NULL instead of a division error, so a run with no successes reports no number rather than a crash or an infinite cost. The sum includes failed rollouts on purpose: that is what you paid to find the successes.",
        },
      ],
      takeaway:
        "Cost is turns times context, not output length. Measure a pilot, cap the budget, and judge tasks by cost per verified success.",
    },
  ],
}
