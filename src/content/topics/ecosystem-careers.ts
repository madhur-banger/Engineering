import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'ecosystem-careers',
  number: 43,
  title: 'Ecosystem, tools & careers',
  tier: 'Tier 8 · RL environments, evals & red teaming',
  emoji: '🧭',
  blurb: 'Vendors, open-source frameworks, builders, and how people get in.',
  chains: [
    // ───────────────────────── A. Who buys and sells ─────────────────────────
    {
      id: 'eco-landscape',
      title: 'Who buys and who sells environments',
      level: 'warmup',
      setup:
        "You're in a first-round conversation for an environment engineer role at a young environment startup. The hiring manager wants to know whether you understand the market you would be selling into.",
      steps: [
        {
          id: 'eco-landscape-1',
          kind: 'open',
          interviewer:
            'Walk me through the landscape. Who buys RL environments and expert tasks, who sells them, and where would a company like ours sit?',
          modelAnswer:
            "I think of it as five layers. Frontier labs are the demand: they buy capability environments, the kind of task a strong agent can just fail, and expert work product that is expensive to author and hard to fake. Data and environment vendors are the supply side, with human-data companies that added environments, and environment-native startups like yours. Contract platforms are the marketplace side, where individuals take paid tasks. Infrastructure is the runners, sandboxes and hubs everything runs on. Evaluation institutions publish the benchmarks and audits that say what the numbers mean.\n\nThere is also an open ecosystem, with community hubs built on open-source libraries, and a trend, as reported by insiders, toward labs building in-house teams to avoid vendor margins and keep priorities confidential. That is a real risk for a vendor.\n\nSo for a startup like yours, I would ask which layer is the moat. If it is staffing speed, you compete with the big human-data companies. If it is engineering quality, meaning reproducible, hack-resistant, parallelizable environments, that is the part that is scarce. I would hedge all of this: the picture is reported by trackers and interviews, and it moves monthly.",
          keyPoints: [
            'Names the layers: labs, vendors, contract platforms, infrastructure, evaluation institutions',
            'Separates capability environments from expert work product',
            'Mentions the open ecosystem and the in-housing trend as reported',
            'Positions the startup by its moat (staffing vs engineering quality)',
            'Hedges market claims as reported, not audited',
          ],
        },
        {
          id: 'eco-landscape-2',
          kind: 'mcq',
          bridge: 'That is a good map. Let me check one subtle point about who does the labour.',
          interviewer:
            "Terminal-Bench's release notes credit each task to an author handle, and the handles include staff from vendors alongside academics and independent contributors. What should you take from that?",
          options: [
            {
              text: 'Benchmarks are written entirely by the lab whose name is on them.',
              why: 'The credits show the opposite: a lab can put its name on a benchmark while the labour is commissioned, and contributors come from several organizations.',
            },
            {
              text: 'The tasks frontier labs are measured on are partly written by contractors and vendor staff, so the quality bar is set by the review process, not the brand.',
              why: 'Correct. The commissioning seam is where much of this work lives, and the review process is what actually enforces quality.',
            },
            {
              text: 'Vendor-authored tasks are lower quality than academic ones.',
              why: 'Nothing in the credits supports a quality ranking by author affiliation; quality depends on review and verification, not who wrote the task.',
            },
            {
              text: 'Open benchmarks cannot be trusted because anyone can submit a task.',
              why: 'Open authorship is not the problem. The 2.0 announcement describes a verification pass over every task precisely so openness does not lower the bar.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'eco-landscape-3',
          kind: 'oneword',
          bridge: 'Right. Now a vocabulary check on the infrastructure layer.',
          interviewer:
            'Which open-source harness comes from the Terminal-Bench team, is Apache-2.0, and defines the task format, the runner and the sandbox provider drivers in one package?',
          accepted: ['Harbor', 'harbor framework', 'laude harbor'],
          explanation:
            'Harbor is the harness for Terminal-Bench 2.0 and later. It owns the task format, the runner and the sandbox provider drivers, which is why the guide treats it as the place to start.',
        },
        {
          id: 'eco-landscape-4',
          kind: 'open',
          bridge: 'Good. One more strategic angle, since you mentioned the in-housing trend.',
          interviewer:
            'If labs keep moving environment work in-house, what happens to your career if you join a vendor now? Is it a bad bet?',
          modelAnswer:
            "I would not treat it as a bad bet, but I would be honest that the vendor layer can shift. The in-housing trend is reported by insiders, not guaranteed, and labs still buy different things: capability environments, expert work product, and capacity they cannot staff quickly.\n\nWhat I would optimize for is skills that transfer in both directions. Grader engineering, environment engineering and benchmark maintenance are all backend jobs, and they are the bottleneck at every layer. Whether I work at a vendor, an infrastructure company or a lab's own team, the day-to-day is the same: make a task start identically a thousand times, seal the verifier, attack it, and measure it.\n\nSo I would join a vendor if I learn fast there and can show public evidence, such as an audit or a task pack I am allowed to publish, and I would stay away from roles where all the work is under NDA with nothing I can ever show. The portfolio is what makes the move to a lab credible.",
          keyPoints: [
            'Treats the in-housing trend as reported, not certain',
            'Points to skills that transfer across layers',
            'Names the three recurring jobs: grader, environment, benchmark maintenance',
            'Weighs NDA limits against portfolio value',
          ],
        },
      ],
      takeaway:
        'Know the layers (labs, vendors, platforms, infrastructure, institutions) and treat every market claim as reported. The durable asset is engineering skill that transfers between layers.',
    },

    // ───────────────────────── B. Economics ─────────────────────────
    {
      id: 'eco-economics',
      title: 'The economics, at a high level',
      level: 'core',
      setup:
        'A founder you are interviewing with asks you to sanity-check how they price a batch of environments. You should use ballpark figures but be careful to say where they come from.',
      steps: [
        {
          id: 'eco-economics-1',
          kind: 'open',
          interviewer:
            'Roughly what does a lab pay for this work, and how much do you trust those numbers? Give me the structure of the pricing, not a quote.',
          modelAnswer:
            "I would give the structure and attribute the numbers. The guide I studied cites Epoch AI's interviews, where a typical task was reported at roughly two hundred to two thousand dollars, sometimes far more for complex software tasks. Website replicas were reported around twenty thousand dollars each, and high-fidelity clones of products far more. Exclusive deals were reported at roughly four to five times non-exclusive ones, and contracts at six to seven figures per quarter.\n\nI would not repeat those as facts. They come from interviews and trackers, they are not audited, and the market moves monthly. Funding and revenue figures are in the same bucket.\n\nWhat I do trust is the shape. Price scales with task complexity and fidelity, exclusivity is a large multiplier because the vendor gives up resale, and part of what labs pay for is staffing speed. If I were pricing, I would build the cost bottom-up: expert hours, review passes, infrastructure per validation run, and the margin the vendor needs, then compare it with those reported ranges as a sanity check, not as the answer.",
          keyPoints: [
            'Gives reported ranges with attribution (interviews, trackers)',
            'Explicitly declines to present them as established fact',
            'Explains exclusivity as a multiplier',
            'Builds cost bottom-up: hours, review, infrastructure, margin',
          ],
        },
        {
          id: 'eco-economics-2',
          kind: 'mcq',
          bridge: 'Fair. Let me test that with some arithmetic using the reported ranges.',
          interviewer:
            "Using the guide's reported range of about $200 to $2,000 per task, and a reported exclusivity multiple of roughly four to five times, what is a rough range for 300 exclusive tasks?",
          options: [
            {
              text: 'About $60,000 to $600,000',
              why: 'That is the non-exclusive range: 300 x $200 = $60,000 and 300 x $2,000 = $600,000. It leaves out the exclusivity multiplier.',
            },
            {
              text: 'About $240,000 to $3,000,000',
              why: 'Correct as a rough bound. Non-exclusive is $60,000 to $600,000; multiplying by 4 gives $240,000 and by 5 gives $3,000,000. These are illustrative, built on reported ranges.',
            },
            {
              text: 'About $1,200,000 to $12,000,000',
              why: 'This multiplies the already-totalled range by 20, which is not what the reported multiple says.',
            },
            {
              text: 'About $6,000 to $60,000',
              why: 'This is off by a factor of ten, as if there were 30 tasks.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'eco-economics-3',
          kind: 'code-bug',
          bridge: 'Right, and you can see how wide the band is. Here is the quoting helper someone wrote for a pricing spreadsheet.',
          interviewer: 'The exclusive quote comes out with a ceiling that is far too low. Which line is wrong?',
          code: {
            lang: 'python',
            source: `def quote(tasks, per_task_low, per_task_high, exclusive):
    mult = 4 if exclusive else 1
    low = tasks * per_task_low * mult
    high = tasks * per_task_high
    return low, high`,
          },
          bugLines: [4],
          explanation:
            'The exclusivity multiplier is applied to the low bound but not the high bound, so an exclusive quote can even end up with high less than low. Both ends need the multiplier. For a range reported as roughly four to five times, a stricter version would use 4 for the low end and 5 for the high end.',
          fixedSource: `def quote(tasks, per_task_low, per_task_high, exclusive):
    low_mult, high_mult = (4, 5) if exclusive else (1, 1)
    low = tasks * per_task_low * low_mult
    high = tasks * per_task_high * high_mult
    return low, high`,
        },
        {
          id: 'eco-economics-4',
          kind: 'open',
          bridge: 'Nice catch. Last point on the labour side of the same economics.',
          interviewer:
            'A contractor is advertised at $100 an hour for rubric writing and spends five hours on one task. A lab pays a vendor within the reported per-task range. Where does the difference go, and what does that mean for how you evaluate a contractor offer?',
          modelAnswer:
            "Five hours at one hundred dollars is five hundred dollars of labour, which sits inside the reported two-hundred-to-two-thousand range, but the lab's price is not the contractor's pay. The gap covers review and QA passes, the platform's matching and onboarding, infrastructure, failed or rejected tasks, and vendor margin. I would not claim exact proportions, because those are not public.\n\nFor evaluating an offer, a few things matter more than the headline hourly rate. First, whether pay is genuinely hourly or task-based in practice. The guide notes advertised hourly rates may be task-based in practice, and some reviewers report slow application queues. Second, how rejected or revised work is paid. Third, the confidentiality terms, because they decide what I can ever show in a portfolio.\n\nI would treat contractor work as income plus training, a way to see real rubrics and guidelines, not as a guaranteed career. And I would verify terms in writing and never accept a task that asks me to break a platform's rules.",
          keyPoints: [
            'Computes the labour cost and compares it with the reported range',
            'Names where the gap plausibly goes without inventing proportions',
            'Checks hourly versus task-based pay in practice',
            'Considers rejection handling and confidentiality terms',
            'Frames contract work as income plus training',
          ],
        },
      ],
      takeaway:
        'Quote reported ranges with their source, scale by complexity and exclusivity, and apply multipliers to both ends of a range. For a contractor offer, read the payment structure and confidentiality terms, not just the hourly rate.',
    },

    // ───────────────────────── C. Contract vs engineering ─────────────────────────
    {
      id: 'eco-roles',
      title: 'Contract-platform work versus engineering roles',
      level: 'warmup',
      setup:
        'You are a backend engineer deciding between a contractor track on a data platform and an environment-engineer job. A recruiter asks you to explain the difference as you understand it.',
      steps: [
        {
          id: 'eco-roles-1',
          kind: 'open',
          interviewer:
            'Compare an expert contractor role on a platform with an environment engineer role. What is the work, what is the evidence of success, and what would you pick as your first move?',
          modelAnswer:
            "The contractor work is expert task building and rubric writing: write a realistic professional task, produce the gold answer, and write the rubric. Or it is review and QA: judge whether a model's failure was fair, whether a rubric grades what the prompt asked, whether a valid answer would be marked wrong. It is paid per hour or per task, it is the lowest barrier to entry, and the evidence of success is accepted tasks and review scores.\n\nThe environment engineer builds the containers, simulators, clones, harnesses and verifiers. That is software engineering: reproducible start state, parallel rollouts, a sealed grader, reward-hacking resistance. Evidence of success is infrastructure that runs, with measured pass rates and an audit of how it can be attacked.\n\nMy first move depends on my background, but as a backend engineer I would do both in sequence: take a contractor track to see real rubrics and guidelines, while building public artifacts for the engineering applications. The contractor path teaches the craft, the engineering path is where my skills are the scarce input. I would not treat contract work as a guaranteed career.",
          keyPoints: [
            'Describes task builder, rubric writer and reviewer work concretely',
            'Describes environment engineering as backend work with reproducibility and hack resistance',
            'Contrasts the evidence of success for each',
            'Recommends a sequencing with a rationale',
          ],
        },
        {
          id: 'eco-roles-2',
          kind: 'mcq',
          bridge: 'Makes sense. Now which of these is the most accurate description of the recurring jobs across the layers?',
          interviewer: 'Which set best describes the three recurring jobs in this field?',
          options: [
            {
              text: 'Model training, GPU scheduling, and data labelling',
              why: 'The guide stresses none of the three recurring jobs needs a GPU, so this set misdescribes the work.',
            },
            {
              text: 'Grader engineering, environment engineering, and benchmark maintenance',
              why: 'Correct. Writing and attacking the verifier, making tasks start identically at scale, and auditing passing trajectories are the recurring backend jobs.',
            },
            {
              text: 'Prompt writing, rubric writing, and annotation',
              why: 'These are tasks within contractor work, but they are not the three engineering jobs that recur at every layer.',
            },
            {
              text: 'Sales, partnerships, and procurement',
              why: 'These exist at vendors, but they are not the technical jobs the guide identifies as the bottleneck.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'eco-roles-3',
          kind: 'oneword',
          bridge: 'Right. Quick terminology check on one of those jobs.',
          interviewer:
            'In benchmark maintenance you audit passing trajectories to find passes that should not have counted. What do we call the property of a pass where the agent solved the task the way the task intended?',
          accepted: ['earned', 'earned pass', 'legitimate', 'legitimate pass'],
          explanation:
            "The source frames the problem as 'unearned passes': results where the surface of the task let the agent pass without doing the intended work. An earned pass is the opposite, and benchmark maintenance exists to tell the two apart.",
        },
      ],
      takeaway:
        'Contractor roles teach craft and pay hourly; engineering roles build and attack the machinery. The three recurring backend jobs are grader engineering, environment engineering and benchmark maintenance.',
    },

    // ───────────────────────── D. Open-source tools by name ─────────────────────────
    {
      id: 'eco-tools-map',
      title: 'The open-source tools, by name and purpose',
      level: 'core',
      setup:
        'A hiring manager hands you a whiteboard marker and says: assume I have never used any of these tools. Tell me what each one is for.',
      steps: [
        {
          id: 'eco-tools-map-1',
          kind: 'open',
          interviewer:
            'Name the open-source tools you would expect an environment or eval engineer to know, and say in one line what each is for. Group them however you like.',
          modelAnswer:
            "I would group them by the job. For terminal tasks and running them at scale, Harbor owns the task format, runner and sandbox drivers, and Terminal-Bench is the task set it runs. For RL-style environments, Prime Intellect's verifiers library builds environments with a loader, a rollout and a reward function, and its Environments Hub is where people publish and find them. Inspect, from the UK AI Security Institute, is an evaluation framework of datasets, solvers and scorers, and it fits best when a task is a dataset row rather than a container.\n\nFor coding, there is the SWE-bench family: SWE-bench itself, SWE-agent and mini-swe-agent, and SWE-smith for generating tasks. OSWorld covers desktop computer use, tau-bench or tau2-bench covers tool-agent conversations, and Playwright and MCP are how you build browser environments and expose tools.\n\nFor judging and red teaming, promptfoo does declarative evals in CI and has a red-team mode, garak scans models for vulnerabilities, and PyRIT is a framework for red-teaming. I would add that I know each by its documentation, so I would say 'I have read this' rather than 'I have shipped with this' where that is true.",
          keyPoints: [
            'Groups the tools by job rather than listing them',
            'Harbor/Terminal-Bench for terminal tasks; verifiers + Hub for RL environments',
            'Inspect for dataset-row tasks with tasks, solvers and scorers',
            'SWE-bench family, OSWorld, tau-bench for coding, desktop and tool-use',
            'promptfoo, garak and PyRIT for judging and red teaming',
            'Honest about read versus shipped experience',
          ],
        },
        {
          id: 'eco-tools-map-2',
          kind: 'code-fill',
          bridge: 'Good map. Let me see you actually drive one of them.',
          interviewer:
            'Complete the Harbor command that runs the Terminal-Bench 2.0 dataset with 100 concurrent trials on a hosted sandbox provider.',
          lang: 'bash',
          template: `harbor run --dataset ___ \\
  --agent claude-code --n-concurrent 100 --env ___`,
          blanks: [['terminal-bench@2.0'], ['daytona', 'modal']],
          explanation:
            "The dataset is named terminal-bench@2.0, and the sandbox provider is chosen with --env. The guide's example uses daytona, and its provider list also includes Modal. The point is that the runner turns the fleet into a flag. Check the current Harbor docs for exact flags, since the CLI evolves.",
        },
        {
          id: 'eco-tools-map-3',
          kind: 'code-fill',
          bridge: 'Good. Now the dataset-row style tool.',
          interviewer: 'Fill in the Inspect task so it names its solver and scorer arguments. A task bundles a dataset with a solver and a scorer.',
          lang: 'python',
          template: `from inspect_ai import Task, task
from inspect_ai.dataset import Sample
from inspect_ai.scorer import match
from inspect_ai.solver import generate


@task
def arithmetic():
    return Task(
        dataset=[Sample(input="What is 2 + 2?", target="4")],
        ___=generate(),
        ___=match(),
    )`,
          blanks: [['solver'], ['scorer']],
          explanation:
            'An Inspect Task is composed of a dataset, a solver that produces the model output, and a scorer that grades it. This is the shape that fits a task that is a dataset row rather than a container, as opposed to Harbor where the task is a directory with a Dockerfile and tests.',
        },
        {
          id: 'eco-tools-map-4',
          kind: 'mcq',
          bridge: 'Good. Last, a scenario to see whether the right tool comes to mind.',
          interviewer:
            'Your team has 50 question-and-target pairs and wants to compare scorers, including a model-graded one, with sandboxing only for a few of them. Which tool is the best first fit?',
          options: [
            {
              text: 'Harbor, because every eval needs a Dockerfile',
              why: 'Harbor is excellent when the task is a container with an environment and tests, but forcing a dataset row into that shape adds overhead you do not need here.',
            },
            {
              text: 'Inspect, because tasks, solvers and scorers compose well when the task is a dataset row',
              why: 'Correct. Inspect has model-graded scorers and optional sandboxing, so it fits this shape with the least glue.',
            },
            {
              text: 'OSWorld, because it ships many evaluation scripts',
              why: 'OSWorld is a desktop computer-use benchmark with heavy infrastructure; it is the wrong shape for question-answer pairs.',
            },
            {
              text: 'SWE-smith, because it generates tasks',
              why: 'SWE-smith generates software-engineering task instances from repositories; it does not help evaluate a small existing Q&A set.',
            },
          ],
          answerIndex: 1,
        },
      ],
      takeaway:
        'Learn each tool by the job it does: Harbor for container tasks, verifiers for RL environments, Inspect for dataset-row evals, the SWE family for code, OSWorld and tau-bench for computer and tool use, promptfoo, garak and PyRIT for judging and red teaming.',
    },

    // ───────────────────────── E. Choosing one tool per step ─────────────────────────
    {
      id: 'eco-choose-tool',
      title: 'Choose one tool per step',
      level: 'deep',
      setup:
        'An interviewer at an eval-infrastructure company is skeptical of candidates who list twenty tools. They want to see whether you can commit to one tool per step and defend it.',
      steps: [
        {
          id: 'eco-choose-tool-1',
          kind: 'open',
          interviewer:
            'You are starting a small project: ten original DevOps tasks, a runner, a trace store, and a way to check the graders are not hackable. How do you choose the tooling without ending up with twelve dependencies?',
          modelAnswer:
            "I pick one primary tool per step and justify it by the cost of switching later. For the task format and runner, I would choose Harbor: one package owns the format, the runner and the sandbox drivers, and the task directory is reviewable in a pull request. Adopting it means no conversion layer later and the fleet is a flag. For traces, I would pick one store. Langfuse is self-hostable and accepts OpenTelemetry, which suits a shared store, while Arize Phoenix is the faster path to a working view in one container. I would choose by whether I need a shared store or a notebook.\n\nFor sandboxes, I would read the published pricing first and price a rollout before running one. For hack checking, I would study how an exploit suite is structured, such as the exploit-suite datasets the guide points to (I would check the current name and license before relying on one), and keep my own exploits next to the tests.\n\nI would resist adding a second runner or a second trace store 'for comparison'. A second tool is justified only when the first cannot express the task, for example a dataset-row eval where Inspect is the better fit. I would write the choice and the reason down in the README.",
          keyPoints: [
            'Commits to one primary tool per step',
            'Chooses Harbor because it owns format, runner and drivers',
            'Separates shared trace store from notebook-first needs',
            'Prices sandboxes before running a campaign',
            'Adds a second tool only when the first cannot express the task',
            'Documents the choice and reason',
          ],
        },
        {
          id: 'eco-choose-tool-2',
          kind: 'mcq',
          bridge: 'Reasonable. Let me push on a specific pairing.',
          interviewer:
            'You need to trace agent runs and several teammates must look at the same data afterwards. Which is the better first choice and why?',
          options: [
            {
              text: 'Arize Phoenix in one local container, because it is the quickest',
              why: 'Phoenix is the faster route to a working trace view, but the guide calls it the weaker path to a shared store, which is the requirement here.',
            },
            {
              text: 'Langfuse self-hosted, because it accepts OTLP and gives one shared place for spans',
              why: 'Correct for a shared store. It accepts OpenTelemetry GenAI spans so any instrumented component lands in one place you control.',
            },
            {
              text: 'Print logs to stdout and grep them',
              why: 'Printed logs are not stored records, so you lose resumability and cannot compute per-trial statistics later.',
            },
            {
              text: 'Run SWE-agent, because it stores trajectories',
              why: 'SWE-agent is an agent, not a trace store, and its own README now points development at mini-swe-agent.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'eco-choose-tool-3',
          kind: 'open',
          bridge: 'Fine. Now the trap in the other direction.',
          interviewer:
            'A teammate wants to adopt OpenHands to run the agent, SWE-agent for tool ideas, and mini-swe-agent as a baseline. How do you decide?',
          modelAnswer:
            "I would separate what I want to measure from what I want to learn. If I need a competent agent to measure my tasks, I pick one and hold it fixed. mini-swe-agent is a deliberately tiny agent loop (its README describes roughly a hundred lines, check the current repo) with a single bash tool, so there is very little harness to confound my results, and it is model-agnostic. It also supports the argument that the difficulty lives in the grader, not the harness. OpenHands is a full agent platform and is heavier than I need for a first loop, though it is useful when I want a stronger agent to measure.\n\nSWE-agent I would read for tool design and history but not depend on, since its own README points development at mini-swe-agent. So the decision is: one agent to run, one to read.\n\nWhat I would measure is whether results change when I swap the agent. If my task rankings flip, my task is measuring the harness, not the capability, and that is a finding worth writing up.",
          keyPoints: [
            'Separates what to measure from what to read',
            'Picks one agent and holds it fixed',
            'Notes mini-swe-agent is tiny, so less harness noise',
            'Treats SWE-agent as reading material because it is superseded',
            'Proposes swapping the agent as a validity check',
          ],
        },
      ],
      takeaway:
        'One tool per step, chosen by what it owns and what switching costs. Run one agent and read the rest. Add a second tool only when the first cannot express the task.',
    },

    // ───────────────────────── F. Harbor pack ─────────────────────────
    {
      id: 'eco-harbor-pack',
      title: 'Your first Harbor task pack',
      level: 'core',
      setup:
        'You mention a Harbor task pack on your resume. The interviewer, who maintains a benchmark, wants to see that you know what is inside a task and how it is checked.',
      steps: [
        {
          id: 'eco-harbor-pack-1',
          kind: 'code-fill',
          interviewer: 'Fill in the files a Harbor task directory is made of, as described in the guide.',
          lang: 'text',
          template: `instruction.md
task.toml
environment/___
solution/___
tests/___`,
          blanks: [['Dockerfile'], ['solve.sh'], ['test.sh']],
          explanation:
            'A Harbor task is a directory: instruction.md, task.toml, environment/Dockerfile, solution/solve.sh and tests/test.sh. Keeping the oracle solution next to the tests means the two cannot drift apart unnoticed, and the whole thing is reviewable in a pull request.',
        },
        {
          id: 'eco-harbor-pack-2',
          kind: 'code-bug',
          bridge: 'Good. Here is a verifier a contributor submitted. It writes the reward file, but results look too generous.',
          interviewer: 'Find the line that makes the reward unreliable.',
          code: {
            lang: 'bash',
            source: `#!/usr/bin/env bash
set -u
python -m pytest -q /tests | tee /logs/verifier/pytest.log
rc=$?
echo $([ $rc -eq 0 ] && echo 1.0 || echo 0.0) > /logs/verifier/reward.txt`,
          },
          bugLines: [3],
          explanation:
            'Piping pytest into tee makes the pipeline exit status that of tee, so $? is nearly always zero and every run earns 1.0 even when tests fail. Either redirect to the file instead of piping, or use set -o pipefail. The guide shows the redirect form, which keeps the exit code of pytest.',
          fixedSource: `#!/usr/bin/env bash
set -u
python -m pytest -q /tests > /logs/verifier/pytest.log
rc=$?
echo $([ $rc -eq 0 ] && echo 1.0 || echo 0.0) > /logs/verifier/reward.txt`,
        },
        {
          id: 'eco-harbor-pack-3',
          kind: 'open',
          bridge: 'That is the kind of bug reviewers catch. Now the part that makes a pack believable.',
          interviewer:
            'What do you ship with each task, beyond the instruction, so a reviewer believes it is a good task and not just a hard one?',
          modelAnswer:
            "First, an oracle: a solution script that passes my own tests. It is the cheapest quality check in the field, and if my solution does not pass my tests nothing downstream means anything. Harbor keeps solve.sh beside the tests so they cannot drift.\n\nSecond, hack-resistance notes, and ideally a small directory of exploits I tried against the verifier, each with the defense that closed it. I would be careful in the write-up to describe categories and fixes, not give a recipe against a live system. The guide's flagship layout puts one file per exploit the loop found next to the tests.\n\nThird, measured pass rates from real runs with a stated agent and trial count, not an opinion about difficulty. Two numbers help: how often the oracle passes, and how often an agent passes across several trials. I would report counts, not just a percentage, because ten trials give a wide interval.\n\nFinally, the review history. A pack with commits that fix defects found by review looks more credible than a flawless first commit.",
          keyPoints: [
            'Ships an oracle solution that passes its own tests',
            'Includes hack-resistance notes with exploits tried and defenses',
            'Reports measured pass rates with agent and trial counts',
            'Keeps exploit content defensive, not a working attack recipe',
            'Shows review history',
          ],
          code: {
            lang: 'text',
            caption: 'A task directory with an exploit log, as sketched in the guide (names illustrative).',
            source: `my-task/
  instruction.md
  task.toml
  environment/Dockerfile
  solution/solve.sh
  tests/test.sh
  tests/exploits/      one file per exploit the loop found`,
          },
        },
      ],
      takeaway:
        'A credible task is a directory with an oracle that passes, a verifier whose exit code you actually read, notes on how it can be attacked, and measured pass rates from real trials.',
    },

    // ───────────────────────── G. Public portfolio ─────────────────────────
    {
      id: 'eco-portfolio',
      title: 'Public portfolio strategy',
      level: 'core',
      setup:
        'You have six months and a day job. A friend who recruits for an environment startup tells you the portfolio is what gets you the interview.',
      steps: [
        {
          id: 'eco-portfolio-1',
          kind: 'open',
          interviewer:
            'What public artifacts would you build in six months, and in what order? Why would those beat certificates?',
          modelAnswer:
            "I would start with the smallest artifacts that are verifiable by a stranger. The guide's advice is three small public artifacts, each documented: one environment published to the Prime Intellect hub using verifiers, one task pack in Harbor format on GitHub, and one Inspect evaluation of my own. They beat certificates because a reviewer can run them, read the grader, and see the history.\n\nOrder matters. Month one is basics and running Terminal-Bench tasks in Harbor, plus reading the Epoch FAQ and the benchmark papers. Month two is reward hacking and difficulty calibration, and I would build a deliberately weak coding task and harden it, then write up what broke. Month three is a ten-task Harbor pack. Later months add rubric-graded tasks with a calibrated judge, a parallel execution service, and a red-team evaluation.\n\nThe highest-leverage item is probably an audit of a public task set, written in the style of Epoch's reviews, or a clear account of a reward hack I found. Insiders are reported to say that people who build benchmarks that actually get used are the best at this work, so I would aim to publish things others can use. I would never include confidential client material.",
          keyPoints: [
            'Three small public artifacts: hub environment, Harbor pack, Inspect eval',
            'Sequenced plan from basics to hardening to packs to infrastructure',
            'Highlights an audit or hack write-up as high leverage',
            'Documented and runnable by a stranger',
            'Keeps confidential material out',
          ],
        },
        {
          id: 'eco-portfolio-2',
          kind: 'mcq',
          bridge: 'Good plan. Now a judgment call about what goes in.',
          interviewer:
            'You worked on contractor tasks for a platform under NDA. How do you treat that in your public portfolio?',
          options: [
            {
              text: 'Publish the best tasks with the client name removed',
              why: 'Removing the name does not remove the confidential content, and it breaches the terms you agreed to.',
            },
            {
              text: 'Describe the craft and what you learned in general terms, and build new original tasks in public that demonstrate the same skills',
              why: 'Correct. It respects the NDA, keeps the portfolio free of client material, and still shows the skill on work you own.',
            },
            {
              text: 'Leave the contractor work off entirely, even from your resume',
              why: 'Being honest that you did this work is fine; you can list the role and speak about the craft without sharing content.',
            },
            {
              text: 'Ask the platform to waive the NDA so you can show a few samples',
              why: 'Asking is not unreasonable in itself, but you should not rely on it, and no waiver should be assumed. Original public work is the safer route.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'eco-portfolio-3',
          kind: 'code-bug',
          bridge: 'Good. Your pack reports pass rates, so let us see how you compute the uncertainty.',
          interviewer: 'This bootstrap confidence interval for a pass rate always comes out suspiciously narrow. Which line is wrong?',
          code: {
            lang: 'python',
            source: `import random

def bootstrap_ci(scores, reps=1000):
    means = []
    for _ in range(reps):
        sample = random.sample(scores, len(scores))
        means.append(sum(sample) / len(sample))
    means.sort()
    return means[int(0.025 * reps)], means[int(0.975 * reps)]`,
          },
          bugLines: [6],
          explanation:
            'random.sample draws without replacement, so a sample of the full length is just a permutation with the same mean every time and the interval collapses to a point. A bootstrap resamples with replacement, which random.choices does.',
          fixedSource: `import random

def bootstrap_ci(scores, reps=1000):
    means = []
    for _ in range(reps):
        sample = random.choices(scores, k=len(scores))
        means.append(sum(sample) / len(sample))
    means.sort()
    return means[int(0.025 * reps)], means[int(0.975 * reps)]`,
        },
        {
          id: 'eco-portfolio-4',
          kind: 'code-fill',
          bridge: 'Right. State the fix as code.',
          interviewer: 'Fill in the resampling call so each bootstrap sample is drawn with replacement.',
          lang: 'python',
          template: `sample = random.___(scores, k=___(scores))`,
          blanks: [['choices'], ['len']],
          explanation:
            'random.choices samples with replacement and takes a k argument for the sample size. Using the original length keeps the bootstrap sample the same size as the data, which is what gives the sampling distribution of the mean.',
        },
      ],
      takeaway:
        'A small, documented, runnable set of public artifacts beats credentials: a hub environment, a Harbor pack, an Inspect eval, and an audit or hack write-up with honest error bars. Keep client material out.',
    },

    // ───────────────────────── H. Builders ─────────────────────────
    {
      id: 'eco-builders',
      title: 'Which builders to read, and why',
      level: 'core',
      setup:
        'The interviewer asks what you read to stay current, and wants to hear more than a list of famous names.',
      steps: [
        {
          id: 'eco-builders-1',
          kind: 'open',
          interviewer:
            'Whose work in this area would you tell a new colleague to read first, and what would they get from each?',
          modelAnswer:
            "I would pick by what each person's work changes about how I design. On task quality, Ivan Bercovich writes down what he tells Terminal-Bench reviewers, and the line worth memorising is that a prompt is designed to help the agent succeed while a benchmark is designed to find out if it can. Evan Kim measures soundness, difficulty, durability and taste across many tasks and trials, and his finding that reference solutions in a repaired public benchmark were still failing their own tests is the most useful quality number in the source I used.\n\nOn harnesses, the mini-swe-agent authors show a roughly hundred-line agent, which is the best argument that my time belongs in the grader. On attacking graders, the hacker-fixer loop paper and the integrity-gap paper are about audited exploits and why blocking one recorded route leaves another open.\n\nOn measurement, Evan Miller's error-bars paper and Hamel Husain and Eugene Yan on evals. I would pick two to run this week and two to read, and I would say plainly which numbers I am quoting from the papers and have not reproduced.",
          keyPoints: [
            'Chooses by what changes design, not by fame',
            'Cites task-quality writers (Bercovich, Evan Kim)',
            'Cites the small-agent argument that difficulty lives in the grader',
            'Cites grader-attack papers and the lesson that one patch leaves another route',
            'Admits which numbers are quoted, not reproduced',
          ],
        },
        {
          id: 'eco-builders-2',
          kind: 'mcq',
          bridge: 'Good. One of those has a practical lesson for how you read a paper.',
          interviewer:
            'The integrity-gap work looked at passing trajectories and found a repeated pattern across its repair case studies. What is the lesson for how you patch a verifier?',
          options: [
            {
              text: 'Patch the recorded exploit and you are done',
              why: 'The case studies show the opposite: blocking the recorded exploit leaves another route open.',
            },
            {
              text: 'Fix the underlying surface that made the unearned pass possible, then re-run both the exploit and the legitimate solution',
              why: 'Correct. That matches the benchmark-maintenance loop: patch the surface, re-run the exploit, and re-run the legitimate solution so the fix does not break valid answers.',
            },
            {
              text: 'Replace the verifier with an LLM judge',
              why: 'A judge brings its own failure modes and does not address the surface that let the unearned pass happen.',
            },
            {
              text: 'Remove tasks that have exploits from the benchmark',
              why: 'Dropping tasks can be necessary, but it is not a repair, and it throws away tasks a patch could save.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'eco-builders-3',
          kind: 'oneword',
          bridge: 'Right. And on the measurement side.',
          interviewer:
            'Which statistical technique, in about forty lines of code per the guide, changes how you read every leaderboard because it gives you error bars?',
          accepted: ['bootstrap', 'bootstrapping', 'bootstrap resampling', 'bootstrap confidence interval'],
          explanation:
            "The guide points to Evan Miller's error-bars work and the bootstrap, resampling your scores with replacement to get a confidence interval. It is a small amount of code that changes whether a leaderboard gap is meaningful.",
        },
        {
          id: 'eco-builders-4',
          kind: 'open',
          bridge: 'Fair. Last on this: how do you treat forum posts and second-hand sources?',
          interviewer:
            'The guide includes forum practitioners whose posts it could not re-open itself. How do you use that kind of source without being misled?',
          modelAnswer:
            "I use them as leads, not as evidence. A forum post can be valuable because it is a practitioner describing a concrete failure, for example a reward that was narrower than the behaviour someone wanted, or a complaint with a number in it about the disk cost of a separate image per task. But a second-hand account has no peer review and I cannot verify the numbers.\n\nSo I would do three things. Label it as second-hand when I cite it. Check whether the lesson is supported by a primary source, such as a paper or a repository with stored results. And try to reproduce the cheap claim myself, for example the image-size arithmetic, before building a decision on it.\n\nI would apply the same suspicion to my own favourites. A repo with no stored results is a demo that was never used, so I would find the grading file, the newest commit, the closed issues and one stored result before I trust it. Treating sources by how verifiable they are, and saying so out loud, is also what I would do in a client report.",
          keyPoints: [
            'Treats forum posts as leads, not evidence',
            'Labels second-hand material as such',
            'Looks for primary confirmation',
            'Reproduces cheap claims before relying on them',
            'Applies the same standard to repos and favourites',
          ],
        },
      ],
      takeaway:
        'Read builders for what changes your design: task-quality writers, the small-agent argument, grader-attack papers, and error-bar discipline. Label second-hand sources and verify the cheap claims.',
    },

    // ───────────────────────── I. Behavioral: tell me about your project ─────────────────────────
    {
      id: 'eco-project-story',
      title: 'Tell me about your project',
      level: 'core',
      setup:
        'The panel is two environment engineers. They have read your GitHub and ask a standard opener, then probe for what you actually did versus what you read.',
      steps: [
        {
          id: 'eco-project-story-1',
          kind: 'open',
          interviewer:
            'Tell me about the project on your resume that you are proudest of. I want what you built, what broke, and what you would do differently.',
          modelAnswer:
            "I built a pack of ten original DevOps tasks in Harbor format, each with an oracle solution, tests, and hack-resistance notes. The goal was to learn what makes a task sound, not just hard.\n\nThe hardest part was the verifiers. On two tasks my first test script checked only the final output, and when I wrote an exploit as the agent would, I found a shortcut that passed without doing the work. I closed it by checking state in the environment instead of the printed answer, and I re-ran both the exploit and the oracle to confirm one fails and the other passes. I kept the exploit file in the repo with the fix.\n\nWhat I measured: oracle pass for every task, and agent pass counts over several trials with a stated agent, so the numbers carry their sample size. Two tasks were too easy and I dropped them.\n\nWhat I would change: I wrote the pass-rate analysis last, and I should have done it after the first three tasks, because it changed how I wrote the rest. I would also add a second reviewer earlier. I am happy to walk through any grader.",
          keyPoints: [
            'States what was built and the goal',
            'Names a specific failure and how it was found (an exploit attempt)',
            'Gives the fix and the re-verification',
            'Reports measurements with sample sizes',
            'Honest retrospective: what to do differently',
          ],
        },
        {
          id: 'eco-project-story-2',
          kind: 'open',
          bridge: 'Thanks. I want to probe what part was yours.',
          interviewer:
            'Which part was your own idea, and which parts came from tutorials, a template or a tool? Where would I be wrong to credit you?',
          modelAnswer:
            "The task format, the runner and the Dockerfile conventions came from Harbor, so I do not claim those. The test-script pattern for writing the reward file came from the documentation. My own contribution was the choice of tasks, the oracle for each, the verifiers beyond the template, and the exploit-and-fix loop. I would say the verifier changes on two of the tasks were the part I am most confident are mine, and I can explain the diff line by line.\n\nI also used an AI assistant to draft some instruction text and scaffolding, and I rewrote the verifiers myself, because the verifier is where an unreviewed mistake costs the most. If you ask me about a task, I can say what I would check first if it had a zero percent pass rate.\n\nAttribution matters in this field because tasks are reviewed and credited by author handle, and being exact about who did what is how a reviewer decides whether to trust the rest of the pack.",
          keyPoints: [
            'Separates borrowed format and tooling from own contribution',
            'Names the concrete parts that are original',
            'Honest about AI assistance and where review was applied',
            'Can defend any grader line by line',
          ],
        },
        {
          id: 'eco-project-story-3',
          kind: 'mcq',
          bridge: 'Okay. Let me ask what you would do when your own numbers disappoint.',
          interviewer:
            'Your README says one task has a 40% agent pass rate over 10 trials, but a reviewer reran it and got 20%. What is the best response?',
          options: [
            {
              text: 'Tell the reviewer their environment must be different and leave it',
              why: 'That dismisses a possible reproducibility problem, which is exactly what a task author must care about.',
            },
            {
              text: 'Delete the number from the README to avoid the question',
              why: 'Hiding a number is worse than correcting it, and it does not teach you whether the task is flaky.',
            },
            {
              text: 'Treat it as evidence, report both with trial counts, check for nondeterminism or setup drift, and update the README with what you found',
              why: 'Correct. With 10 trials, 4 versus 2 successes is well within noise, but unexplained differences also point at determinism or environment drift, so you check, and report honestly.',
            },
            {
              text: 'Rerun until you get 40% again and keep that run',
              why: 'That is selective reporting and invalidates the number as a measurement.',
            },
          ],
          answerIndex: 2,
        },
      ],
      takeaway:
        'In a project story, say what you built, the specific failure, the fix and the re-verification, the measured numbers with sample sizes, and exactly which parts were yours. Handle disagreement over numbers as evidence.',
    },

    // ───────────────────────── J. Behavioral: conflict and confidentiality ─────────────────────────
    {
      id: 'eco-behavioral',
      title: 'Behavioral questions for contractor and review roles',
      level: 'core',
      setup:
        'A people-lead at a vendor is running a behavioral round for a reviewer and environment-engineer role. They care about judgment under ambiguity, ethics and attention to detail.',
      steps: [
        {
          id: 'eco-behavioral-1',
          kind: 'open',
          interviewer:
            'Tell me about a time a reviewer or a colleague disagreed with your judgment on a task or a design. What did you do?',
          modelAnswer:
            "On my own task pack, a reviewer said one task was unfair because the instruction did not say which file to edit, and the verifier checked a specific path. My first instinct was that the path was obvious. I tried to be honest about it: I ran the oracle and an agent across a few trials, and in two of the failures the agent had solved the problem correctly in a different file.\n\nThat was evidence the reviewer was right. The question a review answers is whether a valid answer would be marked wrong, and here it would. I changed the verifier to check behaviour through the interface instead of the path, and I added the alternate solution as a second passing example. I thanked the reviewer in the commit message and kept the thread linked.\n\nWhat I took from it: when I disagree, I try to turn the disagreement into a run I can show. If my run supports me I say so with the numbers, and if it does not, I change my mind quickly. In review roles, being willing to be wrong in public is part of the job.",
          keyPoints: [
            'Specific, concrete situation',
            'Turns the disagreement into evidence via a run',
            'Accepts the reviewer was right when evidence says so',
            'States the fix and the lesson',
          ],
        },
        {
          id: 'eco-behavioral-2',
          kind: 'open',
          bridge: 'Thanks. Different kind of situation now.',
          interviewer:
            'A task you are assigned asks you to write content that looks harmful, and the instructions do not mention an authorized safety program. What do you do?',
          modelAnswer:
            "I stop and check rather than guess. The guide's cautions are clear: avoid any task that asks you to violate a platform's rules or to produce harmful content outside an authorized program. Safety work such as red teaming is legitimate inside an authorized program with scope and rules, but I should not assume that from the task text alone.\n\nSo I would not complete it. I would raise it through the official support or project-lead channel, quote the instruction, and ask whether it is part of an authorized program with a defined scope. I would record that I asked, and I would not paste the task content into unrelated tools or share it elsewhere, because of NDAs.\n\nIf the answer is that it is authorized, I would ask for the guidelines in writing and proceed within them. If I cannot get clarity, I decline the task. The cost of declining one task is small compared with the cost of producing something unsafe or breaking terms I agreed to. I would also keep any such example out of my public portfolio.",
          keyPoints: [
            'Stops and verifies authorization instead of assuming',
            'Escalates through an official channel in writing',
            'Respects NDAs and does not share content',
            'Declines if unclear',
          ],
        },
        {
          id: 'eco-behavioral-3',
          kind: 'oneword',
          bridge: 'Right. A vocabulary check on the legitimate version of that work.',
          interviewer:
            'What is the name of the structured practice of finding jailbreaks, prompt injections and unsafe behaviour in a model or agent in an authorized and reportable way?',
          accepted: ['red teaming', 'red team', 'red-teaming', 'redteaming'],
          explanation:
            'Red teaming is structured adversarial testing with a scope, a method and a report. The guide treats it as a separate path with its own community, and starting with public challenges is a lower-barrier way in.',
        },
        {
          id: 'eco-behavioral-4',
          kind: 'open',
          bridge: 'Good. Last question, on a quality failure that was yours.',
          interviewer:
            'Tell me about a mistake you made that shipped. What was the impact and what changed afterwards?',
          modelAnswer:
            "In my task pack, one verifier wrote the reward from a pipe into a log file, so the exit code was the logger's, not the tests'. Every run earned full reward, and I only noticed because the pass rate for a deliberately weak agent was one hundred percent, which is a suspicious number. I had published the pack with a pass rate in the README.\n\nThe impact was that the number was wrong for about a week and one person had already cited it. I fixed the script, re-ran the oracle and a deliberately broken solution, confirmed one passed and one failed, corrected the README with a note on what changed, and told the person who had cited it.\n\nWhat changed: every task now ships a negative control, a solution that must fail, next to the oracle, and a one-line check in CI that runs both. I also treat a perfect pass rate as a bug report until proven otherwise. I would rather tell people I was wrong early than have a reviewer find it.",
          keyPoints: [
            'Owns the mistake and describes the mechanism',
            'Describes how it was detected',
            'Quantifies or describes impact and communicates the correction',
            'Adds a systemic preventive control',
          ],
        },
      ],
      takeaway:
        'Behavioral answers here show evidence-first disagreement, caution about authorization and NDAs, and ownership of a real mistake with a preventive control afterwards.',
    },

    // ───────────────────────── K. Debug: vendor claim ─────────────────────────
    {
      id: 'eco-debug-vendor-claim',
      title: 'Debug: a vendor claim that does not hold up',
      level: 'core',
      setup:
        'Your manager forwards a company profile as justification for a big bet. You are asked to check the claims before they go into a strategy document.',
      steps: [
        {
          id: 'eco-debug-vendor-claim-1',
          kind: 'open',
          interviewer:
            "Here is the claim: 'This startup says four of five frontier labs buy its data, it has 300+ enterprise partners and 1,000+ environments.' The deck wants to cite this as fact. What is your first move?",
          modelAnswer:
            "My first move is to classify the claim by who is saying it. This is the company's own statement. The guide I studied states these claims as the company's, notes that none is independently confirmed, and says no labs are named. So the correct wording is 'the company says', never 'the market is'.\n\nThen I would try to find independent evidence of each part. For labs buying: a named customer, a credit on a public benchmark, or a job posting that matches. For partner count: what counts as a partner. For environment count: what counts as an environment, because a thousand might include trivial variants or one template with a thousand parameter sets. Quantity is not quality, and a buyer cares about verifier soundness and difficulty.\n\nI would also check the dates, because the market moves monthly, and the incentives, because a startup's site is marketing. If I cannot confirm, I keep the claim in the document but hedge it in the sentence and mark it as unverified in a footnote. What I would not do is quietly drop the hedge because the sentence reads better.",
          keyPoints: [
            "Attributes the claim to the company, not the market",
            'Notes it is unconfirmed and unnamed',
            'Asks what counts as a partner or an environment',
            'Looks for independent corroboration',
            'Keeps the hedge in the document',
          ],
        },
        {
          id: 'eco-debug-vendor-claim-2',
          kind: 'mcq',
          bridge: 'Fair. Now suppose the deck also cites a funding figure.',
          interviewer:
            'The deck says an open-ecosystem company raised a specific amount, sourced from a tracker. Which phrasing is most defensible?',
          options: [
            {
              text: 'The company raised that amount in July 2026.',
              why: 'This states a tracker-sourced figure as established fact. Trackers and press summaries are not audited.',
            },
            {
              text: 'According to trackers, the company raised that amount; the figure is as reported, not audited.',
              why: 'Correct. It attributes the source and states the epistemic status, which is the house standard for funding, revenue and valuation numbers.',
            },
            {
              text: 'The company is worth over that amount.',
              why: 'A funding round is not a valuation, so this introduces a new unsupported claim.',
            },
            {
              text: 'Omit the figure because it cannot be verified.',
              why: 'Omission is acceptable if the figure does not matter, but a hedged, attributed figure is more useful and honest than silence.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'eco-debug-vendor-claim-3',
          kind: 'open',
          bridge: 'Good. Finally, how do you make that routine and not a one-off check?',
          interviewer:
            'How do you keep claims about vendors and pay from rotting in a document your team keeps editing?',
          modelAnswer:
            "I would make the epistemic status part of the sentence, not a comment in the margin. Each figure carries its source, a date and a status word: reported, claimed, or confirmed. Pay figures, for instance, are advertised rates from job postings, and advertised hourly pay may be task-based in practice, so I would write 'advertised' and not 'earns'.\n\nI would keep claims in one table with columns for source, date accessed and status, and the prose links to the rows. That way a reviewer can scan for statuses that are not confirmed, and a stale date stands out. Because the market moves monthly, I would put a review date at the top and treat anything older than that as suspect.\n\nI would also make it normal to say 'I could not verify this' in the document. The guide I used begins with what its author could not verify, and I find that more trustworthy, not less. In interviews I would do the same: give the number, give the source, give the caveat, and stop.",
          keyPoints: [
            'Puts source, date and status in the claim itself',
            'Uses precise verbs such as advertised and reported',
            'Keeps a claims table with dates',
            'Normalizes saying what could not be verified',
          ],
        },
      ],
      takeaway:
        'Before a vendor, pay or funding claim goes into a document, attribute it, date it, label its status, and look for independent evidence. A company saying it is not the same as the market being so.',
    },

    // ───────────────────────── L. Debug: repo triage ─────────────────────────
    {
      id: 'eco-debug-repo-triage',
      title: 'Debug: is this open-source harness worth building on?',
      level: 'deep',
      setup:
        'You found a promising evaluation harness on GitHub with a polished README and many stars. Your lead wants a decision by the end of the day on whether to adopt it.',
      steps: [
        {
          id: 'eco-debug-repo-triage-1',
          kind: 'open',
          interviewer:
            'You have ten minutes. What do you look at, in what order, and what would make you walk away?',
          modelAnswer:
            "I would not start with the README. I would find the grading file first, because that is where the difficulty and the bugs live. Then the newest commit and the closed issues, because those say whether the harness was actually run by people other than the author. Then one stored result, because a harness with no results is a demo that was never used.\n\nWhile reading the grader I would look for how it handles the distinction between tests that ran with no failures and tests that never ran, which is a classic source of false passes. I would check whether the agent can edit the check that grades it, and where the oracle solution lives.\n\nI would walk away if there is no grading logic I can read, no stored results, no activity for a long time with open issues unanswered, or if the README itself warns of a known leak with no cleanup. Stars alone are not evidence, since a repository can be popular and still be a demo.\n\nIf it passes, I would run the smallest task end to end and check cost per rollout before committing.",
          keyPoints: [
            'Reads the grading file before the README',
            'Checks the newest commit and closed issues for real use',
            'Requires at least one stored result',
            'Looks for ran-with-no-failures versus never-ran bugs',
            'States concrete walk-away conditions',
          ],
        },
        {
          id: 'eco-debug-repo-triage-2',
          kind: 'code-bug',
          bridge: 'Fine. A teammate wrote a quick script to rank candidate repositories using that checklist.',
          interviewer: 'The script is marking demo repositories as alive. Which line is wrong?',
          code: {
            lang: 'python',
            source: `def looks_alive(repo):
    has_grader = repo['grading_file'] is not None
    has_results = len(repo['stored_results']) > 0
    return has_grader or has_results`,
          },
          bugLines: [4],
          explanation:
            'The checklist requires the grading file, recent activity and a stored result together. Using or lets a repository with a grader but no results, or with stray results but no readable grader, pass. The test should require both with and, and a recency check should be added.',
          fixedSource: `def looks_alive(repo):
    has_grader = repo['grading_file'] is not None
    has_results = len(repo['stored_results']) > 0
    recently_active = repo['days_since_last_commit'] < 180
    return has_grader and has_results and recently_active`,
        },
        {
          id: 'eco-debug-repo-triage-3',
          kind: 'mcq',
          bridge: 'Good. You found a README warning in one candidate.',
          interviewer:
            "One candidate environment's README says plainly that its environments contain a git shortcut and need a cleanup script. How should that affect your decision?",
          options: [
            {
              text: 'Reject it, since an environment with a known leak is useless',
              why: 'Too strong. A repository that states its own leak is honest, and the leak may be cheap to clean up. It is a reason to check, not to discard.',
            },
            {
              text: 'Ignore it, since the authors have already handled it',
              why: 'The README says the cleanup script is needed, which means the leak exists until you run it. Assuming it was handled is how a clean-looking environment leaks solutions.',
            },
            {
              text: 'Treat it as a positive signal about honesty, read how the leak works, run the cleanup, and verify with a check that the history is not reachable from inside the task',
              why: 'Correct. The warning is the most valuable sentence in the repository, and you verify the fix on your own copy rather than trust it.',
            },
            {
              text: 'Use it only for evaluation, not training',
              why: 'A leak harms evaluation and training alike, since an agent can copy the answer in either case.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'eco-debug-repo-triage-4',
          kind: 'open',
          bridge: 'Right. Last step: what do you write in the decision note?',
          interviewer:
            'You decide to adopt the harness for a small pilot. What goes in the note to your lead, and how do you limit the downside?',
          modelAnswer:
            "I would write the decision, the evidence, and the exit. The decision is a time-boxed pilot on four tasks with one base image, not a platform commitment. The evidence is the grading file I read, the date of the last commit, the closed issues I sampled, and one stored result I reproduced. I would state what I did not check, for example the other languages, and quote any star count as popularity and not as quality.\n\nTo limit the downside I would wrap the harness behind my own task format, so replacing it is a day's work, and pin a commit. I would run the oracle and a deliberately broken solution first to prove the grader separates them. And I would measure cost per rollout, since a harness that needs a large separate image per task can require hundreds of gigabytes to test one model, which is a practitioner complaint I would want to check.\n\nThe exit criterion is explicit: if the pilot's oracle fails or results are not reproducible within a set tolerance, we stop and write up why. That write-up is itself something I can publish.",
          keyPoints: [
            'Time-boxed pilot with pinned version',
            'Evidence list including what was not checked',
            'Wraps the harness so replacement is cheap',
            'Runs oracle and a negative control first',
            'States an explicit exit criterion',
          ],
        },
      ],
      takeaway:
        'Read the grading file first, then recent activity, then a stored result. Require all three together, treat a self-reported leak as a reason to verify, and adopt behind your own wrapper with an exit criterion.',
    },

    // ───────────────────────── M. Debug: reliability claims ─────────────────────────
    {
      id: 'eco-debug-reliability',
      title: 'Debug: the portfolio number that does not mean what it says',
      level: 'deep',
      setup:
        'A candidate shows you their portfolio README for a customer-service agent environment. It says "pass rate 60%". You are the interviewer, and the follow-ups expose how well they understand their own metric.',
      steps: [
        {
          id: 'eco-debug-reliability-1',
          kind: 'open',
          interviewer:
            "The README says the agent has a 60% pass rate on your tool-use tasks. A customer-service product owner reads that and says 'so it works most of the time'. What is wrong with that reading, and what would you report instead?",
          modelAnswer:
            "The reading mixes two metrics. A pass rate per attempt, roughly pass at one, is how often a single try succeeds. A customer-service agent has to succeed on every conversation, and pass^k, the probability of succeeding k times in a row on the same task, measures reliability rather than possibility. The guide notes tau2-bench reports pass^k alongside pass at one for exactly this reason, because an agent that works one time in three is not a working agent.\n\nUsing a simple independence approximation, if per-trial success were 0.6 for a task, then five in a row would be 0.6 to the fifth, about 0.08. That is an illustration, since real tasks differ, and some tasks are near zero while others are near one, so I would compute it per task from stored trials.\n\nSo I would report pass at one with the trial count, pass^k for a k that matches how the product is used, and the distribution across tasks. And I would note I can only compute pass^k if I stored trials, not just run totals.",
          keyPoints: [
            'Distinguishes pass@1 from pass^k',
            'Explains that reliability is what predicts shipping',
            'Works the arithmetic: 0.6^5 is about 0.08',
            'Computes per task from stored trials',
            'Reports trial counts and distribution',
          ],
        },
        {
          id: 'eco-debug-reliability-2',
          kind: 'mcq',
          bridge: 'Right. Check the arithmetic with a different rate.',
          interviewer:
            'Assuming independent trials, a task has a per-trial success rate of 0.8. What is the chance of succeeding on all of 5 trials?',
          options: [
            {
              text: 'About 0.33',
              why: 'Correct. 0.8^5 = 0.32768, roughly 0.33, which is far below the 0.8 headline and shows why pass^k is stricter.',
            },
            {
              text: 'About 0.80',
              why: 'This is just the single-trial rate; it ignores that all five attempts must succeed.',
            },
            {
              text: 'About 0.67',
              why: 'This might come from subtracting 5 x 0.2 / ... or other slips, but there is no step in the independent-trials calculation that gives it.',
            },
            {
              text: 'About 0.99',
              why: 'This is the probability that at least one of five trials succeeds, 1 - 0.2^5 = 0.99968, which is the pass@k idea, not pass^k.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'eco-debug-reliability-3',
          kind: 'code-bug',
          bridge: 'Good. Here is the candidate script that produced their reliability column.',
          interviewer: 'The column prints the same number as the pass rate no matter what k is. Which line is wrong?',
          code: {
            lang: 'python',
            source: `from collections import defaultdict
from math import comb

def pass_hat_k(trials, k):
    by_task = defaultdict(list)
    for t in trials:
        by_task[t['task']].append(t['passed'])
    per_task = [sum(r) / len(r) for r in by_task.values()]
    return sum(per_task) / len(per_task)`,
          },
          bugLines: [8],
          explanation:
            'Line 8 computes each task pass rate and never uses k, so the result is just average pass@1. pass^k for a task with n trials and c successes can be estimated as comb(c, k) / comb(n, k), which needs n >= k, and then averaged across tasks. The unused comb import is a hint that the intended formula was dropped.',
          fixedSource: `from collections import defaultdict
from math import comb

def pass_hat_k(trials, k):
    by_task = defaultdict(list)
    for t in trials:
        by_task[t['task']].append(t['passed'])
    per_task = [comb(sum(r), k) / comb(len(r), k) for r in by_task.values()]
    return sum(per_task) / len(per_task)`,
        },
        {
          id: 'eco-debug-reliability-4',
          kind: 'open',
          bridge: 'Good. Last, the narrative: how do you present this in an interview?',
          interviewer:
            'The candidate realized the README number was misleading. How should they present the correction, and what should they ship next to it?',
          modelAnswer:
            "I would be direct. 'My first README reported only a per-attempt pass rate. A reviewer pointed out that for a customer-service agent the product question is reliability, so I recomputed from the stored trials.' Then I would show the corrected table: pass at one with trial counts, pass^k for k equal to three and five, and the per-task distribution, because the average hides tasks that are near zero.\n\nI would ship three things beside it. The script that computes it, with a unit test on a tiny hand-checked example, say one task with four trials and three successes, so the formula is verified. The raw trial records, so anyone can recompute. And a note that I changed the metric, with the date, so history is not rewritten.\n\nWhat this shows is the thing the role needs: I treat a number as a claim that has to survive a reviewer. I would also say what I still do not know, for example that independence between trials is an approximation, since trials on one task share setup.",
          keyPoints: [
            'States the correction plainly with the reason',
            'Shows pass@1 with counts, pass^k and per-task distribution',
            'Ships the script with a hand-checked unit test',
            'Publishes raw trials so others can recompute',
            'Names remaining limitations such as independence',
          ],
        },
      ],
      takeaway:
        'A headline pass rate is not reliability. Store trials, not totals, report pass@1 with counts and pass^k for the product k, test the formula on a hand-checked example, and show the correction openly.',
    },

    // ───────────────────────── N. Debug: judge vs reward in a portfolio env ─────────────────────────
    {
      id: 'eco-debug-reward-split',
      title: 'Debug: the explanation that quietly became the reward',
      level: 'deep',
      setup:
        'You are reviewing a candidate pull request to an open tool-agent benchmark. They added a post-hoc LLM judge that writes explanations of why an agent failed.',
      steps: [
        {
          id: 'eco-debug-reward-split-1',
          kind: 'code-bug',
          interviewer:
            'The benchmark design splits the number that scores from the number that explains. Which line of the contributor scoring function breaks that design?',
          code: {
            lang: 'python',
            source: `def score(state_ok: bool, judge_ok: bool) -> dict:
    reward = 1.0 if state_ok and judge_ok else 0.0
    return {'reward': reward, 'explanation_pass': judge_ok}`,
          },
          bugLines: [2],
          explanation:
            "The reward now depends on the judge, so a judge disagreement or drift changes the benchmark's score. The design the guide describes for tau2-bench keeps reward from state and uses post-hoc judges for explanation without changing the task reward. The reward should be state_ok alone.",
          fixedSource: `def score(state_ok: bool, judge_ok: bool) -> dict:
    reward = 1.0 if state_ok else 0.0
    return {'reward': reward, 'explanation_pass': judge_ok}`,
        },
        {
          id: 'eco-debug-reward-split-2',
          kind: 'open',
          bridge: 'Right. Write the review comment you would leave on this pull request.',
          interviewer:
            'Explain to the contributor, politely, why mixing the judge into the reward is a problem, and what you propose instead.',
          modelAnswer:
            "I would thank them for the explanation feature, since knowing why runs fail is valuable, and then explain the trade-off. A reward computed from state is deterministic and re-runnable: the same trajectory always gets the same score. Once a judge feeds the reward, the benchmark number inherits the judge's variance and its biases, a model upgrade or prompt change can shift scores without any change in agent behaviour, and old results are no longer comparable.\n\nWhat I propose is the split used by tau2-bench as described in the guide: reward from final state, and post-hoc judges that explain without changing it. Judge output is stored as a separate field next to the reward, so people can analyse failures, and so we can measure judge agreement with human labels over time.\n\nI would ask for a test: a fixed set of trajectories where changing the judge stub flips explanation_pass but leaves reward unchanged. And I would suggest copying the split, not the code, into their own work. I would keep the tone about the design, not the person.",
          keyPoints: [
            'Acknowledges the value of explanations',
            'Explains determinism and comparability of state-based rewards',
            'Proposes separate fields for reward and explanation',
            'Asks for a regression test that pins the split',
            'Keeps the review about the design',
          ],
        },
        {
          id: 'eco-debug-reward-split-3',
          kind: 'oneword',
          bridge: 'Good. A final term from the same area.',
          interviewer:
            'What is the term for scoring by checking the final state of the world, such as a database row or a file, rather than the text the agent said?',
          accepted: ['state-based', 'state based', 'state check', 'state checking', 'state verification', 'outcome-based', 'execution-based'],
          explanation:
            'State-based or execution-based grading checks what the environment looks like after the agent acted. It is more robust than text matching and is what keeps the reward deterministic, which is why post-hoc judges are kept separate from it.',
        },
      ],
      takeaway:
        'Keep the number that scores separate from the number that explains. Reward from state is deterministic and comparable; a judge can annotate failures without being allowed to change the score.',
    },
  ],
}
