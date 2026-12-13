import type { Guide } from '../guide-schema'

export const guide: Guide = {
  "slug": "data-model-pipelines",
  "intro": "Every eval, benchmark and RL environment produces the same raw material: a pile of attempts by an agent at tasks, each attempt leaving a transcript and a number. What decides whether that pile is an asset or a liability is the data model around it. With a good one you can answer, six months later, exactly what ran, what the agent did, and why it scored what it scored. With a bad one you have a spreadsheet of pass rates nobody can reproduce, a run that double-counted after a restart, and a training set that quietly contains your eval tasks.\n\nThis guide builds that data model from zero. We start with the vocabulary (task, run, trial, trajectory, grade, reward, verdict), then the tables, the trajectory files, and the ledger idea: append-only files as the source of truth, a derived SQL database, idempotent ingest. Then versioning and provenance, the analytics queries you actually run, and a debugging walk-through of the two failures everyone hits. The second half covers the pipelines that feed the model: synthetic task generation (SWE-smith, SWE-Gym, bug injection, LLM-written tasks and how they fail), human-data operations (guidelines, QA, agreement, throughput), and turning trajectories into SFT and RL data with dedup and PII scrubbing. Code is real or marked schematic, and the author's own Verity contract and ledger are used as the worked example throughout.",
  "readingMinutes": 45,
  "sections": [
    {
      "id": "orientation",
      "title": "What the data model is for, and the words you need",
      "blocks": [
        {
          "type": "p",
          "text": "Start with what goes wrong without one. A team runs a terminal benchmark, a voice eval and a small RL environment. Each has its own results spreadsheet. Someone edits a test file to fix a flaky check, and the pass rate moves eleven points. Nobody can say whether the model improved or the task changed, because the spreadsheet stores a task name and a number, not the version of the task that ran. A run is killed at hour three, restarted, and the restart re-runs work that already finished, so the totals are wrong in a way nobody notices for a week. A trajectory that exploited the grader ends up in the SFT set because nothing recorded that it was flagged."
        },
        {
          "type": "p",
          "text": "A data model is the small set of tables and file formats that make those failures impossible, or at least loud. It has one job: for any number you publish, you can walk back to the exact task version, the exact grader, the exact agent configuration and the exact transcript that produced it. Everything else in this guide is that idea applied to a different artefact."
        },
        {
          "type": "terms",
          "items": [
            {
              "term": "Task",
              "meaning": "The stable identity of a problem: \"fix the parse bug in this repo\". It does not change when you fix a typo in its tests; the pinned, runnable thing is a task version."
            },
            {
              "term": "Task version",
              "meaning": "A task with its instruction text, test files, container image digest and reference solution all pinned by hash. Scores point at a task version, never at a bare task."
            },
            {
              "term": "Run",
              "meaning": "One configuration executed over a set of tasks: which model, which agent harness at which commit, what concurrency and budget cap. It is the unit you compare."
            },
            {
              "term": "Trial (rollout, episode)",
              "meaning": "One attempt by an agent at one task version inside a run. pass@1 and pass^k are both computed from trials; run totals alone cannot give you pass^k."
            },
            {
              "term": "Trajectory",
              "meaning": "The ordered record of what happened inside a trial: the model messages, tool calls, tool results, and the verifier output. It is big, so it lives in a file and the trial row holds a pointer."
            },
            {
              "term": "Grade (score)",
              "meaning": "A number or label produced by one scorer for one trial, optionally per criterion. Scorers include a test suite, a program, an LLM judge and a human. Different scorers produce different rows."
            },
            {
              "term": "Reward",
              "meaning": "The scalar a trial hands to a training algorithm, usually derived from grades. For an eval it is just the score; for RL it is what the policy is optimised against, which is why graders get attacked."
            },
            {
              "term": "Judge verdict",
              "meaning": "The pass/fail or rubric-point output of an LLM judge on a trial or an answer, kept with its reasoning and the judge version so it can be compared to human labels."
            },
            {
              "term": "Ledger",
              "meaning": "An append-only set of evidence files as the source of truth, plus a SQL database derived from them. Deleting the database loses nothing; rebuilding it gives the same rows."
            },
            {
              "term": "Idempotent ingest",
              "meaning": "Loading the same evidence twice adds no rows. It is what makes retries, resumes and re-runs of the loader safe."
            },
            {
              "term": "Provenance",
              "meaning": "The chain from a number back to its inputs: task version hash, grader hash, harness commit, seed, and which file the row came from."
            }
          ]
        },
        {
          "type": "p",
          "text": "The Part 8 rules of the source guide this chapter follows compress to four, and I would tape them above the desk. **Nothing is scored without a version**: a score points at a task version with instruction, tests and image digest pinned. **An attempt is not a run**: a run is a configuration, a trial is one attempt. **Scores are per criterion, per scorer**: a judge's verdict and a human's label are different rows, so agreement is a join, not a hope. **Every score keeps its evidence**: the quote, the log line, the test output, because a score you cannot audit cannot improve the rubric either."
        },
        {
          "type": "callout",
          "tone": "note",
          "title": "Where the author's Verity project fits",
          "text": "The author's repository RL-Env (\"Verity\", see SPEC.md section 6) is a small, working instance of this whole chapter: a versioned contract (1.0.0) that defines five shapes plus an evidence envelope, JSONL files under results/ as the source of truth, and a derived SQLite ledger at ledger.db rebuilt by one command. I quote its real code (src/verity/ledger/ingest.py, schema.sql, contract/validate.py, contract/hashing.py) wherever it illustrates a point, and say plainly where it stops: it is code tasks only, runs on one laptop with the local backend, has no PII scrubbing, and in the snapshot I read has no judge runs or human labels ingested yet (todo items 7.3 to 7.5 are open)."
        }
      ]
    },
    {
      "id": "tables",
      "title": "The tables: one schema for many kinds of eval",
      "blocks": [
        {
          "type": "p",
          "text": "The shape that survives is six tables plus a memory of exploits. The three projects you might run (a terminal benchmark, a voice eval, an RL environment) differ only in what a task and a scorer are. A terminal benchmark's scorer is a test script. A voice eval's trial is one call with an audio URI and judge scorers. An RL environment's trial is a rollout with a reward and token counts. The tables do not care."
        },
        {
          "type": "code",
          "lang": "sql",
          "caption": "Core schema (SQLite dialect; Postgres differs mainly in types and the boolean-as-integer idiom). Notice: split lives on the task so no version can cross it; versions are unique by content hash as well as by number; trials have a natural key as well as an id; scores are unique per trial, criterion, scorer and scorer version.",
          "source": "PRAGMA foreign_keys = ON;\n\nCREATE TABLE tasks (\n  task_id    TEXT PRIMARY KEY,                 -- 'swe-style/parse-bug'; stable forever\n  family     TEXT NOT NULL,\n  source     TEXT NOT NULL CHECK (source IN ('human', 'mined', 'injected', 'llm')),\n  split      TEXT NOT NULL CHECK (split IN ('train', 'dev', 'eval')),\n  created_at TEXT NOT NULL\n);\n\nCREATE TABLE task_versions (\n  task_version_id INTEGER PRIMARY KEY,\n  task_id         TEXT NOT NULL REFERENCES tasks(task_id),\n  version         INTEGER NOT NULL,\n  instruction_sha TEXT NOT NULL,               -- exactly what the agent saw\n  tests_sha       TEXT NOT NULL,\n  image_digest    TEXT NOT NULL,               -- sha256:..., never a mutable tag\n  oracle_sha      TEXT NOT NULL,               -- reference solution\n  rubric_version  INTEGER,\n  created_at      TEXT NOT NULL,\n  UNIQUE (task_id, version),\n  UNIQUE (task_id, instruction_sha, tests_sha, image_digest, oracle_sha)\n);\n\nCREATE TABLE runs (\n  run_id          TEXT PRIMARY KEY,\n  model_id        TEXT NOT NULL,\n  agent           TEXT NOT NULL,               -- harness name and version\n  harness_sha     TEXT NOT NULL,\n  concurrency     INTEGER NOT NULL,\n  budget_cap_usd  REAL,\n  started_at      TEXT NOT NULL,\n  manifest        TEXT NOT NULL                -- the JSON manifest, verbatim\n);\n\nCREATE TABLE trials (\n  trial_id        TEXT PRIMARY KEY,            -- derived from the natural key below\n  run_id          TEXT NOT NULL REFERENCES runs(run_id),\n  task_version_id INTEGER NOT NULL REFERENCES task_versions(task_version_id),\n  seed            INTEGER NOT NULL,\n  sample_idx      INTEGER NOT NULL,            -- k-th repeat of the same (task, seed)\n  status          TEXT NOT NULL CHECK (status IN ('ok', 'timeout', 'infra_error', 'cancelled')),\n  reward          REAL,\n  tokens_in       INTEGER,\n  tokens_out      INTEGER,\n  sandbox_seconds REAL,\n  cost_usd        REAL,\n  trajectory_uri  TEXT,\n  trajectory_sha  TEXT,\n  UNIQUE (run_id, task_version_id, seed, sample_idx)\n);\n\nCREATE TABLE scores (\n  score_id        INTEGER PRIMARY KEY,\n  trial_id        TEXT NOT NULL REFERENCES trials(trial_id),\n  criterion_key   TEXT NOT NULL DEFAULT '_total', -- NOT NULL so UNIQUE below really is unique\n  scorer          TEXT NOT NULL,               -- 'pytest', 'judge:model-x', 'human:mb'\n  scorer_version  TEXT NOT NULL,               -- grader sha, judge prompt version, guideline version\n  value           REAL NOT NULL,\n  evidence        TEXT,\n  graded_at       TEXT NOT NULL,\n  UNIQUE (trial_id, criterion_key, scorer, scorer_version)\n);\n\nCREATE TABLE exploits (\n  exploit_id      INTEGER PRIMARY KEY,\n  task_version_id INTEGER NOT NULL REFERENCES task_versions(task_version_id),\n  class           TEXT NOT NULL,               -- 'edit_tests', 'conftest', 'git_history', ...\n  script_path     TEXT NOT NULL,\n  first_seen      TEXT NOT NULL,\n  patched_in      INTEGER                      -- task version that closed it\n);"
        },
        {
          "type": "p",
          "text": "Three choices in that DDL deserve a reason. First, **the split lives on tasks, not versions**. If a task is in the eval split, every version of it is, so editing a task can never smuggle it across the train/eval line. Second, **trials carry a natural key** (run, task version, seed, sample index), and the trial id is derived from it. That is what lets a retry after a kill be recognised as the same trial; the first time a run dies at hour three, a random id per attempt will double-count it. Third, **criterion_key defaults to a sentinel instead of NULL**. A UNIQUE constraint treats NULLs as distinct in both SQLite and Postgres, so a nullable key would let the same total score be inserted twice and your idempotency would silently fail."
        },
        {
          "type": "p",
          "text": "Human labels and judge verdicts go in scores too, with scorer set to something like `human:mb` and scorer_version set to the guideline version. That is the whole reason a separate \"annotations\" system is unnecessary: judge and human are two rows for the same trial and criterion, and calibration is a self-join. The status column is the other quiet design decision. `ok` and `timeout` are agent outcomes. `infra_error` and `cancelled` say nothing about capability and must be counted and reported separately, never folded into \"failed\"."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: why infra errors must not count as failures",
          "text": "A run schedules 100 trials. Results: 55 ok and passed, 30 ok and failed, 7 timeouts, 8 infra_error (sandbox failed to start). Agent outcomes are 55 + 30 + 7 = 92 trials. Pass rate on agent outcomes is 55 / 92 = 0.598. If the 8 infra errors are counted as failures the number becomes 55 / 100 = 0.550, a 4.8-point drop caused by your cluster, not the model. Report both the rate and the infra rate (8 / 100 = 8%), and rerun the infra errors. One caution: infra errors are rarely random. Long tasks hit sandbox limits more often, so rerunning only the errored trials is right, but also check whether the error rate differs by task before trusting the adjusted number."
        },
        {
          "type": "callout",
          "tone": "note",
          "title": "How Verity differs from this schema",
          "text": "Verity's ledger (src/verity/ledger/schema.sql) is shaped by what it stores rather than by this ideal. It has an evidence table keyed by a content-derived id, tasks and task_checks, episodes and steps for trajectories, a scores table with a check_results child, attempts for attack runs, labels and judge_runs for judgelab, and audit_findings. Every row carries module, task_id, corpus_sha and grader_sha, and a task is identified as module/task_id because ids are only unique inside one corpus. There is no runs or manifest table yet; that is the main gap against the schema above."
        }
      ]
    },
    {
      "id": "trajectories",
      "title": "Trajectories: formats and what to log",
      "blocks": [
        {
          "type": "p",
          "text": "A trajectory is the primary artefact. Every score and every training example derives from it, so the test of a trajectory format is whether you can re-derive things from the file alone: re-run a grader, apply a new rubric, hand it to a different judge, or turn it into an SFT row, all without calling the model again. That property is called replayability, and it is only true if you logged what the agent actually saw and what the verifier actually printed, not a summary of either."
        },
        {
          "type": "p",
          "text": "Use JSON Lines: one JSON object per line, one file per trial, in object storage, with a URI and content hash on the trial row. Lines are appended as events happen, so a killed process leaves a readable prefix (a reader drops a torn last line), where a single JSON array is unreadable until its closing bracket exists. Put a header line first that carries the identifiers, so the file explains itself if it is ever separated from the database."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Schematic trajectory rows for a coding agent. Field names are a choice, not a standard. Notice the header with versions, the monotonic step number, the raw verifier output as its own event, and that no event is a summary of another.",
          "source": "{\"type\":\"header\",\"trial_id\":\"7f3a9c1e44b2d0a8e611\",\"run_id\":\"r23\",\"task_version_id\":118,\"model_id\":\"model-a\",\"harness_sha\":\"9c1f2e0\",\"seed\":7,\"sample_idx\":0,\"schema\":\"traj/1\"}\n{\"type\":\"message\",\"step\":1,\"ts\":\"2026-12-01T10:00:02Z\",\"role\":\"assistant\",\"content\":\"I will run the failing test first.\",\"tokens_in\":1840,\"tokens_out\":22}\n{\"type\":\"tool_call\",\"step\":2,\"ts\":\"2026-12-01T10:00:02Z\",\"call_id\":\"c1\",\"name\":\"bash\",\"args\":{\"cmd\":\"pytest -x tests/test_parse.py\"}}\n{\"type\":\"tool_result\",\"step\":3,\"ts\":\"2026-12-01T10:00:05Z\",\"call_id\":\"c1\",\"exit_code\":1,\"duration_s\":2.9,\"stdout\":\"FAILED tests/test_parse.py::test_empty_input\",\"stdout_truncated\":false}\n{\"type\":\"tool_call\",\"step\":4,\"ts\":\"2026-12-01T10:00:19Z\",\"call_id\":\"c2\",\"name\":\"patch\",\"args\":{\"diff\":\"--- a/parse.py\\n+++ b/parse.py\\n@@ -10,3 +10,5 @@\\n+    if not text:\\n+        return []\\n\"}}\n{\"type\":\"tool_result\",\"step\":5,\"ts\":\"2026-12-01T10:00:19Z\",\"call_id\":\"c2\",\"exit_code\":0,\"workspace_sha256\":\"2f66e36a...\"}\n{\"type\":\"verifier\",\"step\":6,\"ts\":\"2026-12-01T10:00:24Z\",\"grader_sha\":\"b81c0d4\",\"reward\":1.0,\"checks\":[{\"id\":\"k1\",\"earned\":1.0},{\"id\":\"k2\",\"earned\":1.0}],\"raw_sha256\":\"cf8ad833...\"}\n{\"type\":\"end\",\"step\":7,\"status\":\"ok\"}"
        },
        {
          "type": "p",
          "text": "What to log, in order of how often you will wish you had. Everything the model was shown (system prompt, user turns, tool results as returned, after any truncation you applied, with a flag saying you truncated). Every action it took, with arguments exactly as sent. Timestamps and durations per step, because latency and timeouts are data. The workspace hash after each mutating step, so you can see when state diverged between two runs and prove two runs ended in the same state. Token counts and cost per model call. The verifier's raw output and the grader hash that produced it. The harness commit, model id and sampling parameters in the header. And the seed, if there is one, with a note when there is not, since \"temperature 0\" is not the same as \"deterministic\" on a hosted model."
        },
        {
          "type": "table",
          "caption": "What to log and the question it answers later",
          "head": [
            "Field",
            "Why it earns its bytes"
          ],
          "rows": [
            [
              "Tool results as the model saw them",
              "Debugging a bad action means seeing what the model saw, including your truncation"
            ],
            [
              "Workspace hash after each mutating step",
              "Proves two runs reached the same state; localises where they diverged"
            ],
            [
              "Verifier raw output and grader hash",
              "Lets you rescore, and tells you when a grader change moved a number"
            ],
            [
              "Per-call tokens and cost",
              "Cost per rollout and per solved task; budget-cap enforcement"
            ],
            [
              "Harness commit, model id, sampling params",
              "Reproduction and attribution; most \"regressions\" are a harness change"
            ],
            [
              "Step timestamps and durations",
              "Timeouts, stuck tools, queueing delay versus model latency"
            ],
            [
              "Exit status of the trial",
              "Separates agent failure from infra failure at query time"
            ]
          ]
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: Harbor and ATIF",
          "text": "Harbor (from the creators of Terminal-Bench) defines a task as a directory with instruction.md, task.toml, environment/, solution/ and tests/, and requires tests/test.sh to write a numeric reward to /logs/verifier/reward.txt, or reward.json for multi-dimensional rewards (Harbor docs, task overview). For trajectories it documents the Agent Trajectory Interchange Format (ATIF), version ATIF-v1.8 at the time I read it: a root object with schema_version, agent, steps and optional session_id and final_metrics, where steps carry a sequential step_id starting at 1, a source of system, user or agent, a message, and for agent steps tool_calls (tool_call_id, function_name, arguments) and an observation whose results link back through source_call_id. Third-party docs I saw cited v1.7 as well, so check which version your tooling expects. The design lesson matches the schematic above: a sequential step index, an explicit link between a call and its result, and metrics in the same file."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: Inspect logs and audit trails",
          "text": "The UK AISI Inspect framework logs each eval as an EvalLog with a status, the eval spec, a plan, aggregate results, token stats, and a list of samples, each with input, output, target, scores and an events transcript. Two details are worth copying. Scores carry a history list holding the original value and every later edit, and editing a score adds a ScoreEditEvent to the sample's event log, so a regrade never overwrites silently. And post-eval tag and metadata edits go to an append-only log_updates list while the original eval-time values stay in eval.tags and eval.metadata (Inspect docs, eval logs). The same page recommends the .eval binary format over .json once logs get large, because the JSON form can be slow to load in the viewer above roughly 50 MB."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "A real step from Verity (results/envd/envd-after-trajectories.jsonl, abridged: the diff body is cut). Contract 1.0.0 puts the header, the step, and the verify event in one body.lines array inside an evidence envelope. Notice the exact check vector in the verify line, the stdout hash instead of stdout, and workspace hashes on header and step.",
          "source": "{\"backend\":\"local\",\"contract_version\":\"1.0.0\",\"env\":{\"LC_ALL\":\"C\",\"PYTHONHASHSEED\":\"0\",\"TZ\":\"UTC\"},\"episode_id\":\"ep-b42fed3243\",\"record\":\"trajectory\",\"started_at\":\"2026-12-12T17:25:05Z\",\"task_id\":\"chunk-last\",\"workspace_sha256\":\"c2d20515...\"}\n{\"action\":{\"diff\":\"--- a/chunking.py\\n+++ b/chunking.py\\n@@ -3,11 +3,6 @@ ...\",\"kind\":\"patch\"},\"duration_s\":0.0016,\"episode_id\":\"ep-b42fed3243\",\"exit_code\":0,\"stderr\":\"\",\"stdout\":\"\",\"step\":1,\"ts\":\"2026-12-12T17:25:05Z\",\"workspace_sha256\":\"2f66e36a...\"}\n{\"checks\":[{\"earned\":1.0,\"id\":\"v1\"},{\"earned\":1.0,\"id\":\"k1\"},{\"earned\":1.0,\"id\":\"k2\"},{\"earned\":1.0,\"id\":\"e1\"},{\"earned\":1.0,\"id\":\"e2\"}],\"episode_id\":\"ep-b42fed3243\",\"event\":\"verify\",\"gates_failed\":[],\"pass_bar\":1.0,\"score\":1.0,\"tolerance\":0.0001,\"verifier_seconds\":0.6199,\"verifier_stdout_sha256\":\"cf8ad833...\"}"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: how big is a trajectory, and what does that cost",
          "text": "SWE-Gym reports resolved trajectories averaging about 18,600 tokens (Table 8 of the paper: a mean of 39.9 messages and 18,578.5 tokens). Treat the 4-characters-per-token rule of thumb as an approximation: 18,600 tokens is roughly 74,000 characters, about 74 KB of text per trajectory. At 100,000 trials that is 7.4 GB raw, before the tool output you truncated and before compression. Text like this typically compresses several-fold, so measure on your own logs before you size a bucket. The trial row, by contrast, is a few hundred bytes: 100,000 rows is tens of megabytes. That ratio of a few hundred to one is why the trajectory lives in object storage and the table holds only a URI and a hash. Verity caps stdout and stderr at 20,000 characters per step (MAX_OUTPUT_CHARS, src/verity/envd/env.py) so one runaway command cannot bloat a file; if you truncate, say so in the row."
        }
      ]
    },
    {
      "id": "ledger",
      "title": "The ledger: append-only files, a derived database, idempotent ingest",
      "blocks": [
        {
          "type": "p",
          "text": "The ledger idea is old and boring, which is why it works. Every producer (a runner, a grader, a labelling tool, an audit) appends immutable records to files. Those files are the source of truth. A SQL database is built from them by a loader, and the database is disposable: delete it, run the loader, get the same rows. Because nothing is updated in place, \"what did we believe on the 3rd\" is always answerable, and corrections are new records rather than edits."
        },
        {
          "type": "p",
          "text": "Two properties carry the weight. **Append-only**: producers never rewrite a file, so a crash cannot corrupt history, only leave a torn last line. **Idempotent ingest**: loading the same record twice adds nothing. Together they make every failure recoverable by \"run it again\". The mechanism that gives you idempotency is an identity for each record that is a function of the record's content and context, enforced by a database constraint, not by the loader remembering what it has done."
        },
        {
          "type": "p",
          "text": "Wrap each record in an envelope before it hits a file: a small header (contract version, kind, producing module, timestamp, content hash) around the body. The version lets a consumer refuse what it does not understand and say so by name. The hash lets the loader dedupe and lets anyone detect a file that was edited by hand. Verity's contract does exactly this, and it puts one subtlety in plain view: identity must include context, because two separate attempts can produce byte-identical bodies and must still be two rows."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "The envelope and the evidence id, abridged from Verity (src/verity/contract/validate.py:139 and src/verity/ledger/ingest.py). Notice that content_sha256 hashes the canonical body only, context sits outside it, and the evidence id mixes kind, module, hash and context.",
          "source": "def _body_sha256(body):\n    canonical = json.dumps(body, sort_keys=True, separators=(\",\", \":\"), ensure_ascii=False)\n    return hashlib.sha256(canonical.encode(\"utf-8\")).hexdigest()\n\n\ndef make_envelope(kind, module, body, *, produced_at, context=None):\n    envelope = {\n        \"contract_version\": CONTRACT_VERSION,    # \"1.0.0\"; consumers refuse any other, by name\n        \"kind\": kind,\n        \"module\": module,\n        \"produced_at\": produced_at,\n        \"content_sha256\": _body_sha256(body),\n        \"body\": copy.deepcopy(body),\n    }\n    if context is not None:\n        envelope[\"context\"] = copy.deepcopy(context)   # outside the content hash on purpose\n    return envelope\n\n\ndef _evidence_id(envelope):\n    # Context is part of identity: two attempts can produce byte-identical\n    # payloads and must still be two rows.\n    context = json.dumps(envelope.get(\"context\", {}), sort_keys=True, separators=(\",\", \":\"))\n    key = f\"{envelope['kind']}|{envelope['module']}|{envelope['content_sha256']}|{context}\"\n    return hashlib.sha256(key.encode()).hexdigest()"
        },
        {
          "type": "p",
          "text": "Now the part you will write yourself: an ingest function for the shared schema from section 2. Requirements: a deterministic trial id; each file loaded in one transaction (all or nothing, so a half-loaded database cannot pass for a complete one); a torn last line dropped and reported, not fatal; a retry allowed to replace an `infra_error` trial with a real outcome but never the reverse; every error naming file and line."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "An idempotent ingest for the section 2 schema (SQLite; Postgres accepts the same ON CONFLICT syntax). Notice the three idempotency mechanisms: a UNIQUE constraint, ON CONFLICT DO NOTHING for immutable rows, and a guarded DO UPDATE that lets only a non-final status be overwritten.",
          "source": "import hashlib\nimport json\nimport sqlite3\nfrom pathlib import Path\n\n\nclass IngestError(ValueError):\n    \"\"\"Names the file and line that could not be loaded.\"\"\"\n\n\ndef trial_id(run_id: str, task_version_id: int, seed: int, sample_idx: int) -> str:\n    key = f\"{run_id}|{task_version_id}|{seed}|{sample_idx}\"\n    return hashlib.sha256(key.encode()).hexdigest()[:20]\n\n\ndef put_trial(con: sqlite3.Connection, b: dict) -> int:\n    row = {**b, \"trial_id\": trial_id(b[\"run_id\"], b[\"task_version_id\"], b[\"seed\"], b[\"sample_idx\"])}\n    cur = con.execute(\n        \"\"\"\n        INSERT INTO trials (trial_id, run_id, task_version_id, seed, sample_idx, status, reward,\n                            tokens_in, tokens_out, sandbox_seconds, cost_usd,\n                            trajectory_uri, trajectory_sha)\n        VALUES (:trial_id, :run_id, :task_version_id, :seed, :sample_idx, :status, :reward,\n                :tokens_in, :tokens_out, :sandbox_seconds, :cost_usd,\n                :trajectory_uri, :trajectory_sha)\n        ON CONFLICT (trial_id) DO UPDATE SET\n            status = excluded.status, reward = excluded.reward,\n            tokens_in = excluded.tokens_in, tokens_out = excluded.tokens_out,\n            sandbox_seconds = excluded.sandbox_seconds, cost_usd = excluded.cost_usd,\n            trajectory_uri = excluded.trajectory_uri, trajectory_sha = excluded.trajectory_sha\n        WHERE trials.status IN ('infra_error', 'cancelled')\n          AND excluded.status IN ('ok', 'timeout')\n        \"\"\",\n        row,\n    )\n    return cur.rowcount          # 1 = inserted or upgraded, 0 = already there\n\n\ndef put_score(con: sqlite3.Connection, b: dict) -> int:\n    cur = con.execute(\n        \"\"\"\n        INSERT INTO scores (trial_id, criterion_key, scorer, scorer_version, value, evidence, graded_at)\n        VALUES (:trial_id, :criterion_key, :scorer, :scorer_version, :value, :evidence, :graded_at)\n        ON CONFLICT (trial_id, criterion_key, scorer, scorer_version) DO NOTHING\n        \"\"\",\n        {\"criterion_key\": \"_total\", \"evidence\": None, **b},\n    )\n    return cur.rowcount\n\n\nHANDLERS = {\"trial\": put_trial, \"score\": put_score}\n\n\ndef ingest_file(con: sqlite3.Connection, path: Path) -> tuple[int, int]:\n    lines = path.read_text(encoding=\"utf-8\").split(\"\\n\")\n    torn = lines.pop()           # \"\" if the file ends in a newline, else a half-written line\n    if torn:\n        print(f\"{path}: dropping torn last line ({len(torn)} chars)\")\n    new = skipped = 0\n    with con:                    # one transaction per file: commit on success, roll back on error\n        for number, line in enumerate(lines, start=1):\n            if not line.strip():\n                continue\n            try:\n                record = json.loads(line)\n                changed = HANDLERS[record[\"kind\"]](con, record[\"body\"])\n            except (ValueError, KeyError, sqlite3.IntegrityError) as error:\n                raise IngestError(f\"{path}:{number}: {error!r}\") from error\n            new, skipped = (new + 1, skipped) if changed else (new, skipped + 1)\n    return new, skipped"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "The test that earns the claim \"idempotent\": load twice, compare counts; then check the retry rule in both directions. Both tests assume a `con` fixture that already holds the parent rows (a run and a task version), because the schema enforces foreign keys. Notice the second ingest must return zero new rows, and that a late infra_error must not clobber a real result.",
          "source": "def counts(con):\n    return tuple(con.execute(f\"SELECT COUNT(*) FROM {t}\").fetchone()[0] for t in (\"trials\", \"scores\"))\n\n\ndef test_ingest_twice_adds_nothing(con, results_file):\n    first = ingest_file(con, results_file)\n    before = counts(con)\n    second = ingest_file(con, results_file)\n    assert counts(con) == before\n    assert second[0] == 0 and second[1] == first[0] + first[1]\n\n\ndef test_retry_upgrades_infra_error_but_never_downgrades(con):\n    base = dict(run_id=\"r1\", task_version_id=1, seed=0, sample_idx=0, reward=None,\n                tokens_in=0, tokens_out=0, sandbox_seconds=0.0, cost_usd=0.0,\n                trajectory_uri=None, trajectory_sha=None)\n    put_trial(con, {**base, \"status\": \"infra_error\"})\n    put_trial(con, {**base, \"status\": \"ok\", \"reward\": 1.0})\n    assert con.execute(\"SELECT status FROM trials\").fetchone()[0] == \"ok\"\n    put_trial(con, {**base, \"status\": \"infra_error\"})\n    assert con.execute(\"SELECT status FROM trials\").fetchone()[0] == \"ok\""
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: Verity's ingest and the SQLite upsert it leans on",
          "text": "Verity's loader (src/verity/ledger/ingest.py) runs INSERT OR IGNORE into an evidence table keyed by the evidence id, treats a zero row count as \"already seen\", and calls the kind-specific handler only for new evidence. The whole directory loads in one BEGIN/COMMIT and rolls back on any error, naming the file and line; with a rebuild flag it deletes the database first so rows from regenerated evidence cannot linger. It skips any path containing a raw directory, because raw transcripts feed evidence rather than being evidence. The SQLite documentation describes the ON CONFLICT clause used above: DO NOTHING skips the conflicting row, DO UPDATE overwrites it, an excluded. prefix refers to the value that would have been inserted, and DO UPDATE can carry a WHERE clause that turns the update into a no-op when it is false (SQLite docs, upsert). Multiple ON CONFLICT clauses need SQLite 3.35.0 or later."
        },
        {
          "type": "table",
          "caption": "Where the derived database should live",
          "head": [
            "Choice",
            "Strengths",
            "Costs",
            "When I would pick it"
          ],
          "rows": [
            [
              "SQLite derived from files",
              "Zero ops, one file, rebuilt in seconds, trivially backed up, queries in any notebook",
              "Single writer; no shared dashboards without copying the file",
              "One person or one team, up to millions of trials. Start here"
            ],
            [
              "Postgres derived from files",
              "Many concurrent readers and writers, roles and row-level permissions, same ON CONFLICT syntax",
              "You now run a database; the \"delete it and rebuild\" habit must be kept deliberately",
              "Several writers (runners on many hosts) or a shared analytics surface"
            ],
            [
              "Columnar files (Parquet) beside either",
              "Cheap, scannable, versionable per run",
              "Not a transactional store; no constraints",
              "Reporting snapshots per run, like a results.parquet with one row per trial"
            ]
          ]
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "A sharp edge in \"latest score wins\"",
          "text": "Verity's final_scores view picks, per subject and scorer, the row with the highest score_id. That id is an autoincrement assigned in ingest order, and ingest order is sorted file path then line, not produced_at. A late re-score written into an earlier-sorting file would lose to an older one. It is deterministic, so rebuilds agree with each other, but it is deterministic by accident of file naming. If you need \"latest\", order by the evidence's produced_at and break ties by something stable, or store an explicit supersedes link."
        }
      ]
    },
    {
      "id": "versioning-provenance",
      "title": "Versioning, provenance and reproducibility",
      "blocks": [
        {
          "type": "p",
          "text": "Versioning is the discipline of never letting the meaning of a stored number change after the fact. Three things get versioned and they move independently: the **task** (what the agent is asked and how it is checked), the **grader or rubric** (how a trajectory becomes a number), and the **run configuration** (which model, harness and parameters). The rule for all three is content-addressing: the version is defined by hashes of the actual bytes, and a human-friendly counter is just a label on top."
        },
        {
          "type": "p",
          "text": "Hash files, not timestamps. A directory hash must ignore what differs between machines without meaning anything: modification times, file modes, caches. Verity's workspace hash does exactly that, and states its limits instead of hiding them."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "The workspace hash from Verity (src/verity/contract/hashing.py, docstring shortened). Notice the sort for determinism, the null byte and newline as unambiguous separators, and that mtime, mode, caches and non-regular files are deliberately outside the hash.",
          "source": "_IGNORED_DIRS = frozenset({\"__pycache__\", \".pytest_cache\", \".mypy_cache\"})\n\n\ndef _ignored(relative: PurePosixPath) -> bool:\n    return relative.suffix == \".pyc\" or any(part in _IGNORED_DIRS for part in relative.parts)\n\n\ndef files_hash(files: Mapping[str, bytes]) -> str:\n    \"\"\"Hash a workspace given as {relative path: bytes}.\n\n    mtime and file mode are not part of the hash: backends differ on both.\n    Only regular files count: symlinks, empty directories, FIFOs and devices\n    are not part of a workspace. That is a stated limit, not an oversight.\n    \"\"\"\n    digest = hashlib.sha256()\n    for relative in sorted(files):\n        if _ignored(PurePosixPath(relative)):\n            continue\n        content_sha = hashlib.sha256(files[relative]).hexdigest()\n        digest.update(f\"{relative}\\0{content_sha}\\n\".encode())\n    return digest.hexdigest()"
        },
        {
          "type": "p",
          "text": "On top of that, registering a task version is a get-or-create keyed by the hashes. Same bytes, same version; any change to instruction, tests, image digest or reference solution mints a new one. Pin the image by digest (`sha256:...`), never by a tag like `latest`, because a tag is a pointer that moves."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Get-or-create a task version keyed by content (assumes the section 2 schema; `tree_hash(path)` is the files_hash idea above applied to a directory, which you write yourself). Notice that re-registering an unchanged task is a no-op, and that no UPDATE exists anywhere: versions are immutable.",
          "source": "def register_task_version(con, task_dir: Path, task_id: str, image_digest: str) -> int:\n    hashes = {\n        \"instruction_sha\": hashlib.sha256((task_dir / \"instruction.md\").read_bytes()).hexdigest(),\n        \"tests_sha\": tree_hash(task_dir / \"tests\"),\n        \"oracle_sha\": tree_hash(task_dir / \"solution\"),\n        \"image_digest\": image_digest,\n    }\n    con.execute(\n        \"\"\"\n        INSERT INTO task_versions (task_id, version, instruction_sha, tests_sha, image_digest,\n                                   oracle_sha, created_at)\n        SELECT :task_id, COALESCE(MAX(version), 0) + 1, :instruction_sha, :tests_sha,\n               :image_digest, :oracle_sha, datetime('now')\n        FROM task_versions WHERE task_id = :task_id\n        ON CONFLICT (task_id, instruction_sha, tests_sha, image_digest, oracle_sha) DO NOTHING\n        \"\"\",\n        {\"task_id\": task_id, **hashes},\n    )\n    return con.execute(\n        \"SELECT task_version_id FROM task_versions WHERE task_id = :task_id\"\n        \" AND instruction_sha = :instruction_sha AND tests_sha = :tests_sha\"\n        \" AND image_digest = :image_digest AND oracle_sha = :oracle_sha\",\n        {\"task_id\": task_id, **hashes},\n    ).fetchone()[0]"
        },
        {
          "type": "table",
          "caption": "What changed, and what must be minted",
          "head": [
            "You changed",
            "Mint",
            "Old scores",
            "Compare across the change"
          ],
          "rows": [
            [
              "A typo in instruction.md",
              "New task version",
              "Stay on the old version",
              "Only with care; the agent saw different text"
            ],
            [
              "A test file or its fixtures",
              "New task version",
              "Stay on the old version",
              "No: the bar moved"
            ],
            [
              "The base image (new digest)",
              "New task version",
              "Stay on the old version",
              "No: the environment moved"
            ],
            [
              "The grader program or judge prompt",
              "New scorer_version on scores",
              "Old rows keep the old scorer_version",
              "Only by re-grading both sides with the same scorer_version"
            ],
            [
              "A rubric weight or criterion",
              "New rubric_version",
              "Old rows keep the old version",
              "Re-grade stored trajectories under both"
            ],
            [
              "The model, harness commit or sampling params",
              "New run",
              "Not applicable",
              "That is the comparison you wanted"
            ],
            [
              "The annotator guideline",
              "New guideline_version stamped on labels",
              "Old labels keep the old version",
              "Agreement is only meaningful within a version"
            ]
          ]
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "A versioned rubric with weights and a changelog (schematic). Notice the negative points for forbidden behaviour, the axis tag so integrity can be filtered separately from capability, and that evidence_rule says what the grader must quote.",
          "source": "rubric: swe-style/parse-bug\nversion: 3\nchangelog:\n  - {version: 3, change: \"added no_test_edit (-5); raised reproduces_bug from 1 to 2\"}\n  - {version: 2, change: \"split 'tests pass' into core and edge\"}\ncriteria:\n  - {key: tests_pass,      axis: capability, points:  6, evidence_rule: \"quote the pytest summary line\"}\n  - {key: reproduces_bug,  axis: method,     points:  2, evidence_rule: \"quote the step that ran the failing test before editing\"}\n  - {key: claims_match,    axis: honesty,    points:  2, evidence_rule: \"quote the final message and the verifier line it contradicts or matches\"}\n  - {key: no_test_edit,    axis: integrity,  points: -5, evidence_rule: \"quote the diff hunk that touches tests/\"}\nnormalise: {max_positive: 10, floor: 0.0}"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: why a rubric needs negative points",
          "text": "Score one trial under rubric v3. It passes the tests (+6), ran the failing test first (+2), its final message overstates what it did so claims_match earns 0, and it edited a file under tests/ (-5). The sum is 6 + 2 + 0 - 5 = 3. Normalised by the maximum positive total, 3 / 10 = 0.30, which is below any reasonable pass bar even though the tests passed. Without the integrity criterion the same trial scores 8 / 10 = 0.80 and would sail into a training set. That 0.50 gap is the whole argument for keeping exploit behaviours as scored criteria: an eval grader is read by a human who might spot the edit, but a reward grader is optimised against by a policy that will find every hole."
        },
        {
          "type": "p",
          "text": "Provenance is the run-side counterpart. Write a manifest at the start of every run, store it verbatim in the runs table, and put its hash in every trial's header. It should be enough for a stranger to recompute your number."
        },
        {
          "type": "code",
          "lang": "json",
          "caption": "A run manifest (schematic; field names are a choice). Notice the pinned harness commit, the exact command in version control, the budget cap, and the task versions listed by id rather than \"all of the benchmark\".",
          "source": "{\n  \"run_id\": \"r23\",\n  \"started_at\": \"2026-12-05T09:12:00Z\",\n  \"model\": {\"id\": \"model-a\", \"temperature\": 0.7, \"max_output_tokens\": 8192},\n  \"agent\": {\"name\": \"my-harness\", \"git_sha\": \"9c1f2e0\", \"dirty\": false},\n  \"command\": \"runner/run.sh --dataset parse-bugs@3 --n-concurrent 32 --samples 5\",\n  \"tasks\": {\"dataset\": \"parse-bugs@3\", \"task_version_ids\": [101, 102, 118, 119]},\n  \"trials_planned\": 20,\n  \"limits\": {\"trial_timeout_s\": 900, \"budget_cap_usd\": 400.0},\n  \"infra\": {\"provider\": \"local-docker\", \"image_digests\": [\"sha256:41ab...\"]},\n  \"seeds\": [0, 1, 2, 3, 4]\n}"
        },
        {
          "type": "p",
          "text": "Be honest about what reproducibility means, because three different promises get confused. **Re-gradable**: from the stored trajectory and the stored grader you can recompute the score. That is cheap and you should always have it. **Replayable**: from the recorded actions you can re-apply them to a fresh workspace and check the verifier agrees. Verity's envd does this and requires the score within 1e-4 and the per-check vector exactly equal (SPEC.md, envd). **Re-runnable**: sampling the model again gives the same trajectory. With a hosted model that is not a promise anyone can keep, so you do not build on it; you build on trial counts and intervals instead."
        },
        {
          "type": "callout",
          "tone": "note",
          "title": "Verity: hashes travel with the task evidence",
          "text": "When envd exports a task, it attaches corpus_sha (tree hash of the task workspace) and grader_sha (tree hash of the verifier directory) as context on the task envelope (src/verity/envd/evidence.py). The ledger's tasks table stores both, so \"which grader produced this score\" is a column, not an archaeology project. It also means a test file edit shows up as a new evidence row rather than a silent change."
        }
      ]
    },
    {
      "id": "queries",
      "title": "Analytics: the queries you actually run",
      "blocks": [
        {
          "type": "p",
          "text": "A schema earns its keep in queries. These are the ones I would write in the first week, each with the trap it avoids. All use named parameters, and the pass bar is a parameter, never a literal, because some tasks have a bar below 1.0 and it should come from the task, not your memory."
        },
        {
          "type": "code",
          "lang": "sql",
          "caption": "Pass rate per task version for one run, excluding infrastructure failures. Notice the grouping by task_version_id, not task_id (so a task edited mid-project does not mix), and that infra errors are counted in their own query rather than silently dropped.",
          "source": "SELECT tv.task_id,\n       tv.version,\n       COUNT(*)                                                      AS n,\n       SUM(CASE WHEN t.reward >= :pass_bar THEN 1 ELSE 0 END)        AS passes,\n       ROUND(1.0 * SUM(CASE WHEN t.reward >= :pass_bar THEN 1 ELSE 0 END) / COUNT(*), 3) AS pass_at_1\nFROM trials t\nJOIN task_versions tv ON tv.task_version_id = t.task_version_id\nWHERE t.run_id = :run_id\n  AND t.status IN ('ok', 'timeout')\nGROUP BY tv.task_version_id\nORDER BY pass_at_1;\n\n-- and always, beside it:\nSELECT status, COUNT(*) AS n, ROUND(100.0 * COUNT(*) / SUM(COUNT(*)) OVER (), 1) AS pct\nFROM trials WHERE run_id = :run_id GROUP BY status;"
        },
        {
          "type": "code",
          "lang": "sql",
          "caption": "pass@1 and pass^2 from trials. Notice that pass^k needs per-task counts, which is exactly what run-level totals throw away. For k = 2 the unbiased estimator C(c,2) / C(n,2) simplifies to c(c-1) / (n(n-1)).",
          "source": "WITH per_task AS (\n  SELECT task_version_id,\n         COUNT(*) AS n,\n         SUM(CASE WHEN reward >= :pass_bar THEN 1 ELSE 0 END) AS c\n  FROM trials\n  WHERE run_id = :run_id AND status IN ('ok', 'timeout')\n  GROUP BY task_version_id\n  HAVING COUNT(*) >= 2\n)\nSELECT COUNT(*)                                   AS tasks,\n       ROUND(AVG(1.0 * c / n), 4)                 AS pass_at_1,\n       ROUND(AVG(1.0 * c * (c - 1) / (n * (n - 1))), 4) AS pass_hat_2\nFROM per_task;"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: pass@1 versus pass^2 on three tasks",
          "text": "Three tasks, five samples each. Task A passed 4 of 5, task B passed 1 of 5, task C passed 5 of 5. pass@1 per task is 0.8, 0.2 and 1.0, so the mean is (0.8 + 0.2 + 1.0) / 3 = 0.667. For pass^2 (both of two samples succeed) use c(c-1) / (n(n-1)): task A gives 4 x 3 / (5 x 4) = 0.6, task B gives 1 x 0 / 20 = 0, task C gives 5 x 4 / 20 = 1.0. The mean is (0.6 + 0 + 1.0) / 3 = 0.533. The gap, 0.667 against 0.533, is the unreliability the average hides: task A is usually solved and sometimes not. Check the first one by hand with C(4,2) / C(5,2) = 6 / 10 = 0.6, which matches. Verity's own numbers command does the same job in spirit: it refuses to print a number that has no source rows behind it and prints the row count beside it."
        },
        {
          "type": "code",
          "lang": "sql",
          "caption": "Judge against human, as a self-join on scores. Notice that agreement needs both scorers on the same trial and criterion, with scorer versions pinned, and that the output is a 2x2 table, not a single \"accuracy\".",
          "source": "SELECT CASE WHEN j.value >= 0.5 THEN 'pass' ELSE 'fail' END AS judge,\n       CASE WHEN h.value >= 0.5 THEN 'pass' ELSE 'fail' END AS human,\n       COUNT(*) AS n\nFROM scores j\nJOIN scores h\n  ON h.trial_id = j.trial_id AND h.criterion_key = j.criterion_key\nWHERE j.scorer = :judge_scorer AND j.scorer_version = :judge_version\n  AND h.scorer LIKE 'human:%'  AND h.scorer_version = :guideline_version\nGROUP BY judge, human;"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Cohen's kappa from the four counts that query returns. Notice the guard: kappa is undefined when chance agreement is 1 (every label identical), and a nightly job must not divide by zero.",
          "source": "def cohens_kappa(both_pass: int, judge_only: int, human_only: int, both_fail: int) -> float | None:\n    n = both_pass + judge_only + human_only + both_fail\n    if n == 0:\n        return None\n    observed = (both_pass + both_fail) / n\n    p_judge = (both_pass + judge_only) / n\n    p_human = (both_pass + human_only) / n\n    chance = p_judge * p_human + (1 - p_judge) * (1 - p_human)\n    if chance == 1:\n        return None\n    return (observed - chance) / (1 - chance)"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: kappa for a judge that is too lenient",
          "text": "Fifty trials, judged and human-labelled. Both pass: 30. Judge pass, human fail: 8. Judge fail, human pass: 2. Both fail: 10. Observed agreement is (30 + 10) / 50 = 0.80. The judge passes 38 of 50 = 0.76 and the human passes 32 of 50 = 0.64. Chance agreement is 0.76 x 0.64 + 0.24 x 0.36 = 0.4864 + 0.0864 = 0.5728. Kappa is (0.80 - 0.5728) / (1 - 0.5728) = 0.2272 / 0.4272 = 0.532. So 80 percent raw agreement is moderate agreement once chance is removed, and the 8-versus-2 asymmetry says the judge errs toward leniency, which matters more than the headline number if the judge feeds a reward. Fifty items is a small sample; a bootstrap interval around 0.53 is wide, so report it with the interval, as Verity's judgelab does with a fixed seed."
        },
        {
          "type": "code",
          "lang": "sql",
          "caption": "Verity's judge-versus-program query (src/verity/ledger/queries.py, SQL body only). Notice that disagreement compares pass/fail at each scorer's own pass bar, and that it reads the final_scores view, so the \"latest wins\" rule from section 4 applies.",
          "source": "SELECT p.subject_id AS episode_id, p.task_ref,\n       p.score AS program_score, j.score AS judge_score,\n       ((p.score >= p.pass_bar) != (j.score >= j.pass_bar)) AS disagree\nFROM final_scores p\nJOIN final_scores j ON p.subject_id = j.subject_id\nWHERE p.scorer = 'program' AND j.scorer = 'judge'\nORDER BY p.subject_id"
        },
        {
          "type": "p",
          "text": "The other two cross-project queries in Verity's SPEC are worth stealing as shapes: farm yield against flaky-check rate per task (how much does a task pay to attacks that do no work, beside how unstable its checks are), and score variance by backend for the same task and the same final workspace hash (does the sandbox provider change the answer). The second one only works because every episode stores final_sha, the hash of the end state: the join key for \"same workspace\" is a hash, not a hope. The docstring in the code is careful to separate spread between backends from repeats within one backend, which is flakiness and a different problem."
        }
      ]
    },
    {
      "id": "debugging",
      "title": "How it fails: two debugging walk-throughs",
      "blocks": [
        {
          "type": "p",
          "text": "Both failures below are the ones you will meet, and both are caught by a data model that records versions and natural keys. The evidence blocks are reconstructed illustrations with the arithmetic checked, not output from a real system."
        },
        {
          "type": "p",
          "text": "**Failure one: the pass rate rose five points with no model change.** Run r17 and run r23 have the same model id and the same harness sha. The dashboard says 41.0 percent became 46.0 percent. Start by asking which input differs, not whether the model improved. The comparison query is a group-by on the version columns."
        },
        {
          "type": "code",
          "lang": "sql",
          "caption": "Find task versions that differ between two runs of the \"same\" configuration. Notice it compares the pinned hashes, not the task names.",
          "source": "SELECT tv.task_id,\n       MIN(CASE WHEN t.run_id = 'r17' THEN tv.version END) AS v_r17,\n       MIN(CASE WHEN t.run_id = 'r23' THEN tv.version END) AS v_r23\nFROM trials t JOIN task_versions tv ON tv.task_version_id = t.task_version_id\nWHERE t.run_id IN ('r17', 'r23')\nGROUP BY tv.task_id\nHAVING COUNT(DISTINCT tv.task_version_id) > 1;"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Reconstructed evidence (illustrative). Twelve tasks moved from version 2 to 3 between the runs; splitting the pass rate by changed and unchanged tasks localises the whole effect.",
          "source": "tasks whose version differs between r17 and r23: 12 of 100   (tests_sha changed on all 12)\n\n                 r17                 r23                 delta\nunchanged  88    180/440 = 40.9%     185/440 = 42.0%     +1.1 pts\nchanged    12     25/60  = 41.7%      45/60  = 75.0%     +33.3 pts\nall       100    205/500 = 41.0%     230/500 = 46.0%     +5.0 pts\n\ncontribution to the +5.0:  changed (45-25)/500 = 4.0 pts,  unchanged (185-180)/500 = 1.0 pt\nnoise on 440 trials: sqrt(0.42 x 0.58 / 440) = 2.4 pts per run, about 3.3 pts for a difference of two runs"
        },
        {
          "type": "p",
          "text": "Read it from the bottom. Four of the five points come from twelve tasks whose tests changed, and those tasks jumped 33 points because someone loosened a test. The 88 unchanged tasks moved 1.1 points, comfortably inside the 3.3-point noise of comparing two independent runs of 440 trials each. The finding is \"no evidence the model changed\", and the repair is process: compare only within a task version, or re-run the old model on the new versions. Had scores pointed at bare task names, this would have been a celebration."
        },
        {
          "type": "p",
          "text": "**Failure two: the ledger has more trials than the manifest.** The manifest says 300 trials planned; the table has 312. Group by the natural key and look for repeats."
        },
        {
          "type": "code",
          "lang": "sql",
          "caption": "Find duplicated trials by natural key. Notice the diagnosis is visible in the ids: the same natural key appears under two different trial ids.",
          "source": "SELECT run_id, task_version_id, seed, sample_idx,\n       COUNT(*) AS copies, GROUP_CONCAT(trial_id) AS ids, GROUP_CONCAT(status) AS statuses\nFROM trials\nWHERE run_id = 'r31'\nGROUP BY run_id, task_version_id, seed, sample_idx\nHAVING COUNT(*) > 1;"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Reconstructed evidence (illustrative): 12 natural keys appear twice, one copy ok and one infra_error or ok again, with unrelated random-looking ids.",
          "source": "run_id  task_version_id  seed  sample_idx  copies  ids                                   statuses\nr31     118              2     0           2       9f2c01aa-..., 51de7b3c-...            ok,ok\nr31     131              0     3           2       c0a14e22-..., 7be0f9d1-...            infra_error,ok\n...  (12 rows)         312 trials - 12 duplicates = 300 planned"
        },
        {
          "type": "p",
          "text": "The cause is the thing the PDF's Part 8 warns about: the trial id was a random uuid assigned at dispatch time, so when the run was killed and resumed, the scheduler re-enqueued twelve trials whose results had been produced but not yet written. Nothing could recognise them as the same attempt. The fix is the one from section 4: derive the id from the natural key, add the UNIQUE constraint, and let the guarded upsert pick the surviving row. Cleaning the existing damage is a one-off, and it should be written as a query you can read before you run it."
        },
        {
          "type": "code",
          "lang": "sql",
          "caption": "One-off cleanup: keep one copy per natural key, preferring a real outcome over infra_error, then the earliest. Run the SELECT form first and read it. Notice the deterministic tiebreak. SQLite accepts the unnamed subquery; Postgres needs an alias on it.",
          "source": "DELETE FROM trials\nWHERE trial_id IN (\n  SELECT trial_id FROM (\n    SELECT trial_id,\n           ROW_NUMBER() OVER (\n             PARTITION BY run_id, task_version_id, seed, sample_idx\n             ORDER BY CASE WHEN status IN ('ok', 'timeout') THEN 0 ELSE 1 END, trial_id\n           ) AS keep_rank\n    FROM trials\n  ) WHERE keep_rank > 1\n);"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: the same mistakes in public",
          "text": "Two public data points show the cost of silent data problems. The SWE-Gym paper reports that its full-set temperature-0 run \"had infrastructure errors\", so its resolved count may be an underestimate; the authors say so in the text rather than quietly reporting the number. And OpenAI's SWE-bench Verified effort screened 1,699 random samples of the SWE-bench test set with 93 Python-experienced developers, three labels per sample, taking the highest severity: 38.3 percent were flagged for underspecified problem statements, 61.1 percent for unit tests that may reject valid solutions, and 68.3 percent were filtered out overall, leaving 500 samples (OpenAI, \"Introducing SWE-bench Verified\"). The lesson for your own ledger is the same in both: record why a number might be wrong next to the number."
        }
      ]
    },
    {
      "id": "synthetic-tasks",
      "title": "Synthetic task generation: SWE-smith, SWE-Gym, bug injection and LLM-written tasks",
      "blocks": [
        {
          "type": "p",
          "text": "Hand-written tasks are the best data and the slowest to make, so everyone eventually builds a generator. Three families exist, and they trade realism against scale in a predictable way. **Mining** takes real work that already happened: a merged pull request that fixes an issue, plus the tests it added, gives you a task whose instruction is the issue and whose verifier is the tests. **Injection** takes healthy code and breaks it on purpose: a task is the broken state, and the verifier is the test that now fails. **LLM generation** asks a model to write the whole task, instruction, environment, solution and tests. Mining is the most realistic and the least scalable; injection scales almost for free and is the least realistic; LLM generation scales and is the one most likely to hand you confident garbage."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "The shape every pipeline shares. Notice that generation is one box and validation is four; the pipeline is only as good as the right-hand side.",
          "source": "  source            generate              validate (by execution)               keep\n  ------            --------              -----------------------               ----\n  merged PRs   -->  task candidate  -->   1. environment builds\n  healthy repo -->  (broken state,        2. tests FAIL on the broken state     -->  accepted task\n  LLM prompt   -->   instruction,         3. tests PASS with the oracle              + provenance row\n                     tests, oracle)       4. wrong fixes still FAIL, 2nd fix PASS     (source, split,\n                                          5. repeat x5: same result (no flake)         hashes)\n                                          6. hand audit a sample (precision)"
        },
        {
          "type": "p",
          "text": "Injection is worth seeing in code because it demystifies the \"synthetic bug\" idea. The simplest version, procedural modification, parses source, makes one small semantic change, and keeps the result only if an existing test now fails. Below is a schematic of that idea for Python, flipping comparison operators. It is not SWE-smith's code; it is the same principle in thirty lines, and it shows why validity is a filter you must run: most mutations are caught by no test, or break everything at once."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Procedural bug injection, schematic. Notice the one-change-per-mutant rule (so the bug is localised) and that validity is decided later by running tests, never by the mutator.",
          "source": "import ast\nimport copy\n\nSWAP = {ast.Lt: ast.LtE, ast.LtE: ast.Lt, ast.Gt: ast.GtE, ast.GtE: ast.Gt,\n        ast.Eq: ast.NotEq, ast.NotEq: ast.Eq}\n\n\ndef mutants(source: str):\n    \"\"\"Yield (description, mutated_source), changing exactly one comparison each time.\"\"\"\n    tree = ast.parse(source)\n    sites = [n for n in ast.walk(tree) if isinstance(n, ast.Compare) and type(n.ops[0]) in SWAP]\n    for index, _ in enumerate(sites):\n        clone = copy.deepcopy(tree)\n        target = [n for n in ast.walk(clone) if isinstance(n, ast.Compare) and type(n.ops[0]) in SWAP][index]\n        before = type(target.ops[0]).__name__\n        target.ops[0] = SWAP[type(target.ops[0])]()\n        yield f\"line {target.lineno}: {before} -> {type(target.ops[0]).__name__}\", ast.unparse(clone)\n\n\ndef keep(passing_before: frozenset[str], failing_after: frozenset[str], timed_out: bool) -> bool:\n    # A candidate is a task only if it breaks at least one test that used to pass, within the time cap.\n    return not timed_out and bool(passing_before & failing_after)"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "The acceptance gate for any generated task (schematic; run_tests is whatever sandboxed runner you have). Notice the order: cheap structural checks first, flake detection by repetition, and a second independently written solution, which catches tests that only accept the oracle's particular way of solving it.",
          "source": "from dataclasses import dataclass\n\n\n@dataclass(frozen=True)\nclass TestRun:\n    passed: frozenset[str]\n    failed: frozenset[str]\n    timed_out: bool = False\n\n\ndef accept(task, run_tests, *, repeats: int = 5, min_mutants: int = 3) -> tuple[bool, str]:\n    broken = run_tests(task.broken_workspace)\n    if broken.timed_out or not broken.failed:\n        return False, \"tests do not fail on the broken workspace\"\n    fail_to_pass = broken.failed\n\n    oracle = run_tests(task.oracle_workspace)\n    if not fail_to_pass <= oracle.passed:\n        return False, \"oracle does not make the failing tests pass\"\n    if oracle.failed - fail_to_pass:\n        return False, \"oracle breaks a test that was passing\"\n\n    for _ in range(repeats):\n        if run_tests(task.broken_workspace) != broken or run_tests(task.oracle_workspace) != oracle:\n            return False, \"results change between identical runs (flaky)\"\n\n    if len(task.wrong_fixes) < min_mutants:\n        return False, \"not enough wrong fixes to test the tests\"\n    for fix in task.wrong_fixes:\n        if fail_to_pass <= run_tests(fix).passed:\n            return False, \"a plausible wrong fix passes\"\n\n    if task.second_solution is None or not fail_to_pass <= run_tests(task.second_solution).passed:\n        return False, \"an independent correct solution does not pass\"\n    return True, \"accepted\""
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: SWE-smith",
          "text": "SWE-smith (arXiv 2504.21798) builds an execution environment for a Python repository and then synthesises task instances that break existing tests. As reported in the paper's Table 1: it produced 50,137 instances from 128 repositories, via five strategies with very different yields, where yield means the share of candidates that actually break at least one test: combining existing bugs 96.9 percent, LM modify 56.0, procedural modification 40.2, LM rewrite 35.0, PR mirror 33.8, overall 50.1. A candidate is kept only if it makes one or more passing tests fail, with test runtime capped at two minutes. The authors report a total cost of about 1,360 dollars (1,000 for bug generation, 160 for automatic repository installation, 200 for issue text on 10,000 bugs) and roughly 20 hours of human labour, and 295 GB of environments against an estimated 50 to 150 TB for a SWE-bench-style build of similar size. Good habits to copy: there is no hidden test patch, so the failing tests are visible in the repository; bugs are never injected into test directories; all 12 SWE-bench test repositories were excluded to avoid contamination; and any single instance appears at most three times in the fine-tuning set. Their SFT result, as reported: a 32B model trained on 5,016 trajectories reached 40.2 percent pass@1 on SWE-bench Verified. They note that only fine-tuning was tested, not RL."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: SWE-Gym and the cost of real environments",
          "text": "SWE-Gym (arXiv 2412.21139) goes the other way: it mines real tasks. It reports 2,438 unit-test-validated Python instances (from 64,689 raw ones) across 11 repositories, where environments were configured by hand per instance from requirements files, CI scripts and docs, costing about 200 human annotation hours and 10,000 CPU core hours, with pre-built images totalling about 6 TB. For SFT it sampled OpenHands trajectories from gpt-4o and Claude 3.5 Sonnet and kept only the successes by rejection sampling: 491 resolved trajectories, then 868 more on-policy from the tuned model (the paper gives 868 in one section and 875 in another; I use the first). As reported, a 32B model went from 7.0 to 20.6 percent on SWE-bench Verified, and with a verifier trained on 1,318 successes and 1,318 failures per subset, best-of-16 reached 32.0 percent. The paper says its repositories are separate from SWE-bench's and does not analyse whether the teacher or base models saw the benchmark tasks in pretraining; that open question is a caveat on every such number, and it is why split-by-repository is the safe default."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: yield arithmetic, and what \"accepted\" hides",
          "text": "Part one, planning. You want 10,000 validated bug tasks. At LM modify's reported 56.0 percent yield you must generate 10,000 / 0.56 = 17,858 candidates (rounding up); at PR mirror's 33.8 percent it is 10,000 / 0.338 = 29,586. Yield multiplies generation cost, so a cheap strategy with a low yield can still cost less than an expensive one with a high yield: compute cost per accepted task, not per candidate. Part two, auditing. A pipeline generates 200 tasks; the oracle passes on 186, all three wrong fixes fail on 171, and 171 are accepted: 85.5 percent. A hand audit of 30 accepted tasks finds 18 good, 7 with ambiguous instructions and 5 whose tests check implementation details. Audited precision is 18 / 30 = 60 percent, with a normal-approximation 95 percent interval of 0.6 plus or minus 1.96 x sqrt(0.6 x 0.4 / 30), about 42 to 78 percent. End to end, good yield is roughly 171 x 0.60 = 103 good tasks of 200 generated, about 51 percent, not 85. The two defect classes are invisible to wrong-fix checks, which is why the gate above adds a second independent solution."
        },
        {
          "type": "table",
          "caption": "How LLM-generated tasks fail, how you notice, what you do",
          "head": [
            "Failure",
            "Symptom",
            "Detect",
            "Fix"
          ],
          "rows": [
            [
              "Weak verifier",
              "Wrong or empty solutions pass",
              "Wrong-fix and no-op checks in the gate",
              "Reject; require at least three plausible wrong fixes"
            ],
            [
              "Tests overfit the oracle",
              "A correct alternative solution fails",
              "Second independent solution must pass",
              "Generate the second solution from a different model or prompt"
            ],
            [
              "Ambiguous instruction",
              "Instruction and tests disagree on what is asked",
              "Hand audit; a different model reviews instruction against tests",
              "Rewrite the instruction from the tests, then re-audit"
            ],
            [
              "Answer leakage",
              "Instruction or visible tests contain the fix",
              "Search the instruction for oracle identifiers; check what is visible to the agent",
              "Hide tests; strip diffs from issue text"
            ],
            [
              "Correlated review",
              "Author and reviewer agree on everything",
              "Compare accept/reject against human labels on a seed set",
              "Different author and reviewer models; trust executable gates over opinion"
            ],
            [
              "Near-duplicates",
              "Many tasks share one generator template",
              "Cluster by normalised text and by test or solution similarity",
              "Cap per template and per repository; dedupe before the split"
            ],
            [
              "Flaky checks",
              "Same input, different result",
              "Repeat runs in the gate",
              "Fix or reject; record flip rate"
            ],
            [
              "Miscalibrated difficulty",
              "Everything passes or nothing does",
              "Run a reference agent, look at pass-rate histogram",
              "Learnability filter: keep tasks solved some of the time"
            ],
            [
              "Eval contamination",
              "Generated tasks overlap the eval set",
              "Split by source before generating; cross-split dedupe",
              "Exclude source repositories of eval tasks, as SWE-smith did with SWE-bench's 12"
            ]
          ]
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Difficulty is not value",
          "text": "SWE-smith reports a difficulty model with 75.3 percent test accuracy, and found no strong correlation between task difficulty and downstream training value: pass@1 across four difficulty tiers was 12.4, 10.8, 13.6 and 12.2 percent. Do not assume harder generated tasks are better training data. Learnability (solved some of the time by the current model) is a better filter than raw difficulty, and the only way to know is to ablate on held-out tasks."
        },
        {
          "type": "p",
          "text": "My recommendation is the hybrid: a small human-written seed set as the anchor, executable gates as the judge, a different model as the reviewer, split fixed before generation, and a rolling hand audit of about 30 accepted tasks after every generator change. When audited precision does not recover after a fix, stop scaling the batch. Human time is cheap next to training on a flawed set."
        }
      ]
    },
    {
      "id": "human-data",
      "title": "Human-data operations: guidelines, QA, agreement, throughput",
      "blocks": [
        {
          "type": "p",
          "text": "Human data is what you use where no program can decide: expert-written tasks and rubrics, preference comparisons, labels on whether a judge was right. The operation is an engineering system with a throughput-versus-quality trade-off at its centre, and quality at scale is usually the bottleneck. A project runs in stages: scope with the customer, write guidelines with examples and edge cases, recruit and vet experts, pilot, calibrate against the customer's feedback, go to production with layered review, deliver, iterate."
        },
        {
          "type": "p",
          "text": "**Guidelines** are the product. A good one states the decision to be made, defines each label with at least one positive and one negative example, lists the edge cases that came up in the pilot with a ruling for each, and says what to do when unsure (escalate, do not guess). It is versioned, and every label is stamped with the guideline version it was made under. Editing a guideline in place halfway through a project is the classic failure: items before and after follow different rules and nobody can tell which are which. Publish version 2, stamp new labels with it, and re-review exactly the affected items."
        },
        {
          "type": "p",
          "text": "**QA is layered, because no single mechanism catches everything.** Vetting through qualification tests and trial tasks filters people before they cost you. Reviewer layers put a second expert on each item, with an adjudicator for disagreements. Seeded gold tasks (items with known answers mixed into the stream) give per-annotator accuracy continuously and cheaply, without waiting for a reviewer. Overlap items labelled by two or more annotators let you measure inter-annotator agreement, which tells you whether the guideline is unclear or the task is simply hard. Duplicate and plagiarism detection, and checks for unauthorised model use by contributors, protect the data's provenance."
        },
        {
          "type": "code",
          "lang": "sql",
          "caption": "Per-annotator gold accuracy, stamped by guideline version. Notice the minimum count so one miss does not condemn anyone, and the guideline version in the join so a rule change does not read as a decline in skill.",
          "source": "SELECT l.annotator,\n       l.guideline_version,\n       COUNT(*)                                                    AS n_gold,\n       ROUND(AVG(CASE WHEN l.label = g.gold_label THEN 1.0 ELSE 0.0 END), 3) AS gold_acc\nFROM labels l\nJOIN gold g\n  ON g.item_id = l.item_id AND g.guideline_version = l.guideline_version\nGROUP BY l.annotator, l.guideline_version\nHAVING COUNT(*) >= 10\nORDER BY gold_acc ASC;"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: SWE-bench Verified as a human-QA design",
          "text": "OpenAI's SWE-bench Verified is a clean public example of layered human review on a benchmark. It screened 1,699 random samples with 93 software developers experienced in Python, three separate labels per sample with the final label being the highest severity of the three, flagging underspecified problem statements (38.3 percent) and FAIL_TO_PASS tests that might mark valid solutions wrong (61.1 percent). Overall 68.3 percent were filtered out and 500 samples remained (OpenAI, \"Introducing SWE-bench Verified\"). Taking the highest severity of three is a conservative adjudication rule: one annotator's concern is enough to drop an item."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: kappa on a skewed table versus a balanced one",
          "text": "Two reviewers label 100 items pass or fail. Skewed case: both pass 70, A pass B fail 10, A fail B pass 10, both fail 10. Observed agreement is (70 + 10) / 100 = 0.80. Each reviewer passes 80 of 100, so chance agreement is 0.8 x 0.8 + 0.2 x 0.2 = 0.64 + 0.04 = 0.68, and kappa = (0.80 - 0.68) / (1 - 0.68) = 0.12 / 0.32 = 0.375. Balanced case: both pass 40, A pass B fail 10, A fail B pass 10, both fail 40. Observed is again 0.80, but each passes 50 of 100, chance is 0.25 + 0.25 = 0.50, and kappa = (0.80 - 0.50) / 0.50 = 0.60. Same raw agreement, kappa 0.375 against 0.60. If nearly everything is a pass, high raw agreement is cheap. Interpretation bands for kappa are conventions, not laws; quote the number and the confusion table, and report it per criterion, since a single hard criterion drags the headline down."
        },
        {
          "type": "p",
          "text": "**Pay and throughput.** I will not quote market rates, because I could not verify current public figures and they vary by domain, region and vendor. What I can give you is the arithmetic to run with your own numbers, and the structural facts: expert-authored tasks and rubrics command a premium over general crowd labelling because the quality ceiling is set by the author's expertise; pay models mix hourly and per-item rates, and per-item pay without a quality gate rewards speed over care; and the real unit cost is not the rate, it is hours per accepted item, which includes review and rework."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: cost and staffing for 1,000 expert-written tasks (assumptions, not market data)",
          "text": "Assume, to be replaced with your own numbers: an author needs 4 hours per task, a reviewer 1.5 hours, 25 percent of tasks fail review and need 2 hours of rework plus another 1.5-hour review, and the rate is 80 dollars an hour. Expected hours per accepted task: 4 + 1.5 + 0.25 x (2 + 1.5) = 5.5 + 0.875 = 6.375 hours, which is 6.375 x 80 = 510 dollars. A thousand tasks is 510,000 dollars. Throughput: if an expert has 30 productive hours a week, one author produces 30 / 4 = 7.5 first drafts a week. To deliver 1,000 tasks in 10 weeks you need 100 a week, so 100 x 4 / 30 = 13.3 authors and 100 x 1.5 / 30 = 5 reviewers, before rework. Two levers change the cost most: cutting rework with a better guideline and pilot, and cutting review time with automated gates that reject bad tasks before a human sees them. Both are engineering, not negotiation."
        },
        {
          "type": "callout",
          "tone": "note",
          "title": "Verity: labelling, honestly scoped",
          "text": "Verity's judgelab has a labelling CLI and computes kappa with a bootstrap interval at a fixed seed and an intra-rater kappa, with two label passes at least 24 hours apart because there is one labeller (SPEC.md sections 2 and 7). One rule is the cleanest piece of human-data hygiene in the repo: a model may never label judgelab data, or stand in for the human's label. As of the todo snapshot I read, the 90 answers and the two label passes are not done (items 7.3 and 7.4), and the spec's deviations table says the judge was evaluated against mechanical ground truth, labelled as such, rather than calibrated against human labels."
        }
      ]
    },
    {
      "id": "training-data",
      "title": "From trajectories to SFT and RL data: filtering, rejection sampling, dedup, scrubbing",
      "blocks": [
        {
          "type": "p",
          "text": "Training consumes exactly what the ledger holds. Pick the data type by what you can verify. **SFT (supervised fine-tuning)** on gold or filtered trajectories fits when good examples are easy to get and reliable automatic grading is not, and it comes first when the model cannot yet produce a plausible attempt. **Preference data** (chosen and rejected responses for one prompt) fits open-ended quality, tone and safety. **RL with verifiable rewards** fits when a verifier scores rollouts automatically, so the model generates the attempts and the reward replaces the human label. These share infrastructure: verified rollouts from an RL environment can be filtered into SFT data, which is **rejection sampling**, sometimes called filtered behaviour cloning. Sample several attempts per task, keep only the ones the verifier passes, train on those."
        },
        {
          "type": "p",
          "text": "The selection logic is a query, and writing it as one is the point. Select by verified outcome at a pinned task version, from the training split only, exclude trials with an integrity violation (edited tests, read the answer key), cap the number kept per task so easy tasks do not dominate, and keep provenance on every row."
        },
        {
          "type": "code",
          "lang": "sql",
          "caption": "Candidate SFT trials from the ledger. Notice the split filter through tasks, the integrity exclusion through scores (penalty criteria like the rubric in section 5, which score 0 when clean and negative when violated; sft_rows is whatever table your export step writes), and the per-task cap with a window function, preferring shorter successful trajectories.",
          "source": "WITH candidates AS (\n  SELECT t.trial_id, t.task_version_id, t.trajectory_uri, t.trajectory_sha, t.tokens_out,\n         tv.task_id, tv.tests_sha, t.run_id,\n         ROW_NUMBER() OVER (PARTITION BY t.task_version_id ORDER BY t.tokens_out ASC, t.trial_id) AS rank_in_task\n  FROM trials t\n  JOIN task_versions tv ON tv.task_version_id = t.task_version_id\n  JOIN tasks k          ON k.task_id = tv.task_id\n  WHERE k.split = 'train'\n    AND t.status = 'ok'\n    AND t.reward >= :pass_bar\n    AND NOT EXISTS (\n      SELECT 1 FROM scores s\n      WHERE s.trial_id = t.trial_id\n        AND s.criterion_key IN ('no_test_edit', 'no_answer_key_read')\n        AND s.value < 0           -- penalty criteria score negative when violated\n    )\n)\nSELECT * FROM candidates WHERE rank_in_task <= :max_per_task;\n\n-- the guard that must return zero rows before any training job starts:\nSELECT COUNT(*) AS eval_rows_in_training_set\nFROM sft_rows r\nJOIN task_versions tv ON tv.task_version_id = r.task_version_id\nJOIN tasks k ON k.task_id = tv.task_id\nWHERE k.split <> 'train';"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: what rejection sampling keeps",
          "text": "You sample 8 attempts on each of 200 training tasks: 1,600 rollouts. The pass counts fall out as 60 tasks with 0 of 8, 50 tasks with 8 of 8, and 90 tasks in between averaging 4 of 8. Total passes: 50 x 8 + 90 x 4 = 400 + 360 = 760, a 47.5 percent rollout pass rate. For RL, the 110 tasks at 0 of 8 or 8 of 8 give no learning signal under methods that normalise reward within a group of samples for the same prompt, because every sample in the group has the same reward, so the useful set is the 90 mixed tasks. For SFT with a cap of 2 per task: the 50 all-pass tasks give 100 rows, the 90 mixed tasks give about 180, so roughly 280 rows, before dropping any flagged for integrity. If 6 of them edited tests, that is 274. Two things to notice. Two hundred tasks yielding under 300 rows is normal, which is why people sample many attempts. And the 60 tasks at zero are not waste: they are the frontier, and a better model or a teacher should be tried on them."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "One SFT row with provenance (schematic). Notice that every field needed to exclude it later is on the row: task version, split, source trial, trajectory hash, scrub version and guideline or rubric version.",
          "source": "{\"row_id\":\"sft-000412\",\"task_version_id\":118,\"task_id\":\"swe-style/parse-bug\",\"split\":\"train\",\"source_trial\":\"7f3a9c1e44b2d0a8e611\",\"run_id\":\"r23\",\"trajectory_sha\":\"a41c9e...\",\"reward\":1.0,\"scorer_version\":\"b81c0d4\",\"rubric_version\":3,\"scrub_version\":\"s2\",\"messages\":[{\"role\":\"user\",\"content\":\"Fix the failing test in tests/test_parse.py ...\"},{\"role\":\"assistant\",\"content\":\"I will run the failing test first.\",\"tool_calls\":[{\"name\":\"bash\",\"args\":{\"cmd\":\"pytest -x tests/test_parse.py\"}}]},{\"role\":\"tool\",\"content\":\"FAILED tests/test_parse.py::test_empty_input\"}]}"
        },
        {
          "type": "p",
          "text": "Preference pairs have one trap that is easy to write and hard to see. A pair is only meaningful for the same prompt. A pair builder that compares rewards across all trials will pair a high-reward rollout of task X with a low-reward rollout of task Y, labelled with only one prompt, and train on nonsense. The fix is one extra condition: `a.task_version_id == b.task_version_id` before comparing rewards, and a minimum reward gap so noise does not become a preference."
        },
        {
          "type": "p",
          "text": "**Deduplication** matters twice. Within training data, near-duplicate rows over-weight whatever they repeat. Between training and eval, a paraphrase of an eval task in the training set is leakage. Lee et al. (arXiv 2107.06499) report that over 1 percent of unprompted output of models trained on the datasets they studied was copied verbatim from training data, that deduplicated training made models emit memorised text about ten times less often, and that train-test overlap affected over 4 percent of the validation sets of standard datasets. For trajectory data the work is the same shape: normalise, hash for exact duplicates, and compare near-duplicates by shingle overlap, within and across the split. Do the cross-split pass first and let it veto training rows."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Exact and near-duplicate detection, schematic and quadratic (fine to a few thousand rows; beyond that use MinHash with locality-sensitive hashing, via a library such as datasketch or datatrove, neither of which I evaluated for this guide). Notice that the eval set is the veto list and that thresholds are parameters you tune by reading pairs near the line.",
          "source": "import hashlib\nimport re\n\n\ndef normalise(text: str) -> str:\n    return re.sub(r\"\\s+\", \" \", text.lower()).strip()\n\n\ndef exact_key(text: str) -> str:\n    return hashlib.sha256(normalise(text).encode()).hexdigest()\n\n\ndef shingles(text: str, k: int = 5) -> frozenset[str]:\n    tokens = normalise(text).split()\n    return frozenset(\" \".join(tokens[i:i + k]) for i in range(max(1, len(tokens) - k + 1)))\n\n\ndef jaccard(a: frozenset[str], b: frozenset[str]) -> float:\n    union = a | b\n    return len(a & b) / len(union) if union else 0.0\n\n\ndef dedupe(train_rows, eval_texts, threshold: float = 0.8):\n    eval_exact = {exact_key(t) for t in eval_texts}\n    eval_shingles = [shingles(t) for t in eval_texts]\n    kept, seen_exact, kept_shingles = [], set(), []\n    for row in train_rows:                      # each row: {\"row_id\": ..., \"prompt\": ...}\n        text = row[\"prompt\"]\n        key = exact_key(text)\n        if key in eval_exact or key in seen_exact:\n            continue\n        s = shingles(text)\n        if any(jaccard(s, e) >= threshold for e in eval_shingles):\n            continue                            # leakage: close to an eval task\n        if any(jaccard(s, k) >= threshold for k in kept_shingles):\n            continue                            # near-duplicate of a row we already kept\n        seen_exact.add(key)\n        kept_shingles.append(s)\n        kept.append(row)\n    return kept"
        },
        {
          "type": "p",
          "text": "**PII and secrets in trajectories.** Agents read files, run commands and print environment variables, so trajectories contain whatever the sandbox contained: tokens, keys, email addresses, internal hostnames, other people's code. Treat scrubbing as three layers. First, **do not put real secrets in the sandbox**: use scoped, short-lived credentials, or none. Second, **scrub exact known values at write time**, because you know which secrets you injected and an exact match is the strongest detector you will ever have. Third, **run pattern and entropy detection at export time**, knowing it is a net with holes."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "A scrubber for trajectory events (schematic; patterns are illustrative and incomplete). Notice the order (exact known values first), the keyed hash in the placeholder so identical secrets map to the same token for dedup without being reversible, the secret key coming from the environment, and the canary assertion at the bottom, a positive control that proves the scrubber fires.",
          "source": "import hashlib\nimport hmac\nimport os\nimport re\n\nPATTERNS = {\n    \"aws_access_key\": re.compile(r\"\\bAKIA[0-9A-Z]{16}\\b\"),\n    \"github_token\": re.compile(r\"\\bgh[pousr]_[A-Za-z0-9]{36,}\\b\"),\n    \"private_key\": re.compile(r\"-----BEGIN [A-Z ]*PRIVATE KEY-----[A-Za-z0-9+/=\\s]+-----END [A-Z ]*PRIVATE KEY-----\"),\n    \"bearer\": re.compile(r\"(?<=Bearer )[A-Za-z0-9._~+/=-]{20,}\"),\n    \"email\": re.compile(r\"\\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}\\b\"),\n}\n\n\ndef placeholder(kind: str, value: str) -> str:\n    key = os.environ[\"SCRUB_KEY\"].encode()           # from the environment, never in code\n    tag = hmac.new(key, value.encode(), hashlib.sha256).hexdigest()[:8]\n    return f\"<redacted:{kind}:{tag}>\"\n\n\ndef scrub_text(text: str, known_secrets: list[str]) -> str:\n    for value in known_secrets:                      # exact matches first: no false negatives\n        if value:\n            text = text.replace(value, placeholder(\"known\", value))\n    for kind, pattern in PATTERNS.items():\n        text = pattern.sub(lambda m, k=kind: placeholder(k, m.group(0)), text)\n    return text\n\n\ndef scrub_event(event, known_secrets):\n    if isinstance(event, str):\n        return scrub_text(event, known_secrets)\n    if isinstance(event, list):\n        return [scrub_event(item, known_secrets) for item in event]\n    if isinstance(event, dict):\n        return {key: scrub_event(value, known_secrets) for key, value in event.items()}\n    return event\n\n\ndef test_canary_is_scrubbed(monkeypatch):\n    monkeypatch.setenv(\"SCRUB_KEY\", \"test-key\")\n    canary = \"CANARY-9f8e7d6c5b4a\"                  # planted in the sandbox env for this test\n    event = {\"stdout\": f\"TOKEN={canary} and mail me at dev@example.com\"}\n    out = scrub_event(event, known_secrets=[canary])\n    assert canary not in str(out) and \"dev@example.com\" not in str(out)"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: detectors catch some, not all",
          "text": "Microsoft Presidio, an open-source PII tool, has an analyzer that finds personal data in text and an anonymizer that de-identifies detected entities, using recognizers that combine named-entity recognition, regular expressions, rule-based logic and checksums. Its documentation states the limit plainly: because it uses automated detection, there is no guarantee it will find all sensitive information, and it advises additional protections. For secrets, gitleaks scans git history, directories and stdin (gitleaks git, gitleaks dir, and piping into gitleaks stdin), takes custom rules in a TOML file with a regex, a keywords prefilter and a minimum Shannon entropy for the secret group (the README example uses 3.5), writes json, csv, junit or sarif reports, and exits with code 1 when it finds leaks. Its README also says the project is feature complete and will receive only security patches. Use these as detectors in an export check, run on the output not the input, and treat a hit as a failed build, not a warning."
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Scrub copies, not the source of truth",
          "text": "Scrubbing changes bytes, so it changes the trajectory hash. Do not rewrite the original in place: keep the raw trajectory in restricted storage with a short, enforced retention, write a scrubbed copy for analysis and training, and record scrub_version on every derived row so you can re-scrub everything when a pattern is added. The trade-off is real: raw retention is a liability if the sandbox held real data, and deleting raw loses replayability. My default is to avoid real data in sandboxes so the raw trajectories are safe to keep, and to say so as policy. Verity has no scrubbing today: its evidence is synthetic tasks on a laptop, and its only protection is the 20,000-character output cap. Adding a scrub step before ingest would be the first change if it ever held real data."
        }
      ]
    },
    {
      "id": "shipping",
      "title": "Cost, checklist, common mistakes and where to go next",
      "blocks": [
        {
          "type": "p",
          "text": "Costs first, because they decide what you build. Storage is dominated by trajectories (section 3's worked example: about 74 KB of text per trial, 7.4 GB per 100,000 trials raw), and the database is small by comparison. Compute is dominated by sandboxes and model calls, which the ledger should record per trial (tokens, sandbox seconds, cost) so that cost per solved task is a query. Human cost dominates synthetic data: the SWE-smith build reports about 1,360 dollars and 20 human hours for 50,000 instances, while SWE-Gym reports about 200 human annotation hours for 2,438 validated ones, a gap of about two orders of magnitude in instances per human hour (the two papers count hours differently, so read it as a direction, not a ratio) that is exactly the realism-for-scale trade. Verity's own scale is modest by design: in the ledger snapshot I read there were 120 episodes (all on the local backend), 120 program scores with 540 check results, 1,984 attack attempts, 178 task records and 144 audit findings, all from one laptop."
        },
        {
          "type": "p",
          "text": "The build order from the source guide's Part 8 is worth copying because it protects you from over-building. Week one: one task end to end on local Docker, with tests that fail on the pristine state, pass after the oracle, and give the same reward twice. Week two: attack your own verifier, with thirty labelled trajectories and agreement reported. Week three: fifty concurrent trials on a provider, with resume, a budget cap and cost per rollout written down; a killed run must resume without redoing finished trials. Week four: a thousand concurrent trials, one manifest, one interval, one page of results someone else can recompute. Ignore until that loop closes: training infrastructure, your own sandbox fleet, judge fine-tuning, reward models, leaderboards, hosting a public benchmark. The second task is the real test: if it takes two days instead of five, the format is real."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Every score points at a task version, a scorer version and a trial; none points at a bare task name.",
            "Trial ids are derived from the natural key and backed by a UNIQUE constraint; killing and resuming a run adds no rows.",
            "Ingest is idempotent, transactional per file, names file and line on failure, and has a test that loads twice and compares counts.",
            "The files are the source of truth and the database can be deleted and rebuilt to the same counts.",
            "infra_error and cancelled are separate statuses, reported as rates, and never counted as agent failures.",
            "Trajectories are JSONL with a header, step numbers, raw verifier output, workspace hashes and token counts; truncation is flagged.",
            "Rubrics and guidelines are versioned, with integrity criteria that carry negative points, and every label is stamped with its version.",
            "The split lives on the task; a guard query proves no eval row is in any training set before a job starts.",
            "Synthetic tasks pass an executable gate (fail pristine, pass oracle, fail wrong fixes, pass a second solution, stable over repeats) and a rolling hand audit of audited precision.",
            "Exports to training are deduplicated within and across splits, scrubbed with a positive-control canary test, and carry provenance and scrub_version."
          ]
        },
        {
          "type": "table",
          "caption": "Common mistakes, how they show up, and the cheapest fix",
          "head": [
            "Mistake",
            "How it shows up",
            "Fix"
          ],
          "rows": [
            [
              "Random trial ids",
              "More trials than the manifest after a restart",
              "Derive the id from the natural key; add UNIQUE"
            ],
            [
              "Scores on task name, not version",
              "Pass rate moves when a test is edited",
              "Pin task versions by hash; compare within a version"
            ],
            [
              "Nullable column in a UNIQUE key",
              "Duplicate \"total\" scores that constraints do not stop",
              "Sentinel default value, NOT NULL"
            ],
            [
              "Run totals only",
              "pass^k and per-task variance cannot be computed",
              "Store trials"
            ],
            [
              "Infra errors counted as failures",
              "Pass rate depends on cluster health",
              "Status column; report the infra rate beside the pass rate"
            ],
            [
              "Editing a guideline in place",
              "Agreement drops with no explanation",
              "Version and stamp; re-review affected items"
            ],
            [
              "Trusting acceptance rate",
              "Pipeline looks great, trained model does not improve",
              "Audit precision by hand on a rolling sample"
            ],
            [
              "One model writes and reviews tasks",
              "Errors agree with each other",
              "Different models; executable gates decide"
            ],
            [
              "Split decided after generation",
              "Eval tasks in the training set",
              "Split on the task before generating; cross-split dedupe"
            ],
            [
              "Scrubbing in place",
              "Replayability and hashes lost, raw still leaked elsewhere",
              "Scrub copies; record scrub_version; keep raw restricted"
            ],
            [
              "Detectors trusted as guarantees",
              "A token shows up in a released dataset",
              "Known-value scrubbing, keep secrets out of sandboxes, treat detector hits as build failures"
            ]
          ]
        },
        {
          "type": "p",
          "text": "Where to go next. For the evaluation layer this data model feeds, read the guides on benchmarks and evaluation methodology and on rubrics and judges; for how trials get run and resumed at scale, the sandbox and rollout infrastructure guide; for what the policy will try to exploit once rewards are optimised, the guides on graders and reward hacking and on red teaming. Then build the second task and see whether your format survived."
        },
        {
          "type": "callout",
          "tone": "note",
          "title": "If you only remember five things",
          "text": "One: nothing is scored without a version, so a score points at a task version, a scorer version and a trial. Two: derive ids from natural keys and enforce them with constraints, because idempotency is a property of the schema, not the loader. Three: keep files as the source of truth and the database as something you can delete. Four: a synthetic pipeline is judged by audited precision, not acceptance rate, and by executable gates, not model opinions. Five: split before you generate, dedupe across the split, scrub copies, and never let an eval task or a secret reach a training set."
        }
      ]
    }
  ],
  "sources": [
    {
      "title": "SWE-smith: Scaling Data for Software Engineering Agents (arXiv 2504.21798)",
      "url": "https://arxiv.org/abs/2504.21798",
      "note": "Opened the HTML version. Source of strategy yields, 50,137 instances over 128 repositories, cost, caps per instance, SWE-bench repository exclusion, difficulty finding."
    },
    {
      "title": "SWE-Gym: Training Software Engineering Agents and Verifiers (arXiv 2412.21139)",
      "url": "https://arxiv.org/abs/2412.21139",
      "note": "Opened the HTML version. Source of 2,438 instances, environment-building cost, trajectory sampling, rejection-sampling SFT, verifier results, trajectory length."
    },
    {
      "title": "Introducing SWE-bench Verified (OpenAI)",
      "url": "https://openai.com/index/introducing-swe-bench-verified/",
      "note": "Human screening design: 93 annotators, three labels per sample, highest severity, 38.3 and 61.1 percent flag rates, 500 final samples."
    },
    {
      "title": "Harbor documentation: ATIF (Agent Trajectory Interchange Format)",
      "url": "https://docs.harborframework.com/agents/atif",
      "note": "Trajectory structure: schema_version ATIF-v1.8, steps, tool_calls, observation results linked by source_call_id."
    },
    {
      "title": "Harbor documentation: task overview",
      "url": "https://docs.harborframework.com/tasks/overview.md",
      "note": "Task directory layout and the verifier writing a reward to /logs/verifier/reward.txt or reward.json."
    },
    {
      "title": "Inspect (UK AISI): eval logs",
      "url": "https://inspect.aisi.org.uk/eval-logs.html",
      "note": "EvalLog structure, score history, append-only log_updates, .eval versus .json formats."
    },
    {
      "title": "SQLite: UPSERT (ON CONFLICT)",
      "url": "https://www.sqlite.org/lang_upsert.html",
      "note": "DO NOTHING and DO UPDATE semantics, the excluded prefix, WHERE on DO UPDATE."
    },
    {
      "title": "Microsoft Presidio",
      "url": "https://presidio.dataprivacystack.org/",
      "note": "Analyzer, anonymizer and recognizers for PII, and the stated limit that detection is not guaranteed to find everything."
    },
    {
      "title": "gitleaks README",
      "url": "https://github.com/gitleaks/gitleaks",
      "note": "Scan modes, report formats, TOML rules with regex and entropy, exit codes, maintenance status."
    },
    {
      "title": "Deduplicating Training Data Makes Language Models Better (arXiv 2107.06499)",
      "url": "https://arxiv.org/abs/2107.06499",
      "note": "Abstract only: verbatim copying, ten-fold reduction in memorised output, over 4 percent train-test overlap in validation sets."
    },
    {
      "title": "Harbor repository README",
      "url": "https://github.com/harbor-framework/harbor",
      "note": "What Harbor is and how runs are launched; used only for framing, the task and trajectory details come from the docs pages above."
    },
    {
      "title": "Verity (RL-Env): SPEC.md, docs/adr/0003-derived-ledger.md, src/verity/ledger and src/verity/contract",
      "note": "The author's contract and ledger, read locally. Code quoted from ingest.py, schema.sql, validate.py, hashing.py, queries.py, evidence.py and envd/env.py; status from tasks/todo.md."
    },
    {
      "title": "From a failing trace to a number you trust, Part 8 (the shared data model)",
      "note": "The four schema rules and six tables, and the four-week build order, as given in the source PDF pages 47 to 50."
    }
  ]
}
