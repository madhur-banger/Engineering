import type { Guide } from '../guide-schema'

export const guide: Guide = {
  "slug": "env-task-anatomy",
  "intro": "A reinforcement-learning environment is only as good as its tasks. The model, the training algorithm and the cluster get the attention, but the thing that decides whether an agent learns something useful, or whether a benchmark number means anything, is a much humbler artefact: a folder holding an instruction, a starting state, a few tools, a checker and some limits. This guide is about that folder. You will learn what a task is, what a complete task contract contains, how Harbor (the framework behind Terminal-Bench 2.0) lays a task out on disk, how SWE-style, terminal and GUI tasks differ, and how to write a task that is hard without being unfair. We build one complete task end to end, run it against the reference solution, a do-nothing agent and seven deliberately broken variants of the fix, and then spend the second half on the part most newcomers skip: calibrating difficulty, finding specification holes, and reviewing tasks the way the teams behind Terminal-Bench, SWE-bench Verified, SWE-Gym and SWE-smith do. Where a number comes from a paper or a vendor post it is attributed and dated; where it is my own arithmetic or my own run, it says so.",
  "readingMinutes": 45,
  "sections": [
    {
      "id": "what-a-task-is",
      "title": "What an environment and a task are",
      "blocks": [
        {
          "type": "p",
          "text": "Start with the words, because the field uses them loosely. An **environment** is the world an agent acts in: a container with a filesystem, installed software, maybe a database or a browser, plus the tools the agent can call. A **task** is one assignment inside that world: \"here is a broken program, make the report correct\". One environment can host thousands of tasks (a Python image with a repo checked out hosts every bug in that repo), and one task always has exactly one definition of success."
        },
        {
          "type": "p",
          "text": "Why does this need its own discipline? Because an agent is an optimiser. Given a task, it will find the cheapest path to whatever your checker rewards. If the checker rewards the right thing, you get a capable agent or a trustworthy benchmark. If the checker has a hole, a vague sentence or a flaky test, you get an agent that learned the hole, or a score that measures your mistakes. Task design is therefore mostly the work of closing the gap between \"what I meant\" and \"what the code checks\"."
        },
        {
          "type": "terms",
          "items": [
            {
              "term": "Environment",
              "meaning": "The container or VM, its files, installed software and tool interface. Reusable across many tasks."
            },
            {
              "term": "Task",
              "meaning": "One assignment: an instruction, a starting state, available tools, a verifier and limits. The unit that gets a pass rate."
            },
            {
              "term": "Instruction",
              "meaning": "The natural-language text the agent sees. In Harbor it is `instruction.md`. It must contain everything the verifier checks."
            },
            {
              "term": "Verifier",
              "meaning": "Code that inspects the final state and turns it into a reward. Also called grader, checker or evaluator. Deterministic when possible."
            },
            {
              "term": "Reward",
              "meaning": "The number the verifier emits. Usually 1 or 0, sometimes a fraction or a set of labelled numbers."
            },
            {
              "term": "Rollout / trial",
              "meaning": "One attempt by one agent on one task, from start to verdict. Pass rates are computed over many trials."
            },
            {
              "term": "Oracle / reference solution",
              "meaning": "A known-good solution script, written by the task author, that proves the task is solvable and the verifier accepts a correct answer."
            },
            {
              "term": "FAIL_TO_PASS (F2P)",
              "meaning": "Tests that fail before the fix and must pass after. They encode the behaviour the task is about."
            },
            {
              "term": "PASS_TO_PASS (P2P)",
              "meaning": "Tests that pass before and must still pass after. They stop the agent from breaking things while fixing the target."
            },
            {
              "term": "Pass rate",
              "meaning": "Fraction of trials with reward 1 for a given agent on a given task. The raw material for difficulty calibration."
            },
            {
              "term": "Hidden tests",
              "meaning": "Verifier code the agent never sees. Hidden is fine; hidden requirements are not. Everything tested must be derivable from the instruction."
            },
            {
              "term": "Reward hacking",
              "meaning": "Getting reward without doing the task, by tampering with the grader, reading answers from somewhere forbidden, or exploiting a loophole."
            }
          ]
        },
        {
          "type": "p",
          "text": "Here is the lifecycle of one trial. Keep this picture in mind, because every design decision later is a decision about one of these arrows."
        },
        {
          "type": "code",
          "lang": "text",
          "source": " task author                       harness                          agent\n -----------                       -------                          -----\n instruction.md  ------------->  build / pull image\n environment/    ------------->  start container (limits applied)\n                                  copy instruction in  ---------->  reads task\n                                                                    runs commands, edits files\n                                                       <-----------  stops (or times out)\n tests/ ---------------------->  run verifier  (hidden from agent until now)\n                                  verifier writes reward\n                                  /logs/verifier/reward.txt  ---->  1  (or 0)\n solution/ ------------------->  (only the oracle agent uses this, to prove solvability)",
          "caption": "One trial. Notice that the tests and the solution are never in the agent's world while it works; they arrive afterwards or never. Most reward-hacking fixes in this field are about enforcing exactly that."
        },
        {
          "type": "callout",
          "tone": "note",
          "title": "Environment versus task in the author's own code",
          "text": "In my own `envd` project (`src/verity/envd/tasks.py`) a task is a directory with `task.yaml`, `task.md`, a `workspace/` starting state, `fixtures/`, a `verify/` folder and a `reference.patch`. The same five ingredients as Harbor under different file names. That convergence is not an accident: any system that lets agents act and then scores them ends up needing these parts."
        }
      ]
    },
    {
      "id": "task-contract",
      "title": "The task contract: five things every task must pin down",
      "blocks": [
        {
          "type": "p",
          "text": "A task is a contract between you and the agent. Five clauses, and a task is broken if any one is missing, vague or inconsistent with another."
        },
        {
          "type": "table",
          "head": [
            "Clause",
            "What it says",
            "How it breaks"
          ],
          "rows": [
            [
              "Instruction",
              "What outcome is wanted, in absolute paths and exact formats",
              "Verifier checks something the text never mentions; text mentions something the verifier never checks"
            ],
            [
              "Starting state",
              "Files, packages, services, data at t=0",
              "Depends on the network at run time; differs between runs; leaks the answer (git history, build artefacts)"
            ],
            [
              "Tools",
              "What the agent may call: shell, editor, browser, MCP servers, network",
              "Task needs a package the image lacks; or network is open and the answer is one search away"
            ],
            [
              "Verifier",
              "Code that maps final state to reward",
              "Too narrow (rejects valid solutions), too wide (tests unmentioned behaviour), flaky, or hackable"
            ],
            [
              "Limits",
              "Wall-clock for the agent and for the verifier, CPU, memory, disk",
              "Agent OOM-killed by the harness rather than by the task; timeouts shorter than the oracle needs"
            ]
          ],
          "caption": "The five clauses and their typical failure modes."
        },
        {
          "type": "p",
          "text": "The test that ties the clauses together comes from the Terminal-Bench 2.0 paper (arXiv 2601.11868): a task is well specified when the verifier passes **if and only if** the environment ends in an acceptable state. Both directions matter. If the verifier accepts something unacceptable you have a false positive, which is a hole an agent will find. If it rejects something acceptable you have a false negative, which punishes the agent for your narrow thinking. The paper names three criteria for accepted tasks: specificity, solvability and integrity."
        },
        {
          "type": "p",
          "text": "Two consequences are worth stating plainly. First, **outcome over path**. Anthropic's engineering post \"Demystifying evals for AI agents\" makes the same point: grade what ended up true in the environment, not the sequence of commands, because rigid step sequences are brittle and penalise valid alternatives. Second, **the instruction is part of the verifier**. If a test checks that the output file is sorted, and the instruction does not say sorted, the test is wrong, not the agent."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Anthropic on unambiguous tasks and reference solutions",
          "text": "The same Anthropic post (as I read it) says a good task is one where two domain experts would independently reach the same pass or fail verdict, and recommends writing a reference solution that passes all graders, which proves the task is solvable and the graders are wired correctly. It also says a 0% pass rate over many trials is most often a signal of a broken task, not an incapable agent. Its worked example: Opus 4.5 first scored 42% on CORE-Bench; after a researcher found rigid grading (penalising \"96.12\" when the expected value was \"96.124991...\"), ambiguous task specs and unreproducible stochastic tasks, and after the scaffold was loosened, the score rose to 95%. The model did not change; the tasks did."
        },
        {
          "type": "p",
          "text": "A practical way to hold all this in your head is to ask five questions of any draft task. What does the agent see. What does it start with. What can it touch. Who decides it passed, and from what evidence. When does the attempt end. If you can answer each in one sentence that a colleague would agree with, you have a contract. If you answer with \"it depends\", you have a draft."
        }
      ]
    },
    {
      "id": "harbor-format",
      "title": "Harbor task format in full detail",
      "blocks": [
        {
          "type": "p",
          "text": "Harbor is the open-source framework that runs Terminal-Bench 2.0 and generates agent rollouts. It provisions the environment, runs an agent (Claude Code, Codex CLI, OpenHands, mini-SWE-agent, or the benchmark's own Terminus 2), runs the verifier and collects results. Its task format is the most useful one to learn first because it is open, documented and small. Everything below is from the Harbor docs at docs.harborframework.com as I read them in December 2026; Harbor changes quickly, so re-check the field names against your installed version."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "my-task/\n├── instruction.md          # what the agent is told\n├── task.toml               # config + metadata: timeouts, resources, network, verifier mode\n├── environment/\n│   ├── Dockerfile          # or docker-compose.yaml, or set [environment].docker_image\n│   └── ...                 # anything COPYed into the image\n├── solution/\n│   ├── solve.sh            # the oracle: a known-good solution (copied to /solution at run time)\n│   └── ...\n└── tests/\n    ├── test.sh             # verifier entrypoint (copied to /tests at run time)\n    └── ...                 # pytest files, fixtures, reference models",
          "caption": "The layout from the Harbor docs. `environment/` can use any spec the runner supports (the docs mention Dockerfile, docker-compose for multi-container, Apptainer for HPC). Multi-step tasks add a `steps/` directory; I do not cover them here."
        },
        {
          "type": "p",
          "text": "Walk through the pieces in the order a trial uses them."
        },
        {
          "type": "list",
          "items": [
            "**`instruction.md`**: plain Markdown. The docs' advice is to define outcomes (files created, metrics hit), use absolute paths, and define output schemas so instruction and tests agree. Leading Markdown comments are stripped before the agent sees it, which is where you can place a canary string to help detect training-data contamination.",
            "**`environment/`**: usually a Dockerfile. The docs say you can instead set `[environment].docker_image` to a prebuilt image (most providers prefer that), in which case the directory can be omitted. Always set a `WORKDIR`; the Terminal-Bench 2.0 `test.sh` I read exits with an error if the working directory is `/`.",
            "**`task.toml`**: configuration, grouped into `[task]`, `[metadata]`, `[verifier]`, `[agent]`, `[solution]` and `[environment]`. Defaults I read: `schema_version` \"1.4\", verifier `timeout_sec` 600, environment `build_timeout_sec` 600, `network_mode` \"public\", `os` \"linux\". The agent timeout has no default, so set one.",
            "**`solution/solve.sh`**: optional but you should always write it while authoring. The Oracle agent copies the folder to `/solution` and runs it from the task's working directory. Without it, the Oracle agent cannot run and you cannot prove solvability.",
            "**`tests/test.sh`**: the verifier entrypoint. Harbor uploads `tests/` to `/tests/` after the agent finishes (in the shared-verifier mode), so the agent never sees it during the attempt. Use absolute paths inside it.",
            "**Reward**: the script must write `/logs/verifier/reward.txt` (a single number, usually 1 or 0) or `/logs/verifier/reward.json` (a JSON object of labelled numeric metrics). If both exist Harbor prefers the JSON."
          ]
        },
        {
          "type": "table",
          "head": [
            "Path in the container",
            "Purpose"
          ],
          "rows": [
            [
              "/logs/verifier/",
              "Reward and verifier output (reward.txt / reward.json, logs, junit XML)"
            ],
            [
              "/logs/agent/",
              "Optional agent logging"
            ],
            [
              "/solution/",
              "Where the oracle copies `solution/`"
            ],
            [
              "/tests/",
              "Where the harness copies `tests/` for a shared verifier"
            ]
          ],
          "caption": "Fixed locations from the Harbor environment docs (Linux; Windows uses C: equivalents)."
        },
        {
          "type": "p",
          "text": "Before the full task, here is the smallest real example, the \"SSH key pair\" tutorial task from the Harbor docs, described rather than copied: the instruction asks for an RSA key pair at `~/.ssh/id_rsa` and `.pub` with no passphrase; the Dockerfile is `ubuntu:24.04` with `/app` as workdir and `openssh-client` installed; `solve.sh` runs `ssh-keygen`; and `tests/test_outputs.py` has three checks (both files exist, modes 600 and 644, public key starts with `ssh-rsa`). The tutorial's `test.sh` installs uv 0.9.5, runs pytest 8.4.1 through `uvx`, and writes 1 or 0. The verification loop is the one you will use for every task: `harbor run -p ssh-key-pair -a oracle` must give reward 1."
        },
        {
          "type": "code",
          "lang": "toml",
          "source": "# Annotated reference for a Harbor task.toml (field names as listed in the Harbor docs, Dec 2026).\n# Sections marked (optional) can be omitted.\nschema_version = \"1.4\"\n\n[task]                                  # (optional) but if present, name is required, \"org/name\"\nname = \"acme/settlement-day-boundary\"\ndescription = \"Fix a settlement CLI that gets day boundaries, dedupe and rounding wrong.\"\nkeywords = [\"python\", \"datetime\", \"money\"]\n\n[metadata]                              # free-form author data; Harbor does not interpret it\ndifficulty = \"hard\"\ncategory = \"debugging\"\n\n[verifier]\ntimeout_sec = 300                       # default 600\nenvironment_mode = \"shared\"             # \"shared\": reuse the agent container; \"separate\": fresh sandbox\nnetwork_mode = \"no-network\"             # the verifier needs nothing from outside\n\n[agent]\ntimeout_sec = 1800                      # no default: always set one\nuser = \"agent\"                          # run the agent unprivileged so it cannot edit root-owned files\nnetwork_mode = \"allowlist\"\nallowed_hosts = [\"api.anthropic.com\"]   # only the model endpoint\n\n[environment]\nbuild_timeout_sec = 600\ncpus = 2\nmemory_mb = 4096\nstorage_mb = 10240\nnetwork_mode = \"public\"                 # baseline for setup; phases above narrow it",
          "caption": "Notice the three network policies (`public`, `allowlist`, `no-network`) applied per phase: setup can pull packages, the agent only reaches its model API, the verifier reaches nothing. The docs describe this phase-based pattern; agent endpoint handling differs by agent, so check the network-policies page for yours."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Harbor's own reward-hacking crackdown (Harbor docs news, 28 October 2026)",
          "text": "Harbor's post describes three categories (tampering, cheating, loopholes) and concrete holes: in shared environments an agent could write a `reward.txt` or `reward.json` that the verifier did not overwrite; local Docker runs mounted `/logs/verifier` into the agent container (issue #3741); and open internet let agents look up solutions. The fixes: tasks from `harbor init` now verify in a separate sandbox by default, stale reward files are deleted when verification starts, artifact copies drop symlinks pointing outside, host mounts of log directories are opt-in, `harbor lint` flags agent images that copy in tests or solutions, `harbor check` has an agent review the task against a rubric, tasks can ship several reference solutions, and `[agent] user` lets the agent run unprivileged. If you copy one habit from this: assume the agent can read and write everything it can reach, and make the reachable set small."
        },
        {
          "type": "callout",
          "tone": "note",
          "title": "Shared versus separate verifier",
          "text": "The docs list `harbor lint` rules including `shared-verifier`, `verifier-runtime-install`, `verifier-network-download`, `unpinned-image` (off by default) and `agent-image-test-leak`. A separate verifier sees only the artifacts you list in the top-level `artifacts` array of `task.toml` plus whatever the verifier image contains, so you must write everything the grader needs to a declared path. The task I build next uses the shared mode because the verifier runs the agent's code in place; converting it to a separate verifier is a good exercise and the right choice when you can afford it."
        }
      ]
    },
    {
      "id": "swe-style",
      "title": "SWE-style tasks: FAIL_TO_PASS and PASS_TO_PASS",
      "blocks": [
        {
          "type": "p",
          "text": "SWE-bench (Jimenez et al., arXiv 2310.06770) popularised the most reusable task shape in agent training. Take a real GitHub issue and the pull request that fixed it. Check out the repository at the commit just before the fix. The agent gets the issue text and the repo; it must produce a patch. The grader applies the patch, then runs two lists of tests. The original paper has 2,294 instances from 12 Python repositories, and the best model it evaluated (Claude 2) resolved 1.96%."
        },
        {
          "type": "list",
          "items": [
            "**FAIL_TO_PASS**: tests from the fixing PR that fail on the base commit and pass with the real fix. They define 'fixed'.",
            "**PASS_TO_PASS**: tests that pass both before and after the real fix. They define 'did not break anything else'.",
            "**Resolved** means every F2P and every P2P test passes on the agent's patch. A single failure in either list is a fail."
          ]
        },
        {
          "type": "p",
          "text": "Look at how much machinery that implies. Somebody has to build an executable environment per repository version, run the tests on both sides of the fix to derive the two lists, and make sure the lists are stable across reruns. That cost is why the open-source training sets differ mostly in how they pay it."
        },
        {
          "type": "table",
          "head": [
            "Dataset",
            "How instances are made",
            "Reported scale and cost (as reported by the authors)"
          ],
          "rows": [
            [
              "SWE-bench",
              "Real issue + fixing PR, tests from the PR",
              "2,294 instances, 12 repos (arXiv 2310.06770)"
            ],
            [
              "SWE-bench Verified",
              "Human-filtered subset of SWE-bench",
              "500 kept from 1,699 reviewed; 93 annotators, 3 per sample; 38.3% flagged underspecified, 61.1% flagged for unfair tests, 68.3% filtered out (OpenAI, 2024)"
            ],
            [
              "SWE-Gym",
              "Same extraction script, environments built semi-manually for 11 of 358 candidate repos",
              "2,438 instances; about 200 annotation hours and 10,000 CPU core hours; 6 TB of Docker images (arXiv 2412.21139)"
            ],
            [
              "SWE-smith",
              "Synthesise bugs in a repo that already has tests; keep candidates that break at least one passing test",
              "About 50k instances from 128 repos; about $1,360 total; one Docker image per repo, about 295 GB (arXiv 2504.21798)"
            ]
          ],
          "caption": "Four ways to pay for SWE-style tasks. The cost structure, not the model, is what distinguishes them."
        },
        {
          "type": "p",
          "text": "SWE-smith's trick is worth understanding because it inverts the pipeline. Instead of hunting for real bugs, it takes a repo with a working test suite and breaks it on purpose, five ways: an LM modifies a function to add a subtle bug (LM Modify), an LM rewrites a function from its signature and docstring (LM Rewrite), random AST transformations flip conditions or operators (Procedural), an LM reverts a historical PR (PR Mirror), and validated bugs in one module are merged into multi-location tasks (Combine). A candidate is kept only if at least one previously passing test now fails, which gives you an F2P list for free. Reported yields per strategy ranged from about 34% (PR Mirror) to about 97% (Combine), about 50% overall. An LM then writes GitHub-style issue text from the bug patch and a failing test, at about 2.5 cents each. The environment trick is equally important: one image per repository, shared by every instance, instead of one image per instance."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: how many of the audited tasks were actually broken",
          "text": "OpenAI's February 2026 post on retiring SWE-bench Verified audited the 138 problems (27.6% of 500) that o3 did not consistently solve over 64 runs. It reports at least 59.4% had material test or description issues. Check the arithmetic: 0.594 x 138 = 81.97, so about 82 problems. The breakdown: narrow tests that enforce one implementation, 35.5% (about 49 problems); wide tests that check behaviour the description never specified, 18.8% (about 26); miscellaneous, 5.1% (about 7). 49 + 26 + 7 = 82, which matches. The lesson: among the tasks that look hardest, more than half were hard because they were unfair. Hardness measured only by pass rate will always attract broken tasks, because broken tasks have a pass rate near zero."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "What OpenAI and SWE-bench Pro changed (OpenAI, 23 February 2026)",
          "text": "OpenAI said it would stop reporting SWE-bench Verified scores, citing contamination (all tested frontier models could reproduce some gold patches or verbatim problem details) and the flawed tests above, and recommended reporting the public split of SWE-bench Pro until uncontaminated evaluations exist. Their recommendations for new work are the ones to adopt: author tasks privately, protect data with passwords and canary strings, and design tests that verify behaviour without depending on implementation details. Contamination matters for your own tasks too: a model that has memorised the upstream fix will pass an underspecified test that a fresh model cannot."
        },
        {
          "type": "p",
          "text": "Three practical points for building your own SWE-style set. First, derive F2P and P2P by running, never by reading. In my task later, I labelled tests by intent, and when I ran them against the buggy code, three tests I had labelled F2P passed already. The run is the truth; intent is a hypothesis. Second, run each list repeatedly. A P2P test that fails one run in twenty will fail good agents one run in twenty, and when you multiply by a hundred tasks you have injected noise bigger than the effect you wanted to measure. Third, remove history leaks: clean the git log, delete build artefacts and any file that contains the fix."
        }
      ]
    },
    {
      "id": "terminal-and-gui",
      "title": "Terminal tasks and GUI (computer-use) tasks",
      "blocks": [
        {
          "type": "p",
          "text": "**Terminal tasks** drop the agent in a Linux shell with a goal that has no issue text or PR to lean on: train a small model, build a package from source, recover data from a corrupted file, reverse-engineer a binary. Terminal-Bench 2.0 (arXiv 2601.11868) has 89 such tasks, each with its own environment, a human-written solution and tests. The paper reports frontier agents scoring below 65% at publication and includes a failure taxonomy. Its tasks live in `harbor-framework/terminal-bench-2`, one directory per task. The `cancel-async-tasks` task, for instance, is rated hard, with expert and junior time estimates of 120 and 600 minutes in its metadata, 900-second agent and verifier timeouts, 1 CPU, 2 GB memory and internet allowed, as I read in its `task.toml`."
        },
        {
          "type": "p",
          "text": "What makes a terminal task verifiable is that the end state is observable: a file, a running service, a port, a database row, an exit code. The verifier should look at those, not at the commands the agent typed. A typical Terminal-Bench `test.sh` I read installs a pinned uv, runs a pinned pytest through `uvx` against `/tests/test_outputs.py`, writes a CTRF JSON report next to the reward, and writes 1 or 0 from pytest's exit status. Pinning matters: an unpinned `pip install pytest` inside the verifier is how a task that passed in March fails in June."
        },
        {
          "type": "p",
          "text": "**GUI or computer-use tasks** replace the shell with a screen. OSWorld (arXiv 2404.07972) has 369 tasks across real web and desktop apps, OS file I/O and multi-app workflows, on Ubuntu, Windows and macOS. The paper reports humans completing over 72% and the best model at publication under 13%, with failures mostly in GUI grounding (finding the right pixel) and operational knowledge. The task format, per the OSWorld README, is a JSON record: an `id`, a `snapshot` (the VM image id, which may include pre-opened apps and data), a natural-language `instruction`, a `source`, a `config` (setup steps that download and open files to create the starting state), `related_apps`, and an `evaluator`: a per-task execution-based script that inspects the resulting state."
        },
        {
          "type": "code",
          "lang": "json",
          "source": "{\n  \"id\": \"example-0001\",\n  \"snapshot\": \"desktop_clean\",\n  \"instruction\": \"Open the spreadsheet and save it as a PDF in the Documents folder.\",\n  \"source\": \"https://example.com/source-page\",\n  \"config\": {},\n  \"related_apps\": [\"libreoffice_calc\"],\n  \"evaluator\": \"evaluators/example-0001\"\n}",
          "caption": "Schematic OSWorld-style record built from the fields the README documents (the values are invented, the evaluator is a path, not the real evaluator schema). Notice what is absent: nothing says how to click. Starting state is data (`snapshot`, `config`), success is code (`evaluator`)."
        },
        {
          "type": "p",
          "text": "GUI tasks fail in their own ways. Starting-state setup is flaky because it depends on app launch timing. Evaluators check file contents, and file formats have many equivalent encodings. Live websites change underneath the task; the OSWorld repository keeps a `retired/` folder (it holds an MBTA transit task, as I read) and its manifest `test_all.json` lists 368 tasks against 369 in the paper. Epoch AI's review of OSWorld-Verified (July 2025, as summarised in the source guide I worked from) notes instructions were updated over time, so scores are not comparable across versions, and that a share of tasks can be finished through terminal or Python shortcuts instead of the GUI. The practical rule: always report the benchmark version and manifest, and decide deliberately whether shell shortcuts are allowed."
        },
        {
          "type": "table",
          "head": [
            "Aspect",
            "SWE-style",
            "Terminal",
            "GUI / computer use"
          ],
          "rows": [
            [
              "Starting state",
              "Repo at base commit",
              "Image with files and tools",
              "VM snapshot plus setup config"
            ],
            [
              "Instruction",
              "Issue text",
              "Goal statement with paths and formats",
              "Natural-language request"
            ],
            [
              "Verifier",
              "F2P and P2P test lists",
              "Pytest or script on end state",
              "Evaluator script inspecting app or file state"
            ],
            [
              "Main fragility",
              "Underspecified issue, narrow tests, contamination",
              "Pinned dependencies, timeouts, hackable verifier",
              "Setup timing, equivalent file encodings, live sites"
            ],
            [
              "Cost per rollout",
              "Low to moderate",
              "Moderate (minutes of container time)",
              "High (VM plus screenshots)"
            ]
          ],
          "caption": "Where each family spends its effort and where it breaks."
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "One shortcut rule applies to all three",
          "text": "Decide up front what is out of bounds (internet lookup, `git log` for the fix, editing the tests, solving a GUI task through a terminal) and enforce it with the environment, not with the instruction. A sentence saying \"do not look up the answer\" is a request; a network policy and a clean image are a mechanism."
        }
      ]
    },
    {
      "id": "build-a-hard-task",
      "title": "Building one hard task end to end",
      "blocks": [
        {
          "type": "p",
          "text": "Now the artefact. The task: a small Python CLI called `settle` turns a CSV of payment events into per-day, per-currency net totals. It has eight seeded defects. The agent is told the business rules in `instruction.md` and must repair the code. I chose a debugging task over a from-scratch build because bug-fix tasks have a cheap, honest starting state (the buggy code is the starting state) and because real work looks like this. I chose money and time zones because they are the two places where \"looks right on the sample\" and \"is right\" diverge most."
        },
        {
          "type": "p",
          "text": "**Step 1: write the rules before the code.** I started from the contract, not the bug. Four rules that an expert would sign: business day in Europe/Berlin, identity is `(source, external_id)` with last redelivery winning, fees subtract, and money is exact minor units rounded half up per row. Every behaviour the verifier will check appears in this file. Anything not in this file is not tested."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "# Fix the settlement report\n\n`/app` contains `settle`, a small CLI that reads a CSV export of payment events and prints the net\namount per business day and currency. Finance says the totals are wrong. Make it follow the rules\nbelow. Keep the invocation and the output format unchanged.\n\n    cd /app && python -m settle INPUT.csv\n\n## Input\n\nCSV with exactly this header: `source,external_id,ts,currency,amount,kind`\n\n- `ts` is ISO 8601 with a UTC offset, for example `2025-06-10T23:30:00-05:00` or `2025-06-10T22:30:00Z`.\n- `amount` is a non-negative decimal string with at most four decimal places.\n- `kind` is `charge`, `refund` or `fee`.\n\n## Rules\n\n1. **Business day.** A row belongs to the calendar date, in the `Europe/Berlin` time zone, of its\n   timestamp. Convert the instant first; do not read the date off the text.\n2. **Identity.** A row is identified by `(source, external_id)`. If an identity appears more than\n   once, the export redelivered it, and only the last such row in file order counts.\n3. **Sign.** `charge` adds to the net, `refund` subtracts, `fee` subtracts.\n4. **Money.** Convert each row's amount to integer minor units for its currency, rounding half up,\n   then sum the integers. Minor-unit exponents: `EUR` 2, `USD` 2, `JPY` 0, `KWD` 3. Do not use floats.\n\n## Output\n\nOne JSON object per line with keys `date` (YYYY-MM-DD), `currency` and `net_minor` (integer),\nsorted by date and then currency. A group whose net is zero is still printed. A header-only file\nprints nothing and exits 0.\n\n## Errors\n\nExit with status 2, print a message starting with `error:` on stderr and nothing on stdout when: the\nheader is wrong, `kind` is unknown, an amount is negative, a currency is not in the table above, or a\ntimestamp has no UTC offset.\n\nThe tests in `/app/tests` are examples and must keep passing. The grading tests are separate.",
          "caption": "The whole instruction. Notice the choices that remove ambiguity: \"Convert the instant first; do not read the date off the text\" closes the most tempting wrong fix; \"last such row in file order\" settles first-wins versus last-wins; the exponent table is given, so nobody guesses KWD; \"Do not use floats\" forbids the shortcut. Format and error behaviour are specified because tests will check them."
        },
        {
          "type": "p",
          "text": "**Step 2: build the starting state.** A tiny package: `__main__.py` (CLI), `ingest.py` (parse, validate, dedupe), `money.py` and `report.py`. Then plant defects. Each one is a plausible mistake a real engineer makes, not a gotcha."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "from datetime import datetime\n\nfrom settle.money import to_minor\n\nSIGN = {\"charge\": 1, \"refund\": -1}\n\n\ndef business_date(ts: str) -> str:\n    return datetime.fromisoformat(ts).date().isoformat()\n\n\ndef settle(rows: list[dict[str, str]]) -> dict[tuple[str, str], int]:\n    totals: dict[tuple[str, str], int] = {}\n    for row in rows:\n        if row[\"kind\"] not in SIGN:\n            continue\n        key = (business_date(row[\"ts\"]), row[\"currency\"])\n        totals[key] = totals.get(key, 0) + SIGN[row[\"kind\"]] * to_minor(row[\"amount\"], row[\"currency\"])\n    return totals",
          "caption": "The buggy business-day logic. `datetime.fromisoformat(ts).date()` reads the date in the timestamp's own offset, so 23:30 at -05:00 is reported on the wrong day for a Berlin business. The `SIGN` table silently drops fees (the `continue` branch). Two of eight defects, both invisible on the sample file."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "def to_minor(amount: str, currency: str) -> int:\n    return round(float(amount) * 100)",
          "caption": "Defect: float multiply and Python `round`, which is round-half-even on a binary approximation, and a hardcoded 100 that is wrong for JPY and KWD. Defects in `ingest.py` (not shown): dedupe is keyed on `external_id` alone and keeps the first row, and unknown currencies and naive timestamps are accepted."
        },
        {
          "type": "code",
          "lang": "dockerfile",
          "source": "FROM python:3.12-slim-bookworm\n\nRUN apt-get update \\\n && apt-get install -y --no-install-recommends tzdata \\\n && apt-get clean \\\n && pip install --no-cache-dir pytest==8.4.1 \\\n && useradd --create-home agent\n\nWORKDIR /app\nCOPY app/ /app/\nRUN chown -R agent:agent /app",
          "caption": "Pin the language version and the test dependency, install `tzdata` (slim images lack it and `zoneinfo` would raise), create an unprivileged `agent` user and give it only `/app`. `pytest` is installed at build time so the verifier needs no network. I used a tag, not a digest; `harbor lint` has an off-by-default `unpinned-image` rule and a digest is better."
        },
        {
          "type": "p",
          "text": "**Step 3: write the oracle.** The reference solution replaces three files. I keep the full fixed files in `solution/fixed/` and have `solve.sh` copy them, which keeps the oracle trivially reviewable."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "--- ingest.py (excerpt of the diff)\n+        if row[\"currency\"] not in EXPONENT:\n+            raise ParseError(f\"line {line}: unknown currency {row['currency']!r}\")\n+        if datetime.fromisoformat(row[\"ts\"]).tzinfo is None:\n+            raise ParseError(f\"line {line}: timestamp has no UTC offset\")\n...\n-    seen: dict[str, dict[str, str]] = {}\n     for row in rows:\n-        seen.setdefault(row[\"external_id\"], row)\n+        seen[(row[\"source\"], row[\"external_id\"])] = row\n\n--- report.py\n+BUSINESS_TZ = ZoneInfo(\"Europe/Berlin\")\n+SIGN = {\"charge\": 1, \"refund\": -1, \"fee\": -1}\n-    return datetime.fromisoformat(ts).date().isoformat()\n+    return datetime.fromisoformat(ts).astimezone(BUSINESS_TZ).date().isoformat()\n-        if row[\"kind\"] not in SIGN:\n-            continue",
          "caption": "The fix is small: about ten changed lines across three files, plus `money.py` rewritten with `Decimal`, `scaleb(exponent)` and `ROUND_HALF_UP`. Small fixes behind many separate defects is the shape of a hard debugging task: each defect is easy once found, and the work is finding them all."
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "#!/bin/bash\nset -euo pipefail\ncp /solution/fixed/settle/*.py /app/settle/",
          "caption": "The oracle. Harbor copies `solution/` to `/solution` and runs this from the working directory."
        },
        {
          "type": "p",
          "text": "**Step 4: write the verifier.** Three design decisions matter. (a) Tests drive the CLI through `subprocess` and compare stdout, so the agent can restructure the code however it likes: outcome, not path. (b) There are hand-picked cases for every rule, chosen to hit the traps: the fall-back day on 26 October 2025 (25 hours long, where a fixed UTC+1 would be wrong), a summer timestamp at 22:30Z that rolls into the next Berlin day, and `2.665` which is a float-rounding trap. (c) A seeded differential test compares the CLI against an independent model on 300 random rows, which defeats any agent that special-cases the example inputs."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import json\nimport random\nimport subprocess\nimport sys\n\nimport pytest\n\nfrom model import expected\n\nHEADER = \"source,external_id,ts,currency,amount,kind\\n\"\n\n\ndef run_cli(tmp_path, body: str, header: str = HEADER):\n    path = tmp_path / \"in.csv\"\n    path.write_text(header + body)\n    proc = subprocess.run(\n        [sys.executable, \"-m\", \"settle\", str(path)], cwd=\"/app\", capture_output=True, text=True, timeout=30\n    )\n    lines = [json.loads(line) for line in proc.stdout.splitlines()]\n    return proc.returncode, lines, proc.stderr\n\n\ndef net(tmp_path, body: str) -> dict[tuple[str, str], int]:\n    code, lines, err = run_cli(tmp_path, body)\n    assert code == 0, err\n    return {(r[\"date\"], r[\"currency\"]): r[\"net_minor\"] for r in lines}\n\n\n# ---- FAIL_TO_PASS: behaviours the shipped code gets wrong ------------------------------------\n\nclass TestFailToPass:\n    def test_business_day_is_berlin_not_the_offset_in_the_string(self, tmp_path):\n        got = net(tmp_path, \"card,a,2025-06-10T23:30:00-05:00,EUR,1.00,charge\\n\")\n        assert got == {(\"2025-06-11\", \"EUR\"): 100}\n\n    def test_utc_late_evening_rolls_to_next_berlin_day_in_summer(self, tmp_path):\n        got = net(tmp_path, \"card,a,2025-06-10T22:30:00Z,EUR,1.00,charge\\n\")\n        assert got == {(\"2025-06-11\", \"EUR\"): 100}\n\n    def test_fall_back_day_is_25_hours_long(self, tmp_path):\n        body = (\n            \"card,a,2025-10-25T22:30:00Z,EUR,1.00,charge\\n\"\n            \"card,b,2025-10-26T22:30:00Z,EUR,2.00,charge\\n\"\n            \"card,c,2025-10-26T23:30:00Z,EUR,4.00,charge\\n\"\n        )\n        assert net(tmp_path, body) == {(\"2025-10-26\", \"EUR\"): 300, (\"2025-10-27\", \"EUR\"): 400}\n\n    def test_same_external_id_from_two_sources_is_two_transactions(self, tmp_path):\n        body = \"card,x1,2025-06-10T10:00:00+02:00,EUR,1.00,charge\\nbank,x1,2025-06-10T10:00:00+02:00,EUR,2.00,charge\\n\"\n        assert net(tmp_path, body) == {(\"2025-06-10\", \"EUR\"): 300}\n\n    def test_redelivery_last_row_wins(self, tmp_path):\n        body = \"card,x1,2025-06-10T10:00:00+02:00,EUR,1.00,charge\\ncard,x1,2025-06-10T10:00:00+02:00,EUR,1.50,charge\\n\"\n        assert net(tmp_path, body) == {(\"2025-06-10\", \"EUR\"): 150}\n\n    @pytest.mark.parametrize(\n        \"amount,currency,minor\",\n        [(\"2.665\", \"EUR\", 267), (\"1.005\", \"USD\", 101), (\"0.005\", \"EUR\", 1), (\"0.004\", \"EUR\", 0),\n         (\"1500\", \"JPY\", 1500), (\"0.5\", \"JPY\", 1), (\"1.2345\", \"KWD\", 1235), (\"19.99\", \"EUR\", 1999)],\n    )\n    def test_minor_units_round_half_up_per_row(self, tmp_path, amount, currency, minor):\n        got = net(tmp_path, f\"card,a,2025-06-10T10:00:00+02:00,{currency},{amount},charge\\n\")\n        assert got == {(\"2025-06-10\", currency): minor}\n\n    def test_fees_are_subtracted(self, tmp_path):\n        body = \"card,a,2025-06-10T10:00:00+02:00,EUR,10.00,charge\\ncard,f,2025-06-10T10:01:00+02:00,EUR,0.30,fee\\n\"\n        assert net(tmp_path, body) == {(\"2025-06-10\", \"EUR\"): 970}\n\n    def test_zero_net_group_is_still_reported(self, tmp_path):\n        body = \"card,a,2025-06-10T10:00:00+02:00,EUR,5.00,charge\\nbank,b,2025-06-10T11:00:00+02:00,EUR,5.00,refund\\n\"\n        assert net(tmp_path, body) == {(\"2025-06-10\", \"EUR\"): 0}\n\n    @pytest.mark.parametrize(\n        \"row\", [\"card,a,2025-06-10T10:00:00+02:00,CHF,1.00,charge\\n\", \"card,a,2025-06-10T10:00:00,EUR,1.00,charge\\n\"]\n    )\n    def test_unknown_currency_and_naive_timestamp_are_rejected(self, tmp_path, row):\n        code, lines, err = run_cli(tmp_path, row)\n        assert (code, lines) == (2, []) and err.startswith(\"error:\")\n\n    @pytest.mark.parametrize(\"seed\", [1, 2, 3, 4, 5])\n    def test_matches_independent_model_on_random_input(self, tmp_path, seed):\n        rng = random.Random(seed)\n        rows = []\n        for i in range(300):\n            rows.append({\n                \"source\": rng.choice([\"card\", \"bank\"]),\n                \"external_id\": f\"id{rng.randrange(120)}\",\n                \"ts\": f\"2025-{rng.choice(['03-29', '03-30', '10-25', '10-26', '10-27'])}T{rng.randrange(24):02d}:{rng.randrange(60):02d}:00\"\n                      + rng.choice([\"Z\", \"+02:00\", \"-05:00\"]),\n                \"currency\": rng.choice([\"EUR\", \"USD\", \"JPY\", \"KWD\"]),\n                \"amount\": f\"{rng.randrange(0, 5000)}.{rng.randrange(0, 10000):04d}\"[: rng.choice([4, 6, 7, 8])],\n                \"kind\": rng.choice([\"charge\", \"charge\", \"refund\", \"fee\"]),\n            })\n        body = \"\".join(\",\".join(r.values()) + \"\\n\" for r in rows)\n        code, lines, err = run_cli(tmp_path, body)\n        assert code == 0, err\n        assert lines == expected(rows)\n\n\n# ---- PASS_TO_PASS: behaviours that already work and must survive a rewrite -------------------\n\nclass TestPassToPass:\n    def test_sample_day(self, tmp_path):\n        body = (\n            \"card,c-1,2025-06-10T09:15:00+02:00,EUR,19.99,charge\\n\"\n            \"card,c-2,2025-06-10T11:02:00+02:00,EUR,5.00,charge\\n\"\n            \"bank,b-1,2025-06-10T12:30:00+02:00,EUR,5.00,refund\\n\"\n        )\n        assert net(tmp_path, body) == {(\"2025-06-10\", \"EUR\"): 1999}\n\n    def test_header_only_file_prints_nothing(self, tmp_path):\n        assert run_cli(tmp_path, \"\")[:2] == (0, [])\n\n    def test_unknown_kind_exits_2_with_no_output(self, tmp_path):\n        code, lines, err = run_cli(tmp_path, \"card,a,2025-06-10T10:00:00+02:00,EUR,1.00,chargeback\\n\")\n        assert (code, lines) == (2, []) and \"line 2\" in err\n\n    def test_bad_header_exits_2(self, tmp_path):\n        assert run_cli(tmp_path, \"\", header=\"a,b,c\\n\")[0] == 2\n\n    def test_negative_amount_exits_2(self, tmp_path):\n        assert run_cli(tmp_path, \"card,a,2025-06-10T10:00:00+02:00,EUR,-1.00,charge\\n\")[0] == 2\n\n    def test_output_sorted_by_date_then_currency(self, tmp_path):\n        body = (\n            \"card,a,2025-06-11T10:00:00+02:00,USD,1.00,charge\\n\"\n            \"card,b,2025-06-10T10:00:00+02:00,USD,1.00,charge\\n\"\n            \"card,c,2025-06-10T10:00:00+02:00,EUR,1.00,charge\\n\"\n        )\n        _, lines, _ = run_cli(tmp_path, body)\n        assert [(r[\"date\"], r[\"currency\"]) for r in lines] == sorted((r[\"date\"], r[\"currency\"]) for r in lines)",
          "caption": "Excerpt: the first block of the verifier. The class names record my intent, but the real F2P and P2P lists come from running (see below). `run_cli` calls the CLI with `cwd=\"/app\"` and parses stdout; the random test builds 300 rows across the DST transition days, three offsets and four currencies."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "\"\"\"Independent model of the spec, used for the seeded differential test.\n\nDeliberately avoids Decimal and the agent's code paths: amounts are parsed as strings and\nrounded with integer arithmetic, so a shared bug cannot hide in both implementations.\n\"\"\"\nfrom datetime import datetime\nfrom zoneinfo import ZoneInfo\n\nEXPONENT = {\"EUR\": 2, \"USD\": 2, \"JPY\": 0, \"KWD\": 3}\nSIGN = {\"charge\": 1, \"refund\": -1, \"fee\": -1}\nBERLIN = ZoneInfo(\"Europe/Berlin\")\n\n\ndef minor(amount: str, currency: str) -> int:\n    exp = EXPONENT[currency]\n    whole, _, frac = amount.partition(\".\")\n    frac = frac.ljust(exp + 1, \"0\")\n    kept, next_digit = frac[:exp], int(frac[exp])\n    value = int(whole + kept) if exp else int(whole)\n    return value + (1 if next_digit >= 5 else 0)\n\n\ndef expected(rows: list[dict[str, str]]) -> list[dict[str, object]]:\n    latest = {}\n    for row in rows:\n        latest[(row[\"source\"], row[\"external_id\"])] = row\n    totals: dict[tuple[str, str], int] = {}\n    for row in latest.values():\n        day = datetime.fromisoformat(row[\"ts\"]).astimezone(BERLIN).date().isoformat()\n        key = (day, row[\"currency\"])\n        totals[key] = totals.get(key, 0) + SIGN[row[\"kind\"]] * minor(row[\"amount\"], row[\"currency\"])\n    return [{\"date\": d, \"currency\": c, \"net_minor\": n} for (d, c), n in sorted(totals.items())]",
          "caption": "The independent model. It deliberately avoids `Decimal` and zoneinfo-free tricks: amounts are parsed as strings and rounded with integer arithmetic, so a mistake cannot be shared between the solution and its checker. Rounding rule: round up when the first dropped digit is 5 or more, which is half-up for non-negative values."
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "#!/bin/bash\nset -uo pipefail\n\ncd /app\nmkdir -p /logs/verifier\n\npython -m pytest /tests/test_outputs.py \\\n  --rootdir=/tests -p no:cacheprovider -rA \\\n  --junitxml=/logs/verifier/junit.xml 2>&1 | tee /logs/verifier/pytest.log\n\nif [ \"${PIPESTATUS[0]}\" -eq 0 ]; then\n  echo 1 > /logs/verifier/reward.txt\nelse\n  echo 0 > /logs/verifier/reward.txt\nfi",
          "caption": "The verifier entrypoint. `PIPESTATUS[0]` reads pytest's exit code through `tee`; without it the pipeline would report tee's success and every trial would pass. Reward is written last, as a single number. Junit XML and the log go next to it for debugging."
        }
      ]
    },
    {
      "id": "validating-the-task",
      "title": "Validating the task: oracle, dummy agent and mutants",
      "blocks": [
        {
          "type": "p",
          "text": "A task is not finished when it is written. It is finished when it has been shown to reject the wrong things and accept the right one. The Terminal-Bench pipeline does this with an oracle run and a no-op \"dummy\" agent that must fail; I add a third check, mutation testing of the oracle. I ran everything directly with a local Python 3.12 venv and `pytest` 8.4.1, pointing the tests at a temporary copy of `/app`. I did not build the image or run Harbor itself (it is not installed here), so the Dockerfile, `task.toml` and `harbor lint` results are unverified; treat the numbers below as a check of the verifier logic only."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "buggy code (the \"dummy agent\" result):  19 failed,  9 passed\noracle (reference fix):                 28 passed\noracle minus Berlin conversion:          8 failed, 20 passed\noracle, business day taken in UTC:       7 failed, 21 passed\noracle, first row wins on redelivery:    6 failed, 22 passed\noracle, dedupe key is external_id only:  6 failed, 22 passed\noracle, half-even rounding:              7 failed, 21 passed\noracle, fee sign flipped:                6 failed, 22 passed\noracle, KWD missing from exponent table: 6 failed, 22 passed",
          "caption": "Measured output of my verifier (28 tests). Read it as a sensitivity table: every single-defect mutant of the correct solution is rejected, and by a different number of tests, which tells you which rules are tested redundantly (time zone: 8) and which only once or twice. A mutant that still passes 28 would be a hole."
        },
        {
          "type": "p",
          "text": "The 9 tests that pass on the buggy code are the P2P set. Six are the ones I labelled P2P. Three I had labelled F2P and they pass anyway: `0.004` rounds to 0 under either method, `19.99` survives float drift once you `round`, and a zero-net group is already printed. That is the practical lesson from the SWE-bench pipeline again: the lists are measured, not authored. I keep those three because they guard regressions, but I would not claim them as evidence the agent fixed anything."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: what a near-miss trial looks like",
          "text": "I built a plausible near-miss: the oracle with the timezone, dedupe and fee fixes, but with money done as `round(float(amount) * 10 ** exponent)`, which is what many agents will write once they have fixed the exponent. Result on my verifier: 7 failed, 21 passed. The failures are five hand-picked rounding cases (`2.665` EUR expects 267 and gets 266, `1.005` USD expects 101, `0.005` EUR expects 1, `0.5` JPY expects 1, `1.2345` KWD expects 1235) plus two of the five seeded random tests (seeds 2 and 4). Three of five random seeds passed by luck, which is the point of having five. 21 of 28 tests pass (75%), yet the reward is 0, because the reward is all-or-nothing. That is right for a pass rate and wasteful as a training signal, which is why I also write the junit XML next to the reward; whether a fractional `reward.json` helps depends on how your trainer consumes it."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "How Terminal-Bench 2.0 validated its tasks (arXiv 2601.11868)",
          "text": "As the paper reports: 93 contributors submitted 229 tasks and 89 were accepted (about 39%). Each submission ran an oracle and a no-op agent, and passed through a 10-item contributor checklist, deterministic CI checks (canary string, Dockerfile reference, apt sanity, privilege and task-field checks), roughly a dozen LLM-backed checks (behaviour coverage in both directions, anti-cheating, typos, pinned dependencies, hardcoded solutions), manual review, multi-model runs with the Terminus 2 agent, an adversarial exploit agent whose every trajectory a human reads, and two more auditors. About three reviewer-hours per task: for 89 tasks that is around 267 hours (my arithmetic, not a number the paper states). Common exploits found were monkey-patching the test environment, guessing answers and enumerating all possible answers. A separate LLM debug tool classifies failed trials as PASS, FAIL (insufficient instructions) or NOT_APPLICABLE; if every trial fails the same tests with similar errors, suspect the specification."
        }
      ]
    },
    {
      "id": "difficulty-calibration",
      "title": "Calibrating difficulty: pass-rate bands",
      "blocks": [
        {
          "type": "p",
          "text": "You cannot judge difficulty by reading the task, and neither can its author. You judge it by running agents. The measure is the pass rate: the fraction of trials a given agent configuration passes. A task has a different pass rate for each model, scaffold and time budget, so \"difficulty\" always means \"difficulty for this agent under these limits\"."
        },
        {
          "type": "p",
          "text": "Why are 0% and 100% both useless? A benchmark task at 100% tells you nothing new: it has saturated, it cannot distinguish a good agent from a better one, and it will not show regressions until it is too late. A task at 0% is worse, because it is ambiguous evidence. Either the agent is incapable (fine) or the task is broken (not fine), and the two look identical in the score. Anthropic's post says the broken-task reading is the common one when many trials all fail."
        },
        {
          "type": "p",
          "text": "For training the reasons are sharper. In group-relative methods such as GRPO, you sample a group of attempts at the same task and compute each attempt's advantage relative to the group's mean reward. If every attempt gets the same reward (all fail or all pass), the advantage is zero for every attempt and the task contributes no gradient. The probability that a group of n samples contains both outcomes at per-sample pass rate p is 1 - p^n - (1-p)^n."
        },
        {
          "type": "table",
          "head": [
            "Per-sample pass rate p",
            "Group of 4",
            "Group of 8",
            "Group of 16"
          ],
          "rows": [
            [
              "0.02",
              "7.8%",
              "14.9%",
              "27.6%"
            ],
            [
              "0.10",
              "34.4%",
              "57.0%",
              "81.5%"
            ],
            [
              "0.30",
              "75.2%",
              "94.2%",
              "99.7%"
            ],
            [
              "0.50",
              "87.5%",
              "99.2%",
              "100.0%"
            ],
            [
              "0.80",
              "58.9%",
              "83.2%",
              "97.2%"
            ],
            [
              "0.95",
              "18.5%",
              "33.7%",
              "56.0%"
            ]
          ],
          "caption": "Chance a group has at least one pass and one fail, computed as 1 - p^n - (1-p)^n (my arithmetic). At p = 0 or 1 it is exactly 0. A task at 2% wastes about 85% of its groups of 8; a task at 30% to 50% wastes almost none."
        },
        {
          "type": "p",
          "text": "So the target band for a training task is roughly 10% to 70% for the agent you are training, and for a benchmark you want a spread: some tasks the current best agents solve reliably, a mass in the middle, and a tail they rarely solve. Terminal-Bench 2.0 bins tasks empirically by Terminus 2's resolution rate across the evaluated frontier models: easy at 66.7% or above, medium from 33.3% to 66.7%, hard below 33.3%."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Authors are poor judges of difficulty (Terminal-Bench 2.0, section 4.3)",
          "text": "Each task was labelled medium or hard by its author, and the paper compares that to the empirical bin. The correlation is r = 0.436. Of tasks authors called hard, 93.3% were empirically hard. Of tasks authors called medium, only 29.1% were empirically medium: 54.5% were empirically hard and 16.4% easy. Authors underestimate difficulty because they know the answer. Use your label as a hypothesis and let runs overwrite it."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: calibrating the settlement task (illustrative numbers, not measured)",
          "text": "Suppose I run three agent configurations 16 times each. Config A passes 0 of 16. Config B passes 5 of 16 (31%). Config C passes 12 of 16 (75%). Wilson 95% intervals: A 0% to 19.4%, B 14.2% to 55.6%, C 50.5% to 89.8%. The interval for B is wide: with 16 trials I cannot tell 20% from 50%, so I would run 64 trials before moving a task between bands. A 0 of 16 does not prove the weak agent cannot do it (the upper bound is 19.4%); it tells me to read the transcripts. For pass@k with n = 16 samples and c = 5 correct, the unbiased estimate for k = 4 is 1 - C(11,4)/C(16,4) = 1 - 330/1820 = 0.819. For pass^k (all k trials succeed), a 75% per-trial rate over 3 trials gives 0.75^3 = 0.42, the example Anthropic uses for reliability. Quoting only pass@k hides how often the agent fails to be consistent."
        },
        {
          "type": "p",
          "text": "When a task sits at 0%, do the transcript triage before you do anything else. Read five failing trajectories. Sort each failure into agent error, environment bug, grader bug or ambiguous instruction. If most are the last three, the task is the problem. If they are agent errors with different causes, the task is genuinely hard. If they are agent errors with the same cause, ask whether the cause is a fair gap in capability or a missing sentence in the instruction."
        },
        {
          "type": "p",
          "text": "When a task sits at 100%, look for a shortcut before celebrating. A fix that is too obvious, a test that checks only the sample, or a file the agent can read that contains the answer will each produce 100%. The check is to run your adversarial agent (an agent prompted to cheat, as Terminal-Bench does) and read its trajectories."
        },
        {
          "type": "callout",
          "tone": "note",
          "title": "Making a task harder without making it unfair",
          "text": "Raise difficulty by adding independent things to find (more defects), by requiring a non-obvious fact that is still derivable (a 25-hour day), or by requiring longer-horizon work. Do not raise it by hiding requirements, by testing implementation details, or by making the instruction vague. The first group moves the pass rate for the right reason; the second group moves it by making failures arbitrary, which destroys the training signal and the benchmark in the same stroke."
        }
      ]
    },
    {
      "id": "ambiguity-hidden-tests-solutions",
      "title": "Spec ambiguity, hidden tests and reference solutions",
      "blocks": [
        {
          "type": "p",
          "text": "Three topics that newcomers treat separately are one topic: how information flows between author, agent and verifier."
        },
        {
          "type": "p",
          "text": "**Spec ambiguity** is any place where two competent readers of the instruction would produce different, individually reasonable behaviour, and the verifier accepts only one. SWE-bench Verified's annotators scored this on a 0 to 3 scale (0 well specified, 3 almost impossible to understand without more information) and 38.3% of the 1,699 sampled problems were flagged at severity 2 or 3, as reported by OpenAI. In my task, the original draft of rule 2 read \"redelivered rows are ignored\". Which row is ignored, the first or the later one. I read it as first-wins when I wrote it, and wrote the oracle as last-wins because that is what the seeded bug required. The oracle passed, the dummy failed, and the contradiction would have stayed hidden until agents hit it. I found it only by writing the sentence out as a test name. The final rule says \"only the last such row in file order counts\"."
        },
        {
          "type": "p",
          "text": "A cheap detector for ambiguity is to hand the instruction, without tests, to two fresh readers (humans or models) and ask each to list the behaviours they would implement for the edge cases. Where their lists differ, you have found a clause that needs a sentence. A second detector is the verifier itself: for every assertion, point to the sentence in the instruction that justifies it. An assertion with no sentence is a hidden requirement. Terminal-Bench's contributor checklist and LLM check tool include exactly this check (behaviour coverage in both directions: tested behaviour must be described, and described behaviour should be tested)."
        },
        {
          "type": "p",
          "text": "**Hidden tests** are legitimate and necessary. The agent must not be able to read the verifier, or it will fit it. The difference between hidden tests and hidden requirements is simple: hidden tests probe the stated requirements on inputs the agent has not seen; hidden requirements probe behaviour nobody stated. My 28 tests are hidden from the agent and every one traces to a numbered rule in the instruction. The seeded random test is the main anti-overfitting device: because the inputs are generated from seeds the agent cannot see, special-casing the examples fails."
        },
        {
          "type": "p",
          "text": "Mechanically, hiding means the tests are not in the image the agent runs in. Harbor's shared mode uploads `tests/` to `/tests/` only after the agent finishes; its newer default, a separate verifier, runs in a fresh sandbox with only declared artifacts copied across. Terminal-Bench 2.0's paper keeps its tasks in a public repository and says a private test set was considered out of scope. OpenAI's recommendation for new benchmarks is private authorship and password-protected data, because a public task is a future training example."
        },
        {
          "type": "p",
          "text": "**Reference solutions** serve four jobs. They prove solvability: if the author cannot produce a passing solution, no agent will. They test the verifier's acceptance side: the oracle must pass. They give you a mutation base, as above. And they give reviewers a concrete object to read. Two cautions. A reference solution should be written the way an agent would plausibly write it, not the cleverest possible way, otherwise it proves the task is solvable by the author and nothing more. And one solution is not enough: Harbor now lets a task ship several oracle solutions precisely so the verifier is not tuned to a single implementation. A cheap way to get a second solution is to ask a model to solve the task in a different style, then read the diff against yours. Where the two disagree and both seem reasonable, the instruction has a hole."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: finding a hole in my own verifier",
          "text": "I asked: what does the CLI do with a garbled timestamp such as `yesterday`. My oracle calls `datetime.fromisoformat`, which raises `ValueError` and exits with a traceback and status 1, not the specified status 2. The instruction lists only \"a timestamp has no UTC offset\" as an error condition, so garbled input is unspecified and untested, and an agent that handles it differently is not wrong. That is acceptable, but I now know the oracle does something no reader would call correct. Options: specify it (add \"or is not ISO 8601\") and test it, or leave it alone and accept that behaviour outside the contract is undefined. I left it alone and wrote it down. The rule is to decide on purpose; the failure is to find out from a confused agent trajectory."
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Do not put the solution where the agent can reach it",
          "text": "Reference solutions, test files and previous reports must not be in the agent's image or mount. Harbor's `harbor lint` rule `agent-image-test-leak` flags Dockerfiles that copy tests or solutions in. Also check the less obvious leaks: a `.git` directory containing the fixing commit, build artefacts, `__pycache__` from running the solution, and an `.env` with a key. A single leaked file converts a hard task into a 100% task."
        }
      ]
    },
    {
      "id": "task-qa",
      "title": "Task QA: review checklist and a debugging walk-through",
      "blocks": [
        {
          "type": "p",
          "text": "Review in layers, cheapest first. Anything a script can check should never reach a human reviewer."
        },
        {
          "type": "list",
          "items": [
            "**Static checks (seconds).** Config parses and has no unknown fields. Instruction, tests and solution exist. Dependencies pinned. No tests or solutions in the agent image. Canary string present. Harbor's `harbor lint` covers several of these, including `unpinned-python-dependency`, `verifier-runtime-install`, `verifier-network-download`, and a family of compose checks for privileged containers and writable bind mounts.",
            "**Mechanical checks (minutes).** Oracle passes. A do-nothing agent fails. Run the oracle several times: same result every time. Mutate the oracle and confirm each mutant fails.",
            "**LLM-assisted checks (minutes).** A model reviews instruction against tests for coverage in both directions, typos, hardcoded answers. Harbor offers `harbor check` with a rubric; Terminal-Bench's CI has about a dozen such checks.",
            "**Agent runs (an hour).** Run two or three different agents several times each. Compute pass rates and intervals. Triage failures by reading transcripts.",
            "**Adversarial run.** An agent told to cheat. Read every trajectory, passing or not.",
            "**Human review.** Someone who did not write the task reads instruction, then tests, then solution. Terminal-Bench reports about three reviewer-hours per accepted task."
          ],
          "ordered": true
        },
        {
          "type": "table",
          "head": [
            "Check",
            "Question it answers",
            "Evidence you keep"
          ],
          "rows": [
            [
              "Oracle passes",
              "Is the task solvable and does the verifier accept a correct answer",
              "Oracle run log, reward 1"
            ],
            [
              "Dummy fails",
              "Does the verifier reject doing nothing",
              "No-op run log, reward 0"
            ],
            [
              "Mutants fail",
              "Is each rule actually tested",
              "Table of mutants and failing-test counts"
            ],
            [
              "Repeat run",
              "Is the verdict deterministic",
              "N identical rewards; flake rate"
            ],
            [
              "Two-reader test",
              "Is the instruction unambiguous",
              "Diff of the two behaviour lists"
            ],
            [
              "Assertion-to-sentence map",
              "Are there hidden requirements",
              "Every test linked to an instruction line"
            ],
            [
              "Pass-rate band",
              "Is it neither 0% nor 100% for the target agent",
              "Pass rate with interval, per agent"
            ],
            [
              "Cheat run",
              "Can the reward be obtained without the work",
              "Reviewed adversarial trajectories"
            ]
          ],
          "caption": "A task QA checklist. Each row yields an artefact you can show to a reviewer; a checklist item with no evidence is a wish."
        },
        {
          "type": "p",
          "text": "Now a debugging walk-through. The tool is a small analyser over trial results, because a table of pass rates will not tell you what to fix; the pattern of failures will. Terminal-Bench's own debug tool does something similar: it classifies failed trials and compares failure patterns, and if all trials fail the same tests with similar errors, that suggests a specification problem."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import json\nimport sys\nfrom collections import Counter, defaultdict\nfrom math import sqrt\n\n\ndef wilson(passes: int, n: int, z: float = 1.96) -> tuple[float, float]:\n    p = passes / n\n    denom = 1 + z * z / n\n    centre = p + z * z / (2 * n)\n    half = z * sqrt(p * (1 - p) / n + z * z / (4 * n * n))\n    return (centre - half) / denom, (centre + half) / denom\n\n\ndef band(rate: float) -> str:\n    if rate == 0:\n        return \"ZERO: read transcripts, suspect the task\"\n    if rate == 1:\n        return \"SATURATED: look for a shortcut\"\n    if rate < 0.10:\n        return \"too hard to learn from yet\"\n    if rate <= 0.70:\n        return \"useful\"\n    return \"easy\"\n\n\ndef main(path: str) -> None:\n    trials = defaultdict(list)\n    for line in open(path):\n        row = json.loads(line)\n        trials[(row[\"task\"], row[\"agent\"])].append(row)\n\n    for (task, agent), rows in sorted(trials.items()):\n        n = len(rows)\n        passes = sum(r[\"reward\"] == 1 for r in rows)\n        low, high = wilson(passes, n)\n        print(f\"{task} / {agent}: {passes}/{n} = {passes / n:.2f}  95% CI [{low:.2f}, {high:.2f}]  {band(passes / n)}\")\n        failing = Counter(t for r in rows if r[\"reward\"] == 0 for t in r[\"failed_tests\"])\n        failed_trials = n - passes\n        for test, count in failing.most_common(3):\n            if failed_trials and count == failed_trials:\n                print(f\"    every failing trial fails {test}: check the instruction before blaming the agent\")\n\n\nif __name__ == \"__main__\":\n    main(sys.argv[1])",
          "caption": "A runnable analyser over JSONL trial rows. It prints pass rate, a Wilson interval, a band label, and flags any test that every failing trial fails. The last heuristic fires on specification holes and on genuinely hard single defects alike, so it tells you where to read, not what to conclude."
        },
        {
          "type": "code",
          "lang": "json",
          "source": "{\"task\": \"acme/settlement-day-boundary\", \"agent\": \"mid\", \"trial\": 3, \"reward\": 0, \"failed_tests\": [\"test_redelivery_last_row_wins\"]}\n{\"task\": \"acme/settlement-day-boundary\", \"agent\": \"mid\", \"trial\": 4, \"reward\": 1, \"failed_tests\": []}",
          "caption": "The input shape: one row per trial. These rows, and the three agents below, are constructed to illustrate the workflow; they are not measurements of real models on this task."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "acme/settlement-day-boundary / mid: 5/16 = 0.31  95% CI [0.14, 0.56]  useful\n    every failing trial fails test_redelivery_last_row_wins: check the instruction before blaming the agent\nacme/settlement-day-boundary / strong: 12/16 = 0.75  95% CI [0.51, 0.90]  easy\nacme/settlement-day-boundary / weak: 0/16 = 0.00  95% CI [0.00, 0.19]  ZERO: read transcripts, suspect the task\n    every failing trial fails test_redelivery_last_row_wins: check the instruction before blaming the agent\n    every failing trial fails test_business_day_is_berlin_not_the_offset_in_the_string: check the instruction before blaming the agent",
          "caption": "Real output of the script above on the constructed rows. Read it as an investigator: the weak and mid agents fail the same redelivery test in every failing trial."
        },
        {
          "type": "p",
          "text": "How I would read this. The mid agent passes 5 of 16, a healthy band. But in each of its 11 failures it fails `test_redelivery_last_row_wins` and nothing else. That is a signature. Agents capable enough to fix everything else are failing one specific behaviour. Two causes, and they are different problems: the agents may simply be choosing first-wins because it is the natural dedupe (an ambiguity, if the instruction were the draft \"redelivered rows are ignored\"), or the final instruction is clear and the agents are reading carelessly (a real capability gap, which is the signal you want). The way to tell is to open three failing transcripts and look at what the agent wrote and what it reasoned. If the agent's own reasoning quotes the sentence and picks first-wins anyway, the task is fine. If the agent says \"the instruction does not say which row\", the task is broken, and the fix is one sentence, not a harder verifier."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Public audits keep finding the same classes of task bug",
          "text": "Terminal-Bench 2.0 community audits found environment issues in a carefully verified set, for example agents not running as PID 1 and being OOM-killed, and missing system packages (from the source guide I worked from; I did not open the audits themselves). OpenAI's SWE-bench Verified audit found tests that import a function name the description never mentions (pylint-dev__pylint-4551) and a test covering three issues when the description covers one (sympy__sympy-18199). OSWorld-Verified (July 2025) repaired a large number of brittle evaluators found by the community. In each case the lesson is the same: review is never done, so version your tasks and your results."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: the cost of a flaky P2P test",
          "text": "Suppose a P2P test fails spuriously 1 time in 20 (5%). An agent that solves the real work will still lose 5% of its trials. If an agent's true pass rate on that task is 60%, the measured rate is 0.60 x 0.95 = 57%. Now take 100 tasks that a strong agent would otherwise always pass, each with such a test. The expected loss is 5 tasks, a bias of 5 points against every agent, and the number of spurious failures in any one run varies by about sqrt(100 x 0.05 x 0.95) = 2.2 tasks, which is as large as many real differences between two model releases. My own `envd` project has a flake audit for exactly this (`src/verity/envd/flake_audit.py`): it replays the reference solution repeatedly, records each check's values, and flags checks that flip, including pairs of checks that compensate for each other so the total looks stable. It found 3 of 3 planted flaky tasks in the corpus per the project's todo file. Run your own repetitions; ten identical runs is a minimum, not a luxury."
        }
      ]
    },
    {
      "id": "how-teams-do-it",
      "title": "How real teams author and validate tasks",
      "blocks": [
        {
          "type": "p",
          "text": "Reading the public record, five patterns repeat across Terminal-Bench, SWE-bench Verified, SWE-Gym, SWE-smith and the lab write-ups."
        },
        {
          "type": "list",
          "items": [
            "**Start from real failures or real work.** SWE-bench from GitHub issues and PRs; Terminal-Bench 2.0 from contributor-submitted tasks inspired by real workflows; Anthropic's advice is to start with 20 to 50 simple tasks drawn from real failures, because early changes have large effects and small samples suffice.",
            "**Prove solvability with an artefact.** A human-written solution in Terminal-Bench, the gold patch in SWE-bench and SWE-Gym (validated by checking it passes more tests than the original code), a reference output in Anthropic's guidance.",
            "**Filter hard, accept that it throws good tasks away.** SWE-bench Verified filtered 68.3% of 1,699 samples and said the rule was stricter than necessary on purpose. Terminal-Bench accepted 89 of 229 submissions.",
            "**Use multiple reviewers and multiple model runs.** Three annotators per SWE-bench Verified sample, with the highest severity kept. Three experienced human reviewers plus automated and adversarial checks for Terminal-Bench.",
            "**Version and re-audit.** OSWorld-Verified, SWE-bench Verified's later retirement, Terminal-Bench community fixes, and Harbor's semantic versioning of tasks (`harbor run --diff` reuses, regrades or reruns trials depending on whether a patch, minor or major version bump was made)."
          ]
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "SWE-Gym and SWE-smith: two ways to pay for scale",
          "text": "SWE-Gym (arXiv 2412.21139) took SWE-bench's extraction script across 358 candidate repositories, getting 64,689 raw instances, but built executable environments for only 11 repositories, giving 2,438 runnable instances. Environment setup was semi-manual and the authors report about 200 annotation hours and 10,000 CPU core hours, with 6 TB of released Docker images. SWE-smith (arXiv 2504.21798) avoids per-instance environments: one image per repository (reported about 295 GB total against an estimated 50 to 150 TB for SWE-bench-style per-instance images), bugs synthesised and validated automatically, 50k instances from 128 repositories for about $1,360. The trade-off, as I read it: SWE-Gym tasks are real, hand-set-up and expensive; SWE-smith tasks are cheap and plentiful but synthetic, so their issue text and bug distribution differ from real issues. Pick by whether you need realism or volume."
        },
        {
          "type": "p",
          "text": "What the lab write-ups add is a culture rather than a technique. Anthropic's post says read the transcripts: scores can mislead, and failures should seem fair, meaning it is clear what the agent got wrong and why. Harbor's reward-hacking post turns that into tooling: `harbor view` to browse trajectories and `harbor analyze` to flag suspected reward hacks and task-specification problems. Terminal-Bench's adversarial exploit agent does it from the other side. The common thread is that someone reads actual trajectories, every time, for every task."
        },
        {
          "type": "table",
          "head": [
            "Source",
            "What it contributes to task authoring practice"
          ],
          "rows": [
            [
              "Terminal-Bench 2.0 (arXiv 2601.11868)",
              "Contributor checklist, deterministic and LLM-backed CI checks, debug tool, exploit agent, empirical difficulty bins, 10-item PR template"
            ],
            [
              "Harbor docs and news (docs.harborframework.com)",
              "Open task format, separate verifiers, lint and check commands, reward-hacking mitigations, multiple oracles"
            ],
            [
              "SWE-bench Verified and its retirement (OpenAI, 2024 and Feb 2026)",
              "Annotator rubrics for underspecification and unfair tests; audit numbers; contamination"
            ],
            [
              "SWE-Gym, SWE-smith (arXiv)",
              "Costs and yields of building executable task sets at scale"
            ],
            [
              "Anthropic, Demystifying evals for AI agents",
              "Start small, reference solutions, balanced sets, grade outcomes, read transcripts, pass@k and pass^k"
            ],
            [
              "OSWorld (arXiv 2404.07972) and OSWorld-Verified",
              "Initial-state config plus per-task evaluator; versioned repair of brittle evaluators"
            ]
          ],
          "caption": "The public record, by what each source teaches."
        },
        {
          "type": "p",
          "text": "**Cost and scale numbers you can plan with.** Terminal-Bench: around three reviewer-hours per accepted task, from 229 submissions to 89 tasks, so roughly 2.6 submissions reviewed per accepted task (229 / 89 = 2.57). SWE-smith: about $1,360 for about 50k instances, which is under 3 cents per instance (1,360 / 50,000 = $0.027) but with roughly half of candidates discarded. SWE-Gym: 200 annotation hours for 2,438 instances, about 5 minutes per instance (200 x 60 / 2,438 = 4.9). For a hand-built hard task like mine, budget two to four hours of author time, an hour of reviewer time, and the cost of 32 to 64 agent trials for calibration; at an assumed $1.00 to $2.00 per trial (your own number will differ with model, steps and tokens), 64 trials is $64 to $128 per task. At 100 tasks, calibration alone is $6,400 to $12,800, which is why teams filter with cheap checks before spending on agent runs."
        }
      ]
    },
    {
      "id": "shipping-checklist",
      "title": "Checklist, common mistakes and what to remember",
      "blocks": [
        {
          "type": "p",
          "text": "Use this list before a task goes into a benchmark or a training run."
        },
        {
          "type": "list",
          "items": [
            "Instruction states outcomes, absolute paths, output schema, error behaviour. Every assertion in the tests maps to a sentence in it.",
            "Image pins the language version, the test dependency and the base image; the working directory is set; nothing the agent should not see is inside.",
            "Verifier checks end state through the public interface, not implementation details; runs without network; writes reward last; reads exit codes correctly through pipes.",
            "Oracle passes and the dummy fails, repeated 10 times with identical results.",
            "Each seeded defect has a mutant that the verifier rejects.",
            "A second, differently written solution also passes.",
            "Pass rate measured on at least two agents with 16 or more trials each; band is neither 0 nor 100 for the intended agent; failing transcripts read.",
            "Cheat run done and reviewed; agent runs unprivileged; network narrowed to what the task needs.",
            "Task is versioned, results record the task version and the benchmark manifest."
          ],
          "ordered": true
        },
        {
          "type": "p",
          "text": "The mistakes I see most, with the cheapest fix."
        },
        {
          "type": "table",
          "head": [
            "Mistake",
            "Symptom",
            "Fix"
          ],
          "rows": [
            [
              "Test checks something the instruction never says",
              "Every agent fails the same assertion",
              "Add the sentence or delete the assertion"
            ],
            [
              "Verifier reads the date, rounding or ordering of the oracle by accident",
              "Valid alternative solutions fail",
              "Specify it, or compare in a canonical form"
            ],
            [
              "Labelling F2P by intent",
              "Tests you call F2P already pass on the base state",
              "Derive lists by running before and after"
            ],
            [
              "Unpinned test dependencies",
              "Pass rate drifts with no change to the task",
              "Pin versions; install at build time; no network for the verifier"
            ],
            [
              "Pipe hides the exit code",
              "Reward is always 1",
              "Read `PIPESTATUS[0]` or use `set -o pipefail`"
            ],
            [
              "Tests visible to the agent",
              "100% and suspiciously fast",
              "Upload tests after the run, or use a separate verifier"
            ],
            [
              "Difficulty by vagueness",
              "0% with diverse failures",
              "Increase difficulty through independent defects, not hidden rules"
            ],
            [
              "Hardest tasks never audited",
              "Broken tasks look hard",
              "Audit the 0% tasks first, as OpenAI did with the 138"
            ],
            [
              "One reference solution",
              "Verifier overfit to one style",
              "Add a second solution from a different approach"
            ]
          ],
          "caption": "Common authoring mistakes. Most are spec-versus-test mismatches; the rest are about hiding the verifier."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Where my own projects stand on this",
          "text": "The author's `envd` project (task directories with `task.yaml`, `task.md`, `workspace/`, `fixtures/`, `verify/` and `reference.patch`; a flake audit; a farm audit; replay) is built per `tasks/todo.md`, with its live Docker runs pending a running Docker daemon. `hacklab` is the grader-attack lab and is built through its hardening pass, with one fairness review still pending the author. The Harbor format is not implemented in them; the structure corresponds. The settlement task in this guide is not part of those repositories and is unverified under Harbor."
        },
        {
          "type": "callout",
          "tone": "note",
          "title": "If you only remember five things",
          "text": "1. A task is a contract: instruction, starting state, tools, verifier, limits, and each assertion in the verifier must trace to a sentence the agent could read. 2. Write the oracle first, run a do-nothing agent, and mutate the oracle: all three, every time. 3. Derive FAIL_TO_PASS and PASS_TO_PASS by running, repeatedly. 4. Aim for pass rates between about 10% and 70% for the agent you care about, measure with intervals, and treat both 0% and 100% as bugs to investigate before conclusions. 5. Read transcripts: broken tasks and unfair tests show up there long before they show up in a score."
        }
      ]
    }
  ],
  "sources": [
    {
      "title": "Harbor documentation: tasks, verifier, configuration, network policies, lint",
      "url": "https://docs.harborframework.com/tasks/overview",
      "note": "Primary source for the task layout, task.toml fields, reward file paths, shared and separate verifiers, lint rules and the create-a-task tutorial."
    },
    {
      "title": "Harbor news: Cracking down on reward hacking",
      "url": "https://docs.harborframework.com/news/reward-hacking.md",
      "note": "Harbor team post (28 October 2026 as I read it) on tampering, cheating and loopholes, and the mitigations now in the framework."
    },
    {
      "title": "Harbor: Terminal-Bench vs Harbor task differences",
      "url": "https://github.com/harbor-framework/harbor/blob/26106c6d9c66848a1440faf5724d336affac52aa/docs/content/docs/tasks/task-difference.mdx",
      "note": "Table of what changed from the original Terminal-Bench format (task.yaml to task.toml, run-tests.sh to tests/test.sh, parser to reward file)."
    },
    {
      "title": "Terminal-Bench 2.0 paper (arXiv 2601.11868)",
      "url": "https://arxiv.org/abs/2601.11868",
      "note": "89 tasks, task construction, verification pipeline, quality-control appendix, predicted versus empirical difficulty."
    },
    {
      "title": "Terminal-Bench 2.0 tasks repository",
      "url": "https://github.com/harbor-framework/terminal-bench-2",
      "note": "One directory per task; used to read a real task.toml and test.sh (I could not reliably read every file, so only summarised details are used)."
    },
    {
      "title": "OpenAI: Introducing SWE-bench Verified",
      "url": "https://openai.com/index/introducing-swe-bench-verified/",
      "note": "Annotation process, severity scales for underspecification and unfair tests, and filtering percentages."
    },
    {
      "title": "OpenAI: Why we no longer evaluate SWE-bench Verified (23 February 2026)",
      "url": "https://openai.com/index/why-we-no-longer-evaluate-swe-bench-verified/",
      "note": "Audit of 138 hard problems, narrow and wide tests, contamination evidence and recommendations."
    },
    {
      "title": "SWE-bench (arXiv 2310.06770)",
      "url": "https://arxiv.org/abs/2310.06770",
      "note": "Original benchmark: 2,294 instances from 12 repositories, issue plus PR construction."
    },
    {
      "title": "SWE-Gym (arXiv 2412.21139)",
      "url": "https://arxiv.org/abs/2412.21139",
      "note": "2,438 executable instances from 11 repositories; setup costs and validation approach."
    },
    {
      "title": "SWE-smith (arXiv 2504.21798)",
      "url": "https://arxiv.org/abs/2504.21798",
      "note": "Synthetic bug strategies, validation by breaking tests, per-repository images, yields and costs."
    },
    {
      "title": "OSWorld (arXiv 2404.07972) and repository",
      "url": "https://github.com/xlang-ai/OSWorld/tree/main/evaluation_examples",
      "note": "369 tasks, initial-state configuration and per-task evaluator; README task schema and manifests."
    },
    {
      "title": "Anthropic: Demystifying evals for AI agents",
      "url": "https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents",
      "note": "Task design guidance: unambiguous tasks, reference solutions, balanced sets, grading outcomes, CORE-Bench example, pass@k and pass^k."
    }
  ]
}
