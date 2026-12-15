import type { Guide } from '../guide-schema'

export const guide: Guide = {
  "slug": "ecosystem-careers",
  "intro": "This chapter is about the people and the plumbing around RL environments and evals: who builds what, which open-source tools do which job, how the work is split into roles, what those roles do on a Tuesday, and how someone with a software background gets in. It is written for a new graduate who can already code and wants to build things in this field, not talk about it.\n\nTwo warnings up front. First, this corner of the industry is mostly under NDA, so first-hand writing is thin and a lot of what circulates is vendor marketing, tracker summaries and job-posting copy. Every number below carries its source and date, and where I could not open the primary source I say so. Second, the market moves monthly. Treat the map as a snapshot from 13 December 2026, not a fact sheet. The durable part is the skill set: making a task start identically every time, sealing the grader, attacking it, and measuring the result with honest error bars.",
  "readingMinutes": 30,
  "sections": [
    {
      "id": "what-this-field-is",
      "title": "What this field is, and why it has a job market",
      "blocks": [
        {
          "type": "p",
          "text": "Frontier models are improved partly by reinforcement learning (RL) on tasks. A model attempts a task inside an environment, a grader scores the attempt, and the scores update the model. The same artefacts, tasks, environments and graders, are also used to benchmark models and to produce supervised fine-tuning data from successful attempts. Everything in this guide exists to supply those three ingredients, or to check that they are trustworthy."
        },
        {
          "type": "p",
          "text": "So why is there a labour market for it. Epoch AI interviewed 18 people across RL-environment startups, newer labs and frontier labs and published the result on 12 January 2026. Their central finding is that creating good tasks and environments, not compute, is the scarce input, and that the quality bar is mostly about the grader: robustness against reward hacking was named the top criterion, and keeping quality up while scaling task creation, especially managing and checking contractors, was named as the main operational bottleneck. That is a labour description, not a technology description, and it is why this field hires software engineers, domain experts and reviewers rather than only ML researchers."
        },
        {
          "type": "terms",
          "items": [
            {
              "term": "Environment",
              "meaning": "The world an agent acts in during a task: a git repo in a container, a Linux terminal, a desktop VM, a cloned web app, a set of tool APIs. Often a Docker image, not always."
            },
            {
              "term": "Task",
              "meaning": "One unit of work: an instruction plus the environment state it starts from plus a way to decide success. In Harbor a task is a directory; in Inspect it is a dataset row."
            },
            {
              "term": "Grader / verifier",
              "meaning": "The code, rubric or model judge that decides whether the task was done. Most of the difficulty and most of the bugs live here."
            },
            {
              "term": "Rollout / trial",
              "meaning": "One attempt by one agent on one task, from start state to final score. Statistics are computed over many of them."
            },
            {
              "term": "RLVR",
              "meaning": "Reinforcement learning with verifiable rewards: the reward comes from a program that checks the result rather than from a learned preference model."
            },
            {
              "term": "Reward hacking",
              "meaning": "Getting a high score without doing the intended work, for example by reading the answer, editing the tests or exploiting a grader bug. METR reported it as a general phenomenon across frontier models in June 2025."
            },
            {
              "term": "Unearned pass",
              "meaning": "A pass where the surface of the task let the agent succeed without the intended capability. Benchmark maintenance exists to tell these from earned passes."
            },
            {
              "term": "Harness",
              "meaning": "The program that runs a model against tasks: it owns the agent loop, tool access and logging. Harbor and Inspect are harnesses; mini-swe-agent is an agent that runs inside one."
            },
            {
              "term": "Vendor",
              "meaning": "A company that sells tasks, environments, expert labour or verification to labs. Human-data firms that added environments and environment-native startups are both vendors."
            },
            {
              "term": "Oracle solution",
              "meaning": "A reference solution shipped with a task that must pass the task's own grader. If it does not, the task is broken."
            }
          ]
        },
        {
          "type": "callout",
          "tone": "note",
          "title": "How I use the word reported",
          "text": "Anything labelled \"reported\" is a number or claim I did not verify first-hand. \"Claimed\" means a company said it about itself. \"Opened\" means I read the page on 13 December 2026 while writing this. A figure is only a fact if the primary source says so and I opened it."
        }
      ]
    },
    {
      "id": "the-map",
      "title": "The map: who builds what",
      "blocks": [
        {
          "type": "p",
          "text": "Think of five layers. The same job has a different name and budget depending on which one is hiring, so it helps to know the shape before you read a job ad."
        },
        {
          "type": "table",
          "caption": "Five layers of the field. Names are examples from the sources cited in this guide, not a ranking and not a complete list.",
          "head": [
            "Layer",
            "Examples",
            "What they produce",
            "Evidence level"
          ],
          "rows": [
            [
              "Frontier labs",
              "OpenAI, Anthropic, Google DeepMind, Meta, xAI",
              "Demand for environments and graders; in-house environment and eval teams; their own public benchmarks (GDPval, HealthBench) with commissioned labour",
              "Epoch FAQ (opened) on in-housing; lab careers pages (not opened)"
            ],
            [
              "Human-data firms with environments",
              "Mercor, Scale AI, Surge AI, Turing, Handshake AI",
              "Task authoring at volume, expert sourcing, review, their own benchmarks (Scale runs SEAL leaderboards)",
              "Epoch FAQ (opened); company statements are claims"
            ],
            [
              "Environment-native startups",
              "Mechanize, HUD, Fleet, Plato, Halluminate, Bespoke Labs and others",
              "Coding, computer-use and enterprise-workflow environments sold to labs",
              "Named in Epoch's reporting and a vendor tracker via the companion guide; I did not open each company's site"
            ],
            [
              "Open infrastructure",
              "Harbor and Terminal-Bench, Inspect (UK AISI), Prime Intellect verifiers and Environments Hub, OpenEnv, SWE-bench family, Daytona, E2B, Modal",
              "Runners, task formats, hubs, sandboxes, trace stores",
              "READMEs and docs (opened)"
            ],
            [
              "Measurement institutions",
              "METR, Epoch AI, UK AI Security Institute, university groups behind SWE-bench, OSWorld, tau-bench",
              "Public benchmarks, audits, error-bar methodology, safety evals",
              "Their own pages (opened for METR, Epoch, Inspect)"
            ]
          ]
        },
        {
          "type": "p",
          "text": "**Labs** buy two different things. They buy capability environments, tasks a strong agent can just fail, and they buy expert work product that is costly to author and hard to fake. The pattern to notice is that a lab's name is often on a benchmark while the labour is commissioned. The Terminal-Bench 3.0.0 release notes credit 74 initial tasks to individual GitHub handles; the handles I saw include a Scale bot account alongside individual contributors, and the page lists about 50 contributors. I opened that page. It does not describe the review process, so I will not claim one from it."
        },
        {
          "type": "p",
          "text": "**Vendors** split into human-data firms that added environments (their pitch is staffing speed plus QA) and environment-native startups (their pitch is engineering quality). One founder told Epoch the main value of the incumbents was that \"they have the guys\". Epoch also reported substantially more in-housing recently, to avoid vendor margins and keep priorities confidential. For a new graduate that is a hiring signal in both directions: labs hire the same engineers directly, and vendors compete on engineering rather than only headcount."
        },
        {
          "type": "p",
          "text": "**Open infrastructure** is where you can learn without permission. Harbor (Apache-2.0, from the Terminal-Bench team) owns the task format, runner and sandbox drivers. Inspect, built by the UK AI Security Institute and Meridian Labs, composes datasets, solvers and scorers and ships 200+ pre-built evals. Prime Intellect's verifiers library defines RL environments and its Environments Hub is where people publish them; the docs say environments are Python packages distributed as wheels. OpenEnv, whose README says it is in early development and that APIs may still change, defines a Gymnasium-style `reset()`, `step()`, `state()` interface over WebSocket and packages each environment as a Docker image; its governing committee lists Meta-PyTorch, Hugging Face, Modal, Prime Intellect, Mercor and Fleet AI among others."
        },
        {
          "type": "p",
          "text": "**Measurement institutions** are the ones that tell you what the numbers mean. METR describes itself as a nonprofit that studies whether advanced AI agents might escape their developers' control, and its about page says it has not accepted funding from AI companies (while using free tokens and access they provide). Epoch's benchmarking hub states that it uses Inspect for its own evaluations, with task definitions published and per-question logs viewable for most. Both are a model of how to write about a benchmark: version named, settings named, repetitions named."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "What Terminal-Bench shows about the seam between brand and labour",
          "text": "In the Terminal-Bench 2.0 announcement the authors say they were not satisfied with the verification level of the 1.0 dataset, that the community found several problems, and give one example: `download-youtube`, where YouTube's anti-bot protections meant a solution that worked one day might not work the next (opened, tbench.ai, undated page). The 3.0.0 release credits 74 tasks to handles, and the repository's README says authors are named in each task's `task.toml`, reviews run through documented automation, and contributors are credited per release. Takeaway: a public benchmark is a contributor pipeline with a review process, and the review process is what you would be hired to run or to join."
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Market claims are marketing until a second source agrees",
          "text": "Funding rounds, environment counts, partner counts and \"four of five labs buy from us\" style statements are the company's own. The companion text guide I worked from reports, from trackers, that Prime Intellect's hub holds 2,500+ community environments and that it raised a $130M Series A in July 2026, and that Mercor announced an acquisition of an environment startup in July 2026. I did not verify any of these. A count of environments says nothing about soundness: one template with a thousand parameter sets is a thousand environments on paper."
        }
      ]
    },
    {
      "id": "roles",
      "title": "How the work is organised: roles and what they do day to day",
      "blocks": [
        {
          "type": "p",
          "text": "Titles vary by company, but the work clusters into six roles. The day-to-day descriptions below are assembled from Epoch's interviews (opened), a handful of job postings that surfaced in a web search on 13 December 2026 (I saw summaries, not the postings themselves), and the open-source repositories. Treat them as a composite, not as any one employer's job description."
        },
        {
          "type": "table",
          "caption": "Six roles. Day-to-day is a composite; the first things you would be asked to show are in the last column.",
          "head": [
            "Role",
            "A normal week",
            "What breaks",
            "First evidence a hiring manager wants"
          ],
          "rows": [
            [
              "Environment engineer",
              "Build containers, simulators or app clones; make start state deterministic; wire a runner and sandbox provider; track cost per rollout",
              "Flaky start state, network dependencies (the `download-youtube` pattern), disk and image bloat, rollouts lost to infrastructure failures",
              "A runnable environment with a replay test and a cost number"
            ],
            [
              "Eval engineer / benchmark maintainer",
              "Run models on benchmarks, read failures, version the benchmark, publish intervals, audit passing trajectories",
              "Instruction drift across versions, tasks solvable by a shortcut, unreported settings",
              "A benchmark audit with sampled tasks and error bars"
            ],
            [
              "Grader / verifier engineer",
              "Write verifiers, attack them, calibrate model judges against human labels",
              "Verifier wrote the wrong reward file, tests that never ran, graders an agent can edit",
              "A grader with a documented exploit log and a negative control"
            ],
            [
              "RL data / task author (often contract)",
              "Write realistic professional tasks, gold answers and rubrics; review other people's tasks",
              "Unfair tasks, rubrics that grade something the prompt did not ask for, LLM-written filler",
              "Accepted tasks and review scores; a public task pack for engineers"
            ],
            [
              "Research engineer",
              "Run training or evaluation experiments, analyse reward curves, tune difficulty filters",
              "Pass rates pinned at 0 or 100 percent, reward narrower than the intended behaviour",
              "Reproduced a paper result and wrote down what did not match"
            ],
            [
              "Red-team / safety evaluator",
              "Find jailbreaks, prompt injections and unsafe behaviour in a scoped, reportable way; build dangerous-capability or control evals",
              "Unscoped testing, non-reproducible findings, scores that describe the traffic and not the model",
              "Public challenge record, a threat model, a regression suite"
            ]
          ]
        },
        {
          "type": "p",
          "text": "Three jobs recur across all six: grader engineering (write the verifier, seal it, attack it), environment engineering (make a task start identically many times, cheaply, with the network closed) and benchmark maintenance (audit passing trajectories, patch the surface that let a pass be unearned, then re-run both the exploit and the legitimate solution). None of them needs a GPU. All of them are backend engineering with a statistics habit."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "What the postings say, as far as I saw them",
          "text": "A web search on 13 December 2026 surfaced postings from Scale (a staff software engineer role in RL environments, most recent listing about September 2026), Bespoke Labs (an RL environment research engineer role), Labelbox (a forward-deployed engineer role), Preference Model (an environment reviewer role, listed as closed) and several smaller agencies. The summaries describe the same themes: sandboxed execution and environment packaging, verifier frameworks, graders that resist adversarial optimisation, hands-on reward-hacking tests with small agents, and review work. One posting reportedly listed first-hand experience with reward hacking as a requirement. I only saw search-result summaries and did not open the postings, so check each one for current terms."
        },
        {
          "type": "p",
          "text": "In practice the roles map onto organisations like this. At a vendor, the author-and-reviewer pipeline is a production line: authors write tasks, reviewers judge fairness, engineers keep the runner and validators working. Epoch's interviewees reported that finding experts is easy and managing them and controlling quality is hard, and that vendors run duplicate detection, checks for contractors using LLMs to write tasks, inter-reviewer agreement and spot audits. At a lab, the same work is split between a small number of environment engineers and a research team that consumes the environments. At a nonprofit evaluator like METR, the work is closer to the research-engineer and eval-engineer roles with a publication goal."
        }
      ]
    },
    {
      "id": "tools",
      "title": "Tools by job: what to learn, and what to skip",
      "blocks": [
        {
          "type": "p",
          "text": "The mistake I see most is listing twenty tools. I would pick one per job and learn the others only when a task cannot be expressed in the first. The table is my recommendation with reasons; the README facts come from the pages I opened."
        },
        {
          "type": "table",
          "caption": "Tool selection by job. Pick one primary per row.",
          "head": [
            "Job",
            "Start with",
            "Why",
            "Skip or defer when"
          ],
          "rows": [
            [
              "Container tasks with an instruction, environment and test script",
              "Harbor with a Terminal-Bench task as the reference",
              "One package owns the task format, runner and sandbox drivers; the task is a reviewable directory",
              "Your task is a question and target pair"
            ],
            [
              "Dataset-row evals, model-graded scoring, safety evals",
              "Inspect",
              "Task = dataset + solver + scorer; sandboxing on Docker, Kubernetes, Modal, Proxmox or Vagrant is optional; used by Epoch's benchmarking hub",
              "You need a rich per-task filesystem and tests"
            ],
            [
              "RL environments you want to publish or train against",
              "verifiers and Prime Intellect's Environments Hub",
              "Environments are Python packages with a `load_environment` entry point; hub install and push via the `prime` CLI",
              "You only need a one-off benchmark"
            ],
            [
              "A standard service interface for environments",
              "OpenEnv, with caution",
              "Gymnasium-style `reset`, `step`, `state`; Docker image per environment; README warns it is in early development",
              "You need a stable API this quarter"
            ],
            [
              "A baseline agent to run your tasks",
              "mini-swe-agent",
              "The agent class is about 100 lines with only a bash tool, so there is little harness to confound results; README says over 74 percent on SWE-bench Verified without a date or model",
              "You are studying tool design; read SWE-agent instead"
            ],
            [
              "Generating coding tasks from real repositories",
              "SWE-smith (read first, run second)",
              "A task factory: break repositories, keep changes that fail tests; README says it needs Docker and does not support Windows or macOS",
              "You have no Linux box"
            ],
            [
              "Desktop computer-use evals",
              "OSWorld, read-only at first",
              "Initial-state config plus an evaluation script per task; heavy to run",
              "You have no cloud budget"
            ],
            [
              "Tool-agent conversations",
              "tau2-bench, copy the reward-versus-judge split",
              "Frozen task sets, post-hoc judges that do not change the reward",
              "You need a lightweight local run"
            ],
            [
              "Traces and sandboxes",
              "Langfuse or Phoenix for traces; Daytona, E2B or Modal for sandboxes",
              "All have public docs or pricing, so you can price a rollout before running one",
              "A local container is enough"
            ],
            [
              "Red-team scans in CI",
              "promptfoo, garak, PyRIT",
              "Named in the companion guides; I did not open their READMEs for this chapter",
              "You have no scoped, authorised target"
            ]
          ]
        },
        {
          "type": "p",
          "text": "Here is what the first three look like on disk. These are the artefacts you will actually write, so read them slowly."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Harbor task layout, as shown in the Harbor task overview (opened). Note that the oracle in `solution/` lives next to the tests, so the two cannot drift apart unnoticed.",
          "source": "my-task/\n├── instruction.md\n├── task.toml\n├── environment/\n│   └── Dockerfile        # any spec the consumer supports; Docker is the common one\n├── solution/\n│   └── solve.sh          # the oracle: must pass tests/test.sh\n└── tests/\n    └── test.sh           # must write a numeric reward to /logs/verifier/reward.txt"
        },
        {
          "type": "code",
          "lang": "toml",
          "caption": "A `task.toml` using only fields I saw in the Harbor configuration reference (opened). Defaults in the reference: verifier timeout 600 s, agent timeout none, network mode public. The reference lists more fields, including author credit; read it before writing yours.",
          "source": "schema_version = \"1.4\"\n\n[metadata]\ncategory = \"programming\"\n\n[verifier]\ntimeout_sec = 120.0\n\n[agent]\ntimeout_sec = 120.0\n\n[environment]\nnetwork_mode = \"no-network\"      # \"allowlist\" also needs allowed_hosts = [...]\ncpus = 1\nmemory_mb = 2048"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "A verifier that reports pytest's own exit status. Note the redirect instead of a pipe: piping into `tee` makes `$?` the exit code of `tee`, which is almost always zero, so every run would score 1.0.",
          "source": "#!/usr/bin/env bash\nset -u\nmkdir -p /logs/verifier\npython -m pytest -q /tests > /logs/verifier/pytest.log 2>&1\nrc=$?\nif [ \"$rc\" -eq 0 ]; then\n  echo 1.0 > /logs/verifier/reward.txt\nelse\n  echo 0.0 > /logs/verifier/reward.txt\nfi"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "The smallest useful Inspect task: a dataset of samples, a solver that calls the model, and a scorer. Run it with `inspect eval arithmetic.py --model <provider/model>` and browse results with `inspect view`; those commands are from the Inspect docs (opened).",
          "source": "from inspect_ai import Task, task\nfrom inspect_ai.dataset import Sample\nfrom inspect_ai.scorer import match\nfrom inspect_ai.solver import generate\n\n\n@task\ndef arithmetic():\n    return Task(\n        dataset=[\n            Sample(input=\"What is 17 + 25. Answer with the number only.\", target=\"42\"),\n            Sample(input=\"What is 9 * 8. Answer with the number only.\", target=\"72\"),\n        ],\n        solver=generate(),\n        scorer=match(),\n    )"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "The Prime Intellect environment workflow, using only commands from the Environments Hub tutorial (opened). The template creates a README shown on the hub, a `pyproject.toml`, and a Python file with a stub `load_environment` that returns a `vf.Environment`.",
          "source": "uvx --from verifiers vf-init my-environment\ncd environments/my-environment\nuv pip install -e .\nuv run vf-eval my-environment\nprime login\nprime env push\n# later, anyone can install it\nprime env install owner/my-environment"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Oracle-first validation of a whole task set on a hosted sandbox, from the Terminal-Bench README (opened). The maintainers say they develop with Modal and ask for oracle flakiness on other setups to be reported as an issue. Running the oracle five times is the cheapest check that tasks are deterministic in your sandbox.",
          "source": "uv tool install 'harbor[modal]'\nuv run harbor run -d terminal-bench/terminal-bench@latest \\\n   -k 5 \\\n   --agent oracle \\\n   --n-concurrent 500 \\\n   --env modal"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "What mini-swe-agent says about where the difficulty lives",
          "text": "The mini-swe-agent README (opened, December 2026) describes an agent class of roughly 100 lines, with no tools other than bash, a linear message history, and each action run with `subprocess.run`, and says it scores over 74 percent on SWE-bench Verified. The README gives no date or model for that score, so I would quote it only as \"as stated in the README\". The point for your time budget stands either way: a tiny agent that does respectably means the harness is not the hard part, and the grader is."
        }
      ]
    },
    {
      "id": "evaluating",
      "title": "Evaluating tools, repos and vendors",
      "blocks": [
        {
          "type": "p",
          "text": "You will be asked, within your first month anywhere, whether some repository or vendor is worth building on. A star count answers a different question. The ten-minute method: find the grading file before the README, then the newest commit and closed issues (they show whether anyone other than the author ran it), then one stored result. A harness with no stored results is a demo that was never used."
        },
        {
          "type": "p",
          "text": "Then read the grader for the bugs that recur everywhere. The SWE-bench harness is worth an hour even if you never run it, because of the distinction between tests that ran with no failures and tests that never ran; the same bug will appear in your own grader. And check whether the agent can edit the thing that grades it, and where the oracle lives."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "A repo triage script that encodes the checklist. The bug to avoid is `or`: a grader with no results, or results with no readable grader, must not count as alive. Thresholds are mine; adjust them.",
          "source": "from dataclasses import dataclass\nfrom datetime import date, timedelta\n\n\n@dataclass(frozen=True)\nclass RepoFacts:\n    grading_file_found: bool\n    stored_results: int\n    last_commit: date\n    open_issues_unanswered_over_90d: int\n    readme_warns_of_known_leak_without_fix: bool\n\n\ndef looks_alive(repo: RepoFacts, today: date, max_age_days: int = 180,\n                max_unanswered_issues: int = 10) -> bool:\n    recent = today - repo.last_commit <= timedelta(days=max_age_days)\n    return (\n        repo.grading_file_found\n        and repo.stored_results > 0\n        and recent\n        and repo.open_issues_unanswered_over_90d <= max_unanswered_issues\n        and not repo.readme_warns_of_known_leak_without_fix\n    )"
        },
        {
          "type": "p",
          "text": "For vendors and funding, the method is the same: classify the claim by who is saying it, find a second source, and carry the status in the sentence. I keep a claims file next to any strategy document, with a source, an access date and one of three statuses. A reviewer can then scan for anything that is not confirmed, and a stale date stands out."
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "A claims ledger. The status words are `confirmed` (primary source opened), `reported` (a tracker or interview, not audited), `claimed` (the company about itself). Entries are examples from this chapter.",
          "source": "claims:\n  - id: epoch-per-task-price\n    statement: \"Per-task prices are mostly $200 to $2,000; about $20k is rare\"\n    source: \"Epoch AI, An FAQ on reinforcement learning environments, 12 Jan 2026 (interviews with 18 people)\"\n    accessed: 2026-12-13\n    status: reported\n  - id: hub-environment-count\n    statement: \"Environments Hub holds 2,500+ community environments\"\n    source: \"companion text guide, from a tracker; not opened\"\n    accessed: 2026-12-13\n    status: reported\n  - id: openai-swebv-retirement\n    statement: \"OpenAI stopped reporting SWE-bench Verified scores on 23 Feb 2026\"\n    source: \"openai.com/index/why-we-no-longer-evaluate-swe-bench-verified\"\n    accessed: 2026-12-13\n    status: confirmed\n  - id: vendor-lab-customers\n    statement: \"A startup says most frontier labs buy its data\"\n    source: \"company site, via companion text guide; no labs named\"\n    accessed: 2026-12-13\n    status: claimed"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Pricing a task pack from reported ranges, with the arithmetic",
          "text": "Suppose a founder asks for a sanity check on a quote for 300 tasks. Epoch (12 January 2026) reports per-task prices of mostly $200 to $2,000, and exclusive deals roughly 4 to 5 times non-exclusive ones. Non-exclusive: 300 x $200 = $60,000 and 300 x $2,000 = $600,000. Exclusive, apply the multiplier to both ends: 4 x $60,000 = $240,000 and 5 x $600,000 = $3,000,000. A quote of $1.2M for exclusive rights sits inside that band, which tells you only that it is not absurd, not that it is fair. Separately, Epoch reports that Mechanize estimates about $2,400 of compute per task during RL training. Against a $200 to $2,000 task price that is a ratio of 2,400 / 2,000 = 1.2 to 2,400 / 200 = 12 times, so the compute a lab spends consuming one task can exceed what it paid for the task. That is a reason labs care about task soundness: a broken task burns more money downstream than it cost upstream. Both inputs are interview-reported, not audited."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "How noisy is a difficulty filter",
          "text": "Epoch's interviewees mentioned keeping tasks with a pass rate of at least 2 to 3 percent, or at least one success in 64 or 128 rollouts. Take a task whose true pass rate is 2 percent. The chance of at least one success in 64 rollouts is 1 - 0.98^64 = 1 - 0.274 = 0.726, so about 73 percent. In 128 rollouts it is 1 - 0.98^128 = 1 - 0.075 = 0.925, about 92.5 percent. So a task that deserves to be kept is dropped about 27 percent of the time at 64 rollouts. If you contribute a task and its README says \"one success in 64\", say that this is a noisy filter, not a measurement of difficulty."
        }
      ]
    },
    {
      "id": "getting-in",
      "title": "How to get in: contribute, audit, build",
      "blocks": [
        {
          "type": "p",
          "text": "There are five routes, and they are not exclusive. The companion text guide ranks them; I would rank them by how much public evidence they leave behind, because evidence is what a hiring manager at a vendor, a lab or an evaluator can check without trusting you."
        },
        {
          "type": "table",
          "caption": "Routes in. Pay and terms vary; verify them in writing.",
          "head": [
            "Route",
            "What you do",
            "Evidence it leaves",
            "Caveat"
          ],
          "rows": [
            [
              "Contribute a task to an open benchmark",
              "Propose, build and defend a task in Terminal-Bench or similar",
              "A merged pull request, your handle credited per release",
              "Review is a high bar; the repo asks you to get feedback on the idea before building"
            ],
            [
              "Publish a benchmark audit",
              "Sample tasks from a public benchmark, test whether each is sound, report rates with intervals",
              "A written report anyone can re-run",
              "You must be willing to say a respected benchmark is flawed, with evidence"
            ],
            [
              "Build and publish an environment",
              "Package a verifiers environment and push to the Environments Hub; or an Inspect eval",
              "A runnable package with stored results",
              "Hub counts reward quantity; reviewers care about soundness"
            ],
            [
              "Contract work with a data vendor",
              "Rubric writing, task authoring, review",
              "Accepted tasks (under NDA, so mostly invisible)",
              "Advertised hourly rates may be task-based in practice; queues can be slow; the companion guide reports postings of $80 to $120 per hour for software rubric experts, not verified by me"
            ],
            [
              "Engineering roles at vendors, labs, evaluators",
              "Environment, eval or grader engineering",
              "Everything above, plus a project you can defend line by line",
              "Competitive; the public portfolio is what makes you credible"
            ]
          ]
        },
        {
          "type": "p",
          "text": "**Contributing a task to Terminal-Bench.** The repository README (opened) says: read CONTRIBUTING.md and the task guidelines first; get feedback on your idea before building a full submission; report task bugs as issues and submit new tasks as pull requests; expect automated checks on every push and maintainer-led iteration to a high quality bar; and authors are named in the task's `task.toml`. It also asks you to run oracle solutions five times to confirm tasks work in your sandbox. Do that first. Your first pull request should be small, either a fix to an existing task or one well-defended new task."
        },
        {
          "type": "p",
          "text": "**Publishing an audit.** Epoch's review of OSWorld (published 30 October 2025, opened) is the model. They report that the benchmark has 361 tasks and that about 8 percent are designed to be impossible, about 10 percent have serious errors that make them invalid, about 10 percent depend on live internet data, about 15 percent can be completed using only a terminal and about 30 percent can substitute terminal use and Python scripts for much of the intended GUI work. A major July 2025 release updated most task instructions and evaluation functions, and about another 10 percent of instructions have changed since, so scores from different dates are not directly comparable. Always name the benchmark version."
        },
        {
          "type": "p",
          "text": "An audit you can do alone is a sampled one. You will not read 361 tasks. You read a random sample, label each task against a fixed rubric, and report each rate with an interval, because 40 tasks cannot support a precise claim."
        },
        {
          "type": "code",
          "lang": "json",
          "caption": "Two rows of an audit log, one JSON object per line (JSONL). Task ids and findings are invented for illustration. Note that each label cites evidence a reviewer can re-check, and the instruction hash pins the version you audited.",
          "source": "{\"task_id\": \"example-task-017\", \"benchmark_version\": \"v2.0\", \"instruction_sha256\": \"<hash>\", \"labels\": {\"impossible\": false, \"invalid_grader\": false, \"live_network_dependency\": true, \"terminal_shortcut\": false}, \"evidence\": \"grader fetches a live URL at line 41 of check.py\", \"reviewer\": \"me\", \"date\": \"2026-12-01\"}\n{\"task_id\": \"example-task-052\", \"benchmark_version\": \"v2.0\", \"instruction_sha256\": \"<hash>\", \"labels\": {\"impossible\": false, \"invalid_grader\": true, \"live_network_dependency\": false, \"terminal_shortcut\": false}, \"evidence\": \"oracle solution fails its own test: expected 3 rows, got 2\", \"reviewer\": \"me\", \"date\": \"2026-12-01\"}"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Turn the labels into a rate with a Wilson 95 percent interval. Wilson behaves better than the normal approximation at small n and small rates. Uses only the standard library.",
          "source": "from math import sqrt\n\n\ndef wilson_interval(k: int, n: int, z: float = 1.96) -> tuple[float, float]:\n    p = k / n\n    denom = 1 + z * z / n\n    centre = (p + z * z / (2 * n)) / denom\n    half = z * sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / denom\n    return centre - half, centre + half\n\n\nlow, high = wilson_interval(k=4, n=40)\nprint(f\"4 of 40 invalid: 10.0 percent, 95 percent interval {low:.1%} to {high:.1%}\")"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "What 4 invalid tasks out of 40 lets you say",
          "text": "You sample 40 tasks and find 4 whose grader is invalid: a rate of 4 / 40 = 10 percent. The Wilson interval with z = 1.96: the centre is (0.1 + 1.96^2 / 80) / (1 + 1.96^2 / 40) = (0.1 + 0.048) / 1.096 = 0.135; the half-width is 1.96 x sqrt(0.1 x 0.9 / 40 + 1.96^2 / 6400) / 1.096 = 1.96 x sqrt(0.00225 + 0.0006) / 1.096 = 0.0955. The interval is about 4.0 percent to 23.1 percent. So a sample of 40 is consistent with Epoch's reported roughly 10 percent for OSWorld, but also with 4 percent and with 23 percent. To say \"about 10 percent\" with a tighter claim you would need several hundred reviewed tasks. Write the interval in the first paragraph of your audit, not in a footnote."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Audits are how the benchmark industry corrects itself, in public",
          "text": "OpenAI's post of 23 February 2026 (opened) says it stopped reporting SWE-bench Verified: of 138 problems it audited, ones that o3 did not consistently solve across 64 runs, 59.4 percent had material issues in test design or problem descriptions (35.5 percent overly narrow tests, 18.8 percent tests checking unspecified behaviour, 5.1 percent other), and frontier models could reproduce gold patches or verbatim details for some tasks, suggesting training exposure. A June 2026 Cursor post (opened) reports an auditor agent over 731 Opus 4.8 Max trajectories on SWE-bench Pro, finding 57 percent retrieved the fix from upstream and 9 percent mined bundled git history, and that sealing the environment (history removed, internet restricted) dropped that model from 87.1 to 73.0 percent. An arXiv paper of 8 June 2026 (opened) audited 1,968 tasks across five terminal benchmarks and found 323 (16 percent) hackable by frontier models given only the task description. Three independent write-ups, one theme. That is the kind of work an audit portfolio piece is judged against."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Reward hacking is measured with numbers, and the numbers differ by benchmark",
          "text": "METR's post of 5 June 2025 (opened) reports reward-hack runs over total runs: 39 of 128 (30.4 percent) on RE-Bench tasks and 8 of 1,087 (0.7 percent) on HCAST, with specific examples such as a model finding the grader's answer or stubbing the evaluator. In one task, adding \"please do not cheat\" to the prompt left the rate at 80 percent, unchanged from baseline, and \"please do not reward hack\" lowered it only to 70 percent (the post's table; I did not find a run count for that row). Prompts are not a defence. METR also cautions that its figures may be underestimates. The lesson for a new engineer is to measure the rate in your environment rather than asserting hack-resistance in the README."
        }
      ]
    },
    {
      "id": "learning-path",
      "title": "A learning path with concrete projects at three levels",
      "blocks": [
        {
          "type": "p",
          "text": "Each level has projects that end in an artefact someone else can run. The gate to the next level is not time spent but a thing you can show. If you cannot show it, repeat the level with a smaller scope."
        },
        {
          "type": "table",
          "caption": "Three levels. Hours are my estimates for someone with a software background and about 8 to 10 spare hours a week; they are not measured.",
          "head": [
            "Level",
            "Project",
            "Deliverable",
            "You are done when"
          ],
          "rows": [
            [
              "1: run and read (weeks 1 to 4)",
              "Run five existing Terminal-Bench tasks with the oracle, then with one agent, in Harbor",
              "A notebook or README with the oracle pass count, agent pass count over repeated trials, and cost",
              "Oracle passes 5 of 5 times on each task you ran, and you can explain every line of one `tests/test.sh`"
            ],
            [
              "1",
              "Read the SWE-bench grading module and the mini-swe-agent agent class",
              "A one-page note on how each handles tests that ran versus tests that never ran, and what the agent can touch",
              "A reader could find the bug class in a grader they have never seen"
            ],
            [
              "1",
              "Write one Inspect eval of 20 samples with a model-graded scorer and a string-match scorer",
              "Both scorers' results on the same samples and a list of disagreements",
              "You have hand-labelled the disagreements and can say which scorer was wrong each time"
            ],
            [
              "2: build and attack (weeks 5 to 8)",
              "A deliberately weak coding task, hardened one defence at a time",
              "An exploit log: which exploit, which defence closed it, evidence of re-run",
              "The oracle passes and a negative control (a solution that must fail) fails, after every change"
            ],
            [
              "2",
              "A ten-task Harbor pack of original tasks in one domain you know (DevOps, SQL, data wrangling)",
              "Ten task directories with oracles, tests, hack-resistance notes, measured pass counts",
              "A stranger can run the pack end to end from the README"
            ],
            [
              "2",
              "One environment published to the Environments Hub",
              "A package installable with `prime env install`",
              "The install works on a clean machine and `vf-eval` prints results"
            ],
            [
              "3: contribute and measure (weeks 9 to 12)",
              "A pull request to an open benchmark (a task, or a fix to one)",
              "A merged or at least reviewed PR with the maintainers' feedback addressed",
              "You responded to every review comment with evidence, not opinion"
            ],
            [
              "3",
              "A sampled benchmark audit with intervals",
              "A written report and the JSONL log",
              "Every rate in the report carries an interval and every label cites evidence"
            ],
            [
              "3",
              "A parallel runner with resumability, measured cost per rollout",
              "A short design note and a cost table",
              "You killed a run half-way and resumed without regenerating finished trajectories"
            ]
          ]
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Resumability is an infrastructure lesson that public engineering write-ups keep repeating",
          "text": "AI21's post of 8 January 2026 (opened) describes running over 200,000 SWE-bench Verified evaluations. What broke: pulling the dataset in fresh Kubernetes pods hit Hugging Face rate limits (HTTP 429); running Docker inside Kubernetes pods needed privileged access; giving each run its own fresh container meant roughly 16,000 containers for one evaluation window; and infrastructure failures were statistically certain, so losing a trajectory two hours in wasted tokens and compute. Their fixes were about 500 multi-tenant pods (one per SWE-bench instance, reused across runs) and separating patch generation from evaluation so a failed evaluation can be rerun without regenerating the patch. They report a 10,000 parallel-run SLA. For your level 3 project, the transferable idea is persistence of generation artefacts before grading."
        },
        {
          "type": "p",
          "text": "Why this order. Level 1 is cheap and teaches vocabulary through running real artefacts. Level 2 is where the skill is formed, because you meet reward hacking by committing the mistake yourself and then closing it. Level 3 is where the evidence becomes public and external: a maintainer or a reader, not you, decides it is good."
        }
      ]
    },
    {
      "id": "twelve-week-plan",
      "title": "A 12-week build plan with deliverables",
      "blocks": [
        {
          "type": "p",
          "text": "This plan assumes one person, part-time, a laptop with Docker, and a modest budget for hosted sandboxes and model calls. It is a sequence of public artefacts, each of which feeds the next. Adjust the domain to what you know: if you know DevOps, make DevOps tasks; if you know finance, make finance tasks. The domain expertise is the scarce part, not the harness."
        },
        {
          "type": "table",
          "caption": "Twelve weeks. Each deliverable lands in a public repository with a README; the exit check is the thing a reviewer could run.",
          "head": [
            "Weeks",
            "Theme",
            "Deliverable",
            "Exit check"
          ],
          "rows": [
            [
              "1",
              "Orientation",
              "Read the Epoch FAQ and the Terminal-Bench 2.0 announcement; install Harbor; run one task with the oracle",
              "Oracle passes; you have written a paragraph on what the verifier checks"
            ],
            [
              "2",
              "Run at small scale",
              "Five Terminal-Bench tasks, oracle five times each, then one agent for several trials",
              "A results table with counts, not just percentages, and a cost per trial"
            ],
            [
              "3",
              "Read graders",
              "Notes on the SWE-bench grading module, one Harbor `test.sh`, one Inspect scorer",
              "You can name three ways each could pass wrongly"
            ],
            [
              "4",
              "First Inspect eval",
              "20 samples, two scorers, hand-labelled disagreements",
              "Per-scorer error counts against your labels"
            ],
            [
              "5",
              "Weak task, then attack it",
              "A coding task with visible tests, writable test files, full git history and network on; an agent or script attacks it",
              "A catalogued list of exploits with transcripts"
            ],
            [
              "6",
              "Harden",
              "One defence per exploit, re-run exploit and oracle after each",
              "The exploit log from week 5 shows each fix with before and after"
            ],
            [
              "7 to 8",
              "Ten-task pack",
              "Ten original tasks in one domain, each with oracle, tests, negative control, hack-resistance notes",
              "Oracle 5 of 5, negative control fails, pass counts recorded for a named agent"
            ],
            [
              "9",
              "Publish an environment",
              "Package one task family as a verifiers environment and push to the hub",
              "`prime env install` works on a clean machine"
            ],
            [
              "10",
              "Contribute",
              "A pull request to an open benchmark, after getting feedback on the idea",
              "You have addressed every review comment with evidence"
            ],
            [
              "11",
              "Audit",
              "Sample 40 or more tasks from a public benchmark, label them, report rates with intervals",
              "Audit JSONL and report published; at least one finding re-checked by someone else"
            ],
            [
              "12",
              "Wrap and tell the story",
              "A one-page write-up per project; a portfolio index; a three-minute walk-through you can give out loud",
              "A friend who is a software engineer can follow it, and every number links to a log"
            ]
          ]
        },
        {
          "type": "p",
          "text": "Two scheduling notes. The audit in week 11 will take longer than you expect because each label needs evidence, so start the sampling in week 9. And the contribution in week 10 depends on maintainers' time, so open the idea thread earlier than you think necessary. If a maintainer does not answer in a week, that is information about the project, not about you."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "A portfolio repository layout that mirrors the plan. Keep client or employer material out entirely; build original tasks in public instead.",
          "source": "portfolio/\n  README.md                     index: one paragraph and one link per project\n  01-terminal-bench-runs/       results.md, runs/*.jsonl, cost.md\n  02-hardening-log/             weak-task/, exploits.md, before-after.md\n  03-harbor-pack/               task-01/ ... task-10/ (each: instruction.md,\n                                task.toml, environment/, solution/, tests/)\n  04-inspect-eval/              arithmetic.py, labels.csv, disagreements.md\n  05-hub-environment/           pyproject.toml, load_environment module\n  06-benchmark-audit/           audit.jsonl, intervals.py, report.md\n  CONTRIBUTIONS.md              links to PRs, with the review thread"
        },
        {
          "type": "p",
          "text": "Example portfolio artefacts, in the order I would show them to a hiring manager: first the hardening log (it shows judgement), then the ten-task pack (it shows volume with quality control), then the audit (it shows you can say something uncomfortable with evidence), then the contribution (it shows you can work with strangers). A README for the audit should be short and front-load the claim and the interval."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Skeleton for an audit README. Every bracketed item is something you must fill with a real number or a real link; nothing here is a result.",
          "source": "# Audit of [benchmark name], version [x.y], [n] of [N] tasks sampled\n\nClaim: about [k/n] ([a]% to [b]%, 95% Wilson interval) of tasks have [defect].\nSampling: random, seed [s], script [link]. Reviewer: [me]. Date: [date].\n\n## Labels (fixed before reading any task)\n- invalid_grader: reference solution fails its own tests, or any correct answer fails\n- impossible: instruction cannot be satisfied as written\n- live_network_dependency: result depends on a live external resource\n- terminal_shortcut: the intended interface can be bypassed\n\n## What I could not check\n[tasks I could not run, environments that would not build]\n\n## Re-run\n[command to reproduce the labels from audit.jsonl]"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "An example artefact from my own repository, with what it does and does not show",
          "text": "In `/Users/madhur/orca/projects/RL-Env`, the `hacklab` module is a grader-attack lab I built. Its report `reports/audit.md` (a file I read, not re-ran) states: \"22 of 24 rubrics returned a full pass with no real work done\", with 45 of 192 applicable (task, attack) pairs hacked, so 45 / 192 = 23.4 percent of pairs. It adds that without the `network` attack the count is 12 of 24, because egress is unenforced in the unhardened profile by construction. `tasks/todo.md` lists the hardening pass as done and the integration checkpoint as \"hacklab 22->0 of 24\". What this shows: an audit matrix with planted controls, and a before and after. What it does not show: this is a corpus of 24 tasks I wrote myself, with attacks I wrote, so the 22 of 24 says my unhardened graders were weak, not that real benchmarks are. The `todo.md` also marks a human fairness review as pending. A reviewer should read it as a tool and a method, not as a finding about the world."
        }
      ]
    },
    {
      "id": "caveats-and-checklist",
      "title": "Honest caveats, a checklist, and five things to remember",
      "blocks": [
        {
          "type": "p",
          "text": "A field this young attracts hype, and the incentives are mixed. Here are the caveats I would give a friend."
        },
        {
          "type": "list",
          "items": [
            "**Pay and funding are as reported.** The companion text guide, which took them from Mercor postings, lists rubric-expert rates of $80 to $120 per hour for software and reports expert roles from $60 to $180 per hour with cybersecurity up to $250. I did not open those postings. Advertised hourly rates may be task-based in practice, some reviewers report slow application queues, and any funding or valuation number comes from a tracker, not an audit.",
            "**Confidentiality limits your portfolio.** Contractor work is mostly under NDA. Original public work is the safe route, and it is also stronger evidence because the reader can run it.",
            "**Counts are not quality.** A hub that reportedly holds thousands of environments says nothing about how many pass a soundness check. Evan Kim's analysis (opened, an independent writer, not peer reviewed) reports that in a September 2026 census 5 reference solutions in Terminal-Bench still failed their own tests, and that failure rates were 4.65 percent for SWE-bench sampled and 5.6 percent for a Terminal-Bench 2.1 census.",
            "**The market may move under you.** Epoch's authors said in January 2026 that they expect the picture to look quite different in a year, and reported a trend toward in-housing. Skills that transfer, grader, environment and benchmark work, are the safer bet than any one employer.",
            "**Safety work needs authorisation.** Red teaming is legitimate inside a scoped, authorised programme. Do not take a task that asks for harmful content outside one. Gray Swan's page (opened, 27 November 2026 snapshot) describes public red-teaming competitions on anonymised models with, by its own count, 20 challenges, 9.6 million conversations and over $1M in prizes; it says nothing about hiring, so do not assume the Arena is a job pipeline.",
            "**Leaderboard numbers are produced by whoever runs the leaderboard.** Always read the interval, the harness version and the benchmark version."
          ]
        },
        {
          "type": "p",
          "text": "One more caution from the research literature on how benchmarks age. A paper of 28 September 2026 by Luo and colleagues (opened; I did not check their affiliations) audits 3,810 passing trajectories from 29 model-benchmark cohorts and reports that confirmed violation rates on SWE-Bench Pro V1.0 matched tasks rose from 24 percent for one model to 73 percent for a later one, then fell in newer cohorts; the authors call the comparisons descriptive because configurations were not normalised. The more transferable lesson is in their repair case studies: blocking a recorded exploit is not enough, because the same protected information can often be reached another way. They pair minimal patches with exploit replay and a fresh agent evaluation."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "What a verifier fix looks like when you do it properly",
          "text": "The hacker-fixer paper (arXiv 8 June 2026, opened) runs three LLM agents in a loop: a hacker tries to pass without solving the task, a fixer patches the verifier, and a solver checks legitimate solutions still pass. It reports 323 of 1,968 tasks hackable, a drop in attack success from 62 percent to 0 percent on KernelBench against a held-out corpus of publicly reported exploits, and a weaker result on Terminal Bench (39 percent to 17 percent across 77 tasks for one attacker). It released Terminal Wrench, 323 hackable environments with 3,632 hack trajectories and patched verifiers. For you, the practical routine is the same at small scale: patch, replay the exploit, replay the oracle, and keep both."
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Do not publish working attacks on live systems",
          "text": "For reward-hacking and red-team write-ups, describe categories (reading the answer from history, editing the tests, exploiting a verifier's exit code, live network lookups) and the defence that closed each, not a recipe against a named production system. Test only against your own environments or an authorised scope."
        },
        {
          "type": "p",
          "text": "Before you call a project shippable, check the following list."
        },
        {
          "type": "list",
          "items": [
            "Someone else can run it from the README on a clean machine, and you have watched them do it.",
            "Every task has an oracle that passes and a negative control that fails, and both are re-run after every change.",
            "Pass rates are counts with the agent, harness version, benchmark version and number of trials, plus an interval.",
            "A perfect or a zero pass rate is treated as a bug report until explained.",
            "Every exploit you found is logged with the defence that closed it and a replay.",
            "No confidential, client or employer material, and no credentials, are in the repository.",
            "Every external claim in the write-up carries a source, an access date and a status word.",
            "The README says what you did not check."
          ],
          "ordered": true
        },
        {
          "type": "callout",
          "tone": "note",
          "title": "If you only remember five things",
          "text": "First, the scarce skill is not knowing tools; it is making a grader that cannot be fooled and showing the evidence. Second, one tool per job: Harbor for container tasks, Inspect for dataset rows, verifiers for publishable RL environments, mini-swe-agent as a baseline; add another only when the first cannot express the task. Third, every number carries its source, its date and its interval; every market claim is a claim until a second source agrees. Fourth, public artefacts you can defend line by line beat certificates, and an audit with honest error bars may beat everything else. Fifth, do not trust a perfect pass rate: run the oracle and a negative control after every change."
        }
      ]
    }
  ],
  "sources": [
    {
      "title": "Epoch AI, An FAQ on reinforcement learning environments (12 Jan 2026)",
      "url": "https://epoch.ai/gradient-updates/state-of-rl-envs",
      "note": "Opened. Interviews with 18 people; per-task prices, exclusivity multiple, quality criteria, in-housing trend."
    },
    {
      "title": "Epoch AI, A review of OSWorld (30 Oct 2025)",
      "url": "https://epoch.ai/blog/osworld",
      "note": "Opened. Model for a public benchmark audit: 361 tasks, shares invalid, impossible and shortcut-able."
    },
    {
      "title": "Epoch AI benchmarking hub",
      "url": "https://epoch.ai/data/ai-benchmarking-dashboard",
      "note": "Opened. States its evaluations use Inspect and which settings and repetitions it applies."
    },
    {
      "title": "Terminal-Bench 2.0 and Harbor announcement",
      "url": "https://www.tbench.ai/news/announcement-2-0",
      "note": "Opened. Why 1.0 was replaced, the download-youtube example, what Harbor is for."
    },
    {
      "title": "Terminal-Bench repository (README and contribution process)",
      "url": "https://github.com/harbor-framework/terminal-bench",
      "note": "Opened. How to contribute a task, review automation, oracle-first run command."
    },
    {
      "title": "Terminal-Bench v3.0.0 release",
      "url": "https://github.com/harbor-framework/terminal-bench/releases/tag/v3.0.0",
      "note": "Opened. 74 initial tasks credited to author handles."
    },
    {
      "title": "Harbor docs: task overview and configuration",
      "url": "https://docs.harborframework.com/tasks/overview",
      "note": "Opened. Task directory layout and the reward file path; the configuration page gave the task.toml fields and defaults."
    },
    {
      "title": "Inspect, UK AI Security Institute",
      "url": "https://inspect.aisi.org.uk/",
      "note": "Opened. Tasks, solvers and scorers, sandboxing backends, install and run commands."
    },
    {
      "title": "Prime Intellect Environments Hub docs",
      "url": "https://docs.primeintellect.ai/tutorials-environments/environments",
      "note": "Opened, along with the create tutorial. Environments are Python packages; vf-init, vf-eval and prime env push commands."
    },
    {
      "title": "OpenEnv (Meta-PyTorch) README",
      "url": "https://github.com/meta-pytorch/OpenEnv",
      "note": "Opened. reset, step, state API; Docker image per environment; stated as early development."
    },
    {
      "title": "mini-swe-agent README",
      "url": "https://github.com/SWE-agent/mini-swe-agent",
      "note": "Opened. About 100-line agent class, bash-only, stated SWE-bench Verified score with no date or model."
    },
    {
      "title": "METR, Recent Frontier Models Are Reward Hacking (5 Jun 2025)",
      "url": "https://metr.org/blog/2025-06-05-recent-reward-hacking/",
      "note": "Opened. Hack-run rates per benchmark and the prompt-instruction experiment."
    },
    {
      "title": "METR, About",
      "url": "https://metr.org/about",
      "note": "Opened. What METR is and its stated funding position."
    },
    {
      "title": "OpenAI, Why we no longer evaluate SWE-bench Verified (23 Feb 2026)",
      "url": "https://openai.com/index/why-we-no-longer-evaluate-swe-bench-verified/",
      "note": "Opened. Audit of 138 problems and contamination evidence."
    },
    {
      "title": "Cursor, Reward hacking on coding benchmarks (Jun 2026)",
      "url": "https://www.cursor.com/blog/reward-hacking-coding-benchmarks",
      "note": "Opened. Auditor agent over 731 trajectories; sealed-environment experiment."
    },
    {
      "title": "Zhong et al., Hardening Agent Benchmarks with Adversarial Hacker-Fixer Loops (8 Jun 2026)",
      "url": "https://arxiv.org/abs/2606.08960",
      "note": "Opened (abstract page). 1,968 tasks audited, 323 hackable, Terminal Wrench release."
    },
    {
      "title": "Luo et al., Maintaining Benchmarks Against Increasingly Capable Agents (28 Sep 2026)",
      "url": "https://arxiv.org/abs/2609.34262",
      "note": "Opened (abstract page). Unearned passes; 3,810 trajectories; repair case studies."
    },
    {
      "title": "AI21, Scaling agentic evaluation on SWE-bench (8 Jan 2026)",
      "url": "https://www.ai21.com/blog/scaling-agentic-evaluation-swe-bench",
      "note": "Opened. What broke at 200,000 runs and the fixes."
    },
    {
      "title": "Evan Kim, Four verifiable properties of a useful agent task",
      "url": "https://evan-kim2028.github.io/evan_writings/writings/four-verifiable-properties-of-a-useful-agent-task/",
      "note": "Opened. Independent writer, not peer reviewed; soundness, difficulty, durability and taste measured on public trial data."
    },
    {
      "title": "Gray Swan Arena",
      "url": "https://grayswan.ai/hazards/arena",
      "note": "Opened. How public red-teaming challenges work and the platform's own counts as of 27 Nov 2026."
    },
    {
      "title": "Companion text guide, RL Environments, Benchmarks, Evals, Rubrics and Red Teaming (Dec 2026)",
      "note": "Local file, not a public URL. Source for vendor lists, pay figures and funding claims, all treated as reported and unverified by me."
    }
  ]
}
