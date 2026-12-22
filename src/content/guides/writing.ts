import type { Guide } from '../guide-schema'

const r = String.raw

export const guide: Guide = {
  slug: 'writing',
  intro:
    "This guide treats engineering writing as a craft with a mechanism, not a talent. It explains how a busy reader actually reads, and from that derives the shape of the documents engineers write: design docs, RFCs, architecture decision records, pull request descriptions, review comments, postmortems, incident updates, and the written and spoken stories you tell about your work. Every concept section ends in a real before and after, a template, or a command you can run, and the last three labs have you rewrite a weak document, write and supersede an ADR, and clean a blameful postmortem with a small linter you run yourself. It does not cover marketing copy, long-form books, or tooling for diagram drawing; the sources point to where to go next.",
  readingMinutes: 75,
  sections: [
    {
      id: 'mental-model',
      title: 'The mental model: writing is a decision tool for a reader with thirty seconds',
      blocks: [
        { type: 'p', text: "Most engineering writing fails for one reason: it is written in the order the author discovered things, for the author. The reader never asked for the story of your investigation. They have a queue of other documents, a meeting in ten minutes, and one question: what do you want from me, and is it correct. Everything in this guide follows from taking that reader seriously. A design doc exists so a team can decide. An ADR exists so a stranger can understand a decision a year later. A postmortem exists so other teams learn without repeating the outage. A pull request description exists so a reviewer can find the risk quickly. Each document has a job, and the structure is whatever makes the job easy." },
        { type: 'p', text: "Treat attention as the scarce resource and the reader as a person who stops reading at an unpredictable point. That gives you the one structural rule that covers most cases: put the conclusion and the ask first, then the evidence, then the detail. Journalists call it the inverted pyramid. Engineers sometimes call it BLUF, bottom line up front. A reader who stops after the first paragraph should still leave correctly informed, and a reader who continues should get strictly more detail, never a surprise that contradicts the top." },
        { type: 'p', text: "The second idea is that writing is cheaper than being wrong. A page of prose that gets three people to disagree on Tuesday costs an hour. The same disagreement found after the migration costs weeks. This is why written proposals are a debugging tool for decisions: the act of writing forces you to name the constraint you were hand-waving, and circulating the draft early lets other people find the flaw while it is still cheap. A doc you cannot write clearly is usually a decision you have not finished making." },
        {
          type: 'terms',
          items: [
            { term: 'BLUF (bottom line up front)', meaning: 'Putting the conclusion, recommendation or required decision in the first lines so a reader who stops early is still correctly informed.' },
            { term: 'Decider', meaning: 'The one named person or body who makes the call on a proposal. A document without a decider drifts; with one, the question is which option, not whether to decide.' },
            { term: 'Non-goal', meaning: 'Something a reasonable reader might expect that the document deliberately does not do. It is not the negation of a goal; it bounds scope.' },
            { term: 'ADR (architecture decision record)', meaning: 'A short, dated, numbered record of one decision: context, the decision and its consequences. Never edited to change history; replaced by a new record.' },
            { term: 'Blameless', meaning: 'Assuming people acted reasonably with the information they had and asking why the system made the harmful action easy. It is not the same as nobody being accountable.' },
            { term: 'Contributing factor', meaning: 'One of several conditions that together allowed an incident, such as a missing check, a slow alert or a runbook gap. Preferred over a single root cause.' },
            { term: 'Cold reader', meaning: 'Someone with no context who reads your draft once. What confuses them will confuse most of your real audience.' },
          ],
        },
        { type: 'p', text: "A quick way to apply this today is the thirty-second test. Give a colleague only the first screen of your document and ask them to say back what is being proposed and what you need from them. If they cannot, the structure is wrong, not the colleague. The block below shows the same message written in discovery order and in reader order. Count how far you have to read in each version before you learn the point." },
        {
          type: 'code',
          lang: 'text',
          caption: 'The same Slack message twice. Discovery order buries the ask in the last line; reader order states it first and gives the reader a deadline.',
          source: r`--- Discovery order (what most first drafts look like) ---
Hey, so I was looking at the nightly export job last week because
Dana mentioned it was slow, and it turns out it reads the whole
orders table every night. I tried an index and that helped a bit,
then I looked at partitioning, which would be better but needs
a migration. Anyway I think we could do incremental exports using
the updated_at column. Let me know what you think.

--- Reader order ---
Decision needed by Friday: can we switch the nightly orders export
from a full table scan to incremental (updated_at > last_run)?

Why: the full scan takes 52 min and grows with the table; incremental
would take about 3 min at today's volume.
Risk: rows updated without bumping updated_at are missed. I checked
the three writers; two bump it, the legacy importer does not.
Ask: OK to fix the importer first, then switch? Reply yes/no.
Details and the index experiment are in the thread below.`,
        },
        { type: 'p', text: "Notice what changed besides order. The second version has a deadline, a measurable reason, a named risk, and a yes or no question. None of that required more words; the first version was longer. Good engineering prose is mostly the discipline of knowing what the reader must do and saying it before anything else." },
        { type: 'callout', tone: 'practice', title: 'In practice: written proposals at scale', text: "Google's design doc practice, as described in Malte Ubl's write-up, treats the doc as a tool for trade-offs and says to skip it when the solution is unambiguous: a doc that only lays out how to implement something with no alternatives is better replaced by writing the code. That is a useful filter. Before writing, ask whether anyone could reasonably choose differently. If not, do not write a design doc." },
      ],
    },
    {
      id: 'structure-and-prose',
      title: 'Structure and sentences: summary first, headings that carry a point, plain words',
      blocks: [
        { type: 'p', text: "Structure operates at three levels, and each has a cheap fix. At the document level, the first screen is a summary that contains the problem in one sentence, the recommendation in one sentence, the main trade-off you are accepting, and the specific decision you need with a date. At the section level, headings state a point rather than a topic: 'Why not a managed queue' tells a skimmer what the section argues, while 'Alternatives' does not. At the sentence level, one idea per sentence, the subject near the verb, and a concrete noun or number wherever you are tempted to write an adjective." },
        { type: 'p', text: "At the sentence level the common failures are mechanical and checkable. Long sentences hide the subject. Weasel words such as 'basically', 'obviously', 'simply' and 'various' signal that the author has not decided what to say, and 'obviously' tells a confused reader that the confusion is their fault. Passive voice with no actor ('the config was changed') hides who or what did it, which matters in a postmortem. Vague quantities ('much faster', 'a lot of traffic') cannot be disagreed with usefully, which is exactly why they feel safe and why they are useless. Replace each with the number you have, or say plainly that you do not have one." },
        { type: 'p', text: "Here is a full before and after of a summary paragraph, the single highest-leverage rewrite in most documents. The before is typical of a first draft: correct, sincere, and unreadable in thirty seconds. The after is shorter and carries the decision." },
        {
          type: 'code',
          lang: 'text',
          caption: 'Before: 59 words in one sentence, four weasel words, no ask, no date. After: the ask is the first line and every claim has a number.',
          source: r`BEFORE
We have been thinking about the scheduler situation for a while and
basically the cron runner is very old and it keeps having various
problems that obviously cause pain for the team, so after looking at
what is available and talking to a few people we think that we should
probably move to something better, which is described below.

AFTER
Decision needed from the platform leads by 2026-05-02: approve a
self-hosted scheduler to replace the cron runner.
The cron runner missed 14 scheduled runs last quarter and has no
alerting. At about 2M jobs a month, a managed scheduler would cost
more than self-hosting. Trade-off: we take on upgrades and on-call.`,
        },
        { type: 'p', text: "Headings deserve the same treatment. A heading is the one piece of text a skimmer is guaranteed to read, so spend it on the claim. The table below shows the pattern with headings from documents covered later in this guide." },
        {
          type: 'table',
          caption: 'Topic headings versus point headings. The right column survives being read alone in a table of contents.',
          head: ['Topic heading (weak)', 'Point heading (strong)'],
          rows: [
            ['Alternatives', 'Why not a managed scheduler'],
            ['Background', 'The cron runner missed 14 runs last quarter'],
            ['Performance', 'p95 stays under 200 ms up to 5x current load'],
            ['Risks', 'The migration can double-run a job for one cycle'],
            ['Next steps', 'Three owners, three dates, nothing else blocks launch'],
          ],
        },
        {
          type: 'code',
          lang: 'bash',
          caption: 'A five-minute self-edit with grep. Each command flags one class of problem; the first line prints candidate weasel words with line numbers.',
          source: r`# weasel words, with line numbers
grep -nEiw 'basically|obviously|simply|just|various|quite|very' doc.md

# numbers with no unit nearby (rough: a digit run followed by a space and a lowercase word)
grep -nE '[0-9]+ [a-z]+' doc.md | grep -Ev 'ms|min|sec|MB|GB|%|req|jobs|runs|weeks|days' | head

# very long lines are usually very long sentences: show lines over 200 characters
awk 'length > 200 { print FILENAME ":" NR ": " length " chars" }' doc.md

# headings only: does the outline read as an argument
grep -n '^#' doc.md`,
        },
        {
          type: 'code',
          lang: 'text',
          caption: 'Real output of the first, third and fourth commands on the weak design doc used again in Lab 1. The second command printed nothing, which is fine: it is a rough filter.',
          source: r`3:We have been thinking about the scheduler situation ... basically the cron runner is very old ... various problems that obviously cause pain ...
doc.md:3: 333 chars
1:# Job scheduler
5:## Background
8:## Proposal
11:## Alternatives considered`,
        },
        { type: 'callout', tone: 'example', title: 'Worked example: rewriting one paragraph in three passes', text: "Start: 'The system is basically able to handle various failure scenarios quite well.' Pass one, name the actor and replace the adjectives with the facts you have: 'The scheduler retries a failed job up to 3 times with exponential backoff.' Pass two, add what the reader needs to act on: 'The scheduler retries a failed job up to 3 times with exponential backoff, then pages the owning team.' Pass three, cut anything that does not change a decision. The result is 18 words, has no weasel words, and a reviewer can disagree with each clause. The original had 12 words and nothing to disagree with, which is the problem." },
      ],
    },
    {
      id: 'design-docs',
      title: 'Design docs: from fuzzy problem to something a team can decide',
      blocks: [
        { type: 'p', text: "A design doc is a proposal written so that people who were not in your head can say yes, no, or 'yes if'. Malte Ubl's description of Google's practice lists the recurring parts: context and scope, goals and non-goals, the design itself with its trade-offs, alternatives considered, and cross-cutting concerns such as security and observability. There is no mandatory template, and the same write-up says to use whatever form suits the project. What does not vary is the job: surface the trade-offs early, when changing course is cheap." },
        { type: 'p', text: "Order matters more than the list. Start with the summary and the decision you need. Then context with evidence, because 'the cron runner is unreliable' is an opinion and 'it missed 14 runs last quarter' is a fact a reviewer can check. Goals next, written so you could tell whether they were met. Then non-goals, which are the section that earns trust: a non-goal is something plausible that you are choosing not to do ('no multi-region failover in this iteration, one region with fast recovery is enough'). 'We will not write bugs' is not a non-goal because nobody would propose the opposite. The proposal follows, then alternatives." },
        { type: 'p', text: "Alternatives considered is where most drafts are weakest. Three rules fix it. Include doing nothing, because it is always an option and its cost is part of your justification. Give every alternative concrete pros and cons, including ones you believe in. And reject options for reasons a reviewer can check: 'old and nobody likes it' is taste, while '14 missed runs last quarter, each rerun needs a manual SSH session' is evidence. If you cannot write a fair paragraph for the option you did not choose, you have not understood the decision yet." },
        { type: 'p', text: "Below is a template you can copy into a repository. It is deliberately short, and each heading is a prompt for something you must be able to answer. Delete sections that do not apply; do not leave them empty, because an empty heading tells the reader the author did not think about it." },
        {
          type: 'code',
          lang: 'text',
          caption: 'A design doc template. The first screen holds the decision and the ask, with an owner and a date; the reader can stop there and still act.',
          source: r`# <Outcome-oriented title, e.g. Replace the cron runner with a job scheduler>

Author: <name>    Status: Draft | In review | Decided | Abandoned
Decider: <one named person or council>    Decision needed by: <date>
Reviewers: <names, one skeptic from each affected team>

## Summary
Problem in one sentence. Recommendation in one sentence.
The main trade-off we accept. The decision I need and by when.

## Context
Evidence, with numbers and links: incidents, load, cost, user reports.

## Goals
- Measurable outcome 1 (how we will know)
- Measurable outcome 2

## Non-goals
- Something plausible we are not doing in this iteration, and why.

## Proposal
Overview first, then detail. System-context diagram. API and data sketches,
not pasted schemas.

## Alternatives considered
1. Do nothing: benefit, cost, and the number that makes it unacceptable.
2. Option B: benefit, cost, effort.
3. Proposed option: benefit, cost, effort.

## Risks and mitigations
What can go wrong, how we would notice, how we would back out.

## Rollout and migration
Phases, owners, dates. What "done" means and how we will measure it.

## Cross-cutting concerns
Security, privacy, observability, cost, on-call.

## Open questions
Each with an owner and a date.`,
        },
        { type: 'p', text: "Notice the header fields. A named decider and a decision date turn 'a document people comment on' into 'a decision that will be made'. Reviewers should be named too, and I would ask one skeptic from each affected team to read a draft before it goes wide, because their objections will shape the proposal and, once they see their feedback in the text, they stop being opponents. The Rust project's RFC template shows the same instinct at community scale: it asks for Motivation, Drawbacks, Rationale and alternatives, Prior art and Unresolved questions, so the author must argue against their own proposal in a fixed place." },
      ],
    },
    {
      id: 'rfcs-and-decisions',
      title: 'RFCs and driving a decision when you have no authority',
      blocks: [
        { type: 'p', text: "An RFC (request for comments) is a design doc plus a process: a stated way for a proposal to be proposed, reviewed, decided and recorded. Small teams can run this informally in a shared folder. Larger groups need the process written down, because without it the question 'who decides' is answered by whoever argues longest. A minimal RFC process has five parts: a template, a place to put drafts (a repository directory works well because it is versioned and linkable), a review window, a named decider, and a status field that ends in accepted, rejected or withdrawn." },
        { type: 'p', text: "The harder skill is moving a decision across people you do not manage. Suppose three teams run their own deployment tooling and you think they should converge. You have no authority over any of them, so writing is your only lever, and it works if you follow an order. Listen before you write: a short conversation with each team about their constraints, then write what you learned and send it back so they can correct you. A proposal that ignores a real constraint is ignored." },
        { type: 'p', text: "Then write the proposal honestly about cost. Say who has to change, what they gain and what they give up, and include a migration path each team can take at its own pace. Include the do-nothing option with its real price, such as three pipelines to patch and three on-call rotas. Circulate the draft to one skeptic from each team first. Finally put a decider and a date on it; a shared director or a tech council is typical. If the answer is no, record the reasoning in an ADR so the decision keeps its value and nobody has to repeat the debate next year." },
        { type: 'p', text: "When comments arrive, sort them before replying. Questions mean the doc is unclear, so fix the doc rather than answering only in the thread, since nobody rereads threads. Objections are real disagreements with the approach. Preferences are taste and can be acknowledged and set aside. For genuine conflicts between senior people, look for what each is optimizing: operational simplicity versus flexibility, say. Write that trade-off into the document, say which constraint you think wins and why, tied to the stated goals. If a thread goes past two or three rounds, move to a thirty-minute call and write the outcome back." },
        {
          type: 'code',
          lang: 'yaml',
          caption: 'A decision log entry stored with the RFC. Status, decider, dissent and a revisit trigger make a loss useful instead of a grudge.',
          source: r`# rfcs/0007-converge-deploy-tooling.yaml
id: RFC-0007
title: Converge on the platform team's deploy pipeline
author: madhur
decider: tech-council
opened: 2026-04-01
decision_due: 2026-04-22
status: rejected            # draft | in-review | accepted | rejected | withdrawn
decision: Option B (do nothing) for now
reasoning: >
  Migration effort of about 6 engineer-weeks across three teams
  does not fit this quarter's roadmap.
dissent:
  - who: madhur
    point: Three pipelines means three security patch processes.
revisit_when:
  - a security incident traced to pipeline drift
  - maintenance cost for the three pipelines doubles
links:
  adr: docs/adr/0031-keep-separate-deploy-pipelines.md`,
        },
        { type: 'p', text: "The next block shows a comment triage you can paste into the top of a doc after a review round. It makes the sorting visible, so reviewers see that each comment was read and what happened to it. This is also the closing-the-loop habit: every comment gets a response, even if only 'done' or 'not doing, because of X'." },
        {
          type: 'code',
          lang: 'text',
          caption: 'A change log after a review round. Categories tell the author what to do (fix, decide, set aside) and tell reviewers their time mattered.',
          source: r`## Review round 1 (2026-04-08), 14 comments

Questions (4): answered by editing the doc
  - C3 "what is the retry limit?"          -> added to Proposal, 3 attempts
  - C7 "who is on call for the scheduler?" -> added to Risks

Objections (3):
  - C2 (Lee) single-region is a risk       -> kept; added as explicit non-goal
                                              with revisit trigger
  - C9 (Dana) migration order              -> accepted; payments moves last
  - C11 (Sam) per-job config in git        -> open; call scheduled Thu 15:00

Preferences (5): acknowledged, no change (naming, section order)
Errors (2): fixed (wrong job count; broken link)

Thank you Dana: the migration-order change removed my biggest risk.`,
        },
        { type: 'callout', tone: 'practice', title: 'In practice: RFC processes in the open', text: "The Rust project keeps proposals as pull requests against a repository of RFCs, and its template forces the author to write Motivation, Drawbacks, Rationale and alternatives, Prior art and Unresolved questions before review starts. You can read real accepted and rejected RFCs there, which is the best free source of examples of how disagreement is written down. Copy the idea, not the ceremony: a template that makes the author argue against their own proposal, and a public record of the outcome." },
        { type: 'callout', tone: 'warning', title: 'A decision without a decider is a discussion', text: "If a doc has no named decider and no date, comment threads grow until the author gets tired and ships what they wanted. That is worse than an explicit decision because the dissenters were never heard and nothing is recorded. Put the decider and the date in the header before you circulate." },
      ],
    },
    {
      id: 'adrs',
      title: 'Architecture decision records: the durable receipt',
      blocks: [
        { type: 'p', text: "An ADR records one decision: the context that forced it, the decision itself, and the consequences you accept. Michael Nygard's original post gives it five parts, Title, Context, Decision, Status and Consequences, and says the whole record should fit on one or two pages. He argues that small, modular documents are more likely to be kept up to date than large ones. That is the practical reason ADRs work where grand architecture documents rot: each one is cheap to write and it never needs updating." },
        { type: 'p', text: "How does an ADR differ from a design doc. The design doc is exploratory and forward-looking, written to reach a decision, and it is often long. The ADR is the receipt written after, short, and it survives. The value arrives a year later when a new engineer asks why you use a queue instead of calling the service directly. If the answer is in the repository, with the date and the constraints you had then, they build on it. If it is not, they either re-litigate the decision or copy it without understanding, and both cost more than the page would have." },
        { type: 'p', text: "Three rules keep the practice honest. First, store records in the repository next to the code, numbered and dated, so they travel with the code and show up in review. Second, never edit an accepted ADR to change history. Nygard says that when a decision is reversed, the old record stays and is marked superseded, because it remains relevant to know what the decision was even though it no longer stands. The new record links back, and the old one gets a Status line pointing forward. Third, write the negative consequences. An ADR that lists only benefits is marketing; the cost you knowingly took on is the part that helps the next reader decide whether the decision still holds." },
        { type: 'p', text: "Status values are few: proposed while stakeholders review, accepted when they agree, and deprecated or superseded when it is replaced. Do not invent a dozen. The script below creates the next numbered record from a template, so the friction of starting one is a single command; low friction is the single biggest predictor that a team actually keeps the habit." },
        {
          type: 'code',
          lang: 'bash',
          caption: 'new-adr.sh: finds the highest existing four-digit number, increments it and writes a template. Real output of running it twice is shown after this block.',
          source: r`#!/bin/sh
# usage: ./new-adr.sh "Title of the decision"
set -eu
dir=docs/adr
last=$(ls "$dir" 2>/dev/null | sed -n 's/^\([0-9][0-9][0-9][0-9]\)-.*/\1/p' | sort | tail -1 | sed 's/^0*//')
[ -n "$last" ] || last=0
next=$(printf '%04d' $(( last + 1 )))
slug=$(printf '%s' "$1" | tr '[:upper:]' '[:lower:]' | tr -cs 'a-z0-9' '-' | sed 's/^-//; s/-$//')
file="$dir/$next-$slug.md"
cat > "$file" <<TEMPLATE
# ADR-$next: $1

Status: Proposed
Date: $(date +%Y-%m-%d)

## Context
What forces made a decision necessary? Facts and constraints, not the solution.

## Decision
We will ... (active voice, one decision).

## Consequences
Better:
Worse (costs we knowingly accept):
Revisit when:
TEMPLATE
echo "$file"`,
        },
        {
          type: 'code',
          lang: 'text',
          caption: 'Real output of running the script twice in an empty docs/adr directory. The date line is machine-dependent.',
          source: r`$ ./new-adr.sh "Publish order events through a transactional outbox"
docs/adr/0001-publish-order-events-through-a-transactional-outbox.md
$ ./new-adr.sh "Use change data capture instead of a polling relay"
docs/adr/0002-use-change-data-capture-instead-of-a-polling-relay.md
$ head -5 docs/adr/0002-*.md
# ADR-0002: Use change data capture instead of a polling relay

Status: Proposed
Date: 2026-12-23`,
        },
        { type: 'p', text: "Here is a finished ADR for the outbox decision, then the supersede edit. Look at what the Context does: it states the forces (dual writes can leave the database and the broker inconsistent) without naming the solution. The Decision is one sentence in active voice. The Consequences name both sides, including the extra process you now operate and the duplicate delivery you accept." },
        {
          type: 'code',
          lang: 'text',
          caption: 'A complete ADR. Consequences list what gets better and what you now live with; the last line gives a trigger for revisiting.',
          source: r`# ADR-0007: Publish order events through a transactional outbox

Status: Accepted
Date: 2026-03-02

## Context
Placing an order writes a row and publishes an OrderPlaced event.
Writing to the database and the broker separately can leave them
inconsistent when one of the two fails.

## Decision
We write the event to an outbox table in the same transaction as the
order, and a relay process publishes outbox rows to the broker.

## Consequences
Better: an order and its event commit or fail together; no lost events.
Worse: delivery is at-least-once, so every consumer must be idempotent.
We operate one more process (the relay) and accept publish latency of
about one poll interval.
Revisit when: poll latency becomes a product complaint or the outbox
table becomes a write hot spot.`,
        },
        {
          type: 'code',
          lang: 'text',
          caption: 'Six months later: the old record changes only its Status line; the new record carries the reasoning. History stays readable.',
          source: r`--- docs/adr/0007-publish-order-events-through-a-transactional-outbox.md ---
Status: Superseded by ADR-0019
(everything below this line is unchanged)

--- docs/adr/0019-use-change-data-capture-for-order-events.md ---
# ADR-0019: Use change data capture for order events

Status: Accepted
Date: 2026-09-14
Supersedes: ADR-0007

## Context
The polling relay added up to 5 s of latency and became the top
write hot spot on the primary. (ADR-0007 explains why we needed an
outbox in the first place.)

## Decision
We read the write-ahead log with a CDC connector and publish
outbox rows from it instead of polling.

## Consequences
Better: sub-second publish latency, no polling load.
Worse: the connector is a new critical dependency with its own
failure modes; replication slots can fill disk if it stalls.`,
        },
      ],
    },
    {
      id: 'pull-requests-and-feedback',
      title: 'Pull requests and review comments: writing for the reviewer, in both directions',
      blocks: [
        { type: 'p', text: "A pull request is the smallest document most engineers write, and the one read most often. The reviewer's attention is the scarce resource, so the author's job is to spend it well. Keep the change small and single-purpose; an unrelated cleanup goes in its own PR because mixing them makes the diff hard to reason about and hard to revert. Read your own diff in the review UI, not your editor, because that is what the reviewer sees. You will nearly always find a leftover debug line, a missing test or a confusing name, and you can pre-empt questions with comments on the tricky spots." },
        { type: 'p', text: "The title is the one line everyone reads: in the log, in notifications, in release notes. 'Fix stuff' says nothing. A good title names the area and the outcome ('Cap payment retries at 3 with jittered backoff'). The body explains why, since the diff already shows what: the problem, the approach and any alternative you rejected, how you tested it, and what is risky, such as a migration or a rollout order. Add a screenshot for UI changes. If the change is large, say what kind of feedback you want, a design check or a line-by-line pass, and split a mechanical rename from the behavior change so the reviewer can verify the rename quickly." },
        {
          type: 'code',
          lang: 'text',
          caption: 'PR description before and after. The rewrite adds the why, the risk and real testing evidence, and the title now works as a release note.',
          source: r`BEFORE
Title: Fix stuff

Changes:
- updated retry logic
- renamed some variables
- added a migration

Tested: works on my machine

AFTER
Title: Cap payment retries at 3 with jittered backoff

Why: unbounded retries amplified the provider outage on 4 March
(INC-212); the provider asked us to back off.

Approach: stop after 3 attempts, full jitter, 100 ms base. Rejected a
circuit breaker for now; see the follow-up issue.

Risk: adds a column (attempt_count, default 0, nullable-free). Deploy
the migration first; it is backward compatible with the old code.

Testing: unit tests for the schedule; migration run against a copy of
staging (1.2M rows, 4 s). Please review the retry module first; the
rest is mechanical.`,
        },
        { type: 'p', text: "A pull request template makes the good habits the default. It takes a minute to add and prevents most empty descriptions. Keep it short, because a long template gets deleted wholesale." },
        {
          type: 'code',
          lang: 'text',
          caption: 'A .github/pull_request_template.md. Four prompts: why, how it was tested, risk or rollout order, and the feedback you want.',
          source: r`## Why
<!-- The problem or incident. Link the issue. -->

## What changed
<!-- Approach and any option you rejected. One short paragraph. -->

## How I tested it
<!-- Commands, test names, screenshots for UI. -->

## Risk and rollout
<!-- Migrations, flags, deploy order, how to roll back. "None" is a valid answer. -->

## Feedback I want
<!-- Design check, line-by-line, or just sanity-check the approach. -->`,
        },
        { type: 'p', text: "The other direction is review comments. A useful comment says what the concern is, why it matters, and what to do, and it labels its weight. Conventional Comments defines a small vocabulary for this: a label such as nitpick, suggestion, issue, question or praise, optional decorations in parentheses such as (blocking) or (non-blocking), then a colon and the subject, with discussion below. The label does real work. It tells the author whether the comment gates the merge, which is the most common source of friction in reviews. 'This is wrong' gives the author nothing to act on; 'issue (blocking): this retry also covers non-idempotent POSTs, which could double-charge, can we limit it to GET' gives the concern, the reason and a way forward." },
        {
          type: 'code',
          lang: 'text',
          caption: 'Review comments in the Conventional Comments format. Each says what, why and how; the label and decoration state how much it matters.',
          source: r`nitpick (non-blocking): rename d to delayMs; the unit is not obvious.

question: what happens if the queue is empty here? I could not find a
test for that path.

issue (blocking): this retry also covers non-idempotent POSTs, which
could double-charge. Can we limit it to GET, or require an
idempotency key? Happy to pair on it.

suggestion: this loop re-reads the config on every pass. Hoisting it
above the loop avoids that.

praise: the table-driven tests make the backoff schedule easy to audit.`,
        },
        { type: 'p', text: "Receiving feedback is a skill with the same shape. Read all the comments once without replying, to separate how they feel from what they say; blunt phrasing usually hides a useful point. Group them: factual errors and gaps you just fix, design concerns you weigh, preferences you may decline politely. When you disagree, reply with your reasoning and evidence rather than a defense, and ask whether you are missing something. Close the loop on every comment, even if only 'done' or 'not doing, because of X', and keep a short change log at the top of a design doc. Thank the reviewer for the comment that changed the design; it is why busy senior engineers agree to review again." },
      ],
    },
    {
      id: 'postmortems',
      title: 'Blameless postmortems: a timeline, contributing factors, and system-level language',
      blocks: [
        { type: 'p', text: "Google's SRE book describes a postmortem as a written record of an incident: its impact, the mitigation or resolution steps, the root causes, and the follow-up actions to prevent recurrence. It names common triggers worth agreeing in advance: user-visible downtime or degradation beyond a threshold, data loss of any kind, an on-call intervention such as a rollback or traffic reroute, a resolution time above a threshold, and a monitoring failure, which usually means someone found the problem by hand. Deciding the criteria before an incident means nobody has to argue about whether this one counts." },
        { type: 'p', text: "Structure it so a person who was not there can follow it. Open with a summary of impact: what broke, for whom, for how long, and what it cost in errors or revenue. Then a timeline with timestamps in one timezone, from the triggering change through detection, mitigation and recovery. Then contributing factors, what went well, what went badly, where you got lucky, and action items. 'Where we got lucky' is the underrated one: it names the failure that did not happen only because of chance, and those are the next incident." },
        { type: 'p', text: "Blameless is often misread. It does not mean nobody is accountable. The SRE book frames it as assuming everyone acted with good intentions and used the information they had, and focusing on fixing systems and processes rather than people, because engineers who fear blame hide details and the organisation loses the learning. In practice the rule is about phrasing and about the question you ask. Write 'the deploy pipeline accepted a config change that set the pool size to 0 with no validation', not 'Sam pushed bad config'. If a human action is the trigger, the interesting question is what made that action easy and invisible. Judgment words such as 'carelessly' or 'should have' are a smell; replace the sentence with the system fact it was pointing at." },
        { type: 'p', text: "Write the timeline as facts. Each line has a time, an actor or system, and an event, with no adjectives. From a good timeline you can compute time to detect, time to mitigate and time to recover, which are the numbers that tell you where to invest. Below is a timeline and a small script that reads it. Events you want measured carry a tag in square brackets; everything else is context for the reader." },
        {
          type: 'code',
          lang: 'text',
          caption: 'timeline.txt: a factual timeline. Four lines carry tags the script reads; the 14:09 line is context and has no tag.',
          source: r`14:07 UTC [start] Config change deployed to all regions
14:09 UTC Checkout error rate crosses 5%
14:31 UTC [detect] Pager fires on checkout error ratio
14:38 UTC [mitigate] On-call rolls back the config
14:44 UTC [recover] Error rate back to baseline`,
        },
        {
          type: 'code',
          lang: 'python',
          caption: 'timeline.py: parses tagged lines and prints the three intervals. It refuses to guess when a tag is missing, which is the more useful behavior.',
          source: r`#!/usr/bin/env python3
"""Compute detect/mitigate/recover intervals from a postmortem timeline."""
import re
import sys
from datetime import datetime

EVENTS = ("start", "detect", "mitigate", "recover")
LINE = re.compile(r"^(\d{2}:\d{2}) UTC\s+\[(\w+)\]\s+(.+)$")


def parse(path):
    seen = {}
    for line in open(path):
        m = LINE.match(line.strip())
        if m and m.group(2) in EVENTS:
            seen[m.group(2)] = datetime.strptime(m.group(1), "%H:%M")
    return seen


def minutes(a, b):
    return int((b - a).total_seconds() // 60)


seen = parse(sys.argv[1])
missing = [e for e in EVENTS if e not in seen]
if missing:
    sys.exit(f"timeline is missing tagged events: {', '.join(missing)}")
print(f"time to detect:   {minutes(seen['start'], seen['detect'])} min")
print(f"time to mitigate: {minutes(seen['detect'], seen['mitigate'])} min (from detection)")
print(f"time to recover:  {minutes(seen['start'], seen['recover'])} min (from start)")`,
        },
        {
          type: 'code',
          lang: 'text',
          caption: 'Real output. 14:31 minus 14:07 is 24 minutes; 14:38 minus 14:31 is 7; 14:44 minus 14:07 is 37. The second run deleted the [detect] line.',
          source: r`$ python3 timeline.py timeline.txt
time to detect:   24 min
time to mitigate: 7 min (from detection)
time to recover:  37 min (from start)

$ python3 timeline.py timeline-without-detect.txt
timeline is missing tagged events: detect`,
        },
        { type: 'p', text: "The 24-minute detection time points at the alert, not at a person. That is the blameless move in one number: it asks why the system took 24 minutes to notice a 5 percent error rate, and the answer (an alert window that was too long) is something a team can change. Below is the postmortem template to start from, followed by a contributing-factors rewrite." },
        {
          type: 'code',
          lang: 'text',
          caption: 'A postmortem template. Impact and timeline come first so the reader can stop early; each action item names a type so you can see whether you are only fixing symptoms.',
          source: r`# <Service> <what happened>, <date>

Status: Draft | Reviewed | Shared     Author: <name>   Incident lead: <name>

## Summary
Two to four sentences: what broke, who was affected, how long, the cost.

## Impact
Numbers: error rate, affected users or orders, duration, money if known.

## Timeline (UTC)
HH:MM UTC [start|detect|mitigate|recover] Factual event, no adjectives.

## Contributing factors
- System fact. (Not "who", but "what let it happen".)

## What went well
## What went badly
## Where we got lucky

## Action items
| Action | Type (prevent/detect/mitigate) | Owner | Due | Success check |
|---|---|---|---|---|`,
        },
        {
          type: 'code',
          lang: 'text',
          caption: 'Contributing factors before and after. The blame sentence becomes a system fact that points to a control you can build.',
          source: r`BEFORE
- Priya carelessly skipped the staging check, which caused the outage.

AFTER
- The staging check is optional and the deploy pipeline does not
  enforce it, so a config change can reach all regions without it.
- Config changes are not canaried; the pipeline deploys to all
  regions at once.
- The pool-exhaustion alert uses a 20 minute window, so it fired
  22 minutes after the error rate crossed 5 percent (14:09 to
  14:31 in the timeline).`,
        },
        { type: 'callout', tone: 'example', title: 'Worked example: turning a vague timeline into a measurable one', text: "A draft says 'Around lunchtime things started going wrong and eventually we got it fixed'. You cannot compute anything from it. The rewrite is the five-line timeline above. From it, time to detect is 14:31 - 14:07 = 24 minutes, time to mitigate from detection is 14:38 - 14:31 = 7 minutes, and total time to recover is 14:44 - 14:07 = 37 minutes. Detection dominated: 24 of 37 minutes (65 percent) passed before anyone was paged. That single observation redirects the action items from 'respond faster' to 'alert sooner'." },
        { type: 'callout', tone: 'practice', title: 'In practice: review before sharing', text: "The Google SRE book says a draft postmortem is shared internally and senior engineers review it for completeness, and warns that an unreviewed postmortem might as well never have existed. Its review questions include whether the root cause was sufficiently deep, whether key data and impact were collected, whether the action plan and bug priorities are appropriate, and whether the outcome was shared with the right stakeholders. Put those four questions in your postmortem checklist." },
      ],
    },
    {
      id: 'action-items',
      title: 'Action items that get done, and what to write when the incident repeats',
      blocks: [
        { type: 'p', text: "Postmortems often end with a list of action items that quietly rot. The fix is to treat each item as a small work ticket with a closing condition. 'Improve alerting' can never be finished. 'Add a burn-rate alert on checkout errors that pages at 2 percent of the monthly error budget burned in one hour' can be closed with a yes or no. Each item has one named owner, not a team, because a team is nobody; a due date; a link back to the postmortem; and a place in the team's normal tracker, because a list buried in a document is invisible." },
        { type: 'p', text: "Tag each item as prevent, detect or mitigate. Prevent stops the failure from happening, detect shortens the time to notice, mitigate shortens the time to recover. A list that is all 'detect' means you are watching the failure rather than removing it. Keep the list short and prioritized by risk removed per unit of effort; fifteen items means none get done. Be explicit about items you decline and why, rather than letting them expire silently." },
        { type: 'p', text: "Watch for the reminder disguised as a control. 'Be more careful with config changes' cannot be verified, has no owner and relies on human vigilance, and it quietly blames the individual. A control changes the system: schema validation in the pipeline, a canary stage, a required staging run. If the only thing you can write is a reminder, you have not yet found the mechanism. Follow up a few weeks later, and track the completion rate as a team health signal; if items keep slipping, either they are the wrong items or the team has no capacity for reliability work, and that is a conversation for the manager." },
        {
          type: 'code',
          lang: 'yaml',
          caption: 'Action items as data. Every item has a type, one owner, a date and a success check you could run; the last entry shows how to record a decision not to act.',
          source: r`# postmortems/2026-03-04-checkout/actions.yaml
- id: A1
  action: Validate pool-size config against a schema in the deploy pipeline
  type: prevent
  owner: dana
  due: 2026-04-15
  success_check: a deploy with pool_size 0 fails in CI
  tracker: PLAT-1182
- id: A2
  action: Canary config changes to one region for 30 minutes
  type: prevent
  owner: lee
  due: 2026-04-30
  success_check: config rollout shows a single-region phase in pipeline logs
  tracker: PLAT-1183
- id: A3
  action: Lower pool-exhaustion alert window from 20 to 5 minutes
  type: detect
  owner: priya
  due: 2026-04-10
  success_check: staging fault injection pages within 6 minutes
  tracker: PLAT-1184
- id: A4
  action: Auto-rollback config when checkout error ratio exceeds 5 percent
  type: mitigate
  status: declined
  reason: needs a safe-rollback design first; revisit in Q3 planning`,
        },
        { type: 'p', text: "The doclint script from the labs checks a few of these mechanically. Here it is run against a postmortem table that contains the classic reminder item." },
        {
          type: 'code',
          lang: 'text',
          caption: 'Real output of doclint.py postmortem on the draft used in Lab 3. Line 16 is the table row that begins "Be more careful"; the linter cannot judge a good action, only flag the known-bad shapes.',
          source: r`$ python3 doclint.py postmortem pm-before.md
pm-before.md:0: missing section: Impact
pm-before.md:10: blame language 'careless'
pm-before.md:10: blame language 'carelessly'
pm-before.md:16: vague action item 'be more careful'
4 problem(s)`,
        },
        { type: 'p', text: "When the same class of failure repeats two months later, go back to the earlier postmortem and audit it honestly. A repeat usually means one of three things: the fix was never completed, the fix addressed a symptom rather than a contributing factor, or the failure came through a path nobody considered. In the new write-up, link the first incident at the top and say plainly that this is a recurrence. Add a short blameless section on why the earlier actions did not prevent it; the finding is often about prioritization or capacity, such as reliability work repeatedly bumped for feature work. Then push the controls up the ladder from reminders and alerts toward guardrails that prevent the failure by design, and show leadership both incidents side by side, since recurrence is the best evidence for investing." },
        { type: 'callout', tone: 'example', title: 'Worked example: auditing a repeat', text: "First postmortem, March: 4 actions, owners and dates. Audit in June: A1 done, A2 done, A3 not started (owner changed teams), A4 declined. Second incident in June comes through a different path: a secrets rotation rather than a pool-size config. Completion is 2 of 4, or 50 percent. The finding is not 'A3 owner was lazy'; it is that the item had no handover when the owner moved, and the canary from A2 only covered config, not secrets. New actions: reassign A3 with a tracker link, and extend the canary to secrets rotation." },
      ],
    },
    {
      id: 'incident-comms',
      title: 'Writing during and after an incident: status updates and the executive summary',
      blocks: [
        { type: 'p', text: "During an incident, separate the working channel from the communication channel. Responders debug in an incident channel. The incident lead, or a communications lead they assign, writes updates, so the people fixing the problem are not answering questions. Every update follows the same template so readers learn where to look: current impact, what we know, what we are doing, and when the next update will arrive. Commit to a cadence, say every 30 minutes, and send an update on time even when it says 'no change', because silence makes people assume the worst and start pinging responders." },
        { type: 'p', text: "Write for the least technical reader. 'Some customers cannot complete card payments in the EU, about 30 percent of attempts failing' beats 'elevated 5xx on the payment gateway'. State facts and unknowns separately, and do not speculate about cause in a public update. If you do not know the cause, write 'under investigation'. Blaming a third party before there is evidence can be wrong and damaging. If an executive asks for an ETA you cannot support, say you cannot give one yet, say what you are doing to get one, and give the time of the next update; inventing 'within the hour' destroys trust when it is missed." },
        {
          type: 'code',
          lang: 'text',
          caption: 'A status update template and a filled example. The Next update line is a clock time, not a promise to update when we know more.',
          source: r`TEMPLATE
Status: <Investigating | Identified | Mitigating | Monitoring | Resolved>
Impact: <who cannot do what, with a rate or count>
What we know: <facts only, with times in UTC>
What we are doing: <current actions>
Cause: <Under investigation | confirmed cause>
Next update: <HH:MM UTC>

FILLED (14:20 UTC)
Status: Investigating payments degradation
Impact: About 30% of card payments from EU customers are failing;
        other regions are normal.
What we know: Errors began around 14:05 UTC. A deploy at 14:07 is
        being checked.
What we are doing: On-call is comparing the failing requests with the
        last config change.
Cause: Under investigation
Next update: 14:50 UTC

WEAK (do not send)
Status: Investigating payments degradation
Impact: Some EU card payments are failing
Cause: Almost certainly the vendor's fault, they have had issues before
Next update: when we know more`,
        },
        { type: 'p', text: "Keep a running timeline in the incident channel as you go; it costs ten seconds a line and saves hours when you write the postmortem. At resolution, send a clear all-clear with the impact window and a date for the postmortem. A scheduled postmortem date is a small promise that builds disproportionate trust." },
        { type: 'p', text: "Afterwards, an executive may want a one-pager and you have a fifteen-page postmortem. Lead with the answer. The first paragraph says what happened, who was affected, how long, what it cost, and the current state, so that someone who stops after four sentences is accurately informed. Then three short blocks: what we learned, in system terms and without jargon; what we are changing, the top three or four actions each with an owner and a date, since that is what an executive can hold people to; and what we need from them, such as capacity to prioritize a reliability project. If you need nothing, say so. Link to the full postmortem rather than summarizing all of it, and use concrete numbers: 'about 38 minutes of degraded checkout, roughly 4 percent of that day's orders'." },
        {
          type: 'code',
          lang: 'text',
          caption: 'An executive summary. Four sentences carry the outcome; the three blocks below it answer the three follow-up questions an executive will ask.',
          source: r`Subject: Checkout outage on 4 March: fixed, three changes under way

On 4 March checkout was degraded for 37 minutes (14:07 to 14:44 UTC).
About 4% of that day's orders failed and were retried by customers or
lost. The cause was a configuration change that set a connection pool
to zero and reached all regions at once. It is fixed and we have
rolled out two of the three protections below.

What we learned
- Config changes were not validated or canaried.
- Our alert took 22 minutes to page after errors began.

What we are changing (owner, date)
- Validate pool config in the pipeline (Dana, 15 Apr)
- Canary config changes to one region first (Lee, 30 Apr)
- Page on a 5-minute window (Priya, 10 Apr)

What we need from you
Nothing new. Two engineers are borrowed from the feature roadmap
for April; no scope change expected.

Full postmortem: <link>`,
        },
        { type: 'callout', tone: 'example', title: 'Worked example: checking the arithmetic in an impact statement', text: "The summary says 37 minutes and about 4 percent of orders. Before sending, verify. Duration: 14:44 - 14:07 = 37 minutes. Orders: if the day had 9,000 orders and 360 failed, then 360 / 9,000 = 0.04, or 4 percent. If you only know failed checkouts per minute, say 'roughly' and show the range rather than a single confident number. Executives forward these messages, so a wrong number gets quoted for months." },
      ],
    },
    {
      id: 'stories',
      title: 'Behavioral stories: situation, action, a measurable result, and a story bank',
      blocks: [
        { type: 'p', text: "Behavioral interviews, promotion packets and performance reviews all ask for the same artifact: a short, honest story about something you did. The common structure is situation, task, action, result, usually shortened to STAR. The mechanism behind it is the same one as everywhere else in this guide. The listener has limited attention, wants to know what you personally did and whether it mattered, and will remember a concrete number or a clear lesson far longer than a general claim." },
        { type: 'p', text: "Candidates fail in predictable places. They spend most of the time on the situation and rush the result. They say 'we' throughout, so the listener cannot tell what they did, or 'I' for everything, which overclaims and does not survive a follow-up question. The right use is 'we' for team context and outcomes and 'I' for your own decisions and actions, with specifics. And the result is vague: 'it worked out fine and everyone was happy' proves nothing. Quantify the effect (latency, incidents, time saved) and say what you learned." },
        {
          type: 'code',
          lang: 'text',
          caption: 'A weak and a strong version of the same conflict story (numbers are illustrative, not from a real project). The strong one adds the other person\'s concern, a specific action by the speaker, and a number plus a lesson.',
          source: r`WEAK
We disagreed about the caching layer. They wanted Redis and I wanted
in-memory. We talked for a while and eventually picked Redis. It
worked out fine and everyone was happy.

STRONG
Situation: on the search service we had to choose a cache before a
fixed launch date. A senior colleague wanted Redis; I wanted
in-process caching.
Task: I owned the latency target (p95 under 200 ms), so I needed a
choice we both trusted.
Action: I asked what they were worried about. It was cache coherence
across instances. I ran a two-day experiment with both options under
a replayed production load and wrote a one-page comparison with the
numbers. In-process was faster on one node but would have diverged
once we ran several.
Result: we chose Redis. Hit rate reached 92% and p95 dropped from
480 ms to 140 ms. I learned to find out what the other person is
protecting before defending my position.`,
        },
        { type: 'p', text: "You cannot predict the question, so do not memorize answers. Build a story bank of six to eight real experiences, each rich enough to bend to several questions, covering conflict, failure, ambiguity, a technical decision with trade-offs, something you owned end to end, and something you taught. A couple of spares help. For each, write notes in STAR shape: the context in two sentences, your specific actions, a result with a number if you have one, and the lesson. Tag which themes it can serve, since one project can answer a leadership question or a failure question depending on which part you emphasize. Then say each one out loud: a story that reads well often runs five minutes spoken, and about two is the target." },
        { type: 'p', text: "Keep the bank as data so you can check it mechanically. The script below loads a JSON file of stories and reports uncovered themes, results with no number, and stories with no lesson. It cannot judge quality, but it catches the three omissions that interviewers notice most." },
        {
          type: 'code',
          lang: 'python',
          caption: 'storycheck.py: a stdlib-only checker for a story bank stored as JSON. Exit code 1 when anything is missing, so it can run in a pre-commit hook for your notes repo.',
          source: r`#!/usr/bin/env python3
"""Check a story bank: theme coverage, a measurable result, and a lesson per story."""
import json
import re
import sys

THEMES = ["conflict", "failure", "ambiguity", "tradeoff", "ownership", "teaching"]

stories = json.load(open(sys.argv[1]))
problems = []
covered = {t for s in stories for t in s["themes"]}
for t in THEMES:
    if t not in covered:
        problems.append(f"no story covers theme: {t}")
for s in stories:
    if not re.search(r"\d", s["result"]):
        problems.append(f"{s['name']}: result has no number")
    if not s["lesson"].strip():
        problems.append(f"{s['name']}: no lesson")
print(f"{len(stories)} stories, {len(covered)}/{len(THEMES)} themes covered")
for p in problems:
    print("-", p)
sys.exit(1 if problems else 0)`,
        },
        {
          type: 'code',
          lang: 'json',
          caption: 'stories.json: a deliberately incomplete bank. One story has no lesson, two results have no number, and no story covers ownership.',
          source: r`[
  {"name": "payments cutover", "themes": ["conflict", "tradeoff"],
   "result": "Finished 2 days early; one regression at 5% traffic rolled back with no customer impact",
   "lesson": "Ask what the other person is protecting"},
  {"name": "locked migration", "themes": ["failure"],
   "result": "Production-sized migration check; no lock incidents since",
   "lesson": "Ask what it looks like at 100x the data"},
  {"name": "slow onboarding", "themes": ["ambiguity"],
   "result": "Median time to first deploy fell from 9 days to 3",
   "lesson": ""},
  {"name": "k8s deploy teaching", "themes": ["teaching"],
   "result": "Both shipped their own deploys",
   "lesson": "Start from the learner's confusion"}
]`,
        },
        {
          type: 'code',
          lang: 'text',
          caption: 'Real output of python3 storycheck.py stories.json. Fix the four lines and rerun until it prints no problems.',
          source: r`4 stories, 5/6 themes covered
- no story covers theme: ownership
- locked migration: result has no number
- slow onboarding: no lesson
- k8s deploy teaching: result has no number`,
        },
      ],
    },
    {
      id: 'lab-1-rewrite-a-design-doc',
      title: "Lab 1: Rewrite a weak design doc and lint it",
      blocks: [
        { type: 'callout', tone: 'practice', title: "Lab 1 at a glance", text: "About 25 minutes. Needs Python 3.12 (standard library only) and a terminal. Everything happens in a throwaway directory; nothing touches a real repository." },
        { type: 'p', text: "Goal: take a weak design doc, measure what is wrong with it using a small linter, rewrite it so the lint is clean, and then see the linter catch a regression. You will observe the linter list ten problems on the draft and none on the rewrite. This lab uses doclint.py, which the next two labs reuse." },
        {
          type: 'list',
          ordered: true,
          items: [
            "Make a scratch directory and cd into it: mkdir -p /tmp/writing-lab && cd /tmp/writing-lab.",
            "Save the linter below as doclint.py. It checks required headings per document kind, weasel words, over-long sentences, and a Decision needed line near the top of a design doc.",
            "Save the weak draft as design-before.md and run python3 doclint.py design design-before.md. Read each finding and find the matching text in the draft.",
            "Rewrite the draft as design-after.md using the second block: the summary leads with the decision, a date and numbers, and every required section exists.",
            "Run the linter on design-after.md and confirm it exits 0 with no problems.",
            "Break it on purpose: delete the Decision needed line from the rewrite and rerun the linter. Watch the error, then restore the line.",
            "Clean up: cd .. and remove the directory with rm -r /tmp/writing-lab.",
          ],
        },
        {
          type: 'code',
          lang: 'python',
          caption: "doclint.py: a stdlib-only linter. REQUIRED lists headings per kind; the rest are small checks you can extend. It exits 1 when it finds anything, so it works in CI.",
          source: r`#!/usr/bin/env python3
"""doclint: a small linter for design docs, ADRs and postmortems (stdlib only)."""
import re
import sys
from pathlib import Path

REQUIRED = {
    "design": ["Summary", "Goals", "Non-goals", "Proposal", "Alternatives considered", "Risks"],
    "adr": ["Context", "Decision", "Consequences"],
    "postmortem": ["Summary", "Impact", "Timeline", "Contributing factors", "Action items"],
}
WEASEL = ["very", "basically", "obviously", "simply", "just", "various", "quite", "etc"]
BLAME = ["careless", "carelessly", "negligent", "sloppy", "should have", "failed to", "human error"]
VAGUE_ACTION = ["be more careful", "improve", "ensure", "look into", "be vigilant"]
MAX_SENTENCE_WORDS = 30


def headings(lines):
    return {re.sub(r"^#+\s*", "", l).strip().lower() for l in lines if l.startswith("#")}


def lint(path, kind):
    lines = Path(path).read_text().splitlines()
    problems = []
    have = headings(lines)
    for want in REQUIRED[kind]:
        if not any(want.lower() in h for h in have):
            problems.append((0, f"missing section: {want}"))
    if kind == "design":
        top = " ".join(lines[:15]).lower()
        if "decision needed" not in top:
            problems.append((1, "no 'Decision needed' line in the first 15 lines"))
    if kind == "adr" and not any(l.lower().startswith("status:") for l in lines):
        problems.append((0, "no 'Status:' line"))
    for n, line in enumerate(lines, 1):
        low = line.lower()
        for w in WEASEL:
            if re.search(rf"\b{w}\b", low):
                problems.append((n, f"weasel word '{w}'"))
        if kind == "postmortem":
            for w in BLAME:
                if w in low:
                    problems.append((n, f"blame language '{w}'"))
            for w in VAGUE_ACTION:
                if low.lstrip("|- ").startswith(w):
                    problems.append((n, f"vague action item '{w}'"))
        for sentence in re.split(r"(?<=[.!])\s+", line):
            if len(sentence.split()) > MAX_SENTENCE_WORDS:
                problems.append((n, f"sentence has {len(sentence.split())} words (max {MAX_SENTENCE_WORDS})"))
    return problems


def main(argv):
    if len(argv) != 3 or argv[1] not in REQUIRED:
        print(f"usage: doclint.py {{{'|'.join(REQUIRED)}}} FILE", file=sys.stderr)
        return 2
    problems = lint(argv[2], argv[1])
    for n, msg in sorted(problems):
        print(f"{argv[2]}:{n}: {msg}")
    print(f"{len(problems)} problem(s)")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))`,
        },
        {
          type: 'code',
          lang: 'text',
          caption: "design-before.md: a first draft. One 59-word sentence, four weasel words, no goals, no non-goals, no risks, no ask.",
          source: r`# Job scheduler

We have been thinking about the scheduler situation for a while and basically the cron runner is very old and it keeps having various problems that obviously cause pain for the team, so after looking at what is available and talking to a few people we think that we should probably move to something better, which is described below.

## Background
The cron runner lives on one VM.

## Proposal
Adopt a self-hosted scheduler.

## Alternatives considered
Keep cron. Buy a managed service.`,
        },
        {
          type: 'code',
          lang: 'text',
          caption: "Real output of python3 doclint.py design design-before.md. Line 0 means the problem is about the whole file; the exit code is 1.",
          source: r`$ python3 doclint.py design design-before.md
design-before.md:0: missing section: Goals
design-before.md:0: missing section: Non-goals
design-before.md:0: missing section: Risks
design-before.md:0: missing section: Summary
design-before.md:1: no 'Decision needed' line in the first 15 lines
design-before.md:3: sentence has 59 words (max 30)
design-before.md:3: weasel word 'basically'
design-before.md:3: weasel word 'obviously'
design-before.md:3: weasel word 'various'
design-before.md:3: weasel word 'very'
10 problem(s)`,
        },
        {
          type: 'code',
          lang: 'text',
          caption: "design-after.md: the rewrite. The first three lines carry the decision, the date, the evidence and the trade-off; every required section is present.",
          source: r`# Replace the cron runner with Temporal-style job scheduling

## Summary
Decision needed from the platform leads by 2026-05-02: approve a self-hosted scheduler to replace the cron runner.
The cron runner missed 14 scheduled runs last quarter and has no alerting.
We run about 2M jobs a month, so a managed scheduler would cost more than self-hosting.

## Goals
- Zero silent misses: every missed run pages someone within 5 minutes.
- Per-job retry policy with backoff.

## Non-goals
- Multi-region failover. One region with fast recovery is enough for this iteration.

## Proposal
Run a three-node scheduler cluster. Migrate jobs team by team over six weeks.

## Alternatives considered
1. Keep cron: 14 missed runs last quarter, each rerun needs a manual SSH session.
2. Managed scheduler: no servers to run, but per-execution pricing at 2M runs a month.

## Risks
We take on upgrades and on-call for the cluster.`,
        },
        {
          type: 'code',
          lang: 'text',
          caption: "Real output on the rewrite, then on a copy with the Decision needed line removed (the break-it step). The linter catches the regression in the one line that matters most.",
          source: r`$ python3 doclint.py design design-after.md
0 problem(s)
$ grep -v 'Decision needed' design-after.md > design-broken.md
$ python3 doclint.py design design-broken.md
design-broken.md:1: no 'Decision needed' line in the first 15 lines
1 problem(s)`,
        },
        {
          type: 'code',
          lang: 'bash',
          caption: 'Optional: a git pre-commit hook that lints staged design docs and ADRs. Save as .git/hooks/pre-commit and chmod +x; it blocks the commit when the linter exits 1.',
          source: r`#!/bin/sh
# lint staged markdown under docs/design (kind: design) and docs/adr (kind: adr)
status=0
for f in $(git diff --cached --name-only --diff-filter=AM); do
  case "$f" in
    docs/design/*.md) kind=design ;;
    docs/adr/*.md)    kind=adr ;;
    *) continue ;;
  esac
  python3 tools/doclint.py "$kind" "$f" || status=1
done
exit $status`,
        },
        {
          type: 'code',
          lang: 'yaml',
          caption: 'Optional: the same lint in CI as a GitHub Actions workflow, so the check does not depend on each author installing a hook. Not run here; it needs a repository on GitHub.',
          source: r`name: doc-lint
on:
  pull_request:
    paths: ['docs/**/*.md']
jobs:
  lint:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with: { fetch-depth: 0 }
      - name: Lint changed design docs and ADRs
        run: |
          status=0
          for f in $(git diff --name-only --diff-filter=AM origin/$GITHUB_BASE_REF...HEAD -- docs/design docs/adr); do
            case "$f" in
              docs/design/*) kind=design ;;
              *) kind=adr ;;
            esac
            python3 tools/doclint.py "$kind" "$f" || status=1
          done
          exit $status`,
        },
        { type: 'callout', tone: 'example', title: "What a linter can and cannot do", text: "The linter passes the rewrite, but passing is not the same as good. It cannot tell whether the 14 missed runs figure is true or whether the non-goal is the right one. It only removes the cheap, mechanical problems so a human reviewer spends their attention on the argument. Treat a clean lint as a minimum, then run the thirty-second test with a real colleague. Not run: the cold-reader step, since it needs a person." },
      ],
    },
    {
      id: 'lab-2-write-and-supersede-an-adr',
      title: "Lab 2: Write an ADR and supersede it",
      blocks: [
        { type: 'callout', tone: 'practice', title: "Lab 2 at a glance", text: "About 25 minutes. Needs a POSIX shell, git is not required, and Python 3.12 for the linter from Lab 1. Work in a new throwaway directory; do not point these scripts at a real repository." },
        { type: 'p', text: "Goal: set up a docs/adr folder, create two numbered records with a script, supersede the first with the second, and add a check that fails when the supersede link is broken. You will observe the numbering, the status change that leaves the old text intact, and the check catching a dangling link." },
        {
          type: 'list',
          ordered: true,
          items: [
            "Make a directory and the ADR folder: mkdir -p /tmp/adr-lab/docs/adr && cd /tmp/adr-lab. Copy doclint.py from Lab 1 into it.",
            "Save new-adr.sh from the previous section here (the ADR section) and make it executable with chmod +x new-adr.sh. Save check-adrs.sh from the first block below and make it executable.",
            "Run ./new-adr.sh 'Publish order events through a transactional outbox' and then ./new-adr.sh 'Use change data capture for order events'. Confirm the files are numbered 0001 and 0002.",
            "Open the 0001 file and fill in Context, Decision and Consequences with the complete ADR from the ADR section. Include one cost you accept and a Revisit when line.",
            "Run python3 doclint.py adr on the 0001 file. Note that the untouched template also passes; the linter checks headings, not substance.",
            "Edit the Status line of the 0001 file to read Status: Superseded by ADR-0002 and leave every other line unchanged. Run ./check-adrs.sh and expect adr links ok.",
            "Break it on purpose: change the Status line to say Superseded by ADR-0009, a record that does not exist, and rerun ./check-adrs.sh. Read the failure, then fix the number back to 0002.",
            "Clean up: cd / && rm -r /tmp/adr-lab.",
          ],
        },
        {
          type: 'code',
          lang: 'bash',
          caption: "check-adrs.sh: for every record whose Status says Superseded by ADR-NNNN, confirm a file starting with that number exists. Exit 1 on a dangling link.",
          source: r`#!/bin/sh
# Fail if a superseded ADR points at a record that does not exist.
set -u
status=0
for f in docs/adr/*.md; do
  target=$(sed -n 's/^Status: Superseded by ADR-\([0-9]*\).*/\1/p' "$f")
  [ -z "$target" ] && continue
  if ! ls docs/adr/"$target"-*.md >/dev/null 2>&1; then
    echo "$f: superseded by ADR-$target, which does not exist"
    status=1
  fi
done
[ "$status" -eq 0 ] && echo "adr links ok"
exit $status`,
        },
        {
          type: 'code',
          lang: 'text',
          caption: "Real output of the full sequence in a fresh directory: create two records, check, mark 0001 superseded by a missing record (break it on purpose), check, then fix the link and check again.",
          source: r`$ ./new-adr.sh "Publish order events through a transactional outbox"
docs/adr/0001-publish-order-events-through-a-transactional-outbox.md
$ ./new-adr.sh "Use change data capture for order events"
docs/adr/0002-use-change-data-capture-for-order-events.md
$ ./check-adrs.sh
adr links ok

# edit 0001: Status: Superseded by ADR-0009
$ ./check-adrs.sh
docs/adr/0001-publish-order-events-through-a-transactional-outbox.md: superseded by ADR-0009, which does not exist

# edit 0001: Status: Superseded by ADR-0002
$ ./check-adrs.sh
adr links ok
$ python3 doclint.py adr docs/adr/0002-use-change-data-capture-for-order-events.md
0 problem(s)`,
        },
        { type: 'p', text: "The last line of that output is worth pausing on. The linter passes record 0002 even though you never filled in its template. Mechanical checks protect structure; the content check is a reviewer asking, for each record, what cost it accepts and when it should be revisited. Wire check-adrs.sh into CI so a broken supersede link fails the build, and put the review question in your pull request template." },
        { type: 'callout', tone: 'example', title: "Debug this: the numbering collision", text: "Two engineers branch from main on the same day and each runs new-adr.sh. Both get 0003 and merge conflicts appear only if the slugs match; with different slugs, two different files share a number and the check passes. Symptom: ls shows 0003-a.md and 0003-b.md. Cause: the number is allocated locally, not centrally. Fix: renumber the second record in its pull request after rebasing, which is a one-minute task because the number appears in the filename and the title only. Prevention: a CI step that fails on duplicate numbers, for example ls docs/adr | cut -c1-4 | sort | uniq -d. Not run: the two-branch collision itself, since it needs a second clone." },
      ],
    },
    {
      id: 'lab-3-clean-a-blameful-postmortem',
      title: "Lab 3: Clean a blameful postmortem and measure it",
      blocks: [
        { type: 'callout', tone: 'practice', title: "Lab 3 at a glance", text: "About 30 minutes. Needs Python 3.12 and doclint.py from Lab 1 plus timeline.py from the postmortems section. Throwaway directory only." },
        { type: 'p', text: "Goal: take a draft postmortem that blames a person and lists a reminder as an action, rewrite it in system terms, and compute the detection numbers from its timeline. You will observe the linter flag blame language and the vague action on the draft, a clean run on the rewrite, and timeline.py refuse an incomplete timeline." },
        {
          type: 'list',
          ordered: true,
          items: [
            "Make a directory: mkdir -p /tmp/pm-lab && cd /tmp/pm-lab. Copy doclint.py and timeline.py into it.",
            "Save the draft below as pm-before.md and run python3 doclint.py postmortem pm-before.md. Match each finding to a line.",
            "Rewrite the draft as pm-after.md using the second block: add Impact, rewrite the contributing factors as system facts, replace the reminder with a control that has an owner and a date, and put tagged events in the timeline.",
            "Run the linter on pm-after.md and expect 0 problems. Run python3 timeline.py pm-after.md and check the three numbers by hand: 14:31 minus 14:07, 14:38 minus 14:31, 14:44 minus 14:07.",
            "Break it on purpose: delete the line tagged [detect] from pm-after.md and rerun timeline.py. Read the message, restore the line, and rerun.",
            "Reread the Contributing factors section aloud as if you were the on-call engineer named in the incident. If any sentence would make you defensive, rewrite it as a fact about the system.",
            "Clean up: cd / && rm -r /tmp/pm-lab.",
          ],
        },
        {
          type: 'code',
          lang: 'text',
          caption: "pm-before.md: a draft with a named person, a judgment word, a thin timeline with no tags, no Impact section and a reminder as the only action.",
          source: r`# Checkout outage 2026-03-04

## Summary
Checkout was down.

## Timeline
14:07 Config deployed. 14:31 Pager.

## Contributing factors
- Priya carelessly skipped the staging check.
- The pool alert fired 22 minutes late.

## Action items
| Action | Owner | Due |
|---|---|---|
| Be more careful with config changes | Team | ASAP |`,
        },
        {
          type: 'code',
          lang: 'text',
          caption: "Real output of python3 doclint.py postmortem pm-before.md. The reminder is flagged on line 16 and the blame wording on line 10 (twice, because carelessly contains careless).",
          source: r`$ python3 doclint.py postmortem pm-before.md
pm-before.md:0: missing section: Impact
pm-before.md:10: blame language 'careless'
pm-before.md:10: blame language 'carelessly'
pm-before.md:16: vague action item 'be more careful'
4 problem(s)`,
        },
        {
          type: 'code',
          lang: 'text',
          caption: "pm-after.md: the rewrite. Facts replace judgment, the timeline carries tags the script can read, and each action has an owner and a date.",
          source: r`# Checkout outage 2026-03-04

## Summary
Checkout was degraded for 37 minutes (14:07 to 14:44 UTC) after a config change set a connection pool to zero.

## Impact
About 4% of that day's orders failed.

## Timeline
14:07 UTC [start] Config change deployed to all regions
14:09 UTC Checkout error rate crosses 5%
14:31 UTC [detect] Pager fires on checkout error ratio
14:38 UTC [mitigate] On-call rolls back the config
14:44 UTC [recover] Error rate back to baseline

## Contributing factors
- The staging check is optional and the deploy pipeline does not enforce it.
- The pool alert uses a 20 minute window, so it fired 22 minutes after the error rate crossed 5 percent.

## Action items
| Action | Owner | Due |
|---|---|---|
| Require a passing staging run before config deploys | @sam | 2026-04-22 |
| Lower pool-exhaustion alert window from 20 to 5 minutes | @priya | 2026-04-10 |`,
        },
        {
          type: 'code',
          lang: 'text',
          caption: "Real output on the rewrite, then the deliberate break: with the [detect] tag removed, timeline.py refuses to guess.",
          source: r`$ python3 doclint.py postmortem pm-after.md
0 problem(s)
$ python3 timeline.py pm-after.md
time to detect:   24 min
time to mitigate: 7 min (from detection)
time to recover:  37 min (from start)
$ grep -v '\[detect\]' pm-after.md > pm-nodetect.md
$ python3 timeline.py pm-nodetect.md
timeline is missing tagged events: detect`,
        },
        { type: 'callout', tone: 'example', title: "What went wrong in the draft, and why the fix is in the system", text: "Walk from symptom to cause to fix. Symptom: the draft names Priya and says she carelessly skipped staging. Cause of the sentence: the author was answering who instead of what let it happen. The fact underneath is that the staging check is optional and unenforced. Fix: replace the sentence with that fact and add the action Require a passing staging run before config deploys, owner @sam, due 2026-04-22. Prevention: put a blame-language check, like the one in doclint.py, in the postmortem template's review checklist. Limit: the linter only knows a short word list, so a human reader still has to catch sentences like Priya ignored the warning." },
      ],
    },
    {
      id: 'field-troubleshooting',
      title: 'Field troubleshooting: when the writing does not do its job',
      blocks: [
        { type: 'p', text: "Documents fail in observable ways, and you can debug them the way you debug a service: find the symptom, take three quick measurements, name the cause, fix it and add a guard. These four scenarios are the ones that recur. The commands are ordinary git, grep and awk against a docs repository. Outputs below are shaped like what you would see; they are illustrative, not captured from a real repository." },
        { type: 'callout', tone: 'example', title: 'Scenario 1: the design doc has been out a week and nobody has commented', text: "Symptom: zero comments, no decision. First three checks: who was asked, how long the doc is, and what the first screen says. Silence usually means one of three causes: the doc is too long (over about six pages for a team-level proposal), the ask is not on the first screen, or the reviewers were not named, so everyone assumed someone else would read it. Fix: add Decider and Decision needed by to the header, name two reviewers, send each a direct message with the one-sentence summary, and offer a fifteen-minute walkthrough. Prevention: the doclint design check for a Decision needed line in the first 15 lines." },
        {
          type: 'code',
          lang: 'bash',
          caption: 'The three checks for Scenario 1. Illustrative output below the commands: a long doc with no ask near the top is the usual finding.',
          source: r`wc -w docs/design/scheduler.md                       # 1. how long is it
python3 doclint.py design docs/design/scheduler.md   # 2. is the ask on the first screen
grep -nE 'Decider|Reviewers|Decision needed' docs/design/scheduler.md   # 3. who must act

# you should see something like:
# 5210 docs/design/scheduler.md
# docs/design/scheduler.md:1: no 'Decision needed' line in the first 15 lines
# (no matches from grep: no decider, no reviewers, no date)`,
        },
        { type: 'callout', tone: 'example', title: 'Scenario 2: forty comments, three senior people disagreeing, no end in sight', text: "Symptom: a thread going past three rounds between two reviewers. First three checks: classify the comments (question, objection, preference), find what each person is optimizing, and check whether a decider and date exist. Cause: usually two reasonable constraints in conflict, such as operational simplicity against flexibility, with nobody authorized to pick. Fix: write the trade-off into the doc as a short section, state which constraint you think wins and why in terms of the stated goals, take the two people on a thirty-minute call, and write the outcome back. Record the loser's objection in the doc, as in the decision log earlier. Prevention: name the decider before circulating." },
        { type: 'callout', tone: 'example', title: 'Scenario 3: the postmortem was returned as blaming, and last quarter\'s action items are still open', text: "Symptom: leadership says the draft reads as blame, and the same failure recurred. First three checks: lint the draft for blame wording, list overdue actions by owner, and compare the two incidents' contributing factors. Cause: judgment words and named individuals in factors, and actions that are reminders or have no tracker link. Fix: rewrite factors as system facts, replace reminders with controls, assign single owners, and add a section on why the earlier actions did not prevent the repeat. Prevention: review open actions in an existing weekly meeting and report completion rate." },
        {
          type: 'code',
          lang: 'bash',
          caption: 'The three checks for Scenario 3. The awk line lists actions whose due date has passed and which are not marked done; the date is hard-coded for the example and the output is illustrative.',
          source: r`python3 doclint.py postmortem postmortems/2026-06-checkout.md
grep -n 'status:' postmortems/2026-03-checkout/actions.yaml | grep -v declined
awk '/due:/ { due=$2 } /owner:/ { owner=$2 } /status:/ { st=$2 }
     /success_check:/ { if (due < "2026-06-01" && st != "done") print owner, due }' \
    postmortems/2026-03-checkout/actions.yaml

# you should see something like:
# postmortems/2026-06-checkout.md:14: blame language 'should have'
# postmortems/2026-06-checkout.md:27: vague action item 'ensure'
# priya 2026-04-10`,
        },
        { type: 'callout', tone: 'example', title: 'Scenario 4: the ADR folder exists but nobody has added a record in months', text: "Symptom: docs/adr has nine records and the team made dozens of decisions since. First three checks: when the last record was added, how many pull requests mention a decision with no record, and whether starting one is hard. Cause: friction, or nobody knowing when an ADR is expected. Fix: add new-adr.sh to the repository, add an ADR line to the pull request template, and agree a rule such as any change that adds a dependency, changes a data store or changes a public contract gets a record. Prevention: ask in review, 'where is the ADR for this', and thank people who write one." },
        {
          type: 'code',
          lang: 'bash',
          caption: 'The three checks for Scenario 4. The first shows recency, the second counts dependency changes since the last record, the third checks that the helper exists. Output is illustrative.',
          source: r`git log -1 --format='%ad' --date=short -- docs/adr
git log --since=2026-03-01 --oneline -- package.json requirements.txt | wc -l
ls new-adr.sh check-adrs.sh 2>&1 | head -2

# you should see something like:
# 2026-02-11
# 14
# ls: new-adr.sh: No such file or directory`,
        },
      ],
    },
  ],
  sources: [
    { title: 'Postmortem Culture: Learning from Failure (Google SRE Book)', url: 'https://sre.google/sre-book/postmortem-culture/', note: 'Source for the postmortem contents, the list of triggers, the blameless principle and the review practice described in the postmortem sections.' },
    { title: 'Documenting Architecture Decisions (Michael Nygard)', url: 'https://cognitect.com/blog/2011/11/15/documenting-architecture-decisions', note: 'Origin of the Title, Context, Decision, Status, Consequences ADR shape, the superseded status and the one-to-two-page length guidance.' },
    { title: 'Design Docs at Google (Malte Ubl)', url: 'https://www.industrialempathy.com/posts/design-docs-at-google/', note: 'Sections of a design doc, the definition of non-goals, alternatives considered, length guidance and when not to write one.' },
    { title: 'Conventional Comments', url: 'https://conventionalcomments.org/', note: 'Defines the label and decoration format used in the review comment examples: label (decorations): subject.' },
    { title: 'Rust RFC template', url: 'https://github.com/rust-lang/rfcs/blob/master/0000-template.md', note: 'Section list of a real, long-running RFC process: Summary, Motivation, Drawbacks, Rationale and alternatives, Prior art, Unresolved questions.' },
    { title: 'Provenance of code and output', note: 'The doclint.py and timeline.py scripts and the sample documents in the labs were run with Python 3.12 stdlib only; the pasted output is the real output of those exact files. The status-update and executive-summary templates are original and not drawn from a named company process.' },
  ],
}
