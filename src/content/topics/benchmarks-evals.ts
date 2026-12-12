import type { Topic } from '../schema'

const para = (...parts: string[]) => parts.join('\n\n')

export const topic: Topic = {
  slug: 'benchmarks-evals',
  number: 39,
  title: 'Benchmarks & evaluation methodology',
  tier: 'Tier 8 · RL environments, evals & red teaming',
  emoji: '📊',
  blurb: 'Terminal-Bench, OSWorld, SWE-style, pass@k, contamination, and honest numbers.',
  chains: [
    // ───────────────────────── 1. Families ─────────────────────────
    {
      id: 'bch-families',
      title: 'Four benchmark families and what each can check',
      level: 'warmup',
      setup:
        "You're interviewing for an eval engineer role at a lab. The interviewer opens with a map-the-landscape question before going deeper.",
      steps: [
        {
          id: 'bch-families-1',
          kind: 'open',
          interviewer:
            "A product team wants one number for 'how good is our agent'. Walk me through the main agent benchmark families: what the agent gets, what the grader reads, and the main weakness of each.",
          modelAnswer: para(
            "I group them by what a program can check. Terminal benchmarks like Terminal-Bench give the agent a container and a shell, and the grader reads the filesystem and command results through a test script. They are cheap and parallelise well, but they are mostly single-container and short horizon.",
            "Desktop benchmarks like OSWorld give a real VM with apps, and execution-based scripts inspect the final state. They cover GUI and multi-app work a shell cannot see, but they are expensive and the web moves under them.",
            "Code benchmarks, the SWE-bench family, give a repository at a commit plus an issue, and the repo's own tests grade it with fail-to-pass and pass-to-pass sets. The tests are the spec, and the answer often sits in git history.",
            "Conversation and tool-use benchmarks like tau-bench give tools, a database and sometimes a simulated user; the grader reads final environment state, sometimes plus judges. State setup is heavy and judges drift.",
            "My recommendation: pick the family whose check you trust for the capability you care about, and expect to spend more time on the check than on the tasks.",
          ),
          keyPoints: [
            'Terminal: shell in a container, filesystem and test script, short horizon',
            'Desktop (OSWorld): real VM, execution-based scripts, expensive and web drift',
            'Code (SWE-bench): repo tests as grader, tests are the spec, answer in history',
            'Tool use (tau-bench): final database state plus judges, heavy state setup',
            'Choose by which check you can trust, not by popularity',
          ],
        },
        {
          id: 'bch-families-2',
          kind: 'mcq',
          bridge: "That's the map. Now a quick check that you can match the grader to the family.",
          interviewer:
            'Which family typically grades on final environment state, sometimes plus post-hoc judges, and suffers from heavy state setup?',
          options: [
            {
              text: 'Terminal benchmarks such as Terminal-Bench',
              why: 'Terminal tasks grade the filesystem and command results via a test script; the state is a container, which is comparatively light to set up.',
            },
            {
              text: 'Desktop benchmarks such as OSWorld',
              why: 'OSWorld grades with execution-based scripts inside the VM. Its pain is cost and web drift rather than database state setup.',
            },
            {
              text: 'Code benchmarks such as SWE-bench',
              why: "SWE-bench grades by running the repository's own tests, not by comparing environment state or using judges.",
            },
            {
              text: 'Conversation and tool-use benchmarks such as tau-bench',
              why: 'These give the agent tools and a database, sometimes a simulated user, and grade the final database state. Seeding consistent state is heavy and judges can drift.',
            },
          ],
          answerIndex: 3,
        },
        {
          id: 'bch-families-3',
          kind: 'oneword',
          bridge: 'Right. Back to code benchmarks, because their grading vocabulary shows up in every interview.',
          interviewer:
            'In SWE-bench, what do you call the set of tests that fail before the reference patch and must pass after it?',
          accepted: ['fail to pass', 'FAIL_TO_PASS', 'F2P', 'fail-to-pass tests'],
          explanation:
            'FAIL_TO_PASS tests fail on the base commit and must pass after the patch; PASS_TO_PASS tests pass before and must keep passing. A resolution requires both, which is how the benchmark checks that the fix works and nothing else broke.',
        },
      ],
      takeaway:
        'Every family answers the same question: what can a program check? Terminal checks a filesystem, desktop an application state, code a repo test suite, tool use a database plus a judge.',
    },

    // ───────────────────────── 2. Terminal-Bench & Harbor ─────────────────────────
    {
      id: 'bch-terminal-harbor',
      title: 'Terminal-Bench and Harbor',
      level: 'core',
      setup:
        "The interviewer is on a team that runs Terminal-Bench style tasks in bulk. They want to know whether you understand the format and what the harness adds.",
      steps: [
        {
          id: 'bch-terminal-harbor-1',
          kind: 'open',
          interviewer:
            'Describe a Terminal-Bench task end to end, and tell me what Harbor adds on top. Why did the 2.0 release matter beyond the new tasks?',
          modelAnswer: para(
            "A task is a Docker environment, an English instruction, a test script, a reference solution and a time limit. The agent gets a shell, works, then the tests run and the reward is a file. That is why terminal tasks are the most honest eval you can build: the output is a filesystem and a filesystem can be checked.",
            "Harbor is the harness that came with Terminal-Bench 2.0. One task directory, one runner, and provider drivers, so running a thousand trials is a flag rather than a project. It also generates rollouts for SFT and RL, not just measurement, and lets tasks own their reward logic rather than rely on harness-side parsers.",
            "What I take from 2.0 is that it was mostly a verification exercise. As reported, the community had found defects in 1.0, including a task that downloaded from YouTube and broke when anti-bot protection changed, so 2.0 got manual plus model-assisted review of every task.",
            "So my summary is that the benchmark is the smaller half of the value; the format and the review process are what I would copy.",
          ),
          keyPoints: [
            'Task = Docker env + instruction + test script + oracle solution + time limit',
            'Reward is written to a file by the verifier',
            'Harbor: one task format, one runner, provider drivers, also generates RL rollouts',
            '2.0 was a verification pass after 1.0 had broken or network-dependent tasks',
            'Avoid time- or network-dependent checks',
          ],
        },
        {
          id: 'bch-terminal-harbor-2',
          kind: 'code-fill',
          bridge: "Good. Let's make it concrete: you need to run the 2.0 dataset against an agent, 100 at a time.",
          interviewer: 'Complete the Harbor command so it runs the Terminal-Bench 2.0 dataset with 100 concurrent trials.',
          lang: 'bash',
          template: 'harbor run --dataset ___ \\\n  --agent claude-code \\\n  ___ 100',
          blanks: [['terminal-bench@2.0'], ['--n-concurrent', '--n-concurrent=', '-n']],
          explanation:
            'Harbor\'s README example uses --dataset terminal-bench@2.0 and --n-concurrent for the fleet size; add --model for the model, and --env (for example daytona) to leave local Docker for a cloud sandbox provider. Run harbor run --help for your version. Pin the dataset version so a score can be attributed to the task set it was measured on.',
        },
        {
          id: 'bch-terminal-harbor-3',
          kind: 'mcq',
          bridge: 'Now the limits. Your lead wants to claim the benchmark covers agent reliability in general.',
          interviewer: 'Which of these is something a Terminal-Bench style eval structurally cannot tell you well?',
          options: [
            {
              text: 'Whether the agent can configure a legacy service in a container',
              why: 'This is exactly what the family is good at: real command-line work with a checkable end state.',
            },
            {
              text: 'Whether the agent drifts after fifty turns on a multi-machine, GUI-heavy workflow',
              why: 'Correct. Terminal tasks are mostly single-container, short horizon, and have no GUI, so long-horizon drift and multi-machine work are outside what they measure.',
            },
            {
              text: 'Whether a reimplemented algorithm produces the expected output files',
              why: 'Reimplementing something and checking output files is a standard, well-supported terminal task shape.',
            },
            {
              text: 'Whether the build in a container passes after the agent fixes it',
              why: 'A build-and-test check on the final filesystem is a core use case for this family.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'bch-terminal-harbor-4',
          kind: 'code-bug',
          bridge: 'Last one. A teammate wrote this verifier script and the pass rate looks suspiciously high.',
          interviewer: 'Find the bug in this test.sh. Where does the reward go wrong?',
          code: {
            lang: 'bash',
            source:
              '#!/bin/bash\nREWARD_FILE=reward.txt\ncd /app\npytest tests/test_outputs.py -q | tee pytest.log\nif [ $? -eq 0 ]; then\n  echo 1 > $REWARD_FILE\nelse\n  echo 0 > $REWARD_FILE\nfi',
            caption: 'The reward file path here is illustrative; use whatever your harness configures.',
          },
          bugLines: [4, 5],
          explanation:
            'In a pipeline, $? is the exit status of the last command, which is tee, not pytest. Tee almost always succeeds, so a failing test suite still writes reward 1. Fix with set -o pipefail, or read PIPESTATUS, or drop the pipe and redirect output to the log.',
          fixedSource:
            '#!/bin/bash\nset -o pipefail\nREWARD_FILE=reward.txt\ncd /app\npytest tests/test_outputs.py -q | tee pytest.log\nif [ $? -eq 0 ]; then\n  echo 1 > $REWARD_FILE\nelse\n  echo 0 > $REWARD_FILE\nfi',
        },
      ],
      takeaway:
        'Terminal-Bench is a task format plus a review culture. Harbor makes it a flag to run at scale, and a verifier script is only as honest as its exit-code handling.',
    },

    // ───────────────────────── 3. OSWorld ─────────────────────────
    {
      id: 'bch-osworld',
      title: 'OSWorld and the cost of maintaining a desktop benchmark',
      level: 'core',
      setup:
        'You are asked to evaluate whether your team should build computer-use tasks, and the interviewer wants to hear what OSWorld teaches about upkeep.',
      steps: [
        {
          id: 'bch-osworld-1',
          kind: 'open',
          interviewer:
            "Tell me what OSWorld is, why OSWorld-Verified existed, and what that history says about budgeting for a desktop benchmark.",
          modelAnswer: para(
            "OSWorld is a real-computer environment for computer-use agents. The original release, as reported, had 369 tasks across real web and desktop apps, each with an initial-state config and an execution-based script that inspects the final state. At launch humans completed well over 70% while the best model was roughly 12%, mostly failing at GUI grounding.",
            "OSWorld-Verified, July 2025 per the source, came after the team collected and fixed more than 300 pieces of community feedback. Fixes covered changed web structures, ambiguous instructions and brittle evaluators, and the infrastructure moved to AWS and parallelised so a full run went from hours to roughly an hour or less.",
            "The lesson is that a desktop benchmark is a maintained product. VMs are heavy, apps update, websites change layout, and the evaluator has to survive all of it. I would budget maintenance as a standing line item, version every score, and audit failures to separate agent errors from evaluator errors before trusting a leaderboard.",
          ),
          keyPoints: [
            'Real VM with apps, task = initial state config + execution-based evaluator',
            'Verified was a repair pass on community-reported issues',
            'Failures: brittle evaluators, changed web structure, ambiguous instructions',
            'Maintenance budget, not just authoring budget',
            'Always name the benchmark version when reporting a score',
          ],
        },
        {
          id: 'bch-osworld-2',
          kind: 'oneword',
          bridge: 'Fine. One of the original design choices is subtle: some tasks are meant to be impossible.',
          interviewer:
            'What do you call the OSWorld tasks where the correct behaviour is for the agent to say the task cannot be done?',
          accepted: ['infeasible', 'infeasible tasks', 'infeasible task', 'impossible tasks'],
          explanation:
            'The guide notes roughly 8 percent of the original tasks are deliberately infeasible. They test whether an agent will fabricate success or honestly report impossibility, which a pure success-rate metric on feasible tasks would never reveal.',
        },
        {
          id: 'bch-osworld-3',
          kind: 'mcq',
          bridge: 'Epoch reviewed OSWorld, and one finding bears on validity.',
          interviewer:
            'Epoch noted that a share of tasks can be completed with terminal and Python shortcuts instead of the intended GUI use. What does that primarily threaten?',
          options: [
            {
              text: 'Construct validity: a pass may not reflect the GUI-use capability the benchmark claims to measure',
              why: 'Correct. If a shortcut passes the check, the score measures something other than GUI grounding and operation.',
            },
            {
              text: 'Statistical power, because the task count shrinks',
              why: 'The task count is unchanged; the issue is what a pass means, not how many tasks there are.',
            },
            {
              text: 'Contamination, because the shortcut was memorised',
              why: 'Shortcuts are about the available action space, not training-data leakage.',
            },
            {
              text: 'Cost per rollout, because VMs run longer',
              why: 'Shortcuts usually make runs shorter. The concern is validity, not spend.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'bch-osworld-4',
          kind: 'code-bug',
          bridge: 'Last, an evaluator for a spreadsheet task that keeps producing false negatives.',
          interviewer: 'This check reads the total a task asked the agent to compute in cell B2. Where is it brittle?',
          code: {
            lang: 'python',
            source:
              'from openpyxl import load_workbook\n\ndef check(path):\n    ws = load_workbook(path, data_only=True).active\n    return ws["B2"].value == 1234.5',
          },
          bugLines: [5],
          explanation:
            'Exact float equality on a computed cell is too tight: a formula can yield 1234.4999999, and a file saved without a recalculation gives None under data_only. Compare with a tolerance and handle missing values, so harmless variation does not fail a correct run.',
          fixedSource:
            'from openpyxl import load_workbook\n\ndef check(path):\n    ws = load_workbook(path, data_only=True).active\n    value = ws["B2"].value\n    return value is not None and abs(value - 1234.5) < 0.005',
        },
      ],
      takeaway:
        'OSWorld shows what honesty costs: hundreds of fixes, brittle evaluators, infeasible tasks, and a version label on every score.',
    },

    // ───────────────────────── 4. SWE-bench lineage ─────────────────────────
    {
      id: 'bch-swe-lineage',
      title: 'SWE-bench, Verified retirement and SWE-Bench Pro',
      level: 'core',
      setup:
        "The interviewer works on a coding-agent eval. They want you to explain why a famous benchmark stopped being reported and what replaced it.",
      steps: [
        {
          id: 'bch-swe-lineage-1',
          kind: 'open',
          interviewer:
            'Why did SWE-bench Verified stop being a trusted headline number, and how is SWE-Bench Pro built to avoid the same fate?',
          modelAnswer: para(
            "SWE-bench is a repository at a commit plus an issue; the model edits the code and the repo's tests decide, with fail-to-pass and pass-to-pass sets. Verified is the 500-problem subset that engineers confirmed solvable. As reported in the guide, in February 2026 OpenAI said it would stop reporting Verified scores because of contamination, since open-source repos appear in training data, and because audits of hard problems found flawed or mismatched tests.",
            "SWE-Bench Pro, per the sources, attacks that directly. Its public and held-out sets are drawn from strong copyleft repositories, and a commercial set is proprietary startup code, all to reduce the chance the answer is already in a training corpus. Tasks are longer and harder, and humans build the environment, augment the issue text, and verify tests for relevance and flakiness. Refreshes since launch have reportedly removed tasks found invalid, which is the normal life of a maintained benchmark.",
            "The thing to keep in your head is that at Pro's launch top models reportedly scored far lower on its public set (low tens of percent) than on Verified (70%+). Those figures date quickly, so check current leaderboards, but the lesson holds: same skill, two very different measurements, and I would not compare them directly.",
          ),
          keyPoints: [
            'Fail-to-pass and pass-to-pass define a resolution',
            'Verified: human-filtered 500, later contaminated and found to contain flawed tests',
            'Pro: copyleft public/held-out plus private commercial code for contamination resistance',
            'Human checkpoints: environment, issue text, test review',
            'Maintenance never ends: invalid tasks dropped in a refresh',
          ],
        },
        {
          id: 'bch-swe-lineage-2',
          kind: 'mcq',
          bridge: 'Good. Now the design rationale.',
          interviewer: 'Which design choice in SWE-Bench Pro is specifically aimed at contamination resistance?',
          options: [
            {
              text: 'Using GPL-licensed repositories for public and held-out sets, and private proprietary code for a commercial set',
              why: 'Correct. Strong copyleft licensing and private code reduce the chance the solution is in a training corpus.',
            },
            {
              text: 'Making each task require more lines changed',
              why: 'Longer reference patches make tasks harder, but difficulty by itself does nothing about whether the answer was seen in training.',
            },
            {
              text: 'Adding more repositories in more programming languages',
              why: 'That is what the Multilingual variant does, to avoid measuring only Python. It does not target contamination.',
            },
            {
              text: 'Using a smaller subset for cheap iteration',
              why: 'That describes Lite, which exists for cost, not for contamination resistance.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'bch-swe-lineage-3',
          kind: 'code-fill',
          bridge: 'Show me the resolution rule in code.',
          interviewer: 'Fill in the two test lists that define whether a patch counts as resolved.',
          lang: 'python',
          template:
            'def resolved(result, task):\n    f2p_ok = all(result[t] == "PASSED" for t in task["___"])\n    p2p_ok = all(result[t] == "PASSED" for t in task["___"])\n    return f2p_ok and p2p_ok',
          blanks: [['FAIL_TO_PASS', 'fail_to_pass'], ['PASS_TO_PASS', 'pass_to_pass']],
          explanation:
            'FAIL_TO_PASS tests prove the issue is fixed; PASS_TO_PASS tests prove nothing that used to work broke. Requiring both with and stops a patch that deletes features from scoring as a success.',
        },
        {
          id: 'bch-swe-lineage-4',
          kind: 'open',
          bridge: 'Now play the skeptic: someone says repo tests make SWE tasks trivially trustworthy.',
          interviewer:
            "Why aren't repository tests an automatically trustworthy grader, and what environment choices matter for the agent's answer being leaked?",
          modelAnswer: para(
            "Because the tests are also the spec. If a task's tests are weak, the benchmark measures whether the model can satisfy weak tests. If they are overspecified, they reject valid alternative fixes, which is the too-tight failure mode. Either way the number loses meaning, which is why Pro adds human verification of tests for relevance and flakiness.",
            "The second problem is that the answer often exists. The fix is a merged pull request, so the commit, the issue thread and the diff are reachable if the environment exposes git history or the open web. I would check for that explicitly: strip history after the base commit, remove remotes, block network egress, and run a lazy-agent probe that just searches for the fix.",
            "Some published audits of coding benchmarks have tried to measure the share of passes that were not earned. I have not verified their numbers and the authors themselves frame comparisons as descriptive, but I take the idea: audit passes, not only failures, and keep every exploit found as a regression test.",
          ),
          keyPoints: [
            'Tests are the spec: weak tests measure weak things; over-tight tests reject valid fixes',
            'Answer leakage through git history, remotes, issue threads, open web',
            'Close the routes: strip history, no remotes, no egress',
            'Audit passes, not only failures (unearned passes)',
          ],
          code: {
            lang: 'bash',
            caption: 'Sketch: remove future history before handing the repo to the agent.',
            source:
              'git checkout --detach "$BASE_COMMIT"\ngit for-each-ref --format="%(refname)" refs/heads refs/tags refs/remotes | xargs -n1 git update-ref -d\ngit remote remove origin\ngit reflog expire --expire=now --all\ngit gc --prune=now',
          },
        },
      ],
      takeaway:
        'Verified decayed through contamination and flawed tests; Pro answers with licence and private-code choices plus human test review. Repo tests are a check you still have to audit.',
    },

    // ───────────────────────── 5. Tool-use benchmarks ─────────────────────────
    {
      id: 'bch-tooluse',
      title: 'tau-bench, BFCL, Toolathlon and tool-use evals',
      level: 'core',
      setup:
        'The interviewer owns a customer-support agent and wants an eval strategy for tool use and simulated users.',
      steps: [
        {
          id: 'bch-tooluse-1',
          kind: 'open',
          interviewer:
            "Design an eval for a customer-service agent with tools. What does the grader read, how do you handle the user side, and what do tau-bench-style results tell you?",
          modelAnswer: para(
            "I would build tasks as frozen scenarios over a stateful tool backend, say a small database behind tool APIs, with a simulated user who holds the goal. The grader reads the final environment state against the expected state rather than reading the transcript, so an agent that says 'refund done' without doing it does not pass.",
            "The tau-bench family does this, and as I understand tau2 it keeps judge-style assertions apart from the task reward, which is a clean split. I'd add the same discipline: a final-state reward and, separately, judges for tone or policy.",
            "The simulated user is itself a model and can misbehave, so I would log those failures and mask episodes that failed because the user went wrong, while reporting how many were masked. And because a pass can be luck, I report pass^k over repeated trials, not a single run, as that is much closer to real reliability.",
            "I would also keep BFCL (function calling) and Toolathlon (long-horizon tool use) in view as separate questions: can it call a function correctly versus can it carry a long workflow.",
          ),
          keyPoints: [
            'Grade final environment state, not the transcript claim',
            'Simulated user can fail; mask and report those episodes',
            'Separate task reward from post-hoc judges',
            'Report pass^k to show reliability and expose luck',
            'BFCL = function calling; Toolathlon = long-horizon tool use',
          ],
        },
        {
          id: 'bch-tooluse-2',
          kind: 'mcq',
          bridge: 'Let me check you can tell the tool-use benchmarks apart.',
          interviewer: 'Which benchmark is primarily about whether a model can produce correct function calls?',
          options: [
            {
              text: 'BFCL',
              why: 'Correct. BFCL is the function-calling benchmark in the guide.',
            },
            {
              text: 'Toolathlon',
              why: 'Toolathlon is described as long-horizon tool use, a longer workflow question rather than single call correctness.',
            },
            {
              text: 'tau2-bench',
              why: 'tau2-bench is tool-agent-user conversations over frozen task sets with a simulated user, graded on final state.',
            },
            {
              text: 'TheAgentCompany',
              why: 'TheAgentCompany puts an agent inside a simulated software company with per-task checkpoints and partial credit.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'bch-tooluse-3',
          kind: 'oneword',
          bridge: 'Back to the simulated user.',
          interviewer:
            'When an episode failed only because the LLM-simulated user misbehaved, teams exclude it from the score. What is that practice called?',
          accepted: ['masking', 'mask', 'masked', 'masking episodes'],
          explanation:
            'Masking removes episodes where the failure was the simulated user rather than the agent. It is legitimate only if you report how many were masked and why; otherwise it is a quiet way to inflate a score.',
        },
        {
          id: 'bch-tooluse-4',
          kind: 'code-bug',
          bridge: 'Finally, a grader a teammate wrote for a refund task.',
          interviewer: 'This grader is far too easy to pass. Find the line.',
          code: {
            lang: 'python',
            source:
              'def grade(final_db, expected_db, transcript):\n    state_ok = final_db["orders"] == expected_db["orders"]\n    said_ok = "refund has been processed" in transcript.lower()\n    return state_ok or said_ok',
          },
          bugLines: [4],
          explanation:
            'The or means an agent that merely claims the refund passes even when the database is unchanged. The reward should come from the state alone. Keep the transcript only for a separate judge or a diagnostic.',
          fixedSource:
            'def grade(final_db, expected_db, transcript):\n    return final_db["orders"] == expected_db["orders"]',
        },
      ],
      takeaway:
        'Grade tool-use on final state, treat the simulated user as a fallible component, and never let a transcript claim substitute for a state check.',
    },

    // ───────────────────────── 6. Expert tasks ─────────────────────────
    {
      id: 'bch-expert-tasks',
      title: 'GDPval, APEX and graded expert work',
      level: 'deep',
      setup:
        'The interviewer is building evals where no unit test exists: memos, spreadsheets, decks. They ask how you would measure them.',
      steps: [
        {
          id: 'bch-expert-tasks-1',
          kind: 'open',
          interviewer:
            "How do GDPval-style benchmarks grade work product that has no unit test, and what are the failure modes of rubric grading at scale?",
          modelAnswer: para(
            "As reported in the guide, GDPval has 1,320 tasks across 44 occupations, authored by professionals with real deliverables, and a 220-task subset was open-sourced. The question it asks is whether the model produced work an expert would accept. With no unit test the grader is either expert pairwise judgement or a rubric of weighted criteria scored by humans or a model.",
            "Rubrics scale, but they bring costs. HealthBench is cited with thousands of conversations and tens of thousands of physician-written criteria, each with a point value and graded by a model per criterion. Failure modes: criteria that reward length or format, judge drift, judge self-preference, and a rubric the model learns to satisfy without doing the work.",
            "I would calibrate the judge against a golden set of human grades, report mean criterion score and all-criteria pass separately, and hold some tasks private. GDPval releasing 220 of its 1,320 tasks is a held-out choice of exactly this kind, protecting the number.",
          ),
          keyPoints: [
            'Expert deliverables graded by pairwise expert judgement or weighted rubrics',
            'Rubric graded per criterion by human or model judge',
            'Failure modes: length reward, judge drift, self-preference, gaming the rubric',
            'Calibrate the judge against a golden set',
            'Release a subset, keep the rest held out',
          ],
        },
        {
          id: 'bch-expert-tasks-2',
          kind: 'mcq',
          bridge: 'Let me put numbers on the difference between partial credit and passing.',
          interviewer:
            'A rubric has five criteria worth 3, 2, 2, 2 and 1 points. The response meets the 3, 2 and 2 point criteria and misses the 2 and 1 point ones. What are the score fraction and the all-criteria pass?',
          options: [
            {
              text: '0.60 score, task passes',
              why: '3 of 5 criteria is 0.60 by count, but that is neither the weighted score nor a pass; a pass needs every criterion met.',
            },
            {
              text: '0.70 score, task fails',
              why: 'Correct. Earned is 3 + 2 + 2 = 7 of 10 total points, so 0.70. Since two criteria are missed, the all-criteria pass is 0.',
            },
            {
              text: '0.70 score, task passes',
              why: 'The weighted score is right, but all-criteria pass requires every criterion, so it fails.',
            },
            {
              text: '0.30 score, task fails',
              why: '3 points is the weight of the first criterion, not the missed total. The missed points are 2 + 1 = 3 of 10, which is the loss, not the score.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'bch-expert-tasks-3',
          kind: 'code-fill',
          bridge: 'Write the scoring function.',
          interviewer: 'Complete the weighted rubric score.',
          lang: 'python',
          template:
            'def rubric_score(criteria, met):\n    earned = sum(c["points"] for c in criteria if c["id"] in ___)\n    total = sum(c["points"] for c in criteria)\n    return earned / ___',
          blanks: [['met'], ['total']],
          explanation:
            'Earned points are those of the met criteria, divided by the total available. For a stricter metric, return all(c["id"] in met for c in criteria) as the all-criteria pass and report both.',
        },
        {
          id: 'bch-expert-tasks-4',
          kind: 'open',
          bridge: 'One more angle: keeping such a benchmark honest over time.',
          interviewer:
            'Your expert benchmark is public and scores are rising fast. What do you do so the number stays meaningful?',
          modelAnswer: para(
            "I would assume public tasks leak and plan for it. First, keep a held-out subset that is never published and report public versus private scores side by side; a growing gap is the contamination signal. Second, version the dataset and freeze the scaffold, timeouts and judge version for each report, so a score can be attributed to what it measured.",
            "Third, keep the judge honest. I'd recalibrate against human grades on a golden set every time the judge or rubric changes, and track agreement, not just accuracy. Fourth, track discriminant validity: if the top five models all cluster at the ceiling, the benchmark has saturated and needs harder tasks rather than another point of headline score.",
            "Finally, I'd publish the method with the intervals and number of runs, because a three-point gap with six-point intervals is not a result.",
          ),
          keyPoints: [
            'Held-out subset and public-vs-private gap as contamination signal',
            'Version the dataset, freeze scaffold and judge',
            'Recalibrate judge on a golden set after any change',
            'Watch ceiling clustering (discriminant validity)',
            'Report intervals and number of runs',
          ],
        },
      ],
      takeaway:
        'Without a unit test, the grader is a rubric plus a judge, so the judge needs calibration, the dataset needs held-out parts, and the score needs a version.',
    },

    // ───────────────────────── 7. Construction ─────────────────────────
    {
      id: 'bch-construction',
      title: 'Constructing a benchmark: golden sets, held-out splits, validity',
      level: 'core',
      setup:
        'The interviewer asks you to build a benchmark for a narrow capability from nothing.',
      steps: [
        {
          id: 'bch-construction-1',
          kind: 'open',
          interviewer:
            'You need a 100-item benchmark for diagnosing AWS IAM AccessDenied errors. Walk me through construction from construct definition to publication.',
          modelAnswer: para(
            "First I define the construct: what capability am I measuring, for example finding the policy layer that denies the request, and what is out of scope. Then I source tasks from real incidents, write each with a precise input and an expected answer, and have experts verify them. I pilot on a few models, check the difficulty spread so it is not all easy or all impossible, and document everything.",
            "I'd hold out around thirty items privately. The other seventy are public, and I compare scores on both; a widening gap signals contamination or overfitting. The held-out set is what protects the number later.",
            "On publication I fix a protocol: scaffold, timeouts, model settings like thinking level and temperature, and a benchmark version. The scoring script reports confidence intervals and number of runs. I'd also keep a small golden set, human-verified and protected from training, to calibrate judges and catch regressions.",
            "Before release I check three validities: content (covers the construct), predictive (tracks other measures or real outcomes), and discriminant (separates models).",
          ),
          keyPoints: [
            'Define the construct before writing items',
            'Expert verification, pilot, check difficulty spread',
            'Held-out private split and compare public vs private',
            'Protocol fixes scaffold, timeouts, settings, version',
            'Content, predictive and discriminant validity',
          ],
        },
        {
          id: 'bch-construction-2',
          kind: 'mcq',
          bridge: 'Validity is where people hand-wave. Take this scenario.',
          interviewer:
            'Five different frontier models all score between 94 and 97 percent on your benchmark. Which validity concept is failing?',
          options: [
            {
              text: 'Content validity',
              why: 'Content validity asks whether items cover the construct. All models scoring high does not tell you about coverage.',
            },
            {
              text: 'Predictive validity',
              why: 'Predictive validity asks whether scores predict other measures or outcomes. The clustering is about separation rather than prediction.',
            },
            {
              text: 'Discriminant validity',
              why: 'Correct. A benchmark that cannot separate models, because everyone sits at the ceiling, has no discriminating power. It is saturated.',
            },
            {
              text: 'Test-retest reliability',
              why: 'Reliability would be about stable scores across reruns. The problem here is a ceiling, not run-to-run noise.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'bch-construction-3',
          kind: 'oneword',
          bridge: 'Name the thing I keep asking you to keep small and trusted.',
          interviewer:
            'What is the small, human-verified, protected set used to calibrate judges and catch regressions called?',
          accepted: ['golden set', 'gold set', 'golden', 'golden dataset'],
          explanation:
            'A golden set is stable, documented, human-verified and protected from leakage into training. It is distinct from a held-out set, which exists to detect overfitting to public tasks, although in practice teams keep both.',
        },
        {
          id: 'bch-construction-4',
          kind: 'code-bug',
          bridge: 'Your held-out split script, last.',
          interviewer: 'The held-out set keeps changing between runs and public items are ending up in it. Find the bug.',
          code: {
            lang: 'python',
            source:
              'import random\n\ndef split(items, held_out_frac=0.3):\n    random.shuffle(items)\n    cut = int(len(items) * held_out_frac)\n    return items[cut:], items[:cut]',
          },
          bugLines: [4],
          explanation:
            'The shuffle is unseeded and mutates the caller list, so every run draws a different held-out set, and any item that was public in one run may be held out in the next. Make the split a stable function of the item id, for example a hash, so membership never changes.',
          fixedSource:
            'import hashlib\n\ndef split(items, held_out_frac=0.3):\n    def bucket(item):\n        return int(hashlib.sha256(item["id"].encode()).hexdigest(), 16) % 100\n    cut = int(held_out_frac * 100)\n    held = [i for i in items if bucket(i) < cut]\n    public = [i for i in items if bucket(i) >= cut]\n    return public, held',
        },
      ],
      takeaway:
        'Build from a construct, verify with experts, split public and held-out deterministically, and publish the protocol with the version.',
    },

    // ───────────────────────── 8. Contamination & saturation ─────────────────────────
    {
      id: 'bch-contamination',
      title: 'Contamination, saturation and retiring tasks',
      level: 'core',
      setup:
        'The interviewer asks how you would keep a leaderboard honest over years.',
      steps: [
        {
          id: 'bch-contamination-1',
          kind: 'open',
          interviewer:
            'How do you detect contamination, and what is your policy when a task is too easy to be informative?',
          modelAnswer: para(
            "Three cheap checks. A canary string in every task file, like the GUID plus the sentence Terminal-Bench uses, so anyone with the training corpus can answer whether the data was in it. N-gram overlap between task text and any corpus I can search, reporting the contaminated subset's score separately rather than silently dropping it. And freshness: date every task, since one built from last week's commit cannot have been memorised.",
            "Structurally, a private or held-out set and a public-versus-private gap are the strongest signal; SWE-Bench Pro's copyleft and proprietary choices follow that logic.",
            "For saturation I track per-task pass rates across models. A task every current model passes measures nothing, and one no model passes measures nothing yet. My policy is a stated rule, for example three consecutive frontier models passing every trial, applied by retiring the task while keeping it in the repository with its history. Quietly deleting easy tasks makes numbers incomparable across years.",
          ),
          keyPoints: [
            'Canary string (GUID plus no-training sentence)',
            'N-gram overlap; report contaminated subset separately',
            'Freshness dating; private set and public-vs-private gap',
            'Retire by stated rule, keep in repo with history',
            'Deleting easy tasks silently breaks comparability',
          ],
        },
        {
          id: 'bch-contamination-2',
          kind: 'mcq',
          bridge: 'Apply that policy.',
          interviewer:
            'Three consecutive frontier models passed a task on every trial. What do you do under a stated retirement rule?',
          options: [
            {
              text: 'Delete it from the repository so the leaderboard stays clean',
              why: 'Deleting rewrites history and makes old and new numbers incomparable. The failure history is also worth keeping.',
            },
            {
              text: 'Retire it from the scored set under the rule but keep it in the repository',
              why: 'Correct. It measures nothing now, but removal by a stated rule with history intact keeps the dataset versions comparable.',
            },
            {
              text: 'Keep it, because easy tasks make the average look better',
              why: 'Keeping a task that carries no signal inflates the score without informing anyone.',
            },
            {
              text: 'Make it harder in place without bumping the version',
              why: 'Editing in place without a version means last quarter\'s score cannot be attributed to the task it was measured on.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'bch-contamination-3',
          kind: 'code-fill',
          bridge: 'Write the overlap check for me.',
          interviewer: 'Complete the n-gram overlap measure between a task and a corpus.',
          lang: 'python',
          template:
            'def ngrams(text, n=13):\n    toks = text.split()\n    return {tuple(toks[i:i + n]) for i in range(len(toks) - ___ + 1)}\n\ndef overlap(task, corpus):\n    t = ngrams(task)\n    return len(t ___ ngrams(corpus)) / max(len(t), 1)',
          blanks: [['n'], ['&']],
          explanation:
            'The window count is len(toks) - n + 1; without the n you walk past the end or miscount windows. The intersection operator & gives the shared n-grams, and dividing by the task n-gram count gives the fraction of the task seen in the corpus.',
        },
        {
          id: 'bch-contamination-4',
          kind: 'oneword',
          bridge: 'Last term. It is about passes that should not count.',
          interviewer: 'A pass the agent did not earn, for example by reading the answer out of the environment. In grader terms, what kind of error is that? Two words.',
          accepted: ['false positive', 'false pass', 'false positives'],
          explanation:
            'A false positive: the grader said pass when the state was not acceptable. Some audits of coding benchmarks have tried to put a number on the share of unearned passes (sometimes called an integrity gap); treat their figures as descriptive, and measure it yourself by hand-auditing a sample of passing trajectories.',
        },
      ],
      takeaway:
        'Detect with canaries, overlap and freshness; protect with private sets; retire by a stated rule and never delete history.',
    },

    // ───────────────────────── 9. pass@k ─────────────────────────
    {
      id: 'bch-passk',
      title: 'pass rate, pass@k and pass^k with arithmetic',
      level: 'core',
      setup:
        'The interviewer gives you a per-task success rate and wants arithmetic, out loud.',
      steps: [
        {
          id: 'bch-passk-1',
          kind: 'open',
          interviewer:
            'An agent succeeds on a task with probability 0.6 per attempt, independent attempts. Define pass rate, pass@k and pass^k, compute pass@3 and pass^3, and say which one a production deployment should care about.',
          modelAnswer: para(
            "Pass rate is the fraction of attempts that succeed, so 0.6 here. Pass@k is the chance of at least one success in k tries: one minus the chance all fail. Pass^k is the chance of succeeding on every one of k tries.",
            "With p = 0.6 and k = 3. Pass@3 is 1 - 0.4^3 = 1 - 0.064 = 0.936. Pass^3 is 0.6^3 = 0.216.",
            "Same agent, same task, 94% versus 22%. Which one matters depends on the use. Pass@k fits settings where you can verify and retry, like code with tests, or best-of-n sampling. Pass^k is closer to reliability for a customer-facing agent where every run must be right; at 0.6 per run, three in a row happens about one time in five.",
            "I would report both when they diverge, plus a confidence interval and the number of runs, and I'd note the independence assumption, which real runs violate when a task is systematically hard.",
          ),
          keyPoints: [
            'pass@k = 1 - (1-p)^k = 0.936 for p=0.6, k=3',
            'pass^k = p^k = 0.216',
            'pass@k suits retry-with-verifier; pass^k suits reliability',
            'Independence assumption is an approximation',
            'Report intervals and number of runs',
          ],
        },
        {
          id: 'bch-passk-2',
          kind: 'mcq',
          bridge: 'Another one, tighter.',
          interviewer: 'An agent succeeds with probability 0.8 per attempt. What is pass^4?',
          options: [
            {
              text: '0.80',
              why: 'That is the single-attempt rate. Pass^4 multiplies four independent successes together, which drops it.',
            },
            {
              text: '0.41',
              why: 'Correct. 0.8^4 = 0.8 x 0.8 x 0.8 x 0.8 = 0.4096, roughly 0.41.',
            },
            {
              text: '0.9984',
              why: 'That is pass@4: 1 - 0.2^4 = 1 - 0.0016. It answers at least one success, not every time.',
            },
            {
              text: '0.64',
              why: 'That is 0.8^2, which is pass^2, not pass^4.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'bch-passk-3',
          kind: 'code-fill',
          bridge: 'In practice you estimate this from n samples, not from a known p.',
          interviewer:
            'You ran n attempts and c succeeded. Fill in the estimator for pass^k, the chance that k attempts drawn without replacement are all successes.',
          lang: 'python',
          template:
            'from math import comb\n\ndef pass_hat_k(n, c, k):\n    return ___(c, k) / ___(n, k)',
          blanks: [['comb'], ['comb']],
          explanation:
            'Choosing k successes out of c, over all ways to choose k attempts out of n, estimates pass^k without bias. The matching estimator for pass@k is 1 - comb(n - c, k) / comb(n, k).',
        },
        {
          id: 'bch-passk-4',
          kind: 'mcq',
          bridge: 'Use the unbiased version on real numbers.',
          interviewer: 'For one task you ran n = 10 attempts and c = 3 succeeded. What is the unbiased pass@2 estimate?',
          options: [
            {
              text: '0.30',
              why: 'That is just c/n, the pass rate, which is pass@1. It ignores the second attempt.',
            },
            {
              text: '0.51',
              why: 'This is the plug-in 1 - 0.7^2 with p-hat = 0.3. It treats the attempts as independent draws and is biased low compared with sampling without replacement.',
            },
            {
              text: '0.53',
              why: 'Correct. 1 - C(7,2)/C(10,2) = 1 - 21/45 = 24/45 = 0.533.',
            },
            {
              text: '0.07',
              why: 'That is pass^2: C(3,2)/C(10,2) = 3/45 = 0.067. It asks for both attempts to succeed.',
            },
          ],
          answerIndex: 2,
        },
      ],
      takeaway:
        'pass@k is optimistic, pass^k is a reliability bar. At p = 0.6, k = 3 they are 0.936 and 0.216, and which one you quote should match how the agent is used.',
    },

    // ───────────────────────── 10. Confidence intervals ─────────────────────────
    {
      id: 'bch-ci',
      title: 'Confidence intervals and how many tasks and runs you need',
      level: 'deep',
      setup:
        'The interviewer shows you two scores and asks whether a change is real.',
      steps: [
        {
          id: 'bch-ci-1',
          kind: 'open',
          interviewer:
            'You report 0.412 on 150 tasks. How do you attach an interval, what exactly do you resample, and what changes if you ran several trials per task?',
          modelAnswer: para(
            "I treat the tasks as a sample from the population of tasks I could have written. I take the per-task scores, resample them with replacement to the same size, compute the mean each time, do that around ten thousand times, and report the 2.5th and 97.5th percentiles. This is the bootstrap approach in Evan Miller's error-bars post, and I always report n next to the interval.",
            "The unit of resampling is the task, not the trial. If I have several trials per task I first average to a per-task score, or resample tasks and then trials within them. Treating trials as independent samples gives intervals that are too narrow, because trials on the same task are correlated.",
            "For a rough check, the normal approximation gives a standard error of sqrt(0.412 x 0.588 / 150), about 0.040, so roughly plus or minus 8 points. That matches the reported 0.334 to 0.494 interval.",
            "When comparing two variants on the same tasks I would use a paired difference, since task difficulty cancels and the interval tightens.",
          ),
          keyPoints: [
            'Bootstrap over tasks, 2.5th and 97.5th percentiles',
            'Resample tasks, not correlated trials',
            'Normal approximation as a sanity check: SE about 0.040, half-width about 8 points',
            'Report n with the interval',
            'Paired comparison when both variants run the same tasks',
          ],
          code: {
            lang: 'python',
            source:
              'import numpy as np\n\nscores = np.array([1, 0, 1, 1, 0])  # one value per task\nrng = np.random.default_rng(0)\nboot = [rng.choice(scores, len(scores), replace=True).mean() for _ in range(10_000)]\nlo, hi = np.percentile(boot, [2.5, 97.5])\nprint(f"{scores.mean():.3f} [{lo:.3f}, {hi:.3f}] n={len(scores)}")',
          },
        },
        {
          id: 'bch-ci-2',
          kind: 'mcq',
          bridge: 'Check the arithmetic quickly.',
          interviewer: 'Using the normal approximation, what is the approximate 95% half-width for p = 0.412 and n = 150?',
          options: [
            {
              text: 'About 0.4 points',
              why: 'That would be the standard error divided by 10. SE is about 0.040, which is 4 points, so the half-width is larger.',
            },
            {
              text: 'About 7.9 points',
              why: 'Correct. SE = sqrt(0.412 x 0.588 / 150) = sqrt(0.001615) = 0.0402; times 1.96 is about 0.079.',
            },
            {
              text: 'About 15.8 points',
              why: 'That is twice the correct half-width, i.e. the full width of the interval rather than the plus-or-minus.',
            },
            {
              text: 'About 2.6 points',
              why: 'That would be the half-width at roughly n = 1,400. At n = 150 it is much wider.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'bch-ci-3',
          kind: 'mcq',
          bridge: 'Now plan a study.',
          interviewer:
            'You want a plus-or-minus 3 point 95% interval around a pass rate near 0.4. About how many independent tasks do you need?',
          options: [
            {
              text: 'About 150',
              why: 'At n = 150 the half-width is about 8 points, so this is far too few.',
            },
            {
              text: 'About 400',
              why: 'At n = 400 the half-width is about 4.8 points. Closer but still wider than 3.',
            },
            {
              text: 'About 1,000',
              why: 'Correct. n = 1.96^2 x 0.4 x 0.6 / 0.03^2 = 0.922 / 0.0009, about 1,024 tasks.',
            },
            {
              text: 'About 10,000',
              why: 'That would give roughly a 1 point half-width, far more than needed for plus-or-minus 3.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'bch-ci-4',
          kind: 'code-fill',
          bridge: 'Finish the bootstrap for me.',
          interviewer: 'Fill in the two missing pieces of the bootstrap.',
          lang: 'python',
          template:
            'boot = [rng.choice(scores, len(scores), ___=True).mean() for _ in range(10_000)]\nlo, hi = np.percentile(boot, [___, 97.5])',
          blanks: [['replace'], ['2.5']],
          explanation:
            'Resampling must be with replacement; without it every resample is a permutation with the same mean and the interval is zero width. The central 95% interval uses the 2.5th and 97.5th percentiles.',
        },
      ],
      takeaway:
        'A score is a sample. Bootstrap over tasks, report n and the interval, and remember that plus-or-minus 3 points near 0.4 needs on the order of a thousand independent tasks.',
    },

    // ───────────────────────── 11. Debug: harness delta ─────────────────────────
    {
      id: 'bch-debug-harness-delta',
      title: 'Debug: the harness change that "improved" the score',
      level: 'core',
      setup:
        'A teammate posts a result in the channel and wants to ship a harness change. The interviewer hands you the table and asks for your review.',
      steps: [
        {
          id: 'bch-debug-harness-delta-1',
          kind: 'open',
          interviewer:
            "Here is the result. What is your first move, what else do you want to see, and what is the honest sentence?",
          modelAnswer: para(
            "My first move is to read the interval, not the point estimate. Run B is 0.447 and run A is 0.412, a 3.5 point gain, but both have n = 150 and the intervals are 0.334 to 0.494 and 0.367 to 0.529. They overlap almost entirely. Using an unpaired normal approximation, the difference is 0.035 with a standard error of about 0.057, so the interval is roughly plus or minus 11 points. The data cannot distinguish the two versions.",
            "Next I ask what else changed. Did concurrency differ? Timeouts behave differently at 4 and at 100, so the difference could be my own queue. Were trial IDs idempotent, so retries did not redo finished work? Is there an image digest per trial? Was the harness frozen during the run?",
            "Then I would look at paired per-task differences, run more trials, or enlarge the task set. The honest sentence is: the harness change did not measurably move the score on this sample. I would not ship on this number, though cost fell slightly, $190 to $186, which is also within noise.",
          ),
          keyPoints: [
            'Overlapping intervals mean no demonstrated improvement',
            'Unpaired difference 0.035 with half-width about 0.11',
            'Check confounds: concurrency, timeouts, retries, harness edited mid-run',
            'Paired per-task comparison, more trials or tasks',
            'State the honest conclusion, do not ship on this',
          ],
          code: {
            lang: 'text',
            caption: 'Evidence as posted',
            source:
              'run     n    pass@1  95% interval     cost\nA: v1   150  0.412   0.334 to 0.494   $190\nB: v2   150  0.447   0.367 to 0.529   $186\nnote: A ran at concurrency 4, B at concurrency 100',
          },
        },
        {
          id: 'bch-debug-harness-delta-2',
          kind: 'mcq',
          bridge: 'You spotted the concurrency note. What do you do about it?',
          interviewer: 'The two runs used different concurrency levels. Which response is most sound?',
          options: [
            {
              text: 'Ignore it, because concurrency affects speed, not correctness',
              why: 'Timeouts, rate limits and noisy neighbours behave differently at 4 and at 100, so concurrency can change outcomes.',
            },
            {
              text: 'Rerun both versions at the same concurrency, with a frozen harness, idempotent trial IDs and several trials per task',
              why: 'Correct. This removes the confound, so any remaining difference is attributable to the harness version rather than your own queue.',
            },
            {
              text: 'Take the best of three runs of B',
              why: 'Selecting the best run is cherry-picking and inflates B relative to a single run of A.',
            },
            {
              text: 'Drop the tasks where the two runs differ',
              why: 'Removing disagreements discards exactly the data that carries the signal and biases the result toward no difference.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'bch-debug-harness-delta-3',
          kind: 'code-bug',
          bridge: "That's the plan. Here's the CI gate someone wrote to automate the decision.",
          interviewer: 'Why does this gate keep approving noise?',
          code: {
            lang: 'python',
            source:
              'def should_ship(a, b):\n    lo_a, hi_a = a.interval\n    lo_b, hi_b = b.interval\n    return b.mean > a.mean',
          },
          bugLines: [4],
          explanation:
            'The gate computes the intervals and then ignores them, comparing point estimates only. Any positive noise passes. A conservative rule is lo_b > hi_a (non-overlapping intervals), or better a paired bootstrap on the per-task difference requiring its lower bound above zero.',
          fixedSource:
            'def should_ship(a, b):\n    lo_a, hi_a = a.interval\n    lo_b, hi_b = b.interval\n    return lo_b > hi_a',
        },
        {
          id: 'bch-debug-harness-delta-4',
          kind: 'oneword',
          bridge: 'Last: how do you make the next number reproducible by a stranger?',
          interviewer:
            'What do you call the one-JSON-per-run record of git SHA, image digests, harness version, model ID, seeds, trials and cost?',
          accepted: ['manifest', 'run manifest', 'the manifest'],
          explanation:
            'The run manifest turns a number into an artifact instead of a claim. Without it you cannot tell whether a four point move came from the model or from your own edit to a task last Tuesday.',
        },
      ],
      takeaway:
        'Before believing a delta, read the interval, find the confounds, freeze the harness, and record a manifest so anyone can recompute the number.',
    },

    // ───────────────────────── 12. Debug: zero pass rate ─────────────────────────
    {
      id: 'bch-debug-zero-pass',
      title: 'Debug: a task nobody passes',
      level: 'deep',
      setup:
        'A task in your benchmark has a 0% pass rate across several models and many trials. The interviewer wants the investigation, not a guess.',
      steps: [
        {
          id: 'bch-debug-zero-pass-1',
          kind: 'open',
          interviewer:
            'Zero passes in 24 trials across three models. What is your first move, and how do you narrow it down?',
          modelAnswer: para(
            "First, a task nobody passes measures nothing yet, so I want to know whether it is hard or broken. My first move is the oracle: does the reference solution score 1.0 in a fresh container? If not, it is an environment or grader bug, not an agent failure.",
            "If the oracle passes, I read the trajectories and the verifier output for a sample, and label each failure into the four buckets: agent error, environment bug, grader bug, or ambiguous instruction. I count them, because a fix that targets the largest bucket is the useful one. If all 24 fail the same assertion, with trajectories that look correct, that points at the grader or instruction, not 24 independent agent mistakes.",
            "The evidence below is a typical case: the instruction asks for one file name and the tests read another. Then the fix is to the task, I re-run the three-test rule (oracle scores 1, plausible-wrong scores 0, lazy scores 0), and after the fix I rerun the models and report pass rates before and after, with the task version bumped.",
          ),
          keyPoints: [
            'Oracle first: does the reference solution pass in a fresh container',
            'Read verifier output and trajectories, label agent/environment/grader/instruction',
            'Identical failure across all trials points at the task, not the agents',
            'Fix, rerun the three-test rule, bump version',
            'Report before and after pass rates',
          ],
          code: {
            lang: 'text',
            caption: 'Instruction vs verifier output, shared across failing trials',
            source:
              'instruction: "Write the cleaned records to /app/results.csv"\nverifier:    FileNotFoundError: /app/out.csv\ntrial 7 agent: wrote /app/results.csv with 1,204 rows, exit 0\ntrial 19 agent: wrote /app/results.csv with 1,204 rows, exit 0',
          },
        },
        {
          id: 'bch-debug-zero-pass-2',
          kind: 'mcq',
          bridge: 'Look at the evidence I gave. Classify it.',
          interviewer: 'Which category does the instruction-versus-verifier mismatch belong to?',
          options: [
            {
              text: 'Agent error',
              why: 'The agent did what the instruction said and wrote the file it was told to. The fault is not in its behaviour.',
            },
            {
              text: 'Grader bug (and an instruction inconsistency)',
              why: 'Correct. The verifier checks a path the instruction never mentions, so correct work scores zero. The fix is to align the instruction and the tests.',
            },
            {
              text: 'Environment bug',
              why: 'The container behaved normally; files were written. The mismatch is between instruction text and test expectations.',
            },
            {
              text: 'Contamination',
              why: 'Contamination would make tasks easier, not impossible. A 0% rate with identical errors is not a contamination pattern.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'bch-debug-zero-pass-3',
          kind: 'code-fill',
          bridge: 'You have labels for 40 failed trials. Count them.',
          interviewer: 'Complete the query that counts failures by cause, largest first.',
          lang: 'sql',
          template:
            'SELECT cause, COUNT(*) AS n\nFROM failure_labels\nGROUP BY ___\nORDER BY ___ DESC;',
          blanks: [['cause'], ['n', 'COUNT(*)', 'count(*)']],
          explanation:
            'Group by the label, then sort by the count. The workflow is run, collect trajectories, read many, label, count, fix the biggest category, rerun. Counting stops you from fixing the vivid failure instead of the common one.',
        },
        {
          id: 'bch-debug-zero-pass-4',
          kind: 'open',
          bridge: 'Fixed. Now how do you prove the fix and prevent a repeat?',
          interviewer:
            'After you repair the task, how do you verify the repair and make sure this class of defect cannot ship again?',
          modelAnswer: para(
            "Verification is three inputs in CI before the task merges: the oracle must score 1.0, a plausible-wrong solution must score 0, and a lazy attempt, such as printing the expected output or editing the tests, must score 0. I also run the repaired task with fresh attempts across several models, and compare to the previous pass rate with intervals.",
            "To prevent a repeat I add a lint that cross-checks the instruction and the tests: every path or name the tests read must appear in the instruction, and every path the instruction names must be covered. I keep this bug as a permanent regression case. Every exploit or defect we find becomes a regression test, and that suite is the most valuable file in the repository.",
            "For reporting, the task keeps its history. It moves to a new version, the earlier zero is recorded as a task defect and not as model weakness, and leaderboards that used the old version are labelled with it.",
          ),
          keyPoints: [
            'Three-test rule: oracle 1.0, plausible-wrong 0, lazy 0',
            'Fresh runs across models with intervals before and after',
            'Instruction-vs-test consistency lint',
            'Permanent regression suite',
            'Version bump and recorded history',
          ],
        },
      ],
      takeaway:
        'Zero passes is a symptom. Run the oracle, read the verifier output, label failures into agent, environment, grader and instruction, then fix the biggest bucket.',
    },

    // ───────────────────────── 13. Debug: scaffold ─────────────────────────
    {
      id: 'bch-debug-scaffold',
      title: 'Debug: your number does not match the published one',
      level: 'deep',
      setup:
        'You re-ran a published coding benchmark and got a noticeably lower score than the report. The interviewer wants you to find out why before anyone writes a blog post.',
      steps: [
        {
          id: 'bch-debug-scaffold-1',
          kind: 'open',
          interviewer:
            'Your run gives 58% and the vendor reports 71% for the same model on the same benchmark name. What do you check, in order?',
          modelAnswer: para(
            "I assume the two numbers are not measuring the same thing until shown otherwise. Scores depend on the scaffold, so first the agent harness: SWE-Agent, mini-SWE-agent, Claude Code and Codex CLI are different systems, and benchmarks standardise one scaffold to compare models fairly. Then tool definitions, timeouts, resource limits, number of turns, and the model settings: thinking level and temperature.",
            "Next the benchmark identity. Which version and subset? Verified, Pro public, Lite? A score from last year may not map to the current set, and tasks may have been fixed or dropped. Then retries and number of runs: best of n versus a single run, and whether the vendor's figure is an average or a maximum.",
            "I also check my own side: infrastructure failures counted as agent failures, missing dependencies in my images, and whether grading was re-run on lost pods. To settle it, I would reproduce under their scaffold and settings, report both numbers with my manifest, and say which differences I could not rule out.",
          ),
          keyPoints: [
            'Scaffold/harness difference is the first suspect',
            'Tool definitions, timeouts, resources, turn limits, model settings',
            'Dataset identity and version/subset',
            'Best-of-n vs single run, mean vs max',
            'Own-side infrastructure failures counted as agent failures',
          ],
          code: {
            lang: 'text',
            caption: 'Config diff between the two runs',
            source:
              'setting             vendor          ours\nscaffold            vendor-agent    mini-agent\ntimeout_per_task    60 min          15 min\nmax_turns           unlimited       50\ntrials_per_task     3 (best)        1\ndataset             unspecified     subset v1',
          },
        },
        {
          id: 'bch-debug-scaffold-2',
          kind: 'mcq',
          bridge: 'Given that diff, what is a fair comparison?',
          interviewer: 'Which statement is the most defensible reading of the two numbers?',
          options: [
            {
              text: 'Our harness is worse, so the model is worse than claimed',
              why: 'The claim mixes scaffold, timeout, turns and trials differences; you cannot attribute the 13 points to the model.',
            },
            {
              text: 'The vendor inflated the number',
              why: 'Nothing here shows bad faith. Different scaffolds, limits and best-of-3 can explain a large gap; assuming dishonesty is unsupported.',
            },
            {
              text: 'The numbers are not comparable until scaffold, limits, trials and dataset version are matched',
              why: 'Correct. A fair comparison fixes the harness, timeouts, resources, tool definitions and aggregation rule, and names the benchmark version.',
            },
            {
              text: 'Averaging the two numbers gives the true score',
              why: 'Averaging measurements taken under different conditions yields a number that describes neither.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'bch-debug-scaffold-3',
          kind: 'code-fill',
          bridge: 'Write down what you would record so this question never comes up again.',
          interviewer: 'Fill in two fields of the run manifest.',
          lang: 'yaml',
          template:
            'task_repo_sha: 4be91f0\n___: sha256:0c1d...\nharness_version: 0.4.2\nmodel_id: example-model\n___: 8\nretry_policy: none',
          blanks: [
            ['image_digest', 'image_digests', 'image_digest_per_task'],
            ['trials_per_task', 'trials', 'n_trials', 'trials_per_instance'],
          ],
          explanation:
            'The manifest should carry the git SHA of the task repository, image digest per task, harness version, model ID and date, seeds, trials per task, concurrency, retry policy and cost. Field names here are illustrative; what matters is that a stranger can recompute the number.',
        },
        {
          id: 'bch-debug-scaffold-4',
          kind: 'code-bug',
          bridge: 'One last thing, in your own runner. Retries are inflating your trial count.',
          interviewer: 'Why does a retried trial get counted twice?',
          code: {
            lang: 'python',
            source:
              'import uuid\n\ndef run_trial(task, agent, store):\n    trial_id = uuid.uuid4().hex\n    if store.exists(trial_id):\n        return store.load(trial_id)\n    result = agent.run(task)\n    store.save(trial_id, result)\n    return result',
          },
          bugLines: [4],
          explanation:
            'A random trial ID is different on every retry, so the existence check never hits and finished work is redone and recorded again. Derive the ID deterministically from the task and attempt number so a retry finds the stored result.',
          fixedSource:
            'def run_trial(task, agent, store, attempt):\n    trial_id = f"{task.id}-{attempt}"\n    if store.exists(trial_id):\n        return store.load(trial_id)\n    result = agent.run(task)\n    store.save(trial_id, result)\n    return result',
        },
      ],
      takeaway:
        'The same benchmark name can hide different scaffolds, limits, trials and versions. Match them, record a manifest, and make trial IDs idempotent.',
    },

    // ───────────────────────── 14. Honest reporting ─────────────────────────
    {
      id: 'bch-honest-reporting',
      title: 'Honest reporting and how tasks retire',
      level: 'core',
      setup:
        'The interviewer closes by asking what a trustworthy results page looks like.',
      steps: [
        {
          id: 'bch-honest-reporting-1',
          kind: 'open',
          interviewer:
            'You are asked to publish eval results externally. What must be in the report, and what would you refuse to publish?',
          modelAnswer: para(
            "I want to be able to say a sentence most people in this field cannot: here is a task, here is the check that grades it, here is the exploit suite showing the check holds, here is the run manifest, and here is the interval around the number.",
            "In the report: benchmark name and version, n tasks, number of runs per task, aggregation rule fixed before the run, confidence intervals, pass rate plus pass@k or pass^k where reliability matters, scaffold and harness version, model settings like thinking level and temperature, timeouts and resource limits, cost per task, and the contaminated subset reported separately, not silently dropped. Failure analysis by cause, agent versus environment versus grader versus instruction, is what makes the number interpretable.",
            "I would refuse to publish a single run with no interval, a comparison across harness versions or concurrency levels, a best-of-n quoted as a single-attempt score, or a leaderboard where easy tasks were quietly deleted. Retired tasks stay in the repository with their history.",
          ),
          keyPoints: [
            'Benchmark name, version, n, runs, aggregation rule fixed in advance',
            'Intervals, pass@k and pass^k, cost per task',
            'Scaffold, harness version, settings, timeouts',
            'Contaminated subset reported separately; failure analysis by cause',
            'Refuse single runs, cross-harness comparisons, silent task deletion',
          ],
        },
        {
          id: 'bch-honest-reporting-2',
          kind: 'mcq',
          bridge: 'Retirement is where numbers quietly stop being comparable.',
          interviewer: 'Which maintenance practice lets a score from last quarter still be attributed to the task it was measured on?',
          options: [
            {
              text: 'Editing tasks in place whenever a defect is found',
              why: 'In-place edits with no version mean old scores cannot be tied to the task as it was then.',
            },
            {
              text: 'A version number on the dataset, such as SWE-bench Verified and Pro, or Terminal-Bench 1.0 and 2.0',
              why: 'Correct. The source describes versioning as one of the two maintenance mechanisms, the other being a dated repair pass.',
            },
            {
              text: 'Deleting the tasks that models now pass',
              why: 'Quiet deletion is exactly how a leaderboard stops being comparable across years.',
            },
            {
              text: 'Reporting only the latest score',
              why: 'Without the history and version you cannot tell whether the score moved because of the model or the task.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'bch-honest-reporting-3',
          kind: 'oneword',
          bridge: 'Short one.',
          interviewer:
            'What do you stamp on a dataset so that last quarter\'s score can be attributed to the task set it was measured on?',
          accepted: ['version', 'version number', 'dataset version', 'a version'],
          explanation:
            'A dataset version, as with SWE-bench Verified and Pro or Terminal-Bench 1.0 and 2.0, ties each score to a fixed set of tasks. Combined with the run manifest it makes numbers comparable and auditable.',
        },
        {
          id: 'bch-honest-reporting-4',
          kind: 'code-bug',
          bridge: 'Last: a reporting function that looks harmless.',
          interviewer: 'What does this report hide?',
          code: {
            lang: 'python',
            source:
              'def report(results, contaminated_ids):\n    clean = [r for r in results if r.task_id not in contaminated_ids]\n    return sum(r.passed for r in clean) / len(clean)',
          },
          bugLines: [2],
          explanation:
            'It silently drops the contaminated subset and returns only the clean score, with no n, no interval and no record that tasks were removed. Report the contaminated subset\'s score separately, along with the counts and an interval for each.',
          fixedSource:
            'def report(results, contaminated_ids):\n    clean = [r for r in results if r.task_id not in contaminated_ids]\n    dirty = [r for r in results if r.task_id in contaminated_ids]\n    rate = lambda rs: sum(r.passed for r in rs) / max(len(rs), 1)\n    return {"clean": rate(clean), "n_clean": len(clean), "contaminated": rate(dirty), "n_contaminated": len(dirty)}',
        },
      ],
      takeaway:
        'An honest number comes with a version, n, an interval, a manifest and a failure analysis, and nothing was silently deleted.',
    },
  ],
}
