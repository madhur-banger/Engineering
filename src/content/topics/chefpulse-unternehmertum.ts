import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'chefpulse-unternehmertum',
  number: 46,
  title: 'ChefPulse: AI for a combi oven (UnternehmerTUM x Marmon)',
  tier: 'Jobs',
  emoji: '🍳',
  blurb: 'Cooking-program prediction for a commercial combi oven: Gemini, YOLO, history, a verifying agent, a regressor fallback, and a benchmark you can defend.',
  chains: [
    {
      id: 'cp-request-flow',
      title: 'The request, end to end',
      level: 'core',
      setup: 'You are interviewing for an AI engineering role. The interviewer has your ChefPulse project on the table: an AI cooking-program predictor integrated into a combi-oven platform. They open with the architecture and then go looking for the bottleneck.',
      steps: [
        {
          id: 'cp-request-flow-1',
          kind: 'open',
          interviewer: 'Walk me through what happens, end to end, when a chef asks for a cooking program for a tray.',
          modelAnswer:
            "The route loads the recipe and hands the database connection back before it waits on anything slow. The orchestrator then checks a two-layer cache, an in-process one and an optional Redis one. On a miss it shares work with any identical request already in flight, loads rated history in a worker thread, picks the five closest well-rated sessions, and builds one context object.\n\nThe agent takes that context. It computes a regressor prior, asks the LLM, and a critic checks the answer. If the critic rejects it, we re-prompt with the complaints, and if that keeps failing we fail over to the regressor and then to a rule tier. An accepted LLM answer is blended with the prior. Then the orchestrator clamps every number to the oven limits, saves the prediction, and returns the program with a trace of what happened.\n\nIf pushed: the first version was a single prompt to Gemini, a clamp and an in-memory cache. Everything else is there because we measured it failing.",
          keyPoints: [
            'Route releases the DB connection before any await; orchestrator owns cache, history, clamp, metrics',
            'Agent owns the decision: prior, LLM, critic, retry, failover, blend',
            'Response carries tier, retries, issues and a step trace for the UI',
            'Clamp runs after the agent as a last line of defence, so a critic bug cannot reach the oven',
            '[confirm: where the prediction endpoint sat in the client platform and which team consumed it]',
          ],
          code: {
            lang: 'python',
            source: `async def run(self, db, recipe, weight, pieces):
    cached = cache_agent.get(recipe.id, weight, pieces)
    if cached is not None:
        return self._finish({**cached, "cache_hit": True}, start)
    key = cache_agent.key_for(recipe.id, weight, pieces)
    result, shared = await self._flight.do(key, lambda: self._compute(db, recipe, weight, pieces))
    return self._finish({**result, "cache_hit": False, "coalesced": shared}, start)`,
            caption: 'v3 orchestrator entry point: cache, then single-flight, then compute',
          },
        },
        {
          id: 'cp-request-flow-2',
          kind: 'mcq',
          bridge: 'OK, that is the final shape. Now go back to the first version: where was the time going?',
          interviewer: 'In the first version, what made it slow under concurrent requests?',
          options: [
            { text: 'The synchronous Gemini SDK call inside an async def, which froze the event loop for the whole model latency', why: 'Correct. The call had no suspension point, so one request ran to completion while every other request waited.' },
            { text: 'The clamp step, because it loops over every phase', why: 'Clamping a few numbers is microseconds. It is nowhere near the dominant cost.' },
            { text: 'JSON parsing of the model answer', why: 'Parsing a small JSON object is cheap compared with a network round trip to a model.' },
            { text: 'The in-memory cache lookup', why: 'A dictionary lookup is the fast path. It cannot be the bottleneck.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'cp-request-flow-3',
          kind: 'open',
          bridge: 'You say it was the blocking call. How do you know, and what did you fix first?',
          interviewer: 'How do you know that was the bottleneck, and what did you change first?',
          modelAnswer:
            "I measured it. On a load test with a simulated 150 millisecond LLM, 400 requests took about 68 seconds with the old handler, roughly 5.9 requests per second. That is almost exactly one over the mean service time, which is what you get when requests run strictly one at a time.\n\nSo the first change was to run the provider call in a worker thread with a timeout. On the same simulated LLM, threading alone with no cache gave around 53 to 56 requests per second. That removed the serialisation. Only after that did I look at caching and coalescing.\n\nIf pushed: the load test uses a simulated model, so those are load numbers for the system around the model, not for Gemini. Real model latency would dominate.",
          keyPoints: [
            'Evidence first: load test, then Little-style arithmetic matching the serial limit',
            'Numbers are from a simulated 150 ms LLM, never production figures',
            'Threading alone (no cache) isolates the concurrency gain from the cache gain',
            'Fix order: remove the bottleneck, then measure what is next',
          ],
        },
        {
          id: 'cp-request-flow-4',
          kind: 'oneword',
          bridge: 'Last one on structure. Why does the orchestrator build a single object for all tiers?',
          interviewer: 'What is the name of the single input object that the LLM tier, the regressor and the rule tier all receive, so the loop never needs to know which provider it is talking to?',
          accepted: ['PredictionContext', 'prediction context', 'context'],
          explanation: 'PredictionContext carries recipe, load, baseline phases in canonical units and the selected history. One input shape for every tier is what lets the evaluation harness build a context by hand and call agent.run without a database.',
        },
      ],
      takeaway: 'Be able to narrate the v3 path in one breath, say what the first bottleneck was, and attach a simulated-LLM label to every load number.',
    },
    {
      id: 'cp-orch-agent',
      title: 'Orchestrator versus agent',
      level: 'warmup',
      setup: 'The interviewer wants to know whether you drew a clean boundary or just renamed a function. They will then ask if the thing is really an agent.',
      steps: [
        {
          id: 'cp-orch-agent-1',
          kind: 'open',
          interviewer: 'What is the difference between the orchestrator and the agent in your system?',
          modelAnswer:
            "The orchestrator handles request plumbing: cache, database, units, the final clamp and metrics. The agent only decides how to get a good answer for one context: which tool to run next, whether to retry, when to fail over.\n\nKeeping them apart pays off in testing. The evaluation harness builds a context by hand and calls the agent directly, with no database and no web server. The unit tests give the agent scripted fake providers. If the agent knew about SQLAlchemy sessions, neither would be possible.",
          keyPoints: [
            'Orchestrator: cache, DB, units, clamp, metrics. Agent: next action, retry, failover',
            'The boundary is a PredictionContext in, an AgentResult out',
            'Payoff: the eval harness and tests run the agent with no DB or server',
          ],
        },
        {
          id: 'cp-orch-agent-2',
          kind: 'open',
          bridge: 'Fine. But is it really an agent, or a workflow with a nice name?',
          interviewer: 'Is it really an agent, or a workflow with extra steps?',
          modelAnswer:
            "Honestly it is closer to a supervised workflow with feedback loops. It is a bounded loop with a fixed set of tools, and by default a rule-based planner picks the next action. There is an optional LLM planner that chooses among the legal actions, but I have not measured it on a real key.\n\nUsing the vocabulary from Anthropic's Building Effective Agents write-up, it is the evaluator-optimizer pattern with a programmatic evaluator, the critic, plus fixed tiers for failover. I call it a supervised agent loop and I would not claim open-ended autonomy.\n\nIf pushed: for a hardware-adjacent task I prefer that. With five or six actions and one sensible order, a rule is simpler, cheaper and testable.",
          keyPoints: [
            'Workflow: predefined code paths; agent: the model directs its own process',
            'Evaluator-optimizer with a programmatic critic; rule planner by default',
            'LLM planner exists but is unmeasured on a real key; say so before being asked',
            'Pick the simplest design that works',
          ],
        },
        {
          id: 'cp-orch-agent-3',
          kind: 'code-fill',
          bridge: 'What stops the loop running forever, and what stops a planner from skipping the critic?',
          interviewer: 'Fill in the two blanks that bound the loop and ignore an illegal planner choice.',
          lang: 'python',
          template: `for _ in range(___):
    allowed = self._allowed(st)
    action = await self.planner.choose(self._summary(st), allowed)
    if action not in allowed:
        action = ___[0]
    if action == "finalize":
        return self._finalize(st)
    await self._execute(action, ctx, st)`,
          blanks: [['MAX_STEPS', 'self.max_steps', 'max_steps'], ['allowed']],
          explanation: 'The step budget (MAX_STEPS, 12) is a hard stop after which the rule tier is forced. An action outside the legal set is replaced by the first legal one, so a planner cannot skip validation.',
        },
        {
          id: 'cp-orch-agent-4',
          kind: 'open',
          bridge: 'So why not let the LLM drive everything?',
          interviewer: 'Why not let the LLM decide the whole sequence, since that is the point of an agent?',
          modelAnswer:
            "Because correctness and safety matter more than flexibility here. Legal-action masking guarantees that the critic cannot be skipped and the loop cannot run forever, and it makes behaviour testable with scripted fakes.\n\nAn LLM planner would help if the tool set were large, if the right sequence depended on content, or if tools were added often. Here there are a handful of actions and one correct order.\n\nThe real risk with agents is compounding error and cost: each extra step can add a failure or token spend. So we have a step budget of 12, a retry limit of 2, a circuit breaker, metrics on steps and retries, and a final tier that cannot fail.",
          keyPoints: [
            'Masking makes illegal sequences unrepresentable',
            'LLM planner is for large or changing tool sets; not this one',
            'Risks: compounding errors and cost; mitigations are budget, retry cap, breaker, safe last tier',
          ],
        },
      ],
      takeaway: 'Draw the boundary (plumbing vs decisions), call it a supervised agent loop, and justify the rule planner on safety and testability.',
    },
    {
      id: 'cp-sampling',
      title: 'Gemini prompting and sampling settings',
      level: 'core',
      setup: 'The interviewer has your Gemini call open: temperature 0.4, top_p 0.85, top_k 40, max_output_tokens 2048. They probe whether you chose those or inherited them.',
      steps: [
        {
          id: 'cp-sampling-1',
          kind: 'open',
          interviewer: 'You set temperature 0.4, top-p 0.85 and top-k 40. What do those do, and why those values?',
          modelAnswer:
            "Temperature divides the logits before the softmax. Near zero the top token almost always wins, at one you sample from the model's own distribution, above one it flattens. Top-k keeps only the k most likely tokens. Top-p, nucleus sampling, keeps the smallest set whose probabilities add up to p, so the candidate count adapts: few when the model is confident, many when it is not.\n\nThe output here is a structured program, so I wanted mostly stable numbers with a little variation, and cutting the unlikely tail reduces odd values. I want to be straight about it: I did not tune those three empirically, so I would not say they are optimal.",
          keyPoints: [
            'Temperature scales logits; top-k is a fixed cut; top-p is an adaptive cut',
            'Goal: stable numbers in a structured answer, tail trimmed',
            'Not tuned: say so',
            'Top-k and top-p together mostly overlap; the tighter one binds at each step',
          ],
          code: {
            lang: 'python',
            source: `generation_config = genai.types.GenerationConfig(
    temperature=0.4,
    top_p=0.85,
    top_k=40,
    max_output_tokens=2048,
)`,
          },
        },
        {
          id: 'cp-sampling-2',
          kind: 'mcq',
          bridge: 'Sure. So would temperature zero have given you identical answers every time?',
          interviewer: 'Is temperature 0 deterministic?',
          options: [
            { text: 'Yes, always, so tests can assert exact output', why: 'Providers can still differ because of floating-point behaviour in batched GPU computation and silent model updates. Exact-output tests are fragile.' },
            { text: 'Nearly, but not guaranteed, so assert on properties and use scripted fakes in tests', why: 'Correct. Greedy decoding is close to deterministic but not guaranteed by a hosted provider.' },
            { text: 'No, temperature 0 means maximum randomness', why: 'Backwards. Temperature 0 is the near-greedy end of the scale.' },
            { text: 'Only if top-k is also set to 1', why: 'Setting top-k to 1 is another way to get greedy decoding, but it does not remove numerical non-determinism either.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'cp-sampling-3',
          kind: 'open',
          bridge: 'So why not zero for a numeric task, and how would you choose properly?',
          interviewer: 'Why not temperature zero for a numeric task? How would you actually choose the value?',
          modelAnswer:
            "Zero would probably work fine, because my retry prompt changes: it carries the critic's specific complaints, so even a near-greedy model gets different input on the second attempt. I picked 0.4 as a middle setting and did not tune it.\n\nTo choose properly I would run the same held-out loads at, say, 0, 0.2, 0.4 and 0.7 and compare in-tolerance rate, gross-error rate, retry recovery and cost, then take the lowest value that does not hurt recovery. That needs a real key. Everything I can report today comes from a simulated LLM, which has no temperature at all, so I have no evidence either way.",
          keyPoints: [
            'Doc correction: the retry prompt differs (it contains issues), so temperature 0 would not make a retry repeat the same mistake',
            'Plan: sweep temperatures on the same held-out cases; pick by in-tolerance, gross error, cost',
            'Not measurable with the simulated LLM; real-key run is pending',
          ],
        },
        {
          id: 'cp-sampling-4',
          kind: 'oneword',
          bridge: 'Quick terminology check.',
          interviewer: 'What is the other name for top-p sampling, from Holtzman and colleagues?',
          accepted: ['nucleus sampling', 'nucleus', 'nucleus sample'],
          explanation: 'Nucleus sampling keeps the smallest set of tokens whose cumulative probability reaches p and renormalises. It was introduced in Holtzman et al., The Curious Case of Neural Text Degeneration.',
        },
      ],
      takeaway: 'Explain the three controls, admit the values are untuned, and describe the sweep you would run with a real key.',
    },
    {
      id: 'cp-structured-output',
      title: 'Structured output, parsing and trust',
      level: 'core',
      setup: 'The interviewer wants to see whether you treat LLM output as untrusted input. They will push on JSON mode and function calling.',
      steps: [
        {
          id: 'cp-structured-output-1',
          kind: 'open',
          interviewer: 'How do you parse Gemini\'s answer, and how far do you trust it?',
          modelAnswer:
            "I treat it like a form submitted by a stranger. The prompt asks for strict JSON, and the parser strips code fences, finds the outermost braces, parses, and then checks the phase count, the required keys and that every value is numeric. It also renumbers phases.\n\nThat only proves the syntax and the shape. Then the clamp forces every number into the oven's ranges, and in v3 a critic compares the answer with an independent estimate. Parsing, range checks and semantic checks are three separate layers, and a valid JSON program can still have a cook time that is 2.6 times too long.",
          keyPoints: [
            'Defensive parse: fences, outer braces, keys, types, phase count',
            'Syntax, schema and semantic validation are different layers',
            'Clamp is range-only; the critic adds semantic checking',
          ],
        },
        {
          id: 'cp-structured-output-2',
          kind: 'mcq',
          bridge: 'You parse defensively. Gemini has a JSON mode. Why not rely on it?',
          interviewer: 'What does JSON mode (response_mime_type application/json) actually guarantee?',
          options: [
            { text: 'Valid JSON syntax, usually, but not your schema and not sensible values', why: 'Correct. It is a provider-side nudge towards valid syntax. Keys, types and meaning still need checking.' },
            { text: 'That every key in your schema is present with the right type', why: 'That is schema-constrained decoding, a stronger level. Plain JSON mode does not promise it.' },
            { text: 'That the numbers are physically realistic', why: 'No decoding constraint knows what a sensible oven temperature is.' },
            { text: 'Nothing at all; it is the same as asking nicely in the prompt', why: 'It is stronger than prompt-only JSON, but still not a contract on schema or values.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'cp-structured-output-3',
          kind: 'code-fill',
          bridge: 'Show me the core of the extraction.',
          interviewer: 'Fill in the slice that extracts the JSON object from a response that might have prose or fences around it.',
          lang: 'python',
          template: `start_idx = cleaned.find("{")
end_idx = cleaned.rfind("}") + 1
if start_idx == -1 or end_idx == 0:
    raise ValueError("No JSON object found in AI response")
parsed = json.loads(cleaned[___:___])`,
          blanks: [['start_idx'], ['end_idx']],
          explanation: 'find gives the first opening brace and rfind the last closing brace, so the slice is the outermost object. It is a heuristic: it still fails if there are two separate objects in the answer.',
        },
        {
          id: 'cp-structured-output-4',
          kind: 'open',
          bridge: 'Would function calling or a schema have made all of that unnecessary?',
          interviewer: 'Would function calling or schema-constrained decoding have made your validation unnecessary?',
          modelAnswer:
            "It would reduce parse failures, and I would adopt it once a real provider is configured, then measure whether it lowers the retry rate. But in the simulated fault profile malformed JSON is only one fault in five kinds. It would not remove out-of-range values, a missing phase, a temperature in the wrong unit, or plausible nonsense that is valid JSON with sensible-looking keys.\n\nSo it moves the failure from syntax to semantics, it does not remove it. I would keep the critic and the clamp either way, because the model is an advisor and the oven is not.",
          keyPoints: [
            'Constrained decoding fixes syntax and keys, not values',
            'Simulated fault profile: malformed JSON is one of five fault kinds, so it is a partial win',
            'Keep critic and clamp regardless; measure retry rate after adopting it',
            'Prompt injection risk is low here: the prompt holds numbers and ids, not chef free text',
          ],
        },
      ],
      takeaway: 'Say the three validation layers out loud and why no decoding mode replaces the semantic one.',
    },
    {
      id: 'cp-hallucination-critic',
      title: 'Hallucination and the critic',
      level: 'core',
      setup: 'The interviewer asks what hallucination means for a numeric output, then interrogates your verifier.',
      steps: [
        {
          id: 'cp-hallucination-critic-1',
          kind: 'open',
          interviewer: 'What does hallucination mean when the output is a cooking program, and how do you stop it reaching the oven?',
          modelAnswer:
            "For numbers it is a value that looks right but is not: a 60-minute cook time for a 20-minute dish. It sits inside every allowed range, so a range check never sees it.\n\nI do not claim to prevent it. I reduce its likelihood by grounding the prompt in rated history and keeping the temperature low, and I limit its impact in layers. A critic compares each phase with an independent estimate from the regressor, rejects answers that diverge, and re-prompts with the specific complaints. A clamp enforces oven limits. The chef sees the program before cooking, and the core-temperature probe, not the predicted time, decides when food is done.",
          keyPoints: [
            'Plausible nonsense passes range checks; that is the dangerous case',
            'Layers: grounding, low temperature, critic against independent prior, clamp, human, probe',
            'Never claim prevention; claim reduced likelihood and bounded impact',
          ],
        },
        {
          id: 'cp-hallucination-critic-2',
          kind: 'code-fill',
          bridge: 'Show me how the duration check works.',
          interviewer: 'Complete the duration divergence check so a zero prior cannot cause a division by zero and the upper bound is picked correctly.',
          lang: 'python',
          template: `ratio = p["duration"] / max(q["duration"], ___)
if not DURATION_RATIO_BOUNDS[0] <= ratio <= DURATION_RATIO_BOUNDS[___]:
    issues.append(Issue("prior_divergence", f"phase {p['phase_number']} duration {p['duration']}"))`,
          blanks: [['1'], ['1']],
          explanation: 'max(prior, 1) guards the division, and index 1 of the bounds tuple is the upper limit (0.6x to 1.6x of the prior). Those bounds, and the 25 degree temperature bound, are judgement calls, not tuned values.',
        },
        {
          id: 'cp-hallucination-critic-3',
          kind: 'open',
          bridge: 'Who checks the checker? Can it reject a good answer?',
          interviewer: 'Can the critic reject a correct answer? How do you know its thresholds are right?',
          modelAnswer:
            "Yes, it can. If the regressor prior is poor, for example for a recipe it never saw, a correct LLM answer may differ from it and get rejected. After the retries the system falls back to the regressor, which is the same prior, so the LLM's better answer is lost. I would log those disagreements for review.\n\nOn the simulated LLM with injected faults, I saw a small false-positive rate: about 1.3 percent of requests ended on a non-LLM tier against 0.93 percent predicted by theory, and I attribute the gap to the critic occasionally rejecting a legitimate but noisy answer. The thresholds, 25 degrees and 0.6 to 1.6 times, are judgement, not fitted. On real data I would choose them from the error distribution.",
          keyPoints: [
            'Critic is only as good as the prior; correct answers can be rejected',
            'Synthetic result: 1.3% non-LLM answers vs 0.93% theory (p^3 with p = 0.21), simulated LLM',
            'Thresholds are untuned; derive from real error distributions',
            'Programmatic critic: cheap, deterministic, no shared blind spots; LLM judge suits fuzzy criteria',
          ],
        },
        {
          id: 'cp-hallucination-critic-4',
          kind: 'mcq',
          bridge: 'Last angle: what can it never catch?',
          interviewer: 'Which failure would the critic definitely not catch?',
          options: [
            { text: 'The model and the regressor prior are both wrong in the same way, by the same amount', why: 'Correct. The critic only compares with an independent estimate; shared errors pass.' },
            { text: 'Fan speed 80 on a 1 to 5 scale', why: 'Caught by the range check.' },
            { text: 'A cook time 2.6 times the prior', why: 'Caught by the duration ratio bound.' },
            { text: 'A phase missing from the answer', why: 'Caught by the phase count check.' },
          ],
          answerIndex: 0,
        },
      ],
      takeaway: 'Verification is only as independent as its reference. Say what the critic cannot know and what bounds the damage when it is wrong.',
    },
    {
      id: 'cp-confidence',
      title: 'What "confidence" means here',
      level: 'warmup',
      setup: 'Your API returns low, medium or high confidence. The interviewer suspects it is decoration.',
      steps: [
        {
          id: 'cp-confidence-1',
          kind: 'open',
          interviewer: 'How is the confidence label computed?',
          modelAnswer:
            "It is a heuristic about the evidence, not the model's own certainty. In the first version it counted history: no sessions meant low; five or more usually medium; ten or more sessions with at least three within thirty percent of the target weight meant high.\n\nIn v3 the provider still gives a label, but the agent lowers it one step if a retry or a failover was needed, because needing a retry is evidence the answer is less trustworthy. So it is a mix of how much history supported the answer and how much trouble the answer gave us.",
          keyPoints: [
            'Heuristic on history volume and similarity, not model introspection',
            'v3 downgrades one step after a retry or critic issue',
            'Confidence is about the evidence, not a probability',
          ],
        },
        {
          id: 'cp-confidence-2',
          kind: 'mcq',
          bridge: 'Sounds sensible. Is it calibrated?',
          interviewer: 'Is a "high" answer more likely to be accurate than a "medium" one?',
          options: [
            { text: 'Unknown: nobody has checked it against outcomes, so it is uncalibrated', why: 'Correct. Calibration needs a comparison of label versus real accuracy, for example against chef ratings.' },
            { text: 'Yes, because it is derived from history size', why: 'More history plausibly helps, but plausible is not measured.' },
            { text: 'Yes, because the LLM reports it', why: 'In this system the model does not report it, and models are poorly calibrated about their own output anyway.' },
            { text: 'No, it is random', why: 'It is a deterministic rule, just not validated.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'cp-confidence-3',
          kind: 'open',
          bridge: 'Why not just ask the model for a probability?',
          interviewer: 'Why not ask the model for a probability and use that? And how would you calibrate the label?',
          modelAnswer:
            "Because a number the model invents looks more precise than it is. Models are poorly calibrated about their own output, and the fluency of an answer says little about its accuracy.\n\nTo calibrate the label I would take real sessions, group them by label, and compare the share the chef accepted or rated four and above. If high is not better than low, the label is decoration and I would change it or drop it from the interface. I have not done that, and on the synthetic data it would only tell me about my generator.",
          keyPoints: [
            'Self-reported probabilities are not trustworthy and look overly precise',
            'Calibration: accuracy per label against chef ratings or acceptance',
            'Synthetic data cannot calibrate it',
          ],
        },
        {
          id: 'cp-confidence-4',
          kind: 'code-fill',
          bridge: 'Show me the downgrade.',
          interviewer: 'Fill in the blanks so confidence drops one level only for LLM answers that needed a retry or issues.',
          lang: 'python',
          template: `if provider.tier == ___ and (retries or st.issues_seen):
    idx = max(0, idx - ___)`,
          blanks: [['"llm"', "'llm'", 'llm'], ['1']],
          explanation: 'Only the LLM tier is downgraded, since the regressor and rule tiers have their own fixed labels. The max with 0 keeps the index inside the low, medium, high ordering.',
        },
      ],
      takeaway: 'Say plainly that confidence is a heuristic about evidence, uncalibrated, and describe how you would calibrate it.',
    },
    {
      id: 'cp-fallback-scaling',
      title: 'The fallback and why linear scaling is wrong',
      level: 'core',
      setup: 'The first version had a rule-based fallback for when Gemini failed. The interviewer reads the code and starts asking about the physics.',
      steps: [
        {
          id: 'cp-fallback-scaling-1',
          kind: 'open',
          interviewer: 'What did the fallback do when Gemini failed, and what is wrong with it?',
          modelAnswer:
            "It took the closest past session by weight and scaled its durations linearly by the weight ratio, with a floor of ten minutes. With no history it returned a hard-coded two-phase program.\n\nTwo problems. Linear scaling is wrong because cooking time grows slower than weight: a larger load has less surface per unit mass. And the prompt said never scale linearly, so the fallback contradicted the prompt. In v3 the whole system uses one rule, duration proportional to mass to the power 0.67, in the rule tier, the regressor's training data and the simulated LLM.",
          keyPoints: [
            'Fallback: closest-by-weight session, linear scale, 10-minute floor',
            'Contradicted the prompt\'s own "never linear" rule',
            'v3 uses one consistent rule everywhere: mass^0.67, an assumption',
          ],
        },
        {
          id: 'cp-fallback-scaling-2',
          kind: 'code-bug',
          bridge: 'Look at the exact lines. One of them is a bug that has nothing to do with the exponent.',
          interviewer: 'Find the line that makes short phases wrong regardless of the scaling rule.',
          code: {
            lang: 'python',
            source: `closest = min(historical_sessions, key=lambda s: abs(s["weight"] - weight))
weight_ratio = weight / closest["weight"] if closest["weight"] > 0 else 1.0
scaled_duration = int(p["cooking_time"] * weight_ratio)
phase = {"temperature": temp, "duration": max(10, scaled_duration)}`,
            caption: 'v1.5 fallback_prediction, shortened',
          },
          bugLines: [4],
          explanation: 'The floor of 10 minutes means a legitimate 8-minute phase is stretched to 10, and any phase scaled below 10 is silently inflated. v3 floors at 1 minute instead. Line 3 is also the linear scaling problem, but the floor is wrong under any scaling rule.',
          fixedSource: `closest = min(historical_sessions, key=lambda s: abs(s["weight"] - weight))
weight_ratio = weight / closest["weight"] if closest["weight"] > 0 else 1.0
scaled_duration = int(p["cooking_time"] * weight_ratio)
phase = {"temperature": temp, "duration": max(1, scaled_duration)}`,
        },
        {
          id: 'cp-fallback-scaling-3',
          kind: 'open',
          bridge: 'Where does 0.67 come from, and when does it stop being true?',
          interviewer: 'Where does the 0.67 come from? Is it a finding?',
          modelAnswer:
            "It is a heat-conduction rule of thumb, not a finding. Conduction time scales with the square of a characteristic length. For geometrically similar objects of the same density, mass goes with length cubed, so length goes with mass to the one third, and time goes with mass to the two thirds. Doubling a single large load gives about 1.59 times the time, not 2.\n\nI used it to generate the synthetic data, so it is my assumption, not something I fitted from oven measurements. It is also wrong for trays of many small pieces, where the time is set by each piece's thickness, not the total mass. Surface heat transfer, humidity, fan speed and tray layout are all missing. That is an argument for learning from real history rather than trusting the formula.",
          keyPoints: [
            'Derivation: L proportional to m^(1/3), time proportional to L^2, so m^(2/3)',
            'It generated the synthetic data; not fitted, not a finding',
            'Fails for many small pieces; ignores surface transfer, steam, fan, layout',
            'Doubling a single large load: 2^0.67 is about 1.59',
          ],
        },
        {
          id: 'cp-fallback-scaling-4',
          kind: 'mcq',
          bridge: 'Now connect it to the camera: how much does a counting error move the time?',
          interviewer: 'The camera overestimates the load weight by 20 percent. Under the mass^0.67 rule, roughly how much does the predicted time move?',
          options: [
            { text: 'About 13 percent longer', why: 'Correct. 1.2 to the power 0.67 is about 1.13.' },
            { text: 'About 20 percent longer', why: 'That would be linear scaling, which is exactly the wrong model.' },
            { text: 'About 1 percent longer', why: 'Far too small; a 20 percent weight change is not negligible.' },
            { text: 'About 40 percent longer', why: 'Doubly wrong; this is larger than even linear scaling.' },
          ],
          answerIndex: 0,
        },
      ],
      takeaway: 'Name the assumption (mass^0.67), show the derivation in three steps, and volunteer where it fails.',
    },
    {
      id: 'cp-camera-flow',
      title: 'The camera path: Gemini classification plus YOLO counting',
      level: 'warmup',
      setup: 'A chef photographs a tray and the kiosk fills in the food and the quantity. The interviewer wants the whole path and its weak points.',
      steps: [
        {
          id: 'cp-camera-flow-1',
          kind: 'open',
          interviewer: 'How does the camera feature work, end to end?',
          modelAnswer:
            "A tray photo is uploaded. Gemini names the food from a closed list of seven options, and YOLO counts the pieces. The API converts the count to an estimated weight, using a rough 0.15 kilograms per piece, and the app uses that to ask for a prediction.\n\nI split the jobs because each model is good at something different. Gemini is multimodal, so it can name foods without a dedicated class. YOLO is small, fast, runs on the device without a network round trip, and returns boxes, so it can count. A Gemini counting function exists but is commented out, so counting is YOLO only, and I did not measure which is more accurate.",
          keyPoints: [
            'Gemini: closed-set classification; YOLO: detection then count boxes',
            'Estimated weight is count x 0.15 kg, an assumption, not a measurement',
            'Gemini counting is commented out; no accuracy comparison was run',
            '[confirm: whether the camera feature shipped in the client platform or stayed a prototype]',
          ],
        },
        {
          id: 'cp-camera-flow-2',
          kind: 'open',
          bridge: 'Tell me about the Gemini step. How can it go wrong?',
          interviewer: 'How can the Gemini classification go wrong, and would you notice?',
          modelAnswer:
            "The prompt gives a fixed list and says choose only from it, with JSON mime type. That makes the answer something the rest of the system can use, but it forces a closest match when the real food is not on the list, so a wrong answer looks the same as a right one.\n\nFailure modes are a wrong food, a food outside the list, bad JSON, an API error or a blurry photo. In that code only bad JSON is handled gracefully, by returning unknown. The others silently become a plausible wrong answer, and there is no confidence score on the classification. To evaluate it I would collect labelled tray photos and compute accuracy per food and a confusion matrix, for example muffin against pastry.",
          keyPoints: [
            'Closed list gives usable labels but forces a wrong match for out-of-list foods',
            'Only the parse failure is handled; others fail silently',
            'No classification confidence; evaluation = per-food accuracy plus confusion matrix',
          ],
        },
        {
          id: 'cp-camera-flow-3',
          kind: 'mcq',
          bridge: 'Why two models?',
          interviewer: 'Why combine a multimodal LLM with a detector instead of one model?',
          options: [
            { text: 'They are complementary: the LLM names the food, the detector counts cheaply, and disagreement is an uncertainty signal', why: 'Correct. Each does what it is good at and the pair can flag cases for review.' },
            { text: 'The LLM returns bounding boxes, so the detector is only a backup', why: 'Multimodal LLMs do not return boxes by default; counting is why the detector is needed.' },
            { text: 'YOLO can name any food without a list', why: 'YOLO is closed-set: it can only output its trained classes.' },
            { text: 'Because Gemini is always more accurate at counting', why: 'Counting many similar items is a known weak spot for general multimodal models, and I did not benchmark it here.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'cp-camera-flow-4',
          kind: 'open',
          bridge: 'And when nothing is detected?',
          interviewer: 'What happens when detection finds nothing, and what did v3 change in this path?',
          modelAnswer:
            "The route returns food type unknown, a quantity of 0.1 kilograms and zero pieces, rather than an error. That keeps the kiosk usable but hides failures, so in a real deployment I would surface it.\n\nV3 changed only the engineering around it, not the models. One shared detector per process instead of reloading the YOLO weights on every request, inference in a worker thread, an upload size cap that returns 413, and a sweep that deletes captures older than an hour or beyond 200 files. I also decode the bytes with OpenCV rather than trusting the content type header.",
          keyPoints: [
            'Zero detections degrade to quantity 0.1 and unknown: usable but silent',
            'v3: singleton detector, worker thread, 413 size cap, retention sweep',
            'Decode bytes; never trust Content-Type',
            'Lazy global detector can double-build on first use; loading at startup would remove the race',
          ],
        },
        {
          id: 'cp-camera-flow-5',
          kind: 'code-fill',
          bridge: 'Show me the size cap.',
          interviewer: 'Fill in the upload cap so an oversized image is detected without reading the whole body.',
          lang: 'python',
          template: `data = await upload.read(settings.MAX_UPLOAD_BYTES + ___)
if len(data) > settings.MAX_UPLOAD_BYTES:
    raise HTTPException(status_code=___, detail="Image too large")`,
          blanks: [['1'], ['413']],
          explanation: 'Reading one byte more than the limit proves it is oversized without buffering an unbounded body. 413 is Payload Too Large.',
        },
      ],
      takeaway: 'Give the two-model split, name the silent failure modes, and mention the engineering fixes without overselling them as accuracy gains.',
    },
    {
      id: 'cp-yolo-nms',
      title: 'YOLO counting: confidence, NMS, IoU and COCO domain shift',
      level: 'deep',
      setup: 'The interviewer has the count_with_yolo function open. You counted food by counting boxes from yolov8n at confidence 0.25, and they want to know how far to trust that.',
      steps: [
        {
          id: 'cp-yolo-nms-1',
          kind: 'open',
          interviewer: 'How does the YOLO counting work, and how good is it?',
          modelAnswer:
            "It runs yolov8n, the smallest YOLOv8, with a confidence threshold of 0.25 and counts the boxes whose label is in a set of food-like classes. YOLO is a single-stage detector: one forward pass predicts boxes and class scores together, which is why it is fast enough to run on the oven's hardware. By the Ultralytics docs the nano model is about 3.2 million parameters and roughly 37 mAP on COCO at 640 pixels.\n\nHow good is it on our trays? I never measured counting accuracy, so I will not quote one. I would say it is an unmeasured component with a known weakness: COCO has no muffin, chicken or meat class. There is a benchmark script I did not run, so I also do not quote the 50 to 100 millisecond figure from the README.",
          keyPoints: [
            'Single pass: boxes and classes together; nano = about 3.2M params, about 37.3 mAP50-95 on COCO (Ultralytics docs, verified)',
            'Count = number of kept boxes whose class is in an include set',
            'Counting accuracy never measured; README latency figure unmeasured',
            'Evaluate with per-image count error, share exact, share within one, by food type',
          ],
        },
        {
          id: 'cp-yolo-nms-2',
          kind: 'code-bug',
          bridge: 'You said there is a weakness in the class filter. Find it.',
          interviewer: 'Look at the set of classes that count as food. What is wrong with it?',
          code: {
            lang: 'python',
            source: `self.include_classes = {
    "cake", "donut", "sandwich", "pizza", "hot dog",
    "bowl", "cup", "bottle", "banana", "apple",
    "broccoli", "carrot", "muffin", "chicken", "meat"
}`,
            caption: 'LLMCameraDetector.__init__ (v1.5)',
          },
          bugLines: [3, 4],
          explanation: 'Line 3 counts bowls, cups and bottles, which are tableware, not food. Line 4 lists muffin, chicken and meat, which are not COCO classes, so yolov8n can never output them and those names never match. Both make the count wrong, in opposite directions. Your own doc flags the second; the first is easy to miss.',
        },
        {
          id: 'cp-yolo-nms-3',
          kind: 'open',
          bridge: 'Explain the confidence threshold and what NMS does to a count.',
          interviewer: 'Explain the 0.25 threshold, IoU and non-maximum suppression, and how they affect a count.',
          modelAnswer:
            "The confidence threshold drops detections below a score. Lower means more recall and more false positives, so extra counted items inflate the weight estimate and the predicted time. Higher means fewer false positives and more missed pieces. 0.25 is the library default and I did not tune it. I would pick it from a precision-recall curve on labelled tray photos.\n\nIoU is the overlap area of two boxes divided by the area they cover together. A detector often fires several boxes on one object, so NMS keeps the highest-scoring one and drops others whose IoU with it exceeds a threshold. The catch for counting: two real pieces that touch and overlap a lot can be merged, so the count comes out low. The exact default IoU threshold depends on the Ultralytics version, so I would check it rather than quote it.",
          keyPoints: [
            'Threshold trades recall against precision; errors change the weight and so the time',
            'IoU = intersection over union; NMS keeps the best box among heavy overlaps',
            'Touching pieces can be merged, so counts drop',
            'Default NMS IoU varies by version; check before quoting (docs showed 0.5 in predict; older versions used 0.7)',
          ],
        },
        {
          id: 'cp-yolo-nms-4',
          kind: 'mcq',
          bridge: 'Give me a concrete case.',
          interviewer: 'Twelve muffins sit tightly packed on a tray and many boxes overlap by more than the NMS IoU threshold. What is the most likely effect on the count?',
          options: [
            { text: 'The count is too low, because NMS suppresses boxes of touching real pieces', why: 'Correct. Heavy true overlap looks like duplicate detections to NMS.' },
            { text: 'The count is too high, because every overlapping box is kept', why: 'The opposite of what NMS does; it removes overlapping boxes.' },
            { text: 'The count is exact, because NMS is designed to count', why: 'NMS removes duplicate detections of one object; it has no notion of distinct touching objects.' },
            { text: 'The count is unaffected, only the labels change', why: 'Suppressed boxes are not counted at all.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'cp-yolo-nms-5',
          kind: 'open',
          bridge: 'And the biggest flaw overall? How would you fix it?',
          interviewer: 'What is the biggest flaw in the vision step, and how would you fix it?',
          modelAnswer:
            "Domain shift plus a class mismatch. The weights are COCO-trained: everyday photos, 80 classes, no muffin, chicken or meat. Our inputs are top-down tray photos under oven lighting. So for some foods the count comes from look-alike classes like cake or donut, or is zero.\n\nThe fix, in order of effort: collect and label real tray photos, a few hundred per food to start, fine-tune yolov8n or the small variant, and evaluate by count error per image, not only mAP. If photos are scarce I would use Gemini as a stand-in counter, collect disagreements between Gemini and YOLO as labelling candidates, and augment. I have not built any of that.",
          keyPoints: [
            'COCO: 80 classes, everyday scenes; no muffin, chicken, meat; top-down tray photos shift the domain',
            'Fix: label real trays, fine-tune, evaluate by per-image count error by food',
            'Disagreements between Gemini and YOLO are cheap labelling candidates',
            'Say it is unbuilt and unmeasured',
          ],
        },
      ],
      takeaway: 'Admit the class-list errors yourself, explain threshold and NMS effects on a count, and propose fine-tuning with per-image count error.',
    },
    {
      id: 'cp-history-knn',
      title: 'History selection, kNN and why not cosine or embeddings',
      level: 'core',
      setup: 'The interviewer is checking whether your retrieval was thought through or hand-waved as RAG. They may mention vector databases.',
      steps: [
        {
          id: 'cp-history-knn-1',
          kind: 'open',
          interviewer: 'How do you pick which past sessions the model sees?',
          modelAnswer:
            "In v3 I fetch a pool of the 50 most recent completed sessions that used a prediction, attach the chef's one to five rating through a left join, keep only those rated four or higher, and rank the survivors by a relative distance to the target load. The closest five go into the prompt. If nobody has rated anything yet, it falls back to the unrated sessions so a fresh deployment still works.\n\nThis is retrieval-augmented generation with structured retrieval: SQL plus a ranking instead of vector search. Retrieval quality matters most, because the model believes what it is shown. On the synthetic evaluation with the simulated LLM, better history alone moved in-tolerance predictions from 78.5 to 91.4 percent.",
          keyPoints: [
            'Pool of 50, rating >= 4, closest 5 by relative distance; unrated fallback',
            'RAG with structured retrieval; no fine-tuning',
            'Synthetic ablation: 78.5% to 91.4% from history alone, simulated LLM',
            'Rating lives on PredictionFeedback via the prediction that seeded the session',
          ],
        },
        {
          id: 'cp-history-knn-2',
          kind: 'code-bug',
          bridge: 'What was wrong with the first version of this?',
          interviewer: 'The first version "ranked by similarity". Find why that ranking could not help.',
          code: {
            lang: 'python',
            source: `sessions = (db.query(CookingSession)
    .filter(CookingSession.recipe_id == recipe_id, CookingSession.used_prediction.is_(True))
    .order_by(desc(CookingSession.start_time))
    .limit(5).all())
return sorted(sessions, key=distance)[:5]`,
            caption: 'v1.5 fetch plus rank, condensed',
          },
          bugLines: [4],
          explanation: 'limit(5) happens in the database before ranking, so the sort only reorders the same five most recent sessions. A bad session or a 0.5 kg run could be the main reference for a 6 kg request. v3 fetches a pool of 50, filters by rating, then ranks and takes five.',
          fixedSource: `sessions = (db.query(CookingSession)
    .filter(CookingSession.recipe_id == recipe_id, CookingSession.used_prediction.is_(True))
    .order_by(desc(CookingSession.start_time))
    .limit(pool_size).all())
return sorted(sessions, key=distance)[:5]`,
        },
        {
          id: 'cp-history-knn-3',
          kind: 'open',
          bridge: 'Is that kNN? And did you use cosine similarity or embeddings?',
          interviewer: 'Is this k-nearest-neighbours? Did you use cosine similarity or a vector database?',
          modelAnswer:
            "Yes, it is kNN with k equal to five and a custom distance: the absolute weight difference over the target plus the absolute piece difference over the target. No, I did not use cosine similarity or embeddings. An older doc described embeddings, HNSW and Weaviate, but none of that is in the code, and I put correction notices on those files.\n\nCosine ignores magnitude. A load of one kilogram and six pieces and a load of four kilograms and 24 pieces point in the same direction, so cosine says exactly one, yet they cook very differently. Here size is the signal. With two features and a pool of 50 an exact sort is instant, and an approximate index such as HNSW is for millions of vectors.\n\nIf pushed: embeddings do make sense for recipe names with no history, to find similar dishes. That is a real next step, not built.",
          keyPoints: [
            'kNN: k = 5, custom relative L1-style dissimilarity; no training step',
            'Cosine ignores length; for loads the length is the signal',
            'Embeddings and HNSW: not in the code; the older doc was wrong and was corrected',
            'Dissimilarity is asymmetric (divides by target) which is fine for ranking against one target',
            'Possible extension: embed recipe names for cold-start dishes',
          ],
        },
        {
          id: 'cp-history-knn-4',
          kind: 'mcq',
          bridge: 'Quick sanity check on the maths.',
          interviewer: 'What is the cosine similarity of the load vectors (1 kg, 6 pieces) and (4 kg, 24 pieces)?',
          options: [
            { text: '1.0, because one vector is a scalar multiple of the other', why: 'Correct. The second vector is exactly 4 times the first, so the angle is zero.' },
            { text: '0.25, because the weights differ by a factor of four', why: 'Cosine ignores the factor entirely; that is the point.' },
            { text: '0, because the loads are very different', why: 'Zero would mean orthogonal vectors. These point the same way.' },
            { text: '4, the ratio of the lengths', why: 'Cosine similarity lies between -1 and 1.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'cp-history-knn-5',
          kind: 'open',
          bridge: 'Any bias in that history?',
          interviewer: 'What bias is in the history you retrieve?',
          modelAnswer:
            "Selection bias with a feedback loop. History only contains sessions where a chef used a prediction and finished the cook. The model learns from cases a chef already accepted, and the model influenced those cases. So we could end up learning only from our own past outputs.\n\nI flag it as a limitation. A real deployment needs some exploration or a baseline arm, and I would watch whether ratings drift. I also note that in the synthetic data this effect does not exist, because sessions are generated independently of any prediction, so the 91.4 percent figure on the simulated LLM says nothing about it.",
          keyPoints: [
            'Only accepted and finished sessions are in history; the model shaped them',
            'Fix needs exploration or a baseline arm',
            'Synthetic data cannot show this effect at all',
            'Rating filter plus an empty-rated fallback also means all-badly-rated pools yield no history',
          ],
        },
      ],
      takeaway: 'Own the retrieval design, call it kNN, defend the distance with the cosine counter-example, and say the embeddings talk in the old doc was wrong.',
    },
    {
      id: 'cp-safety-clamps',
      title: 'Safety checks and clamps',
      level: 'core',
      setup: 'The interviewer asks what stops a dangerous program from reaching a hot oven.',
      steps: [
        {
          id: 'cp-safety-clamps-1',
          kind: 'open',
          interviewer: 'What stops the system from sending a dangerous program to the oven?',
          modelAnswer:
            "Layers. Every value is clamped to a safe range: temperature 50 to 250 degrees, humidity 0 to 100, fan 1 to 5, duration 1 to 480 minutes. The response schema enforces the same limits. In v3 the critic checks structure, ranges and divergence from the regressor before the clamp. The orchestrator still clamps after the agent, so even a bug in the critic cannot send an out-of-range value on.\n\nThe model is an advisor, not an actuator. The chef sees the program before cooking, and the core-temperature probe, not the predicted time, decides doneness. A time prediction never replaces it.",
          keyPoints: [
            'Clamp ranges are config settings; schema mirrors them',
            'Critic first, clamp last, as defence in depth',
            'Human confirms; probe decides doneness',
          ],
        },
        {
          id: 'cp-safety-clamps-2',
          kind: 'open',
          bridge: 'But is clamping itself safe?',
          interviewer: 'Is clamping safe? What does it do to a wrong value?',
          modelAnswer:
            "It guarantees the numbers are inside the oven's limits, but it can turn a wrong value into a different wrong value. A fan setting of 80 becomes 5, which is valid but not what the model meant, and the same goes for a temperature in Fahrenheit that happens to land in range.\n\nThat is why v3 rejects and re-asks first instead of clamping first. The critic names the offending field, the retry prompt includes that complaint, and a fresh sample usually fixes it. Clamping stays as the last line of defence, not the first.",
          keyPoints: [
            'Clamp makes a wrong value valid, not correct',
            'v3 order: reject and re-ask, then clamp last',
            'Doc also noted the v1.5 outlier check only logged a warning and never changed output',
          ],
        },
        {
          id: 'cp-safety-clamps-3',
          kind: 'code-fill',
          bridge: 'Show me the schema side of it.',
          interviewer: 'Fill in the response-schema bounds for fan speed. In v1.5 the schema allowed 0 to 100 while the validator used 1 to 5.',
          lang: 'python',
          template: `fan_speed: int = Field(..., ge=___, le=___, description="Fan level 1-5")`,
          blanks: [['1'], ['5']],
          explanation: 'The oven fan has five integer levels, so the schema must say 1 to 5. A schema that disagrees with the validator lets bad values pass one layer and be silently altered by the next.',
        },
        {
          id: 'cp-safety-clamps-4',
          kind: 'mcq',
          bridge: 'Last one: who decides the food is done?',
          interviewer: 'In this system, what decides when food is safe and done?',
          options: [
            { text: 'The core-temperature probe and the recipe target, with the chef confirming', why: 'Correct. The predicted time is a suggestion, never the safety control.' },
            { text: 'The predicted cooking duration', why: 'A predicted time can be wrong by a lot; it must not be the safety mechanism.' },
            { text: 'The critic, because it validated the answer', why: 'The critic checks consistency with a prior, which says nothing about the food.' },
            { text: 'The LLM confidence label', why: 'It is an uncalibrated heuristic about the evidence.' },
          ],
          answerIndex: 0,
        },
      ],
      takeaway: 'Defence in depth, ordered: reject and re-ask first, clamp last, human and probe above it all.',
    },
    {
      id: 'cp-fahrenheit-bug',
      title: 'Debug: the Fahrenheit and Celsius bug',
      level: 'core',
      setup: 'An interviewer asks for a hard data bug. This one is real: manufacturer recipe files store temperatures with no unit, and the first version guessed the unit from the magnitude.',
      steps: [
        {
          id: 'cp-fahrenheit-bug-1',
          kind: 'open',
          interviewer: 'Tell me about the Fahrenheit and Celsius bug.',
          modelAnswer:
            "The manufacturer recipe files store temperatures with no unit; they are Fahrenheit. The first version guessed: anything above 300 is Fahrenheit. But real values like 266, 284 and 293 are Fahrenheit, 130 to 145 degrees Celsius, and they are below 300, so they were read as Celsius, above the oven's own 250 degree limit. Four of the 11 seed recipes were affected.\n\nI found it two ways. A test of the synthetic recipe loader failed on a 293 degree phase. Later an end-to-end run on a live server predicted 247 degrees for stewed rabbit; the seeded value was 248 Fahrenheit, stored raw. The second one showed the database path was still wrong, so I fixed the seeding as well.",
          keyPoints: [
            'Unit inferred from magnitude; thresholds collide for 251 to 300 Fahrenheit',
            'Found by a failing loader test, then by an end-to-end live run',
            'Four of 11 seed recipes affected',
            '[confirm: whether you reported the missing unit to the manufacturer or platform team]',
          ],
        },
        {
          id: 'cp-fahrenheit-bug-2',
          kind: 'code-bug',
          bridge: 'Here is the function. Where is the bug?',
          interviewer: 'Find the line that causes the misread.',
          code: {
            lang: 'python',
            source: `def normalize_to_celsius(value):
    if value is None:
        return None
    if value > 300:
        return round((value - 32) * 5 / 9)
    return value`,
            caption: 'v1.5 units.py',
          },
          bugLines: [4],
          explanation: 'A threshold of 300 treats every Fahrenheit value from 251 to 300 as Celsius. The oven maximum is 250 Celsius, so anything above 250 is necessarily Fahrenheit. Tightening to 250 narrows the failure region but the 212 to 250 band stays ambiguous, so the principled fix is to convert at the boundary where the unit is known.',
          fixedSource: `def normalize_to_celsius(value):
    if value is None:
        return None
    if value > 250:
        return round((value - 32) * 5 / 9)
    return value`,
        },
        {
          id: 'cp-fahrenheit-bug-3',
          kind: 'oneword',
          bridge: 'Quick arithmetic.',
          interviewer: 'What is 248 degrees Fahrenheit in Celsius, rounded?',
          accepted: ['120', '120c', '120 c', '120 degrees', '120°c'],
          explanation: '(248 - 32) x 5 / 9 = 120. The stewed rabbit phase seeded as 248 was read as 248 Celsius, which is above the oven limit.',
        },
        {
          id: 'cp-fahrenheit-bug-4',
          kind: 'open',
          bridge: 'Is that fully solved?',
          interviewer: 'Is it fully solved? What would the proper fix be?',
          modelAnswer:
            "No. A database seeded before the fix still holds raw Fahrenheit, and values between 212 and 250 are ambiguous. A threshold is still a guess: it narrows the failure region, it does not remove it.\n\nThe principled fix is to make the unit part of the data. Convert at the boundary where the unit is known, which is what the seeding script now does, and store the unit explicitly, for example a unit column or a suffix like chamber temperature c. That needs a schema migration, and I did not make one without asking. I would do it expand and contract: add a nullable column, write both, backfill in batches, switch readers, then drop the old path.",
          keyPoints: [
            'Heuristics lose information; threshold narrows but does not close the gap',
            'Convert at the boundary; store the unit explicitly',
            'Expand and contract migration; reversible steps; add a range constraint',
            'Mars Climate Orbiter is the classic unit-mismatch example (pound-force seconds vs newton-seconds)',
          ],
        },
        {
          id: 'cp-fahrenheit-bug-5',
          kind: 'code-fill',
          bridge: 'And the seeding side of the fix?',
          interviewer: 'Fill in the call that stores Celsius at the boundary where the unit is known.',
          lang: 'python',
          template: `chamber_temperature=___(phase["chamberTemperature"]),`,
          blanks: [['fahrenheit_to_celsius']],
          explanation: 'The manufacturer JSON is Fahrenheit throughout, so the seed script converts explicitly with fahrenheit_to_celsius, the explicit counterpart to the guessing helper.',
        },
      ],
      takeaway: 'Tell the story: unit-less data, a magnitude guess, two independent discoveries, boundary conversion, and an honest "migration not made".',
    },
    {
      id: 'cp-20s-bug',
      title: 'Debug: the 20-second phase',
      level: 'core',
      setup: 'Two manufacturer recipes contain a phase with a cooking time of 00:00:20. The first parser turned it into zero minutes.',
      steps: [
        {
          id: 'cp-20s-bug-1',
          kind: 'open',
          interviewer: 'What was the 20-second phase bug?',
          modelAnswer:
            "Two recipes ship a phase with cooking time 00:00:20. The old parser read hours and minutes and ignored seconds, so it returned zero minutes. A zero duration fails validation downstream and can make the whole prediction fail, or the validator raises it to the minimum and you silently get the wrong time.\n\nIn v3 the parser rounds seconds to the nearest minute and never lets a non-zero duration collapse to zero. I wrote a test first that failed for the right reason: 00:00:20 must give one minute, 00:01:40 must give two, 00:20:00 must give twenty.",
          keyPoints: [
            'Seconds dropped, so 00:00:20 became 0 minutes',
            'v3 rounds seconds and clamps non-zero durations to at least 1',
            'Test-first with three cases',
          ],
        },
        {
          id: 'cp-20s-bug-2',
          kind: 'code-bug',
          bridge: 'Show me where it drops the seconds.',
          interviewer: 'Which lines throw away the seconds?',
          code: {
            lang: 'python',
            source: `parts = value.split(":")
if len(parts) == 3:
    h, m, _s = (int(p) for p in parts)
    return h * 60 + m
raise ValueError(f"Cannot parse cooking_time value: {value!r}")`,
            caption: 'v1.5 cooking_time_to_minutes',
          },
          bugLines: [3, 4],
          explanation: 'The seconds are unpacked into _s and never used, and the return value ignores them, so 00:00:20 is 0 minutes. A zero-minute phase then fails validation or gets silently inflated to the minimum.',
        },
        {
          id: 'cp-20s-bug-3',
          kind: 'code-fill',
          bridge: 'Show me the v3 version of those lines.',
          interviewer: 'Fill in the rounding threshold and the minimum so a non-zero duration never becomes zero.',
          lang: 'python',
          template: `minutes = h * 60 + m + (1 if sec >= ___ else 0)
return max(minutes, ___) if (h or m or sec) else 0`,
          blanks: [['30'], ['1']],
          explanation: 'Thirty seconds or more rounds up to the next minute, and any non-zero input is floored at one minute. Only a truly zero input stays zero.',
        },
        {
          id: 'cp-20s-bug-4',
          kind: 'open',
          bridge: 'Is it 20 seconds or 20 minutes?',
          interviewer: 'Is 00:00:20 twenty seconds or twenty minutes? How did you decide?',
          modelAnswer:
            "I did not decide, and I think that is the right answer. The literal reading is 20 seconds, but it might be a mis-formatted 20 minutes. Only the manufacturer can confirm. So I flagged it instead of guessing, and made the parser safe: round up to one minute so the system keeps running and the issue stays visible.\n\nThis is a parse-do-not-just-validate case. Convert untrusted input once, at the edge, into a precise internal type, and do not let ambiguity leak silently into the rest of the code. It is also listed as a remaining data problem.",
          keyPoints: [
            'Literal reading vs probable intent; unresolved, flagged, not guessed',
            'Rounding to 1 minute keeps the system up and the issue visible',
            'Parse at the edge; single source of truth for time parsing (v1 had three copies)',
            '[confirm: whether the manufacturer ever clarified the 00:00:20 phases]',
          ],
        },
      ],
      takeaway: 'Bug, test first, safe fix, and the honest statement that the real intent of the data is still unresolved.',
    },
    {
      id: 'cp-cache',
      title: 'The two-layer cache',
      level: 'core',
      setup: 'The interviewer picks apart your cache design: the key, the TTL, what is cached, and what happens when Redis is down.',
      steps: [
        {
          id: 'cp-cache-1',
          kind: 'open',
          interviewer: 'How did the cache work in the first version, and what did v3 change?',
          modelAnswer:
            "The first version was an in-process TTL cache: 512 entries, ten minutes, with a key built from the recipe, the weight rounded to 0.25 kilograms, and the piece count. Rounding is quantisation, so 0.77 and 0.75 kilograms share an answer. Wider buckets raise the hit rate but serve a program tuned for a slightly different load.\n\nV3 keeps the same key and adds a shared Redis layer checked when the in-process layer misses. A Redis hit is promoted into the in-process layer. A Redis failure is caught, counted in a metric, and the request carries on, because a cache outage must never fail a prediction. A test uses a client that always raises.",
          keyPoints: [
            'Cache-aside; L1 in-process TTL (512, 10 min), L2 Redis optional',
            'Key quantises weight to 0.25 kg: hit rate vs fidelity trade-off',
            'Redis outage is caught and counted; prediction still succeeds',
            'Redis tested only through fakeredis, never a real server',
          ],
        },
        {
          id: 'cp-cache-2',
          kind: 'code-bug',
          bridge: 'Someone suggests a tweak to raise the hit rate. Is it safe?',
          interviewer: 'A teammate wants to cache every tier to raise the hit rate. What is wrong with this change?',
          code: {
            lang: 'python',
            source: `res = await self.agent.run(ctx)
result = {"source": res.source, "tier": res.tier, "validated_phases": validated}
# raise the hit rate: cache every tier
if res.tier in ("llm", "ml", "rule"):
    cache_agent.set(recipe.id, weight, pieces, result)`,
            caption: 'A tempting change to the orchestrator, not the shipped code',
          },
          bugLines: [4],
          explanation: 'The rule tier is a degraded answer produced when the LLM and regressor failed. Caching it keeps serving it for the whole TTL, ten minutes, after the outage ends. The shipped code caches only llm and ml tiers.',
          fixedSource: `res = await self.agent.run(ctx)
result = {"source": res.source, "tier": res.tier, "validated_phases": validated}
# the rule tier is degraded; caching it would outlive the outage
if res.tier in ("llm", "ml"):
    cache_agent.set(recipe.id, weight, pieces, result)`,
        },
        {
          id: 'cp-cache-3',
          kind: 'open',
          bridge: 'What does the cache actually buy you, and what is the catch?',
          interviewer: 'How much did the cache buy you, and what assumption does that rest on?',
          modelAnswer:
            "On the load test with a simulated 150 millisecond LLM, about 76 to 77 percent of requests hit the cache, and the model calls for 400 requests dropped from 400 to about 72 to 77. That is where most of the throughput jump comes from.\n\nThe catch is the traffic mix. I generated a Zipf-skewed mix over six batch sizes and 11 recipes, which is my assumption. Under uniform or unique keys the hit rate would be far lower. As a sanity check, there are 66 distinct keys, so in that simulated test the maximum possible hit rate with 400 requests is 83.5 percent, and the measured number sits below that. I also would not claim real hit rates without real traffic.",
          keyPoints: [
            'Simulated LLM load test: hit rate 76 to 77%, model calls 72 to 77 of 400; traffic mix assumed (Zipf)',
            'Upper bound check: 1 - 66/400 = 83.5%',
            'No active invalidation; TTL bounds staleness; replicas warm separate L1 copies',
            'Cache dollars use placeholder prices; call counts are the measured part',
          ],
        },
        {
          id: 'cp-cache-4',
          kind: 'mcq',
          bridge: 'Staleness. A chef rates a session poorly. What happens to cached answers?',
          interviewer: 'A new rating arrives that would change the history selection. What happens to a cached prediction for that recipe?',
          options: [
            { text: 'It is served until the TTL expires; there is no active invalidation', why: 'Correct. TTL bounds staleness to ten minutes, and there is no invalidation on new feedback.' },
            { text: 'It is invalidated immediately by the feedback endpoint', why: 'That is not built; the doc is explicit that invalidation on feedback does not exist.' },
            { text: 'It is recomputed on the next request regardless', why: 'A cache hit returns the stored value without recomputation.' },
            { text: 'It is deleted when Redis detects the change', why: 'Redis does not know about application-level feedback.' },
          ],
          answerIndex: 0,
        },
      ],
      takeaway: 'Know the key, TTL, what is not cached and why, and the assumption behind every hit-rate number.',
    },
    {
      id: 'cp-singleflight',
      title: 'Request coalescing (single flight)',
      level: 'deep',
      setup: 'Ten chefs press the button for the same dish at once. The interviewer wants to know what happens and how you built the sharing.',
      steps: [
        {
          id: 'cp-singleflight-1',
          kind: 'open',
          interviewer: 'What is request coalescing and how did you build it?',
          modelAnswer:
            "If several identical requests arrive while the first is still computing, the others wait for the first result instead of each calling the model. I keep a dictionary of in-flight futures keyed by the cache key. The first caller, the leader, creates a future, runs the work, and sets the result. Followers find the existing future and await it.\n\nThis is different from the cache. The cache helps after an answer exists; coalescing helps during the first computation, which is the cache stampede, or thundering herd, case. It is the same idea as singleflight in Go's x/sync package.",
          keyPoints: [
            'In-flight dict of futures keyed by the cache key; leader computes, followers await',
            'Cache = after the first answer; coalescing = during the first computation',
            'Same idea as Go singleflight (Group.Do shares one call among duplicates)',
          ],
          code: {
            lang: 'python',
            source: `async def do(self, key, fn):
    existing = self._inflight.get(key)
    if existing is not None:
        coalesced_requests_total.inc()
        return await asyncio.shield(existing), True
    fut = asyncio.get_running_loop().create_future()
    self._inflight[key] = fut
    try:
        result = await fn()
        fut.set_result(result)
        return result, False
    except BaseException as e:
        fut.set_exception(e)
        fut.exception()
        raise
    finally:
        self._inflight.pop(key, None)`,
            caption: 'SingleFlight.do',
          },
        },
        {
          id: 'cp-singleflight-2',
          kind: 'code-fill',
          bridge: 'Two details in that code matter. Fill them in.',
          interviewer: 'Fill in the call that protects the shared computation from a cancelled follower, and the call that always clears the in-flight entry.',
          lang: 'python',
          template: `return await asyncio.___(existing), True
...
finally:
    self._inflight.___(key, None)`,
          blanks: [['shield'], ['pop']],
          explanation: 'asyncio.shield stops cancelling one follower from cancelling the future the others still await. pop in a finally removes the key whether the work succeeded or failed, so the next request starts fresh.',
        },
        {
          id: 'cp-singleflight-3',
          kind: 'open',
          bridge: 'What if the leader fails?',
          interviewer: 'What happens to the followers if the first request fails?',
          modelAnswer:
            "They get the same exception, and the next request after that tries again, because the finally block removes the key. I have a test with four concurrent callers where the work raises once: the function is called exactly once, all four see the error, and a later call succeeds.\n\nTwo caveats I would raise myself. Sharing a failure means one bad request fails every follower, which is the right trade-off for an outage but not for a one-off transient. And cancellation of the leader is an edge case I would test further before relying on it. In the load test, 36 of 400 requests shared an in-flight computation, but that depends on the Zipf traffic I assumed and the simulated LLM.",
          keyPoints: [
            'Failure is shared once, then the key is cleared and the next call retries',
            'Test: 4 callers, 1 underlying call, all get the error, a later call succeeds',
            'Load test (simulated LLM, assumed mix): 36 of 400 shared an in-flight computation',
            'Leader cancellation semantics deserve a dedicated test',
          ],
        },
        {
          id: 'cp-singleflight-4',
          kind: 'mcq',
          bridge: 'When would it not help?',
          interviewer: 'When would coalescing give you almost nothing?',
          options: [
            { text: 'When almost every request has a unique key, so duplicates are rare', why: 'Correct. No duplicates in flight means nothing to share.' },
            { text: 'When requests arrive in bursts for the same dish', why: 'That is the case it is built for.' },
            { text: 'When the model call is slow', why: 'A slow call widens the window in which duplicates pile up, which helps coalescing.' },
            { text: 'When the cache hit rate is low', why: 'A low hit rate means more duplicate misses in flight, which is exactly where coalescing earns its keep.' },
          ],
          answerIndex: 0,
        },
      ],
      takeaway: 'Draw the leader and follower picture, say what shield and finally are for, and tie the saving to the traffic assumption.',
    },
    {
      id: 'cp-event-loop',
      title: 'Debug: async def does not make a call non-blocking',
      level: 'core',
      setup: 'The first version looked asynchronous and was not. The interviewer starts from the event loop and wants the mechanics, the GIL, and the limits of the fix.',
      steps: [
        {
          id: 'cp-event-loop-1',
          kind: 'open',
          interviewer: 'Why does writing async def not make a handler non-blocking?',
          modelAnswer:
            "An async server like FastAPI on uvicorn runs many requests on one thread, and a request only yields at an await. Writing async def only allows awaits inside the body. If the body calls a synchronous function, here the Gemini SDK's generate_content, the whole thread is stuck for the full model latency and no other request can run, even one that needs microseconds.\n\nThe fixes are a genuinely async client, or running the blocking call in a worker thread with asyncio.to_thread. I used the thread approach for the Gemini SDK, YOLO inference and the database reads. FastAPI runs a plain def route in a thread pool for the same reason, but an async def route runs on the loop.",
          keyPoints: [
            'Event loop yields only at await; sync calls inside async def block everything',
            'Fix: async client or asyncio.to_thread',
            'Plain def routes run in a thread pool; async def routes run on the loop',
          ],
        },
        {
          id: 'cp-event-loop-2',
          kind: 'code-bug',
          bridge: 'Find it in the code.',
          interviewer: 'Which line blocks the event loop?',
          code: {
            lang: 'python',
            source: `async def predict_phases(self, prompt: str):
    response = self.model.generate_content(prompt, generation_config=cfg)
    raw_output = response.text
    return self._parse_ai_response(raw_output)`,
            caption: 'v1.5 AIPredictor, condensed',
          },
          bugLines: [2],
          explanation: 'generate_content is synchronous, so awaiting nothing here means the loop is held for the whole network call. Fix: raw = await asyncio.to_thread(self.model.generate_content, prompt, generation_config=cfg).',
          fixedSource: `async def predict_phases(self, prompt: str):
    response = await asyncio.to_thread(self.model.generate_content, prompt, generation_config=cfg)
    raw_output = response.text
    return self._parse_ai_response(raw_output)`,
        },
        {
          id: 'cp-event-loop-3',
          kind: 'oneword',
          bridge: 'What do you call the worker-thread helper?',
          interviewer: 'Which asyncio function runs a blocking callable in a worker thread and returns an awaitable?',
          accepted: ['asyncio.to_thread', 'to_thread', 'run_in_executor', 'loop.run_in_executor'],
          explanation: 'asyncio.to_thread (Python 3.9 and later) runs the callable in the default executor. It is bounded, by default min(32, cpu cores + 4) worker threads.',
        },
        {
          id: 'cp-event-loop-4',
          kind: 'open',
          bridge: 'Threads in Python have the GIL. Why does this still work, and where does it stop working?',
          interviewer: 'Python has a GIL. Why do threads help here, and what are the limits?',
          modelAnswer:
            "The GIL lets only one thread execute Python bytecode at a time, but a thread waiting on I/O or sleeping releases it. The model call is mostly waiting, so threads overlap well. For CPU-bound work you need processes. YOLO inference is a partial case: the heavy parts run in native code, but I did not test heavy concurrency on that path.\n\nThe pool is also bounded, so in my no-cache run on the simulated 150 millisecond LLM throughput was about 53 to 56 requests per second, which by Little's law is around 8 to 9 calls in flight. A test proves the overlap: five 0.2 second fake calls must finish in under 0.6 seconds, where serial would take one second.\n\nIf pushed, a point worth knowing is that wait_for around a thread-backed call cancels the await but cannot stop the thread, so a timeout leaves that worker occupied until it returns. That is my own general-knowledge addition, not something the project measured.",
          keyPoints: [
            'GIL released during I/O waits; threads for I/O-bound, processes for CPU-bound',
            'Default executor is bounded: min(32, CPU cores + 4)',
            'Test: five 0.2 s calls overlap, under 0.6 s total',
            'Addition: a timeout does not kill the underlying thread; the worker stays busy until the call returns',
            'Shared mutable state must stay on the loop thread; YOLO thread safety was not stress-tested',
          ],
        },
      ],
      takeaway: 'Say the mechanism (yield points), the fix (to_thread), the reason it works (GIL released on I/O), and the limits (bounded pool, no kill on timeout).',
    },
    {
      id: 'cp-littles-law',
      title: "Little's law, p95 tails and defending the load test",
      level: 'deep',
      setup: 'The interviewer has your load-test table: roughly 6 requests per second to roughly 140 to 175. They are looking for whether you can check your own numbers.',
      steps: [
        {
          id: 'cp-littles-law-1',
          kind: 'open',
          interviewer: 'Explain the jump from about 6 to about 140 to 175 requests per second. How much is real?',
          modelAnswer:
            "It comes from three separate changes, measured one at a time, on a simulated 150 millisecond LLM. The old-style handler gave about 5.6 to 5.9 requests per second. Threading alone, no cache, gave 52.6 to 56.3, roughly a tenfold gain. Threads plus the cache plus coalescing gave about 137 to 175. Over three runs the speedup was 29.6, 24.9 and 23.7 times, mean 26.1, and I quote the range, never the best run.\n\nHow much is real? The threading gain does not depend on the cache. The cache and coalescing gain depends on my assumed Zipf traffic mix. And the model is simulated, so none of this is a claim about Gemini latency or a deployed server.",
          keyPoints: [
            'Simulated 150 ms LLM: baseline 5.6-5.9 rps; threads only 52.6-56.3; full v3 about 137-175',
            'Speedups 29.6x, 24.9x, 23.7x (mean 26.1x); quote the range',
            'Threading gain is independent of the cache; cache gain depends on assumed traffic',
            'In-process ASGI load test: no network noise, not a deployed server',
          ],
        },
        {
          id: 'cp-littles-law-2',
          kind: 'mcq',
          bridge: 'Check your own number. The driver keeps 32 requests in flight.',
          interviewer: "Using Little's law, the load test keeps L = 32 requests in flight, and baseline throughput is 5.9 requests per second on the simulated LLM. What average time in the system do you expect?",
          options: [
            { text: 'About 5.4 seconds, and the measured median was about 5.40', why: 'Correct. W = L / lambda = 32 / 5.9 = 5.42 s, which agrees with the measured baseline median on the simulated LLM. The extra latency is queueing.' },
            { text: 'About 150 milliseconds, the model latency', why: 'That is the service time, not the time in the system. With 32 queued behind a serial server, the wait dominates.' },
            { text: 'About 0.18 seconds, which is 1/5.9 seconds', why: 'That is the per-request spacing, not the time each request spends in the system.' },
            { text: 'About 190 seconds, 32 times 5.9', why: 'That multiplies instead of dividing.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'cp-littles-law-3',
          kind: 'open',
          bridge: 'Your p95 for the baseline was six to eight seconds when the model takes 150 ms. Explain that, and tell me what is wrong with the test.',
          interviewer: 'Why is the old handler\'s p95 so high when the model takes 150 ms, and what is the flaw in a closed-loop test?',
          modelAnswer:
            "It is mostly queue time. With 32 requests in flight and a handler that runs one at a time, each request waits for those ahead of it: about 32 times 155 milliseconds of queueing before its own 150 milliseconds of work. On the simulated LLM the baseline p95 was about 5.9 to 8.4 seconds across runs against 0.49 to 0.60 seconds for v3.\n\nThe flaw in a closed-loop driver is coordinated omission: when the system slows down, the driver sends fewer requests, so latency under overload is under-reported. My numbers are valid for 32 clients waiting for answers, not for a fixed arrival rate regardless of response. A better test is open-loop with a constant arrival rate. Also, 400 requests means p99 rests on about four samples, so treat it as indicative.",
          keyPoints: [
            'Baseline p95 is queueing, the same arithmetic as Little\'s law (simulated LLM: 5.9-8.4 s vs 0.49-0.60 s for v3)',
            'Closed-loop test hides overload latency (coordinated omission); use open-loop arrival-rate tests',
            'p99 on 400 samples is about 4 data points; noisy',
            'Serial ceiling: mean of the log-normal with 150 ms median and sigma 0.25 is about 154.8 ms, so about 6.5 rps; measured 5.6-5.9',
          ],
        },
        {
          id: 'cp-littles-law-4',
          kind: 'oneword',
          bridge: 'Name the bias.',
          interviewer: 'What is the name for a load generator that sends less traffic when the system slows down and so under-reports latency?',
          accepted: ['coordinated omission', 'coordinated-omission'],
          explanation: 'Coordinated omission, a term popularised by Gil Tene. A closed-loop driver waits for a response before the next request, so slow periods are sampled less. An open-loop constant-arrival-rate test avoids it.',
        },
        {
          id: 'cp-littles-law-5',
          kind: 'code-fill',
          bridge: 'Show me how you computed the percentile.',
          interviewer: 'Fill in the missing length so the index is floor(q x n), clamped to the last element.',
          lang: 'python',
          template: `def percentile(vals, q):
    s = sorted(vals)
    return s[min(len(s) - 1, int(math.floor(q * ___)))] if s else 0.0`,
          blanks: [['len(s)', 'len(vals)']],
          explanation: 'It sorts the latencies and takes the value at fraction q of the list. It is a simple nearest-rank style estimate, fine for a load test but noisy for p99 with few samples.',
        },
      ],
      takeaway: 'Check the benchmark against theory aloud (L = lambda W), then volunteer the closed-loop and simulation caveats yourself.',
    },
    {
      id: 'cp-pool-deadlock',
      title: 'Debug: the connection-pool deadlock',
      level: 'deep',
      setup: 'Your load test hung when you raised concurrency. This is the interviewer\'s favourite: a deadlock between an event loop and a connection pool.',
      steps: [
        {
          id: 'cp-pool-deadlock-1',
          kind: 'open',
          interviewer: 'Tell me about the deadlock you found.',
          modelAnswer:
            "When I raised concurrency, the load test hung. I dumped thread stacks with faulthandler dump_traceback_later and saw the event loop thread sitting in SQLAlchemy's pool checkout. The route kept its database connection open while it awaited the agent. With more concurrent requests than pool connections, new requests blocked the event loop waiting for a connection, and the requests holding connections could not resume to release them.\n\nSo: load what you need, release the connection, and only then wait on the model. Then I reproduced it with a pool of two connections and twelve simultaneous requests, wrote a failing test that timed out, and made it pass.",
          keyPoints: [
            'Evidence: faulthandler stack dump showed the loop blocked in pool checkout',
            'Cause: connection held across an await; waiters block the loop that holders need',
            'Fix: read, rollback to release, then await the slow work',
            'Deterministic repro: pool size 2, 12 concurrent requests, test failed first',
          ],
        },
        {
          id: 'cp-pool-deadlock-2',
          kind: 'code-bug',
          bridge: 'Here is a condensed version of the route. Where is the problem?',
          interviewer: 'Find the line where the route is holding a resource it should not be holding.',
          code: {
            lang: 'python',
            source: `async def create_prediction(body, db: Session = Depends(get_session)):
    recipe = db.query(Recipe).filter(Recipe.id == body.recipe_id).first()
    result = await _orchestrator.run(db, recipe, body.weight, body.pieces)
    return result`,
            caption: 'Condensed v3 route before the fix',
          },
          bugLines: [3],
          explanation: 'The query on line 2 opens a transaction and checks out a pooled connection, and line 3 awaits the slow agent while still holding it. That is hold and wait. The fix loads the recipe, calls db.rollback() to return the connection, and only then awaits.',
          fixedSource: `async def create_prediction(body, db: Session = Depends(get_session)):
    recipe = _load_recipe(db, body.recipe_id)
    result = await _orchestrator.run(db, recipe, body.weight, body.pieces)
    return result`,
        },
        {
          id: 'cp-pool-deadlock-3',
          kind: 'mcq',
          bridge: 'Name the theory.',
          interviewer: 'Deadlock needs four Coffman conditions. Which one did the fix break?',
          options: [
            { text: 'Hold and wait', why: 'Correct. The fix releases the connection before awaiting the slow call, so no request waits while holding it.' },
            { text: 'Mutual exclusion', why: 'A connection is still held by one user at a time; that is inherent to a pool.' },
            { text: 'No preemption', why: 'Connections still cannot be taken away; the fix does not change that.' },
            { text: 'Circular wait', why: 'The circular dependency was a consequence of hold and wait; breaking hold and wait removes the cycle, but it is the hold and wait that was changed.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'cp-pool-deadlock-4',
          kind: 'open',
          bridge: 'Why did the first version not hit it, and why not just raise the pool size?',
          interviewer: 'Why did v1.5 not have this problem, and why is a bigger pool not the fix?',
          modelAnswer:
            "The first version's blocking call serialised everything, so at most one request was in flight and nothing could hold a connection while others waited. Fixing the concurrency problem exposed the next bottleneck. I would say that: removing one bottleneck reveals the next.\n\nA bigger pool only moves the threshold. I raised the pool for the old baseline in the benchmark so it measured the model path and not pool exhaustion, but for the real app the regression test proves the fix works on a pool of two. I also added a pool timeout of 10 seconds so an exhausted pool becomes a visible error, not a silent hang, and a rule that no connection is held across an await. Pool size should follow the number of requests needing the database at the same time, not the number in the system.",
          keyPoints: [
            'Serial blocking masked the bug; concurrency exposed it',
            'Bigger pool = threshold shift, not a fix',
            'Pool timeout turns a hang into an error; rule: no connection across an await',
            'Test uses pool_size=2, 12 requests, wait_for timeout 20 s',
          ],
        },
        {
          id: 'cp-pool-deadlock-5',
          kind: 'code-fill',
          bridge: 'Show me the release.',
          interviewer: 'Fill in the two blanks: the call that ends the transaction and returns the connection, and the engine option that makes pool exhaustion fail loudly.',
          lang: 'python',
          template: `db.___()  # ends the transaction and returns the connection to the pool
engine = create_engine(url, pool_pre_ping=True, pool_timeout=___)`,
          blanks: [['rollback'], ['10']],
          explanation: 'rollback ends the open transaction so the connection goes back to the pool. pool_timeout of 10 seconds makes a waiter raise instead of hanging forever.',
        },
      ],
      takeaway: 'Tell it as evidence, mechanism, Coffman condition, fix, deterministic repro, regression test.',
    },
    {
      id: 'cp-agent-loop',
      title: 'The agent loop, step budget and circuit breaker',
      level: 'core',
      setup: 'The interviewer walks through loop.py. They want the control flow, the stopping guarantee, and then the circuit breaker.',
      steps: [
        {
          id: 'cp-agent-loop-1',
          kind: 'open',
          interviewer: 'Explain the agent loop.',
          modelAnswer:
            "It is a small state machine. At each step the code works out which actions are legal, a planner picks one, the agent runs it and records a trace step. Read the rule top to bottom: if accepted, finalize. Otherwise compute the regressor prior first. If there is an unchecked candidate, critique it. If the regressor was already tried, the only option left is the rule tier. If the LLM tier is available, call or retry it, or go straight to the regressor. Otherwise use the regressor.\n\nA request that needed one retry traces as: compute prior, call LLM, critique rejected, retry LLM, critique, blend. Computing the prior first is cheap, a few milliseconds, and it means failover is instant and the critic has a reference.",
          keyPoints: [
            'Legal-action function drives everything; planner only chooses among legal actions',
            'Prior first: needed to judge the answer and makes failover instant',
            'Trace per request feeds the UI panel and metrics',
            'Up to MAX_CRITIC_RETRIES = 2, so up to 3 LLM calls',
          ],
        },
        {
          id: 'cp-agent-loop-2',
          kind: 'open',
          bridge: 'What stops it running forever, and what is the last resort?',
          interviewer: 'What guarantees the loop terminates with an answer?',
          modelAnswer:
            "There is a step budget of 12. After it, a hard stop forces the rule tier and accepts it, and the rule tier is pure arithmetic so it cannot fail. Inside that, retries are capped at two, each LLM call has a timeout of eight seconds by default, and the legal-action function never offers the same expensive action indefinitely.\n\nSo termination and an answer are both guaranteed by construction. Quality is a different matter: the rule tier is the weakest answer, which is why it is not cached and why the rate of rule-tier answers is the first thing I would alert on.",
          keyPoints: [
            'MAX_STEPS = 12 hard stop; rule tier accepted unconditionally',
            'Timeout 8 s per LLM call; retry cap 2',
            'Availability and correctness are different claims',
            'Alert on rule-tier rate, retries, breaker open',
          ],
        },
        {
          id: 'cp-agent-loop-3',
          kind: 'code-bug',
          bridge: 'The circuit breaker. The notes say half-open lets one call through. Does this code do that?',
          interviewer: 'The documentation says that after the cooldown the breaker half-opens and lets one trial call through. Look at allow(). What does it actually do?',
          code: {
            lang: 'python',
            source: `def allow(self) -> bool:
    return self.state != self.OPEN

def record_failure(self) -> None:
    self._failures += 1
    if self.state == self.HALF_OPEN or self._failures >= self._threshold:
        self._opened_at = self._clock()`,
            caption: 'CircuitBreaker, condensed',
          },
          bugLines: [2],
          explanation: 'allow() returns True for every caller while the state is half-open, so a burst of concurrent requests would all reach the struggling provider, not one probe. The doc claim of a single trial call is not what the code does. A fix tracks a probe-in-flight flag and admits one caller. This is a correction to the notes, not a measured production bug.',
          fixedSource: `def allow(self) -> bool:
    if self.state == self.HALF_OPEN:
        if self._probe_in_flight:
            return False
        self._probe_in_flight = True
        return True
    return self.state != self.OPEN

def record_failure(self) -> None:
    self._failures += 1
    self._probe_in_flight = False
    if self.state == self.HALF_OPEN or self._failures >= self._threshold:
        self._opened_at = self._clock()`,
        },
        {
          id: 'cp-agent-loop-4',
          kind: 'open',
          bridge: 'Why have a breaker at all when you already have timeouts?',
          interviewer: 'You already have timeouts. Why a circuit breaker?',
          modelAnswer:
            "A timeout still costs the wait on every request. Once a provider is clearly down, the breaker lets the agent skip it and go straight to the regressor, so users do not each pay eight seconds to learn the same thing. It opens after five consecutive failures, stays open for 30 seconds, then half-opens, and a success closes it while a failure reopens it.\n\nThe breaker is per process, so with several replicas each opens independently; a shared breaker would need Redis. It counts consecutive failures because a run suggests an outage and sporadic ones are noise. A production version might use a failure rate over a window. And I would add exponential backoff with jitter for transient provider errors, which I did not need for critic re-prompts because they carry new information.",
          keyPoints: [
            'Breaker avoids paying the timeout on every request during an outage',
            'Closed, open after 5 failures, 30 s cooldown, half-open, close or reopen',
            'Per process; shared state would need Redis; rate-in-window is a refinement',
            'Mention the half-open gap in the code: all callers are admitted, not one probe',
          ],
        },
        {
          id: 'cp-agent-loop-5',
          kind: 'code-fill',
          bridge: 'Show me the open condition.',
          interviewer: 'Fill in the comparison that opens the breaker after a run of failures.',
          lang: 'python',
          template: `if self.state == self.HALF_OPEN or self._failures >= ___:
    self._opened_at = self._clock()`,
          blanks: [['self._threshold', 'self.threshold', 'threshold']],
          explanation: 'The threshold (5 by default) is compared with the consecutive-failure counter, which record_success resets. A failure in half-open reopens immediately.',
        },
      ],
      takeaway: 'Narrate the legal-action rule, the hard stop, and be the first to point out the half-open gap in your own breaker.',
    },
    {
      id: 'cp-prior-blend',
      title: 'The prior blend and inverse-variance weighting',
      level: 'deep',
      setup: 'The interviewer has your ablation table and asks why you average an LLM answer with a regressor.',
      steps: [
        {
          id: 'cp-prior-blend-1',
          kind: 'open',
          interviewer: 'What is the prior blend and why does it help?',
          modelAnswer:
            "After the critic accepts an LLM answer, I average it with the regressor's prior, with a weight of 0.5 on the prior. If the LLM says 24 minutes and the prior says 20, the answer is 22. The idea is model averaging: if two estimators make roughly independent errors, the average has lower variance than either.\n\nOn the synthetic evaluation with the simulated LLM, it took temperature error from about 1.9 to about 1.0 degrees and in-tolerance predictions from 98.2 to 99.1 percent. That is a small gain in the headline metric and a large one in temperature error. I would not oversell the 0.9 points; it is only about two standard errors.",
          keyPoints: [
            'Weighted average of an accepted LLM answer and the regressor prior; weight 0.5 is a hedge',
            'Synthetic, simulated LLM: temp MAE about 1.94 to 0.99 C; in tolerance 98.2% to 99.1%',
            'Valid only when errors are not strongly correlated',
            'Applied only to the llm tier, after the critic',
          ],
        },
        {
          id: 'cp-prior-blend-2',
          kind: 'mcq',
          bridge: 'You said 0.5 is a hedge. What is the best weight on this data?',
          interviewer: 'Using MAE as a stand-in for standard deviation, the simulated LLM agent had a temperature error of about 1.94 C and the regressor about 0.23 C, on synthetic data. For independent errors, w* = sx^2 / (sx^2 + sy^2) is the weight on the better estimator. Roughly what is it?',
          options: [
            { text: 'About 0.99 on the regressor, so 0.5 is a hedge, not the optimum', why: 'Correct. 1.94^2 / (1.94^2 + 0.23^2) is about 0.986. On this synthetic data the best blend almost ignores the LLM.' },
            { text: 'Exactly 0.5, because the estimators are equally good', why: 'They are not: the regressor is roughly eight times more accurate on this synthetic data.' },
            { text: 'About 0.01, so the LLM should dominate', why: 'This is the inverse: the weight on the noisier estimator should be small.' },
            { text: 'About 0.23, the regressor error itself', why: 'A weight is not an error value; this mixes up two different quantities.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'cp-prior-blend-3',
          kind: 'open',
          bridge: 'Then isn\'t it contradictory? If the regressor is that good, why do you need the LLM at all?',
          interviewer: 'If the regressor alone is that good, why keep the LLM? Does blending hide its value?',
          modelAnswer:
            "On the synthetic data, yes: the regressor alone gets the same 99.1 percent in tolerance as the full system, so the LLM's contribution is unproven. I would say that before being asked. The reason the regressor is so good is circular: it is trained on data from a generator and tested on data from the same generator, so it only shows it learned the rule.\n\nWhat the LLM is meant to add is the cases with no training data, like a new recipe, and explanations. That is unproven until the real-key run. On cold start with a recipe the regressor never saw, the synthetic numbers were 98.3 for v3 and 99.3 for the regressor, so even there the data cannot separate them. I keep 0.5 as a hedge and the blend weight is a setting, to be fitted on held-out real feedback.",
          keyPoints: [
            'Synthetic: regressor alone 99.1%, same as v3; LLM value unproven',
            'Circular: trained and tested on the same generator rule',
            'Cold start (synthetic): v3 98.3% vs regressor 99.3%; shared rule across recipes makes it easy',
            'Weight is a config setting for real feedback to fit',
          ],
        },
        {
          id: 'cp-prior-blend-4',
          kind: 'code-fill',
          bridge: 'Show me the blend.',
          interviewer: 'Fill in the weighted mix, where w is the weight on the prior.',
          lang: 'python',
          template: `w = self.prior_blend
mix = lambda a, b: a * (1 - w) + b * ___
"duration": max(1, int(round(mix(p["duration"], q["duration"]))))`,
          blanks: [['w']],
          explanation: 'a is the LLM value and b is the prior, so the prior gets weight w and the LLM gets 1 - w. At w = 0.5 and values 24 and 20 the result is 22.',
        },
      ],
      takeaway: 'Show the variance maths, say 0.5 is a hedge, and concede that on synthetic data the regressor matches the whole system.',
    },
    {
      id: 'cp-regressor',
      title: 'The gradient-boosted regressor',
      level: 'core',
      setup: 'The interviewer sees scikit-learn in the repo and asks what it does in an LLM system.',
      steps: [
        {
          id: 'cp-regressor-1',
          kind: 'open',
          interviewer: 'What is the regressor, and how is it trained?',
          modelAnswer:
            "It is a gradient-boosted regressor from scikit-learn that predicts adjustments to the recipe baseline from load features. Four models, one per target: the log of the duration ratio, the temperature delta, the fan delta and the humidity delta. Features include the log of the weight ratio, piece density, the phase index and the baseline phase values.\n\nIt trains on 4,000 synthetic sessions generated from the 11 real recipes, using only well-rated sessions, rated four or higher, about 70 percent of them. Its real purpose is a fast, deterministic cross-check and fallback, not the main predictor. If real data showed it was better than the LLM, the design lets me reorder the tiers.",
          keyPoints: [
            'Four GradientBoostingRegressor models: log duration ratio, temp delta, fan delta, humidity delta',
            'Trained on synthetic sessions, rating >= 4; evaluated on loads from a different seed',
            'Role: prior for the critic, failover tier, blend partner',
            'Loaded or trained in a thread at startup; about 2 s training',
          ],
        },
        {
          id: 'cp-regressor-2',
          kind: 'open',
          bridge: 'Explain gradient boosting itself.',
          interviewer: 'How does gradient boosting work, and why depth 3 with 120 trees?',
          modelAnswer:
            "You start from a constant, the mean of the targets. Then repeatedly you compute the residuals, which for squared error are the negative gradient of the loss, fit a small tree to those residuals, and add it to the model scaled by a learning rate. Many weak trees correct each other's errors.\n\nI used 120 trees, depth 3, learning rate 0.1. Depth 3 keeps each tree weak, up to three-way interactions, so boosting does the work, and a small learning rate with many trees generalises better than a large one with few. Compare a random forest, which averages deep independent trees to cut variance; boosting builds shallow trees sequentially to cut bias and can overfit if run too long. I did not tune it or compare models, no cross-validation or hyperparameter search. It fits small tabular data with a mix of features and needs no scaling.",
          keyPoints: [
            'Constant start, then fit trees to residuals, add with shrinkage (Friedman 2001)',
            'Shallow trees + small learning rate + many trees; boosting reduces bias, forests reduce variance',
            'Settings: 120 trees, depth 3, learning rate 0.1; untuned, no CV',
            'Neural net would add tuning and lose interpretability for no expected gain on tabular data',
          ],
        },
        {
          id: 'cp-regressor-3',
          kind: 'mcq',
          bridge: 'A kitchen asks for a 15 kg load. What does the model do?',
          interviewer: 'Training loads are roughly 0.3 to 8 kg. What does a tree ensemble predict for a 15 kg request?',
          options: [
            { text: 'About what it would predict near the top of its range, because trees cannot extrapolate', why: 'Correct. Tree ensembles are piecewise constant, so outside the range they hold the edge value. The critic and clamp would not detect it, so out-of-range loads should be flagged or rejected.' },
            { text: 'A linear extrapolation of the trend', why: 'Trees do not fit a trend; a linear model would extrapolate.' },
            { text: 'An error, because the model rejects unseen inputs', why: 'scikit-learn trees happily accept any value.' },
            { text: 'A smoothly increasing duration following mass to the 0.67', why: 'The regressor never encoded that formula; it learned from examples inside the range.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'cp-regressor-4',
          kind: 'oneword',
          bridge: 'Why predict the log of the duration ratio?',
          interviewer: 'Cooking time scales multiplicatively with load. What kind of transform do you apply to the duration ratio target so doubling and halving are symmetric and the prediction stays positive after inverting?',
          accepted: ['log', 'logarithm', 'log transform', 'natural log', 'ln'],
          explanation: 'Modelling the log ratio makes twice as long and half as long equally far from zero, and exponentiating the prediction guarantees a positive duration.',
        },
        {
          id: 'cp-regressor-5',
          kind: 'code-fill',
          bridge: 'Show me the training call.',
          interviewer: 'Fill in the number of trees and the depth used for each of the four models.',
          lang: 'python',
          template: `GradientBoostingRegressor(n_estimators=___, max_depth=___, learning_rate=0.1, random_state=seed).fit(X, Y[:, j])`,
          blanks: [['120'], ['3']],
          explanation: 'One model per target column, each with 120 shallow trees of depth 3 and a learning rate of 0.1.',
        },
      ],
      takeaway: 'Define it as a prior and fallback, explain boosting from residuals, and never present its synthetic accuracy as real accuracy.',
    },
    {
      id: 'cp-sim-llm',
      title: 'The simulated LLM: not cheating, and where it is circular',
      level: 'deep',
      setup: 'You had no API key during the evaluation. The interviewer\'s first question is whether the whole benchmark is rigged.',
      steps: [
        {
          id: 'cp-sim-llm-1',
          kind: 'open',
          interviewer: 'You evaluated with a simulated LLM. Isn\'t that cheating?',
          modelAnswer:
            "It would be if I claimed anything about how Gemini or Claude would score, and I do not. With no key I needed something that behaves like an LLM prompt: it reads the history it is given, scales it to the target load with a slightly wrong exponent, 0.75 instead of 0.67, adds noise, and injects faults: malformed JSON, schema violations, a missing phase, timeouts and plausible nonsense. It is labelled simulated everywhere.\n\nThe point is the comparison. The same simulated model, with the same seed and fault profile, drives both the old pipeline and v3, so what differs is the system around the model: history selection, the critic, retries, failover, the blend. That is what the benchmark measures.",
          keyPoints: [
            'Labelled simulated everywhere; no claim about real model accuracy',
            'Same simulated model, same seed, same fault profile for both systems (paired)',
            'Slightly wrong exponent and injected faults mimic a real model\'s imperfection',
            'Fault rates (malformed 6%, schema 5%, missing phase 3%, timeout 3%, nonsense 4%) are assumptions, not measured',
          ],
        },
        {
          id: 'cp-sim-llm-2',
          kind: 'open',
          bridge: 'Where is it circular, then?',
          interviewer: 'Where is the evaluation circular?',
          modelAnswer:
            "Several places, and I would list them. The ideal answer comes from my generator rule, mass to the 0.67 with my own temperature, fan and humidity adjustments. The simulated LLM scales with a nearby exponent. The regressor is trained on sessions generated from that rule and then tested on loads from the same generator with a different seed, so its near-perfect score shows only that it learned the rule. On the synthetic data its temperature error is about 0.23 degrees, which I never present as real accuracy.\n\nThere is also Goodhart's law: I defined within-tolerance as 10 degrees, 15 percent and one fan step, and then optimised against it, and I did not run a sensitivity analysis. So the numbers show system behaviour under stated assumptions, not discovery.",
          keyPoints: [
            'Truth, simulated LLM and regressor all come from the same generator family',
            'Regressor temp MAE 0.227 C (synthetic) shows it learned the rule, nothing more',
            'Goodhart: tolerance thresholds are my definitions; no sensitivity analysis',
            'Reproducible with one command; real-key run and real chef feedback are the next evidence levels',
          ],
        },
        {
          id: 'cp-sim-llm-3',
          kind: 'mcq',
          bridge: 'So what is a legitimate claim?',
          interviewer: 'Which claim is the most defensible?',
          options: [
            { text: 'On a synthetic evaluation with a simulated LLM and injected faults, v3 kept 99.1% of predictions within tolerance against 78.5% for the old design', why: 'Correct. It names the data, the model, the metric and both systems, and makes no production claim.' },
            { text: 'ChefPulse predicts cooking programs with 99.1% accuracy', why: 'Drops the synthetic and simulated labels and implies real-world accuracy.' },
            { text: 'Gemini is 99% accurate for cooking programs', why: 'No Gemini run was done; the model was simulated.' },
            { text: 'The system reduces food waste in kitchens', why: 'No production or real-kitchen evidence exists in the project.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'cp-sim-llm-4',
          kind: 'open',
          bridge: 'What would change with a real key?',
          interviewer: 'What changes when you plug in a real Gemini or Claude key?',
          modelAnswer:
            "Everything labelled simulated gets replaced by measured values: the fault rates, accuracy, latency and cost. The harness takes a provider flag, so the same held-out cases and the same scoring run. I would sweep temperature, compare Gemini Flash and a Claude Haiku-class model on gross error, in-tolerance rate, latency percentiles and cost per thousand requests, and check how much the critic and retries actually recover.\n\nThen the real ground truth: log chef-approved final settings as the answer and feedback ratings as the quality label, so the evaluation stops depending on my generator. Until then, real-provider code is only tested with fakes and the key path is unverified.",
          keyPoints: [
            'Provider flag reuses harness, cases and scoring; replace simulated numbers with measured',
            'Compare models on gross error, in-tolerance, p95, cost per 1,000 requests',
            'Real ground truth from chef-approved final settings and ratings',
            'Real-key path is untested; state it',
          ],
        },
      ],
      takeaway: 'Say what the simulation is for (comparing systems under controlled faults), what it cannot show (real accuracy), and where it is circular.',
    },
    {
      id: 'cp-eval-design',
      title: 'Evaluation design: synthetic data, held-out cases and standard error',
      level: 'deep',
      setup: 'The interviewer attacks how you made data and what you can claim from it.',
      steps: [
        {
          id: 'cp-eval-design-1',
          kind: 'open',
          interviewer: 'You had no real data. How did you create the dataset, and why should anyone trust it?',
          modelAnswer:
            "I started from the 11 real manufacturer recipes, converted to canonical units, and generated sessions at different loads: weights log-normal around 2 kilograms, about six pieces per kilogram. For each load there is a noise-free ideal program, used only for scoring. A chef's session is the ideal plus habit noise: 70 percent careful with small noise and rated four or five, 30 percent careless with big noise and a 15 percent chance of a gross mistake, rated three or lower. That mix is what makes learn only from well-rated sessions measurable.\n\nTraining sessions use seed 7 and evaluation loads use seed 1234, so the test set is held out. You should trust it for what it is: reproducible, free, and good for isolating what each change adds under controlled faults. You should not trust it as real accuracy, because truth and model come from my assumptions.",
          keyPoints: [
            '11 real recipes; generator ideal (mass^0.67 etc.) is an assumption',
            'Careful/careless 70/30 chef split with rating rules; load distribution is a guess',
            'Different seeds for training (7) and eval (1234); no tuning on the test set; I did look at results while building',
            'Not real accuracy; a good tool for ablation and fault behaviour',
          ],
        },
        {
          id: 'cp-eval-design-2',
          kind: 'open',
          bridge: 'Define the metrics.',
          interviewer: 'How exactly are within tolerance, gross error and MAE computed? Why report both?',
          modelAnswer:
            "Within tolerance means every phase has temperature error at most 10 degrees, duration error at most 15 percent and fan error at most one step. Gross error means any phase with temperature off by more than 30 degrees or duration off by more than 50 percent. MAE is the mean absolute difference per case, and for duration I use MAPE. Answers with the wrong phase count are invalid shape and excluded from the error averages but counted in an invalid rate.\n\nI report both tolerance and gross error because an average hides rare dangerous answers. On the synthetic evaluation with the simulated LLM, the old design had a 5.7 percent gross-error rate and v3 had none. The weakness is the cliff: 14.9 percent counts as success and 15.1 as failure, which is why I add MAE alongside.",
          keyPoints: [
            'Within tol: dt <= 10 C, duration error <= 15%, fan <= 1 for every phase; gross: > 30 C or > 50%',
            'Report both: averages hide rare serious errors (synthetic: 5.7% vs 0.0% gross)',
            'Threshold cliff; thresholds are my definitions, not discoveries',
            'Invalid-shape answers excluded from averages but reported',
          ],
        },
        {
          id: 'cp-eval-design-3',
          kind: 'mcq',
          bridge: 'Give me the uncertainty on your headline number.',
          interviewer: 'A rate of 99.1% on 2,000 synthetic cases. What is its standard error, using sqrt(p(1-p)/n)?',
          options: [
            { text: 'About 0.21 percentage points, so roughly 98.7 to 99.5 as an approximate 95% interval', why: 'Correct. sqrt(0.991 x 0.009 / 2000) is about 0.0021.' },
            { text: 'About 2.1 percentage points', why: 'This is off by a factor of ten; check the square root.' },
            { text: 'About 0.009 percentage points', why: 'This is the complement of p, not the standard error.' },
            { text: 'Zero, because the evaluation is deterministic', why: 'Seeded reruns give identical numbers, but the sampling uncertainty from a finite set of 2,000 cases still exists.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'cp-eval-design-4',
          kind: 'open',
          bridge: 'Is 98.2 against 99.1 a real difference?',
          interviewer: 'Is the gap between 98.2% and 99.1% real? How would you test it?',
          modelAnswer:
            "On this synthetic evaluation it is small: about 0.9 points, roughly two standard errors if I treat the two rates as independent. Both systems ran on the same 2,000 cases, so a paired test is the right tool, because pairing removes case-to-case variation. McNemar's test looks only at cases where the systems disagree. A bootstrap, resampling the 2,000 cases with replacement and recomputing the difference, gives an interval without distributional assumptions.\n\nI did not run either, so I say the two are similar and I do not build a claim on that gap. On the same synthetic evaluation, the 20 point gap from 78.5 to 99.1 is about 100 standard errors, so that one is clearly not noise. I also did not compute confidence intervals, and I would rather say that than quote a made-up one.",
          keyPoints: [
            '0.9 points is about 2 SE unpaired: suggestive only; paired test needed',
            'McNemar on disagreements; bootstrap over cases for an interval; neither run',
            '78.5 to 99.1 (synthetic) is about 100 SE: real effect on this data',
            'Accuracy evaluation is seeded and deterministic; load test varies run to run',
          ],
        },
        {
          id: 'cp-eval-design-5',
          kind: 'oneword',
          bridge: 'Terminology check.',
          interviewer: 'What is the name for the comparison design where both systems run on the same cases with the same seed, removing case-to-case variation?',
          accepted: ['paired', 'paired comparison', 'paired design', 'paired test', 'pairing'],
          explanation: 'A paired comparison scores both systems on identical cases, so differences reflect the systems and not the luck of the draw. It is why a paired test such as McNemar is the right follow-up.',
        },
      ],
      takeaway: 'Be exact about what the synthetic data can show, quote the standard error, and name the paired tests you have not run.',
    },
    {
      id: 'cp-ablation-faults',
      title: 'Ablation, cold start and the fault sweep',
      level: 'core',
      setup: 'The interviewer asks which parts of the system earn their complexity, and what happens on unseen recipes and under more faults.',
      steps: [
        {
          id: 'cp-ablation-faults-1',
          kind: 'open',
          interviewer: 'Walk me through the ablation. What does each piece add?',
          modelAnswer:
            "All of these are on the synthetic evaluation with the simulated LLM. The old design was 78.5 percent in tolerance. Adding rated history alone gave 91.4. The agent alone, with the old recent-five history, gave 85.7. The agent with rated history gave 98.2, and adding the prior blend gave 99.1. The regressor alone also gets 99.1, which I use only as a reference.\n\nSo on the synthetic data the two big levers are better evidence, about plus 12.9 points, and verification, about plus 7.2, and they are partly complementary. The blend adds 0.9 points but halves temperature error. Caveat: ablations have interactions, so the ladder is one path through the combinations. I would ship history selection first, since it is a cheap and low-risk query change, and gate the agent on the real-model run because it costs more per request.",
          keyPoints: [
            'Synthetic, simulated LLM: 78.5, +history 91.4, agent only 85.7, agent+history 98.2, v3 99.1; regressor alone 99.1 (circular reference)',
            'Evidence quality and verification are the two big levers',
            'Order matters; interactions',
            'Ship history selection independently; gate the agent on real-key results',
          ],
        },
        {
          id: 'cp-ablation-faults-2',
          kind: 'open',
          bridge: 'What about recipes the system has not seen, and a worse provider?',
          interviewer: 'What are the cold-start test and the fault sweep, and what do they show?',
          modelAnswer:
            "Cold start retrains the regressor without one recipe, gives no history, and tests on that recipe, for every recipe in turn. It is cross-validation grouped by recipe, so it measures generalisation to new recipes. On the synthetic evaluation, the old design got 68.7 percent, v3 98.3 and the regressor alone 99.3. Because the generator's rule is shared across recipes, the regressor generalises easily, which says more about the data than about real recipes.\n\nThe fault sweep multiplies the simulated fault probabilities by 0, 1, 2 and 3. At three times the faults the old design fell to 60.8 percent in tolerance and v3 held 99.2 percent, on the simulated LLM. That shows the verifying design degrades gracefully, so the result does not rest on one fault rate. It still says nothing about real provider faults.",
          keyPoints: [
            'Cold start = leave-one-recipe-out: synthetic 68.7% old, 98.3% v3, 99.3% regressor',
            'Fault sweep x0..x3 on the simulated LLM: at 3x, 60.8% vs 99.2% in tolerance',
            'Shows robustness to fault rate under assumed fault types, not real faults',
            'Do not quote a number without the label',
          ],
        },
        {
          id: 'cp-ablation-faults-3',
          kind: 'mcq',
          bridge: 'The obvious challenge.',
          interviewer: 'The regressor alone scores 99.1% on the synthetic set, the same as v3. What does that undercut?',
          options: [
            { text: 'The claim that the LLM tier adds accuracy: on this data its contribution is unproven', why: 'Correct. The synthetic rule is learnable by trees, so the regressor matches the full system. The LLM may matter for unseen recipes and explanations, which only a real-key run can show.' },
            { text: 'The claim that the critic works', why: 'The critic\'s effect is visible in the agent-only versus old-design rows; it is not undercut by the regressor result.' },
            { text: 'The claim that history selection helps', why: 'The ablation row isolates history selection; the regressor result does not remove it.' },
            { text: 'Nothing; it proves the regressor is ready for production', why: 'It proves only that the regressor learned the generator, which is circular.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'cp-ablation-faults-4',
          kind: 'oneword',
          bridge: 'Name it.',
          interviewer: 'What is the name for adding or removing one component at a time to measure its contribution?',
          accepted: ['ablation', 'ablation study', 'ablate'],
          explanation: 'An ablation changes one component at a time so each contribution is visible. Order and interactions matter, so the ladder is one path through the combinations.',
        },
      ],
      takeaway: 'Know the ladder, the cold-start design and the fault sweep, and concede the regressor-equals-v3 result before the interviewer raises it.',
    },
    {
      id: 'cp-ops-security',
      title: 'Observability, security, startup and the UI',
      level: 'core',
      setup: 'The interviewer moves to production readiness. They will check whether you instrumented, secured and warmed the service, and whether you ran any of it.',
      steps: [
        {
          id: 'cp-ops-security-1',
          kind: 'open',
          interviewer: 'What do you measure, and what would you alert on?',
          modelAnswer:
            "Prometheus metrics for the agent and the HTTP layer: steps by outcome, step latency histograms, retries, failovers, critic issues by kind, breaker state, estimated tokens and cost, cache events per layer, coalesced requests, and HTTP latency. A live in-process summary feeds the UI.\n\nI would alert on the rate of rule-tier answers, retries per request, critic rejections by kind, breaker open, p95 latency and cost per request. A rising fallback or retry rate is the early warning that a provider is degrading. Latency uses histograms, not averages, so I can compute p95 and aggregate across replicas, and histogram_quantile is only as accurate as the bucket boundaries. HTTP metrics label by route template, not raw URL, to avoid unbounded cardinality. Honest limit: the Grafana dashboard parses but I did not run the stack. I say defined, not running.",
          keyPoints: [
            'Counters, histograms, gauge for breaker; trace per request; UI summary',
            'Alerts: rule-tier rate, retries, critic rejections, breaker open, p95, cost',
            'Route templates avoid cardinality blow-up',
            'Dashboard and compose files exist but were never run; token cost uses placeholder prices',
          ],
        },
        {
          id: 'cp-ops-security-2',
          kind: 'code-bug',
          bridge: 'Here is a metrics middleware. What goes wrong at scale?',
          interviewer: 'Find the line that will blow up the metric store.',
          code: {
            lang: 'python',
            source: `start = time.perf_counter()
response = await call_next(request)
label = request.url.path
http_request_latency_ms.labels(request.method, label, str(response.status_code)).observe((time.perf_counter() - start) * 1000)`,
            caption: 'Middleware sketch',
          },
          bugLines: [3],
          explanation: 'Labelling with the raw path makes /recipes/1, /recipes/2 and so on separate time series, unbounded cardinality that can exhaust memory. Use the matched route template, request.scope.get("route").path, so all recipe ids share one series.',
          fixedSource: `start = time.perf_counter()
response = await call_next(request)
label = getattr(request.scope.get("route"), "path", "unmatched")
http_request_latency_ms.labels(request.method, label, str(response.status_code)).observe((time.perf_counter() - start) * 1000)`,
        },
        {
          id: 'cp-ops-security-3',
          kind: 'open',
          bridge: 'Security. What did you actually do?',
          interviewer: 'What did you do for security, and what is still weak?',
          modelAnswer:
            "LLM output is untrusted input, so it is parsed, range-checked and verified before it can touch the oven. On the API: optional API-key auth with hmac.compare_digest so response time does not leak how many characters matched, explicit CORS origins instead of a wildcard with credentials, and a rate limit of 30 per minute per IP, which also bounds cost since every uncached request can cost a model call. On uploads: a size cap with 413, decoding the bytes with OpenCV, random filenames and a retention sweep.\n\nWhat is weak: no per-user auth, a per-IP limit shared by users behind one NAT, secrets without a rotation process, and an old Gemini key and a database password still in git history until rotated. Deleting a file does not make a leaked secret safe: you rotate it. CORS is a browser control, not authentication.",
          keyPoints: [
            'LLM output = untrusted input; clamps as last defence',
            'compare_digest, explicit CORS, rate limit, upload cap + decode + sweep',
            'Weak: per-IP limit, no per-user auth, no rotation, secrets in history',
            'Coach: do not describe client credentials, endpoints or any real keys; talk about the class of issue only',
          ],
        },
        {
          id: 'cp-ops-security-4',
          kind: 'open',
          bridge: 'Startup and UI. What did you warm up and what does the chef see?',
          interviewer: 'How does the app start, what is warmed up, and what does the frontend show?',
          modelAnswer:
            "On startup it creates tables, configures tracing, attaches Redis if a URL is set, and loads or trains the regressor in a worker thread so the first request does not pay for training. Training takes about two seconds, and without warm-up I saw a 2.7 second p95 spike in an early load test on the simulated LLM.\n\nThe frontend recipe card has a panel showing where the answer came from, the tier, whether it was cached, how many retries, the critic's issues, and each step's timing as a bar. It builds with Vite. I did not open it in a browser for the final version, and type checking is not wired in CI because the tsconfig sets a flag newer than the installed TypeScript, so I did not fake a check. The CI workflow itself has not run on GitHub.",
          keyPoints: [
            'Startup: tables, tracing, Redis attach, regressor load or train in a thread',
            'Warm-up avoided a 2.7 s p95 spike in an early simulated-LLM load test',
            'UI shows source, tier, cache, retries, issues, step timing',
            'Unverified: UI in a browser, typecheck, CI on GitHub, Grafana stack',
          ],
        },
        {
          id: 'cp-ops-security-5',
          kind: 'oneword',
          bridge: 'One term.',
          interviewer: 'Which Python function does a constant-time comparison of two secrets to avoid timing leaks?',
          accepted: ['hmac.compare_digest', 'compare_digest', 'compare digest'],
          explanation: 'hmac.compare_digest takes the same time whether the first or last character differs, so an attacker cannot measure how many leading characters of a key were right.',
        },
      ],
      takeaway: 'Be concrete about what exists, and equally concrete about what you never ran.',
    },
    {
      id: 'cp-testing',
      title: 'Testing an LLM-dependent agent',
      level: 'core',
      setup: 'The interviewer asks how you test code whose core dependency is non-deterministic and sometimes unavailable.',
      steps: [
        {
          id: 'cp-testing-1',
          kind: 'open',
          interviewer: 'How did you test an agent that depends on an LLM?',
          modelAnswer:
            "With a scripted fake provider that returns or raises whatever the test says on each call, so every path is deterministic. I never write a test that assumes identical LLM output; I assert on properties. Examples: when the LLM keeps timing out, the tier is ML after three calls; when the regressor output is invalid, the tier is rule; a first answer with fan speed 80 is retried with feedback that mentions fan speed and the confidence is downgraded; a planner that tries to skip straight to finalize is ignored; a plausible-nonsense duration of 60 against a prior near 22 is caught by the prior.\n\nThere are 59 tests and 72.8 percent line coverage, which is line coverage, not branch coverage, and it includes evaluation code. The real providers are only tested with fakes and a real-key run is still pending.",
          keyPoints: [
            'Scripted fake provider; deterministic paths; assert on properties',
            'Cover retry feedback, failover, rule tier, illegal planner action, plausible nonsense',
            '59 tests, 72.8% line coverage; line not branch; real providers untested live',
          ],
          code: {
            lang: 'python',
            source: `@pytest.mark.asyncio
async def test_fails_over_to_ml_when_llm_keeps_failing():
    llm = Scripted("llm", "llm", [ProviderError("timeout")])
    r = await agent(llm, max_retries=2).run(ctx())
    assert (r.tier, llm.calls) == ("ml", 3)`,
          },
        },
        {
          id: 'cp-testing-2',
          kind: 'code-fill',
          bridge: 'Fill in that assertion.',
          interviewer: 'With max_retries equal to 2 and a provider that always times out, fill in the expected tier and the number of LLM calls.',
          lang: 'python',
          template: `assert (r.tier, llm.calls) == ("___", ___)`,
          blanks: [['ml'], ['3']],
          explanation: 'One initial call plus two retries is three LLM calls, then failover to the regressor tier.',
        },
        {
          id: 'cp-testing-3',
          kind: 'open',
          bridge: 'Test-driven or retro-fitted?',
          interviewer: 'Walk me through how you used tests for the bugs you found.',
          modelAnswer:
            "For each bug the order was: write a test that fails for the right reason, make it pass, then run the whole suite. The deadlock test uses a pool of two and twelve concurrent requests and timed out first. The Fahrenheit test asserts specific converted values like 266 to 130 and 284 to 140. The 20-second parser test asserts 00:00:20 is one minute. The seeding test asserts the stewed rabbit phases are 120 and 140. And a Gemini non-blocking test requires five 0.2 second calls to overlap.\n\nI also test the data, not only the code: a test asserts the seeded temperatures of a specific recipe, which would have caught the unit bug. It is a good habit when the failure mode lives in data you did not write.",
          keyPoints: [
            'Failing test first for deadlock, units, parser, seeding, blocking call',
            'Test the data: assert seeded values of a specific recipe',
            'Fakes and property assertions, not exact LLM output',
          ],
        },
        {
          id: 'cp-testing-4',
          kind: 'mcq',
          bridge: 'Last one: what should a test of an LLM-backed function assert?',
          interviewer: 'Which assertion belongs in a unit test of a function that calls an LLM?',
          options: [
            { text: 'Properties of the result given a scripted fake provider: tier, retry count, issue names, ranges', why: 'Correct. Deterministic, fast, and independent of provider drift.' },
            { text: 'That the real model returns exactly the same JSON string every time', why: 'Hosted models are not guaranteed to be deterministic even at temperature 0.' },
            { text: 'That the response contains a specific phrase from the model', why: 'Free text varies between runs and model versions.' },
            { text: 'That the API call latency is under 100 ms against the live provider', why: 'A live latency check is a flaky integration or load test, not a unit test.' },
          ],
          answerIndex: 0,
        },
      ],
      takeaway: 'Fakes and property assertions for logic, a real-key evaluation for quality, and honesty about what each can tell you.',
    },
    {
      id: 'cp-traps',
      title: 'Trap questions, doing it differently, and the one lesson',
      level: 'deep',
      setup: 'This is the closing round. The interviewer asks questions designed to catch a number without its label, an overclaim, or a missing limit. Confidentiality also matters: the client is a named industrial group.',
      steps: [
        {
          id: 'cp-traps-1',
          kind: 'open',
          interviewer: 'What accuracy does your model have? And why should I believe those numbers?',
          modelAnswer:
            "On a synthetic evaluation with a simulated LLM, 99.1 percent of predictions were within tolerance, against 78.5 percent for the old design. I have not yet measured a real model; that run is ready and pending an API key.\n\nWhy believe it? Every number comes from a script in the repo and I can regenerate it with one command, and each is listed in a claims register as measured, derived or assumption. The load-test speedup was 29.6, 24.9 and 23.7 times over three runs on the simulated LLM, so I quote a range, not the best run. What I can defend is system behaviour under stated assumptions, not real-world accuracy.",
          keyPoints: [
            'Always attach synthetic and simulated labels to accuracy and load numbers',
            'Reproducible with a single command; claims register with source and status',
            'Quote the range of three load-test runs',
            'Never say these numbers to a client as production performance; say what is real: tests, architecture, harness',
          ],
        },
        {
          id: 'cp-traps-2',
          kind: 'open',
          bridge: 'Fine. Then: did you deploy it, and is it really an agent? Why not just use the regressor?',
          interviewer: 'Did you deploy it? Is it really an agent? Why not just ship the regressor?',
          modelAnswer:
            "Not to a server that I can claim. The Docker, Prometheus and Grafana files exist, but I did not run them. I ran the app locally with uvicorn and exercised it with real requests, and the integration into the client platform is something I would describe carefully.\n\nIs it an agent? It is a bounded loop with tools, a critic and failover; the default planner is rule-based, so I call it a supervised agent loop.\n\nWhy not just the regressor? On my synthetic data it does as well. The LLM is meant for recipes with no training data and for explanations, and whether it earns its place is what the real-key run will show. If it does not, the design lets me reorder the tiers.",
          keyPoints: [
            'Honest on deployment: ran locally; infra files not exercised',
            '[confirm: what actually reached production or a client pilot, and who owned deployment]',
            'Supervised agent loop, not autonomous',
            'Regressor equals v3 on synthetic data; LLM value unproven',
          ],
        },
        {
          id: 'cp-traps-3',
          kind: 'open',
          bridge: 'What would you do differently, and what is the one lesson?',
          interviewer: 'What would you do differently, and what is the single most important lesson?',
          modelAnswer:
            "I would run the real-model evaluation first, to learn whether the LLM tier adds anything over the regressor. I would add an explicit unit column instead of guessing units, collect real chef ratings because selection and the critic thresholds depend on them, fine-tune the detector on real tray photos, and run the observability stack and CI for real.\n\nThe most important lesson: measuring found the real problems. The two worst bugs, the pool deadlock and the unit misread, were found by load testing and by running the system end to end, not by reading code. And the first impressive numbers in the old docs fell apart because nobody had measured them. So claims need a script behind them and a label on them.",
          keyPoints: [
            'Real-model evaluation first; unit column; real ratings; fine-tune detector; run observability and CI',
            'Lesson: measure; two worst bugs found by load test and end-to-end run',
            'Unmeasured doc claims were replaced by script-backed numbers',
          ],
        },
        {
          id: 'cp-traps-4',
          kind: 'mcq',
          bridge: 'A confidentiality check before we finish.',
          interviewer: 'The client is a named industrial group. Which of these is safest to say in an interview?',
          options: [
            { text: 'The architecture and techniques, plus labelled synthetic results, without client data, recipes or real production figures', why: 'Correct. Techniques and your own synthetic benchmark are yours to discuss; the client\'s recipes, internal systems and real numbers are not.' },
            { text: 'The actual manufacturer recipe names and temperatures, since the examples are vivid', why: 'Manufacturer recipe data is client material. Use generic examples.' },
            { text: 'How much food waste it saved for the client', why: 'There are no production results in the sources. Inventing one would be fabrication.' },
            { text: 'The client\'s internal API keys, to show you handled them securely', why: 'Never mention real secrets. Talk about how they are handled, not what they are.' },
          ],
          answerIndex: 0,
        },
      ],
      takeaway: 'Every number gets its label, every claim gets its limit, and you volunteer the next step before being asked.',
    },
    {
      id: 'cp-star',
      title: 'Behavioural: the STAR stories from ChefPulse',
      level: 'warmup',
      setup: 'The interviewer switches to behavioural questions. Each answer should be a short story with a concrete action and a result you can defend. Use we for team work and I only for what you did yourself.',
      steps: [
        {
          id: 'cp-star-1',
          kind: 'open',
          interviewer: 'Tell me about a time you found a hard bug.',
          modelAnswer:
            "The load test hung when I raised concurrency, and I wanted to find the cause without guessing. I dumped thread stacks with faulthandler and saw the event loop waiting on a database connection. That told me connections were being held across an await. I reproduced it deterministically with a pool of two connections and twelve simultaneous requests, wrote a failing test that timed out, then fixed it by releasing the connection before the slow call.\n\nThe result: twelve simultaneous requests on a two-connection pool now complete, and the fix is covered by a regression test. The bigger lesson was that fixing one bottleneck, the blocking call, had exposed the next.",
          keyPoints: [
            'S: load test hung; T: find the cause with evidence; A: stack dump, repro with tiny pool, failing test, fix; R: regression test passes',
            'Reflection: fixing one bottleneck exposes the next',
            '[confirm: whether you worked alone on this or with a teammate]',
          ],
        },
        {
          id: 'cp-star-2',
          kind: 'open',
          bridge: 'And a time you corrected something that was wrong?',
          interviewer: 'Tell me about a time you corrected something.',
          modelAnswer:
            "Earlier project docs carried performance claims nobody had measured, and some described embeddings and a vector database that were never in the code. I marked the unmeasured claims as unmeasured, replaced them with numbers produced by scripts, put correction notices on the wrong files, and documented the limits.\n\nThe result: every figure now traces to a reproducible run with a source file and a status of measured, derived or assumption, and I can say exactly what is synthetic. It is more useful in an interview too, because I can answer a challenge with where the number came from.",
          keyPoints: [
            'Action: relabel unmeasured claims, generate numbers from scripts, correct the wrong docs',
            'Result: claims register with measured, derived, assumption status',
            'Honesty improves credibility',
          ],
        },
        {
          id: 'cp-star-3',
          kind: 'open',
          bridge: 'A trade-off you made?',
          interviewer: 'Tell me about a trade-off you made.',
          modelAnswer:
            "Averaging the LLM answer with the regressor. On synthetic data with the simulated LLM it lowered temperature error from about 1.9 to about 1.0 degrees, at the cost of hiding some of the LLM's own judgement. The inverse-variance weight on this data would put about 99 percent on the regressor, so I kept 0.5 as a hedge instead of tuning to a synthetic optimum.\n\nI made the weight a setting so real chef feedback can set it later. The trade-off was knowingly accepting a suboptimal number on synthetic data in exchange for not overfitting to my own generator.",
          keyPoints: [
            'Trade-off: error reduction versus hiding the LLM\'s judgement',
            'Chose a hedge over a synthetic optimum; weight is configurable',
            'Fit on real feedback later',
          ],
        },
        {
          id: 'cp-star-4',
          kind: 'open',
          bridge: 'What was your part in it, and what is next?',
          interviewer: 'What exactly was your role on the project, and what would you do next?',
          modelAnswer:
            "We integrated AI into the combi-oven platform, and the parts I can point at in the repository are the ones I would talk about: the prediction pipeline, the agent loop and critic, the evaluation harness, the load test and the bug fixes I described. I would describe my role in the team plainly and not inflate it.\n\nNext, in order: run the real-model evaluation, collect real chef feedback, add an explicit unit column, fine-tune the detector on real tray photos, and run the observability stack. Each is a way of replacing an assumption with evidence.",
          keyPoints: [
            'Say what you built and can show; use we for team work',
            '[confirm: exact title, dates, team size, which components you personally owned and what the client saw in production]',
            'Next steps all replace assumptions with evidence',
            'Do not state client results, headcount or dates that are not in your own records',
          ],
        },
      ],
      takeaway: 'Short stories, evidence in the action step, a defensible result, and an honest statement of what is still unproven.',
    },
  ],
}
