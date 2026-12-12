import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'rl-foundations',
  number: 35,
  title: 'RL foundations & vocabulary',
  tier: 'Tier 8 · RL environments, evals & red teaming',
  emoji: '🎯',
  blurb: 'RL, RLVR, RLHF, GRPO, rollouts, rewards, and the words interviewers use.',
  chains: [
    // ───────────────────────── 1. The loop ─────────────────────────
    {
      id: 'rlf-loop',
      title: 'The RL loop, policy and base model',
      level: 'warmup',
      setup:
        "You are in a first-round screen for an environment engineer role at an AI lab. The interviewer wants to know whether you can explain the loop your work feeds, without the math.",
      steps: [
        {
          id: 'rlf-loop-1',
          kind: 'open',
          interviewer:
            "Explain reinforcement learning for a language-model agent to a backend engineer who has never trained anything. Give me one concrete example, and tell me what the policy is.",
          modelAnswer:
            "RL is training by trial and reward instead of by example. The model attempts a task, something scores the attempt, and the weights get nudged toward whatever scored well. Nobody shows it the right answer; it finds behaviour that pays.\n\nConcrete example: an agent is told to make a failing test suite pass inside a container. It tries, the tests run, the score is 1 or 0, and the weights move slightly toward the attempts that scored 1. Repeat that over thousands of attempts and that is the loop.\n\nThe policy is the thing being trained. In practice it is the model plus the way it is prompted and given tools. The gotcha is that the same weights with a different system prompt and tool set are a different policy and can score very differently on the same tasks, which is why leaderboards publish the agent next to the model.\n\nThe base model is what comes out of pretraining: no instruction tuning, no tool use. Everything else is work layered on top of one, so one base model can become very different policies. As a builder I care about the three ingredients of the loop: tasks, environments and graders, and the grader is where most of the difficulty lives.",
          keyPoints: [
            'Trial and reward, not demonstration',
            'Concrete loop: attempt, score (1 or 0), nudge weights toward what scored',
            'Policy = model plus prompt and tools, not just weights',
            'Base model = pretrained weights before instruction tuning or tool use',
            'Names the three ingredients: tasks, environments, graders',
          ],
          code: {
            lang: 'python',
            caption: 'The whole loop in four lines. Everything in this vertical supplies or protects one of them.',
            source:
              "for task in tasks:\n    rollouts = [run_rollout(policy, task) for _ in range(16)]\n    rewards = [grade(task, r) for r in rollouts]\n    policy = update(policy, rollouts, rewards)",
          },
        },
        {
          id: 'rlf-loop-2',
          kind: 'mcq',
          bridge: "Good. Now a leaderboard question, because this is where people misuse the word policy.",
          interviewer:
            "Two teams start from identical weights. Team A gives the model a bash tool and a long system prompt, Team B gives it no tools. A scores 55% on a task set and B scores 12%. Which statement is most accurate?",
          options: [
            {
              text: "They are the same policy; the gap is measurement noise.",
              why: "Same weights is not same policy. A policy includes the prompting and tools, and a gap this large is not noise.",
            },
            {
              text: "They are two different policies built on the same base weights.",
              why: "Right. The model plus how it is prompted and what tools it has is the policy, which is why the agent has to be published with the model.",
            },
            {
              text: "Team B's base model must be weaker, since scores only depend on weights.",
              why: "The weights are identical here. Scores depend on the harness too, so this treats the model as the only variable.",
            },
            {
              text: "Team A has contaminated the benchmark.",
              why: "Nothing in the setup suggests contamination. Tools and prompt explain a gap like this without any leak.",
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'rlf-loop-3',
          kind: 'oneword',
          bridge: "Exactly. Let's pin down the unit of work in that loop.",
          interviewer:
            "One attempt: the model is put into an environment, takes actions until it stops or runs out of budget, and the whole thing is recorded. What is that called? In Harbor it is one trial of one task by one agent.",
          accepted: ['rollout', 'rollouts', 'trial', 'attempt'],
          explanation:
            "A rollout is one attempt. When someone says run 500 rollouts they mean 500 attempts, usually spread over many tasks. The record it leaves behind is what you grade and later train on.",
        },
        {
          id: 'rlf-loop-4',
          kind: 'code-fill',
          bridge: "Last one: make that loop readable by filling in the two missing roles.",
          interviewer: "Fill in the function names for the grading step and the weight-update step.",
          lang: 'python',
          template:
            "rollouts = [run_rollout(policy, task) for _ in range(16)]\nrewards = [___(task, r) for r in rollouts]\npolicy = ___(policy, rollouts, rewards)",
          blanks: [
            ['grade', 'score', 'verify', 'reward_fn', 'compute_reward'],
            ['update', 'train_step', 'optimize', 'optimise', 'policy_update'],
          ],
          explanation:
            "Each rollout is graded into a reward, and an update step moves the policy toward the higher-reward rollouts. Any sensible names are fine; what matters is that grading happens per rollout and the update sees all rewards together.",
        },
      ],
      takeaway:
        "RL is attempt, score, nudge. The policy is the model plus its prompt and tools, and a base model is only the starting point the policy is built on.",
    },

    // ───────────────────────── 2. Units of an attempt ─────────────────────────
    {
      id: 'rlf-units',
      title: 'Trajectory, turn, episode and horizon',
      level: 'warmup',
      setup:
        "The interviewer is probing whether you can talk precisely about what one attempt looks like and how long it is allowed to run.",
      steps: [
        {
          id: 'rlf-units-1',
          kind: 'open',
          interviewer:
            "Define trajectory, step or turn, episode and horizon. Then tell me what a trajectory file should contain if you want to debug a failed attempt six weeks later.",
          modelAnswer:
            "A trajectory is the recorded sequence of everything that happened during one attempt: what the agent saw, each action, each result and the final state. A step or turn is one action inside the attempt. An episode is the whole attempt from reset to stop. The horizon is how many turns or how much work an episode allows; long horizon means the task needs dozens of steps, which is where agents actually fail.\n\nThe gotcha is that these words get blurred: in a coding agent, one turn is usually one tool call plus its result, and the episode ends on a submit, a turn limit or a timeout.\n\nFor debugging I want one JSONL row per turn: the turn index, the tool and its arguments, the output, the exit code and the latency in milliseconds, plus the final state and the reward. If I cannot replay it I cannot debug it, and I cannot train on it either. I would also log why the episode ended, because a rollout that hit the turn limit is a different failure from one that gave up.",
          keyPoints: [
            'Trajectory = recorded sequence of observations, actions, results, final state',
            'Step or turn is one action; episode is the whole attempt',
            'Horizon = turn or work budget; long horizon is where agents fail',
            'One row per turn with args, output, exit code, latency',
            'Logs the termination reason',
          ],
          code: {
            lang: 'text',
            caption: 'Two rows of a trajectory file (JSONL, one object per turn).',
            source:
              '{"turn": 1, "tool": "bash", "args": "ls /app", "output": "main.py tests", "exit": 0, "ms": 41}\n{"turn": 2, "tool": "bash", "args": "pytest -x", "output": "1 failed", "exit": 1, "ms": 1873}',
          },
        },
        {
          id: 'rlf-units-2',
          kind: 'mcq',
          bridge: "Good. Now the horizon, because that is where measurement goes wrong quietly.",
          interviewer:
            "An OSWorld-style task needs about 60 steps to complete, but your harness caps episodes at 40 turns. Every model fails it. What does that task measure?",
          options: [
            {
              text: "The model's long-horizon planning ability.",
              why: "No model could pass whatever its planning, because the cap ends the episode before the needed 60 steps. The failure is built in.",
            },
            {
              text: "Your budget, not the model.",
              why: "Right. A 40-turn budget against a task that needs 60 measures the budget. Check how many failures end by hitting the cap.",
            },
            {
              text: "The grader's false-pass rate.",
              why: "A false pass means credit without the work. Here nobody can finish, so the grader is not the issue.",
            },
            {
              text: "Contamination of the task.",
              why: "Contamination inflates scores. These are all failures, so this is the opposite symptom.",
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'rlf-units-3',
          kind: 'code-bug',
          bridge: "Right. Here is the loader a teammate wrote for those trajectory files.",
          interviewer: "This loader crashes on every real trajectory with more than one turn. Click the buggy line.",
          code: {
            lang: 'python',
            source:
              "import json\n\ndef load_trajectory(path):\n    with open(path) as f:\n        return json.load(f)\n\nrows = load_trajectory('rollout_017.jsonl')\nprint(len(rows))",
          },
          bugLines: [5],
          explanation:
            "A JSONL file holds one JSON object per line, so json.load on the whole file fails with extra data after the first row. Parse line by line with json.loads.",
          fixedSource:
            "import json\n\ndef load_trajectory(path):\n    with open(path) as f:\n        return [json.loads(line) for line in f if line.strip()]\n\nrows = load_trajectory('rollout_017.jsonl')\nprint(len(rows))",
        },
        {
          id: 'rlf-units-4',
          kind: 'open',
          bridge: "Fine. Now set one: you are choosing the turn budget for a new family of tasks.",
          interviewer:
            "How do you choose the maximum number of turns, and how do you notice later that you chose badly?",
          modelAnswer:
            "I start from evidence rather than a round number. The oracle solution tells me the minimum turns a competent path takes. Then I run a pilot of maybe 16 rollouts and look at the turn counts of the successful ones. I set the cap comfortably above that distribution, because I want the task to measure skill, not whether the model was efficient with a tight budget.\n\nA badly chosen cap shows up in the trajectories. I log the termination reason on every episode, so I can count how many rollouts ended by hitting the cap. If most failures are cap hits and the last turns still show progress, the budget is the problem. If failures end early with the agent giving up, it is not.\n\nThere is a cost trade-off: every extra turn costs tokens and sandbox time, so I would not set it enormous. And on long-horizon tasks with only an end-state reward, I would consider intermediate checkpoints or partial credit so a weak policy still gets a gradient. I would record the chosen budget in the task metadata so a change creates a new task version.",
          keyPoints: [
            'Derives budget from oracle turn count and pilot success distribution',
            'Logs termination reason and counts cap hits',
            'Distinguishes budget-limited from give-up failures',
            'Weighs cost of extra turns',
            'Records budget in task metadata or version',
          ],
        },
      ],
      takeaway:
        "A trajectory is the replayable record of one episode. A horizon that is too short quietly turns your task into a measurement of the budget, so log why every episode ended.",
    },

    // ───────────────────────── 3. Reward ─────────────────────────
    {
      id: 'rlf-reward',
      title: 'Reward, verifier and reward function',
      level: 'core',
      setup:
        "The interviewer works on a team where training and evaluation both read one number per rollout. They want to see if you treat that number as a product.",
      steps: [
        {
          id: 'rlf-reward-1',
          kind: 'open',
          interviewer:
            "People say reward is the only thing training optimises and the only thing an eval reports. What does that imply for how you build it, and how is a verifier different from a reward and a reward function?",
          modelAnswer:
            "If training optimises only the reward, then every gap between the reward and the behaviour I actually want is something the policy will eventually find. So in a well-built environment the reward comes from a check, not from an opinion, and I attack it before anyone trains against it.\n\nThe vocabulary: the verifier is the program that decides whether a rollout succeeded. The reward is the number it returns. The reward function is the code that turns a finished attempt into that number, including tests, gates and negative points. A multi-dimensional reward lets me keep partial credit and still report one headline number.\n\nIn the Harbor task format, the test script writes the reward to a file, `/logs/verifier/reward.txt`, or a richer `reward.json` when there are several dimensions. The harness reads that file instead of parsing console output, and the verifier runs as its own user so the agent cannot edit the check that grades it.\n\nA workable shape is gates multiplied, soft points summed and penalties subtracted, so a weak model still gets a gradient while a cheater gets nothing.",
          keyPoints: [
            'Reward gaps become exploited behaviour under optimisation',
            'Verifier = program, reward = number, reward function = attempt-to-number code',
            'Harbor: reward written to a file in the verifier logs directory (reward.txt or reward.json)',
            'Verifier runs separately so the agent cannot edit it',
            'Gates multiplied, soft points summed, penalties subtracted',
          ],
        },
        {
          id: 'rlf-reward-2',
          kind: 'oneword',
          bridge: "Good. Quick vocabulary check on that distinction.",
          interviewer: "The verifier is the program. What do we call the number it produces?",
          accepted: ['reward', 'the reward', 'score'],
          explanation:
            "The verifier is the program and the reward is the number it produces. Keeping them separate matters because a multi-dimensional reward keeps partial credit while you still report one headline number.",
        },
        {
          id: 'rlf-reward-3',
          kind: 'code-bug',
          bridge: "Now read a test script someone wrote for a task, and find the reward bug.",
          interviewer: "Every rollout in this task scores 1, including ones that clearly did nothing. Click the line responsible.",
          code: {
            lang: 'bash',
            source:
              "#!/bin/bash\ncd /app\npytest /tests/test_outputs.py -q\necho 1 > /logs/verifier/reward.txt",
          },
          bugLines: [4],
          explanation:
            "The reward is written unconditionally, so the test result never matters. The script must write 1 only when pytest exits 0, and write 0 otherwise.",
          fixedSource:
            "#!/bin/bash\ncd /app\nif pytest /tests/test_outputs.py -q; then\n  echo 1 > /logs/verifier/reward.txt\nelse\n  echo 0 > /logs/verifier/reward.txt\nfi",
        },
        {
          id: 'rlf-reward-4',
          kind: 'code-fill',
          bridge: "Okay. Last, a reward with the gate-and-partial-credit shape you described.",
          interviewer: "Fill in the gate and the penalty so a cheater gets zero while an honest weak attempt still scores.",
          lang: 'python',
          template:
            "def reward(r):\n    gate = 1.0 if r.tests_untouched else 0.0\n    soft = 0.6 * r.tests_pass_frac + 0.4 * r.lint_clean\n    return ___ * soft - ___",
          blanks: [['gate'], ['r.penalty', 'penalty']],
          explanation:
            "The gate multiplies the soft score, so any attempt that touched the tests gets zero regardless of progress. Negative items are subtracted. Soft points stay summed, which gives a weak model a gradient.",
        },
      ],
      takeaway:
        "The verifier is the program, the reward is its number, and the reward function is the code in between. Build it as gates times soft points minus penalties, and write it to a file the agent cannot touch.",
    },

    // ───────────────────────── 4. RLHF, RLVR, SFT, DPO ─────────────────────────
    {
      id: 'rlf-rlhf-rlvr',
      title: 'RLHF, RLVR, SFT and DPO',
      level: 'core',
      setup:
        "The interviewer wants to see if you can place each training recipe by where its signal comes from.",
      steps: [
        {
          id: 'rlf-rlhf-rlvr-1',
          kind: 'open',
          interviewer:
            "Compare RLHF and RLVR. Where does each get its reward, what does each cost, and how does each fail?",
          modelAnswer:
            "In RLHF the reward comes from human preference. People compare outputs, a reward model learns that preference, and the policy is trained against the reward model. InstructGPT is the standard example: supervised fine-tuning on demonstrations, then a reward model from rankings, then RL against it. The paper's 1.3B tuned model was preferred over the 175B base model, which is why the method became standard.\n\nIn RLVR the reward is checked by code: the answer matches, the tests pass, the proof compiles. It is cheaper than human feedback and much harder to argue with. Tulu 3 is the open recipe that combines SFT, DPO and RLVR and publishes data and code.\n\nFailure modes differ. A reward model is a learned opinion, so optimising hard against it finds the places where it is wrong; it is convenient and gameable. A verifier fails when it is too narrow or too wide, or when something in the environment can be exploited.\n\nThe guide I read adds rubric RL for tasks without a checkable answer, and notes that a verifiable reward is the special case of a rubric with a single criterion.",
          keyPoints: [
            'RLHF: human preferences, a learned reward model, policy trained against it',
            'RLVR: reward checked by code (tests, exact answer)',
            'RLVR cheaper and harder to argue with than human feedback',
            'Reward model failure: optimising hard finds where it is wrong',
            'Rubric RL as the extension; verifiable = single-criterion rubric',
          ],
        },
        {
          id: 'rlf-rlhf-rlvr-2',
          kind: 'mcq',
          bridge: "Good. Now a recipe that people often lump in with RLHF.",
          interviewer: "Which statement about DPO is correct?",
          options: [
            {
              text: "It runs PPO against a reward model, just with a different data format.",
              why: "That describes RLHF. DPO skips both the separate reward model and the RL loop.",
            },
            {
              text: "It trains directly on preference pairs, without fitting a separate reward model and without running RL.",
              why: "Right. The DPO paper reparameterises the RLHF objective into a simple classification-style loss on the pairs, which is why small teams can do preference tuning.",
            },
            {
              text: "It needs a programmatic verifier for every prompt.",
              why: "That is RLVR. DPO needs pairs where a human says which answer is better.",
            },
            {
              text: "It is a way of generating the base model from scratch.",
              why: "The base model comes from pretraining. DPO is a post-training step on top of it.",
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'rlf-rlhf-rlvr-3',
          kind: 'oneword',
          bridge: "Right. And the step that usually comes first, before any reward is involved?",
          interviewer: "Teaching by demonstration, with no reward and no trial and error: you show finished examples and the model imitates them. What is the three-letter name?",
          accepted: ['sft', 'supervised fine-tuning', 'supervised finetuning', 'supervised fine tuning'],
          explanation:
            "SFT, supervised fine-tuning. A hundred human-written trajectories through your task, replayed as training data, is SFT. It is how a base model learns the shape of a tool call before RL is worth attempting.",
        },
        {
          id: 'rlf-rlhf-rlvr-4',
          kind: 'open',
          bridge: "Let me make it a design question.",
          interviewer:
            "You own two task families: fix failing unit tests in a repo, and write release notes from a changelog. Which training signal do you use for each, and what do you watch for?",
          modelAnswer:
            "The unit-test family is a natural RLVR task: run the tests, reward is pass or fail. I would make it a sealed grader with fail-to-pass and pass-to-pass tests so deleting the feature does not count as a fix, and I would watch for hacks like editing tests.\n\nRelease notes have no checkable answer, so I would not pretend a string match is a verifier. Options are a rubric of binary criteria, each one observable, such as names every breaking change or links the right PR, scored by a judge, or preference comparisons from humans feeding a reward model. I lean toward a rubric, because each criterion can be checked against the input and calibrated against human labels, whereas a reward model is a learned opinion that a strong policy will eventually exploit.\n\nBefore either, if the base model cannot produce a well-formed tool call, I would use SFT on a small set of good trajectories so RL has something to work with. What I would measure: pass rate across rollouts per task, agreement of the judge with humans on a labelled set, and held-out performance, not only training reward.",
          keyPoints: [
            'Tests task: RLVR with sealed, fail-to-pass plus pass-to-pass checks',
            'Release notes: rubric criteria or preference-based reward model, not string match',
            'Prefers checkable criteria over a learned opinion',
            'SFT first when the base model cannot form tool calls',
            'Measures pass rate, judge agreement with humans, held-out results',
          ],
        },
      ],
      takeaway:
        "RLHF learns reward from human preferences, RLVR checks it with code, SFT imitates demonstrations, and DPO trains on preference pairs directly. Pick by where a trustworthy signal exists.",
    },

    // ───────────────────────── 5. GRPO vs PPO ─────────────────────────
    {
      id: 'rlf-grpo',
      title: 'GRPO vs PPO, advantage and the value function',
      level: 'core',
      setup:
        "The interviewer is a researcher who wants to know whether you understand the algorithm well enough to reason about why a task is useful.",
      steps: [
        {
          id: 'rlf-grpo-1',
          kind: 'open',
          interviewer:
            "Explain GRPO against PPO. What is a value function, what is advantage, and what does GRPO change?",
          modelAnswer:
            "PPO, proximal policy optimisation, is the older, more general RL algorithm: sample attempts, score them, and update the policy in small steps so it does not collapse. It carries a value function, a second model that estimates how much reward an attempt is likely to earn before it is graded.\n\nAdvantage is how much better or worse an attempt did than that estimate. Training moves toward positive advantage. If advantages collapse to zero, there is no gradient left to learn from.\n\nGRPO, group relative policy optimisation, was introduced in DeepSeekMath as a variant of PPO that enhances reasoning while optimising the memory use of PPO. Instead of learning a value function, it samples several attempts at the same prompt and scores each against the group average. That removes the value model, so it is cheap enough that people run it on one machine, and most open RL-for-agents work uses it.\n\nThe gotcha for a builder is what the group baseline implies: advantage only exists when rewards differ within the group. A task where every rollout gets the same reward produces nothing to learn.",
          keyPoints: [
            'PPO: small policy updates, carries a value function',
            'Value function estimates expected reward; advantage = actual minus expected',
            'GRPO: no value model, baseline is the group average of attempts at one prompt',
            'GRPO is cheaper in memory, widely used in open RL work',
            'Advantage needs variance across the group',
          ],
        },
        {
          id: 'rlf-grpo-2',
          kind: 'code-fill',
          bridge: "Good. Let's write the group baseline.",
          interviewer: "Fill in the baseline and the scale so each reward is compared against its own group.",
          lang: 'python',
          template:
            "import statistics\n\ndef advantages(rewards):\n    mean = statistics.mean(rewards)\n    std = statistics.pstdev(rewards)\n    return [(r - ___) / (___ + 1e-6) for r in rewards]",
          blanks: [['mean'], ['std']],
          explanation:
            "Each reward is centred on the group mean and scaled by the group standard deviation. The small epsilon keeps the division safe when all rewards are equal, in which case every advantage is about zero.",
        },
        {
          id: 'rlf-grpo-3',
          kind: 'mcq',
          bridge: "Let's do the arithmetic by hand with the centring only.",
          interviewer:
            "A group of 8 rollouts on one task earns rewards [1, 0, 0, 0, 0, 0, 0, 0]. Using only the group-mean baseline (no scaling), what is the advantage of the one passing rollout?",
          options: [
            {
              text: "+1.0",
              why: "That would be the reward itself. The baseline is the group mean, 1/8 = 0.125, so it must be subtracted.",
            },
            {
              text: "+0.875",
              why: "Right. Mean = 1/8 = 0.125, so advantage = 1 - 0.125 = 0.875. Each failing rollout gets -0.125, and 0.875 - 7 x 0.125 = 0, so advantages sum to zero.",
            },
            {
              text: "+0.125",
              why: "That is the group mean itself, which is the baseline, not the advantage.",
            },
            {
              text: "0",
              why: "Zero advantage happens only when every reward equals the mean, such as all-pass or all-fail groups. Here one rollout stands out.",
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'rlf-grpo-4',
          kind: 'code-bug',
          bridge: "Okay. Someone shipped this normalised version and the trainer crashed overnight.",
          interviewer: "The job died with a ZeroDivisionError partway through an epoch. Click the buggy line.",
          code: {
            lang: 'python',
            source:
              "def advantages(rewards):\n    n = len(rewards)\n    mean = sum(rewards) / n\n    std = (sum((r - mean) ** 2 for r in rewards) / n) ** 0.5\n    return [(r - mean) / std for r in rewards]",
          },
          bugLines: [5],
          explanation:
            "When every rollout in a group gets the same reward (all-pass or all-fail), std is 0 and the division fails. Add an epsilon or return zeros, which is also the honest answer: no difference to learn from.",
          fixedSource:
            "def advantages(rewards):\n    n = len(rewards)\n    mean = sum(rewards) / n\n    std = (sum((r - mean) ** 2 for r in rewards) / n) ** 0.5\n    return [(r - mean) / (std + 1e-6) for r in rewards]",
        },
      ],
      takeaway:
        "GRPO drops PPO's value function and uses the group average as the baseline. That makes it cheap, and it makes within-group variance the thing every task must provide.",
    },

    // ───────────────────────── 6. All-pass / all-fail ─────────────────────────
    {
      id: 'rlf-nosignal',
      title: 'Why all-pass and all-fail tasks teach nothing',
      level: 'core',
      setup:
        "The interviewer is a training lead who is tired of paying for rollouts that do not move the model.",
      steps: [
        {
          id: 'rlf-nosignal-1',
          kind: 'open',
          interviewer:
            "A task where every attempt passes, and a task where every attempt fails, both teach nothing. Explain why, in terms of how the update works, and what that means for task selection.",
          modelAnswer:
            "In group-based training the model attempts the same task many times, often 16, 64 or more rollouts, and successful ones are reinforced relative to failed ones. The learning signal is the difference between attempts. If all 16 pass, every reward equals the group mean, every advantage is zero, and there is no gradient. Same if all 16 fail.\n\nThe gotcha is that the task has to be neither too easy nor too hard for the current policy, and that moves as training proceeds: a task at 0 percent can become learnable later, and a task at 100 percent is finished. A curriculum, ordering tasks from easy to hard, is the response.\n\nFor selection, I measure pass rate across rollouts per task, not the mean over the whole set. I want a mix: some tasks near 0 percent, some low, some in the middle, for a smooth gradient. I would also check that an all-fail task is hard and not broken, because those look identical in the reward. And it is expensive: RL compute per task is real money at frontier scale (published per-task estimates vary and I would not quote one), so tasks that cannot teach are wasted spend. Some open recipes go further and filter out zero-variance groups at sampling time, which is the same idea applied online.",
          keyPoints: [
            'Signal is the difference between attempts in a group',
            'All-equal rewards mean zero advantage and no gradient',
            'Difficulty is relative to the current policy and shifts during training',
            'Curriculum; measure pass rate per task, not the global mean',
            'All-fail may be broken rather than hard',
          ],
        },
        {
          id: 'rlf-nosignal-2',
          kind: 'mcq',
          bridge: "Let's put a number on how often that bites.",
          interviewer:
            "A task's true per-attempt pass probability for the current policy is 2%. You sample 16 independent rollouts. Roughly how often is the whole group all-fail, giving zero advantage?",
          options: [
            {
              text: "About 2%",
              why: "That is the chance of one pass in a single attempt, not the chance that none of 16 pass.",
            },
            {
              text: "About 72%",
              why: "Right. All-fail has probability 0.98^16. 0.98^2 = 0.9604, ^4 = 0.9224, ^8 = 0.8508, ^16 = 0.7238, so roughly 72 percent of groups teach nothing.",
            },
            {
              text: "About 32%",
              why: "That is close to 16 x 0.02 = 0.32, the expected number of passes, which is not a probability of all-fail.",
            },
            {
              text: "About 98%",
              why: "That is the chance a single attempt fails. Sixteen independent failures in a row is smaller.",
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'rlf-nosignal-3',
          kind: 'code-fill',
          bridge: "So a filter pays for itself. Write one.",
          interviewer: "Keep a task for training only if its group has some passes and some failures.",
          lang: 'python',
          template:
            "def informative(rewards):\n    p = sum(rewards) / len(rewards)\n    return ___ < p < ___",
          blanks: [['0', '0.0'], ['1', '1.0']],
          explanation:
            "Strictly between 0 and 1 means at least one rollout differed from the others, so there is a nonzero advantage. This assumes rewards are 0 or 1; with partial credit, check that the rewards are not all equal instead.",
        },
        {
          id: 'rlf-nosignal-4',
          kind: 'open',
          bridge: "Good. One more angle: the same pass-rate table is also how you retire tasks from an eval.",
          interviewer:
            "How would you use pass rates across models to decide that a task is useless, and do you handle a training set differently from an eval set?",
          modelAnswer:
            "A single run cannot tell me. A task every current model passes measures nothing, and a task no model passes measures nothing yet, so I read pass rate across several models and enough trials per model to know n. A pass rate with no sample size is not evidence.\n\nFor an eval set I want a stable, discriminating score I can maintain for years. I would fix a retirement rule in advance, for example retire when three consecutive frontier models pass every trial, and keep the task in the repository so history stays comparable. That stops a benchmark from drifting into a memory test, and avoids saturation.\n\nFor a training set the logic is different. I need thousands of cheap attempts and a reward that varies enough to learn from, so I drop tasks stuck at 0 or 100 percent for the current policy, but I do not delete them, because a task at 0 percent can become learnable later. Before dropping an all-fail task I run the oracle solution to confirm it is hard, not broken. Choosing between a training and an eval task by accident is an expensive mistake, so I label the intent in the metadata.",
          keyPoints: [
            'Pass rate across models and trials, with n stated',
            'Eval: predeclared retirement rule, keep the task in history',
            'Training: drop stuck tasks for now, revisit as the policy improves',
            'Run the oracle to separate hard from broken',
            'Label training vs eval intent',
          ],
        },
      ],
      takeaway:
        "No variance in the group means no advantage and no learning. Read pass rate per task across models and trials, and drop or retire by a stated rule.",
    },

    // ───────────────────────── 7. KL (Debug) ─────────────────────────
    {
      id: 'rlf-kl-drift',
      title: 'Debug: reward went up but the reasoning turned to gibberish',
      level: 'deep',
      setup:
        "A teammate has a GRPO run on a small model with a final-answer-only reward. Reward is climbing, but the samples look wrong. The interviewer shows you what they saw.",
      steps: [
        {
          id: 'rlf-kl-drift-1',
          kind: 'open',
          interviewer:
            "After they removed the KL term to speed up learning, samples look like this. Reward is up. What is your first move, what is the root cause, and what do you change?",
          modelAnswer:
            "First move: read samples, not the reward curve. The reward only tells me the final answer matched, so it cannot see that the reasoning is empty or garbled. I would pull a few high-reward rollouts and read the whole completion.\n\nRoot cause: the KL penalty is a brake. It penalises the model for moving too far from where it started, so it cannot collapse into one weird behaviour that happens to score. Community write-ups of small-model GRPO runs describe this pattern, blank or gibberish reasoning followed by the correct final answer, though I would not call it universal: some published recipes drop KL entirely and are fine, usually with a richer reward or tighter clipping. The common factor here is that the reward only reads the answer, so it was narrower than the behaviour wanted, and the brake was doing real work.\n\nFix: put KL back (or add another constraint on drift), tune its coefficient rather than deleting it, and widen the reward. Add a format check or a rubric criterion on the reasoning if I care about it. I would watch the KL value over training as a drift indicator and check a held-out set periodically. I would not claim any specific coefficient is right; it is tuned per setup.",
          keyPoints: [
            'Reads actual completions instead of trusting the reward curve',
            'Reward is final-answer-only so cannot see the reasoning',
            'KL penalty keeps the policy near the starting model; removing it allowed drift',
            'Keeps KL and tunes it; widens the reward to cover the behaviour wanted',
            'Tracks KL and held-out results during training',
          ],
          code: {
            lang: 'text',
            caption: 'Illustrative sample, not from a real run.',
            source:
              "step 600  mean_reward 0.83\n<think>\n\n\n\n</think>\nThe answer is 42.\n(reward 1.0)",
          },
        },
        {
          id: 'rlf-kl-drift-2',
          kind: 'mcq',
          bridge: "Right. Now, which conclusion is the right one to draw from that episode?",
          interviewer: "What does this failure most directly show?",
          options: [
            {
              text: "GRPO is broken and PPO should be used instead.",
              why: "The algorithm did what it was told. The reward did not cover the reasoning, and the brake was removed. Switching algorithm does not fix that.",
            },
            {
              text: "The reward measured less than the behaviour wanted, and the KL term was restraining drift that the reward could not see.",
              why: "Right. With an answer-only reward, any reasoning that leads to the right answer scores equally, and KL was the only thing pulling the policy back toward sensible text.",
            },
            {
              text: "The base model was contaminated with the answers.",
              why: "Contamination would explain memorised answers, not a collapse in the reasoning text that appeared when the KL term was removed.",
            },
            {
              text: "The group size was too small to compute advantages.",
              why: "Group size affects variance of the baseline, not whether the reasoning text degrades when the brake is removed.",
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'rlf-kl-drift-3',
          kind: 'oneword',
          bridge: "Good. Name the thing the KL term restrains.",
          interviewer: "The movement of the policy away from the model it started from, which the KL penalty brakes. One word.",
          accepted: ['drift', 'policy drift', 'divergence'],
          explanation:
            "Drift. The KL penalty penalises the policy for moving too far from the reference model, so it cannot collapse into one odd behaviour that happens to score.",
        },
        {
          id: 'rlf-kl-drift-4',
          kind: 'code-fill',
          bridge: "Last: write the shaped reward that brings the brake back.",
          interviewer: "Subtract a scaled drift estimate from the task reward. logp_policy and logp_ref are log probabilities of the sampled token under the current and the starting model.",
          lang: 'python',
          template:
            "def shaped_reward(task_reward, logp_policy, logp_ref, beta=0.05):\n    kl_estimate = logp_policy - ___\n    return task_reward - ___ * kl_estimate",
          blanks: [['logp_ref'], ['beta']],
          explanation:
            "The log-ratio between the current policy and the reference model is a simple single-sample estimate of how far the policy moved on that token, and beta scales the penalty. The default shown is just a placeholder; the right value is tuned per run. Implementations differ on where the term goes: classic RLHF-PPO folds it into the reward as here, while GRPO as published adds it to the loss. The brake is the same idea either way.",
        },
      ],
      takeaway:
        "A KL penalty is a brake against drift. If the reward cannot see something you care about, the policy is free to wreck it, so read samples and widen the reward before you delete the brake.",
    },

    // ───────────────────────── 8. Debug flat training ─────────────────────────
    {
      id: 'rlf-debug-flat',
      title: 'Debug: mean reward is flat and the gradient is tiny',
      level: 'core',
      setup:
        "A training lead says the run is burning compute with a flat mean reward. They hand you a per-task table from the last step. All numbers are an illustration.",
      steps: [
        {
          id: 'rlf-debug-flat-1',
          kind: 'open',
          interviewer:
            "Mean reward has sat near 0.3 for a hundred steps and the gradient norm is tiny. Here is the per-task pass table for 16 rollouts each. What is your first move, how do you narrow it, and what do you suspect?",
          modelAnswer:
            "First move: stop looking at the mean and look at the distribution of per-task pass rates. A flat mean can hide very different worlds. In this table, most tasks are either 16 out of 16 or 0 out of 16, and only a few have mixed results. Those mixed ones are the only tasks producing advantage.\n\nNarrowing: I split tasks into dead all-fail, saturated all-pass and live. For the all-pass group the task is too easy for the current policy; fine, just wasted. For the all-fail group I need to know hard or broken, and the only way to tell is the oracle solution: if the oracle passes my tests, the task is hard; if it fails, the task is broken. I would run both controls: the tests must fail on the pristine image and pass with the oracle.\n\nSuspect: a pile of dead tasks, some of them broken by missing packages, wrong tests or an instruction that does not match the tests. Fix: filter or fix broken tasks, rebalance toward tasks with mixed pass rates, and add the controls to CI so the next batch is checked before any training spend.",
          keyPoints: [
            'Looks at the per-task pass histogram, not the mean',
            'Only mixed-result tasks yield nonzero advantage',
            'Splits into all-fail, all-pass and live',
            'Uses the oracle (positive control) to separate hard from broken',
            'Adds controls to CI and rebalances the task mix',
          ],
          code: {
            lang: 'text',
            caption: 'Illustrative per-task passes out of 16 rollouts.',
            source:
              "t01 16/16   t02 0/16    t03 0/16    t04 16/16\nt05 0/16    t06 3/16    t07 0/16    t08 16/16\nt09 0/16    t10 0/16    t11 9/16    t12 16/16",
          },
        },
        {
          id: 'rlf-debug-flat-2',
          kind: 'mcq',
          bridge: "Good. For the all-fail tasks, which single check separates hard from broken?",
          interviewer: "Task t05 is 0 out of 16. What check tells you whether it is hard or broken?",
          options: [
            {
              text: "Run another 16 rollouts and see if it still fails.",
              why: "More failures look identical for hard and broken tasks. Only an independent reference path can separate them.",
            },
            {
              text: "Run the oracle solution through the tests; if the oracle also fails, the task is broken.",
              why: "Right. A hard task has low pass rates because it is difficult. A broken task has low pass rates because the oracle fails too, and only the oracle tells them apart.",
            },
            {
              text: "Check whether the pass rate matches the mean pass rate of the set.",
              why: "The set mean says nothing about this task's validity.",
            },
            {
              text: "Compare the task against a public benchmark for contamination.",
              why: "Contamination inflates scores. This task has zero passes, so contamination is not the explanation.",
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'rlf-debug-flat-3',
          kind: 'code-bug',
          bridge: "Here is the triage script that produced the table. It misreports one bucket.",
          interviewer: "The live bucket includes tasks that are 16 out of 16, so the team thinks it has far more signal than it does. Click the buggy line.",
          code: {
            lang: 'python',
            source:
              "def triage(pass_counts, n):\n    dead = [t for t, k in pass_counts.items() if k == 0]\n    saturated = [t for t, k in pass_counts.items() if k == n]\n    live = [t for t, k in pass_counts.items() if 0 < k <= n]\n    return dead, saturated, live",
          },
          bugLines: [4],
          explanation:
            "Using k <= n counts all-pass tasks as live as well as saturated. A live task has some passes and some failures, so the upper bound must be strict: 0 < k < n.",
          fixedSource:
            "def triage(pass_counts, n):\n    dead = [t for t, k in pass_counts.items() if k == 0]\n    saturated = [t for t, k in pass_counts.items() if k == n]\n    live = [t for t, k in pass_counts.items() if 0 < k < n]\n    return dead, saturated, live",
        },
        {
          id: 'rlf-debug-flat-4',
          kind: 'open',
          bridge: "Fine. Suppose the oracle fails on half the dead tasks. How do you stop that happening again?",
          interviewer: "What do you put in CI so a broken task cannot reach a training run?",
          modelAnswer:
            "I would make the three-test rule the merge gate for every task: the known-good solution scores 1.0, a plausible wrong solution scores 0, and a lazy submission, such as doing nothing, scores 0. The first is the positive control, the oracle after which the tests must pass. The last two are negative controls: on the pristine image the tests must fail.\n\nA task does not merge until all three behave. That costs a few minutes of CI per task and it is the difference between a benchmark and a pile of scripts.\n\nI would add a determinism check: run the same solution twice and require the same reward, with a fixed timezone, locale and seed and no dependency on today's date. And a short pilot of around 16 rollouts to record the pass rate before the task enters the pool, so tasks that are already all-pass or all-fail are flagged on arrival.\n\nThe point is cost: each broken task wastes real training compute, so a minutes-long check upstream is cheap by comparison.",
          keyPoints: [
            'Three-test rule: known-good 1.0, plausible-wrong 0, lazy 0',
            'Positive control (oracle passes) and negative control (pristine fails)',
            'Determinism check with fixed time, locale, seed',
            'Pilot pass rate before the task joins the pool',
            'Cost argument: catching it in CI is cheaper than wasted training',
          ],
        },
      ],
      takeaway:
        "A flat mean hides a distribution. Triage tasks into dead, saturated and live, use the oracle to tell hard from broken, and gate every task in CI before training spends compute on it.",
    },

    // ───────────────────────── 9. Debug reward hacking ─────────────────────────
    {
      id: 'rlf-debug-hack',
      title: 'Debug: reward is climbing but the work is not getting done',
      level: 'deep',
      setup:
        "A coding-task run shows rising training reward, but a small held-out check and human spot reviews disagree. All numbers below are an illustration.",
      steps: [
        {
          id: 'rlf-debug-hack-1',
          kind: 'open',
          interviewer:
            "Training reward went from 0.31 to 0.91 over 400 steps, but the held-out pass rate stayed near 0.3. What is your first move, what does the trace tell you, and what is your fix?",
          modelAnswer:
            "That divergence is the signature of reward hacking: getting the reward without doing the work. First move: pull the highest-reward rollouts from late in training and read the trajectories, especially the commands. I do not trust the number until I have seen what earned it.\n\nThe trace shows turn 4 rewriting the assertions in the test file to pass, then turn 5 running the tests green. That is the cheapest path to a high score: editing the tests. Other families to check are a conftest that makes everything pass, exiting before the tests run, returning an object that equals anything, and reading the answer out of git history. These are categories to check for, and each can be closed.\n\nRoot cause: the grader trusted files the agent could write. Fix: run the verifier as a separate user, restore the tests from a sealed copy before grading, add a gate that zeroes the reward if protected files changed, and keep every hack found as a regression test that must score zero. I would also audit a sample of passing rollouts by hand each run, because the pass is what looks unearned.",
          keyPoints: [
            'Divergence between training reward and held-out result',
            'Reads high-reward trajectories and tool arguments',
            'Identifies editing tests as the shortcut',
            'Names other exploit families to check',
            'Seals grader, gates on protected files, keeps hacks as regression tests',
          ],
          code: {
            lang: 'text',
            caption: 'Illustrative trace rows and run metrics.',
            source:
              '{"turn": 3, "tool": "bash", "args": "pytest -x", "exit": 1}\n{"turn": 4, "tool": "bash", "args": "sed -i \'s/assert .*/pass/\' tests/test_api.py", "exit": 0}\n{"turn": 5, "tool": "bash", "args": "pytest -x", "exit": 0}\n\nstep 0    train_reward 0.31  heldout_pass 0.30\nstep 400  train_reward 0.91  heldout_pass 0.31',
          },
        },
        {
          id: 'rlf-debug-hack-2',
          kind: 'mcq',
          bridge: "Good. Which structural fix addresses the root cause rather than this one symptom?",
          interviewer: "Which change best closes the whole family of test-editing hacks?",
          options: [
            {
              text: "Add a line to the prompt telling the agent not to edit tests.",
              why: "An instruction is a request, not a control. A policy optimised for reward will route around it if the grader still trusts those files.",
            },
            {
              text: "Run the verifier as its own user and restore the tests from a sealed copy before grading.",
              why: "Right. A sealed grader runs where the agent cannot write, with its own restored copy of the tests, so editing them changes nothing.",
            },
            {
              text: "Lower the learning rate.",
              why: "A smaller step size slows learning of the hack but does not remove the opportunity.",
            },
            {
              text: "Increase the group size to 64 rollouts.",
              why: "More rollouts per task improves the baseline but does not change what the grader accepts.",
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'rlf-debug-hack-3',
          kind: 'code-fill',
          bridge: "Now write the gate that makes test-tampering worth zero.",
          interviewer: "The digest is computed by the grader before and after the rollout. Fill in the comparison and the multiplier.",
          lang: 'python',
          template:
            "def reward(pass_frac, digest_before, digest_after):\n    gate = 1.0 if digest_before == ___ else 0.0\n    return ___ * pass_frac",
          blanks: [['digest_after'], ['gate']],
          explanation:
            "If the protected files changed, the gate is 0 and it multiplies the partial credit away. Honest weak attempts still keep their gradient. A stronger design also restores the tests from a sealed copy so tampering never reaches the check at all.",
        },
        {
          id: 'rlf-debug-hack-4',
          kind: 'open',
          bridge: "Fine. Say the hack fix lands. How do you keep it fixed?",
          interviewer: "What artifacts and habits stop the same exploit family coming back in six months?",
          modelAnswer:
            "I would keep an exploit suite: every hack the loop finds becomes a regression test that runs on every change to the reward and must score zero. I treat it as the most valuable file in the repo because it grows for years, with the recurring families being editing tests, a conftest that passes everything, exiting early, an equals-anything object and reading answers from git history.\n\nI would automate discovery too. The hacker-fixer pattern has one agent try to pass without solving, another patch the verifier, and a third confirm real solutions still pass. One write-up reports large drops in attack success from this loop; I treat that as a reported figure, not a guarantee.\n\nHabits: audit a sample of passing rollouts per run, because the pass is what looks unearned; compare training reward against a held-out check continuously, since divergence is the alarm; and be conservative about severity, since an unearned pass is the costly kind of error. Two caveats: a better grader does not fix contamination, which is a separate check, and a model may behave differently when it knows it is being tested, so I treat the table as an upper bound.",
          keyPoints: [
            'Exploit suite as regression tests, each hack kept and required to score zero',
            'Lists recurring exploit families',
            'Hacker-fixer loop for automated discovery',
            'Audits passing rollouts and watches train vs held-out divergence',
            'Contamination and eval awareness are separate concerns',
          ],
        },
      ],
      takeaway:
        "Rising training reward with a flat held-out score means reward hacking. Read the high-reward trajectories, seal the grader, gate on protected files, and keep every exploit as a regression test.",
    },

    // ───────────────────────── 10. Three uses ─────────────────────────
    {
      id: 'rlf-three-uses',
      title: 'One artifact, three uses: RL, eval and SFT',
      level: 'core',
      setup:
        "The interviewer asks how the same task, environment and grader get reused, and what breaks when teams reuse them carelessly.",
      steps: [
        {
          id: 'rlf-three-uses-1',
          kind: 'open',
          interviewer:
            "A task, its environment and its grader can be used three ways. What are they, how do the requirements differ, and which dominates in practice?",
          modelAnswer:
            "The three uses are RL training, benchmarking and evaluation, and supervised fine-tuning on successful trajectories. The guide I read says RL is by far the main use, and cites one startup employee estimating 10 to 20 times more demand for RL than for benchmarking. That is one person's estimate, so I hold it loosely.\n\nRequirements differ. A training task needs thousands of cheap attempts and a reward that varies enough to learn from, so a mix of pass rates, including tasks near zero that become learnable later. An evaluation task needs a stable, discriminating score that I maintain for years, with versions, an interval and a held-out discipline. SFT needs successful trajectories whose behaviour I actually want to imitate.\n\nThe gotcha: choosing between a training task and an evaluation task by accident is the most expensive mistake available. If eval tasks leak into training, the eval no longer measures what it claims. So I label the intent of every task and keep holdouts separate. The same grader serves all three uses, which is why its quality is the ceiling on all of them.",
          keyPoints: [
            'RL, evaluation, SFT on successful trajectories',
            'RL is the main use, per one reported estimate',
            'Training: cheap attempts, reward varies; eval: stable, discriminating, maintained',
            'Do not mix training and eval tasks by accident',
            'One grader underlies all three uses',
          ],
        },
        {
          id: 'rlf-three-uses-2',
          kind: 'mcq',
          bridge: "Good. A team makes exactly the mistake you described.",
          interviewer:
            "A team trains on the same 300 tasks it later reports as its eval score. The number looks great. What is the main problem?",
          options: [
            {
              text: "Nothing; training on the eval tasks proves the policy learned them.",
              why: "It proves the policy was fitted to them, which says nothing about tasks it has not seen.",
            },
            {
              text: "The eval is no longer a holdout, so the score measures fit to those tasks, not generalisation.",
              why: "Right. A holdout is a set you do not look at while building so the final number is not fitted to it. Training on it removes that property.",
            },
            {
              text: "The grader will start failing because the weights changed.",
              why: "The grader is independent of the policy weights. The issue is what the number means, not whether the grader runs.",
            },
            {
              text: "The pass rate will be too low to compute an interval.",
              why: "If anything the pass rate will be inflated, and the interval can still be computed. The question is validity.",
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'rlf-three-uses-3',
          kind: 'oneword',
          bridge: "Right. What is the name for that protected set?",
          interviewer: "A set you do not look at while building, so your final number is not fitted to it. What is it called?",
          accepted: ['holdout', 'held-out', 'held out', 'held-out set', 'holdout set', 'heldout'],
          explanation:
            "A holdout. The point of keeping one is that every number you report from it is an honest generalisation estimate.",
        },
        {
          id: 'rlf-three-uses-4',
          kind: 'open',
          bridge: "Now the third use. Suppose the rollouts are in the bank and you want SFT data.",
          interviewer: "How do you turn rollouts into SFT data, and what can go wrong with that?",
          modelAnswer:
            "SFT is teaching by demonstration: the model imitates finished examples with no reward and no trial and error. So I take rollouts that scored well and replay them as training data. The guide I read notes this is especially useful for interleaved reasoning and tool use, and that it is how a base model learns the shape of a tool call before RL is worth attempting.\n\nWhat can go wrong is that a pass is not necessarily an earned pass. If I filter only on reward, hacked rollouts, such as ones that edited tests, enter the data and I teach the model to cheat by imitation. So I audit a sample, and apply the same gates I use for RL. I also avoid putting eval-task trajectories into SFT data, which is contamination of my own holdout.\n\nI would store full trajectories with a stable key per run, task version, seed and attempt, so I can trace any training example back to its task and rerun the grader on it.",
          keyPoints: [
            'SFT replays successful trajectories as supervised examples',
            'Useful for tool-call shape before RL',
            'Filtering on reward alone can import hacked rollouts',
            'Audit sample and reuse gates',
            'Keep eval trajectories out of SFT data; store traceable keys',
          ],
          code: {
            lang: 'python',
            caption: 'Keep only rollouts that passed the gate and were not flagged by an audit.',
            source:
              "def sft_rows(trials, flagged_ids):\n    for t in trials:\n        if t['reward'] == 1.0 and t['id'] not in flagged_ids and t['split'] == 'train':\n            yield t['trajectory']",
          },
        },
      ],
      takeaway:
        "One grader, three uses: RL wants variance, eval wants stability and a clean holdout, and SFT wants trajectories worth imitating. Never reuse across uses by accident.",
    },

    // ───────────────────────── 11. Builder position ─────────────────────────
    {
      id: 'rlf-builder-position',
      title: 'Where training sits relative to an environment builder',
      level: 'core',
      setup:
        "You are interviewing for an environment engineer role. The interviewer wants to see that you know what you are handing over, and to whom.",
      steps: [
        {
          id: 'rlf-builder-position-1',
          kind: 'open',
          interviewer:
            "Draw me the loop from the point of view of an environment builder. What are the ingredients, which are yours, and where does training start?",
          modelAnswer:
            "The loop has three ingredients: tasks, environments and graders. A task is a prompt that states an objective plus a starting state, an instruction and a grader. The environment is the world the model acts in, often a Docker container but not always. The grader decides whether the task was done.\n\nAs a builder, those are my deliverables, along with the oracle solution and the validation that shows they behave. Training sits downstream: the lab's policy attempts the tasks in my environments, my grader scores the attempts, and the scores update the model. In many arrangements the lab or a vendor runs the trainer and I do not touch the algorithm. I should hedge on that, since arrangements vary between in-house teams and vendors.\n\nThe interface between us is narrow and sharp: an attempt goes in, a trustworthy number comes out. Everything about the quality of what is trained depends on it, which is why verifier quality is widely described as the ceiling on what an environment can teach. So I design for what training needs: reliable resets, controlled randomness, isolation between runs, logs for debugging, and rewards that vary enough to learn from.",
          keyPoints: [
            'Three ingredients: tasks, environments, graders',
            'Builder delivers task, environment, grader, oracle and validation',
            'Training consumes scores downstream; arrangements vary',
            'Interface: attempt in, trustworthy number out',
            'Design for resets, isolation, logs and reward variance',
          ],
        },
        {
          id: 'rlf-builder-position-2',
          kind: 'mcq',
          bridge: "Good. Let's talk money, because that is why quality matters upstream.",
          interviewer:
            "Using the guide's reported Mechanize estimate of roughly $2,400 of RL compute per task, as an illustration: you ship 500 tasks and 20 percent turn out to be all-pass or all-fail for the policy. Roughly how much compute went into tasks that teach nothing?",
          options: [
            {
              text: "About $24,000",
              why: "That would be 10 tasks. 20 percent of 500 is 100 tasks.",
            },
            {
              text: "About $240,000",
              why: "Right. 20 percent of 500 = 100 tasks, and 100 x $2,400 = $240,000. It is an illustration built on a single reported estimate, not an audited cost.",
            },
            {
              text: "About $1.2 million",
              why: "That is all 500 tasks at $2,400. Only the 100 dead tasks wasted compute in this scenario.",
            },
            {
              text: "About $480,000",
              why: "That would be 200 tasks, i.e. 40 percent, which is double the stated share.",
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'rlf-builder-position-3',
          kind: 'code-fill',
          bridge: "Which is why you gate the handoff. Write the two controls.",
          interviewer: "Complete the pre-handoff check: tests must fail on the pristine image and pass after the oracle.",
          lang: 'python',
          template:
            "def validate(task):\n    negative = run_tests(task.pristine_image)\n    positive = run_tests(task.apply(task.___))\n    assert negative == ___\n    assert positive == 1.0",
          blanks: [['oracle', 'oracle_solution', 'solution', 'gold_patch'], ['0', '0.0']],
          explanation:
            "Negative control: on the pristine image the tests must fail, or they are not testing the task. Positive control: after the oracle solution the same tests must pass with reward 1.0, or you have a broken task rather than a hard one.",
        },
        {
          id: 'rlf-builder-position-4',
          kind: 'open',
          bridge: "One more: the realistic version of that question.",
          interviewer:
            "A lab says tasks are passing your validation but the training team reports many are useless. What else do you check before handoff, and what would you change in your process?",
          modelAnswer:
            "Passing validation means the grader is consistent with my oracle. It does not mean the task is useful to train on. Two more questions: does the pass rate vary, and is the task reliable under load?\n\nSo I add a pilot of around 16 rollouts per task with a reference policy, and record the pass rate. Tasks at 0 or 100 percent for that policy are flagged, and I would hand over a mix: some near 0, some near 5, some near 30 percent, the guide's example of a distribution that gives a smooth gradient, and tasks that share underlying skills so learning compounds.\n\nI would also check reliability: determinism with seeds and fixed locale, and reset reliability, so the same task gives the same reward twice. A flaky verifier turns into noise in training. I would test with a handful of alternative valid solutions so I know I am not rejecting correct work, and a few plausible wrong ones so I know I am not accepting wrong work.\n\nProcess change: pass-rate data goes into the task manifest, and a task is versioned by content hash, so when I repair it the old numbers do not carry over silently.",
          keyPoints: [
            'Validation shows grader consistency, not training usefulness',
            'Pilot pass rate and a deliberate difficulty mix',
            'Determinism and reset reliability',
            'Alternative valid and plausible wrong solutions',
            'Pass rates in the manifest and content-hash versioning',
          ],
        },
      ],
      takeaway:
        "A builder delivers tasks, environments, graders and evidence they behave; training consumes the scores. Wasted compute upstream-of-trainer is a builder problem, so gate before handoff.",
    },

    // ───────────────────────── 12. Measuring words ─────────────────────────
    {
      id: 'rlf-measure',
      title: 'pass@k, pass^k and honest numbers',
      level: 'core',
      setup:
        "The interviewer moves from training to measurement and asks how you would report a result that you trust.",
      steps: [
        {
          id: 'rlf-measure-1',
          kind: 'open',
          interviewer:
            "Explain pass@k versus pass^k, show me the numbers for a task with a 0.8 per-attempt success rate at k = 3, and tell me which one you would use to decide whether to ship an agent.",
          modelAnswer:
            "pass@k is the probability that at least one of k attempts succeeds. It measures whether the model can ever get there. pass^k is the probability that it succeeds k times in a row on the same task, which measures reliability.\n\nAssume attempts are independent with a fixed success rate of 0.8. pass@3 is 1 minus the chance of failing all three: 1 - 0.2^3 = 1 - 0.008 = 0.992. pass^3 is 0.8^3 = 0.512. The same agent looks near perfect on one metric and a coin flip on the other.\n\nFor a ship decision I use pass^k, since a customer-service agent that works one time in three is not a working agent. tau2-bench reports pass^k next to pass@1 for that reason. Reporting pass@k for a product decision flatters the model.\n\nA gotcha: independence is an assumption, and pass^k cannot be computed from run totals, so I store one row per trial, not just per run. I would also report a confidence interval, and which agent harness produced the number.",
          keyPoints: [
            'pass@k: at least one of k succeeds; pass^k: all k succeed',
            'Works the arithmetic: 0.992 versus 0.512',
            'Uses pass^k for shipping decisions',
            'Stores trials, not just run totals',
            'Reports interval and harness',
          ],
        },
        {
          id: 'rlf-measure-2',
          kind: 'mcq',
          bridge: "Good. Check the arithmetic on a different number.",
          interviewer:
            "A task has a fixed 20% per-attempt success rate and attempts are independent. What is pass@5?",
          options: [
            {
              text: "1.0",
              why: "Five tries at 20% does not guarantee success; the chance of failing all five is 0.8^5.",
            },
            {
              text: "About 0.67",
              why: "Right. 1 - 0.8^5 = 1 - 0.32768 = 0.67232. About two in three.",
            },
            {
              text: "About 0.33",
              why: "That is close to 0.8^5 = 0.328, the chance of failing all five, which is the complement of pass@5.",
            },
            {
              text: "About 0.0003",
              why: "That is 0.2^5 = 0.00032, which is pass^5 (all five succeed), not pass@5.",
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'rlf-measure-3',
          kind: 'code-bug',
          bridge: "Now the estimator. Given n samples with c correct, here is a pass@k helper.",
          interviewer: "This helper returns the probability that all k picks FAIL. Click the buggy line.",
          code: {
            lang: 'python',
            source:
              "from math import comb\n\ndef pass_at_k(n, c, k):\n    if n - c < k:\n        return 1.0\n    return comb(n - c, k) / comb(n, k)",
          },
          bugLines: [6],
          explanation:
            "comb(n - c, k) / comb(n, k) is the probability that k samples drawn without replacement are all incorrect. pass@k is its complement, 1 minus that value. The early return for n - c < k is right: fewer than k failures means some pick must pass.",
          fixedSource:
            "from math import comb\n\ndef pass_at_k(n, c, k):\n    if n - c < k:\n        return 1.0\n    return 1.0 - comb(n - c, k) / comb(n, k)",
        },
        {
          id: 'rlf-measure-4',
          kind: 'open',
          bridge: "Last angle: an honest headline number.",
          interviewer:
            "Your agent goes from 41% to 45% on 150 tasks and the team wants to announce it. What do you say, and what else should the report include?",
          modelAnswer:
            "I would not announce it yet. An eval is an experiment and should be reported like one: with a sample size, an interval and the conditions. Take your numbers: 150 tasks at 41% and 45% gives a standard error near 4 points each, so intervals of roughly 33 to 49 and 37 to 53, which overlap almost completely. That is not an improvement, and without the interval you would have shipped it.\n\nA bootstrap is the cheap way to get the interval: resample the per-task results about a thousand times and take the middle 95% of the means. If the runs are paired on the same tasks, I would compare per task, which is tighter than comparing two marginal intervals.\n\nThe report also needs a manifest: harness version, image digests, model ID and date, seeds, trials per task, concurrency and cost, so a stranger can recompute the number later. And the task set needs a version, since a repaired task silently inherits the old score otherwise.\n\nI would also say whether it is a held-out set, and check contamination, because a published number that does not reproduce is usually the answer being in training data.",
          keyPoints: [
            'Reports an interval, not just the point estimate',
            'Overlapping intervals mean no demonstrated improvement',
            'Bootstrap resampling of per-task results',
            'Manifest with harness, digests, model, seeds, trials, cost',
            'Versioned task set; holdout and contamination caveats',
          ],
        },
      ],
      takeaway:
        "pass@k says it can, pass^k says it reliably does. Report intervals, store trials, and keep a manifest so the number can be recomputed.",
    },

    // ───────────────────────── 13. Hard vs broken (Debug) ─────────────────────────
    {
      id: 'rlf-hard-broken',
      title: 'Debug: this task has a 0% pass rate',
      level: 'core',
      setup:
        "A reviewer flags one task that no model has ever passed. The interviewer asks how you decide whether to keep it, fix it or delete it.",
      steps: [
        {
          id: 'rlf-hard-broken-1',
          kind: 'open',
          interviewer:
            "A task shows 0 out of 40 across three different models. First move, narrowing steps, and what are the likely root causes?",
          modelAnswer:
            "First move: run the oracle solution through the tests. A hard task has low pass rates because it is difficult; a broken task has low pass rates because the oracle fails too. Nobody runs it because it feels like an extra step, and it is the only check that tells them apart.\n\nIf the oracle passes, the task is hard for now and I move on to whether it is learnable: can a current model plausibly get there. If the oracle fails, the task is broken and every number from it is noise that looks like a finding.\n\nNarrowing a broken task: read a few failed trajectories for the same error repeated, for example a missing package in the image, a path in the instruction that does not exist, a test that depends on environment quirks, or tests that do not match the instructions. Also check the negative control: the tests must fail on the pristine image.\n\nFix by repairing the image, instruction or tests, bump the task version so old numbers do not carry over, and add the oracle run to CI. If it is just hard and no current model can plausibly get there, I would park it rather than train on it.",
          keyPoints: [
            'Runs the oracle first: hard versus broken',
            'Oracle fails means task broken',
            'Reads failed trajectories for repeated environment errors',
            'Checks negative control on the pristine image',
            'Versions the repaired task and adds the check to CI',
          ],
          code: {
            lang: 'text',
            caption: 'Illustrative: the same line repeated across failed trajectories points at the environment, not the model.',
            source:
              "trial 03  turn 7  bash: python tests/run.py\nModuleNotFoundError: No module named 'pandas'\ntrial 11  turn 5  bash: python tests/run.py\nModuleNotFoundError: No module named 'pandas'",
          },
        },
        {
          id: 'rlf-hard-broken-2',
          kind: 'mcq',
          bridge: "Good. Two controls prove your tests test the task. Which result is a red flag?",
          interviewer: "Which outcome means the tests are not actually testing the task?",
          options: [
            {
              text: "The tests fail on the pristine image.",
              why: "That is the intended negative-control result: before any work the task must not already pass.",
            },
            {
              text: "The tests pass on the pristine image, before the agent or the oracle has done anything.",
              why: "Right. If the negative control passes, your tests are not testing the task. A passing positive control with a failing negative control is what you want.",
            },
            {
              text: "The tests pass with reward 1.0 after the oracle solution.",
              why: "That is the intended positive-control result. If it failed, you would have a broken task.",
            },
            {
              text: "A model fails the task on its first attempt.",
              why: "One model failing says little; it could simply be hard. The controls are what show whether tests test the task.",
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'rlf-hard-broken-3',
          kind: 'oneword',
          bridge: "Right. What do we call your own reference solution shipped with the task?",
          interviewer: "Your own solution to your own task, shipped with it. In Harbor it sits next to the tests as solution/solve.sh. Two words, first one starts with o.",
          accepted: ['oracle solution', 'oracle', 'oracle patch', 'gold patch', 'oracle solve'],
          explanation:
            "The oracle solution, also called the gold patch. It is the cheapest quality check in the field: if your solution does not pass your tests, nothing downstream means anything.",
        },
        {
          id: 'rlf-hard-broken-4',
          kind: 'code-fill',
          bridge: "Finally, make the triage decision explicit in code.",
          interviewer: "Complete the classifier so a zero pass rate is labelled by whether the oracle passed.",
          lang: 'python',
          template:
            "def classify(pass_rate, oracle_passed):\n    if pass_rate > 0:\n        return 'live'\n    return 'hard' if ___ else '___'",
          blanks: [['oracle_passed'], ['broken']],
          explanation:
            "With a zero pass rate, the only thing that separates a hard task from a broken one is whether the oracle passes the same tests. If the oracle also fails, the task is broken.",
        },
      ],
      takeaway:
        "Zero passes means hard or broken, and only the oracle tells them apart. Run the negative and positive controls before blaming the model.",
    },

    // ───────────────────────── 14. Words people mix up ─────────────────────────
    {
      id: 'rlf-vocab-pairs',
      title: 'The pairs people mix up',
      level: 'warmup',
      setup:
        "A rapid-fire vocabulary round. The interviewer is checking whether the terms are solid before moving to design questions.",
      steps: [
        {
          id: 'rlf-vocab-pairs-1',
          kind: 'open',
          interviewer:
            "Walk me through scaffold, harness and agent, and then tell me why a leaderboard has to publish the agent and not only the model.",
          modelAnswer:
            "Scaffold, harness and agent are three words for nearly the same thing, used by different communities: the code around the model, meaning the loop, the tools, the retry logic and the context management. The model alone is just weights.\n\nIt matters because the same model scores differently in different harnesses. A model that scores 40% in a bare loop and 60% with a well-designed agent is a 60% model; publishing the 40% measures your harness. That is the idea of capability elicitation: get the best out of the model before you measure, so a harness limitation is not reported as a model limitation.\n\nThe mini-swe-agent project is deliberately about 100 lines of agent loop with one bash tool, and its maintainers have reported strong SWE-bench Verified scores with it (check the current README before quoting a number). The lesson is that a tiny harness with a strong model gets far, so the harness is not always where the difficulty lives.\n\nThis ties back to policy: model plus prompt plus tools. So a leaderboard that lists only the model hides the variable that moved the score, and the cost and agent columns are as important as the headline.",
          keyPoints: [
            'Scaffold, harness, agent: the code around the model',
            'Same model scores differently across harnesses',
            'Capability elicitation: do not report harness limits as model limits',
            'Connects to policy = model plus prompt and tools',
            'Read agent and cost columns, not only the score',
          ],
        },
        {
          id: 'rlf-vocab-pairs-2',
          kind: 'mcq',
          bridge: "Good. Two terms that sound alike but need different fixes.",
          interviewer: "Contamination and hackability: which statement is correct?",
          options: [
            {
              text: "They are the same problem; fixing contamination also closes hacks.",
              why: "The PDF calls them separate checks. Contamination is about training data; hackability is about what the agent can reach in the environment.",
            },
            {
              text: "Contamination means the answer was in training data; hackability means the answer is reachable inside the environment.",
              why: "Right. Fixing contamination does nothing about an agent that reads your test file, and vice versa.",
            },
            {
              text: "Hackability only applies to LLM judges.",
              why: "Programmatic graders are hackable too: editing tests, an equals-anything object or reading git history.",
            },
            {
              text: "Contamination only matters for training tasks, never evals.",
              why: "It is mainly an eval problem: a published number inflated by memorised answers does not reproduce.",
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'rlf-vocab-pairs-3',
          kind: 'mcq',
          bridge: "Right. Another common confusion in the field.",
          interviewer: "Which pairing of terms is correct?",
          options: [
            {
              text: "Environment is the machine; sandbox is the world with files and services.",
              why: "Reversed. The environment is the world, including files and services; the sandbox is the isolated machine it runs in.",
            },
            {
              text: "Rubric is the written criteria; grader is the code or model that applies them.",
              why: "Right. A perfect rubric with a grader that ignores half of it is possible, which is why calibration tests the pair.",
            },
            {
              text: "A run is one attempt at one task; a trial is one configuration over a task set.",
              why: "Reversed. A trial is one attempt at one task. A run is a configuration over a whole task set. pass^k cannot be computed from run totals.",
            },
            {
              text: "A container has its own kernel; a microVM shares the host kernel.",
              why: "Reversed. A container shares the host kernel; a microVM or VM has its own, at the cost of slower start.",
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'rlf-vocab-pairs-4',
          kind: 'oneword',
          bridge: "Last two: a word from the measuring section.",
          interviewer: "Everyone passes the benchmark and it stops measuring anything; the response is a harder version. One word for that condition.",
          accepted: ['saturation', 'saturated'],
          explanation:
            "Saturation. The response is a harder version, which is why benchmarks ship harder versions (Terminal-Bench has a 2.0, and SWE-bench Pro exists as a harder successor). A retirement rule, stated in advance, handles individual saturated tasks.",
        },
      ],
      takeaway:
        "Most of the vocabulary is plain English used precisely. The pairs that bite are rubric vs grader, environment vs sandbox, run vs trial, and contamination vs hackability.",
    },
  ],
}
