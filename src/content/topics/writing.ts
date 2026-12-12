import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'writing',
  number: 27,
  title: 'Engineering writing',
  tier: 'Tier 6 · Interview craft',
  emoji: '✍️',
  blurb: 'Design docs, ADRs, postmortems, behavioral stories.',
  chains: [
    // ───────────────────────── A. Design docs ─────────────────────────
    {
      id: 'wr-design-doc',
      title: 'Writing a design doc that gets decided',
      level: 'core',
      setup:
        "You're interviewing for a senior role. The interviewer wants to know whether you can turn a fuzzy problem into a document a team can actually decide on.",
      steps: [
        {
          id: 'wr-design-doc-1',
          kind: 'open',
          interviewer:
            "Your team needs to replace a homegrown cron runner with a proper job scheduler. You've been asked to write the design doc. What goes in it, and in what order?",
          modelAnswer:
            "I start with the reader, not the template. The doc has to let a busy engineer who wasn't in the room decide yes or no, so the first screen is a short summary: the problem, the proposal, and what decision I need from them and by when.\n\nThen context and motivation with evidence, like how many jobs we run, how often the cron runner has failed, and what it costs us. After that goals and **non-goals**. The non-goals are where I earn trust, because they stop the review from drifting into things I'm deliberately not solving, like multi-region scheduling.\n\nThe core is the proposal, then **alternatives considered**, including doing nothing and buying a managed service, each with honest trade-offs. I close with risks, migration and rollout plan, how we'll know it worked, and open questions with owners.\n\nI keep it short, usually two to six pages, put diagrams where prose is weak, and circulate it early as a draft. A design doc is a tool for finding out I'm wrong cheaply, so I'd rather get disagreement in comments than in production.",
          keyPoints: [
            'Writes for a reader who must make a decision, with a summary up top',
            'Context backed by evidence, not opinion',
            'Explicit goals and non-goals',
            'Alternatives include doing nothing, with real trade-offs',
            'Covers risks, rollout and success measures',
            'Treats the doc as a way to find errors early',
          ],
        },
        {
          id: 'wr-design-doc-2',
          kind: 'mcq',
          bridge: "You mentioned non-goals. Let me check we mean the same thing by that.",
          interviewer: 'Which of these is a good non-goal for the scheduler design doc?',
          options: [
            {
              text: 'The scheduler should be reliable',
              why: 'This is a goal, and a vague one. A non-goal is something a reasonable reader might expect that you are explicitly choosing not to do.',
            },
            {
              text: 'We will not support cross-region failover of the scheduler in this iteration; a single region with fast recovery is enough',
              why: 'Correct. It names something plausible that reviewers might ask for, and says it is out of scope with a reason, which prevents scope creep in review.',
            },
            {
              text: 'We will not write bugs',
              why: 'Nobody would propose the opposite, so it carries no information. A real non-goal excludes something someone could reasonably want.',
            },
            {
              text: 'The scheduler will be built with the best available technology',
              why: 'This is an unmeasurable goal dressed up as a statement. It does not bound scope.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'wr-design-doc-3',
          kind: 'code-bug',
          bridge: "Right. Here's an excerpt from a doc a colleague drafted. Tell me what would make you push back.",
          interviewer: 'Click the line that most weakens this design doc excerpt.',
          code: {
            lang: 'text',
            caption: 'Excerpt: Alternatives considered',
            source:
              "## Alternatives considered\n\n1. Keep the cron runner.\n   Rejected: it is old and nobody likes it.\n2. Managed scheduler from our cloud provider.\n   Pros: no servers to run, built-in retries.\n   Cons: per-execution pricing at our volume of about 2M runs a month, limited custom retry policy.\n3. Self-hosted scheduler (proposed).\n   Pros: full control over retry policy, no per-run cost.\n   Cons: we own upgrades and on-call.",
          },
          bugLines: [4],
          explanation:
            "The weak line is the rejection of the status quo: 'old and nobody likes it' is a feeling, not a reason. Compare option 2, which has concrete pros and cons with a volume figure. A reviewer cannot disagree usefully with taste. A strong version states measurable pain, for example the number of missed runs last quarter or the engineer-hours spent on manual reruns.",
          fixedSource:
            "## Alternatives considered\n\n1. Keep the cron runner.\n   Rejected: 14 missed runs last quarter with no alerting, and every rerun needs a manual SSH session.\n2. Managed scheduler from our cloud provider.\n   Pros: no servers to run, built-in retries.\n   Cons: per-execution pricing at our volume of about 2M runs a month, limited custom retry policy.\n3. Self-hosted scheduler (proposed).\n   Pros: full control over retry policy, no per-run cost.\n   Cons: we own upgrades and on-call.",
        },
        {
          id: 'wr-design-doc-4',
          kind: 'open',
          bridge: "Good catch. Now the harder part: the doc is circulated and three senior engineers leave conflicting comments.",
          interviewer: 'How do you get from conflicting comments to a decision without it turning political?',
          modelAnswer:
            "First I sort the comments. Some are clarifying questions, some are real objections to the approach, and some are preferences. I answer the questions by editing the doc, because if one person was confused, others will be. I don't answer in comment threads only, since nobody reads those later.\n\nFor genuine conflicts I try to find what each person is optimizing for. Usually it's a different constraint, like operational simplicity versus flexibility. I write that down as a trade-off in the doc and say which constraint I think wins and why, tied to our goals.\n\nIf we're still stuck, I move off the page. A thirty-minute call with the two or three people involved is faster than a week of threaded comments, and I write the outcome back into the doc afterwards.\n\nI set a decision date and name the decider up front, so the question is never whether we decide, just which option. When someone loses the argument, I record their objection in the doc. That's the **disagree and commit** part, and it keeps trust intact.",
          keyPoints: [
            'Triages comments into questions, objections and preferences',
            'Fixes the doc rather than answering only in threads',
            'Surfaces the underlying constraint each person optimizes for',
            'Names a decider and a decision date',
            'Takes it to a short call, then writes the result back',
            'Records dissent and commits',
          ],
        },
      ],
      takeaway:
        'A design doc exists to produce a decision: lead with the summary, bound scope with non-goals, give alternatives measurable reasons, and name who decides and when.',
    },

    // ───────────────────────── B. ADRs ─────────────────────────
    {
      id: 'wr-adr',
      title: 'Architecture decision records',
      level: 'core',
      setup:
        'The interviewer sees an ADR folder in your portfolio repository and wants to know why you keep them and what a good one looks like.',
      steps: [
        {
          id: 'wr-adr-1',
          kind: 'open',
          interviewer:
            "I see docs/adr in your project. What's an ADR, how is it different from a design doc, and why bother?",
          modelAnswer:
            "An **ADR** is a short record of one decision: the context that forced it, the decision itself, and the consequences we accept. It's usually a page or less. A design doc is the exploratory, forward-looking document for a larger piece of work. An ADR is the durable receipt that says what we chose and why.\n\nThe value shows up a year later. A new engineer asks why we use a queue instead of calling the service directly, and the answer is in the repo, next to the code, with the date and the constraints we had then. Without that, people either re-litigate the decision or cargo-cult it.\n\nI keep them numbered, in the repository, with a status: proposed, accepted, or superseded. I never edit an accepted ADR to change history. If we change our mind, I write a new one that supersedes the old, so the trail stays honest.\n\nThe discipline I care about most is recording the negative consequences. An ADR that lists only benefits is marketing. The cost we knowingly accepted is the part that helps the next reader.",
          keyPoints: [
            'One decision per record: context, decision, consequences',
            'Distinguishes ADR from design doc',
            'Lives in the repo, numbered and dated',
            'Status lifecycle with superseding instead of editing history',
            'Records negative consequences and trade-offs',
          ],
        },
        {
          id: 'wr-adr-2',
          kind: 'code-fill',
          bridge: "Good. Let's make it concrete: you're recording the choice to use an outbox for event publishing.",
          interviewer: 'Fill in the missing section headings of this ADR.',
          lang: 'text',
          template:
            "# ADR-007: Publish order events through a transactional outbox\n\nStatus: Accepted\nDate: 2026-03-02\n\n## ___\nWe write the order row and publish an OrderPlaced event. Dual writes to the database and the broker can leave them inconsistent when one fails.\n\n## ___\nWrite the event to an outbox table in the same transaction as the order, and have a relay publish it to the broker.\n\n## ___\nEvents are never lost, but may be delivered more than once, so consumers must be idempotent. We take on a relay process to operate and some publish latency.",
          blanks: [['Context', 'Background', 'Problem'], ['Decision', 'Chosen option'], ['Consequences', 'Trade-offs', 'Impact']],
          explanation:
            "The classic ADR shape is Context, Decision, Consequences. Context explains the forces, Decision states the choice in active voice, and Consequences lists both what gets better and what we now have to live with, here duplicate delivery and an extra process.",
        },
        {
          id: 'wr-adr-3',
          kind: 'oneword',
          bridge: "Nice. Now, six months later we move to change data capture instead of a polling relay.",
          interviewer:
            'What status do you give the old outbox ADR when a new ADR replaces its decision? One word.',
          accepted: ['superseded', 'supersede', 'superseded by'],
          explanation:
            "Mark the old record as superseded and link it to the new one. You keep the original text so the reasoning at the time stays readable, instead of rewriting history.",
        },
        {
          id: 'wr-adr-4',
          kind: 'code-bug',
          bridge: "Last one. A teammate wrote this ADR and asked you to review it.",
          interviewer: 'Which line is the biggest problem?',
          code: {
            lang: 'text',
            caption: 'ADR-012 draft',
            source:
              "# ADR-012: Move session storage to Redis\n\nStatus: Accepted\n\n## Context\nSessions live in Postgres and the sessions table is the top source of write load.\n\n## Decision\nStore sessions in Redis with a 24 hour TTL.\n\n## Consequences\nRedis is faster and more modern, so everything gets better.",
          },
          bugLines: [12],
          explanation:
            "The Consequences section lists only vague benefits and no costs. Moving sessions to Redis has real downsides worth recording: a new critical dependency, loss of sessions if Redis restarts without persistence, memory sizing, and a failover story. An ADR without accepted trade-offs cannot help a future reader judge whether the decision still holds.",
          fixedSource:
            "# ADR-012: Move session storage to Redis\n\nStatus: Accepted\n\n## Context\nSessions live in Postgres and the sessions table is the top source of write load.\n\n## Decision\nStore sessions in Redis with a 24 hour TTL.\n\n## Consequences\nWrite load on Postgres drops. We add Redis as a login-critical dependency, accept that a Redis restart without persistence logs users out, and need to size memory for peak active sessions.",
        },
      ],
      takeaway:
        'An ADR is a short, dated, immutable record of one decision. Its most valuable section is the consequences you knowingly accepted, and changes of mind get a new superseding record.',
    },

    // ───────────────────────── C. PR hygiene ─────────────────────────
    {
      id: 'wr-pr',
      title: 'PR hygiene and descriptions',
      level: 'warmup',
      setup:
        "The interviewer is probing how you behave day to day: how you package changes so other people can review them.",
      steps: [
        {
          id: 'wr-pr-1',
          kind: 'open',
          interviewer:
            "Walk me through how you prepare a pull request before you ask anyone to review it. What do you do and why?",
          modelAnswer:
            "I treat the reviewer's attention as the scarce resource. So first I keep the change small and single-purpose. If I notice an unrelated cleanup, it goes in its own PR, because mixing them makes the diff hard to reason about and hard to revert.\n\nThen I do a **self-review**: I read my own diff in the review UI, not my editor, because that's what the reviewer sees. I almost always find a leftover debug line, a missing test, or a confusing name, and I leave comments on tricky spots to pre-empt questions.\n\nThe description explains **why**, since the diff already shows what. I give the problem, the approach and any alternative I rejected, how I tested it, and anything risky like a migration or a rollout order. For UI changes I add a screenshot.\n\nI also make sure CI is green before requesting review, and I say what kind of feedback I want, like a design check versus a line-by-line pass. If the change is big, I split it into a stack of reviewable commits so people can go in order.",
          keyPoints: [
            'Small, single-purpose PRs',
            'Self-review in the review UI before requesting',
            'Description explains why, not just what',
            'Includes testing evidence and risk or rollout notes',
            'CI green first, and says what feedback is wanted',
          ],
        },
        {
          id: 'wr-pr-2',
          kind: 'code-bug',
          bridge: "That matches what I'd want. Here's a description I saw last week.",
          interviewer: 'Click the line that makes this PR description least useful to a reviewer.',
          code: {
            lang: 'text',
            caption: 'PR #482 description',
            source:
              "Title: Fix stuff\n\nChanges:\n- updated retry logic\n- renamed some variables\n- added a migration\n\nTested: works on my machine",
          },
          bugLines: [1],
          explanation:
            "A title is the one line everyone reads, in the log, notifications and release notes. 'Fix stuff' says nothing about the area or the intent. A good title is specific and states the outcome, such as 'Cap payment retries at 3 with jittered backoff'. The body has problems too (no why, vague testing), but the title is the highest-leverage fix.",
          fixedSource:
            "Title: Cap payment retries at 3 with jittered backoff\n\nWhy: unbounded retries amplified the provider outage on 4 March.\n\nChanges:\n- retry logic now stops after 3 attempts\n- added a migration for the attempt counter\n\nTested: unit tests for the backoff schedule; ran the migration against a copy of staging.",
        },
        {
          id: 'wr-pr-3',
          kind: 'mcq',
          bridge: "Agreed. Next: your PR is 1,800 lines because a rename touched many files.",
          interviewer: 'What is the best way to handle it?',
          options: [
            {
              text: 'Ship it as one PR and ask for extra review time',
              why: 'Large mixed diffs get skimmed. Reviewers miss real logic changes hidden among mechanical edits.',
            },
            {
              text: 'Split the mechanical rename into its own PR, then land the behavior change separately',
              why: 'Correct. A pure rename is easy to verify quickly or with tooling, and the behavior change becomes small and reviewable. It is also easier to revert independently.',
            },
            {
              text: 'Skip review for the rename since it is only mechanical',
              why: 'Even mechanical changes can break things, such as dynamic lookups or string references. Skipping review also breaks team norms.',
            },
            {
              text: 'Squash everything into a single commit so the history looks tidy',
              why: 'Squashing does not make the diff smaller for the reviewer and removes the chance to review commit by commit.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'wr-pr-4',
          kind: 'open',
          bridge: "Sensible. One more situation: you opened a PR and it sat for three days with no review.",
          interviewer: 'What do you do?',
          modelAnswer:
            "First I look at whether the PR is the problem. Three days of silence often means it's too big, the description doesn't make the risk clear, or the right reviewer isn't obvious. I'd fix those before pinging anyone.\n\nThen I ask directly. I don't broadcast to the whole channel; I message one or two people who know that code, with a short note: what the change does, how long a review should take, and any deadline. 'Small, about 80 lines, touches the retry path, could you look today?' is easy to say yes to.\n\nIf the team has a review rotation or a code owners file, I use that, since it takes the personal ask out of it. I also offer a trade: I'll review something of theirs.\n\nIf it's blocking a release, I say so plainly and ask my lead who should unblock it. And afterwards I think about the pattern. If PRs routinely sit, that's a team process issue worth raising in a retro, like agreeing a review turnaround target, rather than something to quietly work around.",
          keyPoints: [
            'Checks whether size or clarity is the cause',
            'Asks specific people with a concrete, small request',
            'Uses code owners or rotation where they exist',
            'Escalates only with a stated impact',
            'Raises recurring delays as a process issue',
          ],
        },
      ],
      takeaway:
        'Small PRs, a specific title, a description that explains why and how it was tested, and a self-review make review fast and keep the history useful.',
    },

    // ───────────────────────── D. Postmortems ─────────────────────────
    {
      id: 'wr-postmortem',
      title: 'Blameless postmortems',
      level: 'core',
      setup:
        "Your last team had a four-hour outage. The interviewer asks how you wrote about it afterwards.",
      steps: [
        {
          id: 'wr-postmortem-1',
          kind: 'open',
          interviewer:
            "After a serious outage, you're asked to write the postmortem. What does it contain, and what does 'blameless' actually mean in practice?",
          modelAnswer:
            "I structure it so someone who wasn't there can follow it. A summary with impact first: what broke, for whom, for how long, and what it cost in errors or revenue. Then a **timeline** with timestamps, from the triggering change through detection, mitigation and recovery. Then the contributing factors, what went well, what went badly, where we got lucky, and finally action items.\n\nBlameless doesn't mean nobody is accountable. It means I assume people acted reasonably given what they knew, and I ask why the system let a reasonable action cause an outage. So I write 'the deploy pipeline allowed a config change without validation', not 'Sam pushed bad config'. If a human error is the trigger, the interesting question is what made that error easy and invisible.\n\nI also avoid a single **root cause**. Real incidents have several contributing factors: the change, the missing test, a slow alert, a runbook gap. Naming one cause usually stops the learning too early.\n\nI share it widely, because the point is that other teams learn, too.",
          keyPoints: [
            'Impact summary, timeline, contributing factors, action items',
            'Blameless means system-focused, not unaccountable',
            'Asks why the system allowed a reasonable action to cause harm',
            'Prefers contributing factors over a single root cause',
            'Includes what went well and where we got lucky',
          ],
        },
        {
          id: 'wr-postmortem-2',
          kind: 'code-bug',
          bridge: "Good framing. Here's a section from a draft postmortem. Find the line that breaks the principle.",
          interviewer: 'Which line violates a blameless approach?',
          code: {
            lang: 'text',
            caption: 'Draft postmortem: Contributing factors',
            source:
              "## Contributing factors\n- The deploy pipeline accepted a config change that set pool size to 0 with no validation.\n- The change was not canaried; the pipeline deploys config to all regions at once.\n- Priya carelessly skipped the staging check, which caused the outage.\n- The connection-pool alert fired 22 minutes after errors began because it uses a 20 minute window.",
          },
          bugLines: [4],
          explanation:
            "Line 4 blames an individual and uses a judgment word, 'carelessly'. The better question is why skipping staging was possible and why it was easy: was the check optional, slow or unclear? Rewrite it as a system fact, such as 'The staging check is optional and is not enforced by the pipeline'.",
          fixedSource:
            "## Contributing factors\n- The deploy pipeline accepted a config change that set pool size to 0 with no validation.\n- The change was not canaried; the pipeline deploys config to all regions at once.\n- The staging check is optional and the pipeline does not enforce it.\n- The connection-pool alert fired 22 minutes after errors began because it uses a 20 minute window.",
        },
        {
          id: 'wr-postmortem-3',
          kind: 'mcq',
          bridge: "Exactly. Now the timeline section itself.",
          interviewer: 'Which timeline entry is written the way a good postmortem would write it?',
          options: [
            {
              text: 'Around lunchtime things started going wrong and eventually we got it fixed',
              why: 'No timestamps, no actors or actions, and no detail on detection or mitigation. A reader cannot compute time to detect or time to recover.',
            },
            {
              text: '14:07 UTC  Config change deployed to all regions.  14:09 UTC  Error rate on checkout crosses 5%.  14:31 UTC  Pager fires.  14:38 UTC  On-call rolls back the config.  14:44 UTC  Error rate back to baseline.',
              why: 'Correct. Timestamps in one timezone, factual events and no judgment words. It lets you compute time to detect (about 22 minutes here) and time to mitigate.',
            },
            {
              text: 'The deployer pushed a bad change and the team scrambled for hours',
              why: 'It assigns blame, uses emotional language and has no timestamps or measurable facts.',
            },
            {
              text: 'A major incident occurred which was resolved by the platform team',
              why: 'It is vague and describes nothing about detection time, impact or what steps were taken.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'wr-postmortem-4',
          kind: 'oneword',
          bridge: "Right. Last quick one on vocabulary.",
          interviewer:
            'What do we call the practice of assuming people acted reasonably and focusing on system causes, rather than individuals? One word.',
          accepted: ['blameless', 'blameless postmortem', 'blamelessness'],
          explanation:
            "Blameless postmortems focus on how the system and process allowed an incident, which encourages people to report honestly. If people fear punishment, they hide details and the organization loses the learning.",
        },
      ],
      takeaway:
        'A postmortem gives a factual timestamped timeline and contributing factors in system terms. Blameless means asking why the system made the error easy, not excusing it.',
    },

    // ───────────────────────── E. Action items ─────────────────────────
    {
      id: 'wr-action-items',
      title: 'Action items that actually get done',
      level: 'deep',
      setup:
        "The interviewer has seen postmortems whose action items were never completed and wants to know how you avoid that.",
      steps: [
        {
          id: 'wr-action-items-1',
          kind: 'open',
          interviewer:
            "Many postmortems end with a list of action items that quietly rot. How do you write and follow up on them so they actually get done?",
          modelAnswer:
            "I make each action item something I could close with a yes or no. 'Improve alerting' can never be done. 'Add a burn-rate alert on checkout errors, paging at 2% budget burn per hour' can.\n\nEvery item has one named owner, not a team, and a due date. It lives in the team's normal tracker, with a link back to the postmortem, because a list buried in a doc is invisible. I also tag a type: **prevent**, **detect** or **mitigate**, so we can see whether we're only fixing symptoms.\n\nI'm also selective. A long list of fifteen items means none get done. I prioritize by how much risk each removes per unit of effort, and I'm honest about what we're choosing not to do and why, rather than leaving it to expire.\n\nFor follow-up, I schedule a review a few weeks out, and track completion rate as a team health signal. If items keep slipping, that's information: either they're the wrong items, or the team has no capacity for reliability work, and that's a conversation for the manager.",
          keyPoints: [
            'Specific, verifiable wording that can be closed',
            'One named owner and a due date',
            'Tracked in the normal tracker, linked to the postmortem',
            'Typed as prevent, detect or mitigate',
            'Prioritized and short; explicit about what is not being done',
            'Follow-up review and completion tracked',
          ],
        },
        {
          id: 'wr-action-items-2',
          kind: 'code-bug',
          bridge: "That's a high bar. Let me see if you can spot the weak items in a real-looking list.",
          interviewer: 'Click the least actionable item.',
          code: {
            lang: 'text',
            caption: 'Postmortem action items',
            source:
              "| Action | Owner | Due |\n|---|---|---|\n| Add schema validation for pool config in the deploy pipeline | @dana | 2026-04-15 |\n| Canary config changes to one region for 30 min | @lee | 2026-04-30 |\n| Be more careful with config changes | Team | ASAP |\n| Lower pool-exhaustion alert window from 20 to 5 minutes | @priya | 2026-04-10 |",
          },
          bugLines: [5],
          explanation:
            "'Be more careful' is a reminder, not a control: it cannot be verified, has no owner and no date, and relies on human vigilance. It also quietly blames individuals. Good items change the system, like the validation and canary items above it. Replace it with a mechanism or delete it.",
          fixedSource:
            "| Action | Owner | Due |\n|---|---|---|\n| Add schema validation for pool config in the deploy pipeline | @dana | 2026-04-15 |\n| Canary config changes to one region for 30 min | @lee | 2026-04-30 |\n| Require a passing staging run before config deploys | @sam | 2026-04-22 |\n| Lower pool-exhaustion alert window from 20 to 5 minutes | @priya | 2026-04-10 |",
        },
        {
          id: 'wr-action-items-3',
          kind: 'code-fill',
          bridge: "Good. Write one properly for the slow-detection problem.",
          interviewer: 'Complete this action item so it is specific, owned and dated.',
          lang: 'text',
          template:
            "Action: Add a burn-rate alert on checkout error ratio that pages when 2% of the monthly budget burns in 1 hour\nType: ___\nOwner: ___\nDue: 2026-05-06\nSuccess check: alert fires in a staging fault-injection test",
          blanks: [['Detect', 'Detection'], ['@priya', 'a named person', 'one named person', 'a person']],
          explanation:
            "An alert shortens time to notice, so the type is detect. The owner must be a single named person (the blank accepts any named individual) rather than a team, so it cannot be diffused. The success check makes completion verifiable.",
        },
        {
          id: 'wr-action-items-4',
          kind: 'open',
          bridge: "Fair. Tough scenario to finish: the same class of incident happens again two months later.",
          interviewer: 'The same failure repeats. What do you do with the earlier postmortem, and what do you write this time?',
          modelAnswer:
            "First I go back to the earlier postmortem and check its action items honestly. Were they done? Were they the right ones? A repeat usually means one of three things: we didn't complete the fix, we fixed a symptom and not the contributing factor, or the fix worked but the failure came through a path we hadn't considered.\n\nIn the new write-up I link the earlier incident at the top and say plainly that this is a recurrence. I don't want that buried. I add a short section on why the earlier actions didn't prevent it, written without blame, because the interesting finding is usually about prioritization or capacity, like reliability work being repeatedly bumped for feature work.\n\nThen I look for a stronger control. If the first round was alerts and documentation, this one should push toward preventing the failure by design: a guardrail in the pipeline, an automated check, or removing the dangerous capability.\n\nI'd also raise it with leadership as a pattern, with both incidents' impact side by side. Recurrence is the best evidence for investing in reliability work.",
          keyPoints: [
            'Audits the earlier action items for completion and fit',
            'States clearly that it is a recurrence and links the first',
            'Analyzes why the earlier fixes failed without blame',
            'Moves toward preventive controls rather than reminders',
            'Escalates the pattern with impact evidence',
          ],
        },
      ],
      takeaway:
        'Good action items are verifiable, owned by one person, dated and tracked where work happens. Reminders to be careful are not controls.',
    },

    // ───────────────────────── F. Incident communication ─────────────────────────
    {
      id: 'wr-incident-comms',
      title: 'Writing during an incident',
      level: 'core',
      setup:
        "The interviewer wants to know how you communicate under pressure, not only afterwards.",
      steps: [
        {
          id: 'wr-incident-comms-1',
          kind: 'open',
          interviewer:
            "You're the incident lead during a payments outage. Support, executives and other engineers all want updates. How do you handle communication?",
          modelAnswer:
            "I separate the working channel from the communication channel. Responders debug in an incident channel, and I either write updates myself or assign a communications lead so the people fixing things aren't answering questions.\n\nEach status update follows the same template so readers learn where to look: **current impact**, what we know, what we're doing, and when the next update is. I commit to a cadence, say every 30 minutes, and send an update at that time even if the message is 'no change', because silence makes people assume the worst and start pinging responders.\n\nI write for the least technical reader. 'Some customers can't complete card payments in the EU, about 30% of attempts failing' beats 'elevated 5xx on the payment gateway'. I state facts and unknowns separately and never speculate about cause publicly. If I don't know the cause, I say so.\n\nAt resolution, I send a clear all-clear with the impact window and promise a postmortem date. Keeping a running timeline in the channel as I go also saves enormous time when I write the postmortem later.",
          keyPoints: [
            'Separates responders from a communications role',
            'Consistent template: impact, knowns, actions, next update time',
            'Regular cadence even when there is no news',
            'Plain language and customer-centric impact',
            'Does not speculate on cause; separates fact from unknown',
            'Keeps a timeline during the incident',
          ],
        },
        {
          id: 'wr-incident-comms-2',
          kind: 'code-bug',
          bridge: "That's what I'd hope for. Here's an update someone posted during an incident.",
          interviewer: 'Click the line that is most harmful to the reader.',
          code: {
            lang: 'text',
            caption: 'Status update 14:20',
            source:
              "Status: Investigating payments degradation\nImpact: Some EU card payments are failing\nWhat we know: Errors began around 14:05 UTC\nCause: Almost certainly the vendor's fault, they have had issues before\nNext update: when we know more",
          },
          bugLines: [4, 5],
          explanation:
            "Two problems. Line 4 speculates about cause and blames a third party before there is evidence, which can be wrong and damaging. Line 5 gives no time for the next update, so readers cannot plan and will start interrupting responders. Either fix is valid to flag; the next-update time is the more common miss.",
          fixedSource:
            "Status: Investigating payments degradation\nImpact: Some EU card payments are failing\nWhat we know: Errors began around 14:05 UTC\nCause: Under investigation\nNext update: 14:50 UTC",
        },
        {
          id: 'wr-incident-comms-3',
          kind: 'mcq',
          bridge: "Right. Now think about the executive who asks 'what's the ETA?' and you have no idea.",
          interviewer: 'What is the best response?',
          options: [
            {
              text: 'Say it will be fixed within the hour to keep them calm',
              why: 'Inventing an ETA you cannot support destroys trust when it is missed and sets false expectations for customers.',
            },
            {
              text: 'Say you cannot give an ETA yet, explain what you are doing to get one, and give the time of the next update',
              why: 'Correct. It is honest, shows progress, and gives them something firm: when they will hear again.',
            },
            {
              text: 'Ignore the question until the problem is resolved',
              why: 'Silence creates more escalation and interruptions, and it undermines confidence in the response.',
            },
            {
              text: 'Ask them to join the incident call to see for themselves',
              why: 'It pulls attention from responders and does not solve the executive need for a clear summary.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'wr-incident-comms-4',
          kind: 'open',
          bridge: "Good. And afterwards the CEO wants a one-pager. You have a 15 page postmortem.",
          interviewer: 'How do you write for that executive reader?',
          modelAnswer:
            "I lead with the answer. The first paragraph says what happened, who was affected, how long, what it cost, and that it's fixed or what the current state is. An executive should be able to stop reading after four sentences and still be accurately informed.\n\nThen three short blocks. What we learned, in system terms: two or three contributing factors without jargon. What we're changing, meaning the top three or four actions, each with an owner and date, because that's what an exec can hold people to. And what we need from them, if anything, such as capacity to prioritize a reliability project over a feature. If I need nothing, I say so.\n\nI link to the full postmortem rather than summarizing all of it, and I keep numbers concrete: 'about 38 minutes of degraded checkout, roughly 4% of that day's orders'. I avoid hedging adjectives and acronyms they would have to decode.\n\nI'd also read it as if I were the exec and ask what question it leaves open. If I can predict their first follow-up question, I answer it in the page.",
          keyPoints: [
            'Leads with the outcome and impact in the first paragraph',
            'Short blocks: what we learned, what we are changing, what we need',
            'Concrete numbers and plain language',
            'Links to details instead of repeating them',
            'Anticipates the reader first follow-up question',
          ],
        },
      ],
      takeaway:
        'During and after an incident, write for the reader: fixed template, steady cadence, plain impact, no speculation, and the answer first.',
    },

    // ───────────────────────── G. STAR basics + conflict ─────────────────────────
    {
      id: 'wr-star-conflict',
      title: 'Behavioral stories: structure and conflict',
      level: 'core',
      setup:
        "The behavioral round. The interviewer isn't hostile; they want to see whether you can tell a clear, honest story with evidence.",
      steps: [
        {
          id: 'wr-star-conflict-1',
          kind: 'open',
          interviewer:
            "Tell me about a time you disagreed with a teammate on a technical approach. What happened?",
          modelAnswer:
            "Situation: on a payments migration, a senior colleague wanted to move all traffic in one cutover weekend, and I thought a gradual rollout was safer. The deadline was fixed, so it mattered.\n\nTask: I owned the rollout plan, so I needed to either convince them or find a plan we both trusted.\n\nAction: I first asked what they were worried about. It was the cost of running two systems for weeks. So rather than arguing generally, I wrote a one-page comparison with the risk of each approach, and proposed a middle path: shadow traffic for two days, then ramp by percentage with an automatic rollback on error rate. That kept the schedule and addressed their cost concern. We went through it together and they pushed back on one threshold, which I changed.\n\nResult: we finished two days ahead of the deadline, hit one regression at 5% traffic that rolled back automatically with no customer impact, and my colleague later used the same approach for another migration.\n\nWhat I took from it is to find out what the other person is protecting before I defend my position.",
          keyPoints: [
            'Clear situation and stakes in one or two sentences',
            'Describes own actions with I, not only we',
            'Seeks to understand the other position first',
            'Resolution is evidence-based and respectful',
            'Concrete, measurable result',
            'Ends with a reflection or lesson',
          ],
        },
        {
          id: 'wr-star-conflict-2',
          kind: 'code-bug',
          bridge: "Thanks. Let me show you a weaker version of a similar answer, and you tell me where it falls down.",
          interviewer: 'Click the line that most weakens this behavioral answer.',
          code: {
            lang: 'text',
            caption: 'Candidate answer: a time you disagreed',
            source:
              "We had a disagreement about the caching layer.\nThe other engineer wanted Redis and I wanted in-memory caching.\nWe talked about it for a while.\nEventually we picked Redis.\nIt worked out fine and everyone was happy.",
          },
          bugLines: [5],
          explanation:
            "The result is vague: 'worked out fine and everyone was happy' gives no measurable outcome and no learning. A strong STAR result quantifies the effect (latency, incidents, time saved) and says what you learned. The answer also hides your own actions in 'we talked about it', but the missing result is the most damaging omission.",
          fixedSource:
            "We had a disagreement about the caching layer.\nThe other engineer wanted Redis and I wanted in-memory caching.\nWe talked about it for a while.\nEventually we picked Redis.\nCache hit rate reached 92% and p95 latency dropped from 480 ms to 140 ms. I learned that my in-memory option would have broken once we ran multiple instances.",
        },
        {
          id: 'wr-star-conflict-3',
          kind: 'mcq',
          bridge: "Fair point. What about the opposite: choosing a story where you won.",
          interviewer: 'Which conflict story is the strongest choice for an interview?',
          options: [
            {
              text: 'One where I was clearly right and the other person was clearly wrong',
              why: 'It shows poor empathy and tends to read as arrogance. Interviewers want to see how you handle disagreement, not that you win.',
            },
            {
              text: 'One where I understood the other view, reached a better outcome than either starting position, and can describe a measurable result',
              why: 'Correct. It shows listening, collaboration and judgment, and the evidence makes it credible.',
            },
            {
              text: 'One where I avoided conflict completely by going along with the group',
              why: 'It signals you may not raise problems. Interviewers probe for how you handle real disagreement.',
            },
            {
              text: 'One about a disagreement with a manager that I escalated to their boss',
              why: 'Escalation without first trying to resolve it directly generally reads as poor judgment unless it was clearly the right move and you explain why.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'wr-star-conflict-4',
          kind: 'open',
          bridge: "Good. Now flip it: the opposite story.",
          interviewer: 'Tell me about a time you failed or made a mistake that had real consequences.',
          modelAnswer:
            "Situation: I was on call for a service I'd recently changed, and I shipped a migration that locked a large table during business hours. Checkout writes backed up for about eleven minutes.\n\nMy part: I had tested on a small staging table, so I never saw the lock behavior at production size. I also hadn't asked for a second reviewer on a migration, though our team norm suggested it.\n\nAction: when I saw the alert, I told the channel right away what I'd done instead of hunting quietly, rolled it back, and then took ownership of the write-up. In the postmortem I focused on the process gap, not a person: migrations weren't tested at realistic size and weren't flagged for review.\n\nResult: I built a check that runs migrations against a production-sized snapshot, and we added a rule that schema changes need a second reviewer. We've had no lock-related incidents since, and two other teams adopted the check.\n\nWhat I'd do differently personally is to ask 'what does this look like at 100 times the data' before I ever merge.",
          keyPoints: [
            'Real stakes and a real mistake, owned without excuses',
            'Explains own contributing decisions, not just external causes',
            'Shows immediate transparency and recovery actions',
            'Describes systemic fixes, not just promising to be careful',
            'Measurable result and personal lesson',
          ],
        },
      ],
      takeaway:
        'A good behavioral story is specific, uses I for your actions, ends in a measurable result, and shows reflection. Pick stories where you listened and where you owned a real failure.',
    },

    // ───────────────────────── H. Story bank ─────────────────────────
    {
      id: 'wr-story-bank',
      title: 'Building a story bank',
      level: 'warmup',
      setup:
        "The interviewer asks how you prepare, then tests ambiguity and trade-off stories.",
      steps: [
        {
          id: 'wr-story-bank-1',
          kind: 'open',
          interviewer:
            "How do you prepare for behavioral questions? You can't predict which ones you'll get.",
          modelAnswer:
            "I don't memorize answers. I build a **story bank** of six to eight real experiences, each one rich enough to bend to several questions. I want coverage across the common themes: a conflict, a failure, an ambiguous project, a technical decision with trade-offs, something I owned end to end, and something I taught or mentored. A couple of spares help.\n\nFor each story I write notes in the situation, task, action, result shape: the context in two sentences, my specific actions, and a result with a number if I have one. I also tag which themes it can serve, because one project often answers a leadership question and a failure question depending on which part I emphasize.\n\nThen I practice out loud. A story that reads well on paper often runs five minutes spoken, so I trim it to about two. I record myself once and listen for filler and vagueness.\n\nOn the day I listen for what's really being asked, pick the closest story, and adapt the emphasis. Preparing themes rather than scripts keeps it natural, and checking for a result and a lesson in each one keeps it credible.",
          keyPoints: [
            'Six to eight reusable stories, not scripted answers',
            'Covers conflict, failure, ambiguity, trade-offs, ownership, teaching',
            'Notes in situation, task, action, result with numbers',
            'Maps each story to multiple themes',
            'Practices out loud and trims to about two minutes',
          ],
        },
        {
          id: 'wr-story-bank-2',
          kind: 'oneword',
          bridge: "Makes sense. A quick vocabulary check on the framework.",
          interviewer:
            "In situation, task, action, result, which part do candidates most often leave out or leave vague? One word.",
          accepted: ['result', 'results', 'outcome'],
          explanation:
            "Candidates over-explain the situation and under-deliver on the result. The result is what proves the action mattered, so give a number or a concrete change, plus what you learned.",
        },
        {
          id: 'wr-story-bank-3',
          kind: 'open',
          bridge: "Okay. Let's try the ambiguity story.",
          interviewer:
            "Tell me about a time you were handed a vague or ambiguous problem with no clear requirements. What did you do?",
          modelAnswer:
            "Situation: my manager said 'our onboarding feels slow, can you look into it'. There was no metric, no owner and no definition of done.\n\nTask: I had to turn that into something I could finish and show the value of.\n\nAction: I started by defining slow. I pulled data on time from signup to first successful deploy and found the median was nine days, with a long tail. I interviewed five recent hires and found the biggest wait was access requests, not the tooling I'd assumed. I wrote a half-page proposal with two options, a self-service access flow or a checklist, and an explicit statement of what I wouldn't do. I reviewed it with my manager and the security team before building anything.\n\nResult: we shipped the self-service flow, and median time to first deploy fell from nine days to three over the next two quarters.\n\nThe lesson I took is that with ambiguity, the first deliverable is the problem statement and the measure of success. I get alignment on that before I build.",
          keyPoints: [
            'Clarifies by defining the problem and a metric first',
            'Gathers data and talks to users before choosing a solution',
            'Writes down options and scope, including non-goals',
            'Aligns with stakeholders before building',
            'Quantified result and a lesson',
          ],
        },
        {
          id: 'wr-story-bank-4',
          kind: 'open',
          bridge: "Nice. Now pick one where you had to weigh trade-offs.",
          interviewer:
            "Tell me about a technical decision where there was no obviously right answer. How did you decide, and how did you communicate it?",
          modelAnswer:
            "Situation: we needed to pick between a managed queue and running our own broker for a new event pipeline. Managed meant less operational work but less control over ordering and a per-message cost. Self-run was the reverse.\n\nTask: I was the tech lead, so the decision and the communication were mine.\n\nAction: I listed our actual requirements, and only one needed strict ordering, for a small slice of traffic. I estimated cost at our projected volume for both options, and I asked the two engineers who'd be on call what they were willing to own. Then I wrote a short ADR with both options, the deciding factors, and the downsides I was accepting. I recommended managed, with partition keys for the ordered slice, and flagged when I'd revisit: if volume passed a threshold where cost flipped.\n\nResult: the team agreed within a week, we launched a month earlier than the self-run estimate, and when volume grew we revisited it on the date I'd named and kept the choice.\n\nWhat I'd stress is that writing the trade-offs down made the decision easier to accept, even for people who preferred the other option.",
          keyPoints: [
            'Frames real requirements and constraints',
            'Compares options with data such as cost and operational burden',
            'Consults the people who will live with the decision',
            'Documents the decision, including accepted downsides',
            'States when it would be revisited',
            'Outcome and what communicating clearly achieved',
          ],
        },
      ],
      takeaway:
        'Prepare six to eight flexible stories covering the core themes, practice them out loud, and make sure each ends with a measurable result and a lesson.',
    },

    // ───────────────────────── I. Ownership and teaching ─────────────────────────
    {
      id: 'wr-owned-taught',
      title: 'Ownership and teaching stories',
      level: 'warmup',
      setup:
        "Closing stretch of the behavioral round. The interviewer is looking at ownership and growing other people.",
      steps: [
        {
          id: 'wr-owned-taught-1',
          kind: 'open',
          interviewer:
            "Tell me about something you owned end to end, from idea to production and after.",
          modelAnswer:
            "Situation: our team had no safe way to roll back database migrations, and releases were slowed by fear of them. Nobody owned it, so I picked it up.\n\nTask: design, build and roll out a migration workflow I'd be accountable for, including running it after launch.\n\nAction: I started with a one-page design doc and reviewed it with two senior engineers. I built a pipeline step that runs migrations against a snapshot, checks lock time and requires a tested down path for risky changes. I wrote the runbook and a short guide, ran a session for the team, and migrated two services first so I could fix rough edges before asking everyone.\n\nAfter launch I stayed on the hook. I tracked failed migrations and lock-time warnings for three months and found a false-positive pattern that annoyed people, so I tuned it.\n\nResult: migration-related incidents went from about one a quarter to none over the following year, and teams started deploying schema changes mid-week instead of avoiding them.\n\nOwnership, to me, includes the unglamorous part after launch: support, metrics and iteration.",
          keyPoints: [
            'Identifies a problem nobody owned and takes it',
            'Covers design, build, rollout and operation',
            'Shows documentation and enabling others',
            'Stays accountable after launch with metrics',
            'Concrete result',
          ],
        },
        {
          id: 'wr-owned-taught-2',
          kind: 'mcq',
          bridge: "Good. Ownership stories tempt people to claim too much.",
          interviewer: "You led a project with five people. How should you describe your role?",
          options: [
            {
              text: "Say 'we' throughout so nobody thinks you are taking credit",
              why: 'The interviewer cannot tell what you personally did. Behavioral questions assess your actions, so everything gets lost in the group.',
            },
            {
              text: "Say 'I' for everything to make sure your contribution is visible",
              why: 'It overclaims and reads as dishonest, especially if the interviewer later probes teammates or details.',
            },
            {
              text: "Use 'we' for team context and outcomes, and 'I' for your own decisions and actions, with specifics",
              why: 'Correct. It credits the team truthfully while making clear what you did and decided, which is what the question is testing.',
            },
            {
              text: 'Describe only the parts of the project that others did well',
              why: 'It avoids the question. The interviewer asks about your behavior, not the team results alone.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'wr-owned-taught-3',
          kind: 'open',
          bridge: "Agreed. Finally, teaching.",
          interviewer:
            "Tell me about a time you taught something to someone else, a teammate, a junior or a whole team.",
          modelAnswer:
            "Situation: two new engineers kept struggling with our Kubernetes deploys, and each had been quietly asking the same few people for help.\n\nTask: I wanted them independent, and I wanted the knowledge to stop living in three heads.\n\nAction: I first asked each what confused them rather than assuming. The gap was a mental model, not commands: they didn't understand how a deployment becomes pods. So I ran a one-hour session where we broke a staging deploy on purpose and fixed it together, and I had them drive while I asked questions. I turned the exercise and common failure modes into a short written guide in the repo, and paired with each of them on their next real deploy, then stepped back.\n\nResult: both shipped their own deploys within two weeks, the number of deploy questions in our channel dropped noticeably, and one of them later updated the guide and ran the session for the next hire.\n\nWhat I learned is that teaching works best when it starts from the learner's confusion and leaves something written behind.",
          keyPoints: [
            'Diagnoses what the learner actually struggled with',
            'Uses active teaching: hands-on or paired practice',
            'Leaves durable material such as a written guide',
            'Measurable or observable result',
            'Shows the knowledge continued without them',
          ],
        },
        {
          id: 'wr-owned-taught-4',
          kind: 'oneword',
          bridge: "Great. A last vocabulary one.",
          interviewer:
            "What do we call the written habit of recording what a decision cost us, so later readers can judge it? In an ADR it is the section named what?",
          accepted: ['consequences', 'consequence'],
          explanation:
            "The Consequences section records both benefits and the costs you accepted. It ties together the writing and storytelling themes: honest trade-offs build credibility, in a document or in an interview answer.",
        },
      ],
      takeaway:
        'Ownership and teaching stories work when you show your specific actions, the post-launch follow-through, and something durable you left behind.',
    },

    // ───────────────────────── J. Review feedback ─────────────────────────
    {
      id: 'wr-review-feedback',
      title: 'Giving and receiving written feedback',
      level: 'deep',
      setup:
        "The plan for your own project says you'd ask a senior engineer to review your design docs. The interviewer asks how you handle feedback in both directions.",
      steps: [
        {
          id: 'wr-review-feedback-1',
          kind: 'open',
          interviewer:
            "A senior engineer has left twenty comments on your design doc, some of them blunt. How do you work through them?",
          modelAnswer:
            "I read everything once without replying, to separate how it feels from what it says. Blunt phrasing usually hides a useful point, and I'd rather mine it than react to it.\n\nThen I group the comments: factual errors, missing information, real design concerns, and stylistic preferences. Factual errors and gaps I just fix. For design concerns I think about whether the reviewer is seeing a risk I missed. If I agree, I change the proposal. If I disagree, I reply with my reasoning and evidence, not a defense, and ask if I'm missing something.\n\nWhere I'm unsure what a comment means, I ask, and if the thread goes beyond two or three rounds I suggest a quick call.\n\nI close the loop on every comment, even if it's just 'done' or 'won't do, because of X', so the reviewer can see their time mattered. I also add a short change log at the top of the doc. Afterwards I thank them specifically for what changed the design, because that's what makes a busy senior engineer willing to review again.",
          keyPoints: [
            'Separates emotional reaction from content',
            'Groups comments by type',
            'Disagrees with reasoning and evidence, not defensiveness',
            'Closes the loop on each comment',
            'Records what changed in the doc',
            'Acknowledges the reviewer specifically',
          ],
        },
        {
          id: 'wr-review-feedback-2',
          kind: 'code-bug',
          bridge: "Good. Now the other side: you review other people's work.",
          interviewer: 'Click the review comment that is least helpful to its author.',
          code: {
            lang: 'text',
            caption: 'Review comments on a PR',
            source:
              "L12: Nit: rename `d` to `delayMs`, since the unit is not obvious.\nL30: Question: what happens if the queue is empty here? I could not find a test for that.\nL44: This is wrong.\nL58: Suggestion: this loop re-reads the config each pass. Hoisting it above the loop would avoid that.",
          },
          bugLines: [3],
          explanation:
            "'This is wrong' gives the author nothing to act on: no reason, no location detail, no suggestion. Useful comments say what the concern is and why, and label their weight (nit, question, suggestion, blocking). The other three comments each name the issue and what to do about it.",
          fixedSource:
            "L12: Nit: rename `d` to `delayMs`, since the unit is not obvious.\nL30: Question: what happens if the queue is empty here? I could not find a test for that.\nL44: Blocking: this retry also retries non-idempotent POSTs, which could double-charge. Can we limit it to GET?\nL58: Suggestion: this loop re-reads the config each pass. Hoisting it above the loop would avoid that.",
        },
        {
          id: 'wr-review-feedback-3',
          kind: 'code-fill',
          bridge: "Good. You said you label comments. Show me how you'd word a blocking concern.",
          interviewer: 'Fill in a review comment that states the problem, the reason and a way forward.',
          lang: 'text',
          template:
            "Blocking: this query runs inside the loop, so a page of 200 items makes 200 round trips (___). Could we fetch all the rows with one ___ query before the loop? Happy to pair on it.",
          blanks: [['N+1', 'n plus one', 'N + 1'], ['batched', 'batch', 'IN', 'bulk', 'joined', 'join']],
          explanation:
            "A strong review comment names the pattern (an N+1 query), gives the impact in concrete terms, proposes a fix and offers help. Labeling it blocking tells the author how much weight it carries.",
        },
        {
          id: 'wr-review-feedback-4',
          kind: 'open',
          bridge: "Last question on this theme. It's about revising based on the review.",
          interviewer:
            "A senior reviewer says your design doc 'buries the lede' and that the real decision is hard to find. How would you revise it?",
          modelAnswer:
            "I'd take it literally and test it. I'd ask a colleague to read only the first page and tell me what the decision is. If they can't, the criticism is correct.\n\nThen I restructure for the reader. I'd add or rewrite a summary at the very top: the problem in one sentence, the recommendation in one sentence, the main trade-off we're accepting, and the specific decision I need and by when. Everything else is supporting detail.\n\nI'd move background that only matters to experts into an appendix or a collapsed section, and push alternatives and risks into scannable sections with headings that state a point instead of a topic, so 'Why not a managed queue' not 'Alternatives'. I'd cut anything that doesn't change the reader's decision.\n\nThen I'd go back to the reviewer with the new version and a note on what changed, and ask whether the decision is now clear within the first page. That keeps the loop honest, and it makes the lesson stick for the next doc: write the summary first, and reread it as if I had thirty seconds.",
          keyPoints: [
            'Tests the criticism with a cold reader',
            'Adds a top-of-page summary with the decision and the ask',
            'Moves expert-only background to an appendix',
            'Uses headings that carry a point',
            'Cuts content that does not affect the decision',
            'Returns to the reviewer to confirm',
          ],
        },
      ],
      takeaway:
        'Feedback is a loop: read it for content, close every comment, and when you review, say what, why and how, with a label for how much it matters.',
    },

    // ───────────────────────── K. Driving decisions ─────────────────────────
    {
      id: 'wr-decision-process',
      title: 'Driving a decision through writing',
      level: 'deep',
      setup:
        "A staff-level question: how writing scales your influence across a team that you don't manage.",
      steps: [
        {
          id: 'wr-decision-process-1',
          kind: 'open',
          interviewer:
            "Three teams each run their own deployment tooling and you think they should converge. You have no authority over any of them. How do you use writing to make that happen?",
          modelAnswer:
            "I'd start by listening before writing, with short conversations with each team to learn their constraints, because a doc that ignores a real constraint will be ignored. I'd write down what I learned and send it back, so each team can correct my understanding.\n\nThen I'd write a proposal that's honest about cost. It names who has to change, what they gain, and what they give up, and includes a migration path that lets each team move in its own time. I'd include an option of 'do not converge' with its real cost, such as duplicated on-call and security patching three times, backed by numbers.\n\nI'd circulate it as a draft to one skeptic from each team first, because their objections will shape it, and when they see their feedback in the text, they become co-authors rather than opponents. Then I'd put a decision date and a decider on it, probably a shared director or a tech council.\n\nIf the answer is no, I'd record the reasoning in an ADR, so the decision is still useful and nobody has to repeat the debate next year.",
          keyPoints: [
            'Listens first and reflects constraints back',
            'Proposal is honest about costs for each team',
            'Includes a do-nothing option with measured cost',
            'Pre-reviews with a skeptic per team',
            'Names a decider and a decision date',
            'Records the outcome in an ADR even if rejected',
          ],
        },
        {
          id: 'wr-decision-process-2',
          kind: 'code-fill',
          bridge: "That's the process. Now the artifact. Here's the options table you'd put in the doc.",
          interviewer: 'Fill in the key headings for the comparison so a reader can decide quickly.',
          lang: 'text',
          template:
            "Option A: Converge on the platform team's pipeline\n  Benefit: one set of ___ patches and one on-call rota\n  Cost: Team 2 must migrate off its custom canary step\n  Effort: about 6 engineer-weeks across teams\n\nOption B: Do nothing\n  Benefit: no migration effort\n  Cost: three pipelines to ___ and patch, with drift between them\n\nRecommendation: Option A, with a ___ over two quarters",
          blanks: [['security', 'CVE', 'vulnerability'], ['maintain', 'secure', 'operate', 'upgrade'], ['phased migration', 'phased rollout', 'migration', 'gradual migration', 'staged migration']],
          explanation:
            "A good options section gives each option a benefit, a cost and an effort, including the do-nothing baseline, then ends with a clear recommendation and a rollout shape. This lets readers disagree with specifics rather than with a vague preference.",
        },
        {
          id: 'wr-decision-process-3',
          kind: 'mcq',
          bridge: "Right. Now the decision goes against your recommendation.",
          interviewer: 'The tech council picks Option B (do nothing). What is the best response?',
          options: [
            {
              text: 'Escalate to a VP to get the decision overturned',
              why: 'Escalating around a decision you lost damages trust and makes people reluctant to bring you into future decisions.',
            },
            {
              text: 'Quietly start migrating the teams anyway',
              why: 'It violates the decision and spends other teams capacity without agreement.',
            },
            {
              text: 'Record the decision and reasoning in an ADR, commit to it, and suggest a trigger for revisiting, such as a security incident or doubled maintenance cost',
              why: 'Correct. This is disagree and commit. It keeps the learning, gives the decision a shelf life, and preserves trust.',
            },
            {
              text: 'Stop engaging with the topic and move on silently',
              why: 'Dropping it without a record loses the reasoning, and the same debate will resurface with no history.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'wr-decision-process-4',
          kind: 'open',
          bridge: "Good. To finish: what separates a doc that works from one that doesn't, in your experience?",
          interviewer:
            "If you had to give one new engineer advice on writing technical documents that get read and acted on, what would you say?",
          modelAnswer:
            "I'd say: write for one specific reader who has thirty seconds of attention and a decision to make. Almost every problem I've seen in technical writing comes from writing for yourself, in the order you discovered things, with the conclusion at the end.\n\nSo put the conclusion first. Say what you want from the reader, by when. Use plain words and concrete numbers, like 'p95 dropped from 480 to 140 milliseconds', not 'much faster'. Use headings that state a point, short paragraphs, and a diagram only when the prose is struggling.\n\nSecond, be honest about trade-offs and unknowns. Documents that list only benefits lose credibility fast, and a clearly marked open question invites exactly the help you need.\n\nThird, show it to someone cold before sending it widely. Whatever confuses them will confuse everyone else.\n\nAnd finally keep the writing alive: date it, link it from the code, and when the facts change, supersede it instead of letting it quietly go false. A wrong doc is worse than none.",
          keyPoints: [
            'Writes for a specific reader with limited time',
            'Conclusion and the ask first',
            'Concrete numbers and plain language',
            'Honest about trade-offs and unknowns',
            'Tests with a cold reader',
            'Keeps docs dated, linked and superseded rather than stale',
          ],
        },
      ],
      takeaway:
        'Writing scales influence when it listens first, costs every option honestly, names a decider, and leaves a record whether or not you win.',
    },
  ],
}
