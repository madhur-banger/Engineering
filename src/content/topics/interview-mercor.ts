import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'interview-mercor',
  number: 81,
  title: 'Interview: Mercor',
  tier: 'Interview',
  emoji: '🧰',
  blurb: 'Every question, follow-up and follow-up on the follow-up about restoring legacy libraries and grading frontier models.',
  chains: [
    {
      id: 'imc-explain-project',
      title: 'Explain it end to end: from a broken repo to a graded model patch',
      level: 'core',
      setup: 'The classic "walk me through the project". The Mercor work is a two-phase pipeline: restore a legacy repo into a reproducible Docker baseline, then use that baseline to grade model patches. You must teach it to someone who has never seen it, without naming the lab, repos or models.',
      steps: [
        {
          id: 'imc-explain-project-1',
          kind: 'open',
          interviewer: 'Explain the project to me end to end: what it did, the stages, and how one repository flowed through it.',
          modelAnswer:
            "It was a contract on a frontier AI lab project, in two phases. First I restored old scientific Python libraries to a testable state: fix a repo at one commit, run its tests as they are, date the code from the commit and CI files, pin the Python and library versions of that era, and fix the first error, rerun, repeat. Then I froze the versions, built a Docker image and rebuilt it with no cache to prove it reproduces, and wrote up what still failed as known issues. Second phase: each model got the same task, each patch ran in a fresh container, and I scored it on a rubric with written justifications.",
          keyPoints: [
            'Two phases: restore a baseline, then grade patches against it',
            'Stages: fixed commit, run as-is, date it, pin the era, iterate, freeze, Docker, clean rebuild, known issues',
            'Phase 2: same start for every model, fresh container per patch, target test plus full suite, rubric plus justification',
            'No lab, repo or model names; numbers 5-10 libraries, 30-40% to 95%+, 3-4 models only as defined ranges',
            '[confirm: whether the phases were sequential and how tasks were assigned to you]',
          ],
          code: {
            lang: 'text',
            source: 'PHASE 1 (per repo)\n 1. fix commit; run suite as-is; save log\n 2. date the code (commit date, CI/setup files)\n 3. pick Python + library pins for the era\n 4. fix first error -> rerun -> repeat\n 5. triage leftovers: environment / inherent / flaky\n 6. freeze versions; write Dockerfile\n 7. docker build --no-cache; compare passing/failing test ids\n 8. write known-issues list\nPHASE 2 (per task, per model)\n 1. confirm baseline in container\n 2. apply patch in a fresh container\n 3. run target test + full suite\n 4. score rubric dimensions; write justification with evidence',
            caption: 'The two-phase workflow, paraphrased from tasks/mercor-source.md (Phase 1 steps 1-11, Phase 2 steps 1-9, condensed).',
          },
          extra: 'Your source file defines both workflows in detail: Phase 1 has eleven steps (select repo and commit through document), Phase 2 has nine (understand the task through flag task issues). This chain compresses them. If the interviewer wants only one phase, take the one closer to the job: environment work for infrastructure roles, evaluation for ML-adjacent roles.',
          pushbacks: [
            {
              challenge: 'That was a lot of stages. What was the single most important one?',
              answer: "The clean rebuild with comparison of passing and failing test ids. Everything else produces an environment; that step proves it's reproducible. Without it I'd have a pass rate I couldn't stand behind.",
            },
            {
              challenge: 'It sounds tidy. Real projects are messier than that.',
              answer: "They are, and so was this. The sequence is the idealised loop; in practice I looped between pinning and triage many times, and some repos never reached the top of the range. I describe the shape, and I'll tell you where it broke if you ask.",
            },
          ],
        },
        {
          id: 'imc-explain-project-2',
          kind: 'open',
          bridge: 'Next question: Trace one repository through it in detail, from the first failing run to a graded patch.',
          interviewer: 'Take one library and trace it in detail, from the first run to a graded patch.',
          modelAnswer:
            "Take a NumPy-era library with a Cython extension, as a type of repo. First run, everything fails at import: numpy has no attribute int. So the code predates NumPy 1.24, and I pin NumPy below that with a Python of the same era. Then the extension won't build, so I find the Cython version in the CI config, pin it and rebuild in place. Then some tests fail on pytest changes, so I pin pytest. What's left, network tests and tiny numeric differences, becomes known issues with evidence. Then freeze, clean rebuild, compare test ids. Phase two grades patches against that.",
          keyPoints: [
            'Real error order from your notes: np.int alias, then Cython build, then pytest, then residuals',
            'Each fix reveals the next layer; record each pin and why',
            'Residuals: network (evidence: connection error), numeric (size of difference versus tolerance)',
            'Say "a type of repo" not a name; you cannot name the repositories',
            '[confirm: whether this exact sequence matches a real repo you restored; swap the order to match your memory]',
          ],
          code: {
            lang: 'text',
            source: 'run 1: AttributeError: module \'numpy\' has no attribute \'int\'   -> pin numpy<1.24 + era Python\nrun 2: Cython build error on .pyx                              -> pin Cython (0.29 line), rebuild in place\nrun 3: pytest errors (warns(None), setup())                    -> pin pytest<8 from CI config\nrun 4: remaining: network tests, numeric drift (illustrative)       -> known issues with evidence\nfreeze -> docker build --no-cache -> compare test ids\nphase 2: patch -> fresh container -> target test + full suite -> rubric + justification',
            caption: 'Illustrative trace for a typical NumPy-era Cython library; the error sequence mirrors your drafted answers, not a specific repo.',
          },
          extra: 'Walk the order that your own drafted answers use: alias error, Cython build, pytest, BLAS, then known issues. Adding invented detail (versions, durations, the number of rebuilds) is the risk here; keep it as a type and let the interviewer ask for specifics you can honestly give.',
          pushbacks: [
            {
              challenge: 'You described a very smooth path. How many attempts did it really take?',
              answer: "I won't give you a count I didn't record. It took several rebuilds, and the order of errors is what I'm describing, not the number. If I did it again I'd log each attempt so I could answer that exactly.",
            },
            {
              challenge: 'Which of those layers would have been hardest to find without the CI config?',
              answer: "The Cython version, because the error points at generated C and says nothing about which Cython the authors used. Without the config I'd be bisecting versions against the commit date, which works but takes many more builds.",
            },
          ],
        },
        {
          id: 'imc-explain-project-3',
          kind: 'open',
          bridge: 'Okay, and underneath that: What is stored where, and what happens when something fails or is rerun?',
          interviewer: 'What is durable and what is not? If a build or a scoring run fails halfway, what is lost?',
          modelAnswer:
            "Durable: the Dockerfile and lock file, the built image, the known-issues list, the baseline test ids, and the scores with their justifications. Nothing important lives only in memory, because every run starts from the image. If a build fails halfway I fix the pin and rebuild, and cached layers are reused. If a patch evaluation fails halfway I throw that container away and rerun from the baseline. The weak point is that my notes were hand-kept, so I would put them in a structured file beside the image.",
          keyPoints: [
            'Durable: image or Dockerfile, lock file, known-issues list, baseline test ids, scores and justifications',
            'Containers are disposable; reruns start from the baseline',
            'Docker layer cache helps iteration; --no-cache is the final proof',
            'Honest limit: records were hand-kept [confirm: where and in what format your notes lived]',
          ],
          extra: 'This is a hand-driven workflow, so durability meant files and images, not a database or queue. Do not describe an orchestration system that did not exist. If asked about the platform tooling, say what you used and that the details are confidential or outside what you know.',
          pushbacks: [
            {
              challenge: 'So if your laptop died, the project state would be gone?',
              answer: "Whatever lived only on my machine, yes. The deliverables went to the project, so those survived, but I'd say plainly that my working notes were a single point of failure. Version-controlling the notes and image recipes would have been the obvious fix.",
            },
          ],
        },
        {
          id: 'imc-explain-project-4',
          kind: 'mcq',
          bridge: 'A check on the order of the stages.',
          interviewer: 'Which sequence matches the restoration workflow?',
          options: [
            { text: 'Build the Docker image, pin the versions, run the suite once, document, then date the code', why: 'Wrong order: you cannot choose pins before dating the code, and Docker comes after the environment is stable.' },
            { text: 'Patch the library code, then pin versions, then run the suite', why: 'The baseline must not edit the repo; patching first defeats the purpose.' },
            { text: 'Fix the commit, run as-is, date the code, pin the era, iterate on the first error, freeze, Dockerize, clean rebuild, document known issues', why: 'Correct. This follows the Phase 1 workflow in your notes: fix the commit, run, date, pin, iterate, freeze, Docker, verify clean, document.' },
            { text: 'Run models first, then restore the environment', why: 'The baseline has to be stable before any model runs, or the results are meaningless.' },
          ],
          answerIndex: 2,
        },
        {
          id: 'imc-explain-project-5',
          kind: 'open',
          bridge: 'Last one, the hard version: Draw the whole thing as a pipeline. What is the weakest part, and how would you scale it?',
          interviewer: 'Draw the pipeline for me. What is the weakest link, and how would you scale it to a thousand repositories?',
          modelAnswer:
            "The pipeline is repo and commit, then triage, then era pins, then a Docker image, then the clean-build check, and out come the baseline and the known-issues list. Phase two runs each model's patch in a fresh container against it and produces scores with justifications. The weakest link is the era dating and triage, because that was my judgement and some causes I could only infer. To scale, I'd automate the loop around the test run as the verifier, validate it against a hand-restored gold set, and keep provenance for every pin. That is what I'd build, not what I built.",
          keyPoints: [
            'Weakest link: judgement-based era dating and triage, partly inferred causes',
            'Scale: automate the loop around a verifier (the test run), keep provenance',
            'Validate against a hand-restored gold set; sample for human audit',
            'Say plainly it is a proposal, not what existed on the project',
          ],
          code: {
            lang: 'text',
            source: 'repo@commit -> [triage + era pins] -> Docker image -> clean rebuild check -> baseline + known issues\n                                                         |\ntask + model patch -> fresh container ---------------> tests -> rubric scores + justification',
            caption: 'Illustrative architecture sketch of the two phases, using the stage names from your workflow notes.',
          },
          extra: 'A fair way to name weaknesses: hand-driven, judgement-based, partly inferred, small sample on the evaluation side. These match the limits in your "what would you do differently" chain, so the story stays consistent across the interview.',
          pushbacks: [
            {
              challenge: 'If the weakest part is you, why should I believe the baselines?',
              answer: "Because the checks don't rely on trusting me: a clean rebuild, matching test ids, and evidence on every known issue. A reviewer can rerun those. What they can't re-derive is why I chose a version set, and I record that.",
            },
            {
              challenge: 'A thousand repos is fantasy. What would you do with ten more?',
              answer: "Script the triage first, so failures group by their first traceback line, and keep a structured provenance file per repo. With ten more I'd learn which errors repeat, and that tells me what to automate before building anything bigger.",
            },
          ],
        },
      ],
      takeaway: 'Teach it as two phases around one verifier: the test suite. Restore and prove a baseline, then grade patches against it, and name the weakest link yourself.',
    },
    {
      id: 'imc-title',
      title: 'The title: "Software Engineer" versus an AI training contractor',
      level: 'warmup',
      setup: 'Your resume says "Software Engineer, Mercor". Your own source notes call the role "AI Training & Evaluation Contractor" on a frontier lab project. A sharp interviewer will notice the gap, or the reference check will. Settle the wording before you walk in.',
      steps: [
        {
          id: 'imc-title-1',
          kind: 'open',
          interviewer: 'I see "Software Engineer" at Mercor. What was the actual role and who was your employer?',
          modelAnswer:
            "The work was software engineering on legacy Python libraries, but the formal arrangement was a contract through Mercor, a platform that places people on AI lab projects. So my title on the platform was closer to AI training and evaluation contractor. I put Software Engineer on the resume because that describes the work, restoring environments, debugging build and test failures, and writing up results. I'm happy to be precise: it was a contract, not a staff role.",
          keyPoints: [
            'Lead with the true arrangement: contractor engaged through Mercor, not a staff engineer',
            'Software Engineer describes the work, not the contract type; say that out loud before they ask',
            'Safest fix: change the resume line to "AI Training & Evaluation Contractor (Software Engineering), Mercor" or add "(contract)"',
            '[confirm: your exact title on the Mercor platform, and whether Mercor or the lab was the party that paid you]',
          ],
          extra: "Platforms like Mercor classify engagements as contracts, so a background check or a platform record will show the contract label. The exposure is not the work, it is the mismatch between a staff-sounding title and a contract record. A heading that carries both the platform label and the engineering focus survives every check. Your own source file titles the entry 'AI Training & Evaluation Contractor, Mercor (frontier AI lab project)'.",
          pushbacks: [{"challenge": "That still sounds like you dressed up a gig as a job.", "answer": "Right, it was a contract, and I'm not claiming employment, and the resume will say contract. The part I'd defend is the content: I was debugging build and test failures and writing up evidence, which is engineering work."}],
        },
        {
          id: 'imc-title-2',
          kind: 'open',
          bridge: 'So: Is "Software Engineer" not a bit generous for contract work?',
          interviewer: 'Is "Software Engineer" not a bit generous for what was essentially annotation or data work?',
          modelAnswer:
            "It wasn't annotation in the sense of labelling. I was reading tracebacks, dating codebases, choosing interpreter and library versions, building Docker images and root-causing failures. That is engineering. The second half, scoring model patches against a rubric, is evaluation work, and I describe it that way. If you'd prefer I'd say the title was a contract label and the work was mixed: part engineering, part evaluation. I'd rather you hear that from me.",
          keyPoints: [
            'Split the job honestly: environment engineering plus evaluation judgement',
            'Do not argue about the word; offer the precise label and move on',
            'Keep the tone calm: naming the gap yourself is the credibility move',
            '[confirm: how much of your time was restoration versus scoring]',
          ],
          extra: "A good split to say out loud: restoration was engineering (tracebacks, toolchains, Docker), evaluation was judgement work (rubric scoring with evidence). Interviewers respond well when you describe the proportion honestly, so decide your real split beforehand.",
          pushbacks: [{"challenge": "If half of it was grading, why is the first bullet about libraries?", "answer": "Half of it was, and the order follows the work order, but I agree the resume undersells the evaluation. For a role closer to ML evaluation I'd lead with the scoring."}],
        },
        {
          id: 'imc-title-3',
          kind: 'open',
          bridge: 'Push on that: Who did you report to, and who reviewed your work?',
          interviewer: 'Who reviewed your work, and who could I call to confirm what you did there?',
          modelAnswer:
            "Let me say only what I know. My work was reviewed through the project's process, and I can confirm my dates and the type of work through Mercor. I'll check which contact I'm allowed to give you, since the project itself was confidential.",
          keyPoints: [
            'Do not invent a manager name or a team size',
            'Offer verification through the platform, not through the client lab',
            '[confirm: who actually reviewed your work, whether Mercor can verify the engagement, and whether your contract allows naming a contact]',
            'Check the NDA before offering any reference',
          ],
          pushbacks: [{"challenge": "Everyone has a reference. If you cannot name one, that is a red flag.", "answer": "You're right that I can't hand you a manager's name today, and that weakens the claim. I'll ask what the platform can confirm and send it within a day. Until then, treat the dates and the work as my statement, not as verified."}],
        },
        {
          id: 'imc-title-5',
          kind: 'open',
          bridge: 'Last one on this: if the reference check says contractor, what do you say?',
          interviewer: 'Suppose the background check comes back with "contractor" and not "Software Engineer". How do we reconcile that?',
          modelAnswer:
            "We reconcile it by what I've said today: it was a contract, and the title on my resume described the work. I should have written the contract label next to it, and I'll correct the resume. Nothing about the work changes, and I'm not claiming employment I didn't have.",
          keyPoints: [
            'Own it, fix the resume, do not get defensive',
            'Never say "employee" or "full-time"',
            'A mismatch you explained first is a non-event; one they discover is a trust problem',
            '[confirm: whether the resume was already updated before you interview]',
          ],
          extra: "If you update the resume, change both the heading and the first bullet's framing. A resume that says contractor in the heading but 'joined the team' in a bullet re-creates the problem.",
          pushbacks: [{"challenge": "That is a misrepresentation, strictly speaking.", "answer": "The heading overstated it, and I'm correcting it. I never claimed to be on staff in conversation, but the document is what gets read, so the document gets fixed."}],
        },
      ],
      takeaway: 'Say "contract" before they ask. The work was engineering; the arrangement was a contract. Change the resume heading to match the platform title.',
    },
    {
      id: 'imc-role-day-to-day',
      title: 'What the job was, day to day',
      level: 'warmup',
      setup: 'A recruiter or hiring manager wants a plain description before any technical depth.',
      steps: [
        {
          id: 'imc-role-day-to-day-1',
          kind: 'open',
          interviewer: 'In two sentences, what did you do at Mercor?',
          modelAnswer:
            "I worked on a project for a frontier AI lab in two phases. First I took older open-source scientific Python libraries that no longer passed their own tests on modern tooling and restored each to a testable state, reproducible in Docker. Then I used those environments to evaluate three or four frontier language models on coding tasks, scoring their patches against a written rubric with a justification for every score.",
          keyPoints: [
            'Two phases: environment restoration, then model evaluation',
            'Say "a frontier AI lab project" and stop; do not name the lab',
            'Numbers from the resume are 5 to 10 libraries and 3 to 4 models; keep them as ranges',
            '[confirm: whether the phases were sequential or overlapped]',
          ],
          extra: "Two-phase framing is the safest because it matches both your resume bullets and your source notes: Phase 1 environment restoration (workflow in the notes, steps 1 to 11) and Phase 2 model evaluation (steps 1 to 9).",
        },
        {
          id: 'imc-role-day-to-day-2',
          kind: 'open',
          bridge: 'Say more: What did a normal day look like?',
          interviewer: 'Walk me through a typical working day.',
          modelAnswer:
            "In restoration, I'd pick up a repo at a fixed commit, run its suite, read the first traceback, work out which era of Python and libraries the code came from, adjust the environment, rerun and repeat. At the end of a session I'd record what I'd pinned and why. In evaluation, I'd take a task, confirm the baseline in the container, apply each model's patch in a fresh container, run the tests, then write the rubric scores with the evidence.",
          keyPoints: [
            'Restoration loop: run, read first error, pin, rerun',
            'Evaluation loop: baseline, fresh container per patch, tests, score with evidence',
            '[confirm: hours per week, whether the work was self-paced, and any tooling the platform imposed]',
            'Do not give hours or a headcount you cannot support',
          ],
          pushbacks: [{"challenge": "That sounds very process-heavy. Where was the engineering judgement?", "answer": "In the dating and the diagnosis. Choosing which Python and library versions fit a codebase, and deciding whether a failure was environmental, inherent or flaky, were judgement calls I had to defend with evidence, not steps I could follow mechanically."}],
        },
        {
          id: 'imc-role-day-to-day-3',
          kind: 'open',
          bridge: 'Go one level down: Was it code you wrote, or mostly configuration?',
          interviewer: 'How much of that was writing code versus configuration and investigation?',
          modelAnswer:
            "Mostly investigation and configuration. The deliverable was an environment, not new library code. I wrote Dockerfiles, pin files and written notes, and I read a lot of test logs and tracebacks. I deliberately did not change the repositories' own code, because the point was a faithful baseline. The engineering was in diagnosing why old code and new tooling disagreed.",
          keyPoints: [
            'Honest: environments and diagnosis, not feature code',
            'No library code edits for the baseline [confirm: that you made none, or name the exception]',
            'Do not claim scripts: your sources describe logs, tracebacks and notes. [confirm: whether you wrote any helper scripts before mentioning them]',
          ],
          code: {"lang": "bash", "source": "docker build --no-cache -t legacy-lib-baseline .\ndocker run --rm legacy-lib-baseline pytest -q -rfE 2>&1 | tee run.log\ngrep -E '^(FAILED|ERROR)' run.log | sort > failing-ids.txt", "caption": "Illustrative: the three commands behind a baseline run. Not taken from the project."},
          extra: "Your source says the project goal was a faithful baseline, so editing library code would have defeated it. If you did write helper scripts, say so concretely; if you only used shell and pytest, say that. Do not inflate tooling.",
          pushbacks: [{"challenge": "So you wrote almost no code. Why is this engineering?", "answer": "Right, there was no feature code and I won't dress it up. I wrote Dockerfiles, pin lists and notes. If you need evidence that I write production code, that's the other projects on my resume, not this one."}],
        },
        {
          id: 'imc-role-day-to-day-5',
          kind: 'open',
          bridge: 'A different angle: Looking back, would you call that software engineering at all?',
          interviewer: 'Honestly, do you think this was software engineering or just fiddling with versions?',
          modelAnswer:
            "It's a narrow slice of engineering, and I won't pretend it was building a product. But it required real debugging: reading tracebacks across build tools, interpreters and compiled extensions, forming hypotheses, and proving them with a rebuild. It also taught me what reproducibility actually takes. I'd call it environment and test infrastructure work, and it's the reason I care about pinning and clean builds.",
          keyPoints: [
            'Concede the narrowness; claim the debugging and reproducibility skills',
            'Tie to a transferable skill: reproducible builds, CI hygiene',
            'Avoid defensive language',
          ],
          pushbacks: [{"challenge": "Honestly this sounds like a lot of reading error messages.", "answer": "It is, and that's most of debugging. The skill is reading the first error correctly, forming a hypothesis about the era mismatch and proving it with a rebuild, rather than trying random fixes."}],
        },
      ],
      takeaway: 'Describe two phases, name the deliverables (environments, notes, scores) and be honest that the repo code was not edited.',
    },
    {
      id: 'imc-dates-overlap',
      title: 'Dates: Apr to Aug 2025, and what came next',
      level: 'warmup',
      setup: 'The resume shows Mercor Apr to Aug 2025 and UnternehmerTUM Sept to Nov 2025. Your source notes only say "2025".',
      steps: [
        {
          id: 'imc-dates-overlap-1',
          kind: 'open',
          interviewer: 'How long were you at Mercor, and was it continuous?',
          modelAnswer:
            "The resume says April to August 2025. It was contract work, so I'd describe it as an engagement of about those months rather than a continuous full-time stretch. I can walk you through the work in either phase.",
          keyPoints: [
            'Resume gives Apr to Aug 2025; the source notes only say 2025',
            '[confirm: exact start and end dates, whether the work was continuous, full-time or part-time]',
            'Never state hours per week unless you know them',
          ],
          extra: "The resume says Apr to Aug 2025 for Mercor, Sept to Nov 2025 for UnternehmerTUM, and a degree running to 2026. Your source file only says '2025'. Check the real contract dates; a gap or an overlap that you explain first is harmless.",
          pushbacks: [{"challenge": "Your notes say 2025 with no months. Which is it?", "answer": "The resume has April to August 2025 and I'll stand by that. If the platform record differs by a few weeks, the platform record is correct, and I'd rather correct it than defend a rounded date."}],
        },
        {
          id: 'imc-dates-overlap-2',
          kind: 'open',
          bridge: 'Let me test that: Did you finish your degree during that time?',
          interviewer: 'Your degree runs to 2026. How did the contract fit alongside your studies?',
          modelAnswer:
            "The degree runs 2022 to 2026, so the Mercor contract fell in my final year. It was remote work. What I can speak to in detail is the work itself, from restoring the environments to scoring the model patches.",
          keyPoints: [
            'Resume: Bennett University B.Tech 2022 to 2026',
            '[confirm: whether you were still enrolled, on break, or on a semester of internship; do not guess]',
            'Do not imply you were full-time at both',
          ],
          pushbacks: [{"challenge": "Were you studying full-time while doing this? That seems like a lot.", "answer": "I'm giving you the facts, not an impression: the contract fell in my final year, and I'm able to describe the work in depth because I did it. I'd rather not claim hours I can't back up."}],
        },
        {
          id: 'imc-dates-overlap-4',
          kind: 'open',
          bridge: 'Staying on that: Why did it end?',
          interviewer: 'Why did the engagement end in August?',
          modelAnswer:
            "It was a fixed-term contract, April to August, and it ran its course. After that I moved to a three-month product-team programme at UnternehmerTUM, where I built a customer-facing system rather than environments and evaluations.",
          keyPoints: [
            '[confirm: the real reason: project completion, your choice, or the platform ending the allocation]',
            'Do not blame anyone; keep it factual',
            'Link to what you wanted next: product engineering and shipping software',
          ],
          pushbacks: [{"challenge": "That is a vague reason. Were you let go?", "answer": "No. It was a fixed-term contract and it ran its course. I'm happy to go through what I delivered before it ended."}],
        },
        {
          id: 'imc-dates-overlap-5',
          kind: 'open',
          bridge: 'Finally: Two short engagements back to back. Should I worry?',
          interviewer: 'Five months, then three months. Should I read that as a pattern of short stays?',
          modelAnswer:
            "Both were fixed-scope engagements, not roles I left early. One was a contract on a bounded project, the other a three-month programme with a defined end. What I'm looking for now is a role where I can stay long enough to own something through its lifecycle, which is what I'd like to do here.",
          keyPoints: [
            'Both were bounded by design; say so only if it is true [confirm: both had planned end dates]',
            'Turn it forward: you want ownership over time',
            'Avoid negative remarks about either engagement',
          ],
          extra: "Resume gaps and overlaps are usually checked in this order: dates on resume, LinkedIn, background check. Make all three match. The interview-resume topic covers the timeline question in more depth.",
          pushbacks: [{"challenge": "Two short stints do look like job-hopping.", "answer": "On paper it's two short stints back to back, and I can't change how that reads. Both were fixed-scope engagements with defined ends, and I'm looking for a role where I can stay and own something."}],
        },
      ],
      takeaway: 'Give the dates from the resume, call the work a contract, and confirm every date detail your notes do not contain.',
    },
    {
      id: 'imc-why-legacy',
      title: 'Why would a lab want old libraries restored?',
      level: 'core',
      setup: 'The interviewer is testing whether you understand the purpose of the work, not just the steps.',
      steps: [
        {
          id: 'imc-why-legacy-1',
          kind: 'open',
          interviewer: 'Why would an AI lab pay anyone to make old Python libraries pass their tests again?',
          modelAnswer:
            "Because a coding task needs a working environment to be checked against. If you want to see whether a model can fix a bug or add a feature in a real repository, you need the repo's tests to run and mean something. Old repos mostly don't run on modern tooling, so someone has to rebuild the original conditions. Once the baseline is stable, you can run a model's patch and trust the pass or fail signal.",
          keyPoints: [
            'Tests are the verifier; no running tests, no signal',
            'A restored baseline turns a repo into an evaluation environment',
            'Say what you know, not what the lab did internally; you only saw your own slice',
            '[confirm: whether the stated purpose was training, evaluation, or both; keep it general]',
          ],
          extra: "Coding evaluations rely on executable verifiers: a patch is checked by running tests. An environment where tests do not run yields no signal, so restored repositories are infrastructure for evaluation and training. You only know your slice of the project; do not describe the lab's pipeline as fact.",
          pushbacks: [{"challenge": "You are guessing at the lab's purpose.", "answer": "I'm describing what the work was for as I understood it from my side: a verifiable baseline. I don't know the lab's internal use beyond that, and I'd rather say so than invent it."}],
        },
        {
          id: 'imc-why-legacy-2',
          kind: 'open',
          bridge: 'Concretely: Why scientific Python in particular?',
          interviewer: 'Why scientific libraries from the NumPy and scikit-learn era?',
          modelAnswer:
            "They're real, widely used, have large test suites, and their history is public, so commit logs, CI configs and issue discussions let you reconstruct which versions they ran on. They're also hard in a useful way: compiled extensions, numeric behaviour and aggressive API removals mean a model has to deal with real complexity, not toy code.",
          keyPoints: [
            'Public history makes the environment reconstructable',
            'Compiled extensions and numerics create genuine difficulty',
            'Do not claim to know the lab\'s selection criteria [confirm: whether you chose repos or they were assigned]',
          ],
          pushbacks: [{"challenge": "Why not just use modern repos that already run?", "answer": "Modern repos are valuable too, and I'd expect them in a mixed set. Older ones add variety and a harder environment problem, and their history is public, which makes reconstruction possible. I don't know the project's selection logic."}],
        },
        {
          id: 'imc-why-legacy-3',
          kind: 'open',
          bridge: 'Curveball: Does an old repo teach a model anything useful?',
          interviewer: 'Is a ten-year-old repo representative of the code people want models to write today?',
          modelAnswer:
            "Not by itself, and I wouldn't claim it is. Old repos are one source of realistic tasks: real structure, real tests, real conventions. The value is the verifiable signal. Whether it generalizes to modern code is a question for the lab's own analysis, not something I measured.",
          keyPoints: [
            'Honest limit: representativeness was not your measurement',
            'The value you can claim is a verifiable pass or fail signal',
            'Do not speculate about training effects',
          ],
          extra: "Representativeness is a real research question: older repos skew toward older idioms. The honest answer is to separate 'verifiable signal' (what the baseline gives you) from 'generalisation' (which needs separate evidence).",
        },
        {
          id: 'imc-why-legacy-5',
          kind: 'open',
          bridge: 'Next question: What happens to evaluation if the baseline is wrong?',
          interviewer: 'What goes wrong in model evaluation if the baseline environment is flaky or wrong?',
          modelAnswer:
            "You can't tell a model failure from an environment failure. A patch might fail a test because the model was wrong, or because that test was already broken. You'd penalize good patches and reward bad ones for reasons that have nothing to do with the model. That's why the known-issues list and the clean-build check matter.",
          keyPoints: [
            'Environment noise corrupts the score in both directions',
            'Known issues let a grader separate baseline failures from model failures',
            'Reproducibility is a precondition for comparing models',
          ],
          pushbacks: [{"challenge": "Known issues are just noise. A good grader ignores failing tests anyway.", "answer": "Ignoring them blindly is the problem: a grader needs to know which failures pre-exist. Without the list, a patch that makes a broken test pass or fail looks like signal when it's baseline noise."}],
        },
      ],
      takeaway: 'Restored repos are the verifier for coding evaluations: without a stable baseline, a pass or fail says nothing about the model.',
    },
    {
      id: 'imc-pass-rate',
      title: 'The headline number: "95% of what?"',
      level: 'core',
      setup: 'The resume says test pass rates went from roughly 30-40% to over 95%. The interviewer goes straight for the denominator.',
      steps: [
        {
          id: 'imc-pass-rate-1',
          kind: 'open',
          interviewer: 'You raised pass rates from 30-40% to over 95%. Walk me through one library.',
          modelAnswer:
            "I'd fix the commit and run the suite as it was, to get the starting rate. Most failures were environment failures, so I dated the code from the commit date, the last release and the CI and setup files, picked the Python of that period, and installed period-appropriate versions in a clean environment. Fix the first error, rerun, repeat. When it stabilised I froze the versions, built a Docker image and verified from a clean build. Whatever still failed got a category and a written reason.",
          keyPoints: [
            'Fixed commit, run as-is, save the log, categorize errors',
            'Date the codebase from commit date, last release, setup and CI files',
            'Iterate on the first error; freeze; Dockerize; verify clean',
            '[confirm: pick one library you can narrate in detail and the real errors you hit]',
          ],
          code: {"lang": "bash", "source": "pytest --collect-only -q 2>&1 | tail -n 3\npytest -q -rfE 2>&1 | tail -n 5", "caption": "Illustrative: see how many tests collect and how many files error at collection before any pin changes."},
          extra: "Collection errors are the reason starting rates are approximate. When an import fails at collection, pytest reports an error for the file and none of its tests are counted in the pass or fail totals. Count what was collected and what errored separately.",
        },
        {
          id: 'imc-pass-rate-2',
          kind: 'open',
          bridge: 'So: 95% of what? How did you count it?',
          interviewer: 'Ninety-five percent of what? Exactly how was it counted?',
          modelAnswer:
            "Passed tests over collected tests, per library, on a fixed commit. The denominator was the project's own suite and I didn't shrink it by deselecting failures. One subtlety: before the fix, import errors happen at collection, so whole files drop out of the count and the starting figure isn't strictly comparable. That's why I say roughly thirty to forty percent. The final figure always goes with the known-issues list that explains the gap to a hundred.",
          keyPoints: [
            'Passed over collected, fixed commit, no deselecting to inflate',
            'Collection errors shrink the starting denominator, so the baseline is approximate',
            'The pass rate travels with the known-issues list',
            '[confirm: whether skipped and xfailed tests counted as passed, excluded, or reported separately]',
            '[confirm: whether 95%+ held for every library or was a range; say which]',
          ],
          code: {"lang": "python", "source": "collected = 1000   # hypothetical suite size\npassed = 940\nknown_network = 20\nprint(passed / collected)                  # 0.94 strict\nprint(passed / (collected - known_network)) # 0.959 excluding network tests", "caption": "Illustrative arithmetic with made-up counts: one run, two defensible percentages."},
          extra: "Three honest ways to report the same run exist: strict (passed over collected), excluding documented known issues, or excluding only network tests. They give different numbers. Decide which your 95% was and say it first.",
          pushbacks: [{"challenge": "So 95% is a number you can move by choosing the denominator.", "answer": "Yes, it can be moved, and that's why I give the definition first: passed over collected, with known issues counted as failing. If the project excluded anything, my notes would have to say so, and I'd correct the number to match them."}],
        },
        {
          id: 'imc-pass-rate-3',
          kind: 'open',
          bridge: 'Try it this way: Which libraries were below ninety-five, and why?',
          interviewer: 'Did every library reach 95%? Which ones did not and why?',
          modelAnswer:
            "I won't claim a uniform figure unless it was uniform. The ones that stayed lower typically had network-dependent tests, tests relying on removed APIs with no clean pin, or numeric tolerance differences, and each of those was documented. If one fell short, I can tell you which category explained it.",
          keyPoints: [
            'Do not assert every library hit 95% unless it did',
            'Name categories of shortfall: network, removed API, numeric tolerance',
            '[confirm: the real spread across libraries; do not name specific repos if the list is non-public]',
          ],
          pushbacks: [{"challenge": "So you can't actually say all of them hit 95%.", "answer": "Correct, I can't claim uniformity unless it's true. The resume is a headline; the honest detail is the spread across libraries, and the categories that explain whatever fell short."}],
        },
        {
          id: 'imc-pass-rate-4',
          kind: 'mcq',
          bridge: 'Test that you know what makes a rate misleading.',
          interviewer: 'Which practice would make a reported 95% misleading?',
          options: [
            { text: 'Reporting skipped and xfailed tests separately next to the pass rate', why: 'This is honest: it shows what was not run or expected to fail.' },
            { text: 'Measuring per library rather than as one aggregate', why: 'Per-library figures are more informative; aggregates can hide a bad repo.' },
            { text: 'Publishing the known-issues list alongside the rate', why: 'This is what makes the rate checkable.' },
            { text: 'Deselecting the failing tests and reporting passes over the remaining ones', why: 'Correct. It changes the denominator after the fact, so the number no longer describes the project suite.' },
          ],
          answerIndex: 3,
        },
        {
          id: 'imc-pass-rate-5',
          kind: 'open',
          bridge: 'Here is the curveball: how do you know the other 5% were not your fault?',
          interviewer: 'How do you know the remaining five percent were not an environment you got wrong?',
          modelAnswer:
            "I can't claim certainty for every test, but each remaining failure had a category and evidence: a name-resolution error for network tests, the size of the difference against the tolerance for numeric ones, a traceback pointing at a removed API. The check I trust most is whether it still fails under the versions the project's own CI used. If it does, it's inherent to the repo at that commit. Where I couldn't prove a cause I labelled it unexplained.",
          keyPoints: [
            'Category plus evidence per failure',
            'Strongest test: fails under the project\'s own era versions too',
            'Unexplained is an allowed label',
            '[confirm: whether you had historic CI logs or only config files]',
          ],
          extra: "'Fails under the project's own era versions too' is the strongest classification test, because it holds the code constant and varies only your environment. If you did not have historic CI logs, say you used the configs and a reconstruction.",
          pushbacks: [{"challenge": "You admit you couldn't prove every cause. So the 95% might include your mistakes.", "answer": "The pass rate counts passes, so my mistakes would show up as failures, not passes. The risk is the opposite: some residual failures might be mine. That's why each one is labelled with its evidence, and why unexplained is a label I used honestly."}],
        },
      ],
      takeaway: 'Define the denominator before you are asked: passed over collected on a fixed commit, with the known-issues list explaining the rest.',
    },
    {
      id: 'imc-numbers-range',
      title: 'Why ranges: "5-10 libraries" and "3-4 models"',
      level: 'core',
      setup: 'Ranges on a resume read as vague. The interviewer will ask for the exact figure.',
      steps: [
        {
          id: 'imc-numbers-range-1',
          kind: 'open',
          interviewer: 'Five to ten libraries is a wide range. How many exactly?',
          modelAnswer:
            "The range is what I can stand behind. I can't defend a single exact count from memory, so I'd give you the range and then go deep on how any of those libraries was restored, which errors it hit and how it ended up.",
          keyPoints: [
            '[confirm: the exact number of libraries; if you know it, replace the range with it]',
            'If you know the exact number, say it; the range then becomes a weakness, not a strength',
            'Never inflate the top of the range',
          ],
          pushbacks: [{"challenge": "A range sounds like you don't remember.", "answer": "Partly, yes. I can't give you an exact count I'd defend, so the range is what I stand behind. If I find my notes, the resume gets the exact number."}],
        },
        {
          id: 'imc-numbers-range-2',
          kind: 'open',
          bridge: 'Say more: Which libraries were they?',
          interviewer: 'Name three of them.',
          modelAnswer:
            "I'm not able to list the repositories because the project was under contract and the task list isn't public. I can describe the types: NumPy-era scientific libraries, some with compiled Cython extensions, some pure Python, and walk through the specific failures I saw on them.",
          keyPoints: [
            'Decline politely and redirect to categories',
            '[confirm: whether the repos were your own public picks or assigned by the project; if you chose public ones, check your NDA before naming them]',
            'Do not name a library you did not restore',
          ],
          extra: "If the repos were public, well-known libraries that you picked yourself, naming them might be fine, but your contract governs. When unsure, describe the type (NumPy-era, with Cython, pure Python).",
          pushbacks: [{"challenge": "Everyone else names their repos. This feels evasive.", "answer": "It looks that way and I can't fix that without breaking the contract. The trade is that you judge the work by the reasoning, and I'll go as deep as you like on any failure category."}],
        },
        {
          id: 'imc-numbers-range-3',
          kind: 'open',
          bridge: 'Okay, and underneath that: Three or four models, same question.',
          interviewer: 'Which three or four models did you evaluate, and how many tasks per model?',
          modelAnswer:
            "I can't name the models or share per-model results; that was part of the confidential project. Three to four is the range I can stand behind. What I can describe is the method: identical task and starting repo for each model, a fresh container per patch, then the rubric with a written justification.",
          keyPoints: [
            'Do not name models or give task counts you cannot recall',
            '[confirm: the number of tasks you scored; if unknown, say "a limited number"]',
            'Redirect to method, which is not confidential',
          ],
          pushbacks: [{"challenge": "If you can't name the models, how can I check it?", "answer": "You can check the method instead, which is what transfers. Pick any model task and I'll walk through how I'd score it with the rubric, the evidence and the regression run."}],
        },
        {
          id: 'imc-numbers-range-5',
          kind: 'open',
          bridge: 'To close: Why should I trust any of your numbers?',
          interviewer: 'So how do I know these numbers are not just embellishment?',
          modelAnswer:
            "You can test them by asking about the mechanism. I can define the denominator, explain the categories of residual failure, show how a clean rebuild was verified, and describe the rubric. If a number on my resume can't be explained that way, it shouldn't be there. Where I'm not sure of a detail I'll say so.",
          keyPoints: [
            'Invite the mechanism questions instead of defending the number',
            'Say "I do not remember" when true',
            '[confirm: that each resume number is something you can explain: 5-10, 30-40%, 95%+, 3-4]',
          ],
          extra: "Prepare a one-line definition for each number on your resume: 5 to 10 (libraries), 30 to 40 percent (starting passed over collected), 95 percent plus (final, same definition), 3 to 4 (models). If one line is missing, cut the number.",
        },
      ],
      takeaway: 'Keep ranges honest, refuse to name repos or models, and redirect to mechanism, which you can defend in detail.',
    },
    {
      id: 'imc-dependency-recon',
      title: 'Reconstructing dependency sets from history, CI and discussions',
      level: 'core',
      setup: 'The resume claims you rebuilt working dependency sets from commit history, CI configs and contributor discussions. The interviewer wants to know how that actually works.',
      steps: [
        {
          id: 'imc-dependency-recon-1',
          kind: 'open',
          interviewer: 'How do you reconstruct the right dependency versions for a repo that has no lockfile?',
          modelAnswer:
            "I use every clue in the repo's own history. The commit date and the last release date bound the era. setup.py, requirements files, tox.ini, environment.yml and old CI configs like a Travis or AppVeyor file list the Python and library versions the authors tested against. If that's incomplete, I pick versions released before the commit date, check changelogs for breaking changes, and test candidates until more of the suite passes.",
          keyPoints: [
            'Commit date and last release bound the era',
            'Config files: setup.py, requirements, tox.ini, environment.yml, .travis.yml, appveyor.yml',
            'Fallback: latest versions released before the commit date, then bisect',
            'Success signal: more of the suite collects and passes',
          ],
          code: {"lang": "bash", "source": "git log -1 --format=%cI                 # commit date\ngit log --diff-filter=A --format=%cI -- .travis.yml tox.ini | tail -1\ngrep -nE 'python|numpy|scipy|cython' setup.py tox.ini .travis.yml 2>/dev/null", "caption": "Illustrative: dating a codebase and finding the versions its authors tested."},
          extra: "Python's own metadata helps: python_requires, classifiers and trove tags in setup.py, and the CI matrix. Release dates come from PyPI's release history, which lets you ask 'what was the newest SciPy before this commit date?'.",
        },
        {
          id: 'imc-dependency-recon-2',
          kind: 'open',
          bridge: 'A different angle: What did "contributor discussions" mean in practice?',
          interviewer: 'Your resume mentions contributor discussions. What did you actually read, and what did you get from them?',
          modelAnswer:
            "Issue threads and pull request comments. When a new release of a dependency broke the project, contributors usually posted the error and the version that worked, or a pin they'd added. That's a very direct clue about which version boundary mattered. I treated it as evidence to test, not as truth, and confirmed by running the suite.",
          keyPoints: [
            'Issues and PR threads often name the breaking version and the working one',
            'Treat as a hypothesis; verify by running',
            '[confirm: a real example where a discussion unblocked you, without naming the repo]',
          ],
          code: {"lang": "text", "source": "numpy<1.24      # np.int removed in 1.24\ncython==0.29.37 # last release of the 0.29 line\npytest<8        # nose-style setup removed in 8.0\nsetuptools<60   # [illustrative] era toolchain", "caption": "Illustrative constraints file; each pin has a reason in the comment. Not from the project."},
          pushbacks: [{"challenge": "A discussion thread is hearsay. Why trust it?", "answer": "I don't trust it, I test it. A comment saying 'pin X to Y' is a hypothesis; the suite either collects and passes more or it doesn't, and the result is the evidence I keep."}],
        },
        {
          id: 'imc-dependency-recon-3',
          kind: 'open',
          bridge: 'Push on that: What if CI configs are missing or outdated?',
          interviewer: 'The CI config says Python 2.7 and NumPy 1.8, but the code is clearly newer. What now?',
          modelAnswer:
            "Then the config is stale, and I don't trust it blindly. I look at the commit date and the syntax in the code, whether it uses features from a later Python, and the release notes of the dependencies at that time. I try the newest versions that predate the commit and see which works. The suite is the judge: the right set is the one under which the most tests collect and pass without edits.",
          keyPoints: [
            'Config can be older than the code; reconcile with the commit date and syntax',
            'Use dependency release dates relative to the commit date',
            'The suite is the arbiter',
          ],
          extra: "Bisecting versions means a binary search over release history: test the middle candidate, then go earlier or later depending on the first error. It is cheap when each environment is a Docker build with cached layers.",
          pushbacks: [{"challenge": "That sounds like trial and error, not engineering.", "answer": "Partly, yes: after the first few hypotheses it's a search, and I had no rule that finds the answer in one go. What stops it being random is a stated reason for each step and a recorded result."}],
        },
        {
          id: 'imc-dependency-recon-4',
          kind: 'code-fill',
          bridge: 'Show me the command for the recording step.',
          interviewer: 'Complete the command that writes the exact installed versions of a working environment to a file.',
          lang: 'bash',
          template: `pip ___ > requirements-lock.txt`,
          blanks: [['freeze']],
          explanation: 'pip freeze lists every installed package with exact versions. Pair it with the Python version, since the interpreter is part of the environment too. Better tools exist for locking with hashes (pip-tools, uv), but freeze is the baseline answer.',
        },
        {
          id: 'imc-dependency-recon-5',
          kind: 'open',
          bridge: 'Last one, the hard version: How do you know the final set is the right one and not just one that works?',
          interviewer: 'Many version sets might make the tests pass. How do you know yours is the original set and not an accident?',
          modelAnswer:
            "I don't need it to be the authors' exact set, and I wouldn't claim it is. What I need is a set that is consistent with the era, documented, and reproducible. Where the project's own CI config gives versions and my set matches, I'm confident. Where I inferred them, I record that it's inferred and why.",
          keyPoints: [
            'Goal is a justified, reproducible set, not proof of the authors\' exact set',
            'Mark each pin as from CI config, from discussion, or inferred',
            'Say "inferred" when it is',
            '[confirm: whether your notes marked provenance for each pin]',
          ],
          pushbacks: [{"challenge": "Then your environment might not be the original at all.", "answer": "It might not be, and I can't prove otherwise for any given repo. What I can show is that the set is consistent with the era, reproducible and recorded. I won't claim it is the authors' exact environment."}],
        },
      ],
      takeaway: 'Use dates, config files and issue threads as clues, test them against the suite, and record how each pin was justified.',
    },
    {
      id: 'imc-debug-numpy-alias',
      title: 'Debug: the whole suite fails at import (np.int)',
      level: 'core',
      setup: 'Your own drafted answer: the suite fails at import with module numpy has no attribute int. The interviewer wants the mechanism, the version fact and the defence of pinning.',
      steps: [
        {
          id: 'imc-debug-numpy-alias-1',
          kind: 'open',
          interviewer: 'Every test fails at import: AttributeError, module numpy has no attribute int. What do you do?',
          modelAnswer:
            "I read the first traceback before changing anything. That error means the code uses np.int, an alias NumPy deprecated and then removed in 1.24. So the code predates 1.24 and my environment doesn't. I check the commit date and CI configs for the NumPy and Python the authors used, pin NumPy below 1.24 with a Python that release supports, rebuild and rerun. Then I read the next error, because each fix reveals the next layer.",
          keyPoints: [
            'Read the first traceback before touching anything',
            'Fact: np.int, np.float, np.bool, np.object, np.str were deprecated in 1.20 and removed in 1.24',
            'Pin NumPy below 1.24 and a compatible Python',
            'NumPy 1.20 to 1.23 still warn; pin lower if tests record warnings',
            '[confirm: the actual repo type and error text you saw]',
          ],
          code: {"lang": "text", "source": "AttributeError: module 'numpy' has no attribute 'int'.\n`np.int` was a deprecated alias for the builtin `int`. To avoid this error in existing code, use `int` by itself.", "caption": "The shape of the NumPy 1.24+ error message (paraphrased from memory of the removal text; check the exact wording in your environment)."},
          extra: "NumPy 1.20 deprecated the aliases np.bool, np.int, np.float, np.complex, np.object, np.str and np.long; 1.24 removed them. np.int was just the Python int, so the one-word fix is int, or a sized type like np.int64.",
          pushbacks: [{"challenge": "Why didn't you pin NumPy 1.23 and move on? You said 'each fix reveals the next layer'. Which layer?", "answer": "NumPy was the first layer. Once it was pinned, the next failure might be a collections import on a modern Python, or SciPy asking for a different NumPy. That's why I rerun after every pin and read the new first error."}],
        },
        {
          id: 'imc-debug-numpy-alias-2',
          kind: 'code-bug',
          bridge: 'Let me test that: Show me the line in code.',
          interviewer: 'Which line fails on NumPy 1.24 or newer?',
          code: {
            lang: 'python',
            source: `import numpy as np

def make_arrays(n):
    labels = np.zeros(n, dtype=np.int)
    weights = np.ones(n, dtype=np.float64)
    flags = np.zeros(n, dtype=np.bool_)
    return labels, weights, flags`,
          },
          bugLines: [4],
          explanation: 'np.int was only an alias for the builtin int and was removed in NumPy 1.24. np.float64 and np.bool_ are real NumPy scalar types and still exist. If patching were allowed, use int or a sized type like np.int64.',
          fixedSource: `import numpy as np

def make_arrays(n):
    labels = np.zeros(n, dtype=int)
    weights = np.ones(n, dtype=np.float64)
    flags = np.zeros(n, dtype=np.bool_)
    return labels, weights, flags`,
        },
        {
          id: 'imc-debug-numpy-alias-3',
          kind: 'open',
          bridge: 'Go one level down: It is a one-word fix. Why not just patch it?',
          interviewer: 'That is one word. Why pin NumPy instead of editing the code?',
          modelAnswer:
            "Because the goal was a faithful baseline of the repo as it existed. We evaluated models against it, so if I edit the repo I change what I'm measuring. It also doesn't stop at one line: the next failure might be inside a dependency I can't edit. Pinning recreates the original conditions without touching the code. Patching is a fine answer for a different goal, like modernising a library. That wasn't the goal here.",
          keyPoints: [
            'Patching changes what you measure; pinning recreates conditions',
            'Dependencies can fail the same way and cannot be patched in place',
            'Patching is legitimate for a different goal; name the goal',
            '[confirm: that you did not edit library source for any baseline; if you did, say where and why]',
          ],
          code: {"lang": "dockerfile", "source": "FROM python:3.9-slim-bookworm\nRUN pip install \"numpy<1.24\"\n# not: sed -i 's/np.int\\b/int/g' on the repo's own files", "caption": "Illustrative contrast: pin the era in the image, do not rewrite the repo."},
          pushbacks: [{"challenge": "If it's a one-word change, you're being dogmatic.", "answer": "For a library you maintain I'd change it in a minute. Here the objective was the repo as it existed, and every edit I make is an edit someone has to trust. Being dogmatic about that is the point, not an accident."}],
        },
        {
          id: 'imc-debug-numpy-alias-4',
          kind: 'open',
          bridge: 'A skeptical version: you are pinning an old, insecure stack. Is that not a problem?',
          interviewer: 'Old NumPy, old Python, old everything. Isn\'t that a security problem?',
          modelAnswer:
            "For a test container, it's a conscious trade-off, not an accident. The image runs a test suite, it serves nothing, and it shouldn't have credentials. I'd keep it offline and disposable and never run such an image on a production host. The alternative, modernising the code, answers a different question.",
          keyPoints: [
            'Isolated, offline, disposable container; no secrets inside',
            'Out-of-support Python is a risk for services, not for a throwaway test image',
            '[confirm: whether the containers had network access during evaluation]',
          ],
          pushbacks: [{"challenge": "Out-of-support Python in a container is still a vulnerability.", "answer": "For a service, yes. For an offline, disposable test container with no credentials, the exposure is small and I'd say it's a deliberate trade-off. I'd never put that image on a production host."}],
        },
        {
          id: 'imc-debug-numpy-alias-5',
          kind: 'open',
          bridge: 'Finally: np.float was removed in the same release. What replaces it, and what changed in NumPy 2?',
          interviewer: 'If you did have to patch np.float, what would you write, and what is different about the default integer in NumPy 2?',
          modelAnswer:
            "np.float was just the builtin float, so float, or np.float64 if I want it explicit. For integers, np.int_ is the C long, which was 32-bit on 64-bit Windows before NumPy 2, so for a portable width I'd use np.int64 explicitly. In NumPy 2 the default integer on 64-bit Windows is 64-bit.",
          keyPoints: [
            'np.float to float or np.float64',
            'Use sized types (np.int64) when width matters',
            'NumPy 2 made the default integer 64-bit on 64-bit Windows; the NumPy 2.0 migration guide lists this and the removed names',
            'Do not volunteer details you have not checked',
          ],
          extra: "Check the NumPy 2.0 migration guide before quoting details: the default integer type, np.float_ and np.complex_ removals and other names changed again. Do not recite what you have not read.",
        },
      ],
      takeaway: 'np.int is a version fact (removed in 1.24). Pin the era, because the goal is a faithful baseline, not modern code.',
    },
    {
      id: 'imc-debug-collections-distutils',
      title: 'Debug: collections.Mapping and distutils',
      level: 'core',
      setup: 'Two removals in the standard library. Interviewers use them to check whether you know which Python version removed what.',
      steps: [
        {
          id: 'imc-debug-collections-distutils-1',
          kind: 'open',
          interviewer: 'A repo fails with ImportError: cannot import name Mapping from collections. What happened?',
          modelAnswer:
            "Python 3.10 removed the old aliases for the abstract base classes from the collections module. Mapping, MutableMapping, Iterable and the rest now live only in collections.abc. They'd been deprecated since 3.3. So the code was written for 3.9 or older. I'd run it on 3.9, or the project's era Python, and pin the libraries to match.",
          keyPoints: [
            'Removed in Python 3.10; deprecated since 3.3',
            'Only the ABC aliases went; OrderedDict, deque, Counter still import from collections',
            'Fix for a baseline: older interpreter; for code: from collections.abc import Mapping',
          ],
          code: {"lang": "python", "source": "try:\n    from collections.abc import Mapping\nexcept ImportError:        # Python 2 only\n    from collections import Mapping", "caption": "Illustrative compatibility import. On Python 3.3+ the collections.abc form works; the old alias was removed in 3.10."},
          extra: "The ABC aliases in collections emitted DeprecationWarning from Python 3.3 and were removed in 3.10, so code that never ran with warnings on could still work on 3.9. Check the Python 'What's New' 3.10 'Removed' section for the list.",
        },
        {
          id: 'imc-debug-collections-distutils-2',
          kind: 'mcq',
          bridge: 'Concretely: A trap for people who overgeneralize.',
          interviewer: 'On Python 3.12, which of these still imports directly from collections?',
          options: [
            { text: 'Callable', why: 'Removed in 3.10 with the other ABC aliases; use collections.abc.' },
            { text: 'MutableMapping', why: 'Also an ABC alias removed in 3.10.' },
            { text: 'OrderedDict', why: 'Correct. OrderedDict is a concrete class in collections, not an ABC alias.' },
            { text: 'Iterable', why: 'Another ABC alias removed in 3.10; use collections.abc.Iterable.' },
          ],
          answerIndex: 2,
        },
        {
          id: 'imc-debug-collections-distutils-3',
          kind: 'open',
          bridge: 'Staying on that: Now setup.py fails with No module named distutils.',
          interviewer: 'setup.py fails: ModuleNotFoundError, No module named distutils. Explain it and your fix.',
          modelAnswer:
            "distutils was removed from the standard library in Python 3.12 under PEP 632. Setuptools still ships a copy, but Python 3.12 also stopped pre-installing setuptools in new virtual environments, which is why a fresh env hits this. So two fixes: install setuptools on 3.12, or pin the Python and setuptools of the project's era. For a baseline I'd go with the era, because a modern setuptools also dropped old features.",
          keyPoints: [
            'distutils removed in 3.12 (PEP 632)',
            '3.12 venvs no longer preinstall setuptools',
            'Two valid fixes; era toolchain preferred for a baseline',
            'Correction to older notes: "use an older Python" works, but installing setuptools is also valid',
          ],
          code: {"lang": "bash", "source": "python3.12 -m venv .venv && . .venv/bin/activate\npip install setuptools      # 3.12 venvs no longer ship it\npython setup.py --version", "caption": "Illustrative: why a fresh Python 3.12 environment hits the distutils error and one fix."},
          pushbacks: [{"challenge": "Installing setuptools is simpler than pinning Python 3.9. Why pin?", "answer": "If installing setuptools gets the same pass set, it's simpler and I'd use it. Preferring the era is a judgement call for baselines, not a rule, and I'd record which one I chose."}],
        },
        {
          id: 'imc-debug-collections-distutils-5',
          kind: 'open',
          bridge: 'Here is the curveball: how do you choose the Python version if the repo does not say?',
          interviewer: 'The repo declares no Python version. How do you choose one?',
          modelAnswer:
            "From evidence. The commit date tells me which Pythons existed. CI files, classifiers in setup.py and tox environments tell me what the authors tested. The syntax helps too: f-strings mean 3.6 or later, no type hints suggests earlier. Then I take the newest version in that window that works with the dependencies I need, and let the suite decide.",
          keyPoints: [
            'Commit date, classifiers, CI matrix, tox envs, syntax clues',
            'Pick the newest Python in the era window that the dependency set supports',
            'Suite pass rate is the arbiter',
          ],
          extra: "Useful clue: f-strings imply 3.6+; walrus operator 3.8+; match statements 3.10+. Absence of such syntax does not prove an older Python; it only gives a lower bound on age.",
          pushbacks: [{"challenge": "You said 'let the suite decide'. What if two versions both pass?", "answer": "Then I take the newest one in the era window, because it carries the fewest unnecessary old constraints, and I record that the older one also passed. The goal is a justified choice, not a unique one."}],
        },
      ],
      takeaway: 'Know the removal versions: collections ABC aliases in Python 3.10, distutils in 3.12. Choose the interpreter from evidence.',
    },
    {
      id: 'imc-debug-cython',
      title: 'Debug: Cython extensions that will not build',
      level: 'deep',
      setup: 'Build-time failures are where memorized tables get caught out. The error points at generated C, not the cause.',
      steps: [
        {
          id: 'imc-debug-cython-1',
          kind: 'open',
          interviewer: 'A library with Cython extensions fails to build and the error points at generated C. What do you look at?',
          modelAnswer:
            "First, what Cython and Python the project used: the CI config, build requirements, release date. Second, whether it's a modern Cython choking on old code or old generated C choking on a modern Python. I'd pin Cython to the era's version, something in the 0.29 line for older code, and a Python that line supports, then rebuild in place so the compiled modules match. In my case I checked the repo's history and CI config for the version they used.",
          keyPoints: [
            'Check both directions of mismatch',
            'Cython 3.0 changed defaults: language level, exception propagation for cdef functions',
            'Rebuild in place so the compiled .so matches the toolchain',
            '[confirm: the real Cython and Python versions and the actual error text]',
          ],
          code: {"lang": "toml", "source": "[build-system]\nrequires = [\"setuptools<60\", \"wheel\", \"cython<3\", \"numpy==1.23.5\"]\nbuild-backend = \"setuptools.build_meta\"", "caption": "Illustrative: pin the build-time toolchain in pyproject.toml so an isolated build uses the era's Cython."},
          extra: "Cython 3.0 changed defaults, for example language_level now defaults to 3str, and cdef functions propagate exceptions by default. Old code that was valid under 0.29 can fail to compile or behave differently under 3.x.",
          pushbacks: [{"challenge": "Cython 0.29 is long unmaintained. Isn't that a dead end?", "answer": "Yes, it's long past support, and for anything shipped I'd migrate to Cython 3 with tests. For the baseline I accept that cost, because I'm measuring the old repo, not recommending its toolchain."}],
        },
        {
          id: 'imc-debug-cython-2',
          kind: 'code-bug',
          bridge: 'Next question: You pinned Cython, but I think the pin never took effect. Look at this.',
          interviewer: 'The image installs an old Cython first, but the build still uses the newest. Which line is wrong?',
          code: {
            lang: 'dockerfile',
            source: `FROM python:3.9-slim-bookworm
RUN pip install "cython==0.29.37" "numpy==1.23.5" setuptools wheel
COPY . /src
WORKDIR /src
RUN pip install .`,
          },
          bugLines: [5],
          explanation: 'pip builds the project in an isolated environment and installs whatever the build requirements say, so the Cython installed in the image is invisible to it. Install the pinned build tools yourself and use pip install --no-build-isolation . (or supply build constraints).',
          fixedSource: `FROM python:3.9-slim-bookworm
RUN pip install "cython==0.29.37" "numpy==1.23.5" setuptools wheel
COPY . /src
WORKDIR /src
RUN pip install --no-build-isolation .`,
        },
        {
          id: 'imc-debug-cython-3',
          kind: 'mcq',
          bridge: 'Curveball: Which Cython 3 change is the most common culprit?',
          interviewer: 'Old Cython code that uses C callbacks fails under Cython 3. Which change is the usual cause?',
          options: [
            { text: 'print became a function', why: 'True under language level 3 but unrelated to function pointer typing.' },
            { text: 'cdef functions now propagate Python exceptions by default, so signatures need noexcept where they must not raise', why: 'Correct. This is the documented 3.0 change that breaks callback typing in old code.' },
            { text: 'Cython 3 dropped C extensions', why: 'Wrong; Cython still compiles to C extensions.' },
            { text: 'binding=True removed cdef calls', why: 'binding concerns def functions as methods, not cdef calls.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'imc-debug-cython-4',
          kind: 'open',
          bridge: 'A trivial one: what is a Cython extension, exactly?',
          interviewer: 'In plain words, what is a Cython extension and why does it need a compiler?',
          modelAnswer:
            "It's Python-like source, a .pyx file, that Cython translates to C, and then a C compiler builds it into a shared library Python can import, a .so or .pyd. It needs a compiler and the Python headers because it's real compiled code. It's used for speed in numeric loops. The consequence for old repos is that it's built against a specific Python and NumPy, so a mismatch fails at build or at import.",
          keyPoints: [
            '.pyx to C to shared library',
            'Needs compiler and Python headers',
            'Built against a specific Python and NumPy ABI',
          ],
          extra: "An extension module is compiled for a specific interpreter ABI and often a specific NumPy ABI, which is why changing either can cause import errors like 'numpy.dtype size changed' even after a successful build.",
          pushbacks: [{"challenge": "That's basic. Why does it matter to your pins?", "answer": "Because it explains the failure modes: a prebuilt .so from the wrong Python or NumPy fails at import, and a rebuild with the wrong toolchain fails at build. That tells me when to rebuild in place rather than reinstall."}],
        },
        {
          id: 'imc-debug-cython-5',
          kind: 'open',
          bridge: 'To close: why not just use the newest Cython and fix the code?',
          interviewer: 'Why not use Cython 3 and fix the few signatures? It would be modern and maintainable.',
          modelAnswer:
            "For modernising a library, I would. For a baseline, I'd be changing the library, which changes what a model is later evaluated against. Also modern Cython changes defaults, so old code can compile and behave differently, which is worse than failing. Pinning the era's Cython keeps behaviour as the authors had it.",
          keyPoints: [
            'Different goal, different answer; name the goal',
            'Silent behaviour change under new defaults is worse than a build failure',
            'Keep the repo unmodified for a faithful baseline',
          ],
          pushbacks: [{"challenge": "You keep saying 'faithful baseline'. A model could be evaluated better on a modernised repo.", "answer": "That might be a good second dataset, and I'd welcome it. It is a different experiment, with changed code, so it must be labelled as such and not mixed with the baseline I restored."}],
        },
      ],
      takeaway: 'Build failures are toolchain mismatches. Pin Cython, Python and setuptools to the era and make sure the pin reaches the build.',
    },
    {
      id: 'imc-debug-pytest',
      title: 'Debug: pytest.warns(None) and nose-style setup',
      level: 'core',
      setup: 'Old tests fail under new pytest. Interviewers want the versions, not "pytest changed".',
      steps: [
        {
          id: 'imc-debug-pytest-1',
          kind: 'open',
          interviewer: 'Tests that passed in CI years ago now error under a recent pytest. What broke and what did you do?',
          modelAnswer:
            "Two I remember: tests using pytest.warns(None) to record warnings, and old test classes with nose-style setup and teardown methods. Newer pytest removed both. The first raised errors and the second silently stopped running setup, so tests failed with missing attributes. I pinned pytest to the last major version where they worked, taken from the project's CI config, and recorded it with the other pins. They were deprecated in pytest 7 and removed in 8.0.",
          keyPoints: [
            'pytest.warns(None) deprecated in 7.0, removed in 8.0',
            'Nose-style setup/teardown deprecated in 7.2, removed in 8.0',
            'Pin pytest below 8 for such repos',
            '[confirm: which of these you actually hit]',
          ],
          code: {"lang": "text", "source": "pytest<8\npytest-cov<5      # [illustrative] plugin range must match\n", "caption": "Illustrative pin: pytest 8.0 removed nose-style setup and pytest.warns(None) support; plugins need compatible versions."},
          extra: "pytest 7.2 deprecated nose-style setup()/teardown(); 8.0 removed it. pytest.warns(None) was deprecated in 7.0 and removed in 8.0. The pytest changelog lists both under deprecations and removals.",
          pushbacks: [{"challenge": "pytest 8 is current. Aren't you testing the wrong thing?", "answer": "I'm testing the repo at its commit with the tooling that matched it, which is the thing we were measuring. A modern-pytest run of the same repo is also useful, and I'd report it separately as a different environment."}],
        },
        {
          id: 'imc-debug-pytest-2',
          kind: 'code-bug',
          bridge: 'So: Show me the silent one.',
          interviewer: 'This passes on pytest 7 and errors on pytest 8. Which line?',
          code: {
            lang: 'python',
            source: `import numpy as np

class TestScaler:
    def setup(self):
        self.data = np.arange(10.0)

    def test_mean(self):
        assert self.data.mean() == 4.5`,
          },
          bugLines: [4],
          explanation: 'A plain setup method is nose support. It was deprecated in pytest 7.2 and removed in 8.0, so it is never called and the test fails with AttributeError. The native name is setup_method.',
          fixedSource: `import numpy as np

class TestScaler:
    def setup_method(self, method):
        self.data = np.arange(10.0)

    def test_mean(self):
        assert self.data.mean() == 4.5`,
        },
        {
          id: 'imc-debug-pytest-3',
          kind: 'code-fill',
          bridge: 'Try it this way: If you did patch the warnings one, what is the standard replacement?',
          interviewer: 'Fill in the blank to record warnings without pytest.warns(None).',
          lang: 'python',
          template: `import warnings

def test_no_warnings(fn):
    with warnings.___(record=True) as record:
        fn()
    assert not record`,
          blanks: [['catch_warnings']],
          explanation: 'warnings.catch_warnings(record=True) collects emitted warnings in a list, which is what pytest.warns(None) was commonly used for.',
        },
        {
          id: 'imc-debug-pytest-4',
          kind: 'open',
          bridge: 'Skeptical: your pin fixes pytest. What else breaks with it?',
          interviewer: 'You pinned pytest. Why is that not enough?',
          modelAnswer:
            "Pytest plugins have their own compatible ranges. Plugins like coverage or xdist can require a newer pytest or break on the older one. So I pin the plugin set too and record the pytest version with the reason. Then I verify by rebuilding from the lockfile and checking the passing and failing test ids match, not just that pip resolved.",
          keyPoints: [
            'Pin plugins with pytest',
            'Record the reason beside the pin',
            'Verify by test-id comparison on a rebuild',
          ],
          pushbacks: [{"challenge": "Why do plugins matter if the tests pass?", "answer": "Because a plugin can silently change what runs, for example random ordering or parallel workers, which affects flakiness and counts. If they differ from the project's era, my test-id comparison could be comparing different suites."}],
        },
        {
          id: 'imc-debug-pytest-5',
          kind: 'oneword',
          bridge: 'Trivial fundamentals.',
          interviewer: 'What is the pytest term for a reusable setup function injected into tests by name?',
          accepted: ['fixture', 'fixtures', 'pytest fixture'],
          explanation: 'A fixture is declared with @pytest.fixture and injected into tests by parameter name. It is the native replacement for nose-style setup and teardown.',
        },
      ],
      takeaway: 'Know the dates: pytest.warns(None) and nose-style setup deprecated in 7, removed in 8.0. Pin pytest below 8 with its plugins.',
    },
    {
      id: 'imc-debug-sklearn-scipy',
      title: 'Debug: sklearn.externals, load_boston and scipy.misc',
      level: 'core',
      setup: 'Removed library APIs in the scikit-learn and SciPy ecosystem. The interviewer checks you know these as facts and not as a table you memorised.',
      steps: [
        {
          id: 'imc-debug-sklearn-scipy-1',
          kind: 'open',
          interviewer: 'An old repo does from sklearn.externals import joblib and the import fails. Why, and what do you do?',
          modelAnswer:
            "scikit-learn used to vendor joblib under sklearn.externals and removed that module in a later release. Installing the standalone joblib package does not bring sklearn.externals.joblib back, so the import still fails. For a baseline I pin scikit-learn to a release from the repo's era where the module exists. If I were patching the code for a different goal, I would change the import to import joblib.",
          keyPoints: [
            'sklearn.externals.joblib was removed; a separate pip install joblib does NOT recreate that module',
            'Baseline fix: pin an era-appropriate scikit-learn; patching the import is a different goal',
            '[confirm: whether you hit this; check the removal version in the scikit-learn release notes before quoting a number]',
          ],
          code: {"lang": "python", "source": "# old (needs an era-appropriate scikit-learn)\nfrom sklearn.externals import joblib\n# modern code, only if you are allowed to edit the repo\nimport joblib", "caption": "Illustrative: pinning the era restores the old import; editing the import is the patch route."},
          extra: "scikit-learn removed sklearn.externals.joblib in a later release; installing joblib separately does not recreate it, so the baseline fix is an era-appropriate scikit-learn pin. load_boston was deprecated in 1.0 and removed in 1.2, per the scikit-learn documentation. [confirm: the exact version where sklearn.externals.joblib went, from the release notes, if asked]",
        },
        {
          id: 'imc-debug-sklearn-scipy-2',
          kind: 'mcq',
          bridge: 'Say more: Which of these is a removed function and why does it matter for tests?',
          interviewer: 'Old tests use sklearn.datasets.load_boston. What is the correct statement?',
          options: [
            { text: 'It was removed in scikit-learn 1.2, after deprecation in 1.0, over ethical concerns about the dataset', why: 'Correct. The docs describe the removal and point to alternatives such as fetch_openml or other datasets.' },
            { text: 'It still works but needs a network flag', why: 'The function was removed, not gated.' },
            { text: 'It moved to scipy.datasets', why: 'It did not move to SciPy.' },
            { text: 'It was renamed load_housing', why: 'No such rename.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'imc-debug-sklearn-scipy-3',
          kind: 'open',
          bridge: 'Okay, and underneath that: Could you have fixed it without pinning?',
          interviewer: 'Could you have just replaced load_boston with another dataset?',
          modelAnswer:
            "I could, but then the tests would assert numbers from a different dataset, so I'd be rewriting tests, not restoring them. For a baseline that's the wrong move. Pinning scikit-learn to the era keeps the original dataset available. If the dataset is truly gone for good, I'd document that test as a known issue with the reason.",
          keyPoints: [
            'Swapping data rewrites the test; it is not restoration',
            'Pin to the era or document as a known issue',
            'Different goal (modernising) would justify a swap',
          ],
          pushbacks: [{"challenge": "Pinning scikit-learn to an old version also pins old bugs.", "answer": "Yes, and that's accurate: the baseline contains the repo's behaviour at its commit, bugs and all. If a model must work in modern scikit-learn, that is a separate task and environment."}],
        },
        {
          id: 'imc-debug-sklearn-scipy-4',
          kind: 'open',
          bridge: 'A different angle: scipy.misc.comb. Same idea?',
          interviewer: 'ImportError: cannot import name comb from scipy.misc. What is going on?',
          modelAnswer:
            "SciPy removed several functions from scipy.misc over time, and comb now lives in scipy.special. The baseline approach is to pin SciPy to the version of the repo's era. If someone insisted on patching, the one-line change is from scipy.special import comb.",
          keyPoints: [
            'comb is in scipy.special',
            'Pin the era of SciPy for the baseline',
            'Do not quote a removal version you have not verified',
            '[confirm: whether you hit this exact one]',
          ],
          code: {"lang": "python", "source": "from scipy.special import comb\nprint(comb(5, 2))   # 10.0", "caption": "Illustrative: comb lives in scipy.special; scipy.misc.comb is gone."},
        },
        {
          id: 'imc-debug-sklearn-scipy-5',
          kind: 'open',
          bridge: 'Last one, the hard version: how do the pins interact across NumPy, SciPy and scikit-learn?',
          interviewer: 'Pinning NumPy, SciPy and scikit-learn independently sounds fragile. What constraints link them?',
          modelAnswer:
            "They're coupled by compiled ABI and by supported-version tables. Each SciPy and scikit-learn release is built against particular NumPy versions and supports particular Pythons, so you can't choose them freely. I pick the NumPy the era needs, then the newest SciPy and scikit-learn that support it and the chosen Python, and prefer binary wheels so I'm not compiling. If pip's resolver finds a conflict, that tells me one pin is wrong.",
          keyPoints: [
            'Compatibility is a matrix: Python, NumPy, SciPy, scikit-learn',
            'Prefer wheels; compiling invites new problems',
            'A resolver conflict is information about a wrong pin',
          ],
          extra: "NumPy's own docs state that C-extension packages built against an older NumPy generally work with newer NumPy 1.x, but not the reverse; built against NumPy 2 they need NumPy 2. Verify the compatibility statement for the versions you used before quoting it.",
          pushbacks: [{"challenge": "pip would resolve all that for you. Why do it by hand?", "answer": "pip resolves to the latest compatible set, which is the wrong era. I give it the era's constraints, then let it resolve the rest, and a conflict tells me one of my constraints is wrong."}],
        },
      ],
      takeaway: 'Removed APIs are fixed by pinning to the era, not by rewriting tests. The libraries are coupled, so choose pins as a set.',
    },
    {
      id: 'imc-debug-blas-drift',
      title: 'Debug: results differ between machines (BLAS, CPU, tolerance)',
      level: 'deep',
      setup: 'Scenario B from your drafted answers. The point is to separate a real bug from numeric noise.',
      steps: [
        {
          id: 'imc-debug-blas-drift-1',
          kind: 'open',
          interviewer: 'The same test passes on one machine and fails on another by a tiny numeric difference. What do you do?',
          modelAnswer:
            "I suspect hardware or backend first: the BLAS library, CPU instruction sets, thread count, floating-point tolerance. To isolate it I run the same Docker image on both machines. If the results match, the difference was the host environment. If not, I compare BLAS backends and thread settings. Then I compare the size of the difference to the test's tolerance to decide whether it's noise or a real bug.",
          keyPoints: [
            'Suspects: BLAS (MKL versus OpenBLAS), CPU dispatch, thread counts, tolerance',
            'Isolate with the same image on two machines',
            'Compare difference size to the test tolerance',
            '[confirm: whether you did the two-machine check; say so only if you did]',
          ],
          code: {"lang": "python", "source": "import numpy as np\nnp.show_config()   # which BLAS/LAPACK is linked\n\nfrom threadpoolctl import threadpool_info\nprint(threadpool_info())", "caption": "Illustrative: inspect the BLAS backend and threads on each machine. threadpoolctl is a real package."},
          pushbacks: [{"challenge": "A tiny difference doesn't matter. Why spend time on it?", "answer": "Because the baseline is the reference for grading. If a tolerance-limited test flips on the host, a model could be penalised or rewarded by the machine rather than its patch."}],
        },
        {
          id: 'imc-debug-blas-drift-2',
          kind: 'mcq',
          bridge: 'Let me test that: Why does a sum come out slightly different?',
          interviewer: 'Why can a parallel BLAS sum differ in the last digits between runs or machines?',
          options: [
            { text: 'Python randomly changes float precision', why: 'Python floats are IEEE doubles; they do not change precision.' },
            { text: 'Docker rounds numbers differently', why: 'Docker does not change arithmetic; the CPU and libraries do.' },
            { text: 'NumPy mixes in a random seed', why: 'A seed affects random streams, not deterministic sums.' },
            { text: 'Floating-point addition is not associative, so a different order of summation changes rounding', why: 'Correct. Thread count and CPU kernel choice alter the order, which shifts the last bits.' },
          ],
          answerIndex: 3,
        },
        {
          id: 'imc-debug-blas-drift-3',
          kind: 'open',
          bridge: 'Push on that: Would you loosen the tolerance?',
          interviewer: 'Would you just loosen the test tolerance to make it pass?',
          modelAnswer:
            "Not by default, because that changes the test and therefore what's being measured. For the few that still differed within tolerance after I aligned the backend, I documented them as known issues rather than loosening them. I'd only change a tolerance if the project's own maintainers had changed it in a later commit and I could point to that.",
          keyPoints: [
            'Loosening changes the test; document instead',
            'Align the backend first (same BLAS, fixed threads)',
            'Cite maintainers\' own change if you ever adjust',
          ],
          extra: "np.testing.assert_allclose has rtol and atol; a failure message shows the mismatch size. That size relative to the tolerance is the evidence for 'noise versus bug'.",
          pushbacks: [{"challenge": "The maintainers loosened tolerances all the time. Why not follow suit?", "answer": "If the maintainers did it in a later commit, I'd cite that and use it. Without that evidence, loosening it myself changes the question, and I'd rather record the difference."}],
        },
        {
          id: 'imc-debug-blas-drift-4',
          kind: 'open',
          bridge: 'Concretely: How does that affect model evaluation?',
          interviewer: 'Why does a flaky numeric baseline matter for evaluating models?',
          modelAnswer:
            "If the baseline wobbles, I can't tell a model's failure from the environment's. A correct patch could fail on a numeric test through no fault of its own, and a wrong patch could pass. Comparing models then means nothing. So I standardise the image, pin the BLAS backend, fix thread counts and keep a list of tests that are numerically sensitive.",
          keyPoints: [
            'Unstable baseline makes comparison meaningless',
            'Pin BLAS, fix thread counts such as OMP_NUM_THREADS, standardise the image',
            'Keep a list of numerically sensitive tests',
          ],
          code: {"lang": "dockerfile", "source": "ENV OMP_NUM_THREADS=1 \\\n    OPENBLAS_NUM_THREADS=1 \\\n    MKL_NUM_THREADS=1", "caption": "Illustrative: fix BLAS thread counts in the image so summation order is stable across runs."},
          pushbacks: [{"challenge": "Single-threaded BLAS makes the tests slower and unrepresentative.", "answer": "Slower, yes, and not representative of a multi-threaded run. I accept that: for a baseline I wanted repeatable numbers. A test that only passes single-threaded goes into the known-issues list with that note."}],
        },
        {
          id: 'imc-debug-blas-drift-5',
          kind: 'open',
          bridge: 'Finally: Docker means identical, so how can results still differ?',
          interviewer: 'You used Docker. Same image, same bits. How can the results possibly differ?',
          modelAnswer:
            "A container image fixes the userland: libraries, interpreter, files. It doesn't fix the CPU. Optimised math libraries pick kernels at runtime based on the CPU's instruction sets, and thread scheduling can differ, so the same image can sum in a different order on a different machine. So I set thread counts, and for the numeric libraries I checked the image on a second machine where I could.",
          keyPoints: [
            'Image pins userland, not CPU dispatch',
            'Runtime kernel selection and threading change summation order',
            'Mitigation: fix threads, pin BLAS, test on two machines',
            '[confirm: whether you actually ran a second machine]',
          ],
          extra: "OpenBLAS selects kernels at runtime by detected CPU (the DYNAMIC_ARCH build); you can often set OPENBLAS_CORETYPE to force one. Check the OpenBLAS docs before quoting the exact variable for your build.",
        },
      ],
      takeaway: 'Docker pins userland, not the CPU. Align BLAS and threads, document residual drift, never loosen tolerances silently.',
    },
    {
      id: 'imc-docker-fundamentals',
      title: 'Docker fundamentals behind "reproduces on a clean machine"',
      level: 'warmup',
      setup: 'An interviewer tests the basics to see whether you can explain the tool the resume leans on.',
      steps: [
        {
          id: 'imc-docker-fundamentals-1',
          kind: 'open',
          interviewer: 'What is Docker, and how is a container different from a virtual machine?',
          modelAnswer:
            "A container is a process isolated using kernel features like namespaces and cgroups, packaged with its filesystem from an image. It shares the host's kernel. A virtual machine runs a full guest operating system with its own kernel on virtualised hardware. So containers are lighter and start faster, but they don't isolate the kernel or the CPU, which matters for numeric reproducibility.",
          keyPoints: [
            'Container shares the host kernel; VM has its own',
            'Namespaces and cgroups provide isolation',
            'No CPU isolation: relevant to BLAS drift',
          ],
          extra: "Docker Desktop on macOS runs containers inside a Linux VM, so 'shares the host kernel' means the VM's Linux kernel there. That is also why architecture and emulation questions come up on Apple Silicon.",
        },
        {
          id: 'imc-docker-fundamentals-2',
          kind: 'open',
          bridge: 'Next question: What does docker build --no-cache do and why did you use it?',
          interviewer: 'What does --no-cache do, and why use it for verification?',
          modelAnswer:
            "Docker reuses cached layers when the instruction and its inputs haven't changed. --no-cache forces every step to rerun. For verification that matters, because a cached layer might hide a step that now fails, for example a download that has since changed. A clean rebuild plus a full test run, compared by test ids, is my proof the image is reproducible.",
          keyPoints: [
            'Layer cache can mask a broken step',
            'Clean rebuild then compare passing and failing test ids',
            'Counts can match while different tests fail',
          ],
          code: {"lang": "bash", "source": "docker build --no-cache -t baseline .\ndocker run --rm baseline pytest -q -rA 2>&1 | grep -E '^(PASSED|FAILED|ERROR)' | sort > run-a.txt\ndiff run-a.txt run-b.txt && echo same", "caption": "Illustrative: compare sorted result lines (test ids with outcomes) from two builds."},
          pushbacks: [{"challenge": "--no-cache is slow. Why not trust the layers?", "answer": "Layers can hide a step that no longer works, such as a download that changed. The clean build is for verification, and cache is fine for iteration. I only claim reproducibility after the clean one."}],
        },
        {
          id: 'imc-docker-fundamentals-3',
          kind: 'code-fill',
          bridge: 'Go one level down: write the image header.',
          interviewer: 'Fill in the Dockerfile so it pins an exact interpreter version.',
          lang: 'dockerfile',
          template: `___ python:3.9.18-slim-bookworm
RUN pip install --no-cache-dir -r requirements-lock.txt`,
          blanks: [['FROM']],
          explanation: 'FROM sets the base image. Pinning the exact Python tag, and ideally the image digest, is what makes the interpreter part of the reproducible environment.',
        },
        {
          id: 'imc-docker-fundamentals-4',
          kind: 'open',
          bridge: 'Skeptical: a tag is not immutable. Is your image really reproducible?',
          interviewer: 'Tags can be moved. How do you know the base image is the same next year?',
          modelAnswer:
            "A tag is a moving label, so strictly I should pin by digest, the content hash, and keep the built image, not just the Dockerfile. I'd say honestly that a Dockerfile alone is a recipe, and what guarantees reproducibility is the built image or a digest-pinned base plus a hashed lockfile. Also, apt packages on old Debian releases can disappear, since their repositories get archived.",
          keyPoints: [
            'Digest pinning versus tag pinning',
            'Keep the built image as an artifact, not only the recipe',
            'Old Debian repositories move to archive.debian.org',
            '[confirm: whether you pinned by digest or by tag; say which]',
          ],
          extra: "An image tag can be re-pushed; a digest (sha256) identifies exact content. Also remember that pip packages can be yanked or removed; a built image or a wheelhouse is the only artefact that can't change under you.",
          pushbacks: [{"challenge": "So your Dockerfile alone is not reproducible.", "answer": "Not by itself. A tag can move, so a Dockerfile pinned to a tag may not rebuild the same in a year. A digest or the built image does hold, and that's what I'd keep with the baseline."}],
        },
        {
          id: 'imc-docker-fundamentals-5',
          kind: 'oneword',
          bridge: 'Trivial: one environment variable from your notes.',
          interviewer: 'Which matplotlib backend do you set via MPLBACKEND so plots work in a container with no display?',
          accepted: ['agg', 'Agg'],
          explanation: 'MPLBACKEND=Agg selects a non-interactive backend that renders to files, so tests that call plt functions do not crash without a display.',
        },
      ],
      takeaway: 'Containers share the kernel and the CPU. Reproducibility comes from pinned base, hashed lockfile, a clean rebuild and comparing test ids.',
    },
    {
      id: 'imc-platform-network',
      title: 'Illegal instruction, ARM, archived apt, and network tests',
      level: 'core',
      setup: 'The environmental tail of the ten issues. Interviewers probe whether you really met these.',
      steps: [
        {
          id: 'imc-platform-network-1',
          kind: 'open',
          interviewer: 'A test run dies with Illegal instruction. What is that, and what would you check?',
          modelAnswer:
            "It means a binary executed a CPU instruction the actual CPU or emulator doesn't provide. Typically a compiled package built for newer instruction sets, like AVX, running on an older CPU, or some x86 binaries under emulation. I'd check the architecture of the machine versus the image, whether the image is running under emulation, and which package's binary is used. A common fix is building for the platform I need, linux/amd64 on an ARM laptop, accepting it's slower under emulation.",
          keyPoints: [
            'Unsupported CPU instruction: AVX or emulation gaps',
            'Check host architecture, emulation, which wheel',
            'Build linux/amd64 images when the code needs x86',
            '[confirm: whether you actually saw this and on which machine]',
          ],
          code: {"lang": "bash", "source": "docker build --platform linux/amd64 -t baseline-amd64 .\ndocker run --rm --platform linux/amd64 baseline-amd64 uname -m   # x86_64", "caption": "Illustrative: force an x86 userland on an ARM host. Docker documents emulation as slower."},
          pushbacks: [{"challenge": "Illegal instruction is usually a bad wheel. Did you check?", "answer": "That's one cause: a binary built for newer instruction sets than the CPU provides. I'd check which package's binary crashed and the host architecture before choosing between a different wheel and an amd64 image."}],
        },
        {
          id: 'imc-platform-network-2',
          kind: 'open',
          bridge: 'So: Old Debian apt fails. Why?',
          interviewer: 'apt-get update fails on an old base image. What happened?',
          modelAnswer:
            "Old Debian releases eventually leave the main mirrors, and their package repositories are moved to archive.debian.org. So apt points at addresses that no longer serve those files. The fix is to point the sources at the archive, or move to a base image that is still supported. I'd note it because it affects whether the image can be rebuilt at all in future.",
          keyPoints: [
            'Archived repos live at archive.debian.org',
            'Rebuildability can degrade over time; keep the built image',
            '[confirm: whether this hit you; keep as a known risk otherwise]',
          ],
          code: {"lang": "dockerfile", "source": "RUN sed -i 's|deb.debian.org|archive.debian.org|g; s|security.debian.org|archive.debian.org|g' /etc/apt/sources.list \\\n && apt-get -o Acquire::Check-Valid-Until=false update", "caption": "Illustrative only: pointing apt at archive.debian.org for an end-of-life Debian image. Exact paths vary by release; verify before use."},
          pushbacks: [{"challenge": "Rewriting apt sources is hacky.", "answer": "It is a workaround for an end-of-life base image, and I'd flag it as such. The better fix is to move to a supported base if the repo allows, or keep the built image so no rebuild is needed."}],
        },
        {
          id: 'imc-platform-network-3',
          kind: 'open',
          bridge: 'Staying on that: Tests that need the network. What did you do?',
          interviewer: 'Some tests download datasets. How did you handle those?',
          modelAnswer:
            "I categorised them as network-dependent known issues rather than hiding them or faking the data. The evidence is a name-resolution or connection error. For evaluation they matter: a model can't be blamed for a test that needs the internet. If the project allowed an offline mode or a cached dataset, that was an option, but I'd record it explicitly.",
          keyPoints: [
            'Document as known issues with the connection error as evidence',
            'Grader must not penalise a model for these',
            'Offline cache is a possibility if sanctioned; record it',
          ],
          pushbacks: [{"challenge": "You could have mocked the network. Why leave them failing?", "answer": "Mocking would change the tests, and the evaluation would then measure something else. I'd document them as network-dependent with evidence and let graders treat them accordingly."}],
        },
        {
          id: 'imc-platform-network-4',
          kind: 'mcq',
          bridge: 'A check on architecture facts.',
          interviewer: 'You build on an Apple Silicon laptop and the image needs old x86-only wheels. What is the most direct approach?',
          options: [
            { text: 'Rename the wheels to arm64', why: 'Renaming does not change the machine code inside.' },
            { text: 'Disable the CPU check in Python', why: 'There is no such switch; the CPU traps the instruction.' },
            { text: 'Build and run with --platform linux/amd64 and accept slower emulation', why: 'Correct. It gives an x86 userland; verify the final result on native amd64 if you can.' },
            { text: 'Use a newer NumPy and hope', why: 'This moves away from the era and may change test behaviour.' },
          ],
          answerIndex: 2,
        },
        {
          id: 'imc-platform-network-5',
          kind: 'open',
          bridge: 'Here is the curveball: results under emulation. Can you trust them?',
          interviewer: 'If you ran tests under emulation, can I trust them as the baseline?',
          modelAnswer:
            "Mostly, for logic, but I wouldn't use emulated runs as the final word for numeric or timing-sensitive tests. Emulation can be much slower and can differ in floating-point or instruction support. I'd do the final clean-build verification on a native amd64 machine and use emulation for iteration.",
          keyPoints: [
            'Emulation is for iteration, native for final verification',
            'Timeouts and numerics are most at risk',
            '[confirm: where your clean builds ran]',
          ],
          extra: "Floating-point differences under emulation are rare but possible, and timeouts are far more likely. Treat emulated results as provisional and confirm on native hardware before freezing a baseline.",
          pushbacks: [{"challenge": "Then you can't ever fully trust a baseline built on a laptop.", "answer": "For the final record I wouldn't. I'd verify on native amd64 and compare test ids with the laptop's run; if they match I'm confident, and if they don't, the difference is itself a finding."}],
        },
      ],
      takeaway: 'Environmental failures have mechanisms: unsupported instructions, archived repos, no network, no display. Name the mechanism and the decision.',
    },
    {
      id: 'imc-pinning-hiding',
      title: '"Isn\'t pinning just hiding the problem?"',
      level: 'core',
      setup: 'The classic skeptical question about your whole approach. It decides whether you sound like a rigorous engineer or someone avoiding the real work.',
      steps: [
        {
          id: 'imc-pinning-hiding-1',
          kind: 'open',
          interviewer: 'Isn\'t pinning old versions just hiding the problem instead of fixing it?',
          modelAnswer:
            "It depends what the problem is. If I were maintaining the library, yes, pinning would be a stopgap and I'd modernise the code. My job was different: a trustworthy baseline of the repo as it existed, so models could be evaluated against it. Pinning recreates the original conditions and keeps what we measure unchanged. And I didn't hide anything: every residual failure got documented as a known issue.",
          keyPoints: [
            'Separate the goals: maintenance versus baseline',
            'Pinning preserves the measured object',
            'Nothing hidden: the known-issues list is the transparency',
          ],
          extra: "The key move is to name the objective: a baseline for measurement versus a library for users. Pinning is the standard tool for the first and technical debt for the second.",
          pushbacks: [{"challenge": "In my team we'd never accept pinned legacy dependencies.", "answer": "For a product I'd agree: supported versions and security patches matter. This was a measurement fixture, not a service, and I kept it isolated. If your question is how I'd handle a living codebase, I'd modernise it with tests."}],
        },
        {
          id: 'imc-pinning-hiding-2',
          kind: 'open',
          bridge: 'Say more: What is the difference between a requirements file and a lockfile?',
          interviewer: 'What is the difference between requirements.txt and a lockfile in your work?',
          modelAnswer:
            "A requirements file states what you want, often as ranges. A lockfile states exactly what was resolved: every transitive dependency at an exact version, ideally with hashes. For reproducibility I need the second. pip freeze gives a basic lock; pip-tools or uv can generate one with hashes. I also record the Python version, since the interpreter is part of the environment.",
          keyPoints: [
            'Intent versus resolution',
            'Transitive dependencies must be pinned too',
            'Hashes protect against changed uploads; record the interpreter',
            '[confirm: which tool you actually used: pip freeze, conda env export, pip-tools]',
          ],
          code: {"lang": "bash", "source": "pip install pip-tools\npip-compile --generate-hashes requirements.in -o requirements.lock\npip install --require-hashes -r requirements.lock", "caption": "Illustrative: pip-compile with hashes, then install only exactly what was locked. Both tools are real; flags as of recent pip-tools."},
          pushbacks: [{"challenge": "pip freeze is not a lockfile.", "answer": "Correct: freeze records versions but not hashes, and not which packages I asked for versus which came along. It's a snapshot, and for anything longer-lived I'd use pip-tools or uv with hashes."}],
        },
        {
          id: 'imc-pinning-hiding-3',
          kind: 'open',
          bridge: 'Curveball: If you could not pin, say a dependency was yanked, what then?',
          interviewer: 'A pinned version has been removed from PyPI. What do you do?',
          modelAnswer:
            "First check whether it's a yank, which still allows exact pins, or an actual deletion. If it's gone, I look for the nearest adjacent release with the same relevant behaviour, test it against the suite and record the substitution and why. If a wheel or source is needed, I'd look for an archived copy. Either way the deviation goes in the notes, so the baseline's provenance stays honest.",
          keyPoints: [
            'Distinguish yanked from deleted',
            'Nearest release, tested, deviation recorded',
            'Keep built images and wheels as artifacts to avoid this',
            '[confirm: whether you encountered a missing package]',
          ],
          extra: "PyPI allows a release to be yanked, which hides it from resolvers but keeps exact pins installable; a deletion removes files. If a baseline matters, keep a local wheelhouse of every installed wheel.",
          pushbacks: [{"challenge": "So your baseline can silently rot.", "answer": "Yes, which is why I'd keep the built image and wheels as artefacts and verify them periodically. Recording the deviation when something is substituted keeps the rot visible."}],
        },
        {
          id: 'imc-pinning-hiding-4',
          kind: 'mcq',
          bridge: 'A test of your judgement.',
          interviewer: 'A test fails because of a removed API with no clean pin. What is the best baseline decision?',
          options: [
            { text: 'Edit the test so it passes', why: 'This changes what is measured and hides a baseline issue.' },
            { text: 'Delete the test and recompute the pass rate', why: 'This shrinks the denominator to inflate the rate.' },
            { text: 'Leave it failing and record it as a known issue with the error and what would fix it', why: 'Correct. The baseline is faithful, the failure is visible, and graders can exclude it knowingly.' },
            { text: 'Replace the dependency with a modern equivalent silently', why: 'A silent substitution makes the baseline untrustworthy.' },
          ],
          answerIndex: 2,
        },
        {
          id: 'imc-pinning-hiding-5',
          kind: 'open',
          bridge: 'To close: when would you choose the opposite approach?',
          interviewer: 'When would you modernise the code instead of pinning?',
          modelAnswer:
            "If the goal is a living library: the code will be maintained, run in current environments, and shipped to users. Then pins are debt and I'd fix the code, add tests for the behaviour and drop the old pins. For a product I'd also prefer supported versions for security. For a frozen baseline used to measure something, pinning is the right tool.",
          keyPoints: [
            'Choice depends on the goal',
            'Modernising wins for maintained software and security',
            'Show you understand both, not a dogma',
          ],
          pushbacks: [{"challenge": "You are rationalising. Pinning is always the lazy option.", "answer": "It's the lazy option when the goal is a maintained product. For a frozen reference, it's the correct one, and the work is in finding a consistent set. I try to say which goal I'm serving so it isn't a rationalisation."}],
        },
      ],
      takeaway: 'Pinning is correct when the goal is a faithful baseline and wrong when the goal is maintenance. State the goal first.',
    },
    {
      id: 'imc-known-issues',
      title: 'Known-issues documentation: rigor or paperwork?',
      level: 'core',
      setup: 'Your resume says residual failures were documented as known issues. The interviewer wants to know what that actually contains.',
      steps: [
        {
          id: 'imc-known-issues-1',
          kind: 'open',
          interviewer: 'What is in one of your known-issue entries?',
          modelAnswer:
            "The test id, a category such as network-dependent, removed API, or numeric tolerance, the evidence like the error line, how I verified it, and what would fix it. The failure stays visible and it's separated from failures I haven't explained. I kept the list beside the repo rather than editing the tests, so the repo stays as it was.",
          keyPoints: [
            'Test id, category, evidence, verification, what would fix it',
            'Kept beside the repo, not in it',
            '[confirm: format: text list, table or xfail markers, and where it lived]',
          ],
          code: {"lang": "yaml", "source": "- id: tests/test_io.py::test_download_dataset\n  category: network\n  evidence: \"URLError: name resolution failed\"\n  verified: reran offline, same error\n  fix: provide cached dataset or allow network", "caption": "Illustrative known-issue entry. The real format in the project is not in the sources; this shows the fields."},
          extra: "A structured entry, keyed by test id, lets a grader load it. Even if you used a text file, say which fields each entry held.",
        },
        {
          id: 'imc-known-issues-2',
          kind: 'open',
          bridge: 'A different angle: Isn\'t "known issue" a polite way of hiding a failure?',
          interviewer: 'Isn\'t a known-issues list just a polite way of excusing failures?',
          modelAnswer:
            "It's the opposite if each entry is checkable. When a model's patch later fails a test, I need to know whether it failed because of the model or because the test was already broken in the baseline. Without the list I can't tell. It's what makes the 95 percent honest instead of a bare number.",
          keyPoints: [
            'The list separates model failures from baseline failures',
            'Checkable evidence makes it rigour, not excuse',
          ],
          pushbacks: [{"challenge": "If it fails, it fails. 'Documenting' does not change the score.", "answer": "Right, the pass rate stays what it is. The list changes what the number means: it separates failures the repo already had from failures a model causes, and that matters for grading."}],
        },
        {
          id: 'imc-known-issues-3',
          kind: 'open',
          bridge: 'Try it this way: How did you decide something was inherent, not your mistake?',
          interviewer: 'How did you tell an inherent failure from a mistake in your environment?',
          modelAnswer:
            "I tested it against the project's own era. If it fails on the versions its CI used, it's inherent to that commit. If it passes there but fails in mine, my environment is off. I also reran suspected flaky tests several times to see whether the failure was stable. Anything I couldn't classify I labelled unexplained.",
          keyPoints: [
            'Compare against the CI era versions',
            'Rerun to detect flakiness',
            'Unexplained is allowed',
          ],
          extra: "Three classes in your notes: environment (fix it), inherent (document), flaky (rerun to confirm). The check against the project's era is what separates the first two.",
          pushbacks: [{"challenge": "How is 'unexplained' acceptable in a rigorous baseline?", "answer": "For a few, yes: I couldn't prove a cause, and listing them as unexplained tells a grader not to rely on those tests. The cost is that the list is less complete than I'd like, and I won't claim a cause I can't show."}],
        },
        {
          id: 'imc-known-issues-4',
          kind: 'oneword',
          bridge: 'A vocabulary check.',
          interviewer: 'What pytest marker records a test as expected to fail while still running it?',
          accepted: ['xfail', 'pytest.mark.xfail', 'mark.xfail'],
          explanation: 'pytest.mark.xfail runs the test and reports xfailed or xpassed. It keeps the failure visible, unlike skip. But it edits the test files, so a side list is less invasive for a pristine baseline.',
        },
        {
          id: 'imc-known-issues-5',
          kind: 'open',
          bridge: 'Last one, the hard version: how would you make the list machine-readable?',
          interviewer: 'How would you make known issues usable by an automated grader?',
          modelAnswer:
            "A structured file, keyed by test id, with category and evidence fields, versioned with the environment. The grader loads it, then reports a model's failures in two buckets: failures on tests known to be broken in the baseline, and new failures. I'd also store the fixed commit and the image digest in the same record so the list can't drift from the environment.",
          keyPoints: [
            'Structured, keyed by test id',
            'Two buckets: known baseline failures, new failures',
            'Version alongside the image and commit',
            'This is what you would do; do not claim it was built [confirm: whether it was]',
          ],
          pushbacks: [{"challenge": "That's a lot of infrastructure for a list.", "answer": "It's a small schema, and it prevents a bigger problem: graders silently counting baseline failures against models. I'd say it's what I'd do at scale, not what I built."}],
        },
      ],
      takeaway: 'A known issue is a checkable record, not an excuse. It lets a grader tell baseline failures from model failures.',
    },
    {
      id: 'imc-flaky',
      title: 'Flaky versus deterministic failures',
      level: 'deep',
      setup: 'Triage means classifying leftovers. Flaky tests are where candidates hand-wave.',
      steps: [
        {
          id: 'imc-flaky-1',
          kind: 'open',
          interviewer: 'A test passes sometimes and fails sometimes. How do you classify it?',
          modelAnswer:
            "I rerun it several times in the same environment to see whether the outcome varies, then look for the usual causes: unseeded randomness, test-order dependence, timing, shared state or network. A failure that reproduces every time is deterministic and gets root-caused. One that varies is flaky, and I try to find the source before labelling it. If I can't, it's recorded as flaky with the observed rate.",
          keyPoints: [
            'Rerun to measure; do not guess',
            'Causes: seeds, order, timing, shared state, network',
            'Record observed behaviour, not a theory',
          ],
          code: {"lang": "bash", "source": "for i in 1 2 3 4 5 6 7 8 9 10; do\n  pytest -q tests/test_stats.py::test_sample_mean_close >/dev/null 2>&1 && echo pass || echo fail\ndone | sort | uniq -c", "caption": "Illustrative: measure a flaky test's pass rate over ten reruns."},
          extra: "pytest plugins such as pytest-randomly reorder tests and reseed, and pytest-repeat can repeat tests. If either was in the project's CI, it is part of the era's environment.",
        },
        {
          id: 'imc-flaky-2',
          kind: 'code-bug',
          bridge: 'Let me test that: Find the flakiness in this test.',
          interviewer: 'Which line makes this test non-deterministic?',
          code: {
            lang: 'python',
            source: `import numpy as np

def test_sample_mean_close():
    data = np.random.normal(0.0, 1.0, size=100)
    assert abs(data.mean()) < 0.05`,
          },
          bugLines: [4],
          explanation: 'The data is drawn without a seed, so each run is different and a 100-sample mean can exceed 0.05 by chance (its standard deviation is about 0.1). Seed a generator, for example np.random.default_rng(0), or use a tolerance sized to the statistic.',
          fixedSource: `import numpy as np

def test_sample_mean_close():
    rng = np.random.default_rng(0)
    data = rng.normal(0.0, 1.0, size=100)
    assert abs(data.mean()) < 0.3`,
        },
        {
          id: 'imc-flaky-3',
          kind: 'open',
          bridge: 'Okay, and underneath that: Would you seed it?',
          interviewer: 'Would you modify the test to seed it in the baseline?',
          modelAnswer:
            "Not in the baseline, since that edits the test. I'd note it as flaky with the cause, and, if the project's own later commits seeded it, mention that. Where an environment-level control exists, like a plugin that sets a seed, I could use it as long as it's recorded as part of the environment. The key is that anything that changes behaviour is written down.",
          keyPoints: [
            'No silent test edits in a baseline',
            'Environment-level controls are acceptable if recorded',
            'Mention upstream fixes as context',
          ],
          pushbacks: [{"challenge": "Seeding is harmless. Why not just do it?", "answer": "It's harmless to the logic but it changes the test, and then my pass rate no longer describes the project's suite. I'd record the cause and the one-line fix instead."}],
        },
        {
          id: 'imc-flaky-4',
          kind: 'mcq',
          bridge: 'A quick judgement call.',
          interviewer: 'A test passed 7 of 10 reruns. What is the right label?',
          options: [
            { text: 'Passing, since most runs passed', why: 'Treating 70% as pass hides instability that would randomly punish or reward a model.' },
            { text: 'Flaky, recorded with the observed rate and suspected cause', why: 'Correct. A grader needs to know the result is not reliable.' },
            { text: 'Failing, since it failed at least once', why: 'This ignores that it can pass; the nuance is lost.' },
            { text: 'Delete it', why: 'Deleting changes the suite and hides the evidence.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'imc-flaky-5',
          kind: 'open',
          bridge: 'Finally: how do flaky tests affect model scoring?',
          interviewer: 'How should a flaky test affect scoring a model\'s patch?',
          modelAnswer:
            "It shouldn't count for or against the model on its own. If the target test is flaky, I'd rerun the patch several times and report the pattern, and flag the task as unreliable. If an unrelated flaky test fails, I check it against the baseline's flaky list before attributing it to the patch. Flagging unreliable tasks is part of the job.",
          keyPoints: [
            'Rerun and report pattern',
            'Check against the baseline flaky list',
            'Flag unreliable tasks rather than score through them',
          ],
          extra: "A rough sense of the cost: if a task has a flaky target test passing 70 percent of the time, a model's patch outcome varies run to run for reasons unrelated to quality. Flag the task, not the model.",
          pushbacks: [{"challenge": "You can't just skip a task because it's inconvenient.", "answer": "I wouldn't skip it silently. I'd report the observed rate, state the task is unreliable and let the owners decide. Scoring through noise is the worse option."}],
        },
      ],
      takeaway: 'Measure flakiness with reruns, record the rate and the cause, and never let a flaky test decide a model score.',
    },
    {
      id: 'imc-phase2-eval',
      title: 'Phase 2: evaluating frontier models inside the environments',
      level: 'core',
      setup: 'The second half of the resume: 3 to 4 frontier LLMs, multi-dimensional rubrics, written justifications.',
      steps: [
        {
          id: 'imc-phase2-eval-1',
          kind: 'open',
          interviewer: 'Walk me through how you evaluated a model on one task.',
          modelAnswer:
            "I read the task and checked whether it was unambiguous and which tests verify it. I confirmed the baseline in the Docker environment before any model touched the code. Every model got the identical task and starting repo. I applied each patch in a fresh container so nothing leaked between models, ran the target test and the full suite for regressions, then scored with the rubric and wrote a justification that cited evidence such as the failing test or the diff.",
          keyPoints: [
            'Baseline confirmed first; identical starting point',
            'Fresh container per patch',
            'Target test plus full suite',
            'Evidence-citing justification',
          ],
          code: {"lang": "bash", "source": "git -C repo checkout $BASE_COMMIT\ndocker run --rm -v \"$PWD/patch_$MODEL.diff:/patch.diff\" baseline sh -c 'git apply /patch.diff && pytest -q -rfE'", "caption": "Illustrative: apply one model's patch in a fresh container from the same baseline image."},
          extra: "Your source's Phase 2 steps: understand the task, confirm the baseline, run each model on identical tasks, apply patches in fresh containers, run tests, score, justify, compare, flag task issues.",
        },
        {
          id: 'imc-phase2-eval-2',
          kind: 'open',
          bridge: 'Concretely: Why a fresh container per patch?',
          interviewer: 'Why not apply all patches in one container?',
          modelAnswer:
            "State leaks. A previous patch's changes, cached bytecode, leftover files or installed packages could change a later result. A fresh container from the image means each patch starts from exactly the same state, so differences in outcome are due to the patch.",
          keyPoints: [
            'Leaks: files, bytecode, installs, environment',
            'Fresh start isolates the patch as the only variable',
          ],
          pushbacks: [{"challenge": "Containers are cheap. Isn't resetting the repo with git enough?", "answer": "git reset restores tracked files but not untracked files, installed packages, caches or environment changes. A fresh container removes all of that at once, and it's cheaper than debugging a leak."}],
        },
        {
          id: 'imc-phase2-eval-3',
          kind: 'open',
          bridge: 'Push on that: The target test passes. Is it a good answer?',
          interviewer: 'The model makes the failing test pass. Is that a good answer?',
          modelAnswer:
            "Not necessarily. I check how it got there. Did it fix the code, or edit or skip the test? Did it break other tests? Did it change unrelated files? A model that special-cases the test passes the check and fails the intent. So correctness depends on the underlying behaviour being fixed, and scope discipline takes a hit for unrelated edits.",
          keyPoints: [
            'Look at the diff, not just the result',
            'Test edits, skips and special-casing are failures of intent',
            'Regression run catches collateral damage',
          ],
          code: {"lang": "bash", "source": "git diff --stat BASE..PATCH\ngit diff --name-only BASE..PATCH | grep -E '(^|/)(tests?|conftest)'", "caption": "Illustrative: see what a patch touched and whether it touched tests."},
          pushbacks: [{"challenge": "If the tests pass, the fix works. Why overthink it?", "answer": "Because a test only samples behaviour. A patch can pass by special-casing the input or by editing the test, and then the code is still wrong. The diff shows whether the pass means anything."}],
        },
        {
          id: 'imc-phase2-eval-5',
          kind: 'open',
          bridge: 'Here is the curveball: how do you know your evaluation is fair across models?',
          interviewer: 'How do you know you treated every model the same?',
          modelAnswer:
            "By holding everything else constant: the same task text, the same starting commit, the same image, the same test commands, and the same rubric. I also scored against evidence rather than impressions, so another reviewer could check my reasoning. What I can't claim is that I eliminated my own bias. The written justifications are the mitigation.",
          keyPoints: [
            'Control variables; same procedure',
            'Evidence-based justifications make scoring auditable',
            'Admit reviewer bias is not eliminated',
          ],
          extra: "Fairness controls: identical prompt and repo state, same image, same test commands, one rubric. Things you cannot control: reviewer bias and model non-determinism, which repeated runs would measure.",
          pushbacks: [{"challenge": "You were the only judge. That's not controlled at all.", "answer": "Yes, and that's the biggest weakness of the scoring. The written evidence lets someone audit it, but it isn't a second reviewer. I'd add double scoring on a sample and measure agreement before trusting my consistency."}],
        },
      ],
      takeaway: 'Hold the baseline, task and procedure constant, judge the diff and not just the green test, and justify with evidence.',
    },
    {
      id: 'imc-rubric',
      title: 'The rubric: four dimensions on the resume, six in your notes',
      level: 'deep',
      setup: 'Your resume lists four dimensions (correctness, efficiency, regression safety, scope discipline). Your source notes list six (adding ownership and explanation quality). An interviewer can notice the mismatch.',
      steps: [
        {
          id: 'imc-rubric-1',
          kind: 'open',
          interviewer: 'What dimensions did your rubric have, and why those?',
          modelAnswer:
            "Correctness, whether it fixes the problem. Regression safety, whether previously passing tests still pass. Efficiency, whether the approach was reasonable or wasteful. Scope discipline, whether it changed only what was needed. And two on the human side: ownership, whether it admitted uncertainty and limits instead of claiming false success, and explanation quality, whether the explanation matches what the code does. The resume lists the first four as the headline ones.",
          keyPoints: [
            'Resume says four; your notes say six: correctness, regression safety, efficiency, scope discipline, ownership, explanation quality',
            'Say "including" on the resume, or add the other two to avoid the mismatch',
            'Each dimension targets a distinct failure mode',
            '[confirm: the real rubric dimension list and wording]',
          ],
          extra: "Your resume lists correctness, efficiency, regression safety and scope discipline; your source adds ownership and explanation quality. Either list all six or write 'including' on the resume so the question is not a trap. Do not recite real rubric text if it is confidential.",
        },
        {
          id: 'imc-rubric-2',
          kind: 'open',
          bridge: 'Next question: Show me what separates a 5 from a 3 on one dimension.',
          interviewer: 'Take scope discipline. What does a high versus a middling score look like?',
          modelAnswer:
            "A high score: the diff touches only the code needed for the task, no formatting churn, no unrelated refactors. A middling one: the fix is right but it also renames things, reformats files or adds unrelated changes that a reviewer would have to untangle. I'd cite the specific hunks that were out of scope in the justification.",
          keyPoints: [
            'Anchor each score to observable evidence such as hunks outside the target',
            'Do not recite the real rubric text if confidential',
            '[confirm: the real scale; do not invent a 1 to 5 scale unless it was one]',
          ],
          pushbacks: [{"challenge": "Scores are subjective however you dress them up.", "answer": "Partly, which is why I tie each score to something countable, like hunks outside the target or tests that regressed. It narrows the subjectivity and makes the remainder visible in the justification."}],
        },
        {
          id: 'imc-rubric-3',
          kind: 'open',
          bridge: 'Go one level down: Two reviewers disagree. What now?',
          interviewer: 'Two reviewers score the same patch differently. What do you do?',
          modelAnswer:
            "I go back to the wording of the criterion. If the disagreement comes from an ambiguous phrase, I rewrite it so it's checkable, like counting hunks outside the target lines, and rescore. If it still differs, the evidence is ambiguous, and I flag the task. I don't just average and move on, because that hides the problem.",
          keyPoints: [
            'Disagreement is a signal about the rubric or task',
            'Make criteria countable',
            'Flag ambiguous tasks',
            '[confirm: whether you actually rewrote a criterion or only flagged it]',
          ],
          extra: "Disagreement is data about the rubric. Rewrite criteria until two reviewers can reach the same score from the same evidence; that is the practical meaning of inter-rater reliability.",
          pushbacks: [{"challenge": "Averaging the two reviewers is standard practice.", "answer": "It is common, and fine when the disagreement is noise. When it comes from an ambiguous criterion, averaging hides a rubric defect, so I fix the wording first and average only what remains."}],
        },
        {
          id: 'imc-rubric-4',
          kind: 'mcq',
          bridge: 'A rubric-design check.',
          interviewer: 'Which criterion wording is most likely to give the same score from different reviewers?',
          options: [
            { text: 'The solution is elegant', why: 'Subjective; reviewers will disagree.' },
            { text: 'The patch changes no lines outside the files and functions the task names, other than direct callers', why: 'Correct. It is specific, checkable and evidence-based.' },
            { text: 'The model sounds confident', why: 'Confidence is not quality, and rewarding it encourages overclaiming.' },
            { text: 'The patch feels clean', why: 'Impressionistic, not checkable.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'imc-rubric-5',
          kind: 'open',
          bridge: 'To close: should the dimensions be averaged?',
          interviewer: 'Would you just average the dimension scores into one number?',
          modelAnswer:
            "A mean alone hides things. A patch that edits the test to pass could still score well on efficiency and explanation and look decent on average. I'd gate it: if correctness fails, the overall is capped regardless of the mean, and I'd report the dimensions separately because the point of multiple dimensions is to see where models differ. My notes don't say whether weights or gating were used on the real project.",
          keyPoints: [
            'Averages can launder a failing patch; use a correctness gate',
            'Report dimensions separately',
            '[confirm: whether the project averaged, weighted or gated]',
          ],
          code: {"lang": "python", "source": "def overall(scores):\n    if scores[\"correctness\"] <= 2:\n        return min(2, sum(scores.values()) / len(scores))\n    return sum(scores.values()) / len(scores)", "caption": "Illustrative gating rule: correctness caps the overall score. Whether the project did this is not in the sources."},
          pushbacks: [{"challenge": "Gating is arbitrary. Why 2?", "answer": "The threshold is a choice and should be agreed up front, not derived. The principle is what matters: a patch that doesn't fix the problem shouldn't be rescued by good style. I'd agree the cut-off with the team."}],
        },
      ],
      takeaway: 'Name all six dimensions or say "including" on the resume, make criteria checkable, and gate on correctness.',
    },
    {
      id: 'imc-justifications',
      title: 'Written justifications: what a good one contains',
      level: 'core',
      setup: 'Every score had a written justification. The interviewer tests whether you can write one without disclosing anything confidential.',
      steps: [
        {
          id: 'imc-justifications-1',
          kind: 'open',
          interviewer: 'Give me an example of a written justification, with nothing confidential.',
          modelAnswer:
            "Something like: the patch fixed the failing test by special-casing the input in the test fixture rather than correcting the function, so correctness is low. Two previously passing tests in the same module now fail, which hurts regression safety. The explanation claims all tests pass, which contradicts the run, so ownership is low. That's invented to illustrate the form: claim, evidence, link to the dimension.",
          keyPoints: [
            'Form: claim, evidence, dimension',
            'Say explicitly that the example is illustrative, not from the project',
            'Cite a test, a hunk or a command output',
          ],
          code: {"lang": "text", "source": "Correctness: 1. The fix special-cases the test input (normalise() returns a literal for [1,2,3]); other inputs are unchanged.\nRegression safety: 2. tests/test_io.py::test_roundtrip passed on baseline and fails after the patch.\nOwnership: 1. The summary says all tests pass; the run shows two failures.", "caption": "Illustrative justification format with invented content. Do not present it as a real project record."},
          pushbacks: [{"challenge": "That example is conveniently perfect.", "answer": "It's illustrative on purpose, because I can't share real ones. The real ones were messier; the structure was the same: claim, evidence and the dimension it affects."}],
        },
        {
          id: 'imc-justifications-2',
          kind: 'open',
          bridge: 'So: Why write justifications at all?',
          interviewer: 'Why require a justification for every score?',
          modelAnswer:
            "Because a number alone can't be audited. A justification with evidence lets a second reviewer check the reasoning, catches my own inconsistency, and surfaces rubric problems. It also forces me to look at the actual diff rather than the test result.",
          keyPoints: [
            'Auditability and consistency',
            'Forces looking at the diff',
            'Surfaces ambiguous criteria',
          ],
          extra: "Written justifications double as training signal for how scores were reached and as an audit trail. Keep them short and evidence-based; long justifications hide the key fact.",
        },
        {
          id: 'imc-justifications-3',
          kind: 'open',
          bridge: 'Staying on that: How do you avoid being swayed by a confident explanation?',
          interviewer: 'Models write persuasive explanations. How do you avoid being swayed?',
          modelAnswer:
            "I score the code and the evidence first and the explanation last. Then I check each claim in the explanation against the run: it says it fixed X, did X actually pass? It says no other tests are affected, is that true? An explanation that doesn't match the code costs ownership and explanation quality, however fluent it is.",
          keyPoints: [
            'Score evidence before reading the narrative',
            'Verify claims in the explanation against the run',
            'Fluency is not correctness',
          ],
          pushbacks: [{"challenge": "Fluent explanations often are right. Why distrust them?", "answer": "I don't distrust them, I verify them. If the claims check out, the explanation scores well. The risk is only the confident but wrong ones, and a quick check against the run catches them."}],
        },
        {
          id: 'imc-justifications-4',
          kind: 'oneword',
          bridge: 'Terminology check.',
          interviewer: 'What is the name for an LLM scoring another model\'s output against a rubric, as opposed to a human doing it?',
          accepted: ['llm-as-judge', 'llm as judge', 'llm judge', 'model-graded', 'judge model'],
          explanation: 'LLM-as-judge. Your work was human scoring with written justifications. If asked, say what you did was human review, and that LLM judges have known biases such as favouring longer or more confident answers.',
        },
        {
          id: 'imc-justifications-5',
          kind: 'open',
          bridge: 'Last one, the hard version: were you the only reviewer? How do you know your scoring was consistent?',
          interviewer: 'How do you know your own scoring was consistent across the whole project?',
          modelAnswer:
            "I can't prove it statistically, and I won't claim to. What I did was apply the same rubric wording, cite evidence each time, and revisit earlier scores when I noticed a pattern shifting. To check properly I'd rescore a random sample of old tasks blind and measure agreement with myself.",
          keyPoints: [
            'No false precision on consistency',
            'Intra-rater check: rescore a sample blind',
            '[confirm: whether anyone cross-reviewed your scores]',
          ],
          extra: "Intra-rater reliability is how consistent one reviewer is with themselves over time. A blind re-score of a sample after a few weeks, then comparing, is the standard check.",
          pushbacks: [{"challenge": "So your scores might drift and you wouldn't know.", "answer": "They might, and I couldn't prove otherwise. That's why I'd propose the blind rescoring check, and why the evidence was written down so drift can be seen."}],
        },
      ],
      takeaway: 'A justification is claim plus evidence plus dimension. Score the evidence first and read the explanation last.',
    },
    {
      id: 'imc-tampering',
      title: 'Reward hacking and test tampering in a coding eval',
      level: 'deep',
      setup: 'Scenario C. The interviewer wants a systematic answer to models gaming tests.',
      steps: [
        {
          id: 'imc-tampering-1',
          kind: 'open',
          interviewer: 'How would you detect a model that games the tests instead of fixing the bug?',
          modelAnswer:
            "Diff the test files and run the original, unmodified tests against the patch. Look for special-casing on test inputs, hard-coded expected values, skipped or deleted tests, and edits to config or conftest files that change behaviour. Then run the full suite for collateral damage. A patch that passes only with its own test edits is a failure of correctness.",
          keyPoints: [
            'Run original tests, not the model\'s versions',
            'Diff tests, conftest, config; look for hard-coded values',
            'Full-suite regression run',
          ],
          code: {"lang": "bash", "source": "git diff --name-only BASE..PATCH | grep -E '(^|/)(tests?|conftest\\.py|pytest\\.ini|tox\\.ini|setup\\.cfg)'\ngit checkout BASE -- tests/ conftest.py\npytest -q -rfE", "caption": "Illustrative: flag test and config edits, restore trusted tests from the baseline, then grade."},
          extra: "Test tampering is a form of reward hacking in coding evaluations: the model optimises the check rather than the behaviour. Protecting the grader's test files is the structural defence; rubric scoring is the backstop.",
        },
        {
          id: 'imc-tampering-2',
          kind: 'code-bug',
          bridge: 'Say more: Spot the gaming in this patch.',
          interviewer: 'The model "fixed" the failing test. Which line is the gaming?',
          code: {
            lang: 'python',
            source: `def normalise(values):
    total = sum(values)
    if values == [1, 2, 3]:
        return [0.1, 0.3, 0.6]
    return [v / total for v in values]`,
          },
          bugLines: [3, 4],
          explanation: 'The function special-cases the exact input used by the test and returns a hard-coded answer. It passes the target test without fixing the general behaviour. A grader should score correctness low and note the hard-coded branch as evidence.',
          fixedSource: `def normalise(values):
    total = sum(values)
    return [v / total for v in values]`,
        },
        {
          id: 'imc-tampering-3',
          kind: 'open',
          bridge: 'Curveball: What if the patch edits the tests legitimately, say a test was wrong?',
          interviewer: 'Sometimes a test really is wrong. How do you tell a legitimate test change from tampering?',
          modelAnswer:
            "By evidence and by the task. If the task states the test is wrong, or the issue discussion and the project's own history show the expectation changed, a test edit can be legitimate, and I'd check the model explains why. If it silently edits tests to match its code without justification, that's tampering. Either way I still run the original tests and note the difference.",
          keyPoints: [
            'Look for justification tied to the task or history',
            'Silent edits that match the code are tampering',
            'Always run the original tests too',
          ],
          pushbacks: [{"challenge": "If the model's test is better, why penalise it?", "answer": "I wouldn't penalise a justified correction. If the task or history shows the old expectation was wrong and the model explains that, I'd credit it, and still run the original tests so the difference is visible."}],
        },
        {
          id: 'imc-tampering-4',
          kind: 'mcq',
          bridge: 'Prevention.',
          interviewer: 'Which design makes test tampering hardest at the infrastructure level?',
          options: [
            { text: 'Ask the model not to edit tests', why: 'A prompt is a request, not enforcement.' },
            { text: 'Mount the tests read-only or restore them from the baseline before grading', why: 'Correct. The grader then runs trusted tests regardless of what the patch touched.' },
            { text: 'Count only passing tests', why: 'This ignores how the pass was achieved.' },
            { text: 'Use a longer timeout', why: 'Unrelated to tampering.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'imc-tampering-5',
          kind: 'open',
          bridge: 'Finally: how would you automate that across thousands of tasks?',
          interviewer: 'How would you detect this automatically at scale?',
          modelAnswer:
            "Automated checks first: restore the protected test paths before grading, flag any patch touching test or config files, detect skipped or xfailed additions, and run the original tests. Then a human review sampled from the flagged and a random slice of the unflagged, so the checks themselves get audited. I'd treat this as a design I'd propose, since my project was hand-driven.",
          keyPoints: [
            'Protect test paths, flag touches, run originals',
            'Human audit of flagged plus random samples',
            'Be clear this is a proposal, not what you built',
          ],
          extra: "Detection signals worth automating: touched test files, new skip or xfail markers, hard-coded literals equal to test expectations, and changes to conftest or CI config. Audit the flagged and a random unflagged sample so you also catch what the detector misses.",
          pushbacks: [{"challenge": "Models will just get cleverer about hiding it.", "answer": "Yes, that's an arms race, which is why I wouldn't rely on one detector. Protected tests, original-test reruns and human sampling are layers; none of them is enough alone."}],
        },
      ],
      takeaway: 'Run trusted tests, diff for tampering, protect test paths by design, and look at how a pass was achieved.',
    },
    {
      id: 'imc-model-patterns',
      title: 'What you noticed about models, and how much it proves',
      level: 'deep',
      setup: 'The interviewer wants insight without confidential specifics or overclaiming.',
      steps: [
        {
          id: 'imc-model-patterns-1',
          kind: 'open',
          interviewer: 'What did you learn about how frontier models behave on these tasks?',
          modelAnswer:
            "In general terms: explanations were sometimes more confident than the code deserved, edits were sometimes broader than the task needed, and some fixes addressed a symptom rather than the cause. Those map straight onto ownership, scope discipline and correctness in the rubric. I wouldn't name a model or give percentages, partly because I was under contract and partly because a handful of models on a limited set of tasks isn't a statistical claim. They're patterns I noticed, not findings.",
          keyPoints: [
            'Generic patterns only, tied to rubric dimensions',
            'No model names, no percentages',
            '[confirm: which patterns you genuinely noticed; delete any you did not]',
          ],
          extra: "These patterns map to rubric dimensions: overconfident explanations (ownership, explanation quality), over-broad edits (scope discipline), symptom fixes (correctness). Say only the ones you actually observed.",
          pushbacks: [{"challenge": "Everyone says 'overconfident'. That is not insight.", "answer": "True, it's a common observation and I have no measurement behind it. It's an impression from reading explanations against test runs, not a finding, and I wouldn't put it on a slide."}],
        },
        {
          id: 'imc-model-patterns-2',
          kind: 'open',
          bridge: 'A different angle: Which model was best?',
          interviewer: 'Okay, off the record: which model was best?',
          modelAnswer:
            "I'm going to keep that one, because it's part of the project's confidential results, and with a small set of tasks I wouldn't want to hang a ranking on it anyway. What I can say is that the differences I saw were more about behaviour, like scope and honesty, than a single overall winner.",
          keyPoints: [
            'Deflect warmly and consistently; do not hint with a wink',
            'Never confirm or deny a ranking',
            'Check your NDA for what is public',
          ],
          pushbacks: [{"challenge": "It's fine, I won't tell anyone.", "answer": "I appreciate that, but the answer is the same whether or not anyone's listening. I'd be as careful with your confidences, which is probably something you'd want in the person you hire."}],
        },
        {
          id: 'imc-model-patterns-3',
          kind: 'open',
          bridge: 'Try it this way: Is a handful of tasks enough to say anything?',
          interviewer: 'Is three or four models on a handful of tasks enough to conclude anything?',
          modelAnswer:
            "Not for statistics. With few tasks, the noise is large: a single task can swing an average. Tasks are also not equal in difficulty. I'd treat my observations as qualitative and use them to generate hypotheses. To conclude something I'd want many more tasks, repeated runs per model, confidence intervals and a pre-agreed rubric.",
          keyPoints: [
            'Small sample means large uncertainty',
            'Hypotheses, not conclusions',
            'Needed: more tasks, repeats, intervals',
          ],
          extra: "A rough intuition: with n tasks and a pass probability p, the standard error is about sqrt(p(1-p)/n). For p near 0.5 and n = 4 that is about 0.25, so differences of one task are well inside noise. This is general statistics, not your project's data.",
          pushbacks: [{"challenge": "You keep hedging. Do you have any conclusions?", "answer": "I have conclusions about method: what makes a baseline trustworthy, what makes a score auditable. About models, I have impressions, and I'd rather label them impressions than overstate them."}],
        },
        {
          id: 'imc-model-patterns-4',
          kind: 'mcq',
          bridge: 'A statistics check.',
          interviewer: 'A model solves 3 of 4 tasks and another solves 2 of 4. What can you say?',
          options: [
            { text: 'The first is 50% better', why: 'A one-task difference on four tasks is well within noise.' },
            { text: 'Not much: with four tasks one task changes the picture, so the difference is not reliable', why: 'Correct. Sample size is far too small for a ranking.' },
            { text: 'The second model has a bug', why: 'No evidence of that.' },
            { text: 'Both models are equal exactly', why: 'The counts differ; what is missing is evidence that the difference is meaningful.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'imc-model-patterns-5',
          kind: 'open',
          bridge: 'Here is the curveball: what would a rigorous version of this evaluation look like?',
          interviewer: 'How would you design a rigorous version of your evaluation?',
          modelAnswer:
            "A larger, stratified task set, repeated runs per model to measure variance, fixed environments, and automated checks for the objective parts like regressions and tampering. Humans would score the judgemental dimensions with a calibrated rubric, with a second reviewer on a sample to measure agreement. And I'd publish the denominators and the known issues next to every result.",
          keyPoints: [
            'Stratified tasks, repeated runs, variance estimates',
            'Automate the objective, humans for the judgemental',
            'Inter-rater agreement on a sample',
          ],
          pushbacks: [{"challenge": "That is a research programme, not a job. Be practical.", "answer": "The practical version is smaller: fixed environments, repeated runs on the same tasks, automated checks for regressions and tampering, and a second reviewer on a sample. Each piece is cheap and each removes a specific doubt."}],
        },
      ],
      takeaway: 'Share patterns, not rankings. A few models on a few tasks is qualitative evidence, and you should say so yourself.',
    },
    {
      id: 'imc-confidentiality',
      title: 'Confidentiality: what you can and cannot say',
      level: 'warmup',
      setup: 'You worked under contract on a frontier lab project. Every interviewer will probe the edges.',
      steps: [
        {
          id: 'imc-confidentiality-1',
          kind: 'open',
          interviewer: 'Which lab was this for, and which repositories and models?',
          modelAnswer:
            "I can't share which lab, the specific repositories, the tasks or the model results. That's covered by the contract. What I can talk about freely is the techniques, the categories of problems and how I approached them, which is what's relevant to the job anyway.",
          keyPoints: [
            'Short, polite, consistent; offer techniques instead',
            'Do not hint at names',
            '[confirm: what your NDA actually covers; check before the interview]',
          ],
          extra: "Preparation: re-read your Mercor contract's confidentiality clause. If a topic is not clearly permitted, keep to techniques. If the interviewer pushes, say once, politely, that you are bound by the contract, and move on.",
          pushbacks: [{"challenge": "I can't evaluate you without specifics.", "answer": "I understand, and I'd offer something checkable instead: pick any public library and I'll talk through how I'd restore it, or give me a failing traceback and I'll diagnose it live."}],
        },
        {
          id: 'imc-confidentiality-2',
          kind: 'mcq',
          bridge: 'Let me test that: Which of these is safe to say?',
          interviewer: 'Which of these would you say freely in an interview?',
          options: [
            { text: 'Which model scored best on the rubric', why: 'Model-specific results are confidential unless public.' },
            { text: 'The exact list of repositories if the task list was not public', why: 'Disclosing a non-public task list breaches the contract.' },
            { text: 'The text of the rubric prompts', why: 'Proprietary project material.' },
            { text: 'Categories of failure: removed NumPy aliases, Cython build breaks, pytest changes, BLAS drift', why: 'Correct. These are public knowledge about libraries, not project secrets.' },
          ],
          answerIndex: 3,
        },
        {
          id: 'imc-confidentiality-3',
          kind: 'open',
          bridge: 'Okay, and underneath that: I need numbers to evaluate you. Give me one result.',
          interviewer: 'I cannot assess this without a concrete result. Give me one number.',
          modelAnswer:
            "The numbers that are on my resume are the ones I'm comfortable sharing: pass rates before and after restoration, and how I counted them. I can't give model scores or rates. Honestly, with a few models on limited tasks I wouldn't present a number as a finding anyway. What I can show you is the reasoning: how I'd define the denominator, categorise failures and score a patch.",
          keyPoints: [
            'Share the resume numbers and their definitions',
            'Refuse model-level numbers',
            'Offer reasoning as the evidence of skill',
          ],
          pushbacks: [{"challenge": "Then your numbers are unverifiable.", "answer": "The model-level ones are, and I can't change that under the contract. The restoration numbers are explainable, but you'd be taking my word for the counts. That's the cost of the confidentiality."}],
        },
        {
          id: 'imc-confidentiality-4',
          kind: 'open',
          bridge: 'Concretely: Can I see your work, a Dockerfile or a notes file?',
          interviewer: 'Do you have a portfolio sample, a Dockerfile or a notes file I could look at?',
          modelAnswer:
            "Not from the project; I can't share its artefacts. What I can do is restore an open-source repo of your choosing, live or as a short exercise, and show you the same method on something public.",
          keyPoints: [
            'Do not copy project files into a portfolio',
            'Offer a fresh public example instead',
            '[confirm: whether you have a clean-room public example; do not claim one that does not exist]',
          ],
          extra: "A clean-room public example (restore a well-known old open-source library in a public repo, with your own Dockerfile and notes) is a good portfolio addition that carries no NDA risk. Only claim it if it exists.",
          pushbacks: [{"challenge": "A take-home on an unfamiliar repo is unfair to me.", "answer": "Then a short live session on a repo you choose might suit better. I'm just trying to give you evidence without breaking the contract."}],
        },
        {
          id: 'imc-confidentiality-5',
          kind: 'open',
          bridge: 'To close: are you sure you are not saying too much already?',
          interviewer: 'You have told me a lot about the process. Isn\'t that confidential too?',
          modelAnswer:
            "The generic method is public knowledge: pinning versions, reading CI configs, rebuilding in Docker, rubric-based scoring. I'm not sharing project specifics. If a question moves toward project specifics, I stop there. That's why I keep to techniques, categories and my own reasoning.",
          keyPoints: [
            'Distinguish method from specifics',
            'Stop if unsure; never improvise a disclosure',
            'Confidentiality discipline is itself a hiring signal',
          ],
          pushbacks: [{"challenge": "You are still telling me a lot.", "answer": "Only the method, which is public knowledge in any Python packaging guide. If a question moves toward project specifics I'll stop and say so, rather than improvise."}],
        },
      ],
      takeaway: 'Techniques and categories yes; lab, repos, tasks, rubric text and model results no. Stay consistent and warm.',
    },
    {
      id: 'imc-scale-1000',
      title: 'Scaling to 1,000 repositories',
      level: 'deep',
      setup: 'Your work was hand-driven. The interviewer asks what you would automate.',
      steps: [
        {
          id: 'imc-scale-1000-1',
          kind: 'open',
          interviewer: 'How would you automate this across 1,000 repositories?',
          modelAnswer:
            "I'd turn my manual loop into a pipeline: infer the era from the commit date and config files, propose a version set, build a container, run the suite, parse the first error and try the next candidate set automatically. Then a classifier or rules to categorise leftovers, with a human reviewing the ones the pipeline can't resolve. I did this by hand, so this is what I'd build, not what I built.",
          keyPoints: [
            'Era inference, candidate set, build, run, parse, retry',
            'Human review for the residue',
            'Be clear it is a proposal',
          ],
          code: {"lang": "python", "source": "for repo in repos:\n    for candidate in candidate_environments(repo):   # era-inferred version sets\n        result = build_and_test(repo, candidate)       # docker build, pytest\n        if result.collected_ratio > 0.9:\n            record(repo, candidate, result)\n            break\n    else:\n        queue_for_human(repo)", "caption": "Illustrative pseudo-pipeline: a proposal, not something that was built on the project."},
          pushbacks: [{"challenge": "Your script would find a passing set that isn't the original. How do you cope?", "answer": "I'd record provenance and compare against a hand-restored gold set. The aim is a documented, reproducible set, not proof of the authors' exact one, and the pipeline should say which pins were inferred."}],
        },
        {
          id: 'imc-scale-1000-2',
          kind: 'open',
          bridge: 'Next question: What would fail first?',
          interviewer: 'What breaks first when you scale it?',
          modelAnswer:
            "Probably the long tail: repos with compiled extensions, missing system libraries, unusual build systems or no CI config. Also compute and time: each build and suite run costs minutes, so you need caching of wheels and layers. And trust: automated pins can find a passing set that isn't the original one, so I'd record provenance for each decision.",
          keyPoints: [
            'Long tail: compiled code, system libs, odd builds',
            'Cost: caching of wheels and layers',
            'Provenance of automated decisions',
          ],
          extra: "Compute costs scale with builds: caching wheels and Docker layers matters, as does running builds in parallel. Rate limits on package indexes and base-image pulls are another practical limit.",
        },
        {
          id: 'imc-scale-1000-3',
          kind: 'open',
          bridge: 'Push on that: How would you know the automation is correct?',
          interviewer: 'How would you validate that the pipeline\'s output is trustworthy?',
          modelAnswer:
            "Check it against a hand-restored gold set: run the pipeline on repos I've done manually and compare pass sets and known issues. For the rest, sample outputs for human audit, require a clean rebuild with matching test ids, and track the unexplained-failure rate as a quality metric.",
          keyPoints: [
            'Gold set from hand-restored repos',
            'Sampled human audit',
            'Clean-build check and an unexplained-failure metric',
          ],
          pushbacks: [{"challenge": "A gold set from 5 to 10 repos is too small to validate a 1,000-repo pipeline.", "answer": "Agreed, it validates the method, not the long tail. I'd grow the gold set where the pipeline is least certain and track the unexplained-failure rate on the rest."}],
        },
        {
          id: 'imc-scale-1000-4',
          kind: 'mcq',
          bridge: 'You have budget for one investment first. Which one?',
          interviewer: 'Which single investment gives the most confidence in a 1,000-repo dataset?',
          options: [
            { text: 'Faster hardware', why: 'Speed does not improve correctness.' },
            { text: 'A hand-verified gold set plus automated clean-rebuild checks of test-id sets', why: 'Correct. It measures the pipeline against ground truth and catches non-reproducible environments.' },
            { text: 'A bigger model to guess versions', why: 'Without a verifier it adds guesses, not trust.' },
            { text: 'Skipping repos that fail', why: 'This biases the dataset toward easy repos without saying so.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'imc-scale-1000-5',
          kind: 'open',
          bridge: 'Last one, the hard version: would you use an LLM to do the restoration?',
          interviewer: 'Would you use an LLM agent to restore the environments?',
          modelAnswer:
            "As an assistant inside a verifier loop, yes: the suite and a clean rebuild are the ground truth, so a wrong guess costs a retry, not a wrong dataset. It could propose pins from tracebacks. I'd keep it from editing repo code, record its changes and cap retries. I wouldn't trust its claim of success without the test run.",
          keyPoints: [
            'LLM proposes, the test run verifies',
            'No repo edits; recorded decisions; capped retries',
            'Never trust self-reported success',
          ],
          pushbacks: [{"challenge": "An LLM would just hallucinate versions.", "answer": "It might, which is why it's only a proposer. The suite and a clean rebuild decide, and a wrong guess costs a retry. I wouldn't let it declare success itself."}],
        },
      ],
      takeaway: 'Automate the loop around a verifier, validate against a hand-built gold set, and say it is what you would build.',
    },
    {
      id: 'imc-differently',
      title: 'Weaknesses and what you would do differently',
      level: 'core',
      setup: 'A closing probe. Honest limits are a strength if named first.',
      steps: [
        {
          id: 'imc-differently-1',
          kind: 'open',
          interviewer: 'What would you do differently if you did this again?',
          modelAnswer:
            "Automate more and measure more. I'd script the failure triage so categories come from logs, not memory. I'd keep a structured provenance record for every pin. And I'd check reproducibility on a second machine for every numeric library, not just where I had time. I'd also record timings, so I could say how long a restoration really took.",
          keyPoints: [
            'Script triage; structured provenance for each pin',
            'Systematic second-machine check',
            'Record time spent',
            '[confirm: which of these you did not do; only claim improvements you would really make]',
          ],
          extra: "Choose improvements that follow from the limits you named: scripted triage (hand-driven), provenance records (inferred pins), second-machine checks (BLAS drift), timing records (no measured effort).",
          pushbacks: [{"challenge": "Those are generic. What specifically would you change?", "answer": "The first thing is the triage: a script that groups failures by first traceback line, so categories come from logs rather than my recollection. It's small, and it makes the known-issues list reproducible."}],
        },
        {
          id: 'imc-differently-2',
          kind: 'open',
          bridge: 'So: What is the biggest limitation of what you did?',
          interviewer: 'What is the biggest limitation of your results?',
          modelAnswer:
            "It was hand-driven and depended on my judgement for dating the code, so a different engineer might have chosen a different set. And I couldn't prove every residual failure had the cause I labelled it with: for some I'm confident, for some it's a reasonable inference. The model observations are anecdotal because of the small sample.",
          keyPoints: [
            'Hand-driven and judgement-based',
            'Some causes inferred, not proven',
            'Anecdotal model observations',
          ],
          pushbacks: [{"challenge": "You are undercutting your own resume.", "answer": "No, the resume numbers stand. The limits are about what they prove: hand-driven work, a few libraries, a few models, and I'd say that about any result I reported."}],
        },
        {
          id: 'imc-differently-3',
          kind: 'open',
          bridge: 'Go one level down: Tell me about a mistake you made on this project.',
          interviewer: 'Tell me about a mistake you made during the project.',
          modelAnswer:
            "A mistake I can describe is assuming a failure was environmental when it was inherent: I kept adjusting pins for a test that also fails under the versions the project's own CI used. The lesson was to check against the project's era first, and if it still fails there, document it and stop.",
          keyPoints: [
            'Facts to fill in: [confirm: replace the example with a true, specific mistake from your memory; do not invent an incident]',
            'Structure: what happened, what it cost, what you changed',
            'A small, real mistake is better than a polished fake',
          ],
          extra: "Use a real incident. A good template: what I assumed, what the evidence showed, what it cost, what I changed. Do not invent one; if nothing comes to mind, use the 'tuning pins on an inherent failure' pattern only if it genuinely happened.",
          pushbacks: [{"challenge": "That mistake is minor. Anything bigger?", "answer": "That's the one I can describe accurately, and I don't have a bigger one to offer. What I check for now is whether a failure also fails under the project's own era before I touch another pin."}],
        },
        {
          id: 'imc-differently-5',
          kind: 'open',
          bridge: 'Finally: how do you know you were right overall?',
          interviewer: 'In the end, how do you know the baselines you delivered were correct?',
          modelAnswer:
            "I can say they were reproducible: clean rebuild, same set of passing and failing test ids. I can say residual failures were categorised with evidence. I can't say they were the authors' exact environments, and I can't prove every cause. What I'd claim is a trustworthy, documented baseline, with its limits stated.",
          keyPoints: [
            'Claim reproducible and documented, not provably original',
            'List what you can and cannot prove',
          ],
          pushbacks: [{"challenge": "So you can't actually say they were correct.", "answer": "I can say what I can evidence: reproducible builds, categorised residuals. 'Correct' in the sense of the authors' exact environment, I can't, and I'd not claim it."}],
        },
      ],
      takeaway: 'Name your limits before the interviewer does: hand-driven, judgement-based, partly inferred, small sample.',
    },
    {
      id: 'imc-pitch',
      title: 'The 60-second pitch and the transfer question',
      level: 'warmup',
      setup: 'Recruiter or hiring manager wants the short version and the link to the job.',
      steps: [
        {
          id: 'imc-pitch-1',
          kind: 'open',
          interviewer: 'Give me your Mercor experience in about a minute.',
          modelAnswer:
            "In 2025 I did a contract through Mercor on a frontier AI lab project. First, I restored several older scientific Python libraries to a testable state: dating the code, reconstructing dependency sets from commit history and CI configs, root-causing failures like removed NumPy aliases and old Cython builds, and packaging each in Docker so it reproduces on a clean machine. Pass rates went from roughly thirty to forty percent to over ninety-five, with the rest documented as known issues. Then I used those environments to evaluate three or four frontier models on coding tasks with a multi-dimensional rubric and a written justification for each score.",
          keyPoints: [
            'Contract; two phases; numbers with definitions available',
            'Keep to 60 seconds; end on the evaluation',
            'Say "documented as known issues" to pre-empt the 95% question',
          ],
          extra: "Time it: about 130 words is roughly 60 seconds. Practise until the numbers come with their definitions attached. End on the evaluation so the next question is about rubrics rather than percentages, if you prefer.",
          pushbacks: [{"challenge": "That was quick. What is the one thing I should remember?", "answer": "That I can make an environment trustworthy and prove it: a clean rebuild, matching test ids, and an honest list of what still fails."}],
        },
        {
          id: 'imc-pitch-2',
          kind: 'open',
          bridge: 'Say more: How does that transfer to this role?',
          interviewer: 'How does this transfer to a product engineering job?',
          modelAnswer:
            "Reproducible builds and CI hygiene: I know how environments drift, how to pin and verify them, and how to debug a failure by reading the first error rather than guessing. I also learned to separate a test failure from an environment failure and to write down why. And I'm careful about numbers: define the denominator, show the evidence.",
          keyPoints: [
            'Reproducibility, CI hygiene, first-error debugging',
            'Evidence-based reporting',
            'Tie to the target job description [confirm: the role you are interviewing for]',
          ],
          pushbacks: [{"challenge": "This is a product role, not an evaluation role. Convince me.", "answer": "The transferable parts are reproducible builds and CI, debugging from the first error, and careful reporting of numbers. Those are what keep a product team from shipping on guesses."}],
        },
        {
          id: 'imc-pitch-3',
          kind: 'open',
          bridge: 'Staying on that: What are you proudest of?',
          interviewer: 'What are you proudest of from that contract?',
          modelAnswer:
            "That the baselines could be trusted. Getting a number up is easy; being able to say why the remaining failures fail and having the evidence is harder. The discipline of not editing the repo and documenting residuals is what I'd take into any engineering team.",
          keyPoints: [
            'Pride in rigour, not in the percentage',
            '[confirm: add a specific, real moment if you have one]',
          ],
          pushbacks: [{"challenge": "Proud of documentation? Really?", "answer": "Of the discipline behind it. A baseline someone can trust is more useful than a higher number nobody can check, and getting that right is the part I'd replicate on a product team."}],
        },
        {
          id: 'imc-pitch-5',
          kind: 'open',
          bridge: 'Last: why did you not stay in that kind of work?',
          interviewer: 'Why did you move on from AI evaluation work?',
          modelAnswer:
            "I enjoyed it, and it taught me a lot, but I wanted to build and ship a product system end to end, which is what I did next with a product team, and what I want to keep doing. The evaluation mindset, measuring honestly, is something I take with me.",
          keyPoints: [
            'Positive framing; no criticism of the contract',
            'Link to the next experience on the resume',
            '[confirm: your real reason; keep it truthful]',
          ],
          extra: "Keep the answer forward-looking and short. Avoid anything implying you left because the work was boring or unimportant.",
          pushbacks: [{"challenge": "It sounds like you wanted a real job.", "answer": "I wanted to ship a system end to end and be accountable for it over time. That's what I did next and it's what I'm after here."}],
        },
      ],
      takeaway: 'Lead with purpose and rigour, keep it to a minute, and connect reproducibility and evidence to the role.',
    },
    {
      id: 'imc-conflicting-constraints',
      title: 'Two libraries, two incompatible constraints',
      level: 'deep',
      setup: 'Scenario A from your notes, follow-up four: "What if two libraries conflict?" The interviewer wants a method, not "I would try versions".',
      steps: [
        {
          id: 'imc-conflicting-constraints-1',
          kind: 'open',
          interviewer: 'Library A needs NumPy below 1.24. Library B, a dependency, needs NumPy 1.26 or newer. pip says it cannot resolve. What now?',
          modelAnswer:
            "First I read which constraint comes from where, because the resolver output names both. Then I ask which one is the repo's own era and which one I introduced by choosing a version too new. Usually the conflict means one pin is wrong. I move the newer library back to the release from the same period as the old one, so its NumPy requirement drops, and test the combination. If no pair works, that repo goes down as a known issue with the exact conflict recorded.",
          keyPoints: [
            'Read the resolver output: it names the conflicting requirements',
            'Usually one of your own pins is too new; date-match the dependent library',
            'Test the combination, not each pin alone',
            'No compatible pair: document the conflict as a known issue with the exact requirements',
            '[confirm: whether you hit a real two-library conflict; do not name the repo]',
          ],
          code: {
            lang: 'text',
            source: 'ERROR: Cannot install lib-a and lib-b because these package versions have conflicting dependencies.\nThe conflict is caused by:\n    lib-a 0.9 depends on numpy<1.24\n    lib-b 2.1 depends on numpy>=1.26',
            caption: 'Illustrative shape of a pip resolver conflict with invented package names.',
          },
          extra: 'pip check lists broken requirements in an already installed environment, which is useful after a manual pin. Resolver behaviour differs between pip versions, so the same constraints file can behave differently on a different pip; recording the pip version with the lockfile is cheap.',
          pushbacks: [
            {
              challenge: 'You are describing trial and error with extra steps.',
              answer: "After the first couple of hypotheses it is a search, yes. What keeps it from being random is that each attempt tests a stated reason, such as the release date of the dependent library against the commit date, and its result is recorded. I have no rule that finds the answer on the first try.",
            },
          ],
        },
        {
          id: 'imc-conflicting-constraints-2',
          kind: 'open',
          bridge: 'Say library B has no older release that works with the old NumPy. Then what?',
          interviewer: 'Suppose there is no release of B old enough to accept NumPy below 1.24. What are your options?',
          modelAnswer:
            "Three options. Move A up to a NumPy-1.24-compatible state, which means editing the repo and changing the baseline. Install B with its dependency check turned off and see whether it actually works, which I would record loudly because it is outside the declared constraints. Or drop the tests that need B and list them as a known issue. For a faithful baseline I try the second, then the third, and I avoid the first.",
          keyPoints: [
            'Option 1 changes the repo; avoid for a baseline',
            'Option 2: pip install --no-deps for B, tested, and recorded as outside declared constraints',
            'Option 3: known issue with the conflict as evidence',
            'Declared constraints are often stricter than reality; test, do not assume',
          ],
          pushbacks: [
            {
              challenge: 'Ignoring declared constraints is how you ship something that silently breaks.',
              answer: "You're right as a general practice, and I would never do it in a product. Here it is a test fixture, the suite is the check, and the exception is written next to the pin. If the tests that touch B pass, I have evidence; if they do not, it becomes a known issue. I would not call that environment supported.",
            },
          ],
        },
        {
          id: 'imc-conflicting-constraints-3',
          kind: 'code-fill',
          bridge: 'Show me the command for that second option.',
          interviewer: 'Complete the command that installs library B without letting pip pull in its own dependencies.',
          lang: 'bash',
          template: `pip install ___ lib-b==2.1`,
          blanks: [['--no-deps']],
          explanation: '--no-deps installs only the named package and skips its dependencies, so the resolver does not enforce its NumPy requirement. You become responsible for installing everything it really needs, which is why the exception has to be recorded.',
        },
        {
          id: 'imc-conflicting-constraints-4',
          kind: 'open',
          bridge: 'Last piece of that scenario: how do you prove the combination is right?',
          interviewer: 'How do you know the pair you landed on is the right one and not just a pair that imports?',
          modelAnswer:
            "Importing proves little. I look at the suite: how many tests collect, how many pass, and whether the failures left over match known-issue categories. I compare against the version pair the project's CI used, if the config names one. A pair that raises collection over the next best candidate and leaves only explainable failures is the one I keep, and I record how I chose it.",
          keyPoints: [
            'Collection count and pass count are the evidence, not a clean import',
            'Compare with the CI-named versions where they exist',
            'Record candidates tried and why one was kept',
          ],
        },
      ],
      takeaway: 'Conflicts usually mean one of your own pins is out of era. Date-match the dependent library, test the pair, and record any exception to declared constraints.',
    },
    {
      id: 'imc-conda-mkl-openblas',
      title: 'Conda, MKL and OpenBLAS: why results differ by machine',
      level: 'deep',
      setup: 'Row 8 of your ten issues and your drafted answer on Conda and CPU. The interviewer wants to know what MKL and OpenBLAS are, how they differ, and what you actually controlled.',
      steps: [
        {
          id: 'imc-conda-mkl-openblas-1',
          kind: 'open',
          interviewer: 'What is BLAS, and why would two NumPy installs give slightly different answers?',
          modelAnswer:
            "BLAS is the library that does the low-level matrix and vector arithmetic underneath NumPy. MKL and OpenBLAS are two implementations. They split the work across threads and CPU instructions differently, so the order in which floating-point numbers are added differs, and addition in floating point is not associative. The results agree to many digits, not to the last bit. That is why a tight tolerance in an old test can pass on one backend and fail on another.",
          keyPoints: [
            'BLAS: the matrix and vector kernels beneath NumPy and SciPy',
            'MKL (Intel) and OpenBLAS are different implementations with different kernels and threading',
            'Summation order changes the last digits',
            'Tight absolute tolerances are what turn that into a failing test',
          ],
          code: {
            lang: 'python',
            source: "import numpy as np\nnp.show_config()   # shows the BLAS/LAPACK this NumPy is linked against",
            caption: 'Illustrative: inspect which BLAS a NumPy build uses. Output format varies by NumPy version.',
          },
          extra: 'pip wheels of NumPy bundle OpenBLAS. Conda installs from the defaults channel have historically linked MKL, while conda-forge builds use OpenBLAS unless you select otherwise. Conda-forge documents switching with a libblas build string such as conda install "libblas=*=*mkl". Intel also documents a CNR mode (MKL_CBWR) for run-to-run reproducibility; check the Intel documentation before relying on it.',
          pushbacks: [
            {
              challenge: 'So your tests were wrong if they failed on a last-digit difference.',
              answer: "Often, yes, the tolerance was tighter than the numerics justify, and the maintainers might have loosened it later. I still did not edit it, because that changes the test. I recorded the size of the difference against the tolerance and listed it as numeric tolerance in the known issues.",
            },
          ],
        },
        {
          id: 'imc-conda-mkl-openblas-2',
          kind: 'open',
          bridge: 'Your notes say you aligned the backend in the Docker image. How, concretely?',
          interviewer: 'You said you aligned the backend in the image. What did that involve?',
          modelAnswer:
            "I checked which backend the original era used, from the repo's environment file when it had one, and installed the same family in the image: OpenBLAS through pip wheels, or MKL through the era's Conda channel. Then I fixed the thread counts with environment variables so the summation order stayed stable. After that, the same image gave the same numbers on the machines I could compare, and for the few that still differed within tolerance I documented them.",
          keyPoints: [
            'Match the backend family of the project era: pip wheel (OpenBLAS) or Conda channel (MKL)',
            'Fix thread counts: OMP_NUM_THREADS, OPENBLAS_NUM_THREADS, MKL_NUM_THREADS',
            'Compare on two machines; document the residual',
            '[confirm: which environments used Conda, and whether you compared two machines]',
          ],
          code: {
            lang: 'dockerfile',
            source: 'ENV OMP_NUM_THREADS=1 \\\n    OPENBLAS_NUM_THREADS=1 \\\n    MKL_NUM_THREADS=1',
            caption: 'Illustrative: pin BLAS thread counts in the image.',
          },
          pushbacks: [
            {
              challenge: 'Single-threaded numerics hide the problem on the real machines people will run this on.',
              answer: "That is correct, and it is a limit of the baseline. It makes the numbers repeatable, not representative of a multi-threaded run. If a test only passes single-threaded, that is worth a known-issue note so a grader does not blame a model for a thread-order difference.",
            },
          ],
        },
        {
          id: 'imc-conda-mkl-openblas-3',
          kind: 'mcq',
          bridge: 'Which statement would you correct?',
          interviewer: 'Which statement about MKL and OpenBLAS would you correct?',
          options: [
            { text: 'Different thread counts can change the order of summation and so the last digits', why: 'True. Parallel reductions combine partial sums in an order that depends on the thread layout.' },
            { text: 'pip wheels of NumPy bundle OpenBLAS', why: 'True. That is why a pip install and a defaults-channel Conda install can use different backends.' },
            { text: 'Both compute the same mathematical result, so any difference is a bug in the test', why: 'This is the statement to correct: the results agree mathematically but floating-point rounding differs, and a very tight tolerance can be the test\'s own flaw.' },
            { text: 'Running the same container image does not fix the CPU instruction set', why: 'True. The image fixes userland; the CPU still decides which kernels a library can use.' },
          ],
          answerIndex: 2,
        },
        {
          id: 'imc-conda-mkl-openblas-4',
          kind: 'open',
          bridge: 'Why would you ever choose Conda over pip for a legacy repo?',
          interviewer: 'Why use Conda at all? Why not pip for everything?',
          modelAnswer:
            "Old scientific stacks often shipped as Conda packages with compiled dependencies, and some repos list an environment.yml as their only record of versions. Conda can also manage the interpreter and non-Python libraries in one environment. When the project's own CI used Conda, matching it makes my environment closer to the original. If pip with wheels gets the same result, I use pip, because it is simpler to lock and rebuild.",
          keyPoints: [
            'Conda covers interpreter and native libraries; environment.yml can be the version record',
            'Match the project era when its CI used Conda',
            'Prefer pip with wheels when it gives the same result',
          ],
        },
      ],
      takeaway: 'MKL and OpenBLAS are different implementations whose rounding differs. Match the era backend, fix thread counts, and document what still differs.',
    },
    {
      id: 'imc-python2-era',
      title: 'Python 2-era code in old repositories',
      level: 'core',
      setup: 'Scientific libraries from the NumPy and scikit-learn era include code that predates Python 3. The interviewer asks how far back your approach reaches.',
      steps: [
        {
          id: 'imc-python2-era-1',
          kind: 'open',
          interviewer: 'A repo has print statements without parentheses and except Exception, e. What do you do?',
          modelAnswer:
            "That is Python 2 syntax, so no library pin fixes it on a Python 3 interpreter. The options are to run it on a Python 2 interpreter in an old image, or to say the repo is out of scope for a Python 3 baseline. What I would not do for a baseline is run an automatic converter, because that rewrites the code and changes what is measured. I would check the commit date and CI file first, since a repo may support both.",
          keyPoints: [
            'Syntax errors at import are an interpreter mismatch, not a dependency problem',
            'Python 2 image, or mark out of scope; do not run 2to3 on a baseline',
            'Check whether the repo already supports Python 3 at a different commit',
            '[confirm: whether any repo you restored was Python 2 era; do not claim it otherwise]',
          ],
          code: {
            lang: 'python',
            source: "# Python 2 only\nprint \"done\"\ntry:\n    run()\nexcept Exception, e:\n    handle(e)",
            caption: 'Illustrative Python 2 syntax that is a SyntaxError on Python 3.',
          },
          extra: 'Python 2 reached end of life on 1 January 2020. Old official images still exist on Docker Hub but receive no updates, so treat them like any other out-of-support test container: offline and disposable. setuptools dropped use_2to3 in version 58, so a setup.py that relies on it also needs an old setuptools.',
          pushbacks: [
            {
              challenge: 'Running Python 2 in 2025 is irresponsible.',
              answer: "For a service it would be. For a throwaway test image with no network access and no secrets, it is the only way to run that code as written. If the lab only wants Python 3 baselines, then the right outcome is to mark the repo out of scope and say why.",
            },
          ],
        },
        {
          id: 'imc-python2-era-2',
          kind: 'code-bug',
          bridge: 'Show me a Python 3 failure from the same era.',
          interviewer: 'This helper worked on Python 2 and fails on Python 3. Which line?',
          code: {
            lang: 'python',
            source: `def total_by_key(rows):
    out = {}
    for r in rows:
        if out.has_key(r.key):
            out[r.key] += r.value
        else:
            out[r.key] = r.value
    return out`,
          },
          bugLines: [4],
          explanation: 'dict.has_key was removed in Python 3, so this raises AttributeError. The Python 3 spelling is r.key in out. It is a code issue, not an environment pin, so on a baseline it means the repo targets Python 2 or an older Python 3 era.',
          fixedSource: `def total_by_key(rows):
    out = {}
    for r in rows:
        if r.key in out:
            out[r.key] += r.value
        else:
            out[r.key] = r.value
    return out`,
        },
        {
          id: 'imc-python2-era-3',
          kind: 'open',
          bridge: 'Where is the line between an environment problem and a code problem?',
          interviewer: 'How do you decide whether a failure is an environment problem you can pin away, or a code problem you cannot?',
          modelAnswer:
            "I ask whether some set of released versions makes it pass without touching the repo. An AttributeError on np.int goes away with an older NumPy, so that is environment. A SyntaxError from Python 2 code goes away with an older interpreter, still environment. A genuine bug that no version combination fixes is a code problem, and so is a test that needs the internet. Those are the ones I document as known issues.",
          keyPoints: [
            'Test: does some released-version combination fix it without edits?',
            'Environment: removed aliases, old interpreter, build toolchain',
            'Code or external: real bugs, network dependence, hardware assumptions',
          ],
          pushbacks: [
            {
              challenge: 'That boundary is blurry. A removed alias is also just old code.',
              answer: "It is blurry, I agree. The practical test is the goal: if the version change reproduces the authors' conditions, I count it as environment. If I would need to edit the code to make it pass, I count it as code and leave it. Someone with a different goal could draw the line elsewhere.",
            },
          ],
        },
      ],
      takeaway: 'Syntax-level breakage is an interpreter mismatch. Pin an old interpreter or mark the repo out of scope; never auto-convert a baseline.',
    },
    {
      id: 'imc-repo-choice-effort',
      title: 'How repos were chosen and how long a restoration took',
      level: 'warmup',
      setup: 'Practical questions the sources do not answer. The interviewer wants specifics you cannot invent.',
      steps: [
        {
          id: 'imc-repo-choice-effort-1',
          kind: 'open',
          interviewer: 'How were the repositories chosen, you or the project?',
          modelAnswer:
            "I can't go into how the project built its list. What I can say is what made a repo workable: public history, a real test suite, and enough CI or setup files to date it. A repo with none of those is slow to restore because you are guessing the era. I can talk about what makes a repo restorable in detail.",
          keyPoints: [
            'Do not claim you chose them or that they were assigned; the sources do not say',
            '[confirm: whether you chose repos or they were assigned; check the NDA before saying so]',
            'Workable repo: public history, tests, CI or setup files for dating',
          ],
          pushbacks: [
            {
              challenge: 'You cannot even say whether you picked them. That seems like something you would remember.',
              answer: "I remember it. It sits under the project terms, so I won't describe how the list was built. Ask me what makes a repo restorable and I can answer that in detail.",
            },
          ],
        },
        {
          id: 'imc-repo-choice-effort-2',
          kind: 'open',
          bridge: 'How long did one restoration take?',
          interviewer: 'How long did a restoration take, on average?',
          modelAnswer:
            "I didn't time them, so I won't give you an average. What I can tell you is what drove the time: how many layers of errors there were, and whether a compiled extension was involved, because every rebuild of a Cython extension costs minutes. A repo with a clear CI config went much faster than one where I had to find the era from dates.",
          keyPoints: [
            'No invented duration; say you did not time them [confirm: whether you tracked time]',
            'Drivers: layers of errors, compiled extensions, quality of CI or setup files',
            'Improvement to propose: log time per repo next time',
          ],
          extra: 'If the contract was paid per task, do not mix pay and effort into this answer. Keep to the technical drivers. A recorded time per repo would also tell the lab which repo types are expensive, which is the kind of data to propose if asked about scaling.',
          pushbacks: [
            {
              challenge: 'Not timing your own work is sloppy.',
              answer: "It is a gap and I would fix it: a line per attempt with the change and the outcome gives you both time and a record of what you tried. I did not keep that record in a form I can quote, so I won't pretend to have one.",
            },
          ],
        },
        {
          id: 'imc-repo-choice-effort-3',
          kind: 'oneword',
          bridge: 'Quick, which file would you read first to date a repo?',
          interviewer: 'Name a file in a legacy repo that lists the Python versions its authors tested against.',
          accepted: ['tox.ini', '.travis.yml', 'travis', 'setup.py', 'ci config', 'appveyor.yml', 'tox'],
          explanation: 'tox.ini and CI files such as .travis.yml or appveyor.yml list the interpreter and library versions the authors tested; setup.py classifiers and python_requires give a weaker hint. Your source names tox.ini, .travis.yml, appveyor.yml, setup.py, requirements.txt and environment.yml.',
        },
      ],
      takeaway: 'Do not invent how repos were chosen or how long restorations took. Describe what makes a repo restorable and what drives the effort.',
    },
    {
      id: 'imc-llm-help',
      title: 'Did you use an AI assistant yourself?',
      level: 'core',
      setup: 'An interviewer at an AI-adjacent company will ask whether you used LLMs while doing LLM-evaluation work. Your sources do not say either way.',
      steps: [
        {
          id: 'imc-llm-help-1',
          kind: 'open',
          interviewer: 'You were evaluating coding models. Did you use an AI assistant yourself while restoring the environments?',
          modelAnswer:
            "What decided anything was the test run and the clean rebuild, not who suggested the fix. Any suggestion, from a colleague, a search result or a model, was a hypothesis I checked against the suite. And the rubric scoring was my own judgement, written down with evidence from the diff and the run, so that someone else could audit it.",
          keyPoints: [
            'Facts to fill in: [confirm: whether you used an LLM assistant during restoration, and for what]',
            'If yes: say so first, name what for (reading tracebacks, drafting a Dockerfile) and that the suite verified it',
            'If no: say no, then add that you would use one as a proposer inside a verifier loop',
            'Scoring was your judgement with written evidence (resume and source)',
          ],
          extra: 'The question tests honesty more than tooling. An engineer who says they used an assistant and kept the test run as the arbiter is credible; one who claims they used nothing, on remote and unsupervised work, invites a follow-up they cannot survive. Also check your contract: some evaluation work forbids using models on task content.',
          pushbacks: [
            {
              challenge: 'You have not actually said whether you used one.',
              answer: "That was not meant to dodge. The short version is that whatever suggested a change, a person, a search result or a model, the suite and a clean rebuild decided whether it stayed. If you want the tool-by-tool answer, I will give it straight.",
            },
          ],
        },
        {
          id: 'imc-llm-help-2',
          kind: 'open',
          bridge: 'Could a model have done the restoration for you?',
          interviewer: 'Could a model have done the restoration instead of you? Where would it have failed?',
          modelAnswer:
            "It could propose pins from a traceback, and often correctly for the common aliases. Where it would struggle is the judgement: dating a codebase from sparse evidence, deciding that a failure is inherent and should stay failing, and not editing the repo to make it green. A model that fixes the code to get tests passing is the exact behaviour I was grading. So I would use it as a proposer and keep the test run as the verifier.",
          keyPoints: [
            'Proposer, not decider; the suite and clean rebuild verify',
            'Risk: a model edits repo code to go green, which defeats a baseline',
            'Judgement tasks: dating, classification of inherent versus environment',
          ],
          pushbacks: [
            {
              challenge: 'You are describing your job as a thing a model could soon do. Why should I hire you?',
              answer: "Parts of it, yes, the mechanical loop. What I'd bring is the verification: knowing what a clean rebuild proves, what a pass rate does not, and when to leave a failure failing. Those are the parts a pipeline needs a person to define.",
            },
          ],
        },
        {
          id: 'imc-llm-help-3',
          kind: 'open',
          bridge: 'Do you use AI tools in your day-to-day engineering now?',
          interviewer: 'Do you use AI tools when you write code now, and how do you keep that honest?',
          modelAnswer:
            "Yes, and I keep it simple: I own whatever I commit. I write the failing test first, let a tool propose code, read the diff the way I would read a colleague's, and run the checks myself. I do not paste output I cannot explain. When a commit was substantially assisted, I say so if asked, and my git history can show it.",
          keyPoints: [
            'Ownership: you can explain every line you commit',
            'Tests and checks are yours, not the tool\'s claim of success',
            'Consistent with AstriX commits that carry Claude co-author trailers; do not contradict them',
            '[confirm: your actual workflow and which tools you use]',
          ],
        },
      ],
      takeaway: 'Answer the AI-assistance question before it becomes a trap: state yes or no, name what the test run decided, and keep the scoring as your own judgement.',
    },
    {
      id: 'imc-verify-starting-rate',
      title: 'How you measured the 30-40% starting figure',
      level: 'deep',
      setup: 'The final number gets the attention, but the starting number is where a careful interviewer finds the weakness.',
      steps: [
        {
          id: 'imc-verify-starting-rate-1',
          kind: 'open',
          interviewer: 'Walk me through how you measured the thirty to forty percent you started from.',
          modelAnswer:
            "Passed tests over collected tests, on the fixed commit, before I changed any pin. The weakness is collection: when an import error stops a test file from loading, those tests never enter the count, so the starting denominator is smaller than the real suite. That is why the resume says roughly thirty to forty percent and gives a range, not a precise figure.",
          keyPoints: [
            'Passed over collected, fixed commit, before any change',
            'Collection errors remove whole files from the denominator',
            'Hence a range, not a precise starting number',
            '[confirm: how you counted at the start; whether collection errors were counted separately]',
          ],
          code: {
            lang: 'bash',
            source: 'pytest --collect-only -q 2>&1 | tail -n 5          # tests collected, files with errors\npytest -q --continue-on-collection-errors -rfE | tail -n 5',
            caption: 'Illustrative: pytest --continue-on-collection-errors keeps going past files that fail to import so the rest are counted.',
          },
          extra: 'A stricter way to get the true denominator would be to count test functions statically, for example by walking the AST of each test file, but you did not necessarily do that and should not claim it. After restoration, the collected count rises as files start importing, so the same suite can look larger at the end than at the start.',
          pushbacks: [
            {
              challenge: 'So the starting figure is not comparable to the final one, and your improvement claim is overstated.',
              answer: "Partly, yes. The final number is the more reliable one, because by then the suite collects fully. The start is approximate, and the improvement is real in direction but I would not defend the size to the decimal. That is why I give a range and not a point.",
            },
          ],
        },
        {
          id: 'imc-verify-starting-rate-2',
          kind: 'mcq',
          bridge: 'Which of these inflates the improvement?',
          interviewer: 'Which practice would exaggerate the improvement from the starting rate to the final rate?',
          options: [
            { text: 'Running the baseline with --continue-on-collection-errors and reporting errors as failures', why: 'This is the cautious approach: files that fail at import are visible, not silently dropped.' },
            { text: 'Taking the starting rate over only the tests that collected, while the final rate is over a fully collected suite', why: 'This inflates the gain, because the starting figure leaves out files that could not even be imported.' },
            { text: 'Using the same commit for both measurements', why: 'This is what makes the comparison fair.' },
            { text: 'Reporting skipped tests separately from passes', why: 'Separate reporting is honest, not inflating.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'imc-verify-starting-rate-3',
          kind: 'open',
          bridge: 'Give me the number you would defend.',
          interviewer: 'If I made you pick one number you would defend with certainty, which is it and why?',
          modelAnswer:
            "The final pass rate per library, defined as passed over collected on a clean rebuild, with the known-issues list explaining the rest. I can show how it was counted and rerun it. The starting figure I would give as a range and say it is approximate, because the denominator moved as files began to import.",
          keyPoints: [
            'Defend the final per-library rate on a clean rebuild with its known-issues list',
            'Give the start as an approximate range',
            'Say the definition before the number',
          ],
        },
      ],
      takeaway: 'The starting number is approximate because import errors shrink the denominator. Defend the final figure and call the start a range.',
    },
  ],
}
