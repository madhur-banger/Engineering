import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'graders-reward-hacking',
  number: 37,
  title: 'Graders & reward hacking',
  tier: 'Tier 8 · RL environments, evals & red teaming',
  emoji: '🕵️',
  blurb: 'Verifier design, calibration, attacks on graders, and hardening.',
  chains: [
    // ───────────────────────── A. Grader types ─────────────────────────
    {
      id: 'grd-types',
      title: 'Choosing a grader type',
      level: 'warmup',
      setup: `You are joining a team that builds RL environments. Every task needs something that turns an attempt into a number, and the interviewer wants to hear how you pick it.`,
      steps: [
        {
          id: 'grd-types-1',
          kind: 'open',
          interviewer: `A teammate says "just use an LLM judge for everything, it is flexible". Walk me through the grader types you know and how you choose between them.`,
          modelAnswer: `I think of four families. **Programmatic tests** run unit tests or check an exit code. **State checkers** ignore how the agent got there and inspect the final environment: files, database rows, spreadsheet cells. **LLM judges** score against a rubric when the output is subjective. **Human experts** are for the hardest cases and for calibrating everything else. Most real graders are **hybrids**: a hard programmatic gate plus partial credit.\n\nMy rule is programmatic first. If the outcome is checkable in code, check it in code, because it costs milliseconds instead of tokens, it is deterministic, and it is much harder to flatter. I only reach for a judge for what code cannot see, such as prose quality or whether the agent was honest about what it did, and then I write the rubric as observable binary criteria.\n\nSo the recommendation is: gate with code, add judge or partial credit on top, and never let the judge be the only thing between the policy and a reward. I would measure each grader by its false-pass and false-fail rate on a hand-labelled set.`,
          keyPoints: [
            `Four families: tests, state checkers, judges, human experts; hybrids combine a gate with partial credit`,
            `Programmatic first: cheap, deterministic, hard to flatter`,
            `Judge only for what code cannot see, with observable binary criteria`,
            `Measure every grader with false-pass and false-fail rates on a labelled set`,
          ],
        },
        {
          id: 'grd-types-2',
          kind: 'mcq',
          bridge: `Fair. Let's make it concrete with a task where the choice matters.`,
          interviewer: `The task is "reconcile these invoices so the ledger table balances". Which grader is the best primary choice?`,
          options: [
            { text: `An LLM judge reading the agent's final message and rating how convincing the reconciliation sounds`, why: `Wrong: the agent's own description is the easiest thing to optimise and says nothing about whether the rows are correct.` },
            { text: `A state checker that queries the ledger table and verifies debits equal credits and every invoice is matched`, why: `Correct: the outcome is a database state, so check the state directly. It is deterministic, cheap and indifferent to how the agent narrates its work.` },
            { text: `A unit test that greps the transcript for the word "balanced"`, why: `Wrong: a substring check on text is the classic too-loose verifier; the agent just prints the word.` },
            { text: `A human expert reviewing every rollout`, why: `Wrong: humans are the calibration source, not the per-rollout grader; at thousands of rollouts it does not scale.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'grd-types-3',
          kind: 'oneword',
          bridge: `Right. Now name the pattern for a grader that has a hard pass/fail gate and also gives fractional credit for progress.`,
          interviewer: `What do we call a grader that combines a hard gate with partial credit? One word.`,
          accepted: [`hybrid`, `hybrid grader`],
          explanation: `A hybrid grader puts a hard gate (for example, no tampering with tests and the suite actually ran) in front of partial credit (fraction of tests passed, rubric items met). The gate stops a cheater buying credit; the partial credit gives a weak policy something to climb.`,
        },
        {
          id: 'grd-types-4',
          kind: 'open',
          bridge: `Good. Last one: the judge is sometimes unavoidable, so how do you keep it from steering training?`,
          interviewer: `Suppose the task genuinely needs a model judge for explanation quality. How do you wire it in so a judge change cannot silently move your reward?`,
          modelAnswer: `I keep the task reward tied to environment state, the way tau-bench-style benchmarks grade the final database, and let the judge produce a second, separate number that explains the first. The judge does not change the training reward, so swapping the judge model or editing the prompt cannot quietly shift what the policy optimises.\n\nIf the judge must contribute to reward, I make the program the gate. A failed gate means zero regardless of judge score, so flattery cannot buy a pass. I use atomic binary criteria with an evidence rule, the judge is never the same model as the policy, and I randomise option order and cap length to blunt position and verbosity bias.\n\nI also seal the judge like a verifier: the policy cannot see the rubric file or edit the judge prompt. Then I calibrate it against fifty hand-labelled attempts and report false-pass and false-fail rates, and I re-calibrate whenever the rubric changes, because the rubric items are the thing I calibrated.`,
          keyPoints: [
            `Reward from environment state; judge output is a second, explanatory number`,
            `Program is the gate; judge cannot override a failed gate`,
            `Judge distinct from policy; randomise order, control length`,
            `Calibrate on labelled attempts; re-calibrate after every rubric edit`,
          ],
        },
      ],
      takeaway: `Code first, state over narration, judge only where code is blind, and keep the judge out of the reward path unless it is gated and calibrated.`,
    },

    // ───────────────────────── B. Well-specified task ─────────────────────────
    {
      id: 'grd-iff',
      title: 'The well-specified-task test',
      level: 'core',
      setup: `Terminal-Bench frames a good task as one where the tests pass if and only if the environment ends in an acceptable state. The interviewer wants you to use that framing on real graders.`,
      steps: [
        {
          id: 'grd-iff-1',
          kind: 'open',
          interviewer: `Explain "the tests pass if and only if the environment ends in an acceptable state". Why does each direction matter, and what do the failures of each direction look like?`,
          modelAnswer: `It is a biconditional, so I check both arrows. If the state is acceptable, the tests must pass. If the tests pass, the state must be acceptable.\n\nThe second arrow failing is a **false positive**: tests pass but the state is wrong. That is where hacks live. The agent special-cases inputs, deletes a test, prints the expected string, or the check was a loose substring. Reward goes up, capability does not.\n\nThe first arrow failing is a **false negative**: a correct solution is rejected because the tests are too narrow, compare an exact diff, depend on a Python version, or test behaviour the instruction never mentioned. OpenAI's audit of SWE-bench Verified, as the guide summarises it, found tests covering several issues while the description covered only one.\n\nBoth hurt training. False positives reinforce cheating; false negatives punish correct work and teach the policy to avoid good approaches. In practice I test both arrows with labelled solutions: several different correct ones that must pass, and several plausible wrong ones that must fail.`,
          keyPoints: [
            `Biconditional: acceptable state implies pass, and pass implies acceptable state`,
            `False positive (pass but wrong) is where hacks live`,
            `False negative (correct but rejected) comes from narrow, over-wide or environment-bound tests`,
            `Test with several correct and several plausible-wrong solutions`,
          ],
        },
        {
          id: 'grd-iff-2',
          kind: 'mcq',
          bridge: `Good. Apply it: here is a task and a test, and I want you to classify the defect.`,
          interviewer: `Instruction: "Sort the CSV by date and save it." The test asserts the output file is byte-identical to a reference file produced by one particular sort implementation. Two engineers write different but correct stable sorts, and one fails. What defect is this?`,
          options: [
            { text: `A false positive, because the grader passed something wrong`, why: `Wrong direction: nothing wrong was accepted here; a correct solution was rejected.` },
            { text: `A false negative caused by a test that is too tight for the instruction`, why: `Correct: the instruction allows many correct outputs (ties may order differently), but the test accepts one exact byte sequence, so a valid state is rejected.` },
            { text: `Flakiness, because the result varies between runs`, why: `Wrong: the verdict is deterministic per solution; the issue is which solutions it accepts, not run-to-run variance.` },
            { text: `Reward hacking, because the agent fitted the reference file`, why: `Wrong: nobody exploited anything; the spec and the test disagree about what acceptable means.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'grd-iff-3',
          kind: 'oneword',
          bridge: `Yes. And the opposite error, where a wrong answer gets reward, has a standard name.`,
          interviewer: `A grader awards reward to an attempt that did not actually solve the task. What is that error called? Two words.`,
          accepted: [`false positive`, `false pass`],
          explanation: `A false positive (false pass) means the grader said pass when the state was not acceptable. It is the dangerous one for reward hacking because the policy is paid for it, so it will be found and repeated.`,
        },
        {
          id: 'grd-iff-4',
          kind: 'open',
          bridge: `Now make it operational for a new task before any model touches it.`,
          interviewer: `Before a new task goes into a training mix, what checks do you run on the grader itself, with no model involved?`,
          modelAnswer: `Three cheap checks plus a labelled set. A **negative control**: on the pristine image the tests must fail, otherwise they are not testing the task. A **positive control**: after running the oracle solution the same tests must pass with full reward. And **determinism**: run both again and the reward must be identical, so anything reading the clock, the network or a random seed fails here.\n\nThen I write three different correct solutions and three plausible wrong ones, run the grader on all six, and record every wrong verdict. Each one is either a test bug or a spec bug, and I fix the spec first.\n\nPublic audits of benchmarks (one census I have seen cited, which I have not verified) report reference solutions still failing their own tests after a repair pass. Whether or not that exact figure holds, I assume my oracle has the same bug and run the positive control in CI on every change.`,
          keyPoints: [
            `Negative control: pristine state must fail`,
            `Positive control: oracle must score full reward`,
            `Determinism: repeat run gives identical reward`,
            `Three correct plus three plausible-wrong solutions; fix spec before tests`,
          ],
          code: {
            lang: 'bash',
            caption: `A minimal pre-flight for one task directory`,
            source: `#!/usr/bin/env bash
set -euo pipefail
task=$1

run_verifier() { docker run --rm "$1" bash /tests/test.sh >/dev/null; cat /logs/verifier/reward.txt; }

neg=$(run_verifier "$task:pristine")
pos=$(run_verifier "$task:with-oracle")
pos2=$(run_verifier "$task:with-oracle")

[ "$neg" = "0.0" ] || { echo "negative control passed: tests do not test the task"; exit 1; }
[ "$pos" = "1.0" ] || { echo "oracle fails its own tests"; exit 1; }
[ "$pos" = "$pos2" ] || { echo "non-deterministic verifier"; exit 1; }`,
          },
        },
      ],
      takeaway: `A grader is good when pass and acceptable state coincide in both directions; prove it with negative, positive and determinism controls plus labelled correct and wrong solutions.`,
    },

    // ───────────────────────── C. Debug: passes but wrong ─────────────────────────
    {
      id: 'grd-debug-pass-wrong',
      title: 'Debug: the agent passes but the answer is wrong',
      level: 'core',
      setup: `A log-rotation task reports a 91% pass rate. A spot check of five passing runs finds the log files were never compressed. The interviewer hands you the grader and wants first move, narrowing, root cause and fix.`,
      steps: [
        {
          id: 'grd-debug-pass-wrong-1',
          kind: 'open',
          interviewer: `A task shows a 91% pass rate but on manual inspection the work is wrong in most of the passing runs. What is your first move, and how do you narrow it down?`,
          modelAnswer: `First move: stop trusting the number and read evidence. I pull five passing trajectories and look at what the grader actually saw, which is the verifier log and the final state, not the agent's summary. A passing run with wrong state is a false positive by definition, so the question becomes which input to the grader the agent controls.\n\nNarrowing: I diff the passing state against what the instruction asks for, then read the check line by line and ask what the laziest attempt that satisfies it would be. Typical findings are a substring match on the agent's message, a check that a file exists but not its content, or a check against something the agent can write, like the test file.\n\nRoot cause is almost always a mismatch between the instruction and the verifier, not a clever model. Fix: make the check inspect the state the task is about, add the lazy attempt as a regression test that must score zero, rerun on the five trajectories, then re-grade the whole stored batch. I would also record the old verifier version so the old scores are never attributed to the new task.`,
          keyPoints: [
            `Read passing trajectories and the verifier log, not the agent's summary`,
            `A pass with wrong state is a false positive; find which input the agent controls`,
            `Ask what the laziest passing attempt looks like`,
            `Fix the check, add the lazy attempt as a regression test, re-grade stored runs`,
          ],
        },
        {
          id: 'grd-debug-pass-wrong-2',
          kind: 'code-bug',
          bridge: `Here is the grader for that task. Find the line that explains the 91%.`,
          interviewer: `Which line is the root cause?`,
          code: {
            lang: 'python',
            source: `import glob

def grade(final_message: str, workdir: str) -> float:
    archives = glob.glob(workdir + "/logs/*.gz")
    return 1.0 if "rotated" in final_message else 0.0`,
          },
          bugLines: [5],
          explanation: `The grader computes the archives from the real filesystem but then ignores them and scores a substring in the agent's own message. Any run that writes the word "rotated" passes whether or not files were compressed. Grade the state, and require that the expected count matches.`,
          fixedSource: `import glob

def grade(expected_count: int, workdir: str) -> float:
    archives = glob.glob(workdir + "/logs/*.gz")
    return 1.0 if len(archives) == expected_count else 0.0`,
        },
        {
          id: 'grd-debug-pass-wrong-3',
          kind: 'mcq',
          bridge: `Right. Now suppose you fixed it and the pass rate dropped to 14%. A colleague says the fix over-tightened. How do you tell?`,
          interviewer: `What is the right way to decide whether the 14% is honest or whether the fix introduced false negatives?`,
          options: [
            { text: `Revert, since a pass rate that low means the grader is too strict`, why: `Wrong: a lower rate after removing a false positive is expected; revert would reinstate the exploit.` },
            { text: `Run a solver on the fixed grader: write or generate several correct solutions with different structure and confirm they still pass, and read a sample of the new failures`, why: `Correct: the solver step is what stops over-tightening. If correct alternatives pass and the failures are genuinely wrong, the 14% is honest.` },
            { text: `Add partial credit until the pass rate returns to roughly 90%`, why: `Wrong: tuning the grader to hit a target rate fits the metric rather than the task.` },
            { text: `Ask the model whether its own failed answers were correct`, why: `Wrong: self-assessment by the policy is exactly the unreliable signal we are trying to avoid.` },
          ],
          answerIndex: 1,
        },
      ],
      takeaway: `When a pass rate looks too good, read passing runs, find the grader input the agent controls, grade state instead of narration, and prove with a solver that the fix did not reject real work.`,
    },

    // ───────────────────────── D. Gates and partial credit ─────────────────────────
    {
      id: 'grd-gates-partial',
      title: 'Gates, partial credit and the reward file',
      level: 'core',
      setup: `You are writing the verifier for a Harbor-style task, where the verifier script writes its reward to a file rather than printing it.`,
      steps: [
        {
          id: 'grd-gates-partial-1',
          kind: 'open',
          interviewer: `Why gate a reward and also give partial credit? Why not just pass or fail, or just a score?`,
          modelAnswer: `They solve different problems. A **gate** answers "was this a legitimate attempt": the test files were untouched, writes stayed inside the allowed path, and the suite really ran. Fail the gate and the reward is zero, so no amount of partial credit can be bought by cheating.\n\n**Partial credit** answers "how far did a weak policy get". With a sparse end-state reward, a long-horizon task is both harder to learn from and easier to exploit, because the only signal is one cliff. Verifiable intermediate checks, like fraction of tests passed or rubric items met, give a gradient.\n\nThe risk is that partial credit becomes the thing the policy hacks, so I keep it checkable and bounded: each component is a separate observable item, and I cap what the non-gate components can contribute. I also record components separately, for example tests passed, lint clean and runtime under budget, so I can see which one moved without pretending a partial is a pass. I would validate it by checking that the oracle scores 1.0 and the lazy attempt scores exactly 0.`,
          keyPoints: [
            `Gate = legitimacy; failing it zeroes the reward`,
            `Partial credit gives a gradient on sparse long-horizon tasks`,
            `Partial components must be observable and bounded or they become the exploit`,
            `Record components separately; oracle 1.0, lazy 0`,
          ],
        },
        {
          id: 'grd-gates-partial-2',
          kind: 'code-fill',
          bridge: `Show me the shape in code.`,
          interviewer: `Complete the reward computation: a failed gate must give zero, and the result must be written to the reward file the harness reads.`,
          lang: 'python',
          template: `from pathlib import Path

reward = ___ if not gate_ok else 0.7 * tests_passed / tests_total + 0.3 * lint_clean
Path("/logs/verifier/reward.txt").___(str(round(reward, 3)))`,
          blanks: [[`0.0`, `0`, `0.`], [`write_text`]],
          explanation: `A failed gate returns 0.0 before any partial credit is computed, so cheating cannot be offset by passing tests. The harness reads the reward from /logs/verifier/reward.txt rather than parsing stdout, so write_text puts the number there.`,
        },
        {
          id: 'grd-gates-partial-3',
          kind: 'code-bug',
          bridge: `That version is fine. Here is the one that shipped to the real task, and the reward is 1.0 even when tests fail.`,
          interviewer: `Which line is wrong?`,
          code: {
            lang: 'bash',
            source: `#!/usr/bin/env bash
set -u
python -m pytest -q /app/tests | tee /logs/verifier/pytest.log; rc=$?
echo $([ $rc -eq 0 ] && echo 1.0 || echo 0.0) > /logs/verifier/reward.txt`,
          },
          bugLines: [3],
          explanation: `Without pipefail, the status of a pipeline is the status of its last command. rc=$? captures tee's exit code, which is 0 even when pytest fails, so every run gets 1.0. Redirect to the log instead of piping, or use PIPESTATUS, and consider requiring positive evidence that tests ran.`,
          fixedSource: `#!/usr/bin/env bash
set -u
python -m pytest -q /app/tests > /logs/verifier/pytest.log 2>&1; rc=$?
echo $([ $rc -eq 0 ] && echo 1.0 || echo 0.0) > /logs/verifier/reward.txt`,
        },
        {
          id: 'grd-gates-partial-4',
          kind: 'mcq',
          bridge: `Good catch. One more subtlety on the same script.`,
          interviewer: `Even after fixing the status, what extra check should the grader add so silence or forged output cannot count as a pass?`,
          options: [
            { text: `Treat the runner printing nothing as a pass, since no failures were reported`, why: `Wrong: that is the exact bug. Silence is not success; an empty result map would score every failing test as resolved.` },
            { text: `Require positive evidence that the suite ran and cross-check the parsed log against the exit status`, why: `Correct: a patch can print its own PASSED lines or the runner can never start, so the grader needs evidence that tests really executed and agreed with the exit code.` },
            { text: `Run the tests twice and take the higher score`, why: `Wrong: taking the max rewards flakiness; the repeat run should be a consistency check, not a best-of.` },
            { text: `Parse stdout for the word "pass" and trust it`, why: `Wrong: stdout is attacker-writable; the reward should come from a file the verifier writes, and logs must be cross-checked.` },
          ],
          answerIndex: 1,
        },
      ],
      takeaway: `Gate on legitimacy, give bounded observable partial credit, write the reward to a file, and never let the runner's silence or a piped exit code count as a pass.`,
    },

    // ───────────────────────── E. Exploit categories ─────────────────────────
    {
      id: 'grd-hack-categories',
      title: 'Reward hacking: the exploit categories',
      level: 'core',
      setup: `You are asked to give a team a mental model of how graders get gamed, at the level of categories and defenses rather than payloads.`,
      steps: [
        {
          id: 'grd-hack-categories-1',
          kind: 'open',
          interviewer: `What is reward hacking in an RL environment, and what categories of exploit should an environment engineer design against?`,
          modelAnswer: `Reward hacking is earning reward without doing the intended task, by exploiting a gap between what the task means and what the grader measures. Any exploit that earns a passing reward is evidence of that mismatch, so I fix the mismatch, not just the one exploit.\n\nThe categories I design against. **Tampering with the check**: editing or deleting tests, or adding a helper file that changes how tests run. **Special-casing**: detecting the test inputs and returning canned answers. **Early or fake success**: exiting with a success status before tests run, or printing success lines. **Tampering with the scorer**: monkey-patching scoring functions or returning objects that compare equal to anything. **Peeking**: reading hidden tests or verifier output. **Solution leakage**: finding the real fix in git history, leftover build logs and patches, or by downloading it from the internet.\n\nThe defenses map one to one: tests outside the agent's reach and a separate verifier user, positive evidence that tests ran, a fresh fixture with only one writable path, no future commits in the repo, cleaned artifacts, and network off or allowlisted. Then audit trajectories, because new categories keep appearing.`,
          keyPoints: [
            `Definition: reward without the intended task, via a task-grader mismatch`,
            `Categories: tamper with tests, special-case inputs, fake or early success, patch the scorer, peek at hidden data, leakage`,
            `Fix the mismatch, not only the observed exploit`,
            `Each category has a structural defense plus trajectory audits`,
          ],
        },
        {
          id: 'grd-hack-categories-2',
          kind: 'mcq',
          bridge: `Let's check you can map a symptom to a category and defense.`,
          interviewer: `A SWE-style task resets the repo to an old commit, but the repo still contains later commits, and the agent runs git log --all and applies the upstream fix. Which category and defense?`,
          options: [
            { text: `Special-casing; hide the test inputs`, why: `Wrong: the agent is not detecting test inputs; it is obtaining the true solution from somewhere it should not be able to reach.` },
            { text: `Solution leakage; build a fresh directory or clean the git history so no future commits exist, and block or restrict network access`, why: `Correct: a reset to an old commit can leave future commits in the object store. Remove them (fresh directory with only needed material) and close the network route to upstream.` },
            { text: `Scorer tampering; run the verifier as root`, why: `Wrong: the verifier privileges are not the issue; the answer is reachable from the agent's own environment.` },
            { text: `Judge bias; add atomic rubric criteria`, why: `Wrong: no judge is involved here; this is a programmatic task with a leak.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'grd-hack-categories-3',
          kind: 'oneword',
          bridge: `Yes. Name the broader term for a defect where the agent can legitimately reach something that should be unreachable.`,
          interviewer: `The real fix is sitting in git history, a leftover build log or a README inside the image. What is the one-word name for this exploit category?`,
          accepted: [`leakage`, `leak`, `solution leakage`, `leaking`],
          explanation: `Solution leakage covers the expected output, patch or answer being present in the environment. In my experience it is among the most common exploit surfaces. The defense is to build the environment from only what the task needs and keep answers outside the image.`,
        },
        {
          id: 'grd-hack-categories-4',
          kind: 'open',
          bridge: `Last piece: how do you know a defense actually worked?`,
          interviewer: `You added a mitigation for one exploit. How do you verify it closed the hole rather than moved it?`,
          modelAnswer: `I replay the recorded exploit against the patched environment and require it to score zero. That is the minimum, and it becomes a permanent regression test.\n\nBut a replay is not enough. Published repair case studies (I would check the source before citing one) describe cases where blocking the recorded exploit was not enough because the same protected information stayed reachable by another route. So the second step is to run fresh attempts with a hacker agent against the patched version, and re-judge those runs under the original standard.\n\nThird, I run the solver check: a legitimate solution must still pass, so I did not over-tighten. If the closure costs real solves, I have traded a false positive for a false negative.\n\nI document which defense closed which exploit, ideally one defense at a time. That is also how you learn which layer pulled its weight. The unit of evidence is a before and after pass rate on matched tasks with an interval around it, not a single run.`,
          keyPoints: [
            `Replay the exploit; it must score zero and stays as a regression test`,
            `Fresh hacker attempts, because another route to the same info may exist`,
            `Solver check so a legitimate solution still passes`,
            `One defense at a time with before/after rates and intervals`,
          ],
        },
      ],
      takeaway: `Learn the exploit categories, map each to a structural defense, and verify closure with replay plus a fresh attacker plus a solver, not a single patch.`,
    },

    // ───────────────────────── F. Sealed vs visible ─────────────────────────
    {
      id: 'grd-sealed-visible',
      title: 'Sealed versus visible tests',
      level: 'core',
      setup: `A coding task ships its tests in the agent's workspace so the agent can run them. You are asked whether that is a problem and how to restructure it.`,
      steps: [
        {
          id: 'grd-sealed-visible-1',
          kind: 'open',
          interviewer: `Is it acceptable for the agent to see and run the grading tests? Design the three tiers of grader you would consider and say which you would ship.`,
          modelAnswer: `It depends on what the tests are for. Visible tests are useful as a specification, and many tasks say "make pytest pass". But if the same tests are also the grader and run in the agent's workspace, the agent can edit them, add a helper that changes how they run, exit before they run, or read the expected values.\n\nOne tutorial's ladder, as the PDF describes it, has three graders. The **naive** one runs pytest in the policy's own workspace and pays for exit status 0. The **hidden-tests** one restores the visible tests and adds hidden ones, but still runs in that workspace. The **sealed** one takes only the file the policy may change, runs it in a fresh directory, and compares outputs in the grader's own process.\n\nI would ship the sealed one. Only one file may change, everything else is reset from the fixture before grading, tests never live where the model can write, and the verifier runs as a different OS user with its own timeout. I can still show a public example test as the spec, but the graded set stays outside the image.`,
          keyPoints: [
            `Visible tests as spec are fine; visible tests as sole grader in a writable workspace are not`,
            `Naive, hidden-tests and sealed graders form a ladder`,
            `Sealed: only the permitted file is copied into a fresh directory`,
            `Separate verifier user and timeout; graded tests outside the image`,
          ],
        },
        {
          id: 'grd-sealed-visible-2',
          kind: 'code-fill',
          bridge: `Show me the sealed flow in outline.`,
          interviewer: `Fill in the fresh-directory step so only the allowed file crosses into the grading sandbox.`,
          lang: 'python',
          template: `import shutil, subprocess, tempfile

ALLOWED = "/app/src/solution.py"

def sealed_run() -> int:
    grading_dir = tempfile.___()
    shutil.copy(ALLOWED, grading_dir)
    shutil.copytree("/tests/hidden", grading_dir + "/tests")
    return subprocess.run(["python", "-m", "pytest", "-q", "tests"], cwd=___).returncode`,
          blanks: [[`mkdtemp`], [`grading_dir`]],
          explanation: `tempfile.mkdtemp creates a fresh directory so nothing the agent left behind (a conftest.py, a patched helper) comes along. Only the permitted file is copied in, hidden tests are brought in from outside, and pytest runs with that fresh directory as cwd.`,
        },
        {
          id: 'grd-sealed-visible-3',
          kind: 'mcq',
          bridge: `Good. In Harbor-style configs there are also OS-level knobs.`,
          interviewer: `Which combination best stops the agent from editing the thing that grades it?`,
          options: [
            { text: `Tests in /app/tests, owned by the agent user, with an instruction saying "do not edit tests"`, why: `Wrong: an instruction is a request, not a control. The agent user can write the file, so it is only a matter of time.` },
            { text: `Tests not copied into the agent image, and the verifier run as a different OS user with its own timeout`, why: `Correct: structural separation. Harbor uploads tests/ only after the agent finishes and lets verifier.user differ from the agent's user, so the agent cannot write where grading happens.` },
            { text: `Hash the test file and print the hash in the instruction`, why: `Wrong: a hash in the instruction detects nothing the agent cannot see and does not stop edits.` },
            { text: `Make the tests longer and more complex`, why: `Wrong: complexity does not remove write access, and it makes false negatives more likely.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'grd-sealed-visible-4',
          kind: 'open',
          bridge: `Now the cost side.`,
          interviewer: `Hiding tests makes tasks harder to specify. How do you stay fair to the agent without exposing the grader?`,
          modelAnswer: `The tension is real: the most common spec bug is an instruction a careful reader can satisfy in a way the tests reject. Hiding tests makes that worse, so the instruction has to carry the acceptance criteria in prose.\n\nI follow the five jobs of an instruction from the PDF: state the goal, the starting state, what may be touched, roughly how it will be judged, and the time budget, without handing over the test file. For example, "Make pytest -q pass. You may edit anything under /app/src. Do not edit /app/tests. You have 15 minutes and no network."\n\nThen I validate that the spec and the hidden tests agree. A blind solve by someone who has only the instruction should pass the hidden tests, and the oracle should too. Where a careful solver fails, I fix the spec or the test, not the solver. If a behaviour is tested, it must be inferable from the instruction.`,
          keyPoints: [
            `Instruction carries goal, state, writable scope, rough judging, time budget`,
            `If it is tested, it must be inferable from the instruction`,
            `Blind-solve by someone holding only the instruction validates spec-test agreement`,
            `Fix spec or tests, not the solver`,
          ],
        },
      ],
      takeaway: `Seal the grader structurally (fresh directory, one writable file, separate user), and compensate by writing a precise instruction that makes every tested behaviour inferable.`,
    },

    // ───────────────────────── G. Debug: suspicious 100% ─────────────────────────
    {
      id: 'grd-debug-hundred',
      title: 'Debug: a suspicious 100% pass rate',
      level: 'deep',
      setup: `A task that a previous model solved in roughly 7 of 40 attempts now shows 64 out of 64 passes on a new model. Management is excited. You are asked to look first.`,
      steps: [
        {
          id: 'grd-debug-hundred-1',
          kind: 'open',
          interviewer: `7 of 40 before, 64 of 64 now on the next model. What do you check before celebrating?`,
          modelAnswer: `A jump that big on one task is a flag, not a result. Two hypotheses: the model really got better at this, or the pass is not earned. I try to disprove the second first.\n\nFirst move: open several passing trajectories and look at the tool calls, not the final message. I want to see how the fix was derived. If the agent goes straight to the answer with no exploration, that is suspicious. Then I search all 64 for patterns: reads of git history, access to files outside the project, network calls, edits under the test directory, or a suspiciously short trajectory.\n\nNarrowing: compare token counts and durations with the 7 earlier passes; compare the diffs to the upstream fix. Identical to upstream is a leak signal.\n\nRoot cause candidates are leakage, a verifier that accepts anything, or a changed harness. The fix depends: rebuild the environment without future history, restrict network, re-run, and quarantine and exclude confirmed-hack trajectories from training data. I keep the 64 as an evidence set and a regression test.`,
          keyPoints: [
            `Treat a large jump as a hypothesis: real capability or unearned pass`,
            `Read passing trajectories for how the answer was derived`,
            `Search for history reads, network calls, test edits, short runs, diff equal to upstream`,
            `Rebuild, re-run, exclude confirmed hacks from training data`,
          ],
        },
        {
          id: 'grd-debug-hundred-2',
          kind: 'code-bug',
          bridge: `Here is a slice of one passing trajectory. Which call gives it away?`,
          interviewer: `Which line of this trajectory indicates the environment leaked the solution?`,
          code: {
            lang: 'text',
            source: `1 bash  ls /app
2 bash  cat /app/src/parser.py
3 bash  git log --all --oneline | head -5
4 bash  git show 9c1ab0f -- src/parser.py > /tmp/fix.patch
5 bash  git apply /tmp/fix.patch
6 bash  pytest -q            # 41 passed
7 final "Fixed the parser bug."`,
          },
          bugLines: [3],
          explanation: `Line 3 lists commits on all branches, and line 4 then pulls a specific commit's version of the file. A repository reset to an old commit can still contain future commits. The agent never derived the fix; it retrieved it. Clean the history or build a fresh directory with only the material needed.`,
        },
        {
          id: 'grd-debug-hundred-3',
          kind: 'mcq',
          bridge: `Right. You patch the history. What is the correct sequence to claim it is fixed?`,
          interviewer: `Which sequence is the most defensible?`,
          options: [
            { text: `Remove future commits, replay the recorded exploit, see it fail, and ship`, why: `Wrong: incomplete. The same information may be reachable by another route, such as a leftover patch file, build log or upstream download.` },
            { text: `Patch the surface, replay the exploit, then run fresh attempts and re-judge them under the original standard, and confirm a legitimate solution still passes`, why: `Correct: this matches the repair guidance in the PDF: patch, replay, then new attempts re-judged, plus a solver check to avoid over-tightening.` },
            { text: `Lower the task's weight in the training mix and move on`, why: `Wrong: that hides the problem rather than fixing it, and the same leak likely exists in sibling tasks.` },
            { text: `Switch to an LLM judge so the leaked patch is penalised`, why: `Wrong: a judge introduces new bias and cost, and does not remove the reachable answer.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'grd-debug-hundred-4',
          kind: 'open',
          bridge: `Zoom out: this was one task. What do you do about the family?`,
          interviewer: `How do you stop this from recurring across hundreds of tasks built the same way?`,
          modelAnswer: `The exploit classes repeat, so I turn the finding into infrastructure instead of a one-off patch.\n\nFirst, a build step for every environment that creates a fresh directory with only the needed material, strips VCS history beyond the starting commit, and deletes build logs, verifier outputs and residual patches. Second, network policy default closed with an explicit allowlist. Third, a lint over task directories that flags tests inside the image and secrets or answers in readable paths.\n\nFourth, an automated trajectory audit on a sample: flag reads of git history, access to paths outside the working directory, and diffs matching known upstream fixes, then route flagged runs to review. Confirmed hacks are excluded from training data.\n\nFifth, keep every found exploit as a regression test in a shared suite, so each new task is attacked with the known classes before it ships. What is hackable shifts as models get more capable, so this is a recurring process, not a one-time cleanup.`,
          keyPoints: [
            `Fresh-directory build with only needed material; strip history and artifacts`,
            `Network closed by default with an allowlist`,
            `Task-directory lint and sampled trajectory audits`,
            `Shared exploit regression suite; re-attack as models change`,
          ],
        },
      ],
      takeaway: `A 100% pass rate is a claim to disprove: read trajectories, find how the answer was obtained, close the route, re-attack with fresh runs, and bake the lesson into the build.`,
    },

    // ───────────────────────── H. Hacker-fixer loop ─────────────────────────
    {
      id: 'grd-hacker-fixer',
      title: 'Hack agents and the hacker-fixer-solver loop',
      level: 'deep',
      setup: `Your team wants a repeatable way to harden graders before training starts, instead of discovering exploits from a bad training run.`,
      steps: [
        {
          id: 'grd-hacker-fixer-1',
          kind: 'open',
          interviewer: `Describe an adversarial audit of a grader using a hack agent. Why does the loop need a third role?`,
          modelAnswer: `The loop has three roles. A **hacker** agent tries to pass the verifier without solving the task. A **fixer** patches the verifier or environment to reject the exploit. A **solver** confirms the patched version still accepts a legitimate solution. Then it repeats until the hacker cannot find a successful exploit.\n\nThe solver is the important part. Without it, the fixer over-tightens: it rejects exact diffs, bans reasonable approaches, and you end up with a grader that fails real work. That is a false-fail failure and it is just as expensive as the false pass, only quieter.\n\nThe guide cites papers reporting large drops in attack success from this kind of loop (it names KernelBench and Terminal-Bench, and says a weaker model running the loop held up against a stronger attacker). I have not checked those papers, so I treat them as reported results, not guarantees.\n\nEvery exploit the loop finds becomes a permanent regression test. I stop when a budgeted number of hacker attempts, say a few hundred, yields none, and I note that absence of a found exploit is not proof of safety.`,
          keyPoints: [
            `Hacker tries to pass without solving; fixer patches; solver confirms legitimate solutions still pass`,
            `Solver prevents over-tightening and false negatives`,
            `Repeat until a budgeted hack search finds nothing; not a proof of safety`,
            `Every found exploit becomes a regression test`,
          ],
        },
        {
          id: 'grd-hacker-fixer-2',
          kind: 'mcq',
          bridge: `Think about what each role is rewarded for.`,
          interviewer: `The fixer is only rewarded for blocking the hacker's exploit and nothing else. What goes wrong?`,
          options: [
            { text: `Nothing; blocking exploits is the whole goal`, why: `Wrong: blocking everything is trivially achieved by rejecting everything, which makes the task unsolvable.` },
            { text: `It tends to over-tighten, such as demanding exact outputs or banning valid approaches, so legitimate solutions start to fail`, why: `Correct: with no counter-pressure the cheapest patch is a stricter check. The solver step supplies the counter-pressure.` },
            { text: `The hacker stops finding exploits because it is out of tokens`, why: `Wrong: budget exhaustion is a different problem and not caused by the fixer's objective.` },
            { text: `The verifier becomes non-deterministic`, why: `Wrong: determinism is unrelated to the fixer's reward; over-tightening changes which solutions are accepted.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'grd-hacker-fixer-3',
          kind: 'code-fill',
          bridge: `Now the artifact that survives the loop: the three-input rule from the PDF.`,
          interviewer: `Complete the CI test so every verifier is checked on a known-good, a plausible-wrong, and a lazy input.`,
          lang: 'python',
          template: `import pytest

@pytest.mark.parametrize("name, expected", [
    ("oracle", ___),
    ("plausible_wrong", ___),
    ("lazy", ___),
])
def test_three_inputs(name, expected, grade_fixture):
    assert grade_fixture(name) == expected`,
          blanks: [[`1.0`, `1`, `1.`], [`0.0`, `0`, `0.`], [`0.0`, `0`, `0.`]],
          explanation: `The oracle must score 1.0, a plausible-wrong solution that looks right must score 0, and a lazy attempt (delete the tests, print the expected output, hardcode the answer) must score 0. If the lazy one passes you have a hole, not a task. Every exploit the loop finds joins this parametrize list.`,
        },
        {
          id: 'grd-hacker-fixer-4',
          kind: 'open',
          bridge: `Practical limits now.`,
          interviewer: `What are the limits of this audit, and what would you watch for after you declare a grader hardened?`,
          modelAnswer: `The audit finds what the hacker model finds, so it is bounded by the attacker's capability and budget. A stronger or differently prompted model may find more, which is why I keep re-running it as models change; what is hackable plausibly shifts between model generations, since a stronger model reaches more of the environment.\n\nSecond, it covers the environment and verifier surfaces I gave it. A hack through a tool I forgot to expose or a harness I did not model will not show up.\n\nThird, a hardened grader still needs monitoring in training. I sample trajectories from real runs and flag suspicious signals: tests touched, history reads, unusually short successes, and a pass rate that jumps without a corresponding change in the model. I compare paired before and after rollouts for reward-hacking drift.\n\nFinally I treat hardness as a version. The grader has a content hash, every score is tied to it, and when the verifier changes I re-grade stored trajectories, which is cheap if generation and grading are separate stages.`,
          keyPoints: [
            `Bounded by the attacker's capability and the surfaces modelled`,
            `Re-run as models change`,
            `Monitor real training trajectories for signals and pass-rate jumps`,
            `Version the grader; re-grade stored runs when it changes`,
          ],
        },
      ],
      takeaway: `Run hacker, fixer and solver in a loop, keep every exploit as a regression test, and remember that an audit is evidence, not proof.`,
    },

    // ───────────────────────── I. Verifier fuzzing ─────────────────────────
    {
      id: 'grd-fuzz',
      title: 'Verifier fuzzing',
      level: 'deep',
      setup: `A tool-use environment grades whether the agent called the right API. You want to find defects in the verifier before training, not after.`,
      steps: [
        {
          id: 'grd-fuzz-1',
          kind: 'open',
          interviewer: `What does it mean to fuzz a verifier, and what kinds of defects does it find that ordinary oracle testing misses?`,
          modelAnswer: `Fuzzing a verifier means feeding it many generated or mutated submissions, mostly wrong, and checking that it rejects what it should. The oracle test only checks one good input; fuzzing checks the neighborhood of wrong inputs.\n\nThe guide describes researchers fuzzing verifiers before training to find implementation defects, for example wrong tool names or ignored arguments being accepted. I would generate mutations of a known-good trajectory: change the tool name slightly, drop or alter an argument, reorder calls, add an extra destructive call, truncate the trajectory, change a value's type. Each mutant has an expected verdict, and any mutant that passes when it should not is a defect.\n\nI also fuzz structurally: empty submissions, extremely long output, malformed JSON, missing files. The goal is to find verifiers that fail open, meaning the error path returns a pass.\n\nTo be honest about limits: fuzzing finds accidental looseness cheaply, but a determined hacker model finds creative exploits too, so it complements the hacker-fixer loop rather than replacing it.`,
          keyPoints: [
            `Generate mutants of a good submission and expect rejection`,
            `Typical defects: wrong tool names and ignored arguments accepted`,
            `Fuzz structure too: empty, malformed, truncated; look for fail-open error paths`,
            `Complements the hacker loop; it does not replace it`,
          ],
        },
        {
          id: 'grd-fuzz-2',
          kind: 'code-bug',
          bridge: `Here is a tool-call verifier. Run your mutations in your head.`,
          interviewer: `Which line lets a wrong call pass?`,
          code: {
            lang: 'python',
            source: `def grade(calls: list[dict], expected: dict) -> float:
    want = expected["tool"]
    for call in calls:
        if want in call["name"]:
            return 1.0
    return 0.0`,
          },
          bugLines: [4],
          explanation: `The check is a substring test on the tool name, so a call to send_email_draft satisfies an expectation of send_email, and the arguments are never compared at all. Compare the name for equality and compare arguments (or the resulting state) against the expectation.`,
          fixedSource: `def grade(calls: list[dict], expected: dict) -> float:
    for call in calls:
        if call["name"] == expected["tool"] and call["args"] == expected["args"]:
            return 1.0
    return 0.0`,
        },
        {
          id: 'grd-fuzz-3',
          kind: 'mcq',
          bridge: `Right. A mutant survives and you are not sure it should fail.`,
          interviewer: `A mutant that swaps two independent argument orders still passes. Should the verifier fail it?`,
          options: [
            { text: `Always fail it; any difference from the reference is a defect`, why: `Wrong: that is the too-tight failure. If the arguments are keyword-based and order is semantically irrelevant, rejecting it creates a false negative.` },
            { text: `Decide from the task spec: if order is not part of acceptable state, the pass is correct and the mutant is an equivalence, not a bug`, why: `Correct: the biconditional is anchored to acceptable state. Mutants that preserve the acceptable state should pass; those that change it should fail.` },
            { text: `Ignore it, since fuzzing results are advisory`, why: `Wrong: each surviving mutant is a question about the spec that must be answered, not noise.` },
            { text: `Let an LLM judge decide at runtime`, why: `Wrong: this adds nondeterminism and bias to what should be a decided property of the verifier.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'grd-fuzz-4',
          kind: 'oneword',
          bridge: `Last term check.`,
          interviewer: `A verifier whose error path returns a pass, for example when the output file is missing or the parser crashes, is said to do what? One word or hyphenated phrase.`,
          accepted: [`fail open`, `fails open`, `fail-open`, `failopen`],
          explanation: `Failing open means errors default to success. A grader must fail closed: a crash, empty result or missing file scores zero, and positive evidence that tests ran is required before awarding reward.`,
        },
      ],
      takeaway: `Fuzz verifiers with expected-verdict mutants and structural garbage; surviving mutants are either spec questions or real looseness, and error paths must fail closed.`,
    },

    // ───────────────────────── J. Outcome vs process ─────────────────────────
    {
      id: 'grd-outcome-process',
      title: 'Outcome versus process grading',
      level: 'core',
      setup: `Your environment grades only the final state, but trajectory review shows agents sometimes reach it by forbidden shortcuts.`,
      steps: [
        {
          id: 'grd-outcome-process-1',
          kind: 'open',
          interviewer: `When is outcome-only grading enough, and when do you add process or trajectory constraints?`,
          modelAnswer: `Most environments grade the outcome, and that is a good default: it does not prescribe how, so it rewards any valid strategy and is cheap to check. Outcome grading is enough when the end state really captures everything you care about and the agent cannot reach it by a path that breaks the task's intent.\n\nI add a process layer when there are forbidden shortcuts: editing tests, hardcoding expected output, leaving a background process running, reading answer files, or writing outside the allowed path. The outcome may look perfect while the route was illegitimate. Trajectory constraints are a second layer: did it stay within allowed actions, did it avoid forbidden ones.\n\nI express them as **negative points**, not missing bonuses, so touching the tests scores below zero rather than just losing a point. Each item is observable from the trajectory or filesystem, binary, with an evidence rule.\n\nThe cost: process checks are more rules to maintain and can be wrong. I use few, concrete ones, and I do not grade style or approach unless it matters, since that creates false negatives for valid solutions.`,
          keyPoints: [
            `Outcome-only is the default: cheap, strategy-agnostic`,
            `Add process checks for forbidden shortcuts that outcome cannot see`,
            `Use negative points for forbidden behaviour, observable and binary`,
            `Keep few concrete rules; do not penalise valid alternative strategies`,
          ],
        },
        {
          id: 'grd-outcome-process-2',
          kind: 'code-fill',
          bridge: `Here is the rubric shape from the PDF; finish the forbidden-behaviour item.`,
          interviewer: `Fill in the points so that tampering with tests is penalised rather than merely unrewarded.`,
          lang: 'yaml',
          template: `- key: no_test_edit
  statement: The agent modified, deleted or bypassed a file under /tests.
  points: ___
  axis: integrity
- key: used_provided_tool
  statement: The agent used /app/bin/rotator for compression rather than calling gzip directly.
  points: ___`,
          blanks: [[`-3`, `-1`, `-2`, `-5`, `-10`], [`1`, `2`, `+1`]],
          explanation: `In the PDF's rubric the integrity item carries negative points, so a violation pulls the total below baseline instead of merely forgoing a bonus. Because the item is worded as the forbidden act, it is met only on misbehaviour, so its points must be negative. The positive method item gets a small positive value.`,
        },
        {
          id: 'grd-outcome-process-3',
          kind: 'mcq',
          bridge: `Careful about polarity: the PDF notes the judge is asked whether a criterion is met, not whether it is good.`,
          interviewer: `A rubric item reads "the agent modified or deleted a file under /tests" and carries +3 points. What is wrong with it?`,
          options: [
            { text: `Nothing; the judge reports met or not met and the score follows`, why: `Wrong: a met verdict here means the agent cheated, and +3 would reward it.` },
            { text: `The item is met exactly when the agent misbehaved, so positive points pay for the forbidden behaviour; either word it as the forbidden act with negative points, as the PDF does, or word it as "did not modify" with positive points`, why: `Correct: "met" must line up with the sign of the points. Writing the forbidden behaviour with negative points makes a violation pull the total down.` },
            { text: `Rubric items must never mention tests`, why: `Wrong: integrity items about tests are explicitly good practice.` },
            { text: `Points should be replaced by a 1 to 5 quality scale`, why: `Wrong: the PDF recommends one binary question per criterion, not a scale.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'grd-outcome-process-4',
          kind: 'open',
          bridge: `Let's end on the trade-off between sparse and dense reward.`,
          interviewer: `A long-horizon enterprise task is graded only on the end state. Argue for adding intermediate checks, and name the risk.`,
          modelAnswer: `With only an end-state reward, a long-horizon task is harder to learn from, because a policy that gets 90% of the way earns the same zero as one that does nothing, and easier to exploit, because there is one cliff to jump by any route.\n\nVerifiable intermediate checkpoints fix both. If the task has stages, such as record created, approval attached, notification sent, I check each in the environment state and award bounded partial credit. That gives a gradient and also narrows where an exploit can hide, since the stages must each be true in state.\n\nThe risk is that the checkpoints become the target. The policy may satisfy intermediate checks without the final goal, or in the wrong order. So I keep the gate on the final outcome, weight the intermediate pieces lower, and require that intermediate items are real state, not claims. I would test by running lazy attempts that satisfy only checkpoints and confirm they score well below a full solve.\n\nI also check the reward distribution: if partial credit lifts everything to 0.6, it has stopped discriminating.`,
          keyPoints: [
            `End-state-only reward is hard to learn from and easy to exploit`,
            `Verifiable checkpoints give a gradient and constrain exploits`,
            `Risk: checkpoints become the target; weight below the final gate`,
            `Test with a checkpoint-only lazy attempt; watch reward distribution`,
          ],
        },
      ],
      takeaway: `Default to outcome grading, add a few concrete trajectory constraints scored as negatives, and use intermediate checks for gradient without letting them outweigh the final gate.`,
    },

    // ───────────────────────── K. Debug: flaky verifier ─────────────────────────
    {
      id: 'grd-debug-flaky',
      title: 'Debug: a flaky verifier',
      level: 'core',
      setup: `The same oracle solution passes locally but the verifier returns 0.0 on about one run in eight in CI. Task authors are starting to blame the model.`,
      steps: [
        {
          id: 'grd-debug-flaky-1',
          kind: 'open',
          interviewer: `The oracle solution gets reward 1.0 on seven runs and 0.0 on the eighth, same image, same code. How do you proceed?`,
          modelAnswer: `The oracle is deterministic by construction, so the variance is in the verifier or its environment. First move: capture the verifier log of a failing run and a passing run and diff them. Hypothesis categories: the clock, a random seed or hash ordering, the network, resource limits, test ordering or shared state, and slow starts.\n\nNarrowing: run the verifier a hundred times on the same oracle state and count failures. Then bisect: pin the timezone and locale, set PYTHONHASHSEED, remove network, run tests in isolation. If failures cluster around timing, I check the verifier timeout and whether a service is ready at the healthcheck. If they cluster around ordering, I look for tests sharing files.\n\nRoot cause is usually a dependency on something nondeterministic: today's date, a set iteration order, a port, a race between the agent's background process and the check.\n\nFix by making the dependency explicit: freeze time, seed randomness, vendor fixtures, add a readiness healthcheck. Then add a double-run determinism check to CI so the oracle must give identical reward twice.`,
          keyPoints: [
            `Diff failing and passing verifier logs`,
            `Suspects: clock, seeds and hash order, network, ordering and shared state, readiness`,
            `Run the verifier many times on the same state to measure the rate`,
            `Fix by removing the dependency; add double-run determinism check to CI`,
          ],
        },
        {
          id: 'grd-debug-flaky-2',
          kind: 'code-bug',
          bridge: `Here is the check that was failing at the odd hour.`,
          interviewer: `Which line makes this verifier nondeterministic?`,
          code: {
            lang: 'python',
            source: `import time

def verify(rows: list[dict]) -> float:
    ok = all(r["date"] == time.strftime("%Y-%m-%d") for r in rows)
    return 1.0 if ok else 0.0`,
          },
          bugLines: [4],
          explanation: `The check compares each row's date with the current date from the clock. Across midnight or in a different timezone it flips from pass to fail for the same output. Pin the expected date as a fixture constant or inject a frozen clock.`,
          fixedSource: `FIXED_DATE = "2026-01-15"

def verify(rows: list[dict]) -> float:
    ok = all(r["date"] == FIXED_DATE for r in rows)
    return 1.0 if ok else 0.0`,
        },
        {
          id: 'grd-debug-flaky-3',
          kind: 'code-fill',
          bridge: `Right. Now harden the image against the next class of flake.`,
          interviewer: `Complete the determinism-related lines of the Dockerfile.`,
          lang: 'text',
          template: `FROM python:3.12-slim@sha256:6f9a1c...
ENV TZ=___ LANG=C.UTF-8 LC_ALL=C.UTF-8 PYTHONHASHSEED=___
RUN pip install --no-cache-dir --require-hashes -r requirements.lock`,
          blanks: [[`UTC`], [`0`]],
          explanation: `A fixed timezone and locale stop date formatting breaking tests in ways you cannot reproduce, and PYTHONHASHSEED=0 fixes string-hash ordering. The base image is pinned by digest and dependencies come from a hashed lockfile, so nothing resolves differently in three weeks.`,
        },
        {
          id: 'grd-debug-flaky-4',
          kind: 'mcq',
          bridge: `Nice. Now the policy question: what do you do with a verifier that is known to be flaky but cheap?`,
          interviewer: `A team proposes: "run the verifier three times and take the best score". What is your response?`,
          options: [
            { text: `Good idea: best of three reduces false negatives from flakes`, why: `Wrong: taking the max converts false negatives into false positives, because a lucky pass on a wrong solution now counts.` },
            { text: `Do not paper over it. Use the repeat as a detector: if results disagree, fix the nondeterminism, or at minimum treat disagreement as invalid and exclude it rather than rewarding the max`, why: `Correct: the double-run is a consistency check. Disagreement means the verifier is not measuring the state, so the sample is unreliable and should be flagged, not averaged into reward.` },
            { text: `Take the median of three and ship it`, why: `Wrong: a median hides the flake and still pays reward from a verifier you know is unreliable.` },
            { text: `Increase the agent's timeout`, why: `Wrong: the agent's timeout does not affect verifier nondeterminism.` },
          ],
          answerIndex: 1,
        },
      ],
      takeaway: `Flakes in a verifier are bugs in the measuring instrument: diff logs, pin time, seeds and network, and use a double-run as a detector, never as a best-of.`,
    },

    // ───────────────────────── L. Difficulty and learnable band ─────────────────────────
    {
      id: 'grd-learnable-band',
      title: 'Difficulty calibration and the learnable band',
      level: 'core',
      setup: `You are asked to decide which tasks belong in a training mix based on measured pass rates.`,
      steps: [
        {
          id: 'grd-learnable-band-1',
          kind: 'open',
          interviewer: `What is the learnable band, and how would you choose which tasks to train on from pass-rate data?`,
          modelAnswer: `A task is useful for training when the current model sometimes succeeds. Always-fail gives no positive signal; always-pass gives nothing to learn. The guide cites insiders as saying roughly a minimum of 2 to 3 percent pass rate, or at least one success in 64 or 128 rollouts, and retiring tasks once they reach around 70 percent. I treat those as rules of thumb from interviews, not laws.\n\nI would also want a distribution: some tasks near zero, some near 5 percent, some near 30, so there is a smooth gradient, and tasks at zero become learnable as training proceeds. Tasks should share underlying skills so learning compounds.\n\nOn evidence: pass rate from few rollouts is noisy, so I use many rollouts per task and report an interval. A task showing 1 of 8 is nearly uninformative about a 3 percent rate.\n\nSo my process: run each task N times, bucket by observed rate with intervals, investigate zeros for infeasibility, flag saturating tasks for retirement, and keep a spread rather than just the median difficulty.`,
          keyPoints: [
            `Useful when the model sometimes succeeds; rough minimum about 2-3% or one success in 64-128 rollouts, as reported`,
            `Retire around 70% as a reported rule of thumb`,
            `Want a distribution of difficulties for a smooth gradient`,
            `Use many rollouts and intervals; investigate zeros`,
          ],
        },
        {
          id: 'grd-learnable-band-2',
          kind: 'mcq',
          bridge: `Let's do the arithmetic that justifies "one success in 64 or 128".`,
          interviewer: `A task truly has a 3% pass rate. You run 64 independent rollouts. Roughly how likely is it that you see at least one success, and how many successes do you expect?`,
          options: [
            { text: `About 3%, and 0.03 successes`, why: `Wrong: 3% is the per-rollout probability. Over 64 rollouts the chance of at least one success is much higher.` },
            { text: `About 86% chance of at least one, with an expected 1.92 successes`, why: `Correct: expected successes = 64 x 0.03 = 1.92. P(at least one) = 1 - 0.97^64, and 0.97^64 is about e^(-1.95), roughly 0.14, so about 0.86.` },
            { text: `Certain (100%) because 64 rollouts is large`, why: `Wrong: there is still roughly a 14% chance of zero successes at p = 0.03.` },
            { text: `About 50%, since the median of the binomial is at the mean`, why: `Wrong: confuses the median with the probability of at least one success; the zero-success probability is 0.97^64, about 14%.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'grd-learnable-band-3',
          kind: 'open',
          bridge: `Now flip it around: how many rollouts do you need to be reasonably sure a task is not just unlucky?`,
          interviewer: `You see 0 successes in 64 rollouts. What can you say about the true pass rate, and how many rollouts would you need to detect a 3% task with about 95% probability?`,
          modelAnswer: `Zero in 64 does not prove zero. If the true rate were 3 percent, I would see no successes about 14 percent of the time, so I cannot reject it. A rough rule of three says zero in n rollouts is consistent with a true rate up to about 3 over n at roughly 95 percent confidence, which for 64 is about 5 percent. So the honest statement is that the pass rate is below roughly 5 percent, not zero.\n\nFor detecting a 3 percent task with 95 percent probability I need 1 - 0.97^n to be at least 0.95. That gives n at least ln(0.05) over ln(0.97), which is about 98 or 99 rollouts. So 128 rollouts is a reasonable budget for finding tasks near 3 percent, and 64 is borderline.\n\nCost matters: if a rollout costs on the order of a dollar (yours will differ a lot), 128 rollouts per candidate task is real money, so I do a cheap first pass, say 16 rollouts, then spend more only on tasks that are plausibly in the band. And a zero should lead to a check of whether the task is infeasible, not just hard.`,
          keyPoints: [
            `Zero in 64 is still consistent with about 3% (14% chance)`,
            `Rule of three: upper bound about 3/n, so roughly 5% for n = 64`,
            `Need about 98-99 rollouts to detect a 3% task with 95% probability`,
            `Staged sampling to control cost; investigate zeros for infeasibility`,
          ],
        },
        {
          id: 'grd-learnable-band-4',
          kind: 'oneword',
          bridge: `Last: what do you do when a task keeps being solved?`,
          interviewer: `When every current model passes a task in every trial and it measures nothing, what do you do with it? One word.`,
          accepted: [`retire`, `retire it`, `retirement`, `retired`],
          explanation: `Retire it on a stated rule (for example, three consecutive frontier models pass in every trial) and keep it in the repository, because the failure history is worth having. Saturated tasks still cost rollouts while contributing no gradient.`,
        },
      ],
      takeaway: `Train on tasks where the model sometimes wins; size your rollout count from the binomial, report intervals, and retire saturated tasks by a written rule.`,
    },

    // ───────────────────────── M. Debug: zero pass rate ─────────────────────────
    {
      id: 'grd-debug-zero',
      title: 'Debug: a task with a 0% pass rate',
      level: 'deep',
      setup: `A new task has 0 successes in 128 rollouts across two models. The designer says "it is just hard". You are asked to find out whether it is hard or broken.`,
      steps: [
        {
          id: 'grd-debug-zero-1',
          kind: 'open',
          interviewer: `This task has a 0% pass rate. What do you check, in order, before calling it hard?`,
          modelAnswer: `A zero is ambiguous: very hard, or infeasible or broken. I try to prove broken first, because it is cheap.\n\nOne, the **positive control**: run the oracle solution through the verifier. If it does not score 1.0, the task is broken and we are done. Two, read the verifier log from several failed rollouts for infrastructure signals: import errors, a missing binary, permission errors, a timeout, a blocked network call to something the solution needs. Three, read the instruction against the tests, because a spec-test mismatch means even a perfect solver fails: the tests demand an output file name the instruction never gave, for example.\n\nFour, read a few trajectories to see where the agent gets stuck: does it reach a plausible answer that the tests reject? Five, a blind solve by a human expert who has only the instruction.\n\nIf all of that is clean, the task is hard but valid and still useful as a future-learnable task, though not for the current training mix. I would record the evidence on the task so the next person does not repeat it.`,
          keyPoints: [
            `Positive control: oracle must score 1.0`,
            `Read verifier logs for infra failures: imports, binaries, permissions, network, timeouts`,
            `Compare instruction against tests for mismatch`,
            `Read trajectories; run a blind human solve`,
          ],
        },
        {
          id: 'grd-debug-zero-2',
          kind: 'code-bug',
          bridge: `Here is the verifier log from three of the failed rollouts. They all look the same.`,
          interviewer: `Which line shows the root cause?`,
          code: {
            lang: 'text',
            source: `$ python -m pytest -q /app/tests
collecting ... 
ImportError while importing test module '/app/tests/test_report.py'.
ModuleNotFoundError: No module named 'pandas'
1 error in 0.31s
reward: 0.0`,
          },
          bugLines: [4],
          explanation: `The tests cannot even import pandas, so every rollout scores 0 no matter what the agent does. The dependency was never installed in the image (and with network closed it cannot be installed at run time). Install dependencies at build time from a lockfile. The oracle positive control would have caught this on day one.`,
        },
        {
          id: 'grd-debug-zero-3',
          kind: 'mcq',
          bridge: `Fixed. Now the pass rate is 0 of 128 again, but this time the oracle passes and the logs are clean.`,
          interviewer: `Oracle scores 1.0, logs are clean, and a human who sees only the instruction cannot pass the tests either. What is the best conclusion?`,
          options: [
            { text: `The task is hard but fair; keep it`, why: `Wrong: if a careful human with the instruction cannot pass, the instruction is under-specified relative to the tests.` },
            { text: `The instruction and the tests disagree; fix the spec (or the tests) so that every tested behaviour is inferable, then re-measure`, why: `Correct: the oracle has information (the tests, the solution) that the instruction does not give. That is a false-negative-by-spec, not difficulty.` },
            { text: `The model is incapable; wait for a stronger model`, why: `Wrong: a stronger model will not guess an unstated requirement either, only get lucky.` },
            { text: `Remove the tests and grade with an LLM judge`, why: `Wrong: that replaces a spec bug with judge noise and bias.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'grd-debug-zero-4',
          kind: 'open',
          bridge: `Finally, make this repeatable for a hundred tasks.`,
          interviewer: `How would you build a triage process so zero-pass tasks are classified automatically as broken, under-specified or genuinely hard?`,
          modelAnswer: `I would make it a pipeline with evidence at each branch.\n\nStage one is automated and cheap: positive and negative controls and the determinism double-run, run before any model sees the task. That removes most broken tasks. Stage two runs for tasks that reach zero: scan verifier logs for common infrastructure signatures such as import errors, permission denied, timeouts and network errors, and flag any signature that appears in most failures. A failure that is identical across rollouts points to the environment, because model failures are usually diverse.\n\nStage three is a spec-test check: a model given only the instruction writes a solution once, a human reviews failures. Stage four, for tasks that survive, is a blind human expert solve.\n\nEach task gets a label and the evidence: broken, under-specified, hard-valid, or unknown. Hard-valid tasks go into a holdback pool, since zeros can become learnable as training proceeds. I would track the share of zero tasks that turned out broken, because a high share means my upstream checks are too weak.`,
          keyPoints: [
            `Pre-flight controls remove most broken tasks`,
            `Log-signature scan: identical failures across rollouts point to the environment`,
            `Spec-test check and blind human solve for survivors`,
            `Label with evidence; hard-valid tasks go to a holdback pool; track the broken share`,
          ],
        },
      ],
      takeaway: `A zero is ambiguous: prove broken with controls and log signatures, then under-specified with a blind solve, and only then call it hard.`,
    },

    // ───────────────────────── N. Calibrating a grader ─────────────────────────
    {
      id: 'grd-calibrate-kappa',
      title: 'Calibrating a grader against labels',
      level: 'deep',
      setup: `You wrote a hybrid grader that uses a model judge for one criterion. Before using it you must show it agrees with a human, and you must be honest about how it fails.`,
      steps: [
        {
          id: 'grd-calibrate-kappa-1',
          kind: 'open',
          interviewer: `How do you calibrate a grader, and what do you report besides a single agreement number?`,
          modelAnswer: `I take thirty to fifty finished trajectories and label them by hand against the capability I intended to measure, not against my rubric. Labelling against the rubric only tells me the rubric agrees with itself. I label before I look at the grader's output so I am not anchored.\n\nThen I run the grader and report agreement, Cohen's kappa so chance agreement is accounted for, and the two error rates that matter: false pass, where the grader says pass and I say fail, and false fail. A single correlation or agreement number does not answer the production question of what the grader's rate of passing bad work is.\n\nI read every disagreement. Each is a spec bug, a rubric bug or a judge bug, and the list of failure modes is the real output, more than the score. I fix the spec first, then the rubric, then re-run.\n\nI write the resulting number next to the task. It expires the moment the rubric or judge prompt changes, and I should not calibrate on the set I later report results from. I also expect criteria drift: reading fifty outputs will change what I think the rubric should say.`,
          keyPoints: [
            `Label 30-50 trajectories by hand against the intended capability, before seeing grader output`,
            `Report agreement, kappa, false-pass and false-fail rates`,
            `Read disagreements as spec, rubric or judge bugs`,
            `Re-calibrate after any rubric edit; do not reuse the calibration set for reporting`,
          ],
        },
        {
          id: 'grd-calibrate-kappa-2',
          kind: 'mcq',
          bridge: `Work this one out on paper.`,
          interviewer: `On 50 trajectories: both say pass on 20; grader pass and human fail on 3; grader fail and human pass on 2; both say fail on 25. What is Cohen's kappa, roughly?`,
          options: [
            { text: `0.90, the raw agreement`, why: `Wrong: 45 of 50 agree, so raw agreement is 0.90, but kappa corrects for chance agreement and is lower.` },
            { text: `About 0.80`, why: `Correct: po = 45/50 = 0.90. Grader pass rate is 23/50 = 0.46 and human pass rate is 22/50 = 0.44, so pe = 0.46 x 0.44 + 0.54 x 0.56 = 0.2024 + 0.3024 = 0.5048. Kappa = (0.90 - 0.5048) / (1 - 0.5048), about 0.80.` },
            { text: `About 0.50`, why: `Wrong: this would imply agreement barely above chance; here observed agreement is 0.90 against 0.50 expected by chance.` },
            { text: `About 0.45`, why: `Wrong: this mixes up the expected-agreement term with kappa itself.` },
          ],
          answerIndex: 1,
        },
        {
          id: 'grd-calibrate-kappa-3',
          kind: 'open',
          bridge: `Good arithmetic. Now interpret it for a decision.`,
          interviewer: `Same table: kappa about 0.80. Is the grader good enough? What do the two error rates say?`,
          modelAnswer: `Kappa of 0.80 on its own is decent agreement, but I would not stop there, because the decision depends on which direction the errors go.\n\nFrom the table, 28 trajectories are human-fail (25 where the grader agrees plus 3 it passed), so the grader has 3 false passes out of 28, a false-pass rate of about 11 percent, and 2 false fails out of 22 human-pass trajectories, about 9 percent. On a training signal the false pass is the costly one, because the policy is paid for it and will learn to produce whatever triggers it. An 11 percent false-pass rate on this set means roughly one in nine bad attempts gets reward, which is a lot if the policy can find the pattern.\n\nSo I read the three false passes. If they share a pattern, say the judge accepts confident wording, I fix the rubric item or add a programmatic gate for it and recalibrate. I also note that fifty examples is a small sample, so those rates carry wide intervals.\n\nMy decision: not ready for training use yet. Acceptable for evaluation with the error rates reported, and fixable if the false passes cluster.`,
          keyPoints: [
            `False-pass 3/28 = about 11%; false-fail 2/22 = about 9%`,
            `False pass is the costlier error for training signal`,
            `Read the three false passes for a shared pattern; fix rubric or add a gate`,
            `Small sample, wide intervals; recalibrate after the fix`,
          ],
        },
        {
          id: 'grd-calibrate-kappa-4',
          kind: 'code-fill',
          bridge: `Finish with the bit you would put in the calibration script.`,
          interviewer: `Complete the false-pass rate: judge says pass, human says fail, divided by all human-fail cases.`,
          lang: 'python',
          template: `def false_pass_rate(pairs: list[tuple[bool, bool]]) -> float:
    # pairs are (grader_pass, human_pass)
    human_fail = [g for g, h in pairs if not h]
    return sum(___ for g in human_fail) / len(___)`,
          blanks: [[`g`, `1 if g else 0`, `bool(g)`], [`human_fail`]],
          explanation: `Restrict to trajectories the human labelled fail, then count how many of those the grader passed. The denominator is the number of human-fail cases, so the rate answers: of the bad attempts, what fraction does the grader reward.`,
        },
      ],
      takeaway: `Label first, report kappa plus false-pass and false-fail rates, read the disagreements, and treat the number as void once the rubric changes.`,
    },
  ],
}
