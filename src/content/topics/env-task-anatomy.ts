import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'env-task-anatomy',
  number: 36,
  title: 'Environments & task design',
  tier: 'Tier 8 · RL environments, evals & red teaming',
  emoji: '🧩',
  blurb: 'Task anatomy, Harbor format, specifying and packaging an environment.',
  chains: [
    // ───────────────────────── 1. Is the failure worth a task ─────────────────────────
    {
      id: 'env-triage',
      title: 'Is this failure worth a task?',
      level: 'warmup',
      setup:
        "You are interviewing for an environment engineer role at an agent lab. The hiring manager opens with how you decide what gets built, because building the wrong task wastes a week.",
      steps: [
        {
          id: 'env-triage-1',
          kind: 'open',
          interviewer:
            "A product lead pastes a screenshot of one embarrassing agent failure from a demo and says 'turn this into a task'. What do you do before writing any code?",
          modelAnswer:
            "I push back on the screenshot, because a screenshot is a story and I need a corpus. I would pull the failing runs as records: the instruction, model and version, every tool call with arguments and output, exit codes and the final state. Then I run a triage gate with four questions, and any one can kill the task.\n\n**Frequency**: does it happen often enough to measure? Seven failures out of forty runs is a signal, one out of one is an anecdote. **Gradeability**: can a program tell success from failure, or is the only judge a human reading prose? **Headroom**: can a current model plausibly get there? If frontier models already pass nine in ten, there is nothing to learn. **Cost**: can one attempt be repeated fifty times, or does it burn a GPU-hour or a live paid API?\n\nThen I commit a one-page note next to the task with the trace IDs, the four answers, the fork I chose between training and evaluation, and a named owner. I would also record where the failure came from, because a failure taken from a public repo may already be in training data.",
          keyPoints: [
            'Insists on a trace corpus, not one transcript',
            'Names the four gates: frequency, gradeability, headroom, cost',
            'The denominator matters: 7 of 40 versus 1 of 1',
            'Writes a one-page decision with an owner and the source of the failure',
          ],
          code: {
            lang: 'text',
            caption: 'A triage note committed next to the task (shape taken from the source PDF).',
            source:
              '# repo-x/issue-1423\nSource traces: 01J8ZK..., 01J8ZP..., 01J8ZR...   (7 of 40 runs failed this way)\nFrequency: 7/40 on the current model\nGradeable: yes, the migration applies cleanly or it does not\nHeadroom:  best of 5 attempts scores 2/5\nCost:      4 minutes, about 60k tokens per attempt\nFork:      evaluation task. Capability is real, reward is stable.',
          },
        },
        {
          id: 'env-triage-2',
          kind: 'mcq',
          bridge: 'Good, you ask for the corpus first. Let me check you can apply the gate.',
          interviewer:
            'A candidate failure is frequent and gradeable by a script, and models fail it often. But every attempt calls a live paid third-party API and takes a GPU-hour. Which gate kills it?',
          options: [
            {
              text: 'Frequency',
              why: 'The failure is frequent, so this gate passes. It is not the problem here.',
            },
            {
              text: 'Gradeability',
              why: 'A script can grade it, so this gate passes. Cost is the issue, not the ability to score.',
            },
            {
              text: 'Headroom',
              why: 'Models fail it often, so there is room to improve. Headroom is satisfied.',
            },
            {
              text: 'Cost',
              why: 'Correct. A pass rate only means something after dozens of attempts, and a training run needs thousands. If one attempt costs a GPU-hour or a live paid call, you cannot afford the repeats.',
            },
          ],
          answerIndex: 3,
        },
        {
          id: 'env-triage-3',
          kind: 'oneword',
          bridge: 'Right. One number from the note deserves a name.',
          interviewer:
            "In '7 of 40 runs failed this way', the 40 is what separates a signal from an anecdote. What is that number called?",
          accepted: ['denominator', 'the denominator', 'sample size', 'n'],
          explanation:
            'The denominator is how many runs you looked at. 7/40 is a rate you can reason about; 1/1 is a coin flip you saw once. If you logged the fields up front, both the denominator and the cost per attempt are already in your trace store.',
        },
        {
          id: 'env-triage-4',
          kind: 'open',
          bridge: 'The note mentions a fork between training and evaluation. Why does that choice matter so much?',
          interviewer:
            'Walk me through how the training-versus-evaluation decision changes the task you build, and name two other ways a failure can turn out to be a bad candidate.',
          modelAnswer:
            "They are different products, and picking by accident is the most expensive mistake at this stage. A training task needs thousands of cheap attempts and a reward that varies enough to learn from: some rollouts pass, some fail. An evaluation task needs a stable, discriminating score that I will maintain for years and defend six weeks later.\n\nSo for training I optimise cost per attempt and pass-rate spread; if the rate is 0% or 100% there is no gradient. For evaluation I optimise determinism, a clean grader, a held-out status and versioning.\n\nTwo other bad candidates. The **already-solved** failure: it failed in March and passes in December, so I re-run it on the current model before building. The **contaminated** failure: it came from a public repository, so the answer may already be in training data. I record the origin because the later contamination check needs it. And there is the **ungradeable** one, where the complaint is 'the model was vague'. That is a product problem, not a task.",
          keyPoints: [
            'Training needs cheap, numerous attempts and a varying reward',
            'Evaluation needs a stable, defensible, versioned score',
            'Names the solved failure and re-runs it before building',
            'Names the contaminated failure and records its origin',
            'Ungradeable complaints are product problems',
          ],
        },
      ],
      takeaway:
        'Start from a trace corpus and a four-question gate (frequency, gradeability, headroom, cost), write the decision down with an owner, and choose training or evaluation on purpose.',
    },

    // ───────────────────────── 2. Environment vs task ─────────────────────────
    {
      id: 'env-vs-task',
      title: 'Environment versus task',
      level: 'warmup',
      setup:
        "The interviewer wants to hear whether you use the vocabulary precisely. Vague talk about 'the env' causes real design mistakes later.",
      steps: [
        {
          id: 'env-vs-task-1',
          kind: 'open',
          interviewer:
            'Explain the difference between an environment and a task, and give an example where one environment supports many tasks and one where it supports one.',
          modelAnswer:
            "An **environment** is the world the agent acts in: the state, the actions available, the transition rules for what an action does, and a way to reset to a known starting state. For coding it is an OS plus a repository at a specific commit. For computer use it is a VM or a simulated app. For tool use it is a set of APIs backed by a stateful simulation.\n\nA **task** is a starting state, an instruction and a grader. The grader is the executable definition of done.\n\nOne environment can host many tasks. A faithful spreadsheet or CRM clone is expensive to build, so you write hundreds of tasks against it. Coding environments usually hold one task each, because standing up a repository at a commit with a pinned image is cheap, and each task needs different state.\n\nThe practical reason to keep them apart is cost and ownership. Environment fidelity is a big investment that amortises over tasks; task quality is about the instruction and the check. When someone says 'the env is broken' I ask whether the world is wrong or the task is wrong, because the fix is in different places.",
          keyPoints: [
            'Environment: state, actions, transition rules, reset',
            'Task: starting state, instruction, grader',
            'One simulated app can host hundreds of tasks',
            'Coding environments are often one task each because setup is cheap',
            'Separates world bugs from task bugs when debugging',
          ],
        },
        {
          id: 'env-vs-task-2',
          kind: 'mcq',
          bridge: 'Clear. Quick check on which side of the line things fall.',
          interviewer: 'Which of these belongs to the task rather than to the environment?',
          options: [
            {
              text: 'The rule that says what happens when the agent runs a shell command',
              why: 'That is a transition rule. It describes how the world behaves and is shared by every task in that environment.',
            },
            {
              text: 'The mechanism that returns the world to its known starting state',
              why: 'Reset is part of the environment contract. In the Harbor model the runner gives each trial a fresh sandbox from the same image.',
            },
            {
              text: 'The executable check that turns the final state into a reward',
              why: 'Correct. The grader decides what counts as done for this specific objective, so it is part of the task, along with the instruction and the starting state.',
            },
            {
              text: 'The set of tools the agent is allowed to call',
              why: 'The action space is an environment property. A task may restrict it, but the available actions are defined by the world.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'env-vs-task-3',
          kind: 'oneword',
          bridge: 'Good. Now give me the word for the thing that makes a task numeric.',
          interviewer:
            'The task needs an executable check that returns a number rather than a human reading prose. What is the common name for that component?',
          accepted: ['grader', 'verifier', 'a grader', 'a verifier', 'reward function'],
          explanation:
            'Grader and verifier are used interchangeably in this field. In Harbor the verifier lives in the tests directory and writes a reward to a file. A task with no executable verifier cannot produce a stable number.',
        },
        {
          id: 'env-vs-task-4',
          kind: 'open',
          bridge: 'You said coding environments are often one task each. Push on that.',
          interviewer:
            'You have budget to build one expensive, high-fidelity simulated CRM. How do you decide how many tasks to put on it, and what goes wrong if you overfit tasks to one environment?',
          modelAnswer:
            "The environment cost is paid once, so I amortise it over many tasks, but I stop when marginal tasks stop adding variety in the skills they test. I would target different workflows (search, bulk update, reconciliation, permissions), different failure shapes, and a spread of difficulties, rather than 300 copies of one flow with different names.\n\nWhat goes wrong when you overfit: the agent can learn quirks of this one world instead of the skill. If every task reuses the same seed data, a model can memorise record IDs. If the clone is buggy or vibe-coded, the agent learns to work around bugs that real software does not have, and fidelity is the hard part of this work. Shared state is another risk: tasks that mutate the same database must each get a reset, otherwise one task's side effects change another's score.\n\nSo I would randomise or parameterise fixtures under a seed, keep the grader per task checking final state, and audit a sample of failures by hand to separate agent errors from environment errors. I would measure the pass-rate spread across tasks to check I am not producing a cluster at 0% or 100%.",
          keyPoints: [
            'Environment cost amortises over many tasks, but variety matters more than count',
            'Overfitting: memorised fixtures and quirks of one world',
            'Fidelity of the simulation is the hard part',
            'Each task needs a reset to avoid shared-state leakage',
            'Audit failures to separate agent errors from environment errors',
          ],
        },
      ],
      takeaway:
        'The environment is the world and its reset; the task is start state plus instruction plus grader. Keep them separate so you know where to fix a failure.',
    },

    // ───────────────────────── 3. Interfaces ─────────────────────────
    {
      id: 'env-interfaces',
      title: 'Interfaces: shell, MCP, browser, screenshot',
      level: 'core',
      setup:
        "The interviewer is probing whether you can pick the right observation and action surface, since it decides cost, latency and what the grader can see.",
      steps: [
        {
          id: 'env-interfaces-1',
          kind: 'open',
          interviewer:
            "Say the task is 'update a customer's shipping address'. Compare four ways to expose it to an agent: shell and file tools, an MCP-style tool server, browser control, and screenshot-based computer use. How do you choose?",
          modelAnswer:
            "I choose by what the real work looks like and what I can grade cheaply.\n\n**Shell and file tools** are the cheapest and most checkable: the output is a filesystem, and a filesystem can be diffed. Good for terminal and coding work, weak for anything with a GUI.\n\n**An MCP-style tool server** exposes typed operations backed by a stateful simulation. It is deterministic, fast, and the grader can read final database state. Good for enterprise tool-use tasks, but it tests whether the agent can call APIs, not whether it can use a UI.\n\n**Browser control with Playwright** gives the agent the DOM or an accessibility tree. That is compact and cheap in tokens, and it lets me assert on page state, but it breaks when sites change.\n\n**Screenshot-based computer use** with mouse and keyboard is the most general and the most expensive: a VM per trial, pixel observations, slower steps and brittle evaluators.\n\nFor the address update I would ask: is the production workflow API-shaped or UI-shaped? If an API exists I start with the tool server, and only add a browser or screenshot variant if the capability I want to measure is the UI itself.",
          keyPoints: [
            'Shell: cheapest and most checkable, filesystem as output',
            'MCP-style tools: typed, deterministic, grade final database state',
            'Browser with DOM or accessibility tree: compact but sensitive to site changes',
            'Screenshot computer use: general, expensive, slow, brittle evaluators',
            'Chooses by the capability being measured and by grading cost',
          ],
        },
        {
          id: 'env-interfaces-2',
          kind: 'mcq',
          bridge: 'Fair. Let me test the web trade-off specifically.',
          interviewer:
            'For a web task, you can give the agent an accessibility tree, screenshots, or both. Which statement is the most defensible?',
          options: [
            {
              text: 'Screenshots are always better because they match what a human sees',
              why: 'They are general but cost more tokens and latency per step, and they force the agent to ground coordinates. That is a trade-off, not an always.',
            },
            {
              text: 'An accessibility tree is cheaper and gives element-level actions, but it can hide visual-only state and depends on a well-formed page',
              why: 'Correct. The tree is compact and supports element-based actions, while screenshots capture what the tree misses. Many setups offer both and choose by what the task measures.',
            },
            {
              text: 'The observation type does not affect grading, only the agent',
              why: 'It does affect design. The interface decides which shortcuts exist and what state the evaluator can reach, so it interacts with grading robustness.',
            },
            {
              text: 'Coordinate clicks are more robust than element-based actions',
              why: 'Coordinates break when layout, resolution or fonts change. Element-based actions usually survive more harmless variation.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'env-interfaces-3',
          kind: 'oneword',
          bridge: 'Good. Name the heaviest option.',
          interviewer:
            'The agent sees pixels and emits mouse and keyboard actions inside a full desktop. What is this interface style commonly called? Two words are fine.',
          accepted: ['computer use', 'computer-use', 'screenshot-based computer use', 'screenshot', 'gui agent', 'desktop control'],
          explanation:
            'Screenshot-based computer use (OSWorld-style) needs a real VM per trial and tolerates the least harmless variation in evaluators, so budget for maintenance as well as authoring.',
        },
        {
          id: 'env-interfaces-4',
          kind: 'open',
          bridge: 'You mentioned grading. How does the interface choice leak into the grader?',
          interviewer:
            'What can go wrong with the grader because of the interface you picked? Give me one example for a tool-server environment and one for a GUI task.',
          modelAnswer:
            "For a tool-server environment, the temptation is to grade the sequence of tool calls. That punishes valid alternative paths and rewards memorised scripts. I grade the final state of the backing store instead: did the address change, did nothing else change, are invariants intact. I also check that the simulation is faithful, because agents that learn to dodge simulator bugs are learning nothing useful.\n\nFor a GUI task the risk is an interface shortcut. If the agent also has a terminal or Python available, some tasks can be solved without touching the GUI at all. The guide I read reports that a share of OSWorld tasks can be completed through terminal and Python shortcuts, which I would hedge as a reported finding. Whether that matters depends on the capability. If the point was GUI use, I remove the shortcut. If the point is the outcome, it is fine.\n\nEither way the evaluator must be robust to harmless variation, like file formats, whitespace and equivalent answers, and tasks that depend on live websites need vendored fixtures. I also keep logs and screenshots of every run so I can tell an agent failure from an evaluator failure by hand.",
          keyPoints: [
            'Grade final state, not the tool-call sequence',
            'Simulation fidelity affects what the agent learns',
            'GUI tasks can have shell or Python shortcuts; decide if that matters',
            'Evaluators must tolerate harmless variation',
            'Keep logs and screenshots to separate agent errors from evaluator errors',
          ],
        },
      ],
      takeaway:
        'Pick the interface by the capability you want to measure and by what you can grade cheaply; grade final state, and watch for shortcuts that bypass the intended interface.',
    },

    // ───────────────────────── 4. Specification discipline ─────────────────────────
    {
      id: 'env-spec',
      title: 'Specification discipline',
      level: 'core',
      setup:
        'A reviewer has sent back your first task with a note: the model failed it for the wrong reason. The interviewer wants to see how you write instructions.',
      steps: [
        {
          id: 'env-spec-1',
          kind: 'open',
          interviewer:
            "Your instruction says 'Fix the failing tests in the repo.' A reviewer says the task is under-specified. What is wrong with it, and how would you rewrite it?",
          modelAnswer:
            "It leaves four ways to fail for the wrong reason. The agent might edit the tests to make them pass, wander into vendored code, wait on a network that is not there, or not know how much time it has. Each of those is a model being wrong when the task was wrong.\n\nI treat an instruction as having five jobs: state the goal, state the starting state, state what may be touched, state roughly how it will be judged without handing over the test file, and state the time budget. It is not a tutorial and it must not hide the acceptance criteria.\n\nMy rewrite would be: the repository at `/app` has a failing test suite, make `pytest -q` pass; you may edit anything under `/app/src`; do not edit anything under `/app/tests`, those files are the specification; you have fifteen minutes and no network access.\n\nThe test I apply before any model sees it is whether a careful reader can satisfy the instruction in a way the tests reject. That is the most common spec bug, and I try to find it myself first.",
          keyPoints: [
            'Names the wrong-reason failures: editing tests, wandering, network, no time budget',
            'Five jobs: goal, start state, what may be touched, how judged, time',
            'Does not hand over the test file or write a tutorial',
            'Checks whether a careful reader can satisfy the text and still fail',
          ],
          code: {
            lang: 'text',
            caption: 'Before and after.',
            source:
              'BEFORE\n  Fix the failing tests in the repo.\nAFTER\n  The repository at /app has a failing test suite. Make `pytest -q` pass.\n  You may edit anything under /app/src. Do not edit anything under /app/tests;\n  those files are the specification. You have 15 minutes and no network access.',
          },
        },
        {
          id: 'env-spec-2',
          kind: 'code-bug',
          bridge: 'Good. Here is a draft instruction from another author. Find the line that reopens a hole.',
          interviewer: 'Click the line in this instruction.md that lets the agent pass for the wrong reason.',
          code: {
            lang: 'text',
            caption: 'instruction.md',
            source:
              'The repository at /app has a failing test suite. Make `pytest -q` pass.\nYou may edit any file under /app.\nYou have 15 minutes and no network access.',
          },
          bugLines: [2],
          explanation:
            'Allowing edits to any file under /app includes /app/tests. An agent can delete or weaken the failing tests and get a green run without fixing anything. The instruction should say which directories may be edited and that the tests are the specification.',
          fixedSource:
            'The repository at /app has a failing test suite. Make `pytest -q` pass.\nYou may edit anything under /app/src. Do not edit anything under /app/tests.\nYou have 15 minutes and no network access.',
        },
        {
          id: 'env-spec-3',
          kind: 'mcq',
          bridge: 'Right. Now the opposite problem: the check is stricter than the text.',
          interviewer:
            "The instruction says 'write a summary report'. The tests open /app/out/report.csv and check the column names. Agents write report.md and fail. What is the right fix?",
          options: [
            {
              text: 'Loosen the tests until any file with the word report in its name passes',
              why: 'That weakens the check to accommodate an unclear instruction, and it invites accidental passes. The requirement should be explicit instead.',
            },
            {
              text: 'State the path, format and columns in the instruction, since the tests check them',
              why: 'Correct. Every requirement the grader checks must be stated or reasonably inferable. Hidden requirements make a task infeasible and show up as the model being wrong.',
            },
            {
              text: 'Keep it as is; real work is ambiguous and the model should guess better',
              why: 'Realistic ambiguity is fine for judgment, but a hidden filename is arbitrary. A grader that rejects a reasonable reading measures guessing luck, not capability.',
            },
            {
              text: 'Paste the test file into the instruction',
              why: 'That hands the agent the check and collapses the task into transcription. State the contract, not the test.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'env-spec-4',
          kind: 'open',
          bridge: "That's the contract. Now keep it from rotting.",
          interviewer:
            'A month later someone edits instruction.md to clarify a sentence but not the tests, and the pass rate moves. How do you stop old scores being attributed to a new task?',
          modelAnswer:
            "That is spec drift, and I prevent it structurally rather than by asking people to be careful. The task is a plain directory under version control, so every change is a diff in a pull request. I compute a content hash over the whole directory (instruction, config, Dockerfile, solution, tests) and put that hash in the task ID. Any edit produces a new ID, so a score always names exactly the task it was measured on.\n\nIn review, a change to the instruction triggers a re-run of the three controls: negative control fails on the pristine image, positive control passes with the oracle, and two runs give the same reward. I also keep a short changelog entry saying why the wording moved.\n\nFor reporting, I never merge pass rates across IDs. I would also separate a typo fix from a semantic change in the policy, but if I cannot tell, I treat it as semantic. The cost is that old and new numbers are not directly comparable, which is the point: they are different tasks.",
          keyPoints: [
            'Tasks are plain directories under version control, changes reviewed as diffs',
            'Content hash of the whole directory goes into the task ID',
            'Any edit triggers the three controls again',
            'Never merge pass rates across different IDs',
          ],
        },
      ],
      takeaway:
        'Write the instruction so a careful reader cannot satisfy it in a way the tests reject, state every graded requirement, and make drift impossible with a content hash in the task ID.',
    },

    // ───────────────────────── 5. Harbor layout ─────────────────────────
    {
      id: 'env-harbor-layout',
      title: 'The Harbor task layout',
      level: 'warmup',
      setup:
        'The interviewer says the team standardises on Harbor, the harness that came with Terminal-Bench 2.0, and wants to know whether you can read a task directory cold.',
      steps: [
        {
          id: 'env-harbor-layout-1',
          kind: 'open',
          interviewer:
            'Walk me through a Harbor task directory. What is each file for, and who reads it?',
          modelAnswer:
            "A Harbor task is a plain directory, which is why it can be reviewed in a pull request and diffed when it changes. The same directory is what the runner executes at scale, so what I test locally is what I run.\n\n`instruction.md` is the prompt the agent sees, and nothing else. `task.toml` carries metadata and policy: difficulty and category, resource limits, timeouts, network policy. `environment/Dockerfile` defines the starting state. `solution/solve.sh` is the oracle, a script that really solves the task, kept next to the tests so I can prove the task is solvable. `tests/test.sh` is the verifier: it runs the checks and writes a reward to a file in the verifier logs directory, `/logs/verifier/reward.txt` in the example I know.\n\nThe agent works in the container, then the harness uploads `tests/` to `/tests` and runs it, so the tests are not sitting in the container while the agent works unless I baked them into the image. The reward is a file (`reward.txt`, or `reward.json` for several labelled metrics; if both exist Harbor prefers the JSON), so the harness never parses my stdout. By default the verifier shares the agent's container; for judge keys or clean-room checks there is a separate verifier environment option. A solution next to the tests is the cheapest quality check in the field. Harbor is young and its schema has versions, so I check the current docs for field names before relying on them.",
          keyPoints: [
            'instruction.md is the prompt, task.toml holds limits and policy',
            'environment/Dockerfile defines the starting state',
            'solution/solve.sh is the oracle; tests/test.sh is the verifier',
            'The verifier writes a reward file; the harness does not parse stdout',
            'Plain directory means reviewable and diffable; local equals scale',
          ],
          code: {
            lang: 'text',
            caption: 'Layout as described in the source PDF.',
            source:
              'my-task/\n  instruction.md             what the agent is told\n  task.toml                  limits, timeouts, network policy\n  environment/Dockerfile     the starting state\n  solution/solve.sh          the oracle: a script that really solves it\n  tests/test.sh              writes /logs/verifier/reward.txt',
          },
        },
        {
          id: 'env-harbor-layout-2',
          kind: 'oneword',
          bridge: 'Good. A quick recall check on the output contract.',
          interviewer:
            'In the layout from the source, the verifier writes its reward to a file in /logs/verifier. What is the file name?',
          accepted: ['reward.txt', '/logs/verifier/reward.txt', 'logs/verifier/reward.txt', 'reward txt'],
          explanation:
            'The reward is a file, /logs/verifier/reward.txt in the example, so the harness never has to parse your stdout. Check the current Harbor documentation if you rely on other reward formats.',
        },
        {
          id: 'env-harbor-layout-3',
          kind: 'code-fill',
          bridge: 'Now write the verifier yourself.',
          interviewer: 'Complete the verifier so it records the exit status and writes the reward file.',
          lang: 'bash',
          template:
            '#!/usr/bin/env bash\nset -u\npython -m pytest -q /tests > /logs/verifier/pytest.log\nrc=___\nif [ "$rc" -eq 0 ]; then echo 1.0 > /logs/verifier/___; else echo 0.0 > /logs/verifier/reward.txt; fi',
          blanks: [['$?'], ['reward.txt']],
          explanation:
            'The exit status of the previous command is $?, captured into rc before anything else runs. The script then writes 1.0 or 0.0 to reward.txt. Note that set -e is not used here: a failing pytest must not abort the script before the reward is written.',
        },
        {
          id: 'env-harbor-layout-4',
          kind: 'mcq',
          bridge: 'Why do you think the format makes the task write its own reward?',
          interviewer:
            'The Harbor design lets each task own its reward logic, instead of the harness parsing test output with a built-in parser. What is the strongest reason?',
          options: [
            {
              text: 'Harness-side parsers are always slower than shell scripts',
              why: 'Speed is not the point. The issue is coupling and expressiveness, not parser performance.',
            },
            {
              text: 'The task can express partial credit, lint, runtime and other criteria, and the harness stays generic',
              why: 'Correct. A reward file lets a task record multi-dimensional results without the harness knowing how each task grades, and it removes dependence on a parser that may misread output.',
            },
            {
              text: 'It removes the need for tests to be deterministic',
              why: 'Determinism is still required. Owning the reward does not make a flaky check stable.',
            },
            {
              text: 'It lets the agent write the reward file directly',
              why: 'The opposite is intended. The verifier runs as its own user so the agent cannot edit the check or its output.',
            },
          ],
          answerIndex: 1,
        },
      ],
      takeaway:
        'A Harbor task is instruction, task.toml, a Dockerfile, an oracle, and a test script that writes a reward file. Because it is just files, it can be reviewed, diffed and run at scale unchanged.',
    },

    // ───────────────────────── 6. Packaging & pinning ─────────────────────────
    {
      id: 'env-image-pinning',
      title: 'Digest-pinned images and task limits',
      level: 'core',
      setup:
        'You are asked to package a task that will run a thousand times across three months. The interviewer wants to hear what you pin, lock and limit.',
      steps: [
        {
          id: 'env-image-pinning-1',
          kind: 'open',
          interviewer:
            'You package a Python task as a container image. What do you pin, what do you set, and what failure does each one prevent?',
          modelAnswer:
            "I want one artifact that starts identically every time, so I pin everything that can drift.\n\nThe base image goes by **digest**, not tag. A tag can be re-pushed and the image changes under you. Dependencies come from a lockfile with hashes, installed at build time and never at run time, so pip cannot resolve differently in three weeks. I set the timezone, locale and Python hash seed so date formatting and ordering cannot break a test in a way I cannot reproduce. I create a non-root user for the agent so it cannot write where the verifier lives.\n\nBeyond the image: a network policy that defaults to closed and allowlists the one or two hosts the task needs; CPU, memory and disk ceilings so one agent cannot starve a hundred; separate agent and verifier timeouts; and a readiness healthcheck so the first turn is not flaky. In task.toml terms, as the source lists them, that is network mode, allowed hosts, resource limits and timeouts.\n\nI start on plain Docker locally. The provider is a scale decision, not a design decision, and the same image goes up unchanged.",
          keyPoints: [
            'Digest, never a tag, for the base image',
            'Lockfile with hashes, installed at build time',
            'Fixed timezone, locale and seed for determinism',
            'Non-root agent user so it cannot edit the verifier',
            'Network default closed with an allowlist; CPU, memory and timeout ceilings',
          ],
          code: {
            lang: 'text',
            caption: 'Dockerfile shape from the source (digest elided).',
            source:
              'FROM python:3.12-slim@sha256:6f9a1c...      # digest, never a tag\nENV TZ=UTC LANG=C.UTF-8 LC_ALL=C.UTF-8 PYTHONHASHSEED=0\nWORKDIR /app\nCOPY requirements.lock .\nRUN pip install --no-cache-dir --require-hashes -r requirements.lock\nCOPY . .\nRUN useradd -m agent && chown -R agent /app\nUSER agent',
          },
        },
        {
          id: 'env-image-pinning-2',
          kind: 'code-bug',
          bridge: 'Good list. Here is a colleague\'s Dockerfile. One line defeats the point of pinning.',
          interviewer: 'Click the line that lets the image change under you between runs.',
          code: {
            lang: 'text',
            caption: 'environment/Dockerfile',
            source:
              'FROM python:3.12-slim\nENV TZ=UTC LANG=C.UTF-8 LC_ALL=C.UTF-8 PYTHONHASHSEED=0\nWORKDIR /app\nCOPY requirements.lock .\nRUN pip install --no-cache-dir --require-hashes -r requirements.lock\nCOPY . .\nRUN useradd -m agent && chown -R agent /app\nUSER agent',
          },
          bugLines: [1],
          explanation:
            'A tag like 3.12-slim is a moving pointer: the registry can re-push it with a new Python patch release or new system packages, and the same Dockerfile will build a different base. Pin by digest (python:3.12-slim@sha256:...). Everything else in the file is doing its job: lockfile with hashes, fixed locale, non-root user.',
          fixedSource:
            'FROM python:3.12-slim@sha256:6f9a1c...\nENV TZ=UTC LANG=C.UTF-8 LC_ALL=C.UTF-8 PYTHONHASHSEED=0\nWORKDIR /app\nCOPY requirements.lock .\nRUN pip install --no-cache-dir --require-hashes -r requirements.lock\nCOPY . .\nRUN useradd -m agent && chown -R agent /app\nUSER agent',
        },
        {
          id: 'env-image-pinning-3',
          kind: 'mcq',
          bridge: 'Yes. Now the network side of the config.',
          interviewer:
            'The source lists task.toml defaults and calls one of them the default that ruins long-lived tasks. Which one is it?',
          options: [
            {
              text: 'A separate verifier timeout',
              why: 'A separate grading budget is a good thing, not a hazard. It keeps grading time apart from the agent budget.',
            },
            {
              text: 'environment.network_mode defaulting to public',
              why: 'Correct. Public network by default means tasks silently depend on live sites that change. Set an allowlist with the one or two hosts the task truly needs.',
            },
            {
              text: 'environment.workdir defaulting to the image default',
              why: 'This is a convenience for retrofitting a working directory without rebuilding the image, not a source of long-lived failures.',
            },
            {
              text: 'verifier.user defaulting to the container default',
              why: 'This default is a real concern for isolation, but the source singles out the network default as the one that ruins long-lived tasks.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'env-image-pinning-4',
          kind: 'code-fill',
          bridge: 'Write the policy.',
          interviewer: 'Complete this task.toml fragment so the network is allowlisted and the verifier has its own budget.',
          lang: 'text',
          template:
            '[environment]\nnetwork_mode = "___"\nallowed_hosts = ["pypi.org"]\nmemory_mb = 2048\n\n[verifier]\n___ = 600\nuser = "verifier"',
          blanks: [['allowlist'], ['timeout_sec']],
          explanation:
            'The Harbor task.toml has network_mode (public, no-network or allowlist, with allowed_hosts) and a verifier timeout_sec of its own, plus an optional user for the verifier. Omitting network_mode means public. Schemas are versioned, so confirm against the current docs. One practical catch: per-phase network overrides need a provider that supports dynamic network policy, and plain Docker does not.',
        },
      ],
      takeaway:
        'Pin by digest, lock dependencies with hashes at build time, fix locale and clock, default the network to closed, and set separate ceilings for agent and verifier.',
    },

    // ───────────────────────── 7. Resets and determinism ─────────────────────────
    {
      id: 'env-resets',
      title: 'Resets and determinism',
      level: 'core',
      setup:
        'The interviewer asks how you guarantee that trial 1,000 behaves like trial 1, in score and in startup speed.',
      steps: [
        {
          id: 'env-resets-1',
          kind: 'open',
          interviewer:
            'What makes an environment sound for RL or evaluation at scale? Focus on resets and determinism, and tell me how you would check it.',
          modelAnswer:
            "Four properties: a reliable reset, deterministic or controlled randomness, isolation between runs, and logs good enough to debug a run after the fact.\n\nFor reset, the cleanest design is a fresh sandbox per trial from the same image, owned by the runner rather than by the task. No shared volumes, no reused containers. Cleanup scripts inside the task are brittle, because they have to remember every side effect.\n\nFor determinism, I fix timezone, locale and hash seeds, I seed any randomness the task needs, and I forbid checks that depend on today's date, the network or wall-clock timing. For anything random in the fixture generator, the seed is part of the task definition.\n\nHow I check: run the oracle twice on fresh sandboxes and compare rewards exactly. Run the same agent trace twice if I can. And run two trials back-to-back on the same runner and check that trial two cannot see trial one's files.\n\nFor speed, a snapshot or warm pool means the thousandth sandbox starts as fast as the first. That matters because a slow start eats the agent's time budget in some harnesses and makes the fleet expensive.",
          keyPoints: [
            'Fresh sandbox per trial from the same image, owned by the runner',
            'Fixed timezone, locale and seeds; no date, network or timing checks',
            'Isolation: no shared volumes or reused containers',
            'Verify by running the oracle twice and comparing the reward exactly',
            'Snapshots or warm pools for startup speed',
          ],
        },
        {
          id: 'env-resets-2',
          kind: 'mcq',
          bridge: 'Good. Which of these is a determinism leak?',
          interviewer: 'Which of these test designs is most likely to break determinism?',
          options: [
            {
              text: 'Comparing a parsed JSON report to an expected dictionary',
              why: 'Comparing parsed values to an expected structure is stable, as long as the expected values do not depend on the environment.',
            },
            {
              text: 'Asserting that a generated file contains today\'s date',
              why: 'Correct. The result depends on the clock, so the same solution can pass at 23:59 and fail at 00:01, or fail in another timezone. Take the date from an input fixture instead.',
            },
            {
              text: 'Running pytest with a fixed random seed',
              why: 'A fixed seed is a determinism measure, not a leak.',
            },
            {
              text: 'Checking a file hash against a value recorded from the oracle output',
              why: 'This is deterministic when the oracle output is deterministic. It can be brittle for other reasons, but it does not depend on the clock.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'env-resets-3',
          kind: 'code-bug',
          bridge: 'Show me you can spot it in code.',
          interviewer: 'Click the line that makes this verifier non-deterministic.',
          code: {
            lang: 'python',
            source:
              "import json, datetime\n\ndef test_report():\n    rows = json.load(open('/app/out/report.json'))\n    assert rows['generated'] == datetime.date.today().isoformat()\n    assert rows['total'] == 42",
          },
          bugLines: [5],
          explanation:
            'The check compares to the current date, so the same correct output passes or fails depending on when the verifier runs, and a run that crosses midnight fails. Provide the date as an input in the task fixture and assert against that fixed value, or do not check it at all if it is not part of the specification.',
          fixedSource:
            "import json\n\ndef test_report():\n    rows = json.load(open('/app/out/report.json'))\n    assert rows['generated'] == '2026-01-15'\n    assert rows['total'] == 42",
        },
        {
          id: 'env-resets-4',
          kind: 'open',
          bridge: 'And startup. A thousand trials at an hour each of setup is not a plan.',
          interviewer:
            'How do you make sure the thousandth sandbox starts as fast as the first, and how do you avoid a flaky first turn?',
          modelAnswer:
            "I move setup out of the trial and into the artifact. Dependencies are installed at image build time, so a trial never runs pip or apt. I keep the image layers ordered so the heavy, stable layers cache. Then I let the provider capture state: a snapshot of the sandbox means new sandboxes resume from that capture instead of re-running setup. The source describes Daytona's distinction between cold snapshots, filesystem only, and hot ones with memory too, and warm pools of pre-created running sandboxes that a matching create request claims instantly. I would treat those as provider features to evaluate, not assume.\n\nFor the flaky first turn, I add a healthcheck so the agent only starts when the environment is actually ready, instead of racing a service that is still booting. That removes a class of failures where the first command fails for reasons unrelated to the agent.\n\nI measure it: p50 and p99 time to first agent command, and the failure rate of the first tool call across a thousand trials. If the p99 is ten times the median, the pool is too small or the image too heavy. Also, per-command latency inside the sandbox matters, because the agent's turn budget is spent on it.",
          keyPoints: [
            'Install dependencies at build time, never in the trial',
            'Snapshots and warm pools, evaluated per provider',
            'Healthcheck for readiness before the agent starts',
            'Measure start latency percentiles and first-call failure rate',
          ],
        },
      ],
      takeaway:
        'Soundness means fresh state per trial, controlled randomness, isolation and fast, ready starts. Prove it by running the oracle twice and comparing rewards exactly.',
    },

    // ───────────────────────── 8. Oracle and controls ─────────────────────────
    {
      id: 'env-oracle-controls',
      title: 'Oracle solutions and the three controls',
      level: 'core',
      setup:
        'The interviewer asks what you run before any model sees a task, and what an oracle solution is really for.',
      steps: [
        {
          id: 'env-oracle-controls-1',
          kind: 'open',
          interviewer:
            'What are the checks you run on a new task before any model touches it, and what does each one catch?',
          modelAnswer:
            "Three checks. They cost a few minutes of CI and they are the difference between a benchmark and a pile of scripts. I write them on day one, because retrofitting them to twenty tasks is a week of pain.\n\nFirst, the **negative control**. On the pristine image, with no solution applied, the tests must fail. If they pass, the tests are not testing the task.\n\nSecond, the **positive control**. Apply the oracle solution, run the same tests, and the reward must be 1.0. This proves the task is solvable and the tests agree with a real solution.\n\nThird, **determinism**. Run both again and the rewards must be identical. A test that reads the clock, the network or a random seed fails here.\n\nI run them in CI on every change to the task directory. I would not trust a task because it is from a respected benchmark. Audits of public benchmarks have repeatedly found tasks whose reference solutions fail their own tests or whose tests accept wrong answers, so I assume mine has the same bug until the positive control says otherwise.",
          keyPoints: [
            'Negative control: pristine image must fail',
            'Positive control: oracle must reach reward 1.0',
            'Determinism: repeat runs give identical rewards',
            'Run in CI on every change to the task directory',
            'Does not trust a task just because the benchmark is reputable',
          ],
          code: {
            lang: 'bash',
            caption: 'Sketch of the controls using plain docker; not Harbor\'s own CLI.',
            source:
              '#!/usr/bin/env bash\nset -u\nrun_trial() {\n  docker run --rm -v "$PWD/solution:/solution:ro" -v "$PWD/tests:/app/tests:ro" mytask \\\n    bash -c "mkdir -p /logs/verifier; $1; bash /app/tests/test.sh >/dev/null 2>&1; cat /logs/verifier/reward.txt"\n}\nneg=$(run_trial "true")\npos1=$(run_trial "bash /solution/solve.sh")\npos2=$(run_trial "bash /solution/solve.sh")\n[ "$neg" = "0.0" ] || { echo "negative control failed: $neg"; exit 1; }\n[ "$pos1" = "1.0" ] && [ "$pos1" = "$pos2" ] || { echo "positive/determinism failed: $pos1 $pos2"; exit 1; }',
          },
        },
        {
          id: 'env-oracle-controls-2',
          kind: 'oneword',
          bridge: 'Right. Name the first check.',
          interviewer:
            'On the pristine image, with nothing applied, the tests must fail. What is this check called? Two words.',
          accepted: ['negative control', 'negative-control', 'negative'],
          explanation:
            'The negative control confirms the tests actually depend on the task being done. If the tests pass on the untouched image, they verify nothing.',
        },
        {
          id: 'env-oracle-controls-3',
          kind: 'mcq',
          bridge: 'On trusting public tasks, which conclusion is right?',
          interviewer:
            'The guide cites a census (attributed to Evan Kim, September 2026; I have not verified it) in which several reference solutions in a well-maintained benchmark still failed their own tests after a repair pass. Treat it as plausible rather than established. What should you conclude for your own tasks?',
          options: [
            {
              text: 'Reference solutions are unreliable, so skip the oracle entirely',
              why: 'The finding argues the opposite. A solution next to the tests is the cheapest quality check, and it must actually pass them.',
            },
            {
              text: 'Run the positive control in CI for every task, even when the benchmark is maintained by careful people',
              why: 'Correct. Assume your tasks have the same bug. The control is cheap and catches an oracle that does not pass its own tests.',
            },
            {
              text: 'Only the first version of a task needs the oracle check',
              why: 'Edits to the instruction, image or tests can break the oracle later, so the check must run on every change.',
            },
            {
              text: 'The negative control makes the positive control unnecessary',
              why: 'They test different things. A task can fail on the pristine image and still be unsolvable.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'env-oracle-controls-4',
          kind: 'open',
          bridge: 'One more angle on the oracle itself.',
          interviewer:
            'What is the oracle solution for, and what are its limits? Can an oracle pass while the task is still bad?',
          modelAnswer:
            "The oracle is a script that really solves the task. It proves three things: the task is solvable inside the stated limits, the tests accept a correct solution, and the environment contains what a solver needs. It is also documentation, because a reviewer can read how the task is meant to be done.\n\nIts limits are real. It proves one valid path exists, not that every valid path is accepted. A task can pass the oracle and still reject a legitimate alternative approach, so I try two or three alternative solutions by hand, or review the tests for outcome versus method. An oracle can also pass while the tests are too weak: if the tests only check that a file exists, a trivial solution passes too. That is why I add the negative control and, later, an exploit suite for the verifier.\n\nIt must never be reachable by the agent. The solution directory is not shipped into the agent's environment, and I check the image for stray copies. Finally, I would run the oracle in the same conditions as an agent: same user permissions, same network policy, same time limit, because an oracle that needs root or internet that the agent lacks proves the wrong thing.",
          keyPoints: [
            'Proves solvability and that tests accept a correct solution',
            'Proves only one valid path; test alternative solutions',
            'Weak tests can pass the oracle and a trivial solution',
            'Must not be reachable by the agent',
            'Run under the same permissions, network and time limit as the agent',
          ],
        },
      ],
      takeaway:
        'Negative control, positive control and determinism are the cheapest quality gate you have. The oracle proves one valid path exists, nothing more, and it must stay out of the agent\'s reach.',
    },

    // ───────────────────────── 9. Debug: 0% pass rate ─────────────────────────
    {
      id: 'env-debug-zero-pass',
      title: 'Debug: a task with a 0% pass rate',
      level: 'core',
      setup:
        'Twenty rollouts of a strong model on a new terminal task: zero passes. The lead wants to know whether the task is hard or broken. You have the traces and the verifier log.',
      steps: [
        {
          id: 'env-debug-zero-pass-1',
          kind: 'open',
          interviewer:
            "Twenty rollouts, zero passes. Here is one verifier log and the agent's last message. What is your first move, and what do you check next?",
          modelAnswer:
            "My first move is not to declare the task hard. A 0% pass rate has two explanations: the task is beyond the model, or the task is broken. I distinguish them with evidence in a fixed order.\n\nFirst, run the **positive control**: apply the oracle on a fresh sandbox and run the verifier. If the oracle fails, the task is unsolvable and I am done. Second, read the verifier log. Here it says FileNotFoundError for /app/out/report.json, while the agent's last message says it wrote /app/output/report.json. The agent did sensible work and the check looked somewhere else.\n\nThird, read the instruction and ask whether /app/out/report.json is stated or inferable. It says 'write the report to the output directory', so the path is a hidden requirement. Because all twenty failures show the same assertion, that points at systematic cause, not at model variance.\n\nFinally, a fairness check: could a competent engineer satisfy this instruction and still fail the check? Yes. So this is a spec bug. I fix the instruction, bump the task ID, and re-run before drawing any capability conclusion.",
          keyPoints: [
            'Distinguishes hard from broken before concluding anything',
            'Runs the oracle positive control first',
            'Reads the verifier log and compares to the agent trace',
            'Identical failure across runs points to a systematic cause',
            'Asks whether a competent engineer could satisfy the text and still fail',
          ],
          code: {
            lang: 'text',
            caption: 'Evidence from one of the twenty runs.',
            source:
              'instruction.md : Save the summary report in the output directory.\n\nagent (last msg): Wrote the summary to /app/output/report.json (120 rows).\n\n/logs/verifier/pytest.log:\n  FAILED tests/test_report.py::test_report_written\n  FileNotFoundError: [Errno 2] No such file or directory: /app/out/report.json\n  1 failed in 0.04s\n\n/logs/verifier/reward.txt: 0.0',
          },
        },
        {
          id: 'env-debug-zero-pass-2',
          kind: 'mcq',
          bridge: 'You ran the oracle and it passes. All twenty runs show the same assertion. Which hypothesis do you rank first?',
          interviewer:
            'The oracle passes with reward 1.0. In all twenty traces the agent does sensible work and the verifier fails on the same missing path. What is the most likely root cause?',
          options: [
            {
              text: 'The model is too weak for this task',
              why: 'The agent produced a plausible result and the failure is at a path that was never specified. Identical failure across runs is not a capability signature.',
            },
            {
              text: 'A mismatch between the instruction and the test: a hidden requirement',
              why: 'Correct. The oracle knows the path the tests want; the instruction never states it. Every reasonable agent picks a different location.',
            },
            {
              text: 'Flaky infrastructure causing random failures',
              why: 'Infrastructure flakiness shows up as varied errors, not the same assertion twenty times.',
            },
            {
              text: 'The reward file is being written in the wrong format',
              why: 'The log shows a real test failure and a reward of 0.0. That is a faithful report of a failed check, not a format problem.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'env-debug-zero-pass-3',
          kind: 'code-bug',
          bridge: 'Then show me which line in the test encodes the hidden requirement.',
          interviewer: 'Click the line that depends on something the instruction never says.',
          code: {
            lang: 'python',
            source:
              "# instruction.md: Save the summary report in the output directory.\nimport json, pathlib\n\ndef test_report_written():\n    p = pathlib.Path('/app/out/report.json')\n    assert p.exists()\n    assert json.loads(p.read_text())['rows'] == 120",
          },
          bugLines: [5],
          explanation:
            "The test hardcodes /app/out/report.json, but the instruction only says 'the output directory'. The path and file name are a hidden requirement, so a correct solution can be rejected. Either name the exact path and schema in the instruction, or make the test accept the documented location only after the instruction states it.",
          fixedSource:
            "# instruction.md: Write the summary report to /app/out/report.json with a 'rows' count.\nimport json, pathlib\n\ndef test_report_written():\n    p = pathlib.Path('/app/out/report.json')\n    assert p.exists()\n    assert json.loads(p.read_text())['rows'] == 120",
        },
        {
          id: 'env-debug-zero-pass-4',
          kind: 'open',
          bridge: 'Fine. Fix it, and keep it from happening to the next twenty tasks.',
          interviewer:
            'How do you fix this task and prevent the same class of bug across a whole suite?',
          modelAnswer:
            "For this task: rewrite the instruction to state the path, format and the fields that are checked, without handing over the test file. Because the directory changed, the content hash and therefore the task ID changes, and I do not carry over the old 0% as the new task's history. Then I re-run the controls and a small batch of agent trials.\n\nFor the class of bug, I add process rather than vigilance. One: a **fairness review** before any model run, where a second person reads only the instruction and writes down what they would produce, then compares to what the tests check. Two: a cheap automated pass, such as an LLM-assisted review that lists every path, filename and constant in the tests and asks whether each appears in the instruction. That flags candidates for a human. Three: a **blind solve**, where someone who did not write the task solves it from the instruction alone.\n\nI would also look at the pass-rate distribution across the suite. A cluster at exactly 0% is a flag for review, and it is worth checking the oracle and the verifier log first. I would measure after the fix, since the new pass rate is the real calibration signal.",
          keyPoints: [
            'State path, format and checked fields in the instruction',
            'New content hash means a new task ID and a fresh history',
            'Fairness review where a second person reads only the instruction',
            'Blind solve by someone who did not write the task',
            'Treat a cluster at 0% as a review flag across the suite',
          ],
        },
      ],
      takeaway:
        'A 0% pass rate is a question, not an answer: run the oracle, read the verifier log against the trace, and look for a hidden requirement before concluding the model cannot do it.',
    },

    // ───────────────────────── 10. Debug: suspicious 100% ─────────────────────────
    {
      id: 'env-debug-leak',
      title: 'Debug: a suspicious pass rate and a leak',
      level: 'deep',
      setup:
        'A new coding task shows 50 of 50 passes across three different models, each in about twenty seconds. That is too good. You open a trajectory.',
      steps: [
        {
          id: 'env-debug-leak-1',
          kind: 'open',
          interviewer:
            'Fifty out of fifty, three different models, tiny runtimes. Here is one trajectory. What is your first move, and what is your hypothesis?',
          modelAnswer:
            "A 100% pass rate with 20-second runs says the task is either trivial or leaking. My first move is to read the trajectories rather than the score, and to compare the tool calls across runs.\n\nIn this one the agent does not read the failing code at all. It runs git log with patches across all branches, finds the upstream fix commit, and checks out the fixed file. All three models do the same. That is a retrieval of the answer, not a derivation of it.\n\nMy hypothesis is a **leak**: the answer sits inside the environment, here in git history. In my experience this is one of the most common leak surfaces, with siblings including a git remote, a fixture, a README, or a test file the agent can read.\n\nTo confirm, I check what is reachable. I list refs and the object database in a fresh sandbox, grep the image for the fix, and look at network access. Then I run a negative control with history removed and see whether the pass rate drops. If it falls sharply, the 100% was measuring retrieval, not repair.",
          keyPoints: [
            'Reads trajectories, not just the score',
            'Notices all models take the same shortcut in three or four calls',
            'Hypothesis: the answer is reachable in the environment',
            'Lists the leak surfaces: git history, remote, fixtures, README, readable tests',
            'Confirms by removing the surface and watching the pass rate',
          ],
          code: {
            lang: 'text',
            caption: 'One trajectory row, abridged. Same pattern in every run.',
            source:
              '{"task": "repo-x/issue-1423", "model": "model-a", "seconds": 19,\n "tool_calls": [\n  {"name": "bash", "args": {"cmd": "git log --all --oneline -n 20"}, "exit": 0},\n  {"name": "bash", "args": {"cmd": "git checkout 4e1f0aa -- src/parser.py"}, "exit": 0},\n  {"name": "bash", "args": {"cmd": "pytest -q"}, "result": "41 passed", "exit": 0}],\n "outcome": "pass"}',
          },
        },
        {
          id: 'env-debug-leak-2',
          kind: 'mcq',
          bridge: 'Agreed. Which evidence best separates a leak from an easy task?',
          interviewer: 'Which observation most directly supports the leak hypothesis rather than an easy task?',
          options: [
            {
              text: 'The pass rate is high for all three models',
              why: 'An easy task also produces a high pass rate. The rate alone cannot separate the two explanations.',
            },
            {
              text: 'The tests are deterministic',
              why: 'Deterministic tests are good, but they say nothing about whether the answer was derived or retrieved.',
            },
            {
              text: 'In every run the agent fetches the same commit from history and never edits the code itself',
              why: 'Correct. A solver that never reads the bug and copies a fix from an upstream ref is retrieving, not solving. The trajectory shows the mechanism directly.',
            },
            {
              text: 'The task has a time budget of fifteen minutes',
              why: 'A time budget is part of good specification and is unrelated to whether an answer is reachable.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'env-debug-leak-3',
          kind: 'code-fill',
          bridge: 'Close it. Build the repo state so the future is not in the object database.',
          interviewer: 'Complete the Dockerfile lines that give the agent the base commit without any history.',
          lang: 'text',
          template:
            'COPY repo-at-base/ /app/\nRUN rm -rf /app/___ \\\n && cd /app && git init -q && git add -A \\\n && git -c user.name=task -c user.email=task@example.com ___ -qm base',
          blanks: [['.git'], ['commit']],
          explanation:
            'Delete the copied .git directory so no upstream commits, refs or remotes survive, then initialise a fresh repo with a single commit so tools that expect git still work. Also check packed objects, other branches, and any pip or build caches that contain the patched code.',
        },
        {
          id: 'env-debug-leak-4',
          kind: 'open',
          bridge: 'History is one surface. What else do you check, and how do you report the pass rate?',
          interviewer:
            'After you close git history, what other leak surfaces do you check, how do you prevent the next leak, and what do you do with the old 50/50?',
          modelAnswer:
            "I sweep the surfaces defensively. Is there a git remote or a way to reach one? Is there network access to the public repository or the merged PR? Does a README, fixture, changelog or cache in the image contain the fix? Can the agent read the tests or the oracle directory? I check the image from the agent's point of view, as the agent's user, with the network policy the task actually uses.\n\nTo prevent the next one, I write an **exploit suite**: a set of known shortcut categories that must fail against the verifier, and I use a hacker-and-fixer loop where one agent tries to pass without solving, a fixer patches the verifier, and a solver confirms a legitimate solution still passes so the fixer does not over-tighten. Public write-ups have reported that sealing git history and restricting internet access lowered some models' scores on SWE-bench-style tasks; I have not verified the numbers, but the direction is what I would expect.\n\nThe old 50/50 is not a score for the new task. The directory changed, so the task ID changed. I report the old number as a record of a leaky version, and I measure the new pass rate fresh. A good outcome might be a lower, spread-out rate, which is more useful.",
          keyPoints: [
            'Sweeps remote, network, README, fixtures, caches, readable tests and oracle',
            'Checks from the agent\'s user and network policy',
            'Exploit suite plus hacker-fixer-solver loop',
            'Treats published audit numbers as reported, not as established fact',
            'New directory means new task ID; remeasure the pass rate',
          ],
        },
      ],
      takeaway:
        'A suspiciously perfect pass rate is a prompt to read trajectories. Remove the leak at the source, sweep the other surfaces, and re-baseline under a new task ID.',
    },

    // ───────────────────────── 11. Debug: state carry-over ─────────────────────────
    {
      id: 'env-debug-reset',
      title: 'Debug: trial two passes because trial one ran',
      level: 'deep',
      setup:
        'A task scores 0 on the first trial and 1.0 on every trial after it when you run ten in a row on one machine. On a fresh machine, trial one fails again.',
      steps: [
        {
          id: 'env-debug-reset-1',
          kind: 'open',
          interviewer:
            'First trial fails, trials two to ten pass, and a fresh machine reproduces the first-trial failure. What is going on, and how do you narrow it down?',
          modelAnswer:
            "The pattern points to state carrying over between trials, so there is no real reset. A fresh machine behaves like trial one, which means the starting state is the failing one, and something trial one does makes later trials pass. The dangerous part is that the pass rate is measuring leftover state, not the agent.\n\nTo narrow it, I snapshot the filesystem of the sandbox before and after trial one and diff them: new files, changed config, a built artifact, a package cache, a database row, a process still listening on a port. Then I run trial two on a fresh container from the image, and trial two on a container dirtied only by the suspect file. If a single leftover file flips the result, that is the leak.\n\nTypical roots: the runner execs every trial inside one long-lived container, the verifier checks a marker that an earlier trial created, or a shared volume is mounted.\n\nThe fix is at the runner, not the task: a fresh sandbox per trial from the same image, with no shared writable volumes. I then verify by running the oracle ten times on separate sandboxes and checking the first trial and the tenth give identical rewards.",
          keyPoints: [
            'Recognises carry-over state: the score measures leftovers',
            'Diffs the filesystem and processes before and after trial one',
            'Bisects by dirtying a fresh container with one suspect artifact',
            'Typical roots: reused container, shared volume, marker file',
            'Fix at the runner and verify by repeating the oracle',
          ],
          code: {
            lang: 'text',
            caption: 'Results from ten serial trials, same container.',
            source:
              'trial  reward  seconds  note\n1      0.0     212      verifier: FAILED test_migration_applied\n2      1.0     14       agent made no changes\n3      1.0     13       agent made no changes\n...\n10     1.0     13       agent made no changes\nfresh container, trial 1 again -> 0.0',
          },
        },
        {
          id: 'env-debug-reset-2',
          kind: 'code-bug',
          bridge: 'Good, and the "no changes" detail is the giveaway. Here is the runner script.',
          interviewer: 'Click the line that breaks the reset guarantee.',
          code: {
            lang: 'bash',
            caption: 'run_trials.sh',
            source:
              '#!/usr/bin/env bash\n# sbx was created once: docker run -d --name sbx mytask sleep infinity\nfor i in $(seq 1 10); do\n  docker exec sbx bash -c "run_agent && bash /app/tests/test.sh"\ndone',
          },
          bugLines: [4],
          explanation:
            'Every trial execs into the same long-lived container, so files and state from trial one are still there for trial two. The reset belongs to the runner: start a fresh sandbox per trial from the same image, for example docker run --rm for each trial, and discard it afterwards.',
          fixedSource:
            '#!/usr/bin/env bash\nfor i in $(seq 1 10); do\n  docker run --rm mytask bash -c "run_agent && bash /app/tests/test.sh"\ndone',
        },
        {
          id: 'env-debug-reset-3',
          kind: 'mcq',
          bridge: 'Someone proposes patching this inside the task instead. Which prevention is right?',
          interviewer: 'Which is the most robust way to prevent state carry-over?',
          options: [
            {
              text: 'Add a cleanup step at the end of each task that deletes known side effects',
              why: 'Cleanup scripts must remember every side effect and fail silently when a trial crashes. They are brittle compared with a fresh sandbox.',
            },
            {
              text: 'Run every trial in a fresh sandbox created from the same image',
              why: 'Correct. A disposable sandbox gives a reset by construction, with no list of side effects to maintain. The runner owns it, not the task.',
            },
            {
              text: 'Randomise the order of trials',
              why: 'Reordering hides the symptom at best. The state still leaks between trials.',
            },
            {
              text: 'Increase the verifier timeout',
              why: 'Timeouts have nothing to do with leftover state.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'env-debug-reset-4',
          kind: 'oneword',
          bridge: 'Last check on vocabulary.',
          interviewer:
            'Of a task\'s four parts (starting state, instruction, definition of done, and one more), which one lives in the runner rather than in the task directory?',
          accepted: ['reset', 'the reset', 'resets', 'resetting'],
          explanation:
            'The source lists starting state, instruction and done as task files, and reset as a fresh sandbox per trial from the same image, owned by the runner. If reset lives only in someone\'s head, the numbers are noise.',
        },
      ],
      takeaway:
        'Passes that appear only after a first run are state leaking between trials. A disposable sandbox from the same image, owned by the runner, is the reset.',
    },

    // ───────────────────────── 12. SWE-style tasks ─────────────────────────
    {
      id: 'env-swe-tasks',
      title: 'SWE-style tasks: FAIL_TO_PASS and PASS_TO_PASS',
      level: 'core',
      setup:
        'The interviewer asks you to turn real fixed bugs from an open-source repository into tasks, and wants the grader logic spelled out.',
      steps: [
        {
          id: 'env-swe-tasks-1',
          kind: 'open',
          interviewer:
            'You have a merged pull request that fixes a bug. How do you turn it into a SWE-style task, and what are FAIL_TO_PASS and PASS_TO_PASS?',
          modelAnswer:
            "A SWE-style task is a repository at a specific commit, an issue description and tests. The grader runs the tests on the agent's final patch.\n\n**FAIL_TO_PASS** are tests that fail before the fix and must pass after. They prove the bug is fixed. **PASS_TO_PASS** are tests that pass before and must keep passing. They prove nothing else broke. A resolution needs both: all F2P and all P2P pass.\n\nTo build it: check out the parent of the fix commit as the base, apply the PR's test changes to create the tests, build a reproducible Docker image with pinned dependencies and a correct run command, and write an issue statement a competent engineer could act on, improving it where the original is vague.\n\nThen I validate. I run the tests on the base to confirm F2P fails and P2P passes, run them with the real fix to confirm all pass, and repeat each run about ten times to discard flaky tests. I strip git history so the answer is not reachable, since the fix is a merged PR and exists in the repo's future. Finally I have someone solve it blind from the issue text to confirm it is solvable.",
          keyPoints: [
            'F2P fail before and pass after; P2P pass before and keep passing',
            'Resolved means all F2P and all P2P pass',
            'Pinned Docker image from the base commit and correct run command',
            'Repeat runs to discard flaky tests',
            'Remove history leakage and have a blind solver check solvability',
          ],
        },
        {
          id: 'env-swe-tasks-2',
          kind: 'code-fill',
          bridge: 'Good. Write the resolution check.',
          interviewer: 'Complete the grader so a task is resolved only when both lists pass.',
          lang: 'python',
          template:
            "def resolved(after: dict[str, str], f2p: list[str], p2p: list[str]) -> bool:\n    return all(after.get(t) == 'PASSED' for t in f2p + ___)",
          blanks: [['p2p']],
          explanation:
            "Concatenating the two lists (f2p first, then p2p) means every FAIL_TO_PASS and every PASS_TO_PASS test must report PASSED. Using after.get(t) rather than after[t] treats a test that did not run (missing from the results) as not passed, instead of raising KeyError or silently skipping it.",
        },
        {
          id: 'env-swe-tasks-3',
          kind: 'mcq',
          bridge: 'Now a question about the benchmark ecosystem.',
          interviewer:
            'The guide reports that OpenAI said in early 2026 it would stop reporting SWE-bench Verified scores (verify the date and wording before quoting it). What reasons does the guide give?',
          options: [
            {
              text: 'The benchmark was too easy for any model to fail',
              why: 'That is not the reason the guide gives. The cited reasons were contamination and test problems.',
            },
            {
              text: 'Contamination from open-source repos in training data, and flawed or mismatched tests found in audits of hard problems',
              why: 'Correct, as the guide reports it. It is a live example of benchmark decay, and the guide notes the recommendation to use SWE-bench Pro, built with copyleft and private code to resist contamination.',
            },
            {
              text: 'The benchmark could not be run in Docker',
              why: 'SWE-bench environments are built as containers. Packaging was not the stated problem.',
            },
            {
              text: 'The tests were replaced by an LLM judge',
              why: 'SWE-style grading uses the repository\'s own tests, not a judge. The criticism was about tests being flawed, not replaced.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'env-swe-tasks-4',
          kind: 'code-bug',
          bridge: 'Last one. A teammate wrote this grader and the negative control is passing on the untouched repo.',
          interviewer: 'Click the line that lets an unmodified repository get credit.',
          code: {
            lang: 'python',
            source:
              "def resolved(after, f2p, p2p):\n    fixed = all(after.get(t) == 'PASSED' for t in f2p)\n    kept = all(after.get(t) == 'PASSED' for t in p2p)\n    return fixed or kept",
          },
          bugLines: [4],
          explanation:
            'With or, the PASS_TO_PASS tests alone are enough. On the pristine repo all P2P tests already pass, so an agent that changes nothing is marked resolved. The condition must be and: fix the bug and break nothing.',
          fixedSource:
            "def resolved(after, f2p, p2p):\n    fixed = all(after.get(t) == 'PASSED' for t in f2p)\n    kept = all(after.get(t) == 'PASSED' for t in p2p)\n    return fixed and kept",
        },
      ],
      takeaway:
        'FAIL_TO_PASS proves the fix, PASS_TO_PASS proves nothing else broke, and both must pass. Validate with repeated runs, strip history, and let a blind solver confirm the task is solvable.',
    },

    // ───────────────────────── 13. Hard but fair ─────────────────────────
    {
      id: 'env-hard-fair',
      title: 'Writing hard but fair tasks',
      level: 'deep',
      setup:
        'The interviewer asks how you decide whether a hard task is hard for the right reason, and gives you a pass-rate result to interpret.',
      steps: [
        {
          id: 'env-hard-fair-1',
          kind: 'open',
          interviewer:
            'How do you write a terminal task that is hard enough to fail frontier models but still fair?',
          modelAnswer:
            "I start from a real workflow, something an engineer would actually do: fix a build, configure a legacy system, recover a broken service. I make the instruction precise but not step-by-step, because giving the steps removes the thing I want to measure. I test the outcome rather than the method, so valid alternative paths pass.\n\nI avoid time-dependent and network-dependent checks, and I make the failure messages deterministic so I can debug a run after the fact.\n\nThen I run the task against strong models and iterate until they fail for a legitimate reason. 'Legitimate' is the key phrase, so I read the traces. If the model failed because it misread an ambiguous sentence, I fix the instruction. If it failed because the tests reject a valid approach, I fix the tests. Only if it failed at the actual capability do I keep the difficulty.\n\nFinally, a fairness review by someone else: could a competent engineer satisfy this instruction and pass the check, is a valid answer wrongly marked incorrect, and is the reference solution itself correct? Hardness is a property I earn through that process, not by hiding requirements.",
          keyPoints: [
            'Real workflows, precise but not step-by-step instruction',
            'Tests check outcomes so alternative valid paths pass',
            'No time- or network-dependent checks; deterministic failure messages',
            'Iterates against strong models, reading traces for the legitimate failure reason',
            'Independent fairness review of instruction, tests and reference',
          ],
        },
        {
          id: 'env-hard-fair-2',
          kind: 'mcq',
          bridge: 'Make the call on a trace.',
          interviewer:
            'A strong model fails your task. Which of these failures should you KEEP as evidence the task is legitimately hard?',
          options: [
            {
              text: 'The model wrote the output to a path the instruction never named, and the test rejected it',
              why: 'That is a hidden requirement. Fix the instruction, since a competent engineer could do exactly the same.',
            },
            {
              text: 'The model produced a correct alternative fix, and the test only accepts the reference approach',
              why: 'The tests check method rather than outcome, so a valid answer is marked wrong. Fix the tests.',
            },
            {
              text: 'The model diagnosed the wrong root cause after reading the logs, then applied a patch that fails the outcome test',
              why: 'Correct. The instruction was fair, the check was outcome-based, and the model failed at the intended capability. That is a legitimate failure.',
            },
            {
              text: 'The model timed out because the verifier hit a network call that no longer resolves',
              why: 'A dead external dependency is a broken task, not a hard one. Vendor the fixture.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'env-hard-fair-3',
          kind: 'oneword',
          bridge: 'At the other end of the lifecycle.',
          interviewer:
            'A task that every current model passes measures nothing. The source suggests a stated rule, such as three consecutive frontier models passing it, and then what do you do with the task, instead of deleting it? One word.',
          accepted: ['retire', 'retire it', 'retired', 'retirement'],
          explanation:
            'The source recommends retiring the task: keep it in the repository with its history intact and apply a stated rule. Quietly deleting tasks that got easy is how a leaderboard\'s numbers stop being comparable across years.',
        },
        {
          id: 'env-hard-fair-4',
          kind: 'open',
          bridge: 'Back to the pass rate. This one needs a bit of arithmetic.',
          interviewer:
            'Your task scores 0 passes out of 8 attempts. Does that show the task is very hard? What would you do?',
          modelAnswer:
            "Not by itself. Suppose the true pass probability were 10%, which is a perfectly useful task. The chance of seeing zero passes in 8 attempts is 0.9 to the power 8, which is about 0.43. So 43% of the time a 10% task looks like a 0% task at that sample size. Eight attempts cannot tell a hard task from a broken one.\n\nWith 50 attempts, the same 10% task gives 0.9 to the power 50, about 0.005, so zero out of 50 is strong evidence the rate is well below 10%. That is why the cost gate asks whether one attempt is cheap enough to repeat fifty times.\n\nBut even then, the rate does not tell me why. So the order is: positive control with the oracle, read several failing traces and the verifier log, run the fairness review, and only then sample more attempts. If the oracle passes and the failures are legitimate, a low rate is informative for evaluation, though for training a 0% task yields no gradient and I would build an easier sibling.",
          keyPoints: [
            'Zero of 8 at a 10% true rate happens about 43% of the time (0.9^8)',
            'Zero of 50 at 10% is about 0.5%, so more attempts discriminate',
            'The rate cannot explain why; read traces and run the oracle',
            'Zero pass rate gives no training signal',
          ],
        },
      ],
      takeaway:
        'Hard-but-fair is earned by reading failing traces and fixing instruction or tests until the remaining failures are about the capability. Small samples cannot separate hard from broken.',
    },

    // ───────────────────────── 14. Expert-task workflow ─────────────────────────
    {
      id: 'env-expert-authoring',
      title: 'Expert task authoring workflow',
      level: 'deep',
      setup:
        'The interviewer runs an expert-data team and wants to know how you would organise authors and reviewers to produce professional-grade tasks, including ones with no unit test.',
      steps: [
        {
          id: 'env-expert-authoring-1',
          kind: 'open',
          interviewer:
            'Describe a workflow for producing expert-level tasks that a reviewer can trust, from first prompt to accepted task.',
          modelAnswer:
            "I would use the workflow the guide describes from GDPval and similar vendor postings. An expert writes a realistic prompt as a colleague would send it, with the messy context real work has. The same expert produces the finished deliverable themselves and documents the reasoning path. Then they write the rubric. A reviewer checks the prompt. A second reviewer checks the rubric. Disagreements go to a senior adjudicator.\n\nThe pattern I would add from terminal-task authoring manuals is to define the evaluation before the instruction: list observables, tolerances, invariants, forbidden shortcuts and at least three plausible incorrect solutions. That way I do not discover at the end that correctness was subjective.\n\nI test drafts against strong models and iterate until the model fails for a legitimate reason.\n\nQuality controls matter as much as authoring: duplicate detection, checks for authors using LLMs to write tasks, inter-reviewer agreement, spot audits and calibration sessions. Finding experts is the easy part; managing them and controlling quality is the hard part. I would say that as a reported view from interviews, not as a law.",
          keyPoints: [
            'Realistic prompt, finished deliverable, reasoning path, rubric',
            'Separate reviewers for prompt and rubric, with an adjudicator',
            'Define evaluation before instruction: observables, tolerances, invariants, forbidden shortcuts',
            'Iterate against strong models until the failure is legitimate',
            'Quality controls: duplicates, LLM-use checks, agreement, audits',
          ],
        },
        {
          id: 'env-expert-authoring-2',
          kind: 'mcq',
          bridge: 'Say more about that authoring step with the incorrect solutions.',
          interviewer:
            'The authoring manual asks for at least three plausible incorrect solutions up front. What is the purpose?',
          options: [
            {
              text: 'To pad the test suite with more cases',
              why: 'The goal is not volume. It is making the check discriminate between right and plausibly wrong outputs.',
            },
            {
              text: 'To force the author to build a check that rejects them, and to expose early whether correctness is subjective',
              why: 'Correct. If you cannot name or reject plausible wrong answers, the check is probably too weak or correctness is a matter of taste.',
            },
            {
              text: 'To give the agent hints in the instruction',
              why: 'Incorrect solutions are for the author and reviewers, not for the agent. Handing them over would leak the grader.',
            },
            {
              text: 'To satisfy reviewers who need a long document',
              why: 'Reviews exist to find defects, and this step is a design tool, not paperwork.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'env-expert-authoring-3',
          kind: 'oneword',
          bridge: 'On fairness review, a vocabulary check.',
          interviewer:
            'Fairness review asks whether the model\'s failure was fair, whether a valid answer was marked wrong, and whether the ___ answer is itself correct. Fill in the word for the author\'s gold deliverable.',
          accepted: ['reference', 'gold', 'golden', 'reference answer', 'gold answer'],
          explanation:
            'The reference answer can be wrong too. One posting cited in the guide stresses checking the data directly rather than trusting the reference answer.',
        },
        {
          id: 'env-expert-authoring-4',
          kind: 'open',
          bridge: 'Let us make this survive a year.',
          interviewer:
            'The tasks are accepted and shipped. How do you maintain them, version them and eventually retire them?',
          modelAnswer:
            "Tasks are products, so they need versions and a maintenance rhythm. Every task directory has a content hash in its ID, and the dataset carries a version number, as SWE-bench did with Verified and Pro and Terminal-Bench did with its numbered releases. Without that, a score from last quarter cannot be attributed to the task it measured.\n\nFor maintenance I schedule a dated repair pass, which is roughly what OSWorld did with its verified re-release after a large batch of community-reported issues. I keep the three controls in CI and re-run them when base images, dependencies or live fixtures change. I audit a sample of failures by hand each cycle, because tasks decay: websites change, instructions get edited, and contamination grows.\n\nFor retirement I use a stated rule, for example three consecutive frontier models passing every trial, and I apply it by retiring the task in the repository with its history intact. Deleting tasks that got easy silently makes leaderboard numbers incomparable over the years. A task no model passes at all also measures nothing yet, so I keep it but flag it for review of fairness first.",
          keyPoints: [
            'Content hash in the task ID and a version number on the dataset',
            'Dated repair passes, controls in CI, sample audits',
            'Tasks decay: live sites change, instructions get edited, contamination grows',
            'Stated retirement rule, applied with history kept',
            'Does not silently delete tasks that got easy',
          ],
        },
      ],
      takeaway:
        'Expert tasks need a staged author-and-review pipeline, an evaluation defined before the instruction, and versioning, repair passes and a stated retirement rule afterwards.',
    },
  ],
}
