import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'reliability-sre',
  number: 12,
  title: 'Reliability & SRE',
  tier: 'Tier 2 · Infrastructure & DevOps',
  emoji: '🛟',
  blurb: 'Incidents, postmortems, load tests, chaos, DR.',
  chains: [
    // ───────────────────────── A. Incident response ─────────────────────────
    {
      id: 'sre-incident-roles',
      title: 'Running an incident: roles, severity, cadence',
      level: 'warmup',
      setup:
        "You're interviewing for a senior SRE role at a payments company. The interviewer wants to see how you behave in the first minutes of an outage.",
      steps: [
        {
          id: 'sre-incident-roles-1',
          kind: 'open',
          interviewer:
            "It's 2am and the pager says checkout error rate is at 30%. You're the first responder and nobody else is online yet. Walk me through the first half hour.",
          modelAnswer:
            "First I acknowledge the page and decide how bad it is, because severity drives everything else. Checkout failing for a third of users is customer-facing revenue loss, so I declare a SEV1 or SEV2 under our definitions, open an incident channel, and page the secondary and an engineering manager. Declaring early is cheap; declaring late is expensive.\n\nThen I split roles. Someone is **incident commander**, who coordinates and decides but does not debug. Someone else is the ops lead who actually touches systems, and a comms lead posts to the status page and stakeholders. At 2am I may be all three for ten minutes, but I say out loud which hat I'm wearing and hand them off as people join.\n\nThe principle is **mitigate first, root-cause later**. I ask what changed recently: a deploy, a flag, a config push, a dependency. If a deploy went out 20 minutes ago I roll it back before I understand it. I don't need the why to stop the bleeding.\n\nI post updates on a fixed cadence, roughly every 15 to 30 minutes for a SEV1, even if the update is 'no change, still investigating', and I keep a running timeline in the channel because that becomes the postmortem. I'd measure time to detect, time to mitigate, and whether customers heard from us before they noticed.",
          keyPoints: [
            'Declares severity and opens a dedicated channel early',
            'Separates incident commander, ops and comms roles',
            'Mitigate first (rollback, flag off, failover), root-cause later',
            'Fixed update cadence even when there is no news',
            'Keeps a timeline as it happens for the postmortem',
          ],
          code: {
            lang: 'yaml',
            caption: 'A severity definition pins the response, so nobody argues at 2am.',
            source:
              'sev1:\n  impact: "Core user journey down or data loss for many users"\n  page: [primary, secondary, engineering-manager]\n  roles_required: [incident-commander, ops-lead, comms-lead]\n  update_every_minutes: 15\nsev2:\n  impact: "Major degradation, workaround exists"\n  page: [primary]\n  roles_required: [incident-commander]\n  update_every_minutes: 30',
          },
        },
        {
          id: 'sre-incident-roles-2',
          kind: 'mcq',
          bridge: "Good, that's the shape I want. Now a wrinkle that happens in real incidents.",
          interviewer:
            "Twenty minutes in, you're the incident commander and you realise you're the person who knows the failing database best. Three others are waiting for direction. What do you do?",
          options: [
            {
              text: 'Dive into the database yourself, since you are the fastest path to a fix, and let people self-organise.',
              why: 'Debugging yourself removes the one person who has the whole picture. Without a coordinator, people duplicate work or make conflicting changes.',
            },
            {
              text: 'Explicitly hand the IC role to someone else and become the ops lead, or stay IC and delegate the database work to the next best person.',
              why: 'The IC role is about coordination, so either hand it over cleanly and announce it in the channel, or delegate the hands-on work. Both keep one person watching the whole incident.',
            },
            {
              text: 'Ask everyone to stop until you finish investigating, so changes do not collide.',
              why: 'Freezing the team serialises all work behind one person and slows mitigation. Parallel, coordinated work is the point of having roles.',
            },
            {
              text: 'Escalate to a VP so that a senior person makes the decisions.',
              why: 'Seniority is not the same as incident-command skill, and pulling in executives for decisions the team can make adds latency. Executives should be informed by the comms lead, not made the IC by default.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'sre-incident-roles-3',
          kind: 'oneword',
          bridge: 'Agreed. Back to mitigation, one last quick check.',
          interviewer:
            'Errors started within minutes of a deploy and the deploy had no database migration. What is the fastest, lowest-risk mitigation, in one word?',
          accepted: ['rollback', 'roll back', 'revert'],
          explanation:
            'Rolling back to the last known good version is the standard first mitigation when a recent change correlates with the start of impact. It is reversible, well rehearsed, and does not need a diagnosis. The exception is a deploy with a non-backward-compatible migration, which is why the question stresses there was none.',
        },
      ],
      takeaway:
        'Declare early, split commander from hands-on work, mitigate before diagnosing, and communicate on a fixed cadence while recording the timeline as you go.',
    },

    // ───────────────────────── B. SLO burn rates ─────────────────────────
    {
      id: 'sre-slo-burn',
      title: 'SLOs, error budgets and burn-rate alerts',
      level: 'core',
      setup:
        "The interviewer is probing whether you can turn an SLO into numbers and alerts that page for the right reasons. Expect arithmetic.",
      steps: [
        {
          id: 'sre-slo-burn-1',
          kind: 'open',
          interviewer:
            'Your API has a 99.9% availability SLO over 30 days. How much error budget is that, and why would you alert on burn rate instead of paging whenever the error rate goes above 0.1%?',
          modelAnswer:
            "A 99.9% SLO over 30 days leaves 0.1% of the window as budget. In time that's 30 days times 1440 minutes, which is 43,200 minutes, times 0.001, so roughly **43 minutes** of full outage. In request terms it's one failed request in a thousand across the window.\n\nBurn rate is how fast I'm spending that budget relative to an even spend. Burn rate 1 means I'd hit exactly zero at the end of 30 days. If I run at a 1.44% error rate against a 0.1% budget, burn rate is 14.4, and at that speed I'd burn 2% of the whole month's budget in one hour, because 720 hours times 2% divided by 1 hour is 14.4.\n\nPaging on 'error rate above 0.1%' is noisy and badly aimed. A five-minute blip that spends almost nothing wakes someone up, while a steady 0.08% never pages and also never exhausts anything. Burn-rate alerts tie urgency to budget consumed.\n\nThe pattern I use is **multi-window, multi-burn-rate**: page on roughly 14.4 over one hour confirmed by a 5-minute window, page on 6 over six hours confirmed by 30 minutes, and open a ticket on a slow burn of 1 over three days. The short window makes the alert reset quickly once the problem is fixed.",
          keyPoints: [
            '43,200 minutes times 0.001 is about 43 minutes of budget',
            'Burn rate 1 equals spending the budget exactly over the window',
            'Burn rate 14.4 consumes 2% of a 30-day budget per hour',
            'Raw error-rate thresholds are noisy and ignore budget consumed',
            'Pairs a long window with a short confirmation window',
          ],
          code: {
            lang: 'yaml',
            caption: 'Burn rate as a PromQL expression: observed error ratio divided by the budget (0.001).',
            source:
              'groups:\n  - name: slo-burn\n    rules:\n      - record: job:error_ratio:rate1h\n        expr: |\n          sum(rate(http_requests_total{code=~"5.."}[1h]))\n          / sum(rate(http_requests_total[1h]))\n      - record: job:burn_rate:1h\n        expr: job:error_ratio:rate1h / 0.001',
          },
        },
        {
          id: 'sre-slo-burn-2',
          kind: 'mcq',
          bridge: "That's the right framing. Let's do some mental math.",
          interviewer:
            'Same 99.9% SLO over 30 days. A bad config pushes a steady 0.5% error rate and nobody notices. How long until the whole month of budget is gone, counting from the start of the problem and assuming the budget was full?',
          options: [
            {
              text: 'About 30 hours',
              why: 'This treats the problem as a full outage rate. Burn rate here is 5, not 720, so the budget lasts far longer than a day.',
            },
            {
              text: 'About 6 days',
              why: 'Burn rate is 0.5% divided by 0.1%, which is 5. At burn rate 5 the budget lasts 30 days divided by 5, which is 6 days.',
            },
            {
              text: 'About 15 days',
              why: 'That would be a burn rate of 2. The error rate is five times the budget rate, so the budget lasts one fifth of the window.',
            },
            {
              text: 'It never runs out, because 0.5% is below 1%',
              why: 'The relevant comparison is against the 0.1% budget rate, not against 1%. Any sustained rate above 0.1% eventually exhausts the budget.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'sre-slo-burn-3',
          kind: 'code-fill',
          bridge: 'Right, six days is nearly a week of silent damage. So what does the slower alert look like?',
          interviewer:
            'Fill in the slow-burn page: burn rate 6 over a 6 hour window, confirmed by a 30 minute window, against a 0.001 budget.',
          lang: 'yaml',
          template:
            '- alert: ErrorBudgetSlowBurn\n  expr: |\n    (\n      sum(rate(http_requests_total{code=~"5.."}[6h])) / sum(rate(___[6h]))\n    ) > (___ * 0.001)\n    and\n    (\n      sum(rate(http_requests_total{code=~"5.."}[30m])) / sum(rate(http_requests_total[30m]))\n    ) > (6 * 0.001)\n  for: 5m\n  labels:\n    severity: page',
          blanks: [['http_requests_total'], ['6']],
          explanation:
            'The denominator must be the total request counter, so the numerator over denominator is an error ratio. The threshold multiplies the burn rate (6) by the budget (0.001). The second expression, joined by and, is the short confirmation window that stops the alert firing long after the problem has been fixed.',
        },
        {
          id: 'sre-slo-burn-4',
          kind: 'code-bug',
          bridge: 'Good. Now review a teammate\'s fast-burn alert before it goes live.',
          interviewer:
            'This alert is meant to page only when both the long and the short window are burning fast. It paged for 40 minutes after the incident was fixed. Click the line that is wrong.',
          code: {
            lang: 'yaml',
            source:
              '- alert: ErrorBudgetFastBurn\n  expr: |\n    (sum(rate(http_requests_total{code=~"5.."}[1h])) / sum(rate(http_requests_total[1h]))) > (14.4 * 0.001)\n    or\n    (sum(rate(http_requests_total{code=~"5.."}[5m])) / sum(rate(http_requests_total[5m]))) > (14.4 * 0.001)\n  for: 2m',
          },
          bugLines: [4],
          explanation:
            'Using or means the alert fires if either window is over the threshold. The 1 hour window stays elevated for a long time after a fix, so it keeps paging. The multi-window pattern needs and, so the short window must also be burning. That is what makes the alert both fast to fire and fast to clear.',
          fixedSource:
            '- alert: ErrorBudgetFastBurn\n  expr: |\n    (sum(rate(http_requests_total{code=~"5.."}[1h])) / sum(rate(http_requests_total[1h]))) > (14.4 * 0.001)\n    and\n    (sum(rate(http_requests_total{code=~"5.."}[5m])) / sum(rate(http_requests_total[5m]))) > (14.4 * 0.001)\n  for: 2m',
        },
      ],
      takeaway:
        'Budget is (1 - SLO) times the window. Burn rate is the observed error ratio divided by that budget, and good alerts pair a long window with a short one using and.',
    },

    // ───────────────────────── C. Error budget policy ─────────────────────────
    {
      id: 'sre-budget-policy',
      title: 'Error budget policy in practice',
      level: 'core',
      setup:
        'The interviewer wants to know if you can make an error budget change behaviour, not just sit on a dashboard.',
      steps: [
        {
          id: 'sre-budget-policy-1',
          kind: 'open',
          interviewer:
            "Ten days into the month, one service has already burned 70% of its 30-day error budget, and the product team has a big launch next week. What does your error budget policy say, and who decides?",
          modelAnswer:
            "The policy is something we agree in advance, with product and engineering signing it, precisely so we're not negotiating under pressure. A typical shape is: if the budget is healthy, we ship at full speed; if it's nearly spent or exhausted, we slow risky change and put reliability work first until it recovers.\n\nAt 70% burned in a third of the month, the burn rate is roughly 2.1, since 70% divided by one third is 2.1. At that pace the whole budget is gone around day 14, which is only about four days from now, even if nothing else breaks. The first thing I do is find out why. Was it one big incident that's now fixed, or a steady leak? A single resolved outage is a different conversation from an ongoing 0.2% error rate.\n\nFor the launch I'd propose conditions rather than a flat veto: a feature flag with gradual rollout, extra canary time, a load test, and a rollback plan, while the team spends the week on the top contributor to the burn. If the budget is truly exhausted, the policy default is a freeze on non-reliability changes, with an escalation path where the product owner can explicitly accept the risk in writing.\n\nThe point is a shared, **pre-agreed** lever, not engineering saying no. I'd measure whether the policy actually changed decisions, such as how often a freeze or a delay was invoked.",
          keyPoints: [
            'Policy agreed in advance by product and engineering',
            'Computes burn rate from budget used over time elapsed',
            'Diagnoses whether the burn was a one-off or steady',
            'Offers conditions for the launch rather than a flat no',
            'Defines an escalation path where risk is explicitly accepted',
          ],
        },
        {
          id: 'sre-budget-policy-2',
          kind: 'mcq',
          bridge: "That's reasonable. Now a question about whether the SLO itself is right.",
          interviewer:
            "A service has 99.99% availability over the last quarter, comfortably beating its 99.9% SLO. Product says 'great, we are over-delivering'. What is the best SRE reading of that?",
          options: [
            {
              text: 'Great: more reliability is always better, so keep investing in it.',
              why: 'Reliability has diminishing returns and a cost. Spending effort on nines nobody needs takes time away from features.',
            },
            {
              text: 'The unspent budget is room to take more risk, such as faster releases or more experiments, or the SLO may be set too loose for what users actually expect.',
              why: 'An unused budget means the team could ship faster or run chaos experiments. It is also a prompt to check whether the SLO matches real user expectations.',
            },
            {
              text: 'The monitoring must be broken, because 99.99% is impossible.',
              why: 'Four nines is achievable for many services. It is worth sanity-checking the SLI, but assuming it is wrong is not the right default.',
            },
            {
              text: 'Tighten the SLO to 99.99% immediately to lock in the gain.',
              why: 'Tightening the target on the strength of one quarter removes the room to deploy and experiment, and ties the team to a standard users may not need.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'sre-budget-policy-3',
          kind: 'open',
          bridge: 'Fair. Last piece: what happens when the SLO conversation turns political.',
          interviewer:
            'A product manager says your SLO is too strict and is blocking launches. An engineer says it is too loose because customers are complaining despite green dashboards. How do you decide who is right?',
          modelAnswer:
            "Both complaints are evidence about the SLO, and I'd check them against data rather than opinions. An SLO is a proxy for user happiness, so the test is whether it tracks that.\n\nFor the 'too loose' side, customers complaining while dashboards are green usually means the SLI measures the wrong thing. Maybe it counts server-side success at the load balancer while users hit client errors, timeouts, or slow responses. I'd compare support tickets and incident reports to the SLI, and add a latency SLI or measure closer to the user. That's a **measurement** fix before it's a target fix.\n\nFor the 'too strict' side, I'd look at how often the budget has really been exhausted and what that cost users. If we freeze often yet users never notice the outages, the target may be tighter than users need, or the SLI may be too sensitive to non-critical endpoints. I'd consider splitting the SLO by user journey, with a tight one for checkout and a looser one for a settings page.\n\nThen I'd review the SLO on a schedule, say each quarter, with product in the room. Changes are made to the target or the SLI with a recorded reason, not to win an argument in the middle of a launch.",
          keyPoints: [
            'Treats SLO as a proxy for user happiness and tests that claim',
            'Checks whether the SLI measures the right thing (client view, latency)',
            'Splits SLOs per user journey rather than one global number',
            'Uses support tickets and incident history as evidence',
            'Reviews SLOs on a schedule, not mid-argument',
          ],
        },
      ],
      takeaway:
        'An error budget policy only works if it is agreed before the pressure arrives, and SLOs are reviewed against real user pain rather than defended or relaxed by argument.',
    },

    // ───────────────────────── D. Blameless postmortems ─────────────────────────
    {
      id: 'sre-postmortem',
      title: 'Blameless postmortems and action items',
      level: 'core',
      setup:
        'The interviewer is checking whether you understand what blameless means in practice, and whether your postmortems change anything.',
      steps: [
        {
          id: 'sre-postmortem-1',
          kind: 'open',
          interviewer:
            "An engineer ran a cleanup script against production instead of staging and deleted a set of customer records, which were restored from backup after two hours. Someone in the channel says 'we need to find out who did this'. How do you run the postmortem?",
          modelAnswer:
            "I'd steer away from 'who' and toward 'how did the system make this easy'. Blameless doesn't mean nobody is accountable; it means we assume people acted reasonably with the information and tools they had, and we fix the conditions. If one engineer can delete production data with a typo, then the next engineer can too.\n\nI'd write it in a standard template: impact, timeline, root cause and contributing factors, what went well, what went badly, and action items. Impact is concrete: how many customers, for how long, what data, what the restore cost. The timeline is built from logs, chat and shell history, not memory.\n\nFor contributing factors I'd ask why the script could point at production without friction: was the environment visible in the prompt, did the script need a confirmation, did the engineer have standing write access to prod, were backups tested and how long did the restore really take? Then **what went well** matters too: the backup existed and worked.\n\nAction items must be specific, owned and dated, like 'require a production confirmation and a dry-run default in the cleanup tooling, owner Dana, two weeks' instead of 'be more careful'. I'd review them in a follow-up meeting and track completion, because postmortems without follow-through are theatre.",
          keyPoints: [
            'Frames the question as how the system allowed it, not who did it',
            'Uses a standard template (impact, timeline, causes, went well, actions)',
            'Builds the timeline from logs and records, not memory',
            'Looks at guardrails: confirmations, dry-run, access scope',
            'Action items are owned, dated and tracked',
          ],
          code: {
            lang: 'text',
            caption: 'A postmortem skeleton worth reusing.',
            source:
              'Title / date / authors / status\nImpact: who, how many, how long, data loss?\nTimeline (UTC): detect, declare, mitigate, resolve\nRoot cause and contributing factors\nWhat went well\nWhat went badly / where we got lucky\nAction items: owner, due date, tracking link',
          },
        },
        {
          id: 'sre-postmortem-2',
          kind: 'mcq',
          bridge: "Good. Let's test what a good action item looks like.",
          interviewer:
            'The postmortem lists four candidate action items for the accidental production deletion. Which is the strongest?',
          options: [
            {
              text: 'Remind all engineers to double-check the target environment before running scripts.',
              why: 'Relies on human vigilance, which already failed. It has no owner, no date, and no way to verify completion.',
            },
            {
              text: 'Make the cleanup script default to dry-run and require an explicit production confirmation, owner and due date assigned, tracked in the issue tracker.',
              why: 'It removes the failure mode in tooling, is specific enough to verify, and has an owner and a date, which are what make an action item actually happen.',
            },
            {
              text: 'Add the engineer to a training course on production safety.',
              why: 'Treats the incident as an individual knowledge gap, which contradicts the blameless view and does nothing to the unsafe tool.',
            },
            {
              text: 'Improve our processes and communication around data safety.',
              why: 'Vague and unmeasurable. Nobody can say when it is done or who is responsible.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'sre-postmortem-3',
          kind: 'open',
          bridge: 'Agreed. Now a judgment call about when to write one at all.',
          interviewer:
            'Your team now writes a postmortem for every page, and the doc backlog is full of low-value write-ups that nobody reads. How do you decide what deserves a postmortem, and how do you keep them useful?',
          modelAnswer:
            "I'd set explicit triggers rather than leaving it to judgement in the moment. Typical ones are: any SEV1 or SEV2, any customer-visible data loss, any incident that needed a manual intervention beyond the runbook, an SLO budget breach, and any 'near miss' where luck saved us. A noisy page that auto-recovered gets a short blameless note or a ticket, not a full document.\n\nTo keep them useful, I'd cap effort to the lesson. A small incident can have a half-page review with one or two action items. A major one deserves a facilitated review meeting where the draft is read aloud and people add context the logs can't show.\n\nThe real value comes from the aggregate, so I'd tag causes and look across them each quarter. If six postmortems cite the same missing alert or unsafe deploy step, that pattern justifies a project in a way no single document does.\n\nI'd also watch two **measures**: the percentage of action items closed on time, and repeat incidents with the same cause. If closure is low, the problem is prioritisation, so I'd bring the open items to the planning meeting rather than writing more documents. If nobody reads them, I'd publish a short digest of lessons.",
          keyPoints: [
            'Defines explicit triggers for when a postmortem is required',
            'Scales the depth of review to the severity',
            'Includes near misses and luck, not only outages',
            'Looks for patterns across postmortems',
            'Measures action item closure and repeat incidents',
          ],
        },
      ],
      takeaway:
        'A good postmortem finds system conditions, produces owned and dated actions, and is judged by whether the same failure stops recurring.',
    },

    // ───────────────────────── E. Root cause vs contributing ─────────────────────────
    {
      id: 'sre-root-cause',
      title: 'Root cause, contributing factors and timelines',
      level: 'deep',
      setup:
        'This is a failure-analysis round. The interviewer wants nuance about causation in complex systems, not a recited five-whys.',
      steps: [
        {
          id: 'sre-root-cause-1',
          kind: 'open',
          interviewer:
            "After an outage, your director asks for 'the root cause' in one sentence. The failure involved a bad config push, a missing validation check, a retry storm that overloaded the database, and an alert that fired late. How do you answer?",
          modelAnswer:
            "I'd push back gently on the idea of a single root cause. In a complex system, an outage like this needs several things to line up. The config push was the **trigger**, but the system had been able to absorb a bad config before, so I'd ask what made this time different. The missing validation, the unbounded retries and the late alert are **contributing factors**, and removing any one of them would have shrunk or prevented the impact.\n\nIf the director needs one sentence, I'd write something like: 'An unvalidated config change triggered failures that clients amplified through unbounded retries, overloading the database, and a delayed alert extended the impact.' It names the trigger and the amplifier and doesn't pretend the whole thing was one mistake.\n\nThen I'd rank the factors by how cheaply and effectively each can be fixed. Adding retry budgets with jitter protects against many future triggers, while config validation only protects against one kind. So the retry fix probably has the better return even though the config push 'started it'.\n\nI'd avoid ending the analysis at a person, like 'the engineer pushed bad config', because that's a stopping point, not an explanation.",
          keyPoints: [
            'Distinguishes trigger from contributing factors and amplifiers',
            'Explains that complex failures need several conditions',
            'Offers a one-sentence summary that still names the chain',
            'Prioritises fixes by leverage, not by order of events',
            'Does not stop the analysis at an individual',
          ],
        },
        {
          id: 'sre-root-cause-2',
          kind: 'oneword',
          bridge: "Good. Let me check the vocabulary you'd put in the document.",
          interviewer:
            "In a postmortem, the retry storm and the missing validation didn't start the outage, but each made it worse or more likely. What do we call this kind of cause, rather than the trigger?",
          accepted: ['contributing', 'contributing factor', 'contributing factors', 'contributing cause', 'contributing causes'],
          explanation:
            'Contributing factors are conditions that increased the likelihood or the impact of the failure without being the immediate trigger. Listing them separately from the trigger keeps the review from collapsing a multi-cause failure into one story.',
        },
        {
          id: 'sre-root-cause-3',
          kind: 'mcq',
          bridge: "Now, a technique everyone knows. What's its weakness?",
          interviewer:
            "A team runs a five whys and ends with 'because the engineer didn't read the docs'. Which critique of the technique is most accurate?",
          options: [
            {
              text: 'Five whys is a linear chain, so it tends to follow a single causal path and stop at whichever answer feels satisfying, which is often a person or a vague process.',
              why: 'This is the main limit. Real failures branch into several causes, and the stopping point depends on the facilitator, so people often end at human error.',
            },
            {
              text: 'Five whys is only valid if you ask exactly five questions.',
              why: 'The number is a rule of thumb. The weakness is the linear structure and the arbitrary stopping point, not the count.',
            },
            {
              text: 'Five whys cannot be used for software, only for manufacturing.',
              why: 'It originated in manufacturing but is used in software too. The issue is how it is applied, not where.',
            },
            {
              text: 'Five whys always finds the true root cause, but is too slow for incidents.',
              why: 'It does not always find the true cause because it ignores parallel causes. Speed is not the main objection.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'sre-root-cause-4',
          kind: 'open',
          bridge: 'Right. Last one: you have no clean narrative yet, just logs from six systems.',
          interviewer:
            'You are reconstructing the timeline of a cross-service incident from logs, deploy history, chat and alert records. How do you do it, and what traps do you watch for?',
          modelAnswer:
            "I'd build one merged timeline in UTC and treat every entry as evidence with a source. The sources are deploy and config history, alert firing times, metrics inflection points, logs from each service, and the incident chat, which records what humans knew and did and when.\n\nThe first trap is **clock and time zone differences**. Hosts can drift, and some systems log local time or record when an event was logged rather than when it happened. I'd check for obvious skew by anchoring on events I can see in two systems, such as a request ID that appears in both.\n\nThe second trap is mistaking correlation for causation. A deploy at 14:02 and errors at 14:05 is a strong hint, but I'd check whether error rate truly starts after the deploy reached each region, or whether a traffic spike started earlier. Metrics at coarse resolution can hide the real order of events, so I'd zoom into the finest resolution I have.\n\nThird, hindsight bias. I'd mark what people knew at each step, so the document shows why a reasonable decision was made with the information at hand.\n\nI'd mark the key points explicitly: start of impact, detection, declaration, mitigation, and full recovery. Those give time to detect and time to mitigate, which are the numbers I want to improve.",
          keyPoints: [
            'Merges multiple sources into one UTC timeline',
            'Watches for clock skew and logged-versus-occurred times',
            'Anchors across systems with shared identifiers',
            'Avoids hindsight bias by recording what was known at the time',
            'Marks impact start, detection, mitigation and recovery',
          ],
          code: {
            lang: 'bash',
            caption: 'Merge two log sources into one ordered view, assuming ISO-8601 UTC timestamps at the start of each line.',
            source:
              'sort -m -s -k1,1 api.log worker.log | grep -E "ERROR|deploy|rollback" | head -n 200',
          },
        },
      ],
      takeaway:
        'Separate trigger, amplifiers and contributing factors, be suspicious of any analysis that ends at a person, and build timelines from evidence with clock skew in mind.',
    },

    // ───────────────────────── F. Load, stress, soak ─────────────────────────
    {
      id: 'sre-load-types',
      title: 'Load, stress, soak and spike testing',
      level: 'warmup',
      setup:
        'A performance-minded interview: the team is about to run its first real load test before a launch.',
      steps: [
        {
          id: 'sre-load-types-1',
          kind: 'open',
          interviewer:
            "Marketing expects 3x normal traffic for a launch day. Your manager says 'just run a load test'. What kinds of test would you run, and what would you want to learn from each?",
          modelAnswer:
            "'Load test' gets used loosely, so I'd split it into four types because each answers a different question.\n\nA **load test** applies the expected traffic, here around 3x normal, and checks that latency and error SLOs hold. It answers 'will we meet our targets on launch day?'.\n\nA **stress test** pushes beyond expected load until something breaks. I'm looking for the breaking point and the failure mode: does the service degrade gracefully with 429s and shed load, or fall over, run out of connections, and take a database with it?\n\nA **soak test** holds a moderate load for hours, which finds slow problems like memory leaks, connection leaks, log disk filling up, and cache or GC behaviour that only shows over time.\n\nA **spike test** jumps from low to high load suddenly, which exposes autoscaling lag and cold caches.\n\nFor the tooling, k6 or Locust work well. I'd model a realistic traffic mix instead of hammering one endpoint, use production-like data volumes, and run against an environment with similar sizing. I'd watch p95 and p99 latency, error rate, saturation of CPU, connections and queues, and the database, not just the average. The result I want is a capacity number with headroom and a list of the first bottlenecks.",
          keyPoints: [
            'Distinguishes load, stress, soak and spike tests by the question each answers',
            'Stress test looks at the failure mode, not only the breaking point',
            'Soak test finds leaks and slow degradation',
            'Realistic traffic mix and production-like data',
            'Watches tail latency and saturation, not just averages',
          ],
        },
        {
          id: 'sre-load-types-2',
          kind: 'oneword',
          bridge: 'Good. A quick vocabulary check on the long one.',
          interviewer:
            'Which type of test runs a moderate load for many hours specifically to find memory leaks and resource exhaustion that only show up over time?',
          accepted: ['soak', 'soak test', 'endurance', 'endurance test'],
          explanation:
            'A soak (or endurance) test keeps the system under steady load for a long time. Problems like leaked connections, growing heaps, slow disk fills or certificate and token expiry do not appear in a ten-minute run.',
        },
        {
          id: 'sre-load-types-3',
          kind: 'code-fill',
          bridge: 'Now let me see you script a gate for it.',
          interviewer:
            'Complete this k6 script so the test fails if more than 1% of requests error or the 95th percentile latency exceeds 500 ms.',
          lang: 'typescript',
          template:
            "import http from 'k6/http'\nimport { sleep } from 'k6'\n\nexport const options = {\n  stages: [\n    { duration: '2m', target: 100 },\n    { duration: '10m', target: 100 },\n    { duration: '1m', target: 0 },\n  ],\n  thresholds: {\n    ___: ['rate<0.01'],\n    http_req_duration: ['___<500'],\n  },\n}\n\nexport default function () {\n  http.get('https://staging.example.com/api/products')\n  sleep(1)\n}",
          blanks: [['http_req_failed'], ['p(95)']],
          explanation:
            'k6 exposes http_req_failed as a rate metric of failed requests and http_req_duration as a trend metric, where p(95) selects the 95th percentile. When a threshold is breached, k6 exits with a non-zero status, so a CI job can gate on it. The stages array ramps up, holds, and ramps down.',
        },
        {
          id: 'sre-load-types-4',
          kind: 'code-bug',
          bridge: "Good. A teammate's Locust file looks fine but the login service is melting in the test. Find it.",
          interviewer:
            'The test is meant to simulate shoppers who log in once and then browse. The auth service falls over long before the product API does. Click the line that causes this.',
          code: {
            lang: 'python',
            source:
              'from locust import HttpUser, task, between\n\nclass Shopper(HttpUser):\n    wait_time = between(1, 3)\n\n    @task\n    def browse(self):\n        self.client.post("/login", json={"user": "load", "password": "loadtest-pw"})\n        self.client.get("/products")',
          },
          bugLines: [8],
          explanation:
            'Every task execution logs in again, so each simulated user hits the auth service on every iteration instead of once. The load profile no longer matches real behaviour and overstates auth load by a large factor. The login belongs in on_start, which runs once per simulated user.',
          fixedSource:
            'from locust import HttpUser, task, between\n\nclass Shopper(HttpUser):\n    wait_time = between(1, 3)\n\n    def on_start(self):\n        self.client.post("/login", json={"user": "load", "password": "loadtest-pw"})\n\n    @task\n    def browse(self):\n        self.client.get("/products")',
        },
      ],
      takeaway:
        'Different tests answer different questions, and a test is only as useful as its realism: traffic mix, data volume, and user behaviour that matches production.',
    },

    // ───────────────────────── G. Queueing theory ─────────────────────────
    {
      id: 'sre-queueing',
      title: 'Queueing basics: why latency explodes near saturation',
      level: 'deep',
      setup:
        'The interviewer wants a capacity-planning answer grounded in a simple model, with real arithmetic.',
      steps: [
        {
          id: 'sre-queueing-1',
          kind: 'open',
          interviewer:
            'Your service runs fine at 60% CPU. A colleague says it can safely run at 95% to save money. Explain, with a model, why that is a bad idea.',
          modelAnswer:
            "The intuition comes from queueing theory. For a simple single-server queue with random arrivals, the average time in the system is roughly the service time divided by one minus utilisation. So with a 20 ms service time, at 50% utilisation the response time is about 40 ms, at 80% it's about 100 ms, at 90% it's 200 ms, and at 95% it's 400 ms. The curve is **hyperbolic**: the last few percent of utilisation cost far more than the first fifty.\n\nTwo more points. Real traffic is burstier than the model's random arrivals, so queues build earlier than the formula suggests, and tail latencies, p99 especially, are worse than the average. And at saturation there's no slack to absorb a retry storm, a slow dependency or a node failure. Losing one of four nodes pushes the survivors from 75% to 100%.\n\nSo I'd pick a **target utilisation** with headroom, often something like 60 to 70% for latency-sensitive services, then validate it with a load test that plots latency against load and find the knee of the curve. Savings from running hot are small next to the cost of an outage, so I'd rather save money through rightsizing and autoscaling, while keeping headroom for failure of one zone or node.",
          keyPoints: [
            'Response time is about service time divided by (1 - utilisation)',
            'Gives numbers showing the curve steepening past 80%',
            'Bursty arrivals make real behaviour worse than the model',
            'Headroom is also needed to absorb node or zone loss',
            'Validates with a load test and finds the knee of the curve',
          ],
        },
        {
          id: 'sre-queueing-2',
          kind: 'mcq',
          bridge: "Let's use the numbers.",
          interviewer:
            'A service has a 50 ms service time. Using response time of service time divided by (1 minus utilisation), what is the expected response time at 90% utilisation?',
          options: [
            {
              text: '55 ms',
              why: 'This adds 10% to the service time, treating latency as linear with utilisation. Queueing delay grows hyperbolically instead.',
            },
            {
              text: '100 ms',
              why: 'That is the value at 50% utilisation (50 divided by 0.5). At 90% the divisor is 0.1, not 0.5.',
            },
            {
              text: '500 ms',
              why: 'At 90% utilisation, 1 minus 0.9 is 0.1, and 50 ms divided by 0.1 is 500 ms, ten times the unloaded service time.',
            },
            {
              text: '4.5 seconds',
              why: 'This multiplies by 90 instead of dividing by 0.1. The formula divides the service time by the idle fraction.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'sre-queueing-3',
          kind: 'code-bug',
          bridge: "Good. Here is a capacity helper someone wrote from that idea. It shipped, and the cluster ran hot.",
          interviewer:
            'This function should return the number of servers needed to keep utilisation at or below the target. At 100 requests per second and 0.2 seconds of service time, the cluster ran above target. Click the bug.',
          code: {
            lang: 'python',
            source:
              'import math\n\ndef servers_needed(rps, service_time_s, target_util=0.7):\n    offered_load = rps * service_time_s\n    return math.floor(offered_load / target_util)',
          },
          bugLines: [5],
          explanation:
            'The offered load is 100 times 0.2 equals 20 busy servers, and dividing by 0.7 gives 28.57. Flooring returns 28, which runs at about 71% utilisation, above the target. Capacity must be rounded up with ceil, so the answer is 29.',
          fixedSource:
            'import math\n\ndef servers_needed(rps, service_time_s, target_util=0.7):\n    offered_load = rps * service_time_s\n    return math.ceil(offered_load / target_util)',
        },
      ],
      takeaway:
        'Latency grows like service time over (1 minus utilisation), so size for headroom, round capacity up, and find the knee with a real load test.',
    },

    // ───────────────────────── H. Autoscaling lag ─────────────────────────
    {
      id: 'sre-autoscale-lag',
      title: 'Autoscaling lag and headroom',
      level: 'core',
      setup:
        'A Kubernetes platform team is debugging why traffic spikes cause errors even though autoscaling is enabled.',
      steps: [
        {
          id: 'sre-autoscale-lag-1',
          kind: 'open',
          interviewer:
            "Your service autoscales on CPU, yet every time a traffic spike hits, users see errors for a few minutes before new pods appear. Where does the time go, and how would you reduce the damage?",
          modelAnswer:
            "Autoscaling is a control loop with lag at every stage. First, metrics have to be scraped and aggregated, which can take tens of seconds. The HPA evaluates on a sync interval, which is around 15 seconds by default, and it computes a desired replica count. Then pods must be scheduled, and if there's no spare node capacity the cluster autoscaler or Karpenter has to provision a node, which is typically minutes. Then the image is pulled, the container starts, and the readiness probe has to pass. The total can easily be several minutes, and CPU-based scaling is **reactive**, so it only triggers after load has already arrived.\n\nI'd attack it in layers. Keep **headroom**: set a lower target utilisation, say 50 to 60%, so a spike lands on spare capacity. Use low-priority placeholder pods to hold spare node capacity that real pods can evict, which removes node provisioning from the critical path. Shrink startup time with smaller images, pre-pulled images and fast readiness. Scale on a better signal than CPU, such as requests per second or queue depth. Use scheduled scaling if the spike is predictable, like a launch.\n\nAnd I'd protect the service while it scales, with rate limiting, load shedding and a queue in front of slow work. I'd measure time from spike start to ready capacity and replay a spike test to verify.",
          keyPoints: [
            'Breaks the lag into metrics, HPA sync, scheduling, node provisioning and startup',
            'Notes CPU scaling is reactive',
            'Uses headroom and lower target utilisation',
            'Spare capacity via placeholder pods, faster startup, better signals',
            'Protects the service during the gap with shedding or queues',
          ],
        },
        {
          id: 'sre-autoscale-lag-2',
          kind: 'mcq',
          bridge: 'Good. A bit of arithmetic on how many pods you actually need.',
          interviewer:
            'At peak you receive 400 requests per second with an average latency of 0.25 seconds, and each pod can handle 20 concurrent requests comfortably. Using Little\'s law, roughly how many pods do you need at 100% of that per-pod concurrency?',
          options: [
            {
              text: '5 pods',
              why: 'Concurrency is rate times latency, which is 400 times 0.25, equal to 100 in-flight requests. At 20 per pod that is 5 pods, with no headroom at all.',
            },
            {
              text: '20 pods',
              why: 'This divides requests per second by concurrency (400 divided by 20), ignoring latency. Little\'s law requires multiplying rate by time in system.',
            },
            {
              text: '100 pods',
              why: 'This treats in-flight requests as the number of pods. Each pod handles 20 concurrently, so divide by 20.',
            },
            {
              text: '2 pods',
              why: 'This appears to divide 100 by 50 or similar, which has no basis in the numbers. In-flight requests are 100 and each pod handles 20.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'sre-autoscale-lag-3',
          kind: 'code-fill',
          bridge: "Right: 5 at 100%, so with headroom you'd want more. Configure the HPA.",
          interviewer:
            'Fill in the HPA so it targets 55% average CPU, and scale-down waits five minutes of stable low load before removing pods.',
          lang: 'yaml',
          template:
            'apiVersion: autoscaling/v2\nkind: HorizontalPodAutoscaler\nmetadata:\n  name: api\nspec:\n  scaleTargetRef:\n    apiVersion: apps/v1\n    kind: Deployment\n    name: api\n  minReplicas: 6\n  maxReplicas: 40\n  metrics:\n    - type: Resource\n      resource:\n        name: cpu\n        target:\n          type: Utilization\n          ___: 55\n  behavior:\n    scaleDown:\n      ___: 300',
          blanks: [['averageUtilization'], ['stabilizationWindowSeconds']],
          explanation:
            'averageUtilization is the percentage of requested CPU the HPA tries to hold across pods, so a low value buys headroom. In behavior.scaleDown, stabilizationWindowSeconds makes the HPA use the highest recommendation from the last window before scaling down, which prevents flapping after a spike. The minReplicas floor also keeps a baseline of spare capacity. The scale-down stabilization window already defaults to 300 seconds, so set it explicitly only when you want something different; the scale-up side has no stabilization by default, which is why spikes are followed quickly but the metrics lag still hurts.',
        },
      ],
      takeaway:
        'Autoscaling is a delayed, reactive control loop, so combine lower utilisation targets, spare capacity and faster startup with load shedding to survive the gap.',
    },

    // ───────────────────────── I. Chaos engineering ─────────────────────────
    {
      id: 'sre-chaos',
      title: 'Chaos engineering and game days',
      level: 'core',
      setup:
        'The interviewer is sceptical of chaos engineering and wants to hear how you would do it safely.',
      steps: [
        {
          id: 'sre-chaos-1',
          kind: 'open',
          interviewer:
            "Our VP thinks chaos engineering means 'randomly breaking production'. How would you introduce it to a team that has never done it, and how do you keep it from causing outages?",
          modelAnswer:
            "I'd frame it as controlled experiments, not random destruction. Each experiment starts with a **steady-state hypothesis**, a measurable statement like 'p99 latency stays under 300 ms and error rate under 0.5% when one API pod is killed'. Then I inject a specific failure, observe, and either confirm the hypothesis or find a weakness we fix.\n\nTo keep it safe I'd start small. Begin in staging, with a minimal **blast radius**, such as one pod or one replica, a short duration, and an abort condition, for example stop automatically if the error rate crosses a threshold. I'd announce experiments, have a human watching, and make sure the rollback is one command. Only after the team is comfortable would I run in production, during working hours, on a service with a healthy error budget.\n\nFor tools, Chaos Mesh or Litmus on Kubernetes and AWS Fault Injection Service for AWS-level faults like instance termination or AZ-level network disruption are the usual choices. I'd begin with the failures most likely in real life: pod and node loss, a slow or failing dependency, DNS failures, and latency injection.\n\nThe value is in what we learn and fix, such as missing timeouts or retries, so I'd track found weaknesses and fixed ones, and I'd treat each failed hypothesis as a success for the experiment.",
          keyPoints: [
            'Framed as hypothesis-driven experiments',
            'States a measurable steady-state hypothesis',
            'Limits blast radius with abort conditions and a watching human',
            'Starts in staging and moves to production carefully',
            'Names tools and realistic failure types',
          ],
        },
        {
          id: 'sre-chaos-2',
          kind: 'mcq',
          bridge: 'Good. Which experiment should the team run first?',
          interviewer:
            'The team has a stateless API behind a load balancer, a primary database with one replica, and a third-party payment provider. Which is the best first chaos experiment?',
          options: [
            {
              text: 'Kill the database primary in production during peak hours to see what happens.',
              why: 'High blast radius with no prior evidence that failover works, and at the worst time of day. This is the reckless interpretation of chaos engineering.',
            },
            {
              text: 'Terminate one API pod in staging and verify the load balancer drains it and error rate stays flat.',
              why: 'Small blast radius, easy to roll back, clear hypothesis. It builds confidence and the process before riskier experiments.',
            },
            {
              text: 'Disconnect the whole region from the internet to test disaster recovery.',
              why: 'This is a full DR exercise with a huge blast radius. It belongs in a planned game day after smaller experiments have passed.',
            },
            {
              text: 'Delete the payment provider API key and see if customers complain.',
              why: 'This breaks real customer behaviour without a hypothesis or abort criteria, and measures complaints instead of metrics.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'sre-chaos-3',
          kind: 'code-fill',
          bridge: 'Now write it down as an experiment.',
          interviewer:
            'Complete this Chaos Mesh experiment that kills exactly one API pod in staging.',
          lang: 'yaml',
          template:
            'apiVersion: chaos-mesh.org/v1alpha1\nkind: PodChaos\nmetadata:\n  name: kill-one-api-pod\n  namespace: chaos-testing\nspec:\n  action: ___\n  mode: ___\n  selector:\n    namespaces:\n      - staging\n    labelSelectors:\n      app: api',
          blanks: [['pod-kill'], ['one']],
          explanation:
            'In Chaos Mesh, PodChaos with action pod-kill terminates pods, and mode one picks a single random pod from those matched by the selector, keeping the blast radius minimal. Field names can differ between versions, so check the docs for the version you run, but this shape has been stable in recent versions.',
        },
        {
          id: 'sre-chaos-4',
          kind: 'open',
          bridge: 'Good. Now the human side of it.',
          interviewer:
            'You want to run a game day for the on-call team. How do you design it so that people learn something rather than just feel stressed?',
          modelAnswer:
            "A game day is a rehearsal of the whole response, people and tools together, not only the software. I'd write the scenario in advance with a goal like 'practise recovering from a bad deploy that corrupts a cache and degrades checkout', agree the scope and a hard stop, and notify stakeholders so nobody mistakes it for a real outage.\n\nRoles matter. A small group designs the failure and knows what will happen; the participants don't. A facilitator injects the failure, keeps time, and gives hints if people are stuck. An observer takes notes. I'd start in staging, and move to production only if the service can handle it.\n\nWhile it runs I'd record the numbers that matter: **time to detect**, time to mitigate, time to full recovery, who got paged, whether the runbook was accurate, and whether dashboards showed the problem. Silent failure is a result too: if the alert never fires, that's the biggest finding.\n\nAfterwards I'd hold a blameless review with the same template as a real incident: impact, timeline, what went well, what didn't, action items with owners. The tone should say 'we are testing our system and our docs, not the people'. Repeating the scenario a quarter later and seeing times fall is the best evidence it worked.",
          keyPoints: [
            'Defines scenario, scope and a hard stop in advance',
            'Separates designers who know the failure from participants who do not',
            'Measures time to detect, mitigate and recover',
            'Tests runbooks and dashboards, not only code',
            'Runs a blameless review with action items and repeats later',
          ],
        },
      ],
      takeaway:
        'Chaos engineering is hypothesis-driven with a small blast radius and abort conditions, and game days extend it to the people, runbooks and alerts.',
    },

    // ───────────────────────── J. Backup and RPO/RTO ─────────────────────────
    {
      id: 'sre-dr-rpo-rto',
      title: 'RPO, RTO and backups you can restore',
      level: 'core',
      setup:
        'A disaster recovery round. The interviewer starts with definitions and moves quickly to evidence.',
      steps: [
        {
          id: 'sre-dr-rpo-rto-1',
          kind: 'open',
          interviewer:
            "Product asks for 'zero data loss and instant recovery' for the orders database. How do you turn that into engineering requirements, and how do you know your backups would actually work?",
          modelAnswer:
            "I'd translate the request into two numbers. **RPO**, recovery point objective, is how much data we can afford to lose, measured in time. **RTO**, recovery time objective, is how long we can be down before recovery. 'Zero and instant' isn't a number, so I'd ask what an hour of lost orders and an hour of downtime really cost the business, and then show the price of each step along the curve.\n\nThe mechanisms map to the numbers. Nightly snapshots give an RPO of up to 24 hours. Point-in-time recovery with continuous log archiving brings RPO to minutes. Synchronous replication to a standby brings RPO close to zero but adds write latency and cost, and RTO depends on failover automation and warm-up.\n\nOn evidence: an untested backup is not a backup. I'd run **scheduled restore drills** that restore into an isolated environment, run integrity checks and a few known queries, and record how long it took, because that measured time is the real RTO, not the one on the slide. I'd alert if the latest backup is older than expected, protect backups from deletion with a separate account and immutability, and test restoring a point in time, not only the latest snapshot.\n\nI'd bring product the options as a table: RPO, RTO, monthly cost, and what we've proved by testing.",
          keyPoints: [
            'Defines RPO as acceptable data loss and RTO as acceptable downtime',
            'Pushes back on zero and instant by pricing the options',
            'Maps snapshots, PITR and replication to RPO',
            'Restore drills measure the real RTO',
            'Protects backups from deletion and alerts on staleness',
          ],
        },
        {
          id: 'sre-dr-rpo-rto-2',
          kind: 'mcq',
          bridge: 'Good. Quick arithmetic on a concrete setup.',
          interviewer:
            'A database takes a snapshot every night at 02:00 and has no log archiving. The primary fails at 01:50 the next night, and the restore takes 3 hours. What is the worst-case data loss for this failure, and what does it say about the stated RPO of 4 hours?',
          options: [
            {
              text: 'About 3 hours of data lost, so the 4 hour RPO is met.',
              why: 'The 3 hours is the restore time, which relates to RTO. Data loss depends on the age of the last snapshot.',
            },
            {
              text: 'About 24 hours of data lost, because the last snapshot was 02:00 the previous day, so the 4 hour RPO is not met.',
              why: 'The latest snapshot at 01:50 is 23 hours 50 minutes old, so almost a day of writes is lost. Nightly snapshots alone cannot meet a 4 hour RPO.',
            },
            {
              text: 'Only 10 minutes of data, the time since 01:50.',
              why: 'This measures from the failure to the nearest clock time. Data written since the last snapshot is what is lost.',
            },
            {
              text: 'No data is lost, because snapshots are consistent.',
              why: 'Consistency means the snapshot is usable, not that it contains writes made after it was taken.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'sre-dr-rpo-rto-3',
          kind: 'code-bug',
          bridge: "Right. So what could be wrong with the nightly job itself? Review it.",
          interviewer:
            'This nightly backup script reports success every night. When the team finally tried a restore, the latest backups were empty files. Click the line that allows that.',
          code: {
            lang: 'bash',
            source:
              '#!/usr/bin/env bash\nset -eu\nSTAMP=$(date +%F)\npg_dump "$DATABASE_URL" | gzip > "/backups/db-$STAMP.sql.gz"\naws s3 cp "/backups/db-$STAMP.sql.gz" "s3://acme-backups/db/"\nrm "/backups/db-$STAMP.sql.gz"',
          },
          bugLines: [2],
          explanation:
            'Without pipefail, a pipeline returns the exit status of its last command. If pg_dump fails, gzip still succeeds on empty input, the script carries on, uploads an empty archive and reports success. Use set -euo pipefail, and also verify the artifact, for example check its size and run a periodic real restore.',
          fixedSource:
            '#!/usr/bin/env bash\nset -euo pipefail\nSTAMP=$(date +%F)\npg_dump "$DATABASE_URL" | gzip > "/backups/db-$STAMP.sql.gz"\naws s3 cp "/backups/db-$STAMP.sql.gz" "s3://acme-backups/db/"\nrm "/backups/db-$STAMP.sql.gz"',
        },
      ],
      takeaway:
        'Turn vague requirements into RPO and RTO with a price, and treat a backup as real only after a restore drill has proved it and measured the time.',
    },

    // ───────────────────────── K. Multi-AZ vs multi-region ─────────────────────────
    {
      id: 'sre-multi-az-region',
      title: 'Multi-AZ versus multi-region trade-offs',
      level: 'deep',
      setup:
        'The interviewer plays a CTO who read about a regional outage and wants to be "multi-region by next quarter".',
      steps: [
        {
          id: 'sre-multi-az-region-1',
          kind: 'open',
          interviewer:
            "A big regional cloud outage made the news and the CTO now wants us multi-region by next quarter. We're currently multi-AZ in one region. Do you agree? What would you ask first?",
          modelAnswer:
            "I'd start with the question 'what failure are we protecting against, and what does it cost us when it happens?'. Multi-AZ already protects against a single data centre failure, which is by far the more common event, and it's cheap and mostly automatic with managed services. Whole-region outages are rare, though they do happen, and often involve a shared control plane or a dependency more than the compute.\n\nMulti-region is a big step up in **complexity and cost**. Data is the hard part: you need cross-region replication, which is asynchronous so you accept some RPO, or synchronous with the latency hit. Active-active needs conflict handling and a story for global uniqueness and consistency. Everything else is duplicated too: infrastructure code, secrets, deploy pipelines, observability. Costs grow with duplicated capacity and cross-region data transfer. And failover logic is itself a failure risk that has to be rehearsed.\n\nI'd propose an escalation by objective. If the business needs an RTO of hours, a warm standby or pilot light in a second region with replicated data and a rehearsed failover could be enough at a fraction of active-active cost. I'd write down the RPO and RTO per service, since not everything needs the same tier.\n\nSo my answer is not 'no', but 'let's price the options, tier the services, and prove failover with a game day'.",
          keyPoints: [
            'Asks what failure and what business cost is being covered',
            'Multi-AZ covers the common failure cheaply',
            'Data replication and consistency are the hard part of multi-region',
            'Counts duplicated infrastructure, operations and transfer cost',
            'Proposes tiering by RPO and RTO and rehearsing failover',
          ],
        },
        {
          id: 'sre-multi-az-region-2',
          kind: 'oneword',
          bridge: "That's the conversation I'd want. Name the pattern for me.",
          interviewer:
            'Which disaster recovery strategy keeps data replicated to a second region but leaves compute switched off or minimal until a failover, giving a slower RTO at low cost?',
          accepted: ['pilot light', 'pilotlight', 'pilot'],
          explanation:
            'Pilot light keeps the core pieces, mainly replicated data, running in the recovery region while the application tier is scaled to zero or minimal and brought up on failover. It sits between backup and restore (cheapest, slowest) and warm standby or active-active (faster, more expensive).',
        },
        {
          id: 'sre-multi-az-region-3',
          kind: 'open',
          bridge: 'Good. Suppose we go ahead with active-active. What breaks first?',
          interviewer:
            'The CTO insists on active-active across two regions for the orders system. What are the hardest problems you would raise, and how do you decide whether to accept them?',
          modelAnswer:
            "Active-active means both regions accept writes, so the hardest problem is **data consistency**. Two users or two services can modify the same order in different regions at the same time. I'd need either a single write region per entity, such as partitioning customers by home region, or a database with conflict resolution, which pushes complexity into the application and often means last-writer-wins or CRDT-style merges. Strong consistency across regions costs a round trip of tens of milliseconds or more per write, which is physics, not tuning.\n\nNext, **failure detection and traffic shifting**. If a region is partially degraded, who decides to fail over, and what stops split-brain where both regions think they own an entity? Health checks must be about real user journeys, not just a ping. DNS-based failover also has caching delays, so I'd plan for that.\n\nThen capacity: each region must be able to absorb the other's load, so in a two-region setup that's up to 50% unused capacity in normal operation, or a plan to scale quickly, which brings us back to autoscaling lag.\n\nI'd accept this only for services where the business case is clear and prove it with regular failover drills. For everything else, a warm standby with documented RTO is a better trade, and cheaper to operate and reason about.",
          keyPoints: [
            'Identifies write conflicts and cross-region consistency as the core problem',
            'Mentions partitioning by home region or explicit conflict resolution',
            'Raises split-brain and failover decision making',
            'Each region needs spare capacity for the other',
            'Recommends it only where justified, proved by drills',
          ],
        },
      ],
      takeaway:
        'Multi-AZ is the cheap default, and multi-region should be driven by explicit RPO and RTO per service, with data consistency and rehearsed failover as the real costs.',
    },

    // ───────────────────────── L. Toil, runbooks, on-call ─────────────────────────
    {
      id: 'sre-toil-oncall',
      title: 'Toil, runbooks and on-call health',
      level: 'warmup',
      setup:
        'The interviewer is asking about operational maturity and how you keep a team sustainable.',
      steps: [
        {
          id: 'sre-toil-oncall-1',
          kind: 'open',
          interviewer:
            "Our on-call engineers get around 40 pages a week, mostly the same disk and certificate alerts, and they spend half their time restarting things by hand. Where do you start?",
          modelAnswer:
            "I'd start by measuring, because 'it feels bad' is hard to prioritise. I'd export a few weeks of pages and group them by alert, by service and by whether any human action was needed. I'd also categorise the manual work. Anything that is manual, repetitive, automatable, produces no lasting improvement and scales with service growth is **toil**, and a common guideline is to keep it under about half of an engineer's time.\n\nThen I'd sort by volume times effort. Alerts that fire often and need no action get fixed or deleted: every page should be actionable, urgent and need a human. Pages that need action but always the same action get automated. For certificates, that means automatic renewal plus an alert for the renewal failing, not for the expiry nearing. For disks, add retention or automatic expansion, and alert on the rate of growth instead of a fixed percentage.\n\nWhere something can't be automated yet, I'd write a **runbook**: what the alert means, how to confirm impact, the exact commands to mitigate, how to escalate. Runbooks are a stepping stone, and the best of them eventually become scripts.\n\nI'd track pages per shift, share of pages with no action taken, time spent on toil, and burnout signals like night pages. The target is fewer, better pages, and I'd protect time in the sprint for this work.",
          keyPoints: [
            'Measures pages and manual work before changing anything',
            'Defines toil: manual, repetitive, automatable, no lasting value',
            'Removes or fixes non-actionable alerts first',
            'Automates repeated fixes such as certificate renewal',
            'Writes runbooks as a step toward automation and tracks metrics',
          ],
        },
        {
          id: 'sre-toil-oncall-2',
          kind: 'oneword',
          bridge: "Good. One term I want you to name precisely.",
          interviewer:
            'What is the term for manual, repetitive, automatable operational work that has no lasting value and grows with the size of the service?',
          accepted: ['toil'],
          explanation:
            'Toil, as the term is used in SRE practice, is operational work that is manual, repetitive, automatable, tactical and that scales linearly with service growth. It is distinct from overhead such as meetings, and from engineering work that leaves the system permanently better.',
        },
        {
          id: 'sre-toil-oncall-3',
          kind: 'mcq',
          bridge: 'Right. And on the people side, how do you judge whether on-call is healthy?',
          interviewer:
            'Which of these is the strongest sign that your on-call rotation is unhealthy?',
          options: [
            {
              text: 'Most pages are resolved by the primary on-call without escalating.',
              why: 'This is a sign the process works. Healthy rotations resolve most issues at the first level.',
            },
            {
              text: 'A significant share of pages result in no action, and the same two people are always paged at night.',
              why: 'Non-actionable pages cause alert fatigue, and an uneven load leads to burnout and knowledge concentration. Both are classic unhealthy signals.',
            },
            {
              text: 'The team writes a postmortem after every SEV1.',
              why: 'That is a healthy practice, not a warning sign.',
            },
            {
              text: 'Runbooks exist for each paging alert.',
              why: 'Runbooks per alert are good practice. Their absence would be the concern.',
            },
          ],
          answerIndex: 1,
        },
      ],
      takeaway:
        'Measure pages and manual work, delete or automate the repetitive parts, and write runbooks only as a bridge to automation while keeping on-call load fair.',
    },

    // ───────────────────────── M. Resilience patterns ─────────────────────────
    {
      id: 'sre-resilience-patterns',
      title: 'Timeouts, retries, circuit breakers and load shedding',
      level: 'core',
      setup:
        "The interviewer replays the retry storm from a past outage: one slow database turned into a full platform failure.",
      steps: [
        {
          id: 'sre-resilience-patterns-1',
          kind: 'open',
          interviewer:
            "One dependency got slow, and within minutes everything upstream of it was down, even though nothing else had changed. What mechanisms turn a slow dependency into a cascading failure, and what do you put in place to stop it?",
          modelAnswer:
            "The usual chain is: a dependency slows down, callers without tight timeouts hold threads or connections open, pools exhaust, the callers themselves become slow, and their callers repeat the pattern. Then **retries** pour fuel on it: every layer retrying turns one slow request into many, so the struggling service gets more load exactly when it has the least capacity.\n\nMy defences, in the order I'd apply them. First, **timeouts** on every outbound call, set from the dependency's real p99 plus margin, with an overall deadline propagated down so a caller's timeout isn't blown by a downstream retry. Second, bounded retries: only for idempotent or keyed operations, only on retryable errors, with exponential backoff and **jitter**, and ideally a **retry budget**, say retries limited to about 10% of request volume, so the amplification is capped. Retry at one layer, not every layer.\n\nThird, a **circuit breaker** that fails fast when the error rate to a dependency crosses a threshold, so we stop piling on and give it room to recover, with a half-open probe to resume. Fourth, **bulkheads**, separate pools per dependency so one slow one can't eat every thread. Fifth, **load shedding**: when saturated, reject early with 503 or 429 and a `Retry-After`, serving some users well beats serving everybody badly.\n\nI'd test it with latency injection on the dependency and check the caller degrades gracefully.",
          keyPoints: [
            'Slow dependency exhausts pools and retries amplify the load',
            'Timeouts on every call with deadline propagation',
            'Bounded retries with backoff, jitter and a retry budget, at one layer only',
            'Circuit breakers and per-dependency bulkheads',
            'Load shedding with 503 or 429 and Retry-After; verify with latency injection',
          ],
        },
        {
          id: 'sre-resilience-patterns-2',
          kind: 'mcq',
          bridge: "Good. Let me check you can size the amplification.",
          interviewer:
            'Three services call each other in a chain: A calls B, B calls C, C calls the database. Each hop makes up to 3 attempts on failure. The database is down. Roughly how many attempts can reach the database for one user request?',
          options: [
            {
              text: '3',
              why: 'That counts only the last hop. Each upstream layer also retries, and every retry of an upstream call re-runs the downstream retries.',
            },
            {
              text: '9',
              why: 'That adds the layers instead of multiplying them. Retries nest, so the counts multiply.',
            },
            {
              text: '27',
              why: 'Correct. 3 attempts at each of 3 layers nest to 3 x 3 x 3 = 27 attempts at the bottom, which is why retries belong at one layer or behind a budget.',
            },
            {
              text: '1, because a down database fails the first request and the rest are cached',
              why: 'Nothing caches failures by default. Each retry is a new call.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'sre-resilience-patterns-3',
          kind: 'code-bug',
          bridge: "That is the number I wanted. Here is the retry helper that was in the incident.",
          interviewer: 'Under load this helper made the outage worse. Click the line that is the problem.',
          code: {
            lang: 'typescript',
            source:
              "async function callWithRetry<T>(fn: () => Promise<T>): Promise<T> {\n  for (let attempt = 0; attempt < 5; attempt++) {\n    try {\n      return await fn()\n    } catch (err) {\n      await sleep(100)\n    }\n  }\n  throw new Error('retries exhausted')\n}",
          },
          bugLines: [6],
          explanation:
            'A fixed 100 ms delay means every client retries at the same cadence, so retries from many clients arrive in synchronized waves, and the delay never grows to give the dependency room. Use exponential backoff with full jitter, such as a random wait up to min(cap, base * 2^attempt). Also restrict retries to retryable errors and idempotent calls, which this helper does not check.',
          fixedSource:
            "async function callWithRetry<T>(fn: () => Promise<T>): Promise<T> {\n  for (let attempt = 0; attempt < 5; attempt++) {\n    try {\n      return await fn()\n    } catch (err) {\n      await sleep(Math.random() * Math.min(5000, 100 * 2 ** attempt))\n    }\n  }\n  throw new Error('retries exhausted')\n}",
        },
        {
          id: 'sre-resilience-patterns-4',
          kind: 'open',
          bridge: "Right. Last one, from the receiving side of all those retries.",
          interviewer:
            "Your service is at 150% of its capacity and every request is slow. Walk me through what load shedding looks like in practice and how you choose what to drop.",
          modelAnswer:
            "When demand exceeds capacity, queues grow without bound, latency climbs for everyone, and eventually every request times out client-side while the server still burns CPU on work nobody is waiting for. Shedding means refusing some work quickly so the work I accept finishes in time.\n\nThe signal I'd shed on is local and cheap: concurrent in-flight requests over a limit, queue wait time over a threshold, or CPU. Queue time is a good one, because it directly measures whether a request will still be useful when served. I reject immediately with 503, or 429 for per-client limits, plus a `Retry-After`, so well-behaved clients back off.\n\nWhat to drop is a priority decision I make in advance: protect health checks, auth and checkout; shed background and bulk traffic first; drop the oldest queued requests, because their callers have probably timed out already, and prefer last-in-first-out under overload. For per-tenant fairness, a rate limit per customer stops one noisy client eating the capacity.\n\nTwo things to avoid: shedding at the application after the expensive work is done, and returning errors to clients that retry instantly. I'd measure rejected-request rate, accepted-request p99 during overload, and run a load test at 150% to confirm accepted traffic stays within SLO.",
          keyPoints: [
            'Unbounded queues make every request slow and waste work on timed-out callers',
            'Sheds on in-flight limit or queue wait time, rejecting early with 503 or 429 and Retry-After',
            'Decides priorities in advance, protecting critical paths and shedding bulk first',
            'Prefers dropping stale queued requests',
            'Validates with an overload test that accepted traffic stays within SLO',
          ],
        },
      ],
      takeaway:
        'Cascades come from slow dependencies plus nested retries. Bound everything: timeouts, retry budgets with jitter, breakers, bulkheads and early load shedding.',
    },
  ],
}
