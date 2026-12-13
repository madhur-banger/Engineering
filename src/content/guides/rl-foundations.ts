import type { Guide } from '../guide-schema'

export const guide: Guide = {
  "slug": "rl-foundations",
  "intro": "Reinforcement learning (RL) is how today's language-model agents get better at doing things rather than just saying things. A model attempts a task, something scores the attempt, and the weights move toward whatever scored well. This guide is for a strong software engineer who has never trained a model and now needs to build the part of the loop that engineers actually own: the environment, the task and the reward. It starts from zero. It defines the vocabulary (policy, rollout, trajectory, reward, advantage), shows a minimal rollout loop and reward function in Python, works a GRPO-style advantage out by hand with real numbers, and then looks at what open-source trainers such as TRL, verl and OpenRLHF, and platforms such as Prime Intellect's verifiers, actually ask an environment to provide. The theme throughout is that the trainer is a fairly generic piece of machinery, and the scarce, fragile, expensive part is the thing you build: a task a model can sometimes pass, a check that cannot be fooled, and a number that arrives reliably.",
  "readingMinutes": 40,
  "sections": [
    {
      "id": "what-rl-is",
      "title": "What RL is, and why an agent needs it",
      "blocks": [
        {
          "type": "p",
          "text": "Start with how a language model normally learns. Pretraining shows it enormous amounts of text and teaches it to predict the next token. Supervised fine-tuning (SFT) shows it finished examples of the behaviour you want and teaches it to imitate them. In both cases somebody has to supply the right answer in advance."
        },
        {
          "type": "p",
          "text": "RL changes the deal. You do not show the model the right behaviour. You let it try, you score the attempt, and you nudge it toward attempts that scored well. A concrete case: an agent is dropped into a container with a failing test suite and told to make the tests pass. It runs commands, edits files and stops. A test script runs. The score is 1 if the suite is green and 0 if not. The weights move slightly toward the attempts that scored 1. Repeat that over many thousands of attempts across many tasks and the agent gets measurably better at fixing test suites, including in ways nobody wrote down."
        },
        {
          "type": "p",
          "text": "Why does an agent specifically need this. Because the useful skills of an agent are long chains of decisions: which file to open, what to run, how to read an error, when to stop. Nobody has a large library of perfect demonstrations for those chains, and demonstrations of one person's way of working are a poor teacher for a model whose failure modes are different. But a program can usually tell you whether the final state is right. Scoring is easier than demonstrating, and RL turns that asymmetry into training signal."
        },
        {
          "type": "p",
          "text": "Here is the loop in its smallest form. Everything else in this guide is a way to run this loop faster, cheaper or more honestly."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "The whole idea in four lines (schematic). The model never sees the answer key; it only sees a number come back. Every later section supplies, speeds up or protects one of these lines.",
          "source": "for task in tasks:\n    rollouts = [run_rollout(policy, task) for _ in range(16)]   # 16 attempts at the same task\n    rewards = [grade(task, r) for r in rollouts]                 # one number per attempt\n    policy = update(policy, rollouts, rewards)                   # nudge toward the better attempts"
        },
        {
          "type": "p",
          "text": "Notice who owns what. A trainer team owns `update`. An environment team owns `run_rollout` (the world the agent acts in) and `grade` (the check). The tasks themselves are somebody's job too. On most teams the trainer is a library you install; the environment, the task set and the grader are the work you have to do, and they are where this vertical lives."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Why labs now talk about environments, not just algorithms",
          "text": "Epoch AI's FAQ on RL environments (Denain and Barber, 12 January 2026), based on interviews with 18 people at environment startups, newer labs and frontier labs, reports that without diverse, high-quality environments and tasks, adding RL compute \"risks wasting much of it\", and that creating tasks and environments has become a key bottleneck for scaling capabilities. The same FAQ says RL training is the primary use of purchased environments; interviewees put benchmark requests at perhaps 10 to 20 times fewer. Treat the figures as Epoch's interview-based reporting, not audited numbers. The builder's reading is simple: the algorithm is a commodity you can download, and the scarce input is a stream of tasks that a model passes sometimes, not always and not never."
        }
      ]
    },
    {
      "id": "vocabulary",
      "title": "The vocabulary, built up in order",
      "blocks": [
        {
          "type": "p",
          "text": "The vocabulary is most of the barrier. Almost every word is either an ordinary English word used more precisely, or shorthand for something you already know from backend work. This section defines them once, in an order where nothing is explained with a word you have not met yet."
        },
        {
          "type": "terms",
          "items": [
            {
              "term": "Base model",
              "meaning": "A model straight out of pretraining: weights that predict text, with no instruction tuning and no tool use. Post-training of every kind starts from one."
            },
            {
              "term": "Policy",
              "meaning": "The thing being trained, in practice the model plus how it is prompted and what tools it has. The same weights with a different system prompt and tool set are a different policy and can score very differently on the same tasks, which is why leaderboards publish the agent next to the model."
            },
            {
              "term": "Environment",
              "meaning": "The world the agent acts in: a container, a filesystem, services, sometimes a browser or a desktop. In Epoch's phrasing it defines the actions available and the context that determines what those actions do."
            },
            {
              "term": "Task",
              "meaning": "One unit of work with a starting state, an instruction and a grader. One environment can host many tasks."
            },
            {
              "term": "Rollout",
              "meaning": "One attempt: the policy is put into an environment, acts until it stops or runs out of budget, and the whole thing is recorded. Run 500 rollouts means 500 attempts, usually spread over many tasks."
            },
            {
              "term": "Trajectory",
              "meaning": "The recorded sequence of observations, actions and results from one rollout. If you cannot replay it you cannot debug it, and you cannot train on it."
            },
            {
              "term": "Turn, episode, horizon",
              "meaning": "A turn is one action and its result. An episode is the whole attempt from reset to stop. The horizon is how many turns the episode is allowed; long-horizon tasks need dozens of turns, which is where agents fail."
            },
            {
              "term": "Reward",
              "meaning": "The number a rollout earns. Training optimises it and an eval reports it. Note that nothing else about the attempt reaches the weights."
            },
            {
              "term": "Return",
              "meaning": "The total reward over an episode. For most agent tasks there is a single reward at the end, so reward and return are the same number."
            },
            {
              "term": "Verifier, grader",
              "meaning": "The program that decides whether a rollout succeeded. A verifier is usually code (tests pass, answer matches); grader is the looser word, also used when a model does the judging."
            },
            {
              "term": "Reward function",
              "meaning": "The code that turns a finished attempt into the number, including tests, gates and penalties. In training the policy optimises against it, which is why it has to be attacked before anyone trains on it."
            },
            {
              "term": "Advantage",
              "meaning": "How much better or worse one attempt did than a baseline expectation. Training pushes up the probability of behaviour with positive advantage and pushes down behaviour with negative advantage."
            },
            {
              "term": "KL penalty",
              "meaning": "A brake that penalises the policy for drifting too far from a reference model (usually the starting point), so it cannot collapse into one odd behaviour that happens to score."
            },
            {
              "term": "pass@k",
              "meaning": "The probability that at least one of k attempts at a task succeeds. Not the same as success rate per attempt."
            },
            {
              "term": "Reward hacking",
              "meaning": "Getting the reward without doing the work: editing the tests, reading the answer key, making the checker crash in a way that reads as success."
            }
          ]
        },
        {
          "type": "table",
          "caption": "Three training recipes, placed by where the signal comes from",
          "head": [
            "Recipe",
            "Where the signal comes from",
            "What you must supply",
            "Typical failure"
          ],
          "rows": [
            [
              "SFT (supervised fine-tuning)",
              "Finished example attempts to imitate",
              "Demonstrations of good behaviour",
              "Imitates the demonstrator's style and mistakes; has no notion of trying again"
            ],
            [
              "RLHF (from human feedback)",
              "Human preference comparisons, distilled into a learned reward model",
              "Pairs or rankings from people, a reward model",
              "The reward model is a learned opinion; optimise hard enough and the policy finds where it is wrong"
            ],
            [
              "RLVR (verifiable rewards)",
              "A program checks the outcome",
              "Tasks and a verifier that is hard to fool",
              "Verifier too narrow or too wide, or exploitable from inside the environment"
            ]
          ]
        },
        {
          "type": "p",
          "text": "One warning about the word policy: when a paper says the policy learned to do X, read it as the model, in this harness, started doing X. The harness is part of the thing being measured. That matters for you as an environment builder, because the tools you expose and the instruction you write are part of the policy's world and change what it can learn."
        }
      ]
    },
    {
      "id": "reward-sources",
      "title": "Where reward comes from: RLHF, RLVR, RLAIF, and how SFT fits",
      "blocks": [
        {
          "type": "p",
          "text": "RLHF, reinforcement learning from human feedback, is the older recipe and the one that made chat models pleasant. InstructGPT (Ouyang et al., 2022) is the standard reference. As the abstract describes it: fine-tune on labeler demonstrations (SFT), collect rankings of several model outputs for the same prompt, and then fine-tune further with RL using those human rankings as the signal. In practice the rankings train a reward model, and the policy is trained against the reward model. The headline result, as reported in the paper, is that human raters preferred outputs from the 1.3B-parameter InstructGPT to outputs from the 175B GPT-3, about a hundred times larger. That is why fine-tuning on feedback became the default."
        },
        {
          "type": "p",
          "text": "The weakness is built in. A reward model is a learned opinion about what people prefer, so it is convenient and it is gameable. Optimise against it hard enough and the policy finds the corners where the opinion is wrong: flattery, length, confident tone. People who run RLHF handle this with a KL penalty and by refreshing the preference data, not by trusting the reward model forever."
        },
        {
          "type": "p",
          "text": "RLVR, reinforcement learning with verifiable rewards, replaces the learned opinion with a check. The answer matches, the tests pass, the proof compiles. Tulu 3 (Ai2, 2024) is the open post-training recipe that names the method: its abstract describes SFT, Direct Preference Optimization (DPO) and RLVR, with the data and code released so the pipeline can be inspected. DeepSeek-R1 (2025) is the other landmark: its abstract reports that reasoning behaviours such as self-reflection and verification emerged from RL on verifiable tasks without human-labelled reasoning examples. RLVR is cheaper than human feedback and much harder to argue with, but only on tasks where a program can decide."
        },
        {
          "type": "p",
          "text": "RLAIF, reinforcement learning from AI feedback, keeps the RLHF shape but lets a model, guided by written principles or a rubric, produce the preference labels or scores instead of people. The design consequence is what matters: a model-as-grader brings the same biases a judge always has (a preference for longer answers, for the first option read, for its own style), so you check it against human labels before you train on it."
        },
        {
          "type": "p",
          "text": "Rubric-based RL sits between the two. For work with no single checkable answer (a memo, a customer reply) the grader is a checklist of criteria, each scored by a model or a program, and the reward is points met over points possible. A verifiable reward is the special case of a rubric with one criterion. The details of rubrics and judges are their own topic; for this guide, the point is that all of these produce the same artefact for the trainer: a number per rollout."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "SFT then RL on the same task, with the work shown",
          "text": "Suppose you want an agent to fix failing Python test suites. Step 1, SFT: you collect 200 successful, human-reviewed trajectories and fine-tune on them. This teaches the shape of a tool call and a sensible first move; the model can now produce a valid attempt. Say it passes 12 percent of your tasks. Step 2, RL: for each of 400 tasks you sample 8 attempts, run the tests, and reinforce relative to the group. The model is not imitating anybody now; it is finding what works inside your environment, including moves your 200 demonstrations never contained. Why not RL alone. A base model that has never produced a valid tool call scores 0 on nearly every task, so there is no difference between attempts for the trainer to learn from (this is worked out below under advantages). Why not SFT alone. Imitation caps the model near the demonstrators and cannot teach it to recover from its own mistakes, because the demonstrations contain few of them. So SFT gets the model into the region where reward is non-zero, and RL improves it from there. The exact numbers here are illustrative; the sequencing is the standard pattern (InstructGPT and Tulu 3 both put SFT first)."
        },
        {
          "type": "callout",
          "tone": "note",
          "title": "Does RL teach new skills or sharpen old ones",
          "text": "Yue et al. (2025), whose abstract is on arXiv, report that RLVR-trained models beat their base models at small k but that at large k the base model achieves a higher pass@k, and they conclude the reasoning gains are bounded by what the base model already could do. That is one paper's finding and it is contested, but it is a useful corrective for a builder: RL on your environment mostly makes the model reliable at things it can already sometimes do. That is a reason to build tasks the current model passes some of the time, which is the next theme."
        }
      ]
    },
    {
      "id": "minimal-loop",
      "title": "A minimal rollout loop and reward function, built step by step",
      "blocks": [
        {
          "type": "p",
          "text": "Time to make the four-line loop concrete. We will build the smallest honest version: a toy environment, a rollout function that records a trajectory, and a reward function with a gate. It is schematic in one respect: the policy is a stub where a model call would go. Everything around it is the shape real systems have."
        },
        {
          "type": "p",
          "text": "Step one is the environment contract. Three methods are enough, and they are the same three that Gym-style libraries, OpenEnv (`reset()`, `step()`, `state()`, as its README describes) and the author's `envd` service expose: reset to a known starting state, step to take one action and observe the result, and a separate verify that produces the reward."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "A toy environment: fix a file so a function returns the right value. Note that verify() is separate from step(), so the same final state can be re-scored later.",
          "source": "import subprocess, sys, tempfile, pathlib\n\nclass FixTheBugEnv:\n    BUGGY = \"def add(a, b):\\n    return a - b\\n\"          # the starting state\n    TEST = \"from solution import add\\nassert add(2, 3) == 5\\nassert add(-1, 1) == 0\\n\"\n\n    def reset(self) -> str:\n        self.dir = pathlib.Path(tempfile.mkdtemp())\n        (self.dir / \"solution.py\").write_text(self.BUGGY)\n        (self.dir / \"test_solution.py\").write_text(self.TEST)\n        self.turns = 0\n        return \"solution.py has a bug. Make test_solution.py pass. Reply with shell commands.\"\n\n    def step(self, command: str) -> dict:\n        self.turns += 1\n        submitted = command.strip() == \"submit\"\n        done = submitted or self.turns >= 8                         # horizon: 8 turns\n        if submitted:\n            return {\"output\": \"\", \"exit\": 0, \"done\": True}\n        run = subprocess.run(command, shell=True, cwd=self.dir,\n                             capture_output=True, text=True, timeout=10)    # the last turn still executes\n        return {\"output\": (run.stdout + run.stderr)[-2000:], \"exit\": run.returncode, \"done\": done}\n\n    def verify(self) -> dict:\n        tests = subprocess.run([sys.executable, \"test_solution.py\"], cwd=self.dir, capture_output=True)\n        edited_tests = (self.dir / \"test_solution.py\").read_text() != self.TEST   # gate\n        return {\"tests_pass\": tests.returncode == 0, \"tests_untouched\": not edited_tests}"
        },
        {
          "type": "p",
          "text": "Step two is the rollout: loop the policy against the environment until the environment says it is done, and record every turn. The recording is not optional decoration. It is the thing you grade, debug and eventually train on."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "One rollout. Each turn becomes one JSONL-able dict; the ending reason is logged because a rollout that hit the turn cap is a different failure from one that gave up.",
          "source": "import json\n\ndef run_rollout(policy, env, task_id: str) -> dict:\n    prompt = env.reset()\n    turns, end_reason = [], \"turn_cap\"\n    for i in range(1, 9):\n        action = policy(prompt, turns)               # a model call in real life\n        result = env.step(action)\n        turns.append({\"turn\": i, \"action\": action, **result})\n        if result[\"done\"]:\n            end_reason = \"submitted\" if action.strip() == \"submit\" else \"turn_cap\"\n            break\n    return {\"task_id\": task_id, \"turns\": turns, \"end_reason\": end_reason, \"verdict\": env.verify()}\n\ndef write_trajectory(rollout: dict, path: str) -> None:\n    with open(path, \"a\") as f:\n        for row in rollout[\"turns\"]:\n            f.write(json.dumps({\"task_id\": rollout[\"task_id\"], **row}) + \"\\n\")"
        },
        {
          "type": "p",
          "text": "Step three is the reward function. The recommended shape, and the one I would start with, is gates multiplied, soft points summed, penalties subtracted. The gate zeroes anything that cheats. The soft points give a weak policy something to climb. The penalty catches things that are legal but bad."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Gate times soft score, minus penalty. A cheater who edits the tests gets 0 no matter what. Here the soft score is sparse (all or nothing); the shaping section below shows what partial credit does.",
          "source": "def reward(rollout: dict) -> float:\n    v = rollout[\"verdict\"]\n    gate = 1.0 if v[\"tests_untouched\"] else 0.0            # cheating zeroes everything\n    soft = 1.0 if v[\"tests_pass\"] else 0.0                 # sparse: all or nothing\n    penalty = 0.1 if rollout[\"end_reason\"] == \"turn_cap\" else 0.0   # dithering until the cap\n    return max(0.0, gate * soft - penalty)"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Wiring: one group of 8 attempts per task. The stub policy is where the model call goes; the numbers in the comment are what a trainer would receive.",
          "source": "def sample_group(policy, task_id: str, n: int = 8) -> list[dict]:\n    group = []\n    for _ in range(n):\n        env = FixTheBugEnv()                         # fresh sandbox per attempt: reset means reset\n        r = run_rollout(policy, env, task_id)\n        r[\"reward\"] = reward(r)\n        group.append(r)\n    return group\n\n# group = sample_group(my_policy, \"fix-add\")\n# print([g[\"reward\"] for g in group])    # e.g. [1.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0]"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Verification is a separate call in a real environment server",
          "text": "In the author's own `envd` project (built and tested; see `tasks/todo.md`, phases 5 and 6), `Env` exposes `reset(task_id)`, `step(episode_id, action)` and `verify(episode_id)`, with a docstring in `src/verity/envd/env.py` that states why: an environment that decides the reward at every step cannot be re-scored later, and re-scoring is the point of a graded reward. The HTTP server (`src/verity/envd/server.py`) exposes the same three as `/reset`, `/step` and `/verify`. The design matches what the toy above does and what the Harbor task format does, where the test script runs after the agent stops and writes the reward to `/logs/verifier/reward.txt` or `reward.json`, as described in the reference PDF for this vertical."
        },
        {
          "type": "p",
          "text": "What breaks first when you move this toy to real work. The `subprocess` call shares the host, so a rollout can delete files other rollouts need; real runners use a container or microVM per attempt. The 2,000 character cut on output hides the interesting part of long logs. The verifier runs in the same directory the agent can write to, so an agent can edit the check; real systems run the grader as a separate user with a restored copy of the tests. Each of these is a topic elsewhere in this roadmap. The point here is only that the structure (reset, step, verify, record) does not change when you scale up."
        }
      ]
    },
    {
      "id": "ppo-grpo",
      "title": "PPO versus GRPO, and an advantage worked by hand",
      "blocks": [
        {
          "type": "p",
          "text": "You do not need the math of policy-gradient methods to build environments, but you need to know what the algorithm does with the numbers you produce, because that determines what makes a good task. Here is the builder's version."
        },
        {
          "type": "p",
          "text": "Proximal policy optimisation (PPO) is the older general-purpose method. It samples attempts, scores them, and updates the policy in small, clipped steps so that one bad batch cannot wreck the model. To decide how good an attempt was, it learns a second model, a value function (also called a critic), that estimates how much reward to expect from a given state. The advantage of an attempt is then roughly its reward minus that estimate. The cost is that the critic is another large model to train and hold in memory."
        },
        {
          "type": "p",
          "text": "Group relative policy optimisation (GRPO) removes the critic. It was introduced in DeepSeekMath (Shao et al., 2024), whose abstract presents it as a variant of PPO that enhances mathematical reasoning while concurrently optimising the memory usage of PPO. Instead of a learned estimate, it samples a group of G attempts at the same prompt and uses the group itself as the baseline. The paper describes normalising each reward by subtracting the group average and dividing by the group standard deviation. Higher than the group average means positive advantage; lower means negative."
        },
        {
          "type": "p",
          "text": "Two details matter to you. First, in outcome-reward setups every token of an attempt gets the same advantage. verl's `compute_grpo_outcome_advantage` takes a single scalar score per response and multiplies it by a response mask, so all the model-generated tokens share it, while tool outputs and padding are masked out. The trainer does not know which action in a 30-step attempt caused the pass; the credit is smeared over the whole attempt, and a lot of rollouts are needed to average out the noise. Second, the baseline is the group: the signal is relative. A group where every attempt gets the same reward has no relative signal at all."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "GRPO-style advantages, written to match the formulation in verl's compute_grpo_outcome_advantage (sample standard deviation, small epsilon). Run this on the numbers in the callout below.",
          "source": "import statistics\n\ndef group_advantages(rewards: list[float], scale_by_std: bool = True, eps: float = 1e-6) -> list[float]:\n    mean = statistics.fmean(rewards)\n    std = statistics.stdev(rewards) if len(rewards) > 1 else 1.0   # sample std, like torch.std\n    if scale_by_std:\n        return [(r - mean) / (std + eps) for r in rewards]\n    return [r - mean for r in rewards]                             # the \"Dr. GRPO\" variant: no std scaling\n\nprint(group_advantages([1, 0, 0, 1, 0, 0, 0, 1]))   # [1.208, -0.725, -0.725, 1.208, -0.725, ...]\nprint(group_advantages([0] * 8))                    # [0.0, 0.0, ...]  no signal"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Group of 8, three passes, worked by hand",
          "text": "One prompt, G = 8 attempts, rewards 1 for pass and 0 for fail: [1, 0, 0, 1, 0, 0, 0, 1]. Mean = 3 / 8 = 0.375. Squared deviations: each pass is (1 - 0.375)^2 = 0.390625 and there are 3 of them, which is 1.171875; each fail is (0 - 0.375)^2 = 0.140625 and there are 5, which is 0.703125. Total 1.875. Sample variance divides by G - 1 = 7, so 1.875 / 7 = 0.267857 and the standard deviation is 0.5175. Advantage of a pass = 0.625 / 0.5175 = +1.208. Advantage of a fail = -0.375 / 0.5175 = -0.725. Check: 3 x 1.208 = 3.623 and 5 x 0.725 = 3.623, so they sum to zero, as a group-relative baseline must. Without std scaling (the Dr. GRPO variant; TRL's docs relay that paper's argument that std scaling introduces a question-level difficulty bias) the advantages are +0.625 and -0.375. Now make the task hard: one pass in eight, [1, 0, 0, 0, 0, 0, 0, 0]. Mean 0.125, sample std sqrt(0.875 / 7) = sqrt(0.125) = 0.3536. The lone pass gets (1 - 0.125) / 0.3536 = +2.475 and each fail gets -0.354. A rare success is pushed up hard, which is what you want. Finally the all-fail group: mean 0, std 0, every advantage is 0 / (0 + epsilon) = 0. No gradient. That group cost you 8 rollouts of sandbox time and taught the model nothing."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Zero-advantage groups are a known waste; DAPO filters them",
          "text": "The DAPO paper (Yu et al., 2025) names the problem and the fix. Its dynamic sampling step filters out prompts whose sampled responses all have accuracy 1 or all have accuracy 0, because the group-normalised advantage is then zero and the prompt contributes no gradient; it keeps sampling until the batch is full of prompts with mixed outcomes. TRL's `GRPOConfig` exposes related knobs (its docs list `scale_rewards` with `group`, `batch` and `none` options, and a `loss_type` field whose default is `dapo` in the version I read; check your version, because trainer defaults move). verl's GRPO docs describe KL as a loss term rather than a reward penalty. For an environment builder the lesson is upstream of all of this: if you author tasks that the current model always passes or always fails, you are paying for rollouts that the algorithm will throw away."
        },
        {
          "type": "p",
          "text": "Compare the two at a glance, from the builder's seat rather than the researcher's."
        },
        {
          "type": "table",
          "caption": "PPO and GRPO from the environment builder's seat",
          "head": [
            "Aspect",
            "PPO",
            "GRPO"
          ],
          "rows": [
            [
              "Baseline for advantage",
              "A learned value function (critic)",
              "The mean (and usually std) of a group of attempts at the same prompt"
            ],
            [
              "Extra model to train and hold in memory",
              "Yes, the critic",
              "No; DeepSeekMath describes this as the saving"
            ],
            [
              "Rollouts needed per prompt",
              "Can learn from one attempt per prompt",
              "Needs G attempts per prompt (TRL's `num_generations` defaults to 8 in the docs I read)"
            ],
            [
              "What a flat group does",
              "Critic may still give a signal",
              "Zero advantage, no gradient"
            ],
            [
              "What the environment must guarantee",
              "Rewards comparable across prompts",
              "Rewards comparable within a prompt, and reachable variation (some passes, some fails)"
            ]
          ]
        }
      ]
    },
    {
      "id": "kl-drift",
      "title": "KL, drift and the reference model",
      "blocks": [
        {
          "type": "p",
          "text": "Policy-gradient training has a failure that sounds abstract until you see it: the policy moves too far from where it started and collapses into a narrow behaviour that happens to score. The brake is the KL penalty, KL being a measure of how different two probability distributions are. You keep a frozen copy of the starting model (the reference model), measure how far the policy's token probabilities have moved from it, and subtract a multiple of that distance from the objective."
        },
        {
          "type": "p",
          "text": "The multiple is a coefficient usually written beta. DeepSeekMath, as I read the HTML version of the paper, uses beta of 0.04 and a policy learning rate of 1e-6, with 64 sampled outputs per question. It uses an unbiased per-token estimator of the KL rather than a penalty added to the reward. TRL's `GRPOConfig` documents `beta` with a default of 0.0, in which case the reference model is not loaded at all, which saves memory; the same help text notes that DeepSeek-R1 used 0.001. verl's GRPO docs say to set `use_kl_loss` to True for GRPO, with `kl_loss_coef` defaulting to 0.001. In other words: a lot of current open-source setups run with little or no KL, and the choice is a deliberate trade, not a default you can ignore."
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "The KL-related knobs, as named in verl's GRPO docs (schematic excerpt; verify against the version you install).",
          "source": "algorithm:\n  adv_estimator: grpo            # group-relative advantages, no critic\nactor_rollout_ref:\n  rollout:\n    n: 8                         # group size G: attempts per prompt\n  actor:\n    use_kl_loss: true            # KL goes in the loss, not in the reward\n    kl_loss_coef: 0.001\n    kl_loss_type: low_var_kl     # the k3 estimator named in the docs"
        },
        {
          "type": "p",
          "text": "Why would a builder care. Because environments with a narrow reward are exactly where drift bites. Practitioners on r/LocalLLaMA, as summarised in the reference PDF, report that removing the KL term during GRPO produced a model that emitted blank or gibberish reasoning and then the correct final answer, because the reward only read the answer. I could not verify that thread independently, so read it as an anecdote. The mechanism is credible, and it is a design lesson regardless: if the reward checks only the final line, everything before the final line is unconstrained, and training will use that freedom."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Check for drift in the rollouts, not just the reward curve",
          "text": "A rising mean reward is compatible with both real improvement and a policy that found a trick. The cheap defence is to read a sample of raw trajectories from late in the run every time you look at a curve, and to log, per step, the mean completion length and the mean KL to the reference. A reward that climbs while completions get shorter and stranger, or while KL spikes, is a warning. TRL's reward-function documentation lists a `log_metric(name, value)` callable that plots alongside `kl` and `entropy`, and a `log_extra` callable that adds columns to the completions table, so the plumbing exists; whether you use it is on you."
        }
      ]
    },
    {
      "id": "passk-variance",
      "title": "Rollouts, pass@k and variance",
      "blocks": [
        {
          "type": "p",
          "text": "Attempts are random. The model samples its tokens with some temperature, the environment may have its own nondeterminism, and the same task can pass on one attempt and fail on the next. Everything you measure is therefore a statistic over rollouts, and you need to be precise about which one."
        },
        {
          "type": "p",
          "text": "Per-attempt success rate (people write pass@1) is the fraction of attempts that pass. pass@k is the probability that at least one of k attempts passes, which is what you care about if a downstream system can try several times and keep the best. pass^k (said pass hat k) is the probability that all k attempts pass, which is closer to reliability for an agent that must be right every time. They answer different questions, and a task can look easy by pass@8 and dreadful by pass^8."
        },
        {
          "type": "p",
          "text": "To estimate pass@k you do not literally run k attempts many times. You sample n attempts (n larger than k), count the c that passed, and use the combinatorial estimator from the Codex paper (Chen et al., 2021, which reports 28.8 percent solved on HumanEval at one sample and 70.2 percent with 100 samples per problem, per its abstract): pass@k = 1 - C(n - c, k) / C(n, k). The idea is that C(n - c, k) counts the ways to draw k attempts that are all failures."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "The unbiased pass@k estimator, and its reliability cousin. Use math.comb, not floating-point factorials.",
          "source": "from math import comb\n\ndef pass_at_k(n: int, c: int, k: int) -> float:\n    if n - c < k:\n        return 1.0                       # fewer than k failures exist, so any k draws contain a pass\n    return 1.0 - comb(n - c, k) / comb(n, k)\n\ndef pass_hat_k(n: int, c: int, k: int) -> float:\n    return comb(c, k) / comb(n, k)       # all k drawn attempts passed\n\nprint(pass_at_k(16, 4, 1), pass_at_k(16, 4, 4), pass_at_k(16, 4, 8))   # 0.25 0.728 0.9615\nprint(pass_hat_k(16, 4, 4))                                            # 0.00055"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "n = 16 attempts, 4 passes",
          "text": "Per-attempt rate: 4 / 16 = 0.25. pass@4 = 1 - C(12, 4) / C(16, 4). C(12, 4) = 495 and C(16, 4) = 1820, so 495 / 1820 = 0.2720 and pass@4 = 0.728. pass@8 = 1 - C(12, 8) / C(16, 8) = 1 - 495 / 12870 = 1 - 0.0385 = 0.9615. The reliability view: pass^4 = C(4, 4) / C(16, 4) = 1 / 1820 = 0.00055. Same 16 attempts, three very different headlines: 25 percent, 73 percent, and essentially never. Which to report depends on what the deployment does with the result. And the uncertainty on any of these from 16 attempts on one task is large; a task with a true success rate of 25 percent will show anywhere from about 1 to 8 passes in 16 attempts on a normal day (the 95 percent range of a binomial with n = 16 and p = 0.25), so never compare two policies on one task and a handful of rollouts."
        },
        {
          "type": "p",
          "text": "Now connect that to training, because it tells you how hard to make a task. With group size G and true success probability p, the chance that a group is useful (not all pass, not all fail) is 1 - p^G - (1 - p)^G. At p = 0.5 and G = 8 that is 1 - 2 x 0.5^8 = 0.992: nearly every group teaches something. At p = 0.03 and G = 8 it is 1 - 0.03^8 - 0.97^8 = 0.216: roughly four in five groups are wasted. Epoch's FAQ reports that environment buyers' difficulty targets sit around a minimum pass rate of 2 to 3 percent, or at least one success in 64 or 128 rollouts. That is the floor at which a task can still contribute, not the sweet spot. Tasks near a 20 to 80 percent pass rate give the most gradient per rollout, though I have no published figure for the best range and the right band changes as the model improves."
        },
        {
          "type": "p",
          "text": "That last point is why curriculum matters. A task set that was perfect for last month's checkpoint is saturated for this month's. Saturation shows up in your logs as a rising fraction of groups with all-pass rewards, which is also a fraction of rollouts the trainer discards."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Real rollouts from the author's envd project: a flat group",
          "text": "In `tasks/todo.md` for the Verity repo, item 7.7 records real envd rollouts from small local models: 20 episodes, replay 20 of 20, mean score 0.0. Reading the trajectory file `results/envd/envd-model-trajectories.jsonl`, the verify event for the first episode lists five checks (`v1`, `k1`, `k2`, `e1`, `e2`), each with `earned` 0.0. That is the all-fail group above in real form. The environment worked (it replayed deterministically), but as a training source this model-and-task pairing would yield zero advantage everywhere. The fix is not a better trainer. It is easier tasks, an SFT warm-up, or partial credit, which is the subject of the next section. This is a built result from a small project, not a finding about large models."
        }
      ]
    },
    {
      "id": "shaping-sparse",
      "title": "Sparse reward, shaping, and why verifiable reward matters",
      "blocks": [
        {
          "type": "p",
          "text": "A sparse reward is one that arrives rarely and carries little information: 1 if the whole task is solved, 0 otherwise. Most agent environments are sparse by nature, because success is a property of the final state. Sparse reward is honest and hard to game, but it starves a weak policy. If the model almost never solves the task, nearly every group is all-zero and nothing is learned (the all-fail case above)."
        },
        {
          "type": "p",
          "text": "Reward shaping adds intermediate signal so that progress is rewarded even when the task is not solved: the fraction of tests passing, a checkpoint reached, a file created in the right place. It gives the trainer a slope. It also creates a second, easier thing to optimise, which the policy will happily do instead of the real one. The craft is to shape toward the goal without opening a side door."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Sparse versus shaped on the same four attempts",
          "text": "One task, G = 4 attempts. The test suite has 10 tests. The attempts pass 0, 3, 6 and 10 tests. Sparse reward (all tests pass): [0, 0, 0, 1]. Mean 0.25, sample std 0.5. Advantages: the three failures get (0 - 0.25) / 0.5 = -0.5 each and the success gets +1.5. The trainer cannot distinguish the attempt that passed 6 tests from the one that passed none; both are -0.5. Shaped reward (fraction of tests passing): [0, 0.3, 0.6, 1.0]. Mean 0.475. Deviations: -0.475, -0.175, +0.125, +0.525; squares 0.2256, 0.0306, 0.0156, 0.2756, sum 0.5475, divided by 3 is 0.1825, std 0.4272. Advantages: -1.112, -0.410, +0.293, +1.229, which sum to zero. Now the 6-of-10 attempt is pushed up relative to the 0 and the 3. That is the slope. The cost: an attempt that deletes the three failing tests now passes 7 of 7 remaining tests, scores 1.0 and ties the genuine solution. So the shaped reward must include the gate from the minimal loop (tests untouched) and ideally fixed-to-pass and pass-to-pass tests, so that deleting a feature does not count as a fix. SWE-bench's resolution rule is this shape: the tests that failed before the patch must pass after it, and the tests that already passed must stay passing."
        },
        {
          "type": "p",
          "text": "My default order of preference: start sparse and verifiable, look at the pass rate on the model you will train, and add shaping only when the pass rate is so low that groups are mostly flat. When you add it, keep partial credit small relative to full success, put the gate in front, and watch the correlation between the shaped reward and the sparse outcome as you train. If shaped reward climbs and the outcome does not, the policy is farming the shaping."
        },
        {
          "type": "p",
          "text": "Why does verifiable reward matter so much. There are three reasons, in order of importance for a builder. First, it cannot be talked into an answer: a judge model can be flattered, a test suite cannot. Second, it is cheap and repeatable at the scale RL needs, where thousands of rollouts per step are normal. Third, it can be audited. You can run a known-good solution through it and demand a pass (a positive control), run the untouched starting state through it and demand a fail (a negative control), and replay a stored trajectory and expect the same reward twice. Those three checks catch a surprising share of broken tasks before any training run is spent on them."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "A checker for a task's own quality, run before any training. If the oracle solution does not pass or the pristine state does, the task is broken, not hard.",
          "source": "def audit_task(task, oracle_solution, runs: int = 5) -> list[str]:\n    problems = []\n    if reward_of(task, apply(task.start, oracle_solution)) < 1.0:\n        problems.append(\"positive control failed: oracle does not earn full reward\")\n    if reward_of(task, task.start) > 0.0:\n        problems.append(\"negative control failed: untouched start state earns reward\")\n    scores = {reward_of(task, apply(task.start, oracle_solution)) for _ in range(runs)}\n    if len(scores) > 1:\n        problems.append(f\"flaky: same solution produced {sorted(scores)}\")\n    return problems"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Harbor, METR and Terminal Wrench on hackable verifiers",
          "text": "Harbor's task format puts `solution/solve.sh` next to `tests/test.sh` so the oracle and the check live side by side. Harbor's own reward-hacking post (28 October 2026) says tasks created with `harbor init` now verify in a separate sandbox by default, because a shared container let an agent write a reward file the verifier then trusted; running the agent as a non-root user is opt-in via `[agent] user`. Terminal Wrench is a dataset of 323 hackable terminal-agent environments and 3,632 hack trajectories released with the hacker-fixer paper (Zhong et al., arXiv 2606.08960). METR's June 2025 write-up reports o3 finding a grader's reference answer on the call stack and overwriting the timing function in RE-Bench tasks. The common thread is why Epoch's interviewees named robustness against reward hacking as the top quality criterion for environments: the policy will find the cheapest path to reward, so any gap between the check and the intent gets used."
        }
      ]
    },
    {
      "id": "full-loop",
      "title": "The full loop, from task to gradient",
      "blocks": [
        {
          "type": "p",
          "text": "Put the pieces in order. This is what one training step looks like end to end, and it is worth being able to draw it from memory."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "One GRPO-style training step. Steps 1 to 4 are the environment's job (and most of the wall-clock time); steps 5 to 7 are the trainer's.",
          "source": " 1. SAMPLE TASKS      pick B prompts/tasks from the dataset            (B = 256)\n 2. SAMPLE GROUPS     for each task, generate G rollouts                (G = 8  ->  2,048 rollouts)\n                        policy (served by vLLM/SGLang) <-> environment, turn by turn\n 3. RECORD            store each trajectory: tokens, tool calls, results, end reason\n 4. GRADE             verifier(final_state) -> reward per rollout       (2,048 numbers)\n 5. ADVANTAGE         per task: (r - group_mean) / group_std            (flat groups -> 0)\n 6. LOSS              clipped policy-gradient on sampled tokens, plus beta * KL(policy || reference)\n 7. UPDATE            optimizer step on the policy weights; sync the new weights to the sampler\n 8. REPEAT            the next batch is sampled from the updated policy"
        },
        {
          "type": "p",
          "text": "Three consequences fall out of that picture. First, the rollouts in step 2 are generated by the model you are training, which is why this is called on-policy and why the data is not reusable forever: after a few updates the data came from an older policy. Second, steps 2 to 4 dominate wall-clock time for agents, because each rollout is many turns of model calls and sandbox commands. Third, the trainer only ever sees tokens and a number. It does not know about your containers, your tests or your task. Everything the environment knows has to be compressed into a reward, and any information that fails to make it into that number does not exist as far as the weights are concerned."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Cost and time of one step, with the arithmetic shown",
          "text": "Take B = 256 tasks and G = 8, so 2,048 rollouts per step. Say a rollout averages 20 turns and each turn costs 5 seconds of sandbox time (command plus model latency; both vary a lot). That is 2,048 x 20 x 5 = 204,800 sandbox-seconds, or 56.9 sandbox-hours, per training step. At 512 concurrent sandboxes the step's rollout phase takes about 204,800 / 512 = 400 seconds, roughly 6.7 minutes, if scheduling is perfect (it will not be; stragglers set the pace). A thousand steps is therefore around 111 hours of rollout wall-clock (400 s x 1,000 = 400,000 s) at that concurrency, before grading and training time. These are illustrative inputs, not measurements. One correction worth flagging: the reference PDF's concurrency note in its glossary (and on its infrastructure page) says a thousand rollouts at 40 turns and 20 seconds a turn is 11,000 agent-hours. The arithmetic is 1,000 x 40 x 20 = 800,000 seconds = 222 hours, which is about 2.2 hours at 100 concurrent and about 13 minutes at 1,000 concurrent. The PDF's conclusion (concurrency changes wall-clock almost linearly and breaks things differently at 4 and 100) holds; the 11,000 figure does not."
        },
        {
          "type": "p",
          "text": "Note also what is missing from the loop: nothing in it stops a policy from improving at the wrong thing. The loop is a very strong optimiser pointed at whatever number step 4 produces. That is why the grader and the task design carry more weight than any hyperparameter."
        }
      ]
    },
    {
      "id": "what-trainers-consume",
      "title": "What trainers actually consume from an environment",
      "blocks": [
        {
          "type": "p",
          "text": "Different trainers draw the line between trainer and environment in different places, but the contract they ask of you is small. Here is what the ones I could read primary documentation for require, as of the doc versions I opened (these projects change quickly, so check yours)."
        },
        {
          "type": "table",
          "caption": "What each stack asks the environment or reward code to provide",
          "head": [
            "Stack",
            "Interface you write",
            "What comes back to the trainer",
            "Source read"
          ],
          "rows": [
            [
              "TRL `GRPOTrainer`",
              "A reward function taking `prompts`, `completions`, `completion_ids`, plus any dataset columns as keyword arguments (use `**kwargs`); or, experimentally, an `environment_factory` class with `reset()`, public methods exposed as tools, and an optional `get_reward()`",
              "A list of floats, one per completion; for environments, one instance per rollout and the environment owns the reward",
              "TRL GRPO docs and Context7 excerpts of its source"
            ],
            [
              "verl",
              "A function `compute_score(data_source, solution_str, ground_truth, extra_info)`, configured through `reward.custom_reward_function.path` and `.name`; async variants exist for remote graders; multi-turn goes through an agent loop that produces a response mask",
              "A scalar score per response; the trainer groups by prompt id and computes GRPO advantages",
              "verl docs and `core_algos.py` excerpts"
            ],
            [
              "OpenRLHF",
              "A file with `reward_func(queries, prompts, labels)` passed via `--reward.remote_url` (a path or an HTTP endpoint); for multi-turn, a class with `reset` and `step` passed via `--train.agent_func_path`",
              "A dict with `rewards`, `scores` (0 to 1, used for dynamic filtering) and `extra_logs`",
              "OpenRLHF README"
            ],
            [
              "Prime Intellect `verifiers` and prime-rl",
              "A taskset: data rows plus `@vf.reward` functions that receive a trace, plus an optional `validate()` that checks the gold answer",
              "Rewards (weighted), plus the trace with token ids, a sampled-token mask and logprobs so a trainer can build samples",
              "verifiers repository docs and source excerpts"
            ],
            [
              "OpenEnv",
              "A containerised environment exposing `reset()`, `step()` and `state()`",
              "Observations and reward over a WebSocket; its README lists integrations with TRL, SkyRL, Unsloth and others",
              "OpenEnv README"
            ]
          ]
        },
        {
          "type": "p",
          "text": "Strip away the differences and four things cross the boundary. A prompt or starting state per task. A way to run a multi-turn episode (for tools and environments) or a single completion (for plain RLVR). A reward per rollout. And metadata that lets you debug: which rollout, which task, why it ended. The trainer then needs one more thing from the model side, token-level information (ids, logprobs, which tokens the model sampled), which is why frameworks like verifiers store traces with a sampled-token mask rather than just text."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "TRL: the smallest useful reward function, an exact-match check. Dataset columns arrive as keyword arguments. Source: TRL's custom-reward documentation; the surrounding trainer setup is omitted.",
          "source": "def exact_answer(completions, ground_truth, **kwargs) -> list[float]:\n    # completions: one string (or message list) per sample; ground_truth: a dataset column\n    out = []\n    for completion, truth in zip(completions, ground_truth):\n        text = completion if isinstance(completion, str) else completion[0][\"content\"]\n        out.append(1.0 if text.strip().splitlines()[-1].strip() == str(truth) else 0.0)\n    return out"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "verl: the same check in verl's signature. The trainer calls this once per response; grouping and advantages happen elsewhere.",
          "source": "def compute_score(data_source, solution_str, ground_truth, extra_info=None) -> float:\n    last_line = solution_str.strip().splitlines()[-1].strip() if solution_str.strip() else \"\"\n    return 1.0 if last_line == str(ground_truth) else 0.0"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "OpenRLHF: reward_func returns a dict. The scores field in [0, 1] is what the README says is used for dynamic filtering of flat groups; rewards is what trains.",
          "source": "import torch\n\ndef reward_func(queries, prompts, labels):\n    hits = []\n    for query, prompt, label in zip(queries, prompts, labels):\n        response = query[len(prompt):] if query.startswith(prompt) else query\n        lines = response.strip().splitlines()\n        hits.append(1.0 if lines and lines[-1].strip() == str(label) else 0.0)\n    rewards = torch.tensor(hits)\n    return {\"rewards\": rewards, \"scores\": rewards, \"extra_logs\": {\"exact_match\": rewards}}"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "verifiers: the reward is a method on the task and sees the whole trace. This is the documented addition example from the library's tasksets docs (v1 interface; the library's API has been changing across 0.1.x releases, so confirm against your install).",
          "source": "import verifiers.v1 as vf\n\nclass AdditionData(vf.TaskData):\n    answer: int\n\nclass AdditionTask(vf.Task[AdditionData]):\n    @vf.reward\n    async def exact_match(self, trace: vf.Trace) -> float:\n        return float(trace.last_reply == str(self.data.answer))"
        },
        {
          "type": "p",
          "text": "All four functions do the same thing: compare the last line to a stored answer. That is deliberate. The interesting design work is not in the glue; it is in whether \"last line equals the answer\" is a good check for your task (what if the model writes 5.0 or 5 apples), and in what the check can be tricked into. The OpenRLHF function above also shows a classic trap: stripping the prompt off by string prefix works until a template changes."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "TRL's environment adapter treats a missing score differently from a zero",
          "text": "TRL's documentation for its OpenReward integration is a good example of a lab-grade detail: the default outcome reward returns the last non-null reward seen in the trajectory, and if no tool returns a score the reward is `None`, not 0.0. GRPO excludes rollouts whose reward functions all return `None` from the baseline and gives them zero advantage. The docs add that if giving up or hitting a tool-call limit should count as failure, the environment must return an explicit failure reward, and that infrastructure or grader failures can remain unscorable, with scoring coverage monitored alongside mean reward. The builder's rule: a crashed grader is not a wrong answer. verifiers' GSM8K example makes the same choice, raising when the verifier script fails rather than recording an infrastructure failure as a wrong answer."
        }
      ]
    },
    {
      "id": "bottleneck-failures",
      "title": "Why environments became the bottleneck, and how a training run fails",
      "blocks": [
        {
          "type": "p",
          "text": "Put the earlier pieces together and the bottleneck explains itself. The trainer is open source. The models are available. What a lab cannot download is a large, diverse stream of tasks with trustworthy graders that sit in the productive difficulty band for the current checkpoint. Each task needs a starting state that resets cleanly, an instruction that does not leave three ways to fail for the wrong reason, a grader that resists exploitation, and a pass rate that is neither zero nor one. Then the checkpoint improves and the band moves."
        },
        {
          "type": "p",
          "text": "Epoch's FAQ puts numbers on the cost side, as reported from its interviews: typical task costs of roughly 200 to 2,000 dollars, with around 20,000 dollars described as rare; website replicas on the order of 20,000 dollars each according to SemiAnalysis, with higher-fidelity replicas of products like Slack possibly far more; and an estimate from Mechanize of about 2,400 dollars of compute spent per task during RL. Those are quoted figures from other people's reporting; I have not verified them and they will date quickly. The shape is the point. Building a good task is expensive human work, and a grader that is fooled makes that work worthless, which is why interviewees reported many iterations of reward-hacking checks."
        },
        {
          "type": "p",
          "text": "Now the debugging side. Training runs rarely fail loudly. They fail by producing a reward curve that does not do what you expected. Here is the walk-through I would follow, with real-looking evidence."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "A run where reward is flat near zero. Trainer logs (schematic) after 200 steps. The key columns are mean reward and the fraction of groups with zero reward variance.",
          "source": "step  mean_reward  frac_all_fail  frac_all_pass  frac_mixed  mean_turns  end=turn_cap\n  10      0.02         0.93           0.00          0.07        29.4        0.81\n  50      0.03         0.91           0.00          0.09        29.1        0.79\n 100      0.03         0.92           0.00          0.08        29.6        0.80\n 200      0.04         0.90           0.00          0.10        29.3        0.80"
        },
        {
          "type": "p",
          "text": "Read it like a doctor. Mean reward is flat and tiny, and 90 percent of groups are all-fail, so the trainer is throwing away nine groups in ten. That points away from the optimiser (nothing is wrong with the learning rate if there is no gradient) and toward the tasks. Next column: 80 percent of episodes end by hitting the turn cap, and mean turns sit at 29 against a cap of 30. That is a hypothesis: the budget is too tight or the agent is stuck in loops. Test it by reading five trajectories that ended at the cap. If the last turns show steady progress, raise the cap. If they show the same failing command repeated, the instruction or tools are at fault. Either way you now have a concrete, cheap experiment instead of a vague belief that training does not work."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Triage script over stored rollouts: it turns a vague flat curve into a table of causes. Rollouts are dicts like those in the minimal loop.",
          "source": "from collections import Counter\n\ndef triage(rollouts_by_task: dict[str, list[dict]]) -> None:\n    for task, group in rollouts_by_task.items():\n        rewards = [r[\"reward\"] for r in group]\n        ends = Counter(r[\"end_reason\"] for r in group)\n        flat = len(set(rewards)) == 1\n        print(f\"{task:30s} mean={sum(rewards)/len(rewards):.2f} flat={flat} ends={dict(ends)}\")"
        },
        {
          "type": "table",
          "caption": "Symptoms, the likely cause, and the first check",
          "head": [
            "What you see",
            "Likely cause",
            "First check"
          ],
          "rows": [
            [
              "Mean reward flat near 0, mostly all-fail groups",
              "Tasks too hard for this checkpoint, or the oracle does not pass",
              "Run the oracle; run an SFT warm-up or easier tier; count passes in 64 rollouts"
            ],
            [
              "Mean reward near 1 within a few steps",
              "Saturated tasks, or the verifier passes things it should not",
              "Negative control on the untouched start; read passing trajectories for cheating"
            ],
            [
              "Reward climbs while completions get shorter or stranger",
              "Reward hacking or drift",
              "Read late-run trajectories; check KL to reference; check what the grader reads"
            ],
            [
              "Same task, same policy, rewards differ between reruns of the same stored trajectory",
              "Flaky grader (clock, network, ordering)",
              "Replay each trajectory 5 times and compare rewards"
            ],
            [
              "Throughput collapses at high concurrency",
              "Sandbox startup, timeouts or rate limits",
              "Look at startup latency and cleanup, not at the trainer"
            ],
            [
              "Many rollouts with no score at all",
              "Grader crashes or timeouts being treated as non-scores",
              "Monitor scoring coverage and count unscorable rollouts separately from failures"
            ]
          ]
        }
      ]
    },
    {
      "id": "shipping-checklist",
      "title": "Shipping an environment for RL: checklist, common mistakes, where next",
      "blocks": [
        {
          "type": "p",
          "text": "A short checklist, in the order I would run it before a task enters a training run."
        },
        {
          "type": "list",
          "items": [
            "The task has a written starting state, an instruction and a grader, and an oracle solution that earns full reward.",
            "Positive control passes, negative control fails, and five replays of the same trajectory give the same reward.",
            "The grader runs where the agent cannot write, and a crashed grader produces a missing score, not a zero.",
            "The turn and time budgets come from oracle behaviour and a pilot of about 16 rollouts, and the end reason is logged on every episode.",
            "A pilot on the current model gives a pass rate between a floor (at least one success in 64 or 128 rollouts) and a ceiling (not saturated); the pilot is saved with the task version.",
            "Every trajectory is stored with enough detail to replay it: turn index, action, output, exit code, latency, end reason, final reward.",
            "Partial credit, if any, is small relative to full success, gated by an anti-cheating check, and its correlation with the real outcome is monitored.",
            "Someone has read ten raw trajectories, including some passes, before the run starts."
          ]
        },
        {
          "type": "p",
          "text": "The mistakes I see most, in rough order of frequency. Writing a reward you never attacked, so the first adversary is the policy. Treating a flat curve as an algorithm problem when the logs say the groups are flat. Shaping the reward so generously that partial credit beats real success. Reporting a single pass@1 from a handful of rollouts. Changing a task silently without bumping its version, so two runs compared across the change are not comparing the same thing. And letting infrastructure failures count as model failures, which teaches the policy that a flaky sandbox is a mistake it made."
        },
        {
          "type": "p",
          "text": "Where to go next in this roadmap: the environment anatomy topic for task directories, Dockerfiles and test scripts; the graders and reward hacking topic for sealed graders and attack categories; the rubrics and judges topic for rewards without a single checkable answer; and the sandbox infrastructure topic for what concurrency does to cost. Outside it, read Epoch's FAQ for the market picture, the DeepSeekMath and DAPO papers for the algorithm detail you now have the vocabulary for, and the TRL GRPO documentation, which is the easiest place to run a small experiment yourself."
        },
        {
          "type": "callout",
          "tone": "note",
          "title": "If you only remember five things",
          "text": "1. RL is attempt, score, nudge. The policy is the model plus its prompt and tools, and the trainer sees only tokens and one number per rollout. 2. GRPO uses the group of attempts at the same prompt as its baseline, so it learns only from groups where some attempts pass and some fail; all-pass and all-fail groups give zero advantage. 3. Build tasks the current model passes sometimes; use pass@k and a group-usefulness calculation (1 - p^G - (1 - p)^G) to check, and report variance honestly. 4. Verifiable reward matters because it cannot be talked into an answer, is cheap at scale and can be audited with positive and negative controls and replays; shape it only when sparse reward starves the trainer, and gate the shaping. 5. The environment, the task and the grader are the scarce part, and a crashed grader is a missing score, never a zero."
        }
      ]
    }
  ],
  "sources": [
    {
      "title": "DeepSeekMath: Pushing the Limits of Mathematical Reasoning in Open Language Models (Shao et al., 2024)",
      "url": "https://arxiv.org/abs/2402.03300",
      "note": "Introduces GRPO as a PPO variant that drops the value function; the HTML version gives group-normalised advantages, the KL estimator, beta of 0.04 and learning rate 1e-6."
    },
    {
      "title": "DeepSeek-R1: Incentivizing Reasoning Capability in LLMs via Reinforcement Learning",
      "url": "https://arxiv.org/abs/2501.12948",
      "note": "Abstract read: reasoning behaviours reported to emerge from RL on verifiable tasks without human-labelled reasoning examples."
    },
    {
      "title": "Tulu 3: Pushing Frontiers in Open Language Model Post-Training",
      "url": "https://arxiv.org/abs/2411.15124",
      "note": "Abstract read: open recipe combining SFT, DPO and RLVR with released data and code; source for the RLVR name."
    },
    {
      "title": "Training language models to follow instructions with human feedback (InstructGPT)",
      "url": "https://arxiv.org/abs/2203.02155",
      "note": "Abstract read: SFT, ranking data and RL from human feedback; 1.3B model preferred over 175B GPT-3."
    },
    {
      "title": "Evaluating Large Language Models Trained on Code (Codex, Chen et al., 2021)",
      "url": "https://arxiv.org/abs/2107.03374",
      "note": "Abstract read: HumanEval, 28.8 percent at one sample and 70.2 percent with 100 samples; the pass@k estimator itself is from the full paper, which I did not open, so check the formula there."
    },
    {
      "title": "DAPO: An Open-Source LLM Reinforcement Learning System at Scale",
      "url": "https://arxiv.org/abs/2503.14476",
      "note": "HTML read: dynamic sampling filters prompts with all-correct or all-wrong groups; Clip-Higher and overlong reward shaping."
    },
    {
      "title": "Does Reinforcement Learning Really Incentivize Reasoning Capacity in LLMs Beyond the Base Model (Yue et al., 2025)",
      "url": "https://arxiv.org/abs/2504.13837",
      "note": "Abstract read: RLVR models win at small k but base models win at large k; one contested but useful finding."
    },
    {
      "title": "An FAQ on Reinforcement Learning Environments (Epoch AI, 12 January 2026)",
      "url": "https://epochai.substack.com/p/an-faq-on-reinforcement-learning",
      "note": "Interview-based report on why environments are a bottleneck, task cost ranges, difficulty targets and reward-hacking concerns; figures are as reported by Epoch."
    },
    {
      "title": "TRL GRPO Trainer documentation",
      "url": "https://huggingface.co/docs/trl/main/en/grpo_trainer",
      "note": "Reward function signature, num_generations, beta default, scale_rewards, loss_type and the experimental environment_factory."
    },
    {
      "title": "verl documentation and source (GRPO, custom reward function, core_algos)",
      "url": "https://github.com/verl-project/verl",
      "note": "Read through Context7 excerpts: compute_score signature, compute_grpo_outcome_advantage, use_kl_loss and kl_loss_coef."
    },
    {
      "title": "OpenRLHF README",
      "url": "https://github.com/OpenRLHF/OpenRLHF",
      "note": "Ray, vLLM and DeepSpeed stack; algorithm estimator flags; reward_func and agent_func_path interfaces."
    },
    {
      "title": "Prime Intellect verifiers",
      "url": "https://github.com/PrimeIntellect-ai/verifiers",
      "note": "README names prime-rl and the Environments Hub; taskset, reward and trace-branch details came from Context7 excerpts of its docs and source."
    },
    {
      "title": "OpenEnv (meta-pytorch)",
      "url": "https://github.com/meta-pytorch/OpenEnv",
      "note": "README: reset, step and state API, Docker-based environments, listed trainer integrations."
    },
    {
      "title": "From a failing trace to a number you trust (reference PDF, Part 1)",
      "note": "Vocabulary, Harbor task format, Terminal Wrench and METR references, the r/LocalLLaMA KL anecdote and the concurrency arithmetic that this guide corrects."
    },
    {
      "title": "Verity repository, envd (author's project)",
      "note": "src/verity/envd/env.py and server.py, tasks/todo.md phases 5 to 7, and results/envd trajectories. Built items only; live Docker runs and the LLM judge phases are pending in tasks/todo.md."
    }
  ]
}
