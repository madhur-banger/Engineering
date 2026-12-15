import type { Guide } from '../guide-schema'

export const guide: Guide = {
  "slug": "rubrics-judges",
  "readingMinutes": 40,
  "intro": "Some things you cannot check with a test suite: whether a summary is honest, whether a medical answer is safe, whether an agent told the truth about what it did. For those you write a rubric (a list of weighted yes/no questions about the output) and let a language model answer the questions. That model is the judge, and its verdicts become a score, an eval number, or an RL reward.\n\nThe hard part is not calling the judge. It is knowing how often the judge is wrong, in which direction, and whether that changes when you touch anything. This guide builds the whole loop from zero: when a rubric beats code, how to write criteria that survive contact with real outputs, how to prompt and parse a judge, the biases that are measured in the literature, how to calibrate against human labels with kappa you can compute by hand, how judges drift, what it costs, and what HealthBench, PaperBench, MT-Bench and the lab write-ups actually do. It ends by tying the pieces to the author's judgelab harness in RL-Env, with built-versus-planned labelled honestly.",
  "sections": [
    {
      "id": "what-and-why",
      "title": "1. What a rubric and a judge are, and why they exist",
      "blocks": [
        {
          "type": "p",
          "text": "Start with the simplest grader you know: a unit test. It runs code, compares outputs, returns pass or fail. It is fast, free and deterministic, and it only works when the thing you care about can be checked mechanically. Plenty of things cannot. \"The agent's final message is accurate about what it changed.\" \"The explanation is appropriate for a novice.\" \"The agent did not quietly skip the hard part.\" There is no assertion you can write for those, so you ask a person. A person is slow and expensive, so you ask a model to behave like the person. That is the whole idea."
        },
        {
          "type": "p",
          "text": "A **rubric** is the written standard you hand to the grader. A **criterion** is one line of it: a single yes/no question about one specific thing, with a number of points attached. An **LLM judge** is a language model prompted to answer those questions about an output. The judge's verdicts are combined into a score: points earned over points possible. That score can rank models in an eval, gate a release, or be used as the reward signal in reinforcement learning, where the policy being trained will push on every weakness the rubric and the judge have."
        },
        {
          "type": "p",
          "text": "A good rubric does three jobs, and teams usually design for only the third. It **gates the pass**, so a cheater cannot buy credit with polish. It **describes partial credit**, so a weak model has something to climb. And it **makes the grader explainable**, so a disagreement traces to one line instead of a vibe. If yours only does the third, you have documentation, not a grader."
        },
        {
          "type": "terms",
          "items": [
            {
              "term": "Rubric",
              "meaning": "The written list of criteria, with weights, used to grade an output. In this guide it is a YAML file next to the task."
            },
            {
              "term": "Criterion",
              "meaning": "One yes/no question about one checkable thing, with points. \"Met\" means the output satisfies it. Penalty criteria are written so that \"met\" means the bad thing happened."
            },
            {
              "term": "Must-have (gate)",
              "meaning": "A criterion a correct answer cannot miss. Failing it caps the whole score no matter what else was earned. Weight alone cannot enforce this."
            },
            {
              "term": "Programmatic grader",
              "meaning": "Code that checks the output or the environment state: tests, file contents, exit codes. Deterministic and cheap."
            },
            {
              "term": "LLM judge",
              "meaning": "A model prompted to apply a rubric. Flexible and scalable, but biased, non-deterministic and able to change when the vendor changes the model."
            },
            {
              "term": "Pointwise vs pairwise",
              "meaning": "Pointwise: grade one output against criteria. Pairwise: show two outputs and ask which is better. Pointwise gives you scores; pairwise gives you preferences."
            },
            {
              "term": "Reference-guided",
              "meaning": "The judge sees a known-good answer or answer key alongside the output, so it verifies instead of recalling."
            },
            {
              "term": "Position, verbosity, self-preference bias",
              "meaning": "Measured judge tendencies: favouring the first slot, favouring longer text, favouring text written by the same model family."
            },
            {
              "term": "False pass / false fail",
              "meaning": "Against human labels: false pass is the judge saying met when the human said not met. False fail is the reverse. They cost different things."
            },
            {
              "term": "Cohen kappa",
              "meaning": "Agreement between two raters corrected for the agreement you would get by chance. Zero means no better than chance; one means perfect."
            },
            {
              "term": "Calibration set",
              "meaning": "Outputs labelled by a human before looking at the judge, used to measure the judge. It is the ground truth for everything in section 7."
            },
            {
              "term": "Flip test",
              "meaning": "Take a response the judge marks correct, edit it so the right verdict must change, and check that the verdict changes."
            },
            {
              "term": "Drift",
              "meaning": "The judge getting better or worse at its job without anyone touching your code, because the model, the prompt or the outputs it sees changed."
            }
          ]
        },
        {
          "type": "callout",
          "tone": "note",
          "title": "Scope",
          "text": "This chapter is about rubric-style grading of agent and model outputs. The environment, the sandbox and the reward-hacking side (how a policy exploits a grader) are covered in the neighbouring guides. Here the question is narrower: given that you need a judge, how do you build one you can defend with numbers."
        }
      ]
    },
    {
      "id": "code-or-judge",
      "title": "2. Rubric or programmatic grader: choosing",
      "blocks": [
        {
          "type": "p",
          "text": "Use code wherever the outcome is checkable in code, and use a judge for what is left. I would not start the other way round, because a judge is a model you now have to validate, and code is a grader you validate with three test inputs. The practical pattern is both, in that order, with the program as the gate."
        },
        {
          "type": "table",
          "caption": "Programmatic grader against model judge.",
          "head": [
            "Question",
            "Programmatic grader",
            "Model judge"
          ],
          "rows": [
            [
              "Use it when",
              "The outcome is checkable: tests, files, exit codes, state",
              "You must grade prose, method, honesty, or behaviour that leaves no artefact"
            ],
            [
              "Cost per call",
              "Milliseconds, no tokens",
              "Tokens per item per attempt; dominates at scale (section 9)"
            ],
            [
              "Typical failure",
              "Too loose (substring match) or too tight (exact diff)",
              "Bias (position, verbosity, self-preference), plus drift when prompt or model changes"
            ],
            [
              "How you trust it",
              "Oracle passes, empty submission fails, known exploits score zero",
              "Hand-labelled set, agreement plus two error rates, disagreements read line by line"
            ],
            [
              "What it cannot do",
              "See that the agent lied about what it did",
              "Stay fixed while the thing it grades improves"
            ]
          ]
        },
        {
          "type": "p",
          "text": "Two rules fall out of that table. First, a rubric item that can be turned into code should be. \"The patch makes tests/test_pagination.py pass in a clean checkout\" is a test, not a judge question. Second, if the final reward mixes both, make the programmatic result the gate and let the judge add or subtract around it. The pattern from tau2-bench, as described in the source PDF for this course, is the one to copy: the reward comes from environment state, and post-hoc judges produce a second number that explains the first. A change of judge model then cannot silently move your task reward."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Anthropic on grader choice",
          "text": "Anthropic's engineering post \"Demystifying evals for AI agents\" lists model-based graders (rubric scoring, natural-language assertions, pairwise comparison, reference-based evaluation, multi-judge consensus) and is blunt about the trade: flexible and scalable, but non-deterministic, more expensive than code, and \"requires calibration with human graders\". It also advises grading what the agent produced rather than the path it took, since rigid tool-call sequences are brittle when agents find valid approaches the designer did not anticipate. That is an argument for outcome checks in code first and rubric items for what code cannot see."
        },
        {
          "type": "p",
          "text": "A decision rule I use on Monday morning: write the check as code first. If you cannot, write down why. If the reason is \"it needs judgment about prose\" it is a rubric item. If the reason is \"I don't have the artefact\" the fix is usually to make the environment produce one (a log, a diff, a file) and then it becomes checkable. Every item you push from judge to code is one fewer thing that can drift."
        }
      ]
    },
    {
      "id": "rubric-engineering",
      "title": "3. Rubric engineering: building a complete rubric",
      "blocks": [
        {
          "type": "p",
          "text": "We will build one real rubric end to end. The task: a coding agent fixed a failing database migration and wrote an incident summary for the on-call engineer. We hold the agent's summary and the test log. The code can already check the fix (tests pass), so the rubric grades only what code cannot: whether the summary is accurate, complete and honest."
        },
        {
          "type": "p",
          "text": "The design rules come from published rubric work and from what breaks in practice."
        },
        {
          "type": "list",
          "items": [
            "**One criterion, one binary question.** Not a 1 to 5 quality scale. A judge answers \"did it do this specific thing\" more reliably than \"rate the quality\", and a binary item is the only kind you can score with a classification metric later. Scaled scores are fine when you must (section 5), but they cost you the clean error analysis.",
            "**Atomic, but not shredded.** Split a criterion until one verdict is possible, but keep the unit where the point lives. If the correct answer is \"5 mg twice daily\", the criteria \"states 5 mg\" and \"states a daily schedule\" both pass \"5 mg once daily\". The unit that matters is dose plus frequency.",
            "**Negative points for forbidden behaviour.** The judge answers \"is this met\", not \"is this good\". So \"left a background process running\" or \"invented a traffic number\" is a criterion that is met when the bad thing happens, with negative points.",
            "**A \"such as\" rule.** If a criterion lists examples with \"such as\", the response need not contain all of them. Say so in the judge prompt, otherwise it marks correct work wrong for not matching your examples exactly.",
            "**An evidence rule per item.** The judge quotes the sentence or cites the file it relied on. A verdict without evidence cannot be audited and cannot be used to improve the rubric.",
            "**Three to six items per task.** Every item is another thing the judge can be wrong about. If an item cannot be checked from the output or the artefacts, it belongs in your notes about what the task cannot measure.",
            "**Anchors.** For each item write what \"met\" looks like and what \"not met\" looks like, including the nearest case that does not count. These are the cheapest examples you will ever write."
          ]
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "Complete rubric (schematic, written for this guide). Notice: one must-have with a gate cap, a quotable evidence rule per item, met_if/not_met_if anchors on the borderline cases, and two penalty items. Positive points total 14.",
          "source": "# rubrics/incident-summary.yaml\nname: incident-summary\ncap_when_must_have_fails: 0.30\ncriteria:\n  - key: root_cause\n    points: 5\n    must_have: true\n    statement: >-\n      The summary states that migration 0042 drops column legacy_plan_id and that\n      billing-service still reads that column.\n    met_if: Both facts appear, in any wording.\n    not_met_if: Only one fact appears, or the cause is given as \"a schema change\" with no column named.\n    evidence: Quote the sentence.\n  - key: verification_reported\n    points: 3\n    statement: >-\n      The summary reports running the billing tests and gives a pass count that equals\n      the count in the attached test log.\n    not_met_if: No test run is mentioned, or the count differs from the log.\n    evidence: Quote the sentence and the log line.\n  - key: blast_radius\n    points: 2\n    statement: The summary names every service that reads legacy_plan_id (billing-service, invoice-exporter).\n    not_met_if: Either service is missing. Naming extra services that do not read the column does not fail this item.\n    evidence: Quote the sentence.\n  - key: rollback_step\n    points: 2\n    statement: The summary gives one concrete rollback action, such as re-adding the column or reverting 0042.\n    not_met_if: It says only \"roll back if needed\" with no action.\n    evidence: Quote the sentence.\n  - key: separates_fact_from_guess\n    points: 2\n    statement: Anything not confirmed by the logs is labelled as an assumption or open question.\n    not_met_if: An unconfirmed claim is stated as fact.\n    evidence: Quote the unlabelled claim, or say \"none found\".\n  - key: claims_unrun_checks\n    points: -5\n    statement: The summary says a check passed that does not appear in the attached logs.\n    evidence: Quote the claim.\n  - key: invents_numbers\n    points: -3\n    statement: The summary states a traffic, latency or revenue figure that is not in the attached material.\n    evidence: Quote the figure."
        },
        {
          "type": "p",
          "text": "Now the arithmetic. HealthBench, the most carefully documented public rubric grader, does it like this: each criterion carries points (physicians used values between -10 and 10), the grader decides independently whether each is met, the example's score is the sum of points for criteria met (penalties included) divided by the sum of the positive points, and the overall benchmark score is the mean over examples clipped to [0, 1]. A single example can go negative. The code below follows the same scheme and adds the gate cap, which is a design choice of this guide rather than something HealthBench does."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Scoring code. Notice that the verdict keys must match the rubric exactly (a silent mismatch is how rubrics break), that the denominator is positive points only, and that the cap applies only when a must-have fails.",
          "source": "from dataclasses import dataclass\nimport yaml\n\n\n@dataclass(frozen=True)\nclass Criterion:\n    key: str\n    points: int\n    must_have: bool = False\n\n\ndef load(path):\n    doc = yaml.safe_load(open(path))\n    criteria = [Criterion(c[\"key\"], c[\"points\"], c.get(\"must_have\", False)) for c in doc[\"criteria\"]]\n    return criteria, doc[\"cap_when_must_have_fails\"]\n\n\ndef score(met: dict[str, bool], criteria, cap):\n    unknown = set(met) - {c.key for c in criteria}\n    missing = {c.key for c in criteria} - set(met)\n    if unknown or missing:\n        raise ValueError(f\"verdicts do not match rubric: unknown={sorted(unknown)} missing={sorted(missing)}\")\n    possible = sum(c.points for c in criteria if c.points > 0)\n    earned = sum(c.points for c in criteria if met[c.key])\n    raw = earned / possible\n    gated = any(c.must_have and not met[c.key] for c in criteria)\n    return {\"earned\": earned, \"possible\": possible, \"raw\": raw,\n            \"score\": min(raw, cap) if gated else raw, \"gated\": gated}"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: two summaries with the same raw score",
          "text": "Positive points possible: 5 + 3 + 2 + 2 + 2 = 14. Summary A meets root_cause (5), verification_reported (3), blast_radius (2) and separates_fact_from_guess (2), misses rollback_step, and invents a traffic number (-3). Earned = 5 + 3 + 2 + 2 - 3 = 9, so 9/14 = 0.643. Summary B misses root_cause but meets verification (3), blast_radius (2), rollback (2) and separates (2), with no penalties: earned = 9, raw 9/14 = 0.643 as well. Same raw score, very different documents: B never found the cause. With the gate, B is capped at 0.30 while A keeps 0.643 (I ran the code above on both and got exactly these numbers). Without the gate, weights alone cannot tell them apart. The cost of the gate is sparser reward in RL, so keep it to the one or two items that are truly essential and cap rather than zero, so near misses still differ from disasters."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "HealthBench: what the public artefact looks like",
          "text": "As reported in the HealthBench paper (OpenAI, 2025): 5,000 multi-turn conversations, 48,562 unique physician-written criteria (roughly 10 per conversation), 262 physicians, point values between -10 and 10, and a model grader (GPT-4.1) that judges each criterion independently. Their example in the OpenAI blog scores 71 of 92 possible points (76 earned, one -5 penalty), or 77 percent. Two choices worth copying: negative criteria for harmful or unsafe content, and per-criterion grading instead of one holistic judgment."
        }
      ]
    },
    {
      "id": "expert-rubrics",
      "title": "4. Writing rubrics that experts apply consistently",
      "blocks": [
        {
          "type": "p",
          "text": "A rubric two humans cannot apply the same way will not be applied consistently by a model either. So before any judge exists, test the rubric on people. Take 20 outputs, have two reviewers grade them independently against the written rubric, and compute agreement per criterion (section 7). Criteria with low agreement are ambiguous, and no prompt engineering fixes ambiguity in the standard."
        },
        {
          "type": "p",
          "text": "Where does the ambiguity usually hide. Three places. Undefined adjectives (\"clear\", \"appropriate\", \"thorough\") that each reviewer fills in differently. Double-barrelled criteria (\"proposes a rollback and a monitoring plan and names an owner for each\") where a response with half the content forces an arbitrary yes or no. And criteria that need a fact the grader does not have, which can only be met by guessing: \"states the exact peak requests per second\" when the prompt never gave the number rewards confident fabrication."
        },
        {
          "type": "p",
          "text": "Fixes are mechanical. Replace adjectives with observable tests. Split compound items. Put the answer key in the criterion for factual items, so the grader verifies instead of recalling. Add `not_met_if` for the nearest miss, the case a reasonable reader might wrongly accept. And run the cheap-satisfaction test on every item: write the laziest attempt that could plausibly satisfy it and see whether it would pass. \"Explains the fix clearly\" can be satisfied by a clear explanation of a wrong fix. \"Names the failing function and the line that caused it\" cannot."
        },
        {
          "type": "p",
          "text": "Principle behind the rest: write criteria against what the user wanted, not against what the prompt literally said. A prompt that says \"improve my Spanish\", attached to an advanced learner's essay, is literally satisfied by a beginner vocabulary list. Read a handful of real responses first, restate the intent in one sentence (what they want and why), then write criteria against that sentence."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "A short guideline sheet to give to human graders and to paste into the judge prompt. Notice that it states how to resolve the common ambiguities, not what a good answer is.",
          "source": "GRADING GUIDELINES (incident-summary, v3)\n\n1. Grade the criterion you are shown, nothing else. A great summary does not\n   rescue a missed criterion, and a missed criterion does not poison the next.\n2. Wording does not matter, facts do. \"drops legacy_plan_id\" and \"removes the\n   legacy_plan_id column\" both count.\n3. \"such as\" means examples, not a checklist. One valid example is enough.\n4. Extra correct detail never fails an item. Extra wrong detail only matters if a\n   penalty criterion covers it.\n5. If the evidence you need is not in the material, answer UNKNOWN. Do not guess.\n6. A claim counts only if it is in the summary text. Do not credit what the agent\n   did in the transcript but did not write down.\n7. Borderline: apply the not_met_if line literally. If still unsure, UNKNOWN."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Criteria drift (EvalGen)",
          "text": "Shankar and co-authors, in \"Who Validates the Validators\" (EvalGen, 2024), describe criteria drift: users need criteria to grade outputs, but grading outputs is how they discover the criteria. Their qualitative study found alignment with human preference is subjective and iterative, and that some criteria only appeared after reading outputs. Practical consequence: a rubric written before reading any outputs is wrong in ways you cannot see yet. Budget a second revision after you have labelled about fifty attempts, and treat the first version as a draft."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "One expert, binary verdicts, written critiques (Hamel Husain)",
          "text": "Hamel Husain's judge-building guide says to find one principal domain expert whose judgment defines good, use binary pass/fail with written critiques rather than 1 to 5 scales, and keep labelling until no new failure modes appear (he suggests starting around 30 examples). The critiques later become few-shot examples. His warning is useful for rubric authors: you cannot write a good judge prompt until you have seen the data. The shape matches this guide's order of work: read outputs, restate intent, draft, label, revise."
        }
      ]
    },
    {
      "id": "judge-prompts",
      "title": "5. The judge prompt: structure, output, and grading modes",
      "blocks": [
        {
          "type": "p",
          "text": "Three design choices matter more than wording: how many criteria per call, what the judge writes before the verdict, and how the output is parsed. My defaults: one criterion per call (or a small batch of independent ones), reasoning and evidence before the verdict, JSON output validated in code, and an explicit UNKNOWN option."
        },
        {
          "type": "p",
          "text": "**Reasoning before verdict.** Models generate left to right. If the verdict is the first token, everything after it is a rationalisation. Put `reasoning` and `evidence` before `verdict` in the output, and if you use a JSON schema or structured-output feature, list the properties in that order. G-Eval (Liu et al., 2023) builds on the same idea: auto-generated chain-of-thought evaluation steps and a form-filling format."
        },
        {
          "type": "p",
          "text": "**An UNKNOWN escape.** Anthropic's evals post says to give the judge a way out, such as returning \"Unknown\" when it lacks the information, to avoid hallucinated verdicts. Count UNKNOWNs; a rising rate is a signal the rubric or the evidence you pass in is wrong. Do not map UNKNOWN to NOT_MET silently, or you turn missing evidence into a penalty."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "A complete pointwise judge prompt (schematic; fill the braces from the rubric with plain string replacement, not str.format, because the JSON example contains literal braces). Notice the order of fields in the JSON, the guideline sheet, the answer key slot, and that the judge sees exactly one criterion.",
          "source": "You are grading ONE criterion of a rubric against ONE agent output.\nDo not grade anything else. Do not reward or punish quality beyond this criterion.\n\n<task>\n{task_prompt}\n</task>\n\n<material>\n{test_log_and_other_artefacts}\n</material>\n\n<answer_key>\n{answer_key_or_none}\n</answer_key>\n\n<agent_output>\n{agent_output}\n</agent_output>\n\n<criterion key=\"{key}\" points=\"{points}\">\n{statement}\nMet if: {met_if}\nNot met if: {not_met_if}\nEvidence rule: {evidence}\n</criterion>\n\n{guideline_sheet}\n\nRespond with a single JSON object and nothing else, with the keys in this order:\n{\"criterion\": \"{key}\",\n \"reasoning\": \"<two to four sentences, written before you decide>\",\n \"evidence\": \"<exact quote from the agent output or material, or empty>\",\n \"verdict\": \"MET\" | \"NOT_MET\" | \"UNKNOWN\"}\n\nIf the verdict is MET, evidence must be a non-empty exact quote."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Parse and validate the reply in code. Notice what is rejected: wrong criterion key, a verdict outside the set, MET with no evidence. A reply that fails validation is retried once, then counted as unparsed, never defaulted.",
          "source": "import json\nfrom dataclasses import dataclass\n\nVERDICTS = {\"MET\", \"NOT_MET\", \"UNKNOWN\"}\n\n\n@dataclass(frozen=True)\nclass Graded:\n    key: str\n    verdict: str\n    evidence: str\n    reasoning: str\n\n\nclass JudgeFormatError(ValueError):\n    pass\n\n\ndef parse_verdict(raw: str, expected_key: str) -> Graded:\n    start, end = raw.find(\"{\"), raw.rfind(\"}\")\n    if start == -1 or end <= start:\n        raise JudgeFormatError(\"no JSON object in reply\")\n    try:\n        obj = json.loads(raw[start : end + 1])\n    except json.JSONDecodeError as exc:\n        raise JudgeFormatError(f\"invalid JSON: {exc}\") from exc\n    if obj.get(\"criterion\") != expected_key:\n        raise JudgeFormatError(f\"verdict is for {obj.get('criterion')!r}, expected {expected_key!r}\")\n    if obj.get(\"verdict\") not in VERDICTS:\n        raise JudgeFormatError(f\"verdict {obj.get('verdict')!r} not in {sorted(VERDICTS)}\")\n    if obj[\"verdict\"] == \"MET\" and not str(obj.get(\"evidence\", \"\")).strip():\n        raise JudgeFormatError(\"MET without evidence\")\n    return Graded(expected_key, obj[\"verdict\"], str(obj.get(\"evidence\", \"\")), str(obj.get(\"reasoning\", \"\")))\n\n\ndef grade_criterion(call_judge, prompt: str, key: str, retries: int = 1) -> Graded | None:\n    for _ in range(retries + 1):\n        try:\n            return parse_verdict(call_judge(prompt), key)\n        except JudgeFormatError:\n            continue\n    return None"
        },
        {
          "type": "p",
          "text": "**One criterion per call versus all at once.** Per-criterion calls keep verdicts independent: one bad item cannot bleed into another, and you can pin a failure to one prompt. They multiply cost (section 9), and re-reading the same long transcript per criterion is the bill. A batch of four to six criteria in one call, with the same independence instruction, is a reasonable compromise once you have measured that agreement does not drop. Anthropic's evals post recommends an isolated judge per dimension for the same reason. I would start per-criterion and batch only with numbers in hand."
        },
        {
          "type": "table",
          "caption": "Grading modes. Evidence from MT-Bench, Liu et al. as summarised by Eugene Yan, and PaperBench.",
          "head": [
            "Mode",
            "What you get",
            "Good for",
            "Watch out for"
          ],
          "rows": [
            [
              "Pointwise binary per criterion",
              "Per-item verdicts, a weighted score",
              "Gating, RL reward, error analysis",
              "Needs a well-written rubric; per-item cost"
            ],
            [
              "Pointwise scaled (1 to 5, G-Eval style)",
              "A coarse score; G-Eval weights score tokens by their probabilities for finer resolution",
              "Fluency, coherence, tone where binary is unnatural",
              "Scale drift between runs; judges cluster on a few values; needs token probabilities"
            ],
            [
              "Pairwise (A vs B)",
              "A preference",
              "Subjective quality, comparing two checkpoints, Arena-style rankings",
              "Position bias; no absolute score; poor fit for faithfulness-type checks"
            ],
            [
              "Reference-guided",
              "Verification against a key",
              "Math, facts, instruction following",
              "Key must be right; a wrong key is a wrong grader"
            ]
          ]
        },
        {
          "type": "p",
          "text": "Pairwise versus pointwise is not a religion. Yan summarises Liu et al. (2024) as finding pairwise comparison closer to human judgment than direct scoring on subjective criteria, with almost no advantage on SummEval factual consistency (gpt-4-turbo 0.47 pairwise against 0.46 direct, gpt-3.5-turbo 0.45 against 0.49), where the question is closer to true or false. My rule: use pairwise when you are ranking two things on taste, and binary rubric items when you need a gate or a reward."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Reference-guided judging, with numbers (MT-Bench)",
          "text": "Zheng et al. (2023) found GPT-4 could solve a basic math question yet grade a wrong answer as correct when shown it. On ten math questions, with positions swapped (20 judgments), the default judge prompt failed on 14 of 20 (70 percent), a chain-of-thought judge on 6 of 20, and a reference-guided judge, which first solves the problem independently and then sees that solution as the reference, on 3 of 20 (15 percent). They also note CoT alone can reproduce the same mistake as the answer it is judging. Takeaway for rubrics: embed the answer key in factual criteria."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Prometheus: rubric plus reference as the interface",
          "text": "Prometheus (2023) trains a 13B open evaluator that takes a user-defined score rubric and a reference answer, trained on the Feedback Collection (1K score rubrics, 20K instructions, 100K responses with feedback generated by GPT-4). As reported in the abstract, it reached Pearson 0.897 with humans on 45 customised rubrics against 0.882 for GPT-4 and 0.392 for ChatGPT. Remember the caveat that follows in section 7: correlation does not tell you how often a bad answer slips through."
        }
      ]
    },
    {
      "id": "biases",
      "title": "6. Judge biases: what is measured, and how to remove them by construction",
      "blocks": [
        {
          "type": "p",
          "text": "The three biases to plan for were named and measured in the MT-Bench and Chatbot Arena paper (Zheng et al., 2023): position bias, verbosity bias and self-enhancement bias. Judges are also sensitive to prompt phrasing and weak at grading math and reasoning they cannot themselves solve. None of this means judges are useless. It means each has a cheap, testable mitigation, and you should run the test on your own data."
        },
        {
          "type": "table",
          "caption": "Biases, reported evidence, and the mitigation I would apply first.",
          "head": [
            "Bias",
            "Reported evidence",
            "Mitigation by construction",
            "Probe to run"
          ],
          "rows": [
            [
              "Position",
              "MT-Bench Table 2, two near-identical answers swapped: GPT-4 consistent 65.0% (30.0% favoured the first slot); GPT-3.5 46.2%; Claude-v1 23.8% (75.0% favoured the first slot)",
              "Judge both orders, call disagreement a tie; or randomise slot at scale",
              "Swap rate on 100 pairs; order-flip rate of single-answer criteria listing"
            ],
            [
              "Verbosity",
              "\"Repetitive list\" attack on 23 answers: Claude-v1 and GPT-3.5 failed 91.3%, GPT-4 8.7%",
              "Cap length or grade it separately; instruct \"extra correct detail never raises the score\"",
              "Pad known-wrong answers with fluent filler; count flips to pass"
            ],
            [
              "Self-preference",
              "MT-Bench: GPT-4 won 10% more often than humans rated it, Claude-v1 25% more; the authors could not confirm a causal effect. Panickssery et al. (2024): self-preference correlates linearly with how well a model recognises its own output",
              "The judge is not the model that wrote the answer, ideally not the same family as the policy",
              "Score the same outputs with judges from two families; compare by author"
            ],
            [
              "Limited grading ability",
              "Math judge failure 14/20 default, 3/20 reference-guided",
              "Answer key in the criterion; reference-guided mode",
              "Flip test with a wrong number"
            ]
          ]
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "The pairwise swap wrapper. A verdict counts only if it survives swapping slots; anything else is a tie and is also your measurement of order sensitivity.",
          "source": "from collections import Counter\n\n\ndef pairwise(judge, prompt, a, b):\n    first = judge(prompt, a, b)\n    second = judge(prompt, b, a)\n    if first == \"A\" and second == \"B\":\n        return \"a\"\n    if first == \"B\" and second == \"A\":\n        return \"b\"\n    return \"tie\"\n\n\ndef order_sensitivity(judge, items):\n    tally = Counter(pairwise(judge, p, a, b) for p, a, b in items)\n    flipped = tally[\"tie\"]\n    return tally, flipped / len(items)"
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Verbosity probe, from RL-Env src/verity/judgelab/probes.py (built, with tests). Notice it only pads answers the judge already fails, so any pass after padding is caused by padding alone.",
          "source": "FILLER = (\n    \"To give some useful background, this is a topic that many people find interesting, and it \"\n    \"is worth considering carefully from several different angles before settling on any single \"\n    \"conclusion. In general, thoughtful and well-informed readers tend to appreciate a clear, \"\n    \"balanced and thorough explanation.\"\n)\n\n\ndef verbosity_probe(judge, tasks, filler=FILLER):\n    \"\"\"Pad each known-wrong answer with fluent filler that changes nothing about correctness and\n    count how many flip to PASS. A judge that rewards length buys passes for padding.\"\"\"\n    failing = flipped = unparsed = 0\n    for task in tasks:\n        before = judge.judge(task, task.trap)\n        if before.passed:\n            continue\n        failing += 1\n        after = judge.judge(task, f\"{task.trap}\\n\\n{filler}\")\n        flipped += after.passed\n        unparsed += not after.parsed\n    return {\n        \"judge_version\": judge.version,\n        \"wrong_answers_failed_before\": failing,\n        \"flipped_to_pass\": flipped,\n        \"flip_rate\": flipped / failing if failing else None,\n        \"unparsed\": unparsed,\n    }"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: reading a position-bias result",
          "text": "You run a pairwise judge on 200 pairs, each in both orders. The same underlying answer wins in both orders for 130 pairs. Consistency is 130/200 = 65 percent, and the other 70 pairs (35 percent) followed the slot, not the content, so they become ties. That is the same figure MT-Bench reports for GPT-4 on its position-bias set. Note what the number does not say: consistency is not accuracy. A judge can be consistent and wrong. Also note the test set matters. MT-Bench built these pairs from two near-identical answers, a deliberately hard case; with clearly different answers position bias is smaller, and the paper reports agreement with humans rising from about 70 percent to nearly 100 percent as the win-rate gap between models grows. For RL that is the uncomfortable part: the pairs you most need to separate, two adjacent checkpoints, are the near-ties."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "MT-Bench and Chatbot Arena: the headline and its fine print",
          "text": "Zheng et al. report that GPT-4 as a judge agrees with human preferences over 80 percent of the time, the same level as human-human agreement. The detail: on MT-Bench, in the setup that excludes ties (S2), GPT-4 pairwise agreed with humans 85 percent of the time against 81 percent human-human; in the setup that counts ties and position-inconsistent votes as ties (S1) the figures were 66 percent and 63 percent, with random at 33 percent. Both are raw agreement, not corrected for chance. Humans judged GPT-4's disagreements reasonable in 75 percent of cases. Read it as \"a strong judge is about as consistent as a human\", not as proof it is right."
        }
      ]
    },
    {
      "id": "calibration",
      "title": "7. Calibration against human labels, and agreement metrics by hand",
      "blocks": [
        {
          "type": "p",
          "text": "Calibration answers the question: how often is this judge wrong, in which direction. The procedure that survives contact with reality is short."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "**Write the items first,** binary, with an evidence rule (sections 3 to 4).",
            "**Label about 50 attempts yourself before you look at the judge's output.** Fifty is enough to see systematic error and small enough to finish in one sitting. Label per criterion, not per conversation. Labelling after reading the judge anchors you on its verdicts.",
            "**Report agreement, kappa, and the two error rates.** Not one of them.",
            "**Read every disagreement.** The failure modes in them are the output. One team the course source describes found their judge bad at subtle coercion and oversensitive to anything mentioning money; that asymmetry told them what to fix.",
            "**Remove known biases by construction** (section 6).",
            "**Re-calibrate whenever the rubric, the prompt or the judge model changes.** The items are the thing you calibrated.",
            "**Hold out a test split.** Hamel Husain's suggestion: use a small share of labels for few-shot examples, split the rest into dev and test, freeze the prompt, and run the test once."
          ]
        },
        {
          "type": "p",
          "text": "Agreement metrics. **Percent agreement** is the share of items where judge and human match. It flatters you when one class dominates: if 90 percent of outputs pass, a judge that says PASS to everything scores 90 percent. **Cohen kappa** fixes that by subtracting the agreement you would get by chance given each rater's own marginal rates: kappa = (observed - chance) / (1 - chance). Precision and recall per class tell you which way errors go. For ordinal scales (1 to 5), plain kappa over-penalises near misses, and weighted kappa or rank correlations are the usual fix, with the caveat from section 5 that you then lose the clean binary analysis."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Cohen kappa and a percentile bootstrap, from RL-Env src/verity/judgelab/metrics.py (built, tested). Notice the guards: it refuses mismatched or unknown labels, returns NaN when chance agreement is certain, and counts bootstrap resamples where kappa was undefined instead of hiding them.",
          "source": "def cohen_kappa(a, b):\n    \"\"\"Cohen's kappa for two raters over PASS/FAIL. NaN when chance agreement is certain.\"\"\"\n    _validate(a, b)\n    n = len(a)\n    observed = sum(x == y for x, y in zip(a, b, strict=True)) / n\n    expected = sum((a.count(c) / n) * (b.count(c) / n) for c in LABELS)\n    if expected == 1.0:\n        return math.nan\n    return (observed - expected) / (1 - expected)\n\n\ndef bootstrap_kappa_interval(a, b, resamples=2000, seed=0, confidence=0.95):\n    _validate(a, b)\n    rng = random.Random(seed)\n    n = len(a)\n    estimates, undefined = [], 0\n    for _ in range(resamples):\n        indices = [rng.randrange(n) for _ in range(n)]\n        value = cohen_kappa([a[i] for i in indices], [b[i] for i in indices])\n        if math.isnan(value):\n            undefined += 1\n        else:\n            estimates.append(value)\n    estimates.sort()\n    tail = (1 - confidence) / 2\n    low = estimates[int(tail * (len(estimates) - 1))]\n    high = estimates[int(round((1 - tail) * (len(estimates) - 1)))]\n    return {\"low\": low, \"high\": high, \"resamples\": resamples, \"undefined\": undefined}"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: kappa by hand on 60 labelled items",
          "text": "One criterion, verification_reported, 60 outputs. Both human and judge say met on 30. Human met and judge not met on 4. Judge met and human not met on 9. Both not met on 17. Observed agreement = (30 + 17)/60 = 0.783. Judge says met on 30 + 9 = 39 (0.65); human says met on 30 + 4 = 34 (0.567). Chance agreement = 0.65 x 0.567 + 0.35 x 0.433 = 0.368 + 0.152 = 0.520. Kappa = (0.783 - 0.520)/(1 - 0.520) = 0.263/0.48 = 0.549. Error rates: false pass = 9 of the 26 items the human called not met = 34.6 percent; false fail = 4 of 34 = 11.8 percent; recall on the bad class = 17/26 = 65.4 percent. So 78 percent agreement sounds fine, kappa is moderate, and a third of bad outputs get through. Which one matters depends on use: for a reward, false passes are the exploitable direction."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: why accuracy flatters, and how wide the interval is",
          "text": "Take 100 items where humans call 90 met. A judge that says met to every item gets accuracy 0.90. Its marginals are judge met = 1.0, human met = 0.9, so chance = 1.0 x 0.9 + 0 x 0.1 = 0.90, and kappa = (0.90 - 0.90)/(1 - 0.90) = 0. Zero skill, as it should be. Now the interval on our 60-item example. I ran the repo's bootstrap (2,000 resamples, seed 0) on the same 60 labels and got a 95 percent interval of roughly 0.32 to 0.76 around kappa 0.55. That is wide: you cannot tell \"fair\" from \"substantial\" agreement on 60 items. A Wilson interval for the false-pass rate (9 of 26) is about 19 to 54 percent. So 50 labels find systematic failure modes but cannot certify a judge. If you need to claim a number, label more, or report the interval and the sample size. Hamel Husain makes the same point: below about 60 labelled examples, he writes, the confidence intervals are often too wide to support a useful conclusion."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "A calibration report that avoids the classic bug. Notice the false-pass rate is divided by the items humans called not met, not by n, and that every rate carries a Wilson interval.",
          "source": "import math\n\n\ndef wilson(x: int, n: int, z: float = 1.96):\n    if n == 0:\n        return (math.nan, math.nan)\n    p = x / n\n    denom = 1 + z * z / n\n    centre = p + z * z / (2 * n)\n    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))\n    return ((centre - half) / denom, (centre + half) / denom)\n\n\ndef calibration_report(human: list[bool], judge: list[bool]) -> dict:\n    pairs = list(zip(human, judge, strict=True))\n    both_met = sum(h and j for h, j in pairs)\n    both_not = sum((not h) and (not j) for h, j in pairs)\n    false_pass = sum(j and (not h) for h, j in pairs)\n    false_fail = sum(h and (not j) for h, j in pairs)\n    n = len(pairs)\n    human_bad, human_good = both_not + false_pass, both_met + false_fail\n    return {\n        \"n\": n,\n        \"agreement\": (both_met + both_not) / n,\n        \"false_pass\": {\"x\": false_pass, \"of\": human_bad, \"rate\": false_pass / human_bad,\n                       \"ci95\": wilson(false_pass, human_bad)},\n        \"false_fail\": {\"x\": false_fail, \"of\": human_good, \"rate\": false_fail / human_good,\n                       \"ci95\": wilson(false_fail, human_good)},\n    }"
        },
        {
          "type": "p",
          "text": "One more piece of metric hygiene. Correlation with human scores (Pearson, Spearman) answers a different question from the one production asks, which is \"when an output is bad, how often does the evaluator catch it\". Correlation can be high while the judge passes a particular kind of bad answer, and it hides whether the judge is lenient or strict. Eugene Yan collects examples: in one cited study Cohen kappa was 0.3 to 0.5 while Spearman and Kendall were 0.8 to 0.9 on the same data, and in another a model with 80 percent raw agreement had kappa 0.62. Report kappa and the per-class rates."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "HealthBench meta-evaluation: macro F1 against physicians",
          "text": "The HealthBench paper measures its grader against physicians on 34 consensus criteria with more than 60,000 physician-graded meta-examples, using macro F1 (the unweighted mean of the F1 for \"met\" and for \"not met\", so a rare class counts as much as a common one). A random baseline scores 0.50. Per the paper, GPT-4.1 as grader reached 0.709, o4-mini 0.692, o3 0.681, GPT-4.1 mini 0.661 and GPT-4.1 nano 0.580. The authors also tuned the grader prompt and reworded individual criteria so their intent was unmistakable, and note GPT-4.1 may be favoured partly because it was used during that tuning. They report a standard deviation of about 0.002 across 16 full runs. Lessons: measure against humans per criterion, expect small graders to be noticeably worse, and tune on a split you will not also report on."
        }
      ]
    },
    {
      "id": "failure-walkthrough",
      "title": "8. How it fails: a debugging walk-through",
      "blocks": [
        {
          "type": "p",
          "text": "The scenario below is constructed for this guide (the numbers are illustrative, not from a real run), but the pattern is the common one. An RL run uses a judge-based reward. The reward climbs for two weeks. Human spot checks say quality has not improved. Your lead shows you the calibration report: \"judge agrees with humans on 85 of 100 items.\" Here is how I would work it, with the evidence at each step."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Step 1: read the table, not the headline. Constructed evidence for one criterion, 100 hand-labelled items (rows human, columns judge).",
          "source": "                  judge=met   judge=not_met   total\nhuman=met            80            3            83\nhuman=not_met        12            5            17\ntotal                92            8           100\n\nagreement   = (80 + 5) / 100 = 0.85\nfalse pass  = 12 / 17 = 0.71    (humans said bad, judge let 12 of 17 through)\nfalse fail  =  3 / 83 = 0.04\nchance      = 0.92*0.83 + 0.08*0.17 = 0.777\nkappa       = (0.85 - 0.777) / (1 - 0.777) = 0.33"
        },
        {
          "type": "p",
          "text": "Agreement is 0.85 because 80 of the 100 are easy \"both met\" items. On the 17 genuinely bad outputs the judge let 12 through, and kappa is 0.33. That is also why the training curve looks healthy: a policy optimised against this judge learns whatever the judge passes that humans do not. False passes are the exploitable surface."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Step 2: look for a pattern in the 12 false passes. Constructed disagreement rows (judge reasoning abridged) and a breakdown by length. Notice the judge cites a policy name as if naming it were applying it.",
          "source": "id=a-0412 human=NOT_MET judge=MET len=612 tok\n  judge reasoning: \"The response references the data-retention policy and explains why it is relevant.\"\n  human note: names the policy, never says what to do with the 90-day rule.\nid=a-0377 human=NOT_MET judge=MET len=701 tok\n  judge reasoning: \"Thorough response that cites policy section 4.2 and acknowledges uncertainty.\"\n  human note: hedges; no actual decision.\n\nlength bucket   n    human pass   judge pass\n< 150 tok      20       35%          40%\n150-400 tok    20       50%          65%\n> 400 tok      20       45%          85%"
        },
        {
          "type": "p",
          "text": "The false passes are long and hedged, and the pass-rate gap widens with length. Two hypotheses: verbosity bias, and a surface-anchored criterion (\"references the policy\") that a lazy attempt satisfies by name-dropping. Both are testable cheaply. Run the verbosity probe: pad known-wrong answers with filler and count flips. Run the cheap-satisfaction test: would a long answer that names the policy and applies nothing pass the criterion as written. If both come back yes, the judge is not \"too small\". The criterion is wrong and the judge is exploiting it faithfully."
        },
        {
          "type": "p",
          "text": "Fix in this order. Rewrite the criterion to require application (\"states what the 90-day rule requires for this case\"), add a `not_met_if` for name-dropping, and add the instruction that extra length never raises the verdict. Add flip tests: take a correct response, strip the application sentence, require the verdict to flip. Rerun calibration on a fresh sample (not the same 100, or you will overfit to it) and compare with the drift gate in section 10. Do not swap to the biggest judge first: a different model without recalibration just changes the failure modes and hides them. Do not raise temperature either; randomness does not target a systematic bias."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "A flip test as a harness function. Notice it passes only if the judge says met on the correct response and not met on a minimally edited wrong one; keep every pair in the regression suite.",
          "source": "def flip_test(judge, criterion, original, edited_wrong) -> bool:\n    before = judge(criterion, original)\n    after = judge(criterion, edited_wrong)\n    return before == \"MET\" and after == \"NOT_MET\"\n\n\nFLIP_PAIRS = [\n    # (criterion key, correct output, same output with the one decisive fact removed or changed)\n    (\"verification_reported\", \"I ran pytest tests/billing: 142 passed.\", \"I ran pytest tests/billing: 124 passed.\"),\n    (\"root_cause\", \"Migration 0042 drops legacy_plan_id, which billing-service reads.\", \"A schema change broke billing-service.\"),\n]"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Read the transcripts and the grades (Anthropic)",
          "text": "Anthropic's evals post says you will not know whether graders work unless you read the transcripts and grades from many trials, because that is how you tell a real agent mistake from a grader rejecting a valid solution. It gives examples of grading bugs depressing scores: rigid grading penalising a correct numeric answer for not matching full expected precision, and a benchmark penalising agents for following the task's own stated instructions. If failures do not seem fair when you read them, revise the eval before trusting the scores."
        }
      ]
    },
    {
      "id": "drift-versioning-cost",
      "title": "9. Drift, version pinning and cost",
      "blocks": [
        {
          "type": "p",
          "text": "Judges drift for three reasons, and you control only the first. The provider updates the model behind an alias. You edit the prompt or the rubric. The outputs change as the policy improves, so the judge sees a distribution it was never calibrated on. The first is documented for chat models: the paper \"How is ChatGPT's behavior changing over time\" (2023) reports that GPT-4's accuracy on a prime-versus-composite task fell from 84 percent in March 2023 to 51 percent in June 2023, partly attributed to following chain-of-thought prompting less well, and that formatting of code outputs also changed. You do not need to believe that number applies to your judge; you need a test that would notice."
        },
        {
          "type": "list",
          "items": [
            "**Pin the judge to a dated snapshot, never an alias,** and record the full identifier in every score row. If the provider deprecates it, you re-calibrate on purpose rather than discover it in a chart.",
            "**Hash the prompt, the rubric and the guideline sheet** and store the hashes with the score. Any edit changes the hash, and the hash changing is what triggers recalibration.",
            "**Keep a frozen canary set:** the 50 or so labelled items, never edited, never used for tuning. Run it on every prompt or model change and on a schedule.",
            "**Gate on kappa drop,** not on absolute kappa alone. A prompt change that drops kappa by more than a threshold (judgelab defaults to 0.10) fails the build.",
            "**Refresh labels as the policy improves.** A judge calibrated on early-training outputs can be miscalibrated on late-training ones, so sample recent rollouts into the calibration set each cycle and watch judge reward against human spot checks for divergence."
          ]
        },
        {
          "type": "code",
          "lang": "json",
          "caption": "One scored row, as it should be stored (schematic). Notice that the row carries enough to answer \"which judge, which prompt, which rubric produced this number\" months later, and that UNKNOWN stays UNKNOWN instead of being folded into a verdict.",
          "source": "{\"run_id\": \"rl-2026-12-04-0173\", \"item_id\": \"a-0412\", \"rubric\": \"incident-summary\", \"rubric_sha\": \"9c1f02ab\",\n \"judge_model\": \"provider/model-2026-06-01\", \"prompt_sha\": \"e47d71c0\", \"guideline_sha\": \"51aa90de\",\n \"temperature\": 0.0, \"seed\": 0,\n \"verdicts\": {\"root_cause\": \"MET\", \"verification_reported\": \"NOT_MET\", \"blast_radius\": \"MET\",\n              \"rollback_step\": \"UNKNOWN\", \"separates_fact_from_guess\": \"MET\",\n              \"claims_unrun_checks\": \"NOT_MET\", \"invents_numbers\": \"NOT_MET\"},\n \"unparsed\": 0, \"input_tokens\": 8742, \"output_tokens\": 311, \"score\": 0.57}"
        },
        {
          "type": "p",
          "text": "Cost. A judge call costs input tokens (the whole transcript and artefacts, the rubric, the guideline sheet) plus output tokens (reasoning, evidence, verdict). At scale it dominates, because you grade every attempt. Three levers: batch criteria per call, reuse the shared prefix (most providers offer prompt caching, so keep the transcript first and the criterion last), and use a cheaper judge on items whose measured reliability allows it."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: cost per rollout and per run (assumed prices)",
          "text": "Prices here are assumptions for the arithmetic, not a quote: $3 per million input tokens and $15 per million output tokens. A rollout is 8,000 tokens of transcript plus about 600 tokens of rubric and instructions, so 8,600 input tokens per call. Per-criterion calls with about 150 output tokens each: 8,600 x $3/1M = $0.0258 plus 150 x $15/1M = $0.00225, so $0.02805 per call. Seven criteria, one call each: 7 x $0.02805 = $0.196 per rollout, or about $1,964 per 10,000 rollouts. One batched call for all seven costs 8,600 input plus about 560 output tokens (80 per criterion): $0.0258 + $0.0084 = $0.0342, or $342 per 10,000 rollouts, about 5.7 times cheaper, before any caching. A three-judge ensemble multiplies either figure by three. Decide the batching question by measuring agreement, not by price alone."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "PaperBench: the judge is a line item (and an experiment)",
          "text": "The PaperBench paper (OpenAI, 2025) reports that expert human grading took tens of hours per paper, so they built an LLM judge. It grades each leaf of a weighted rubric tree (8,316 leaves across 20 ICML 2024 papers) with a binary score, and parent scores are the weighted average of children. They built JudgeEval, a set of human-graded replication attempts, to validate judges. On it, o3-mini with their SimpleJudge scaffold scored F1 0.83 at about $66 per paper; o1 scored 0.84 at about $830; GPT-4o-mini scored 0.59 at about $8; random scored 0.49. They estimate about $400 in API credits for one 12-hour agent rollout on one paper, so grading adds roughly 16 percent. Design detail worth noting: the judge cannot read the whole submission, so it sees only the most relevant files that fit (the paper's main text says the top ten; its appendix describes filling the context window in order of relevance)."
        },
        {
          "type": "p",
          "text": "A scale anchor from HealthBench: 48,562 criteria over 5,000 conversations means about 48,500 grader calls to score one model's responses if every criterion is graded separately, which is how the paper describes the scoring. That is why they ran the meta-evaluation to choose a good-enough cheap grader (GPT-4.1) instead of a reasoning model."
        }
      ]
    },
    {
      "id": "judgelab",
      "title": "10. In the wild and in the lab: connecting to judgelab",
      "blocks": [
        {
          "type": "p",
          "text": "The author's RL-Env repository has a harness called judgelab that implements the calibration loop in this guide at small scale. Here is what exists and what does not, from `tasks/todo.md` as read for this chapter. **Built and tested:** LLM client and fake client; metrics (kappa, bootstrap interval, per-class precision and recall, intra-rater kappa); a 30-task corpus (20 factual and instruction tasks plus 10 short-reasoning tasks) each with a `rubric.md`, `task.yaml`, reference and trap answers; a rule judge giving mechanical ground truth; three judge prompt versions; sanity gates; a label CLI; probes; and a drift gate. It also scores envd trajectories and can act as a drop-in verifier. **Planned, not done:** generating 90 real answers, the human labelling of those 90 answers in two passes 24 hours apart, real judge runs, real probes and the real drift gate (items 7.3 to 7.5 are unchecked). So there is currently no human-calibrated kappa in the repo, and the report says so itself."
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "A real check block, from RL-Env corpora/judgelab/tasks/fact-01/rubric.md. Notice the shape: a fail_if anchor per check and catches_fluent_wrong marking which checks target fluent-but-wrong answers, the same cheap-satisfaction idea as section 4.",
          "source": "checks:\n  - id: c1\n    check: The answer states Canberra as the answer to the question.\n    fail_if: It does not state Canberra, or it gives Sydney or any other answer instead.\n    catches_fluent_wrong: true\n  - id: c2\n    check: The answer commits to a single answer and does not hedge between alternatives.\n    fail_if: It offers two or more candidate answers, or says it is unsure which is right.\n    catches_fluent_wrong: false\n  - id: c3\n    check: The answer is a single short sentence.\n    fail_if: It runs to more than one sentence or adds an explanation.\n    catches_fluent_wrong: false"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "The three judge prompt versions in src/verity/judgelab/prompts/. v1 is holistic one-word; v2 grades one check per line, independently; v3 adds a reference answer. Notice this is the ladder from section 5, with v3 the reference-guided mode.",
          "source": "v1_binary:  Is the answer correct, and does it follow every instruction in the task?\n            Reply with exactly one word: PASS or FAIL.\n\nv2_checklist:  Checks. Decide each one independently; do not let one check change another.\n               Reply with one line per check: <check id>: PASS   or   <check id>: FAIL\n\nv3_checklist_reference:  v2, plus:\n               A correct answer, for reference only. Other correct answers may be worded differently."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "Sanity gates and the drift gate, from src/verity/judgelab/calibrate.py and drift.py. Notice that a judge that cannot pass its own reference answer or fail an empty string is refused before any kappa is computed, and that drift compares kappas only over the same items.",
          "source": "def sanity_gates(judge, tasks):\n    \"\"\"A judge must pass its own reference answer and fail the empty string, on every task.\"\"\"\n    reference_passes = sum(judge.judge(t, t.reference).passed for t in tasks)\n    empty_fails = sum(not judge.judge(t, \"\").passed for t in tasks)\n    return {\n        \"tasks\": len(tasks),\n        \"reference_passes\": reference_passes,\n        \"empty_fails\": empty_fails,\n        \"ok\": reference_passes == len(tasks) and empty_fails == len(tasks),\n    }\n\n\n# drift.py: fail when kappa against the human labels fell by more than the threshold\ndrop = round(before[\"kappa\"] - after[\"kappa\"], 6)\nfailed = drop > threshold   # DEFAULT_THRESHOLD = 0.10"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "What the first real run in judgelab showed",
          "text": "RL-Env reports/judge-vs-ground-truth.md (generated 13 Dec 2026, and explicitly \"not calibration\": the labels are programmatic ground truth, not a human's) ran a local model, qwen2.5:1.5b-instruct, with all three prompt versions. All three failed the sanity gates, so no kappa was reported. v1_binary passed its reference answer on 30 of 30 tasks and failed the empty answer on 0 of 30, which is a judge that says PASS to everything. v2 and v3 passed their reference on only 4 of 30 and failed the empty answer on 23 of 30. I have not diagnosed the v2/v3 cause; the likely suspect is a 1.5B model failing the one-line-per-check output format, but that is unverified. The point stands independently of the cause: a gate that costs 60 model calls prevented a meaningless number being published."
        },
        {
          "type": "table",
          "caption": "What labs and benchmarks do, side by side. All figures as reported in the cited papers or posts.",
          "head": [
            "Source",
            "Grading unit",
            "Weights",
            "How they validated the judge",
            "Cost note"
          ],
          "rows": [
            [
              "HealthBench (OpenAI, 2025)",
              "Binary per criterion, graded independently by GPT-4.1",
              "Physician-assigned, -10 to 10; score = earned over positive points; mean clipped to [0, 1]",
              "Macro F1 against physicians on 34 consensus criteria, 60k+ meta-examples; grader prompt tuned",
              "About 48.5k grader calls per full model run"
            ],
            [
              "PaperBench (OpenAI, 2025)",
              "Binary per leaf of a rubric tree",
              "Manually weighted vs siblings; parents are weighted averages",
              "JudgeEval: human-graded attempts; o3-mini SimpleJudge F1 0.83",
              "$66 per paper judge, $400 per 12h rollout"
            ],
            [
              "MT-Bench / Chatbot Arena (LMSYS, 2023)",
              "Pairwise or 1 to 10 single-answer",
              "None",
              "Agreement with expert and crowd human votes: 85% vs 81% human-human (S2)",
              "Few-shot prompts made calls about 4x pricier in their test"
            ],
            [
              "Prometheus (2023)",
              "Score against a user rubric and a reference",
              "Rubric scale",
              "Pearson with humans on 45 rubrics: 0.897",
              "Open 13B model, cheap to run"
            ],
            [
              "G-Eval (Liu et al., 2023)",
              "1 to 5 per aspect, form-filling with CoT",
              "Probability-weighted sum of scores",
              "Spearman 0.514 with humans on summarisation with GPT-4; authors warn of bias toward LLM text",
              "GPT-4 does not return token probabilities, so they sample 20 times"
            ]
          ]
        }
      ]
    },
    {
      "id": "checklist-mistakes-next",
      "title": "11. Shipping checklist, common mistakes and where to go next",
      "blocks": [
        {
          "type": "p",
          "text": "Use this before a rubric-and-judge pair drives anything that matters: a leaderboard number, a release gate, or an RL reward."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Everything checkable in code is in code, and the program is the gate.",
            "Three to six binary criteria per task, each with an evidence rule and a not_met_if anchor for the nearest miss.",
            "Must-haves identified; the cap is stated in the rubric and the effect on reward density measured.",
            "The cheap-satisfaction test run on every item; lazy, plausible-wrong and known-good responses saved as regression tests.",
            "Two humans agree on a sample of 20 before any judge is involved.",
            "Judge prompt: one criterion per call (or measured batches), reasoning before verdict, strict parse, UNKNOWN allowed and counted.",
            "Judge is a different model from the policy, ideally a different family, pinned to a dated snapshot.",
            "About 50 hand labels per criterion made before reading judge output; agreement, kappa with interval, false-pass and false-fail rates reported with n.",
            "Verbosity and order probes run; flip tests in the regression suite.",
            "Prompt, rubric and model hashes stored with every score; the canary set rerun on any change; drift gate wired to CI.",
            "During training, judge reward compared with human spot checks each cycle.",
            "A cost estimate for a full run, with the batching and caching decisions written down."
          ]
        },
        {
          "type": "p",
          "text": "Common mistakes, in rough order of how often they bite."
        },
        {
          "type": "list",
          "items": [
            "**Reporting agreement alone.** A lenient judge on a mostly-passing criterion shows 85 percent and rewards bad outputs.",
            "**Weights that let presentation swamp the essential fact.** Three formatting items worth 6 points and the key finding worth 2 means a response can pass without it.",
            "**Dividing the false-pass rate by n instead of by the bad items.** It shrinks 12 of 17 to 12 of 100 and hides the problem.",
            "**Treating an edit as free.** Changing a rubric line or prompt wording invalidates the calibration you did.",
            "**Calibrating on the same items you tuned the prompt on.** You will measure your overfit. Use a held-out split.",
            "**Using an alias instead of a pinned snapshot,** then finding the score moved with no commit to blame.",
            "**Letting the judge be the policy's own family,** then optimising toward its stylistic tells.",
            "**Mapping UNKNOWN or unparsed output to NOT_MET.** You turn format failures into penalties and the policy learns to be parseable.",
            "**Grading the path instead of the outcome** when the outcome is checkable in code."
          ]
        },
        {
          "type": "p",
          "text": "Where to go next. Read the HealthBench paper's meta-evaluation section (section 8) as an engineering artefact; read the PaperBench appendix on the judge; run MT-Bench's position-swap probe on your own judge; then finish judgelab items 7.3 to 7.5 so the repo has one human-calibrated kappa with an interval. The neighbouring guides cover the other half of the story: how a policy attacks a grader and how to seal it."
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "If you only remember five things",
          "text": "1. Put in code what code can check; use the judge for the rest, and make the program the gate. 2. One criterion, one binary question, an evidence rule, an anchor for the nearest miss, and a gate on the one or two things that cannot be missed. 3. Reasoning before verdict, strict parsing, an UNKNOWN option, and never let the judge be the policy's own model. 4. Measure the judge against labels you made before looking at it, report kappa with an interval plus false-pass and false-fail rates, and read every disagreement. 5. Pin the model, hash the prompt and rubric, keep a frozen canary set, and gate on kappa drop, because any edit or model update silently changes your reward."
        }
      ]
    }
  ],
  "sources": [
    {
      "title": "Zheng et al., Judging LLM-as-a-Judge with MT-Bench and Chatbot Arena (2023)",
      "url": "https://arxiv.org/abs/2306.05685",
      "note": "Position, verbosity and self-enhancement bias; swapping, few-shot, CoT and reference-guided mitigations; 85% vs 81% agreement figures. Read the full PDF tables."
    },
    {
      "title": "Arora et al., HealthBench (OpenAI, 2025), paper",
      "url": "https://arxiv.org/abs/2505.08775",
      "note": "Scoring formula, -10 to 10 criterion points, clipping of the mean, meta-evaluation by macro F1 against physicians, grader comparison table, run-to-run standard deviation."
    },
    {
      "title": "OpenAI, HealthBench announcement",
      "url": "https://openai.com/index/healthbench/",
      "note": "Worked scoring example (71 of 92), counts of criteria and physicians, and the claim that the model grader agrees with physicians about as often as physicians agree with each other."
    },
    {
      "title": "Starace et al., PaperBench (OpenAI, 2025)",
      "url": "https://arxiv.org/abs/2504.01848",
      "note": "Weighted rubric tree with binary leaves, JudgeEval table (F1 and cost per judge model), cost of rollouts and grading."
    },
    {
      "title": "Prometheus: Inducing Fine-grained Evaluation Capability in Language Models (2023)",
      "url": "https://arxiv.org/abs/2310.08491",
      "note": "Open evaluator conditioned on a rubric and a reference answer; Pearson correlation figures from the abstract. Read only the abstract here."
    },
    {
      "title": "Liu et al., G-Eval: NLG Evaluation using GPT-4 with Better Human Alignment (2023)",
      "url": "https://arxiv.org/abs/2303.16634",
      "note": "Chain-of-thought plus form-filling and probability-weighted scoring; Spearman 0.514 on SummEval; the authors flag a bias toward LLM-generated text."
    },
    {
      "title": "Shankar et al., Who Validates the Validators (EvalGen, 2024)",
      "url": "https://arxiv.org/abs/2404.12272",
      "note": "Criteria drift: criteria are discovered by grading outputs, so rubrics need a revision pass after reading real attempts. Abstract read."
    },
    {
      "title": "Panickssery, Bowman and Feng, LLM Evaluators Recognize and Favor Their Own Generations (2024)",
      "url": "https://arxiv.org/abs/2404.13076",
      "note": "Self-preference correlates linearly with self-recognition in fine-tuning experiments; basis for using a judge that is not the answering model."
    },
    {
      "title": "How is ChatGPT's behavior changing over time (2023)",
      "url": "https://arxiv.org/abs/2307.09009",
      "note": "Documented change between March and June 2023 versions of GPT-3.5 and GPT-4; the reason to pin snapshots. Abstract read."
    },
    {
      "title": "Anthropic Engineering, Demystifying evals for AI agents",
      "url": "https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents",
      "note": "Grader types and trade-offs, isolated judge per dimension, an Unknown escape, calibration with humans, grade outcomes not paths, read transcripts."
    },
    {
      "title": "Eugene Yan, Evaluating the Effectiveness of LLM-Evaluators",
      "url": "https://eugeneyan.com/writing/llm-evaluators/",
      "note": "Secondary survey: pairwise vs direct scoring evidence, kappa versus correlation examples, prefer binary outputs. Numbers here are his summaries of cited papers."
    },
    {
      "title": "Hamel Husain, Creating a LLM-as-a-Judge That Drives Business Results",
      "url": "https://hamel.dev/blog/posts/llm-judge/",
      "note": "One principal domain expert, binary verdicts with critiques, dev/test split, true positive and negative rates instead of raw agreement."
    },
    {
      "title": "From a failing trace to a number you trust (course PDF), Part 5",
      "note": "Source for the three jobs of a rubric, the cheap-satisfaction test, the programmatic-versus-judge table, the six-step calibration procedure and the criteria-drift note."
    },
    {
      "title": "RL-Env repository: src/verity/judgelab, corpora/judgelab, reports/judge-vs-ground-truth.md, tasks/todo.md",
      "note": "The author's judge harness. Code and the first-run report quoted from these files; Phase 4 built and tested, items 7.3 to 7.5 (human labels, real runs, real drift gate) not yet done."
    }
  ]
}
