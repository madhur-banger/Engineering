import type { Guide } from '../guide-schema'

export const guide: Guide = {
  "slug": "chefpulse-unternehmertum",
  "intro": "ChefPulse predicts the cooking program for a commercial combi oven: given a recipe and a load (weight and piece count), it proposes the temperature, humidity, fan level and duration of each phase. It was built at UnternehmerTUM for the combi-oven business of Marmon Holdings. This guide teaches the system well enough that you could explain it from a blank page and, in principle, rebuild it: the product and the vocabulary, the v1.5 and v3 architectures, how to use an LLM safely (prompts, sampling, structured output, parsing as untrusted input, verification), vision with Gemini and YOLO, history and the regressor, two real data bugs as debugging stories, performance and concurrency with the arithmetic done by hand, the agent loop and its reliability maths, and an evaluation you can defend. It ends with how to tell the story. One rule runs through all of it: every accuracy and load number comes from a synthetic evaluation with a simulated LLM, and the label travels with the number.",
  "readingMinutes": 75,
  "sections": [
    {
      "id": "product-and-problem",
      "title": "1. The product and the problem",
      "blocks": [
        {
          "type": "p",
          "text": "A **combi oven** is a commercial oven that can cook with dry convection heat, with steam, or with both in one program. A kitchen does not just pick \"180 degrees for 20 minutes\". It runs a **cooking program**: an ordered list of **phases**, and each phase sets a chamber temperature, a humidity level, a fan level (1 to 5 on this oven) and a duration. A roast might be a long humid phase at a low temperature followed by a short dry, hot phase to brown it. The manufacturer ships recipe files with a baseline program per dish. In this project there are 11 such recipes, named like `CF_61` (\"Stewed rabbit\")."
        },
        {
          "type": "p",
          "text": "The baseline is written for a reference load. Real kitchens never cook the reference load. A chef puts in 0.8 kg one hour and 5 kg the next, a few large pieces or many small ones. The program that works for one load is wrong for the other: too long and the food dries out, too short and it is unsafe or raw. Today the chef adjusts by experience and by watching the core-temperature probe. The job of ChefPulse is to **predict the adjusted program for the load the chef is about to cook**, show it, and let the chef accept or edit it. We built it inside the combi-oven business's platform as part of an UnternehmerTUM engagement with Marmon Holdings. The camera feature lets the chef photograph a tray so the app can guess what food it is and how many pieces there are, which becomes the load input."
        },
        {
          "type": "p",
          "text": "Notice the shape of the problem, because it drives every design choice. The output is a handful of numbers that go to hardware-adjacent equipment. A wrong answer is not an embarrassing sentence, it is a ruined batch or a food-safety risk. So the system has to be **useful when right and bounded when wrong**. That is why the architecture is a language model wrapped in verification, a fallback model, hard clamps and a human who confirms. The oven's core probe, not the predicted time, decides when food is safe."
        },
        {
          "type": "p",
          "text": "Why would prediction help at all. The chef has two costs: attention (the program must be set up for each load) and variance (two chefs, two shifts, two different programs for the same dish). A good prediction starts the chef at \"close to what a careful colleague used for a similar load\", which saves attention and narrows variance. It also learns from the kitchen's own history instead of from a table in a manual."
        },
        {
          "type": "p",
          "text": "What does **good** mean. The evaluation has to turn that into numbers, and the choice is itself a design decision. The project uses three kinds of measure. **Closeness**: mean absolute error on temperature and fan, mean absolute percentage error on duration. **Within tolerance**: every phase has temperature within 10 C, duration within 15 percent and fan within one step of the ideal program, which stands for \"close enough that a chef would not change it\". **Gross error**: any phase more than 30 C or 50 percent off, which stands for \"dangerously wrong\". Average error hides rare disasters, so the gross-error rate is reported next to it. These thresholds are definitions the author chose, not discoveries. What the real client counted as good in production (acceptance rate, edits, ratings) is not in the source material [confirm: what success metric the client actually tracked, if any]."
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Every accuracy and load number in this guide is synthetic",
          "text": "There was no real labelled dataset and no live model key during the evaluation. Every accuracy figure comes from a **synthetic evaluation with a simulated LLM**, generated from the 11 real recipes by rules the author wrote. Every load figure uses a simulated 150 ms model. Whenever you say one of these numbers aloud, the words \"on a synthetic evaluation with a simulated LLM\" go in the same sentence. A synthetic number is evidence about how the system behaves under stated assumptions. It is never evidence about how a real model, or real kitchens, would score. Section 10 shows exactly where the circularity is."
        },
        {
          "type": "callout",
          "tone": "note",
          "title": "Where the source ends and my additions begin",
          "text": "This guide teaches from the author's generated deep-dive (real snippets from the repo, labelled v1.5 and v3) and the claims register. Where I checked a general-knowledge claim against primary documentation, the sources list says so. Where I found something in the deep-dive that is wrong or unverified, a callout says \"Correction\" or \"Unverified\". Anything about the author's role, dates, team and what the client saw in production is not in the sources and is flagged with `[confirm: ...]` in section 12."
        }
      ]
    },
    {
      "id": "vocabulary",
      "title": "2. Vocabulary you need before the code",
      "blocks": [
        {
          "type": "p",
          "text": "Two names for the code. **v1.5** means the old system: the committed v1 plus the v2 pipeline, treated as one basic version (git commit 6dcb53e): one prompt to Gemini, a clamp, an in-memory cache. **v3** is the current code: an agent that checks its own answers, a regressor fallback, a shared cache and a reproducible benchmark. Almost every lesson below is \"what v1.5 did, why it failed, what v3 does instead\"."
        },
        {
          "type": "terms",
          "items": [
            {
              "term": "Phase / cooking program",
              "meaning": "One step of a program: temperature (C), humidity (percent), fan level (1 to 5), duration (minutes). A program is an ordered list of 1 to 4 phases. Recipes in this project have 1 to 3."
            },
            {
              "term": "Baseline recipe",
              "meaning": "The manufacturer's program for a reference load. v3 uses a 2.0 kg reference (`BASELINE_KG`) and about 6 pieces per kg in the synthetic data."
            },
            {
              "term": "Load",
              "meaning": "Weight in kg and piece count. The two numbers the prediction is conditioned on."
            },
            {
              "term": "Session",
              "meaning": "One real cook, stored with its phase settings, weight and pieces. Sessions that used a prediction can carry a chef rating from 1 to 5."
            },
            {
              "term": "Prediction context",
              "meaning": "A dataclass (`PredictionContext`) holding recipe, load, baseline phases in canonical units and selected history. Every tier takes the same context."
            },
            {
              "term": "Tier",
              "meaning": "One way to produce an answer: `llm` (Gemini, Claude or the simulated model), `ml` (gradient-boosted regressor), `rule` (deterministic scaling). Tiers are ordered best-first and fail over downward."
            },
            {
              "term": "Critic",
              "meaning": "A pure function that checks a candidate program for phase count, ranges and divergence from the regressor prior. It rejects; it does not fix."
            },
            {
              "term": "Prior",
              "meaning": "The regressor's prediction, used as an independent estimate to judge and later blend with the LLM answer."
            },
            {
              "term": "Prior blend",
              "meaning": "Averaging an accepted LLM answer with the prior: `mix = llm * (1 - w) + prior * w`, with `w = 0.5` (`PRIOR_BLEND`)."
            },
            {
              "term": "Circuit breaker",
              "meaning": "A guard that stops calling a failing dependency for a cooldown: closed, open, half-open. Here: opens after 5 consecutive failures, 30 s cooldown."
            },
            {
              "term": "Coalescing / single flight",
              "meaning": "Identical in-flight requests share one computation instead of each calling the model."
            },
            {
              "term": "Tolerance / gross error",
              "meaning": "Per-case scoring definitions (section 10). Within tolerance: temp <= 10 C, duration error <= 15 percent, fan <= 1 for every phase. Gross: temp > 30 C or duration error > 50 percent in any phase."
            },
            {
              "term": "Synthetic evaluation",
              "meaning": "Cases and sessions generated by code (`backend/app/agent/synthetic.py`) from the 11 recipes, scored against the generator's own noise-free ideal."
            },
            {
              "term": "Simulated LLM",
              "meaning": "`LocalLLMProvider`: reads the history it is given, scales it with a slightly wrong exponent, adds noise and injects faults at stated rates. No model is called."
            },
            {
              "term": "NMS / IoU",
              "meaning": "Non-maximum suppression and intersection over union: how a detector removes duplicate boxes before you count them."
            },
            {
              "term": "Little's law",
              "meaning": "L = lambda x W: average items in a system equals arrival rate times average time in system."
            },
            {
              "term": "Ablation",
              "meaning": "Adding or removing one component at a time to see what it contributes."
            }
          ]
        }
      ]
    },
    {
      "id": "architecture",
      "title": "3. Architecture: v1.5 against v3",
      "blocks": [
        {
          "type": "p",
          "text": "Read the two diagrams as a story. In v1.5 one request walked a straight line and every step could silently degrade into a worse answer. In v3 the same request enters a loop whose steps are checked, and whose exits are ordered by quality. The route and orchestrator stayed; what changed is what sits between \"ask the model\" and \"return an answer\"."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "v1.5  (one straight line, blocking)\n\n POST /api/predictions/\n   |  db connection held open for the whole request\n   v\n Orchestrator.run\n   |-- in-process TTL cache hit ------------------------> return\n   |-- last 5 completed sessions (any rating)\n   |-- rank those same 5 by distance\n   |-- Gemini.generate_content(prompt)   <-- sync call inside async def:\n   |        blocks the event loop for the model's whole latency\n   |-- parse JSON, clamp ranges           (clamp can turn nonsense into other nonsense)\n   `-- on any failure: linear-scaling rule  (cached only if source == \"gemini\")\n\n\nv3  (a checked loop with ordered exits)\n\n POST /api/predictions/\n   |  _load_recipe: read, expunge, rollback  -> connection released BEFORE any await\n   v\n Orchestrator.run\n   |-- L1 TTLCache --(miss)--> L2 Redis (optional) --> hit: return\n   |-- SingleFlight.do(key): identical in-flight requests share one computation\n   v\n _compute\n   |-- history pool of 50 (left-join chef rating) -> keep rating >= 4 -> closest 5\n   |-- PredictionContext (canonical units) ---------------------------+\n   v                                                                  |\n PredictionAgent.run(ctx)      (max 12 steps)                         |\n   |  compute_prior  (regressor, a few ms)                            |\n   |  call_llm --timeout 8 s--> critique --reject--> retry_llm (<= 2) |\n   |        |  accepted: blend with prior (w = 0.5), downgrade         |\n   |        |  confidence one step if a retry was needed               |\n   |  breaker open / attempts spent  ---> call_ml (regressor answer)  |\n   |  regressor output invalid       ---> call_rule (cannot fail)     |\n   v\n validate_and_clamp (last line of defence) -> cache only tiers llm|ml -> persist\n   v\n response + trace (steps, ms, issues) -> UI panel, Prometheus, /api/agent/stats",
          "caption": "The same request in both versions. Notice three things: the connection release before the first await, the ordered exits (llm, then ml, then rule), and that the clamp survives as a final safety net rather than the only check."
        },
        {
          "type": "table",
          "head": [
            "Component",
            "v1.5",
            "v3"
          ],
          "rows": [
            [
              "Route",
              "holds a DB connection across the model call",
              "releases it first (`_load_recipe`)"
            ],
            [
              "Orchestration",
              "fixed steps",
              "`orchestrator.py` plus `agent/loop.py`"
            ],
            [
              "Gemini call",
              "sync SDK inside `async def`",
              "wrapped as a provider, run in a worker thread with a timeout"
            ],
            [
              "History",
              "5 most recent sessions, then re-ranked",
              "pool of 50, rated >= 4, closest 5"
            ],
            [
              "Validation",
              "clamp; outliers only logged",
              "critic with retries, then clamp"
            ],
            [
              "Cache",
              "in-process TTL, 512 entries, 10 min",
              "same key plus Redis L2 and single flight"
            ],
            [
              "Units",
              "guess Fahrenheit above 300",
              "guess above 250 plus explicit conversion at seed time"
            ],
            [
              "Evidence",
              "none",
              "`evalkit/`, claims register, `make eval`, `make loadtest`"
            ]
          ],
          "caption": "The component map. Only the last row changes what you can claim: v3 can be measured, v1.5 could not."
        },
        {
          "type": "p",
          "text": "The seam that makes this testable is the **context object**. The orchestrator builds a `PredictionContext` once and hands it to the agent, so every tier takes the same input and the agent never needs a database. The evaluation harness builds the same dataclass by hand, which is how 2,000 cases run without a server."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "@dataclass\nclass PredictionContext:\n    recipe_id: int\n    recipe_name: str\n    weight: float\n    pieces: int\n    baseline_weight: float\n    baseline_pieces: int\n    baseline_phases: list[dict[str, Any]]  # canonical units: Celsius, minutes, fan 1-5\n    history: list[dict[str, Any]] = field(default_factory=list)\n    baseline_phases_orm: Any = None  # raw ORM phases, only the Gemini prompt builder needs them",
          "caption": "backend/app/agent/types.py (v3). One input type for every tier. Canonical units are the whole point: unit bugs (section 7) live where data is not yet canonical."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Workflow or agent: what the literature calls this loop",
          "text": "Anthropic's \"Building effective agents\" separates **workflows** (LLMs and tools orchestrated through predefined code paths) from **agents** (the LLM dynamically directs its own process), and describes an **evaluator-optimizer** workflow: one call generates, an evaluator gives feedback, the loop repeats, which fits when there are clear evaluation criteria. Its advice is to use the simplest solution that works. ChefPulse is an evaluator-optimizer loop with a programmatic evaluator (the critic) and fixed failover tiers. The default planner is code (it picks the first legal action); an LLM planner exists (`PLANNER=llm`) that chooses only among legal actions and was never measured on a real key. The honest label is \"supervised, bounded agent loop\", not \"autonomous agent\"."
        }
      ]
    },
    {
      "id": "llm-prediction",
      "title": "4. LLM prediction done properly",
      "blocks": [
        {
          "type": "p",
          "text": "A language model is a function from the text so far to a probability for every possible next token. Generation repeats that: sample one token, append it, ask again, until a stop token or `max_output_tokens`. It never looks anything up. It continues the prompt the way its training made likely. Two consequences matter here. First, **output is sequential**: each output token needs its own forward pass, while the input is processed in parallel, so a long `reasoning` field costs real latency and money while a long history costs mostly money. Second, a fluent answer is not a correct answer. A 60-minute cook time for a 20-minute dish is perfectly fluent."
        },
        {
          "type": "p",
          "text": "**Sampling.** The model's scores (logits) are divided by a temperature T before softmax. Near 0 the top token nearly always wins; at 1 you sample from the model's own distribution; above 1 the distribution flattens. **Top-k** keeps only the k likeliest tokens. **Top-p** (nucleus sampling, Holtzman et al., ICLR 2020) keeps the smallest set of tokens whose probabilities sum to at least p, so the candidate count adapts: few when the model is sure, many when it is not. v1.5 used temperature 0.4, top_p 0.85, top_k 40 and `max_output_tokens=2048`, none of it tuned. The goal was mostly stable numbers with a little variation, so a retry is a fresh sample rather than a repeat. Temperature 0 is not strictly deterministic on hosted models (batching and numerics differ), which is why the tests use scripted fake providers and assert on properties, never on exact model text."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "generation_config = genai.types.GenerationConfig(\n    temperature=0.4,\n    top_p=0.85,\n    top_k=40,\n    max_output_tokens=2048,\n)\n\nresponse = self.model.generate_content(\n    prompt, generation_config=generation_config\n)\nraw_output = response.text",
          "caption": "backend/app/services/ai_predictor.py (v1.5, commit 6dcb53e). Notice this is a synchronous SDK call (`generate_content`) inside an async handler: section 8 is about what that cost. Also notice nothing here asks the SDK for a schema."
        },
        {
          "type": "p",
          "text": "**The prompt is a contract.** The v1.5 prompt gave a role, the oven context, the baseline, the target load, the history and an output schema with ranges pulled from settings. It also contained statements that were not true of the data, and the model believes what it is told. It said the sessions \"were rated GOOD by chefs\" while the query filtered only on `status == completed` and `used_prediction`. It limited duration changes to plus or minus 5 to 25 percent and \"never linear scaling\" while the fallback scaled linearly and the baseline weight equalled the target weight, so there was nothing to scale from. It printed \"Active trays: 6 (always 1)\". The fix was to make the statements true (join the chef rating, pass the real reference weight), not to reword them. The v3 builder is deliberately short."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "def build_prompt(ctx: PredictionContext, feedback: list[str] | None) -> str:\n    parts = [\n        f\"Recipe: {ctx.recipe_name}\",\n        f\"Reference load: {ctx.baseline_weight} kg. Target load: {ctx.weight} kg, {ctx.pieces} pieces.\",\n        f\"Reference phases (Celsius, minutes): {json.dumps(ctx.baseline_phases)}\",\n        f\"Well-rated past sessions closest to the target: {json.dumps(ctx.history)}\",\n        \"Cook time scales roughly with mass**0.67. Keep the same number of phases as the reference.\",\n    ]\n    if feedback:\n        parts.append(\"Your previous answer was rejected: \" + \"; \".join(feedback) + \". Fix these issues.\")\n    return \"\\n\".join(parts)",
          "caption": "backend/app/agent/providers/claude.py (v3). Notice the last branch: a retry carries the critic's specific complaints, so the second attempt is a new prompt, not a repeat. This is the Reflexion / Self-Refine idea with an external verifier."
        },
        {
          "type": "p",
          "text": "**In-context learning and retrieval.** The history sessions in the prompt work as worked examples: \"for this recipe, at these loads, chefs used these settings\". Nothing is fine-tuned; no weights change. Retrieval-augmented generation means retrieve first, then generate. This system is RAG with structured retrieval: a SQL query plus a ranking function, not embeddings. With two numeric features and a pool of 50 rows a sort is exact and explainable. Retrieval quality dominates: on the synthetic evaluation with a simulated LLM, better history alone moved the in-tolerance share from 78.5 percent to 91.4 percent (section 10)."
        },
        {
          "type": "p",
          "text": "**Structured output has three levels, and none of them checks meaning.** Prompt-only (\"return JSON\") guarantees nothing. JSON mode (`response_mime_type: application/json`) pushes towards valid syntax. Schema-constrained decoding restricts output to a schema. Even a perfect schema gives you a valid JSON program with a 2.6 times cook time. v1.5 used JSON mode in the camera call and prompt-only JSON in the prediction call, followed by a hand-written parser. Gemini's structured-output documentation says exactly this about the schema route: syntactically valid output that follows the structure, with values still to be validated in your code, and some JSON Schema constraints (such as `minLength`, `maxLength`, `uniqueItems`) are stripped and ignored while `minItems` and `maxItems` are enforced."
        },
        {
          "type": "p",
          "text": "**Parsing is input validation.** LLM output is untrusted input, like a form submitted by a stranger. The parser strips code fences, takes the outermost braces, loads JSON, then checks the `phases` key, list type, phase count (2 to 4; fewer is an error, more is truncated), required keys, numeric types, and renumbers `phase_number`. After that comes the clamp."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "def _parse_ai_response(self, raw_output: str) -> Dict[str, Any]:\n    cleaned = raw_output.strip()\n    if cleaned.startswith(\"```json\"):\n        cleaned = cleaned[7:]\n    elif cleaned.startswith(\"```\"):\n        cleaned = cleaned[3:]\n    if cleaned.endswith(\"```\"):\n        cleaned = cleaned[:-3]\n    cleaned = cleaned.strip()\n\n    start_idx = cleaned.find(\"{\")\n    end_idx = cleaned.rfind(\"}\") + 1\n    if start_idx == -1 or end_idx == 0:\n        raise ValueError(\"No JSON object found in AI response\")\n\n    parsed = json.loads(cleaned[start_idx:end_idx])\n    if \"phases\" not in parsed:\n        raise ValueError(\"Missing required 'phases' key in AI response\")\n    if not isinstance(parsed[\"phases\"], list):\n        raise ValueError(\"'phases' must be a list\")\n\n    phase_count = len(parsed[\"phases\"])\n    if phase_count < 2 or phase_count > 4:\n        if phase_count < 2:\n            raise ValueError(f\"Too few phases: {phase_count} (minimum 2)\")\n        parsed[\"phases\"] = parsed[\"phases\"][:4]\n\n    required_keys = [\"phase_number\", \"temperature\", \"humidity\", \"fan_speed\", \"duration\"]\n    for idx, phase in enumerate(parsed[\"phases\"]):\n        for key in required_keys:\n            if key not in phase:\n                raise ValueError(f\"Phase {idx+1} missing '{key}'\")\n            if not isinstance(phase[key], (int, float)):\n                raise ValueError(f\"Phase {idx+1} '{key}' must be numeric\")\n        phase[\"phase_number\"] = idx + 1\n    return {\"phases\": parsed[\"phases\"], \"reasoning\": parsed.get(\"reasoning\")}",
          "caption": "backend/app/services/ai_predictor.py (v1.5), condensed (logging removed). Notice what it cannot see: a value that is numeric, in range and wrong. Also, a minimum of 2 phases sits oddly with recipes that have 1 phase; the v3 critic checks the count against the recipe instead."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "@staticmethod\ndef _clamp(value: int, min_val: int, max_val: int, param_name: str) -> int:\n    clamped = max(min_val, min(max_val, value))\n    if clamped != value:\n        logger.warning(f\"Clamped {param_name} from {value} to {clamped} (range: {min_val}-{max_val})\")\n    return clamped\n\n# backend/app/core/config.py (v3): MIN/MAX_TEMPERATURE 50-250 C, humidity 0-100,\n# fan 1-5, duration 1-480 minutes",
          "caption": "backend/app/services/validator.py (v1.5) and config limits. Clamping guarantees the numbers are legal, not that they mean what the model meant: a fan setting of 80 becomes 5, which is valid and not what anyone intended."
        },
        {
          "type": "p",
          "text": "**Hallucination, for numbers.** The dangerous case is an answer that is wrong but inside every limit. The mitigations, weakest to strongest: ask clearly; ground the prompt in data; lower the temperature; constrain the format; validate **semantics against an independent estimate** (the critic, section 9) and re-prompt; and never let output act on hardware without deterministic clamps and a human. The worst case is bounded by the critic, the final clamp, the chef reviewing the program before cooking, and the core probe. The author measures hallucination as the **gross-error rate**: an answer whose error against the ideal exceeds 30 C or 50 percent. On the synthetic evaluation with a simulated LLM that was 5.7 percent for v1.5 and 0.0 percent for v3."
        },
        {
          "type": "p",
          "text": "**Confidence is a heuristic, not a probability.** v1.5 returned \"low\", \"medium\" or \"high\" from the history alone: \"high\" needed at least 10 sessions with at least 3 within 30 percent of the target weight. v3 keeps the provider's label and lowers it one step when a retry or failover was needed. Neither has been checked for calibration (whether \"high\" answers are really more accurate). A model asked for its own probability would invent a precise-looking number, which is worse."
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Correction and unverified: Gemini SDK, token budget, schema",
          "text": "Three points the deep-dive does not make. (1) The code uses `google.generativeai` (`genai.configure`, `GenerativeModel`). Search results for the migration guide list that package as deprecated with `google-genai` as the replacement; I could not open the PyPI page itself, so treat the exact status and dates as something to check before you say it. (2) Gemini's thinking documentation says `max_output_tokens` includes thought tokens. Whether Gemini 2.5 Flash thinks by default under these settings, and whether a 2,048 cap ever truncated JSON, is unverified; it would show up as `malformed_json` in real logs. (3) The code never uses `response_schema`, so the prediction call has only the weakest level of structure. The deep-dive's statement that the tighter of top-k and top-p \"effectively wins\" when both are set is a provider detail I did not verify."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: what a 20 percent weight error does to the time",
          "text": "Cook time scales as mass to the 0.67 (section 10). A 20 percent overestimate of weight gives 1.2^0.67 = 1.13, so about +13 percent time. A 20 percent underestimate gives 0.8^0.67 = 0.861, so about -14 percent. I ran these numbers (python 3): 1.2^0.67 = 1.130, 0.8^0.67 = 0.861, 2^0.67 = 1.591. Doubling the load does not double the time. That is why the camera's count error, which becomes a weight error through \"pieces times 0.15 kg\", turns into a moderate, visible time error rather than a catastrophe."
        }
      ]
    },
    {
      "id": "vision",
      "title": "5. Vision: Gemini classifies, YOLO counts",
      "blocks": [
        {
          "type": "p",
          "text": "There are three vision tasks. **Classification** returns one label for the image (\"this tray is chicken\"; Gemini here). **Detection** returns a box and a label per object (\"five muffin-like objects\"; YOLO here). **Segmentation** returns a pixel mask per object (not used). Counting by detection is a derived measurement: detect every object of interest, count the boxes. Its accuracy is capped by detection accuracy."
        },
        {
          "type": "p",
          "text": "The camera path is: upload a tray photo; Gemini names the food from a **closed list** of seven (muffin, chicken, fish, potato, cookie, pastry, croissant); YOLO counts pieces; the route turns the count into kilograms (`count * 0.15`, or 0.1 kg when the count is zero) and the app uses that to ask for a prediction. A closed list is what makes the label usable (free text like \"baked goods\" cannot be matched to a recipe), and its cost is that anything outside the list is forced to \"the closest match\". The classification call asks for JSON mode and returns \"unknown\" on any parse failure."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "def classify_with_gemini(self, image_path: str) -> str:\n    img = Image.open(image_path)\n    food_options = \", \".join([f'\"{f}\"' for f in self.allowed_foods])\n    prompt = f\"\"\"\n    You are a food inspection vision expert.\n    Look carefully at the image of a tray that will go into an oven.\n    Choose ONLY from these options: [{food_options}]\n    If unsure, pick the closest match.\n    Return ONLY a valid JSON object in this format:\n    {{ \"food_items\": [ {{\"name\": \"<one of the above>\"}} ] }}\n    - If no food is visible, return {{\"food_items\": []}}.\n    \"\"\"\n    resp = self.llm.generate_content(\n        [prompt, img],\n        generation_config={\"response_mime_type\": \"application/json\"}\n    )\n    try:\n        data = json.loads(resp.text)\n        if \"food_items\" in data and len(data[\"food_items\"]) > 0:\n            return data[\"food_items\"][0][\"name\"]\n        return \"unknown\"\n    except Exception as e:\n        return \"unknown\"",
          "caption": "backend/app/services/llm_camera_detection.py (v1.5), condensed. Notice the failure modes: only bad JSON is handled gracefully. A wrong food, a food outside the list, a blurry photo or an API error all silently become a plausible-looking answer. There is no confidence on the label."
        },
        {
          "type": "p",
          "text": "**How a detector works, briefly.** A convolutional backbone extracts features with small filters reused at every position; a neck merges several scales so small and large objects are both seen; a head outputs boxes and class scores. YOLO (\"You Only Look Once\", Redmon et al.) frames detection as one regression problem: one network pass predicts boxes and class probabilities for the whole image, which is why it can run on the oven's own hardware without a network call. Two-stage detectors propose regions first and classify second, often more accurate on hard cases and slower. Ultralytics describes YOLOv8 as using an anchor-free split head. The deep-dive said \"decoupled head\" and \"approx. 3 million parameters, in the region of 37 mAP\", flagged \"check\". The Ultralytics YOLOv8 page lists YOLOv8n at **3.2M parameters, 8.7B FLOPs, 37.3 mAP (50-95) on COCO val at 640 pixels**, so the figure is verified; I did not find the word \"decoupled\" on that page."
        },
        {
          "type": "p",
          "text": "**From raw output to a count.** Each detection has a confidence score; below the threshold it is dropped (0.25 here, which is also the Ultralytics predict default, so it was never tuned). **Intersection over union (IoU)** is the overlap area of two boxes divided by the area they cover together. **Non-maximum suppression (NMS)** keeps the highest-scoring box and drops others whose IoU with it exceeds a threshold, so one object does not count three times. For counting this cuts both ways: if two real pieces overlap heavily NMS can merge them and the count comes out low. Ultralytics' `default.yaml` comments give the NMS IoU default as 0.5 for predict (0.7 for validation), so boxes of the same class that overlap more than half are merged. I ran a toy to show the mechanics."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "def iou(a, b):\n    ix = max(0, min(a[2], b[2]) - max(a[0], b[0]))\n    iy = max(0, min(a[3], b[3]) - max(a[1], b[1]))\n    inter = ix * iy\n    union = (a[2]-a[0])*(a[3]-a[1]) + (b[2]-b[0])*(b[3]-b[1]) - inter\n    return inter / union\n\ndef nms(dets, thr):\n    dets = sorted(dets, key=lambda d: -d[4])\n    keep = []\n    for d in dets:\n        if all(iou(d, k) <= thr for k in keep):\n            keep.append(d)\n    return keep\n\n# (x1, y1, x2, y2, score): two boxes on one piece, one box on a neighbour, one far away\ndets = [(0, 0, 10, 10, .9), (1, 1, 11, 11, .8), (8, 0, 18, 10, .7), (30, 30, 40, 40, .6)]",
          "caption": "My own toy, not repo code. Run result (python 3): iou(box0, box1) = 0.681; iou(box0, box2) = 0.111. NMS at threshold 0.5 keeps 3 boxes (the duplicate is removed, the neighbour survives); at 0.7 it keeps 4 (the duplicate survives and over-counts); at 0.1 it keeps 2 (the neighbour is wrongly merged and under-counts). The threshold trades double counting against merging."
        },
        {
          "type": "p",
          "text": "**Domain shift is the real flaw.** The weights are `yolov8n.pt` pretrained on COCO: 80 classes, 118,287 training images (Ultralytics COCO docs). The class list has cake, donut, sandwich, pizza, hot dog, bowl, cup, bottle, banana, apple, broccoli, carrot. It has **no muffin, chicken or meat**. The detector's `include_classes` set contains \"muffin\", \"chicken\" and \"meat\", which can never match a COCO label, so counts for those foods come only from look-alike classes (cake, donut) or are zero. The photos are also top-down trays under oven lighting, unlike COCO's everyday scenes. The author never measured counting accuracy and says so."
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Correction: the include set also over-counts",
          "text": "The deep-dive discusses undercounting (labels that cannot match). The same set also contains **bowl, cup and bottle**, which are in COCO. Any of those visible near the tray, or a tray itself detected as a bowl, adds to the count. So the error is two-sided: undercount where the food has no COCO class, overcount where the scene contains a COCO object that is not food. Counting every box of any listed class also ignores the classification result, so \"chicken\" on the tray can be counted via a \"cake\" box. A better design counts only classes mapped from the classified food, and is evaluated by absolute count error per image, per food type."
        },
        {
          "type": "p",
          "text": "**Operating a vision endpoint.** v1.5 built a new detector (reloading weights) on every request, ran blocking inference on the event loop, accepted any upload size and wrote every live capture to disk forever. v3 changed only the engineering around the models: one detector per process (`get_detector`), a size cap that returns HTTP 413, inference in a worker thread, and a sweep that deletes captures older than an hour or beyond 200 files. The content type is never trusted, because the client sets it; the live endpoint decodes the bytes with OpenCV and rejects anything that is not an image. The lazy global detector has a benign first-use race (two requests may each build one), which loading at startup would remove; the author did that for the regressor and not for YOLO."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "async def read_capped(upload: UploadFile) -> bytes:\n    data = await upload.read(settings.MAX_UPLOAD_BYTES + 1)\n    if len(data) > settings.MAX_UPLOAD_BYTES:\n        raise HTTPException(status_code=413, detail=\"Image too large\")\n    return data",
          "caption": "backend/app/api/camera.py (v3). Notice the +1: reading one byte past the cap is enough to know the upload is too big without buffering the whole file."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "What Ultralytics and Gemini documentation say you should do",
          "text": "Ultralytics documents `conf` (default 0.25 at predict) and `iou` (NMS threshold) as tunable per deployment, and its COCO page is the authority on what classes a pretrained model can emit. The standard remedy for a missing class is to fine-tune pretrained weights on your own labelled images and to evaluate count error per image, not only mAP. Google's Gemini structured-output page tells you to validate semantic correctness in your own code (for example with Pydantic) because a schema guarantees structure, not meaning. The author's plan matches both: fine-tune on real trays, and treat a Gemini-versus-YOLO disagreement as a labelling candidate."
        }
      ]
    },
    {
      "id": "history-similarity-regressor",
      "title": "6. History, similarity, kNN and the regressor",
      "blocks": [
        {
          "type": "p",
          "text": "The model only sees what you retrieve, so selection is the first lever. v1.5 took the five most recent completed sessions that used a prediction, then \"ranked\" them by similarity. Ranking five items out of the five you just fetched only reorders them. The database returned \"the newest five\", so a bad session or a 0.5 kg run could be the main reference for a 6 kg request. v3 fetches a pool of 50, left-joins the chef's 1 to 5 rating (`PredictionFeedback.accuracy_rating`, reached through the prediction that seeded the session), keeps sessions rated 4 or higher, and ranks the survivors."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "def select_history(\n    pool: list[dict[str, Any]], weight: float, pieces: int, limit: int, min_rating: int\n) -> list[dict[str, Any]]:\n    rated_good = [s for s in pool if (s.get(\"rating\") or 0) >= min_rating]\n    # Unrated pools (fresh deployments) still work; they just cannot be quality filtered yet.\n    candidates = rated_good or [s for s in pool if s.get(\"rating\") is None]\n    return rank_by_similarity(candidates, target_weight=weight, target_pieces=pieces, limit=limit)\n\ndef rank_by_similarity(sessions, target_weight, target_pieces, limit):\n    if not sessions:\n        return []\n\n    def distance(s):\n        weight_term = abs(s[\"weight\"] - target_weight) / target_weight if target_weight else 0\n        pieces_term = abs(s[\"num_pieces\"] - target_pieces) / target_pieces if target_pieces else 0\n        return weight_term + pieces_term\n\n    return sorted(sessions, key=distance)[:limit]",
          "caption": "backend/app/agent/history.py and backend/app/services/agents/similarity_agent.py (v3). Notice the fallback on the second line: a brand-new deployment has no ratings, so the filter degrades to 'unrated' rather than returning nothing. The distance is unchanged from v1.5; only the filter and the pool size are new."
        },
        {
          "type": "p",
          "text": "**This is k-nearest-neighbours** with k = 5 and a custom distance: predict from the most similar known cases instead of fitting a global formula. There is no training step; the data is the model. Quality depends on the distance and on k (small k is noisy, large k blurs genuinely different cases). The curse of dimensionality does not bite with two features. Cost is linear in the pool, trivial for 50 rows; for millions you would use an approximate index such as HNSW, which nothing here needs. Older docs in the repo described embeddings, HNSW and Weaviate. That was wrong, nothing like it is in the code, and the author put correction notices on those files."
        },
        {
          "type": "p",
          "text": "**Why this distance and not cosine.** The distance is `|w - W| / W + |p - P| / P` for a session of weight w and p pieces against a target of W and P. Dividing by the target makes kilograms and piece counts comparable and unit-free (a 1 kg gap matters more at 2 kg than at 10 kg). It is a relative Manhattan-style **dissimilarity**; it is not symmetric, which is fine for ranking against one fixed target. Cosine similarity measures the angle and ignores length. A load of (1 kg, 6 pieces) and one of (4 kg, 24 pieces) point the same way, so cosine is exactly 1, yet one cooks very differently from the other. For loads the magnitude is the signal. Cosine suits text embeddings where direction carries meaning. For unit-length vectors squared Euclidean distance equals 2 - 2 x cosine, so on normalised vectors the two rank identically; loads are not normalised."
        },
        {
          "type": "p",
          "text": "Known weaknesses the author lists: equal weight on the two terms, no recency, no use of the rating inside the ranking, and **selection bias**. History only contains sessions where a chef used a prediction and finished the cook, and the model influenced those cases, so the system learns partly from its own past output. A real deployment needs an exploration or baseline arm to break that loop."
        },
        {
          "type": "p",
          "text": "**The regressor.** It is a scikit-learn `GradientBoostingRegressor`, four of them, one per target: the log of the duration ratio, the temperature delta, the fan delta and the humidity delta, all relative to the recipe's baseline phase. Predicting adjustments with the baseline phase as a feature is why one set of models serves every recipe, including one it never saw (the cold-start test). Gradient boosting (Friedman, 2001; cited by the deep-dive, not re-opened by me) builds a strong predictor by adding shallow trees, each fitted to the residuals the ensemble still has, scaled by a learning rate. The log target makes \"twice as long\" and \"half as long\" equally far from zero and keeps predictions positive after `exp`."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "def _features(weight, pieces, baseline_weight, phase, idx, n_phases):\n    return [\n        math.log2(max(weight, 0.05) / baseline_weight),\n        pieces / max(weight * synthetic.PIECES_PER_KG, 0.1),\n        idx, n_phases,\n        phase[\"temperature\"], phase[\"duration\"], phase[\"fan_speed\"], phase[\"humidity\"],\n    ]\n\ndef train(sessions=None, seed=11):\n    sessions = sessions if sessions is not None else synthetic.generate_sessions(4000, seed=7)\n    X, Y = build_training_matrix(sessions)   # only sessions rated >= 4\n    return [\n        GradientBoostingRegressor(n_estimators=120, max_depth=3, learning_rate=0.1,\n                                  random_state=seed).fit(X, Y[:, j])\n        for j in range(len(TARGETS))\n    ]",
          "caption": "backend/app/agent/providers/ml.py (v3), condensed. Notice features: the log-ratio of load to reference, a density feature (pieces per expected piece count), and the baseline phase itself. One model per target because the scikit-learn regressor is single-output."
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Correction: the regressor settings are mostly the defaults",
          "text": "The scikit-learn documentation lists defaults `n_estimators=100`, `max_depth=3`, `learning_rate=0.1`, `loss='squared_error'`, and says the estimator is single-output (so four models, or `MultiOutputRegressor`). The project's `max_depth=3` and `learning_rate=0.1` are therefore the library defaults and only `n_estimators=120` differs. The deep-dive describes them as \"why these choices\"; the accurate statement is \"defaults, with a few more trees, not tuned\". Also: tree ensembles cannot extrapolate. Training loads are roughly 0.3 to 8 kg, so a 15 kg request is answered as if it were near the edge, and neither the critic nor the clamp notices. A production system should flag loads outside the training range."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: ranking five sessions by hand",
          "text": "Target: 2.1 kg, 13 pieces, `limit=2`, `min_rating=4`. Pool (id, kg, rating): (1, 2.0, 5), (2, 2.1, 2), (3, 5.0, 5), (4, 2.2, 4). Rating filter keeps ids 1, 3, 4 (id 2 is exact but rated 2, so it is dropped). Distances use the weight term only for a quick check: id 1 = |2.0 - 2.1| / 2.1 = 0.048; id 4 = |2.2 - 2.1| / 2.1 = 0.048; id 3 = |5.0 - 2.1| / 2.1 = 1.38. The two weight terms tie, so the piece term decides (the test's piece counts are not in the source), and the repo's test asserts the result is `[4, 1]`. The point is the dropped id 2: the closest session by load is excluded because it is poorly rated, which is the rating filter doing its job."
        }
      ]
    },
    {
      "id": "data-quality-units",
      "title": "7. Data quality and unit bugs: two real debugging stories",
      "blocks": [
        {
          "type": "p",
          "text": "A unit is part of a value's meaning. The bare number 284 is ambiguous: 284 C is above this oven's 250 C ceiling, 284 F is 140 C, a normal braising temperature. When the unit is not stored with the data, every reader must guess, and one wrong guess produces a plausible-looking wrong number. The Mars Climate Orbiter was lost in September 1999 because one team's software reported thruster impulse in pound-force seconds while the other's expected newton-seconds, a factor of about 4.45. The lesson is not \"be careful\". It is to make the unit part of the data, or to convert at the boundary where the unit is known."
        },
        {
          "type": "p",
          "text": "**Story 1: Fahrenheit read as Celsius.** The manufacturer recipe JSON stores temperatures with no unit; they are Fahrenheit throughout. v1.5 guessed the unit from the magnitude: above 300 meant Fahrenheit. Real values include 266, 284 and 293, which are 130 to 145 C. None is above 300, so all were read as Celsius, above the oven's own 250 C limit. Four of the 11 seed recipes (CF_36, 53, 56, 61) were affected."
        },
        {
          "type": "p",
          "text": "How it was found, from evidence, twice and by independent routes. First, a test the author wrote for the synthetic recipe loader failed because a recipe had a 293 C phase, which cannot exist on this oven. That led to the heuristic. The author fixed it by lowering the threshold to 250 (the oven's maximum, so anything above must be Fahrenheit). Second, an end-to-end run against a live server predicted 247 C for \"stewed rabbit\", whose seeded value was 248 F stored raw. So the database path was still wrong, because the test had only covered the loader. The second fix moved the conversion to the boundary where the unit is known: the seeding script converts explicitly."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "def normalize_to_celsius(value):\n    \"\"\"Best-effort normalize a temperature value of unknown unit to Celsius.\n    A heuristic, not a guarantee. The real fix is explicit units at the source.\"\"\"\n    if value is None:\n        return None\n    if value > FAHRENHEIT_THRESHOLD:        # 300 in v1.5; the oven maximum (250) in v3\n        return round((value - 32) * 5 / 9)\n    return value\n\ndef fahrenheit_to_celsius(value) -> int:\n    \"\"\"Explicit conversion for sources known to be Fahrenheit (the manufacturer recipe JSON).\"\"\"\n    return round((value - 32) * 5 / 9)\n\n# seed_recipes.py (v3): the manufacturer JSON is Fahrenheit throughout; store Celsius.\n#     chamber_temperature=fahrenheit_to_celsius(phase[\"chamberTemperature\"]),\n\ndef test_values_above_oven_maximum_are_fahrenheit():\n    assert normalize_to_celsius(266) == 130\n    assert normalize_to_celsius(284) == 140\n    assert normalize_to_celsius(293) == 145\n    assert normalize_to_celsius(180) == 180   # plausible Celsius is untouched",
          "caption": "backend/app/utils/units.py, seed_recipes.py and tests/test_units.py (v3), condensed. The shown heuristic body is identical in v1.5 and v3 in the deep-dive; the difference is the constant, which is defined elsewhere in the module. Notice the three-layer fix: a narrower guess, an explicit conversion at the boundary, and a test pinned to real values from the failing recipes."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: the arithmetic of the bug",
          "text": "(F - 32) x 5 / 9. For 293 F: (293 - 32) = 261; 261 x 5 = 1305; 1305 / 9 = 145 C. For 284 F: 252 x 5 / 9 = 140 C. For 266 F: 234 x 5 / 9 = 130 C. For 248 F: 216 x 5 / 9 = 120 C, and 338 F gives 170 C (I ran these: [120, 130, 140, 145, 170]). With the old threshold of 300, 293 is not above it, so 293 was stored and used as 293 C. The oven cannot do that, which is why the loader test failed. A program 148 C too hot would be a gross error by the project's own definition (more than 30 C)."
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Correction: the ambiguous band is wider than the deep-dive says",
          "text": "The deep-dive says the remaining overlap is \"212 to 250\". By the app's own limits (50 to 250 C) the ambiguous band is wider: any Fahrenheit value from 122 (50 C) up to 250 is also a legal Celsius value, so a magnitude heuristic cannot separate them. 212 is only the lowest Fahrenheit value the author presumably saw [confirm: lowest Fahrenheit value in the manufacturer files]. The conclusion stands and is stronger: a threshold narrows the failure region, it does not remove it. Databases seeded before the fix still hold raw Fahrenheit until re-seeded, and the principled fix, an explicit unit column (or a name such as `chamber_temperature_c`), needs a schema migration the author flagged and did not make unprompted. Expand and contract is the safe path: add a nullable unit column, write both, backfill in batches, switch readers, then drop the old path."
        },
        {
          "type": "p",
          "text": "**Story 2: the 20-second phase.** Two recipes (CF_54, CF_55) have a phase with a cooking time of `00:00:20`. The old parser read hours and minutes and ignored seconds, so it returned 0 minutes; the validator then raised the zero to the 1-minute minimum, or a zero duration failed validation downstream and failed the whole prediction. The v3 parser rounds seconds (30 or more rounds up) and never lets a non-zero duration become zero."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "def cooking_time_to_minutes(value) -> int:\n    \"\"\"Parse a \"HH:MM:SS\" cooking_time string (or int minutes) into minutes.\"\"\"\n    if isinstance(value, (int, float)):\n        return int(value)\n    if isinstance(value, str) and \":\" in value:\n        parts = value.split(\":\")\n        if len(parts) == 3:\n            h, m, sec = (int(p) for p in parts)\n            minutes = h * 60 + m + (1 if sec >= 30 else 0)\n            # A non-zero duration must never collapse to 0 minutes.\n            return max(minutes, 1) if (h or m or sec) else 0\n    raise ValueError(f\"Cannot parse cooking_time value: {value!r}\")\n\ndef test_cooking_time_seconds_are_not_dropped():\n    assert cooking_time_to_minutes(\"00:00:20\") == 1\n    assert cooking_time_to_minutes(\"00:01:40\") == 2\n    assert cooking_time_to_minutes(\"00:20:00\") == 20",
          "caption": "backend/app/utils/units.py and tests/test_units.py (v3). The v1.5 line was `h, m, _s = ...; return h * 60 + m`: the underscore is the bug, a value bound and discarded. Notice that the test pins three cases: sub-minute, rounding up, and the plain case."
        },
        {
          "type": "p",
          "text": "The author could not resolve what `00:00:20` means. Taken literally it is 20 seconds. It may be a mis-formatted 20 minutes. It was flagged, not guessed, and the manufacturer would have to confirm. The fix has an honest limit: durations are stored as integer minutes with a floor of 1, so a literal 20-second phase becomes a 1-minute phase, three times longer. The data model cannot represent it. Storing seconds is the real fix. Note what the debugging method was in both stories: a test that failed for the right reason, then the fix, then the whole suite; and a second, independent path (the live run) that caught what the first did not."
        },
        {
          "type": "p",
          "text": "**Pipeline hygiene lessons.** Seeding is idempotent (skip a recipe whose name exists), which is safe to rerun but means a bug fix to seed logic does not repair rows already stored. Keep one module owning unit conversion and time parsing (v1 had the same heuristic in three places). Test the data, not only the code: a test now asserts the seeded temperatures of one recipe. Remaining known gaps: existing databases hold raw Fahrenheit until re-seeded; humidity is missing from the manufacturer files (the seeded column is empty and the baseline conversion defaults it to 20, while the synthetic loader uses the recipe's `phaseMethodValue`, so production and evaluation data disagree); and chef ratings are sparse or absent in a new deployment. The deep-dive treats \"parse, don't just validate\" as the principle: convert loosely typed input into a precise internal type once, at the edge (`normalize_to_celsius`, `cooking_time_to_minutes`, the Pydantic `PredictedPhase` with ranges 1 to 5 on fan speed instead of the old 0 to 100)."
        }
      ]
    },
    {
      "id": "performance-concurrency",
      "title": "8. Performance and concurrency",
      "blocks": [
        {
          "type": "p",
          "text": "**The event loop.** An async server such as FastAPI on uvicorn runs many requests on one thread. A request runs until it reaches an `await`; there the loop can switch to another request. Writing `async def` does not make the body non-blocking; it only permits `await`. A blocking call inside it stalls the whole thread. In v1.5 the Gemini SDK call is synchronous, so each request froze the server for the model's whole latency. The fixes are an honest async client, or running the blocking call in a worker thread with `asyncio.to_thread`, which v3 does for the simulated model, the Gemini SDK, YOLO inference and database reads. Threads work for waiting (I/O releases the GIL) and not for number crunching (that needs processes). A route declared as plain `def` is run in a thread pool by FastAPI automatically."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "@pytest.mark.asyncio\nasync def test_concurrent_gemini_calls_overlap_instead_of_queueing():\n    predictor = AIPredictor()\n\n    def slow_generate(*args, **kwargs):\n        time.sleep(0.2)  # stands in for network latency inside the sync SDK\n        return SimpleNamespace(text=REPLY)\n\n    predictor.model = SimpleNamespace(generate_content=slow_generate)\n    call = lambda: predictor.predict_without_history(\n        target_weight=2.0, target_pieces=12, baseline_weight=2.0, baseline_pieces=12, baseline_phases=[])\n\n    start = time.perf_counter()\n    results = await asyncio.gather(*(call() for _ in range(5)))\n    elapsed = time.perf_counter() - start\n\n    assert all(r[\"raw_output\"] != \"FALLBACK_PREDICTION\" for r in results)\n    assert elapsed < 0.6  # five serial 0.2 s calls would take 1.0 s",
          "caption": "backend/tests/test_gemini_nonblocking.py (v3). A timing test with a generous margin (0.6 against 1.0 serial) is the right shape: it fails for the real bug and does not flake on a slow laptop."
        },
        {
          "type": "p",
          "text": "**Little's law, worked by hand.** In a stable system the average number of items in the system L equals the arrival rate lambda times the average time in system W: L = lambda x W. It holds regardless of arrival or service distributions (Little, 1961). The load driver is **closed-loop**: a semaphore keeps exactly N = 32 requests in flight and latency is timed inside the semaphore, so L = 32 and W = 32 / lambda."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: Little's law against the baseline load test",
          "text": "All from the synthetic load test with a simulated 150 ms model. Baseline v1.5-style handler, run 1: throughput 5.9 req/s, so W = 32 / 5.9 = 5.42 s. The measured median latency was 5.40 s. They agree, which confirms the baseline really served requests one at a time and the extra latency was queueing, not work. Runs 2 and 3 give W = 32 / 5.6 = 5.71 s and 32 / 5.8 = 5.52 s (I ran these). Serial ceiling: the simulated latency is log-normal with median 150 ms and sigma 0.25, so its mean is 150 x exp(0.25^2 / 2) = 154.8 ms, and a strictly serial server cannot exceed 1 / 0.1548 = 6.46 req/s. Measured 5.6 to 5.9, so run 1 reached 91 percent of the ceiling; the rest is database and handler overhead. Threads only (no cache): 32 / 56.3 = 0.57 s and 32 / 52.6 = 0.61 s average time in system, and L in service = 56.3 x 0.155 = 8.7 calls in flight (8.15 at 52.6). The bottleneck moved from one at a time to about nine at a time."
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Inference, not measurement: why about nine",
          "text": "The deep-dive says the thread pool \"provided\" the 8 to 9 parallelism. Little's law only tells you the effective concurrency was about 8.7; it does not say why. A plausible cause is the default executor that `asyncio.to_thread` uses. Python's documentation says the default is a lazily created `ThreadPoolExecutor`; the sizing formula `min(32, os.cpu_count() + 4)` (3.8 to 3.12) comes from the `concurrent.futures` docs, which I did not open, and Python 3.13 changed the CPU count it uses. Database reads in `_compute` also go through `to_thread`, so they share the same pool. Whether the cap was the binding limit on that machine depends on its core count [confirm: the machine and Python version of the load test]. The right way to know is to vary the executor size and watch the throughput move."
        },
        {
          "type": "p",
          "text": "**Percentiles and tail latency.** p50 is the median, p95 and p99 are the latencies below which 95 and 99 percent of requests fall. The mean hides the slow few. The harness sorts latencies and takes the value at index `floor(q x n)`. With 400 requests p99 rests on the top three or four samples, so call it indicative. Baseline p95 was 5.9 to 8.4 s across three runs against 0.49 to 0.60 s for v3, all simulated and mostly queue time: 32 x 155 ms is about 5 s of waiting before 155 ms of work. In Prometheus a histogram's `histogram_quantile` interpolates inside a bucket, and the Prometheus documentation says the error is limited by the width of the bucket the quantile falls in, so bucket edges decide accuracy."
        },
        {
          "type": "p",
          "text": "**A closed-loop test has a known flaw.** When the system slows down, a closed-loop driver sends fewer requests, so latency under overload is under-reported (coordinated omission). The numbers answer \"32 clients each waiting for an answer\", not \"x requests per second arrive regardless\". An open-loop driver at a fixed arrival rate exposes queue growth and finds the saturation point. The author ran three closed-loop runs and says so."
        },
        {
          "type": "table",
          "head": [
            "Configuration (synthetic load test, simulated 150 ms LLM)",
            "Run 1",
            "Run 2",
            "Run 3"
          ],
          "rows": [
            [
              "v1.5-style handler (blocking call, no cache), req/s",
              "5.9",
              "5.6",
              "5.8"
            ],
            [
              "v3 without cache (worker thread only), req/s",
              "56.3",
              "53.9",
              "52.6"
            ],
            [
              "v3 full (thread + cache + coalescing), req/s",
              "174.7",
              "139.3",
              "137.5"
            ],
            [
              "Speedup over baseline",
              "29.6x",
              "24.9x",
              "23.7x"
            ]
          ],
          "caption": "Three separate runs; mean speedup 26.1x. The threading change alone is about 9 to 10 times (56.3 / 5.9 = 9.5); the cache and coalescing add the rest, and that part depends on an assumed traffic mix. Quote the 24 to 30 times range, never the best run, and always as simulated."
        },
        {
          "type": "p",
          "text": "**The cache.** v1.5: an in-process `TTLCache`, 512 entries, 10 minutes, key `pred:{recipe}:{bucket}:{pieces}` where the bucket is `round(weight / 0.25) * 0.25`. That is **quantisation**: 0.77 kg and 0.75 kg share an answer. A 0.25 kg bucket at 2 kg is plus or minus 6 percent of weight, which moves time by about 4 percent (1.0625^0.67 = 1.041), well inside the 15 percent tolerance. At 0.5 kg the same bucket is plus or minus 25 percent, so bucket width should scale with weight if small loads matter. v3 adds a shared Redis layer (L2) behind the in-process one (L1). A hit in L2 is promoted into L1, and a Redis failure is caught, counted and ignored: a cache outage must never fail a prediction. The orchestrator caches only tiers `llm` and `ml`, because the rule tier is a degraded answer that would outlive the outage that caused it."
        },
        {
          "type": "p",
          "text": "**Coalescing.** The cache helps after the first answer exists; coalescing (single flight) helps during the first computation, when ten chefs ask for the same dish at once (a cache stampede). The first request becomes the leader and registers a future under the key; later identical requests await that future instead of computing."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "async def do(self, key: str, fn: Callable[[], Awaitable[Any]]) -> tuple[Any, bool]:\n    \"\"\"Returns (result, shared). ``shared`` is True for followers.\"\"\"\n    existing = self._inflight.get(key)\n    if existing is not None:\n        coalesced_requests_total.inc()\n        return await asyncio.shield(existing), True\n    fut: asyncio.Future = asyncio.get_running_loop().create_future()\n    self._inflight[key] = fut\n    try:\n        result = await fn()\n        fut.set_result(result)\n        return result, False\n    except BaseException as e:\n        fut.set_exception(e)\n        fut.exception()  # mark retrieved so a leader-only failure does not log \"never retrieved\"\n        raise\n    finally:\n        self._inflight.pop(key, None)",
          "caption": "backend/app/agent/singleflight.py (v3). Notice `asyncio.shield`, the `finally` that always clears the key (so the next request after a failure tries again), and that followers receive the leader's exception."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "I ran it: what shield protects, and one hazard the tests do not cover",
          "text": "I ran a copy of this class in a temp directory with python 3. Test 1: one leader, two followers, then one follower is cancelled. Result: the leader returned (42, False), the other follower (42, True), the model function ran once, and the cancelled follower raised CancelledError without disturbing the others. That is what `shield` is for: without it, cancelling a follower would cancel the shared future and the leader's `set_result` would fail. Test 2: the leader itself is cancelled while a follower waits. Result: the follower also received CancelledError, with the function called once. So a client that disconnects mid-flight on the leader can fail every follower. The repo's test covers shared exceptions and recovery, not leader cancellation. It is a real edge, and the fix would be to detach the computation into its own task. This is my finding, not the author's."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: the cache arithmetic is internally consistent",
          "text": "Synthetic load test, 400 requests, 11 recipes x 6 batch sizes = 66 distinct keys under an assumed Zipf-like traffic mix. If every key were requested, the most the cache plus coalescing could save is 1 - 66/400 = 83.5 percent. Measured: 305 to 309 cache hits plus 32 to 36 coalesced followers, so about 338 requests never started a computation, leaving about 62 distinct computations. Model calls were 72 to 77, i.e. 72/62 to 77/62 = 1.16 to 1.24 calls per computation, which is the retry overhead (the expected figure is 1.254 per section 9). Average latency with hit rate h = 0.77, hit time 0.1 ms and miss time 155 ms: 0.77 x 0.1 + 0.23 x 155 = 35.7 ms, about four times better before concurrency effects. Cost: 1,000 baseline calls per 1,000 requests against 192 for v3 (about 81 percent fewer, measured). At the placeholder price the deep-dive's dollars are 2,900 tokens x $0.003 per 1K = $0.0087 per call: $8.70 against $1.67 per 1,000 requests. The deep-dive's \"1.67\" is v3's modelled cost; call counts are measured, dollars are modelled."
        },
        {
          "type": "p",
          "text": "**The pool deadlock.** A connection pool is a bounded set of lent-out connections. Deadlock needs four conditions (Coffman, 1971): mutual exclusion, hold and wait, no preemption, circular wait. The v3 route kept its database connection open while it awaited the agent (hold and wait). With more concurrent requests than pool connections, new requests blocked the **event loop thread** waiting for a connection checkout (a synchronous SQLAlchemy call), and the requests holding connections needed the loop to resume and release them. Waiters block the loop, the loop is needed by holders, holders release what waiters need: a cycle."
        },
        {
          "type": "p",
          "text": "Evidence first. The load test hung when concurrency rose. A stack dump (`faulthandler.dump_traceback_later`) showed the event-loop thread inside SQLAlchemy's pool checkout. v1.5 never showed it because its blocking call serialised everything, so at most one request held a connection; fixing one bottleneck exposed the next. The fix breaks hold and wait: read what you need, release the connection (`db.rollback()` ends the transaction and returns it to the pool), then await the slow work, then re-acquire for the write. A pool timeout of 10 s turns an infinite hang into an error you can see."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "def _load_recipe(db: Session, recipe_id: int):\n    \"\"\"Fetch the recipe with its phases, then give the connection back before any await.\"\"\"\n    recipe = db.query(Recipe).options(selectinload(Recipe.phases)).filter(Recipe.id == recipe_id).first()\n    if recipe is not None:\n        db.expunge_all()  # keep the loaded recipe usable after the transaction ends\n    db.rollback()\n    return recipe\n\n# core/db.py: pool_pre_ping=True, pool_timeout=10, pool_size / max_overflow from settings.\n# tests/test_concurrency.py: pool_size=2, max_overflow=0, pool_timeout=3, twelve simultaneous\n# requests with a slow agent; wait_for(..., timeout=20); assert all 12 return 200.",
          "caption": "backend/app/api/predictions.py, core/db.py and tests/test_concurrency.py (v3). Notice the regression test shrinks the pool to two so twelve requests are enough to reproduce deterministically. Raising the pool would only move the threshold."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "What the standards say: pools, executors and breakers",
          "text": "Python's asyncio documentation says the default executor is a lazily created `ThreadPoolExecutor` shared by `run_in_executor` and `to_thread`, and warns that a saturated default pool can delay other users of it (it names `getaddrinfo`). That is why heavy blocking work often gets its own executor. The Prometheus histogram guide recommends histograms over summaries when you need to aggregate quantiles across instances. Martin Fowler's circuit-breaker article describes the same closed, open and half-open states the repo implements. None of this was invented for ChefPulse; each fix is a textbook pattern applied after measuring."
        }
      ]
    },
    {
      "id": "agent",
      "title": "9. The agent: loop, critic, retries, breaker, blend",
      "blocks": [
        {
          "type": "p",
          "text": "The agent is a small **state machine**. At each step the code computes which actions are legal, a planner picks one, the agent runs it and records a trace step. The legal-action function is the heart of it: the planner cannot skip validation and cannot loop forever, because the code decides what is allowed."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "def _allowed(self, st: _State) -> list[str]:\n    if st.accepted:\n        return [\"finalize\"]\n    if not st.prior_tried:\n        return [\"compute_prior\"]\n    if st.candidate is not None and not st.critiqued:\n        return [\"critique\"]\n    if st.ml_tried:\n        return [\"call_rule\"]\n    if self._llm_available(st):\n        return [\"call_llm\" if st.llm_attempts == 0 else \"retry_llm\", \"call_ml\"]\n    return [\"call_ml\"]\n\nasync def run(self, ctx: PredictionContext) -> AgentResult:\n    st = _State()\n    with span(\"agent.run\", recipe_id=ctx.recipe_id, weight=ctx.weight):\n        for _ in range(MAX_STEPS):                       # MAX_STEPS = 12\n            allowed = self._allowed(st)\n            action = await self.planner.choose(self._summary(st), allowed)\n            if action not in allowed:\n                action = allowed[0]\n            if action == \"finalize\":\n                return self._finalize(st)\n            await self._execute(action, ctx, st)\n        # The step budget is a hard stop; the rule tier cannot fail.\n        await self._execute(\"call_rule\", ctx, st)\n        st.accepted = True\n        return self._finalize(st)",
          "caption": "backend/app/agent/loop.py (v3). Read `_allowed` top to bottom: finish if accepted; compute the prior first; critique any new candidate; if the regressor was already tried, only the rule tier is left; otherwise call or retry the LLM (or jump to the regressor). An illegal planner choice is replaced by the first legal action."
        },
        {
          "type": "p",
          "text": "The LLM call runs under `asyncio.wait_for` with an 8 s default timeout. A timeout or a `ProviderError` records a breaker failure and clears the candidate; success resets the breaker. `MAX_CRITIC_RETRIES = 2`, so up to three model calls per request. The prior is computed first even when the LLM answer will be fine, because the critic needs it and it costs a few milliseconds; computing it up front also makes failover instant."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "def critique(phases, expected_phase_count, prior):\n    issues = []\n    if len(phases) != expected_phase_count:\n        issues.append(Issue(\"phase_count\", f\"expected {expected_phase_count} phases, got {len(phases)}\"))\n    for p in phases:\n        n = p.get(\"phase_number\", \"-\")\n        for key, (lo, hi) in ((\"temperature\", TEMP_RANGE), (\"humidity\", HUM_RANGE),\n                              (\"fan_speed\", FAN_RANGE), (\"duration\", DUR_RANGE)):\n            v = p.get(key)\n            if not isinstance(v, (int, float)) or not lo <= v <= hi:\n                issues.append(Issue(\"range\", f\"phase {n} {key}={v!r} outside {lo}-{hi}\"))\n    if prior and not issues:\n        for p, q in zip(phases, prior):\n            if abs(p[\"temperature\"] - q[\"temperature\"]) > MAX_TEMP_DIVERGENCE_C:   # 25 C\n                issues.append(Issue(\"prior_divergence\",\n                    f\"phase {p['phase_number']} temperature {p['temperature']} vs expected ~{q['temperature']}\"))\n            ratio = p[\"duration\"] / max(q[\"duration\"], 1)\n            if not DURATION_RATIO_BOUNDS[0] <= ratio <= DURATION_RATIO_BOUNDS[1]:  # 0.6 to 1.6\n                issues.append(Issue(\"prior_divergence\",\n                    f\"phase {p['phase_number']} duration {p['duration']} vs expected ~{q['duration']}\"))\n    return issues",
          "caption": "backend/app/agent/critic.py (v3). (The repo uses a placeholder character as the default phase number; changed here.) Three issue kinds: wrong phase count, a value outside its range, a value far from the regressor prior. The prior check runs only when no structural issue exists, which keeps the feedback to the model focused. Thresholds (25 C, 0.6x to 1.6x) are judgement calls and were not tuned."
        },
        {
          "type": "p",
          "text": "**Why a programmatic critic and not an LLM judge.** Checking is often cheaper than producing. A rule critic is free, instant, deterministic, testable, and does not share the generator's blind spots. An LLM judge (Zheng et al., 2023) suits fuzzy criteria like tone; here the criteria are numeric. What the critic cannot do is know the true answer: it catches impossible answers and answers inconsistent with an independent estimate, and if the model and the prior are wrong in the same way it passes. It can also reject a good answer when the prior is poor (a new recipe outside training data); after retries the system falls to the regressor, which is the same prior, so the better LLM answer is lost. Log disagreements for review."
        },
        {
          "type": "p",
          "text": "**Failure taxonomy: which layer catches what.** The simulated provider injects five fault types at stated rates, mutually exclusive per call: timeout 3 percent, malformed JSON 6, schema violation 5 (a fan scale of 20 to 100, or a Fahrenheit temperature), missing phase 3, plausible nonsense 4 (a duration times 0.3 or 2.6), total 21 percent. These rates are an assumption, not measured from a real model."
        },
        {
          "type": "table",
          "head": [
            "Failure",
            "Example",
            "v1.5",
            "v3"
          ],
          "rows": [
            [
              "Transport",
              "timeout, 5xx",
              "rule fallback",
              "retry, then failover"
            ],
            [
              "Syntax",
              "malformed JSON",
              "rule fallback",
              "retry, then failover"
            ],
            [
              "Schema",
              "fan speed 80, temperature in Fahrenheit",
              "clamped to a wrong value",
              "critic range check, retry"
            ],
            [
              "Structure",
              "one phase missing",
              "accepted",
              "critic phase-count check, retry"
            ],
            [
              "Plausible nonsense",
              "duration 2.6x too long",
              "accepted",
              "critic prior check, retry"
            ]
          ],
          "caption": "Only the first two rows were handled in v1.5. The last three are where its gross errors came from."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: why v1.5 had about 5.7 percent gross errors (synthetic)",
          "text": "On the synthetic evaluation with a simulated LLM, v1.5's gross-error rate was 5.7 percent. A back-of-envelope explanation from the fault rates: plausible nonsense always counts as gross (a duration 2.6 times or 0.3 times the right value is more than 50 percent off): 4 percent. About half of the 5 percent schema faults are the Fahrenheit-style temperature error (a 180 C phase becomes 356, clamped to 250, which is 70 C off, more than 30 C): 2.5 percent. Sum 6.5 percent against 5.7 measured, close enough to trust the story; the half of schema faults that are a fan scale error (20 to 100, clamped to 5) cost tolerance but are not gross. Similarly the baseline fallback share is 3 percent timeouts plus 6 percent malformed JSON = 9 percent in theory against 9.9 measured. The simulation behaves as designed."
        },
        {
          "type": "p",
          "text": "**Reliability maths, worked by hand.** Let p be the probability that one LLM attempt is rejected or errors. With the fault profile and a critic that catches every fault, p = 0.03 + 0.06 + 0.05 + 0.03 + 0.04 = 0.21. The agent makes at most k = 3 attempts, assuming attempts fail independently. The first attempt always happens. A second happens only if the first failed (probability p). A third only if the first two failed (p squared). So expected model calls per request are 1 + p + p^2. Probability that all three fail, and the request goes to the regressor, is p^3."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: 1 + p + p^2 with p = 0.21",
          "text": "p^2 = 0.21 x 0.21 = 0.0441. Expected calls = 1 + 0.21 + 0.0441 = 1.2541 (python: 1.2541). All three fail: 0.21^3 = 0.009261, so 0.93 percent; at least one success is 1 - 0.009261 = 99.07 percent. Extra latency per uncached request is (p + p^2) x model latency = 0.2541 x model latency. A fourth attempt would help fewer than 1 percent of requests (p^3), which is why the cap is 2 retries. Measured on the synthetic evaluation with a simulated LLM: 124.8 to 125.6 calls per 100 requests, i.e. 1.248 to 1.256, matching theory to within 0.5 percent. Measured non-LLM answers: 1.3 percent against 0.93 theoretical; the author attributes the gap to the critic occasionally rejecting a legitimate but noisy answer for diverging from the prior, a small false-positive rate worth admitting. Compare self-consistency (ask twice and compare): that doubles calls for every request, while verifier-triggered retries spend about 25 percent extra only on suspect answers."
        },
        {
          "type": "p",
          "text": "**The independence assumption is the weak point.** The formula holds for random sampling noise. It fails for an outage: if the provider is down, every attempt fails and p^k is wrong. That is why the system has a **circuit breaker** and a different-technology fallback (the regressor), not just retries. A timeout still costs the wait on every request; once a provider is clearly down the breaker avoids paying it again. Be precise about claims: three independent 79-percent-success attempts give 99.07 percent LLM success, and a final tier that always answers makes getting an answer approach 100 percent, but availability and correctness are different claims."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "class CircuitBreaker:\n    CLOSED, OPEN, HALF_OPEN = \"closed\", \"open\", \"half_open\"\n\n    def __init__(self, failure_threshold: int = 5, cooldown_s: float = 30.0, clock=time.monotonic):\n        self._threshold, self._cooldown, self._clock = failure_threshold, cooldown_s, clock\n        self._failures = 0\n        self._opened_at: float | None = None\n\n    @property\n    def state(self) -> str:\n        if self._opened_at is None:\n            return self.CLOSED\n        if self._clock() - self._opened_at >= self._cooldown:\n            return self.HALF_OPEN\n        return self.OPEN\n\n    def allow(self) -> bool:\n        return self.state != self.OPEN\n\n    def record_success(self) -> None:\n        self._failures = 0\n        self._opened_at = None\n\n    def record_failure(self) -> None:\n        self._failures += 1\n        if self.state == self.HALF_OPEN or self._failures >= self._threshold:\n            self._opened_at = self._clock()",
          "caption": "backend/app/agent/breaker.py (v3). Notice the injectable clock: the repo's test advances a fake clock past the cooldown and asserts half_open then closed, with no sleeping. It counts consecutive failures per process; several replicas would each open independently, and a shared breaker would need Redis."
        },
        {
          "type": "p",
          "text": "**The prior blend.** After an LLM answer is accepted, the agent averages each number with the regressor prior: `mix = llm * (1 - w) + prior * w`, with `w = 0.5`. If the LLM says 24 minutes and the prior says 20, the answer is 22 (the repo's test asserts exactly that, and that the last trace step is `blend`). It applies only to tier `llm` results. Why averaging helps: independent errors partly cancel."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "def _blend(self, phases: list[dict], prior: list[dict]) -> list[dict]:\n    \"\"\"Model averaging: pull an accepted LLM answer toward the regressor prior.\"\"\"\n    w = self.prior_blend\n    mix = lambda a, b: a * (1 - w) + b * w\n    return [\n        {\"phase_number\": p[\"phase_number\"],\n         \"temperature\": int(round(mix(p[\"temperature\"], q[\"temperature\"]))),\n         \"humidity\": int(round(mix(p[\"humidity\"], q[\"humidity\"]))),\n         \"fan_speed\": int(round(mix(p[\"fan_speed\"], q[\"fan_speed\"]))),\n         \"duration\": max(1, int(round(mix(p[\"duration\"], q[\"duration\"]))))}\n        for p, q in zip(phases, prior)\n    ]",
          "caption": "backend/app/agent/loop.py (v3). Notice the rounding back to integers and the floor of 1 minute on duration. The weight is a setting precisely so real feedback can set it."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: the variance of the blend and the 'optimal' weight",
          "text": "For two estimators X (noisy LLM answer) and Y (regressor) with standard deviations sx and sy and independent errors, the blend Z = (1 - w) X + w Y has Var(Z) = (1-w)^2 sx^2 + w^2 sy^2, minimised at w* = sx^2 / (sx^2 + sy^2). The deep-dive uses temperature MAE as a rough stand-in for the standard deviation: 1.94 C for the agent without blending and 0.23 C for the regressor alone (both synthetic, simulated LLM). Then w* = 1.94^2 / (1.94^2 + 0.23^2) = 3.7636 / (3.7636 + 0.0529) = 0.986 (python: 0.986). At the configured w = 0.5: Var = 0.25 x 3.7636 + 0.25 x 0.0529 = 0.954, sd = 0.977 C, against 0.99 C measured for v3. At w* the sd would be about 0.23 C, i.e. nearly the regressor alone. So 0.5 is a hedge, not an optimum: on this synthetic data the right weight is about 0.99. It is kept at 0.5 because a real model and real data have unknown relative errors, and a heavy weight would hide the LLM entirely. Caveats: MAE is not a standard deviation, the errors are probably positively correlated (both lean on the same history), and the critic already removed the worst LLM answers."
        },
        {
          "type": "callout",
          "tone": "note",
          "title": "The tension to state before you are asked",
          "text": "On the synthetic evaluation with a simulated LLM, the regressor alone matches v3 on in-tolerance share (both 99.1 percent). So within that world the LLM's contribution is unproven. What v3 adds over \"just the regressor\" is the ability to use an LLM on cases with no training data, plus an explanation for the chef, and that is exactly what a real-key run would test. Say it first."
        }
      ]
    },
    {
      "id": "evaluation",
      "title": "10. Evaluation: synthetic data, a simulated LLM, and what the numbers mean",
      "blocks": [
        {
          "type": "p",
          "text": "There was no real labelled data and no live key, so the author built an instrument: synthetic sessions and eval cases generated from the 11 real recipes, a simulated LLM with injected faults, and a harness that runs the old and new pipelines on the same cases. The honest framing is \"this measures how the system behaves under stated assumptions\". Three kinds of validity help you say what it does not show. **Construct validity**: \"within tolerance of an ideal program I defined\" is a proxy for \"a chef would be happy\". **Internal validity**: is the comparison fair (same cases, same model, same seeds). **External validity**: will it hold in real kitchens; not established."
        },
        {
          "type": "p",
          "text": "**The generator.** The noise-free \"right answer\" for a load comes from `ideal_phases`: duration = baseline x ratio^0.67 with up to 8 percent density adjustment, temperature = baseline minus 7 x log2(ratio) capped (a 20 C drop or 10 C rise), fan = baseline + round(1.2 x log2(ratio)), humidity = baseline + 6 x log2(ratio), where ratio = weight / 2.0 kg. A chef's actual session is the ideal plus noise: 70 percent careful (small noise, rated 4 or 5) and 30 percent careless (large noise, a 15 percent chance of a gross mistake like halving or multiplying time by 1.6, rated 3 or lower). Weights are log-normal around 2 kg (clamped 0.3 to 8), pieces about 6 per kg with 30 percent variation. Training sessions use seed 7, evaluation loads seed 1234."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "def ideal_phases(base_phases, weight, pieces):\n    \"\"\"The noise-free 'right answer' for a load, used only for scoring.\"\"\"\n    ratio = max(weight, 0.05) / BASELINE_KG\n    density = pieces / max(weight * PIECES_PER_KG, 0.1)\n    out = []\n    for p in base_phases:\n        duration = p[\"duration\"] * ratio**TIME_EXPONENT * (1 + 0.08 * _clamp(density - 1, -0.5, 0.5))\n        temperature = p[\"temperature\"] - _clamp(7 * math.log2(ratio), -10, 20)\n        fan = p[\"fan_speed\"] + round(1.2 * math.log2(ratio))\n        humidity = p[\"humidity\"] + 6 * math.log2(ratio)\n        out.append({\"phase_number\": p[\"phase_number\"],\n                    \"temperature\": int(round(_clamp(temperature, 50, 250))),\n                    \"humidity\": int(round(_clamp(humidity, 0, 100))),\n                    \"fan_speed\": int(_clamp(fan, 1, 5)),\n                    \"duration\": int(round(_clamp(duration, 1, 480)))})\n    return out",
          "caption": "backend/app/agent/synthetic.py (v3). Notice that the same rule (time to the power 0.67) generates the training data, the evaluation truth and the rule tier. That is the source of the circularity below."
        },
        {
          "type": "p",
          "text": "**Where does 0.67 come from.** Heat conducts into food; the time for the centre to heat scales with L squared over the thermal diffusivity, where L is a characteristic length. For geometrically similar objects of equal density, mass is proportional to L cubed, so L goes as m^(1/3) and time goes as m^(2/3). That is the 0.67 exponent. Limits to say before you are asked: it describes one large item (a roast) where the core limits cooking; for many small pieces in a layer, time is set by each piece's thickness, not total mass, so adding pieces barely lengthens it; surface heat transfer, evaporation (humidity), fan speed and tray layout are outside the formula; and the temperature, fan and humidity adjustments are the author's monotone, plausible assumptions, not measured relationships. Doubling a single large load gives 2^0.67 = 1.59, not 2. The synthetic law is defensible for single-item loads and wrong for multi-piece trays."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "class FaultProfile:\n    malformed_json: float = 0.06\n    schema_violation: float = 0.05   # fan on a 20-100 scale, or temperature in Fahrenheit\n    missing_phase: float = 0.03\n    timeout: float = 0.03\n    plausible_nonsense: float = 0.04  # valid ranges, duration x 0.3 or x 2.6\n\ndef predict_blocking(self, ctx, feedback=None):\n    self.calls += 1\n    if self.latency_ms:\n        time.sleep(max(0.0, self._rng.lognormvariate(math.log(self.latency_ms), 0.25)) / 1000)\n    roll = self._rng.random()\n    f = self.faults\n    # A retry after critic feedback is a fresh sample, like re-prompting a real model.\n    if roll < f.timeout:\n        raise ProviderError(\"timeout\")\n    roll -= f.timeout\n    if roll < f.malformed_json:\n        raise ProviderError(\"malformed_json\")\n    roll -= f.malformed_json\n    phases = self._estimate(ctx)     # inverse-distance weighted history, exponent 0.75 (not 0.67), noise\n    ...  # then schema_violation / missing_phase / plausible_nonsense mutate one phase",
          "caption": "backend/app/agent/providers/local_llm.py (v3), condensed. Notice the single `roll` carved into disjoint intervals, which makes the five faults mutually exclusive and the total exactly 21 percent. The simulated model uses a slightly wrong exponent (0.75 against 0.67), so it is imperfect on purpose, and it trusts whatever history it is given."
        },
        {
          "type": "p",
          "text": "**Is the simulated LLM cheating.** It is labelled simulated everywhere and the same simulated model, with the same seed and fault profile, is given to both v1.5 and v3, so what differs is the system around it. What you do not get from it is any claim about how Gemini or Claude would score. The fault rates are an assumption; the fault sweep multiplies them by 0, 1, 2 and 3 so the result does not rest on one number."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "def score(pred, ideal):\n    \"\"\"Per-case errors against the noise-free ideal program.\"\"\"\n    n = min(len(pred), len(ideal))\n    if n == 0 or len(pred) != len(ideal):\n        return {\"valid_shape\": 0.0}\n    dt = [abs(p[\"temperature\"] - q[\"temperature\"]) for p, q in zip(pred, ideal)]\n    dr = [abs(p[\"duration\"] - q[\"duration\"]) / max(q[\"duration\"], 1) for p, q in zip(pred, ideal)]\n    df = [abs(p[\"fan_speed\"] - q[\"fan_speed\"]) for p, q in zip(pred, ideal)]\n    return {\n        \"valid_shape\": 1.0,\n        \"mae_temp\": sum(dt) / n, \"mape_dur\": sum(dr) / n, \"mae_fan\": sum(df) / n,\n        \"within_tol\": float(max(dt) <= 10 and max(dr) <= 0.15 and max(df) <= 1),\n        \"gross_error\": float(max(dt) > 30 or max(dr) > 0.5),\n    }",
          "caption": "backend/evalkit/pipelines.py (v3), condensed to three of the five error measures. Notice max(), not mean(): one bad phase makes the case fail. And wrong-shape answers are excluded from the error averages but counted in an invalid-shape rate."
        },
        {
          "type": "p",
          "text": "**Metric definitions.** Within tolerance: every phase has temperature error at most 10 C, duration error at most 15 percent and fan error at most 1. Gross error: any phase with temperature off by more than 30 C or duration off by more than 50 percent. MAE is the mean of absolute differences, in the target's own units (\"off by 1 C on average\"); RMSE punishes large errors more; MAPE for duration is the mean of |difference| / ideal (relative, and it blows up near zero, which is why it is used only for durations that span 1 to hundreds of minutes). The within-tolerance headline is easy to explain and tied to a decision, but it has a cliff: 14.9 percent error passes and 15.1 percent fails. Reporting MAE and gross error alongside softens that. Goodhart's law applies: the author defined the tolerance and then optimised against it, and no sensitivity analysis on the thresholds was run."
        },
        {
          "type": "p",
          "text": "**The ablation ladder.** Each row adds one improvement over the previous baseline, run on the same 2,000 held-out loads with the same simulated model."
        },
        {
          "type": "table",
          "head": [
            "Variant (synthetic evaluation, simulated LLM)",
            "Adds",
            "In tolerance"
          ],
          "rows": [
            [
              "v1.5 baseline",
              "(reference)",
              "78.5%"
            ],
            [
              "+ rated history",
              "quality filter and similarity ranking",
              "91.4%"
            ],
            [
              "agent only",
              "critic, retries, failover, with recent history",
              "85.7%"
            ],
            [
              "agent + rated history (no blend)",
              "both",
              "98.2%"
            ],
            [
              "v3",
              "+ prior blend",
              "99.1%"
            ],
            [
              "regressor alone (reference)",
              "no LLM at all",
              "99.1%, temperature MAE 0.227 C (circular)"
            ]
          ],
          "caption": "Claims register A1, A2, A6 to A9. Reading it: the two big levers are history quality (+12.9 points) and the agent (+7.2 points); together +19.7, so they are partly complementary. The blend adds 0.9 points but halves temperature error (1.94 to 0.99 C, synthetic). Interactions mean order matters: this ladder is one path through the combinations."
        },
        {
          "type": "table",
          "head": [
            "Headline (synthetic, simulated LLM)",
            "Baseline v1.5",
            "v3"
          ],
          "rows": [
            [
              "In-tolerance share",
              "78.5%",
              "99.1%"
            ],
            [
              "Gross-error rate",
              "5.7%",
              "0.0%"
            ],
            [
              "Temperature MAE",
              "3.329 C",
              "0.992 C"
            ],
            [
              "Duration MAPE",
              "9.0%",
              "2.0%"
            ],
            [
              "Cold start (unseen recipe, no history)",
              "68.7%",
              "98.3% (regressor 99.3%)"
            ],
            [
              "At 3x injected faults",
              "60.8%",
              "99.2%"
            ]
          ],
          "caption": "Claims register A1 to A5, A10, A11. All 2,000 held-out cases (cold start: 80 per recipe, leave-one-recipe-out). Every row is synthetic and uses a simulated LLM."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: standard error, and two corrections to the deep-dive",
          "text": "For a share p on n cases, SE = sqrt(p(1-p)/n). For p = 0.991, n = 2000: sqrt(0.991 x 0.009 / 2000) = sqrt(4.46e-6) = 0.00211, i.e. 0.21 percentage points; a 95 percent interval is about plus or minus 0.41, roughly 98.6 to 99.4 (a Wilson interval, which I ran, gives 98.58 to 99.43). Now the comparisons. The deep-dive says 78.5 versus 99.1 is \"about 100 standard errors\". That divides the 20.6-point gap by the SE of one share. The right denominator is the SE of the difference of two independent shares: sqrt(0.785 x 0.215 / 2000 + 0.991 x 0.009 / 2000) = 0.94 points, so the gap is about 22 standard errors. Still not noise, but 22, not 100. Likewise 98.2 versus 99.1: SE of the difference = sqrt(0.982 x 0.018 / 2000 + 0.991 x 0.009 / 2000) = 0.365 points, so 0.9 / 0.365 = 2.5 standard errors treated as independent (the deep-dive says \"about two\"). Both systems saw the same cases, so a paired test (McNemar's, which looks only at the cases where they disagree) or a bootstrap is the correct tool. Neither was run. Say \"similar\", and do not build a claim on 98.2 against 99.1."
        },
        {
          "type": "p",
          "text": "**What the numbers do not mean.** The regressor is trained on sessions from the generator and tested on loads from the same generator, so its 99.1 percent and 0.227 C shows only that it learned the rule; it must never be presented as real accuracy. The baseline is the old behaviour (last-5 history, one call, clamp) given the same model, and one disadvantage is real rather than staged: the old code passed a reference weight equal to the target weight, so there was no scaling signal (marked TODO in the old code). Leakage control is different seeds, but note two things I observed. \"Held-out\" means a different seed, not disjoint loads; and the history pool the pipelines draw from is the same 4,000 sessions the regressor trained on, which is legitimate (history is data the system really has) but means the evaluation does not test generalisation to unseen sessions. No hyperparameters were tuned on the test set, but the author admits looking at results while building, so choices like adding the blend were informed by earlier runs on the same generator. Run-to-run: the accuracy evaluation is seeded and reproduces exactly; the load test depends on machine timing, which is why three runs and a range are reported."
        },
        {
          "type": "callout",
          "tone": "note",
          "title": "Offline against online, and the next evidence level",
          "text": "Offline evaluation replays stored cases against a fixed truth (what was done). Online evaluation watches real use: acceptance rate, chef edits, ratings, possibly an A/B arm. Offline is cheap and safe and may not predict online. The order the author lists as next: a real-key run of the same harness (it takes a provider flag and a dataset, so the same code runs), then real chef feedback as ground truth and rating as the quality label."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "$ python3 calc.py            # my checks, python 3, temp dir, no repo, no keys\nN=32 lam=5.9 W=5.42s            (measured median 5.40 s)\nE[S]=154.8ms ceiling=6.46 rps; 5.9/ceiling=0.913\nv3 nocache lam=56.3: W=0.568s, L_service=8.73\nE calls 1.2541   p^3 0.00926    extra latency 0.2541\nSE .991 = 0.211 pp   CI95 +- 0.414   Wilson 98.58 .. 99.43\ndiff 98.2 vs 99.1: SE 0.365 pp, z = 2.47\ndiff 78.5 vs 99.1: SE 0.943 pp, z = 21.9\nblend w* = 0.986\nmass^0.67:  2 -> 1.591   1.2 -> 1.130   0.8 -> 0.861   1.0625 -> 1.041\ntoy time (40 min at 2 kg):  1 kg 25.1 | 2 kg 40.0 | 4 kg 63.6 | 8 kg 101.3   (linear would be 80 and 160 at 4 and 8)\ncost per 1000 requests: baseline $8.70, v3 $1.67   (placeholder prices)",
          "caption": "Real output of the pure-Python checks I ran for this guide; nothing here touches the repo, a key or a model. The toy time-scaling lines use the mass^0.67 rule only to show how far a linear rule over-predicts on big loads: at 8 kg, 160 minutes against 101."
        }
      ]
    },
    {
      "id": "ops-security-delivery",
      "title": "11. Observability, security and delivery",
      "blocks": [
        {
          "type": "p",
          "text": "**Three signals.** Logs are discrete events, metrics are numbers over time, traces are one request's path with timings. Metrics say that something is wrong, traces say where, logs say why. For a request-driven service measure Rate, Errors, Duration (RED); for resources Utilisation, Saturation, Errors (USE). In Prometheus a counter only goes up (use `rate()`), a gauge moves both ways, and a histogram counts observations in fixed buckets so you can estimate percentiles and aggregate across replicas. **Cardinality** is the number of distinct label combinations; each is a separate time series, so labelling latency with the raw URL (`/recipes/1`, `/recipes/2`, and so on) creates unbounded series. v3 labels with the route template."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "agent_steps_total = Counter(\"chefpulse_agent_steps_total\", \"Agent steps executed\", [\"step\", \"ok\"])\nagent_retries_total = Counter(\"chefpulse_agent_retries_total\", \"Critic-triggered re-prompts\")\nagent_failovers_total = Counter(\"chefpulse_agent_failovers_total\", \"Tier failovers\", [\"from_tier\", \"to_tier\"])\ncritic_issues_total = Counter(\"chefpulse_critic_issues_total\", \"Critic issues found\", [\"kind\"])\nbreaker_state = Gauge(\"chefpulse_breaker_open\", \"1 when the provider circuit is open\", [\"provider\"])\ncache_events_total = Counter(\"chefpulse_cache_events_total\", \"Cache lookups\", [\"layer\", \"result\"])\nhttp_request_latency_ms = Histogram(\n    \"chefpulse_http_request_latency_ms\", \"HTTP latency\", [\"method\", \"route\", \"status\"],\n    buckets=[5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000],\n)\n\n@app.middleware(\"http\")\nasync def record_http_metrics(request: Request, call_next):\n    start = time.perf_counter()\n    response = await call_next(request)\n    route = request.scope.get(\"route\")\n    label = getattr(route, \"path\", \"unmatched\")   # template, so /recipes/1 and /recipes/2 share a series\n    http_request_latency_ms.labels(request.method, label, str(response.status_code)).observe(\n        (time.perf_counter() - start) * 1000)\n    return response",
          "caption": "backend/app/agent/telemetry.py and app/main.py (v3), condensed. Notice the `unmatched` fallback: a request that matches no route cannot mint a new series per scanner-generated path."
        },
        {
          "type": "p",
          "text": "**What to alert on for an agent.** Its behaviour changes silently when a provider degrades, and rising retries and fallbacks are the early warning. Start with three alerts, each mapped to a user-visible problem: rule-tier answer rate above a few percent, p95 latency above target, circuit breaker open. Then critic rejections by kind, retries per request and cost per request. The agent also returns a **trace** per request (compute_prior, call_llm, critique rejected, retry_llm, critique, blend), shown in a UI panel with a timing bar per step, and `/api/agent/stats` returns an in-process summary (cache hit rate, tier share, p50/p95/p99). Spans are no-ops until an exporter is configured, and the Grafana dashboard JSON parses but the stack was never run: say \"defined, not running\". Logging hygiene: v1 logged full prompts including history at INFO. Log sizes and ids, never contents or secrets. The token and cost counters estimate tokens at about four characters each when the SDK does not report usage, which is why the dollar series is a placeholder. None of this is an SLO yet; an example would be \"95 percent of prediction requests under 1 s over 30 days\"."
        },
        {
          "type": "p",
          "text": "**Security thinking starts with a threat model.** The central principle is that **LLM output is untrusted input**: parse it, range-check it and verify it before it can influence hardware. The table lists what was done and what is left."
        },
        {
          "type": "table",
          "head": [
            "Boundary",
            "Threat",
            "Mitigation here",
            "Still weak"
          ],
          "rows": [
            [
              "Prediction API",
              "abuse, cost drain",
              "slowapi limit 30/min per IP; optional API key",
              "per-IP shares a NAT; no per-user auth"
            ],
            [
              "Upload endpoint",
              "huge files, forged content type",
              "size cap (413), decode with OpenCV, random filenames, retention sweep",
              "one route builds a temp-file suffix from the upload's name; stem is random, so no traversal, but whitelist the suffix"
            ],
            [
              "LLM output",
              "treated as trusted by the oven",
              "parser, critic, clamps; chef confirms",
              "a plausible wrong answer inside limits"
            ],
            [
              "Secrets",
              "leakage through git",
              "`.env` ignored, committed template removed",
              "old Gemini key and Neon password remain in git history until rotated"
            ],
            [
              "Browser access",
              "cross-site requests",
              "explicit CORS origins, credentials off",
              "CORS is not authentication"
            ]
          ],
          "caption": "Source: the deep-dive's threat table, with the 'still weak' column made explicit. Rotation, not deletion, is the remedy for a leaked key."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "async def require_api_key(x_api_key: str | None = Header(default=None)) -> None:\n    keys = [k.strip() for k in settings.API_KEYS.split(\",\") if k.strip()]\n    if not keys:\n        return\n    # compare_digest avoids leaking key prefixes through response timing\n    if not x_api_key or not any(hmac.compare_digest(x_api_key, k) for k in keys):\n        raise HTTPException(status_code=401, detail=\"Missing or invalid API key\")",
          "caption": "backend/app/core/auth.py (v3). Notice the open default: with no keys configured, auth is off. That suits local development and is a deployment risk, so a production profile should fail closed."
        },
        {
          "type": "p",
          "text": "Why `hmac.compare_digest`: a normal string comparison stops at the first differing character, so response time can leak how many leading characters matched; the constant-time comparison matters where an attacker can send many guesses and measure. CORS in one paragraph: browsers enforce the same-origin policy, and CORS headers let a server opt in to cross-origin reads. It protects browser users and does nothing against curl, so it is not authentication. v1 combined a wildcard origin with credentials, which browsers refuse or which some setups turn into reflecting any origin, which is unsafe; v3 lists explicit origins. Prompt injection barely applies because the prompt holds only numbers and ids from the database; if chef comments were ever added they would be untrusted data to delimit, and every output would still be validated."
        },
        {
          "type": "p",
          "text": "**Delivery.** Configuration comes from environment variables with safe defaults (provider, timeouts, pool sizes, cache, blend weight, CORS origins), the app keeps no per-user state beyond a cache, and Redis lets replicas share work. CI runs the tests with a 70 percent coverage floor and a short evaluation, but it has never run on GitHub. The type-check step was left out because the existing `tsconfig.app.json` is incompatible with the installed TypeScript; the author preferred an honest gap to a failing or fake check. Startup creates tables, configures tracing, attaches Redis if `REDIS_URL` is set, and loads or trains the regressor in a worker thread so the first request does not pay training time (about 2 s; an early load test showed a 2.7 s p95 spike without it). The model is stored at `backend/data/ml_model.joblib`, gitignored. Docs such as `RESULTS.md` and the deep-dive are generated from results so claims cannot drift from code. Rollout plan: behind a flag, shadow mode first (run v3 beside the old path and compare), then a small share of traffic watching fallback rate, retries and chef acceptance; rollback is a config change because provider and blend are environment variables."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Test an agent without a model: scripted fakes",
          "text": "The repo's approach to testing LLM-dependent code matches the usual practice: a scripted provider returns or raises whatever the test says, so every path is deterministic, and assertions are on properties rather than exact text. Tests include retry with feedback then accept (a fan speed of 80 is rejected, the second answer accepted, confidence downgraded one step), plausible nonsense caught by the prior (a duration of 60 against about 22 expected falls to the regressor tier), failover after three timeouts, the rule tier when even the regressor output is invalid, and an LLM planner that tries to jump to `finalize` and is ignored. 59 tests, 72.8 percent line coverage (1,451 of 1,993 statements), measured; line coverage, not branch coverage, and it includes evaluation code."
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "What was never run",
          "text": "State these plainly. Real Gemini and Claude providers were tested with fakes only; no real-key evaluation exists. Redis was tested only through `fakeredis`. The Grafana and Prometheus stack and the Docker files were never run; the app ran locally under uvicorn and was exercised with real requests. CI has never run on GitHub. The UI builds with Vite but was not opened in a browser by the author at that time, and TypeScript type checking is broken. YOLO counting accuracy and the README's \"50 to 100 ms\" figure are unmeasured (a benchmark script exists and was not run). The `GEMINI_MODEL_NAME` setting naming a Pro model is never read: the code uses the Flash model named by `GEMINI_CAMERA_MODEL` (`models/gemini-2.5-flash`)."
        }
      ]
    },
    {
      "id": "telling-the-story",
      "title": "12. How to tell the story",
      "blocks": [
        {
          "type": "p",
          "text": "You are not defending a product that shipped with measured accuracy. You are defending an engineering approach: a model wrapped in verification, honest measurement, and two bugs found by running the system. That story is strong precisely because the limits are stated first. Keep three rules. Every accuracy or load number is attached to its label in the same sentence. \"We\" for the team's work, \"I\" only for what the deep-dive says the author did (found the deadlock, wrote the failing tests, built the evaluation harness, corrected the old docs). Never state a production figure you cannot source."
        },
        {
          "type": "p",
          "text": "**The 60-second version (speak it, do not read it).** \"At UnternehmerTUM, working on Marmon Holdings' combi-oven business, we added AI to their platform. A combi oven runs multi-phase cooking programs, and the right program changes with the load. The system predicts the program for a given weight and piece count from the manufacturer recipe and well-rated past cooks. A language model proposes it, a rule-based critic checks it against a gradient-boosted regressor and re-prompts if it is implausible, and if the model fails we fall back to the regressor and then to a rule. I also built a benchmark. On a synthetic evaluation with a simulated LLM, the share of predictions within tolerance went from 78.5 percent to 99.1 percent. That is behaviour under stated assumptions, not real-kitchen accuracy, and the real-model run is the next step.\""
        },
        {
          "type": "p",
          "text": "**The 2-minute version adds three things.** The two bugs: a Fahrenheit-versus-Celsius guess that read 130 to 145 C recipes as above the oven's limit (found by a failing loader test, then a live run that predicted 247 C for a dish seeded at 248 F), and a pool deadlock found with a stack dump and fixed by never holding a connection across an await. The performance story: on a synthetic load test with a simulated 150 ms model, three runs gave 29.6x, 24.9x and 23.7x throughput against the old blocking handler, of which the threading change alone was about ten times and the cache and coalescing the rest, depending on an assumed traffic mix. And the honest limit: the regressor alone matches v3 on the synthetic data, so the model's contribution is unproven until a real-key run."
        },
        {
          "type": "table",
          "head": [
            "Say this",
            "With this label, same sentence",
            "Do not say"
          ],
          "rows": [
            [
              "78.5% to 99.1% in tolerance",
              "on a synthetic evaluation with a simulated LLM, 2,000 held-out cases",
              "'our accuracy is 99%'"
            ],
            [
              "Gross errors 5.7% to 0%",
              "synthetic, simulated LLM",
              "'we eliminated bad predictions'"
            ],
            [
              "About 24x to 30x throughput",
              "synthetic load test, simulated 150 ms model, three runs, closed-loop",
              "'30x faster in production'"
            ],
            [
              "About 81% fewer model calls",
              "measured call counts under an assumed Zipf traffic mix",
              "'saved 81% of cost'"
            ],
            [
              "Temperature error 1.94 to 0.99 C from the blend",
              "synthetic evaluation, simulated LLM",
              "'the blend improved accuracy by half'"
            ],
            [
              "1 + p + p^2 = 1.254 calls, measured 1.248 to 1.256",
              "with the assumed 21% fault rates, simulated",
              "'real models fail 21% of the time'"
            ],
            [
              "59 tests, 72.8% line coverage",
              "measured by pytest and coverage",
              "'fully tested'"
            ]
          ],
          "caption": "The number discipline. Left: the claim. Middle: the label that must travel with it. Right: the over-claim to avoid."
        },
        {
          "type": "p",
          "text": "**Confidentiality.** The client is a named industrial group. Safe to discuss: the architecture, the techniques (generate then verify, fallback tiers, single flight, circuit breaker), the two bugs in general terms, the engineering practices, and your labelled synthetic results. Treat as client-internal unless cleared: real recipes and their parameters (the 11 manufacturer recipes and their temperatures and times), customer or kitchen names, production traffic and any real accuracy or cost figure, API keys and infrastructure details, and the internal repo name. The recipe codes and example dishes in this guide come from your own deep-dive; when speaking, say \"a braised dish\" unless you have confirmed the name is fine to use. Deflection that works: \"I can describe the technique and the synthetic benchmark; the client's real data is theirs to share.\" [confirm: whether the client or UnternehmerTUM allows naming Marmon Holdings, the product name or the recipes in interviews, and what your contract says about the code and data]."
        },
        {
          "type": "p",
          "text": "**Facts about you that are not in the sources.** Do not guess them. Fill each from memory or records before the interview."
        },
        {
          "type": "list",
          "items": [
            "Your exact role and title at UnternehmerTUM, and who you reported to. [confirm: title, and whether you were an employee, working student or contractor]",
            "Start and end dates and how long the project ran. [confirm: dates]",
            "Team size and who did what, including whether anyone owned the frontend, data, or the Gemini integration. [confirm: team size and your ownership split]",
            "What the client saw in production: whether v1.5 shipped, whether v3 reached any user, which model ran, and any real metric. [confirm: what was deployed and what was demonstrated]",
            "Whether the deep-dive's 'I' statements (the deadlock, the Fahrenheit bug, the load tests, the evaluation harness) are all yours or shared with a teammate. [confirm: attribution for each]",
            "Whether a real Gemini key was ever used against real or client data. The deep-dive says the real-key run is pending. [confirm: what real-key testing happened, if any]",
            "The core-probe and safety claims: you said the probe, not the predicted time, decides doneness; confirm that matches the client's product. [confirm: how the oven decides doneness]"
          ]
        },
        {
          "type": "p",
          "text": "**Hard follow-ups and honest answers.** The pattern for each is: concede the true part first, then say what you did and what you would do. These are challenges as an interviewer might frame them, with answers that stay inside the evidence."
        },
        {
          "type": "table",
          "head": [
            "Challenge",
            "Honest answer (keep it short, spoken)"
          ],
          "rows": [
            [
              "It is only synthetic data",
              "Correct. There was no labelled data and no live key. The benchmark shows system behaviour under stated assumptions and is reproducible with one command. The next evidence levels are a real-model run, then real chef feedback."
            ],
            [
              "Your regressor alone scores the same",
              "On the synthetic data, yes, and that is circular because it learned the rule that generated the data. What the LLM adds is coverage of recipes with no training data and explanations. That is unproven until a real-key run, and I would say so first."
            ],
            [
              "Is it really an agent",
              "It is a bounded loop with tools, a critic and failover. The default planner is rule-based. I call it a supervised agent loop. An LLM planner exists, unmeasured."
            ],
            [
              "Why 0.5 for the blend",
              "It is a hedge. A back-of-envelope inverse-variance calculation on the synthetic errors gives about 0.99 on the regressor, but MAE is not a standard deviation and errors are correlated. The weight is a setting so real feedback can set it."
            ],
            [
              "How did you pick the critic thresholds",
              "25 C and 0.6x to 1.6x are judgement calls wide enough to allow legitimate disagreement and tight enough to catch a 2.6x duration. Not tuned. I would pick them from the error distribution on real data."
            ],
            [
              "Is YOLO accurate on your foods",
              "I did not measure it. The weights are COCO-trained and COCO has no muffin, chicken or meat class, so I expect undercounting for those, and overcounting where bowls or cups appear. Fine-tuning on real tray photos is the next step."
            ],
            [
              "Did you use embeddings or cosine similarity",
              "No. Older docs said so and were wrong; I corrected them. I rank by a relative weight and piece-count distance because cosine ignores magnitude and load size is the signal."
            ],
            [
              "Is the 99% real",
              "It is 99.1 percent within tolerance on a synthetic evaluation with a simulated LLM, with a standard error of about 0.2 points. It says nothing about a real model."
            ],
            [
              "Why trust the load-test speedup",
              "Three runs, 29.6x, 24.9x, 23.7x, simulated 150 ms model, closed loop, so a range, with Little's law checked against the baseline. Threading alone was about ten times; the cache part depends on an assumed traffic mix."
            ],
            [
              "Did you deploy it",
              "Not to a server. I ran it locally and exercised it with real requests; the Docker, Prometheus and Grafana files exist and were not run. [confirm: what the client deployed]"
            ]
          ],
          "caption": "Answers match the claims register and the deep-dive's trap questions, with the corrections from this guide applied (standard errors, the over-counting classes)."
        },
        {
          "type": "p",
          "text": "**What I would do differently** (the list is also a strong closing answer). Run the real-model evaluation first, to learn whether the LLM tier adds anything over the regressor. Add an explicit unit column instead of guessing units. Collect real chef ratings, since history selection and the critic thresholds depend on them. Fine-tune the detector on real tray photos and count only the classes that match the classified food. Use `response_schema` or equivalent structured output and move to the current Google SDK. Fix the leader-cancellation edge in single flight. Run an open-loop load test and the observability stack for real. Add a paired test or bootstrap for the small ablation differences."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Pre-interview checklist",
          "text": "One: say the label out loud with every number, practise until it is automatic. Two: fill every `[confirm: ...]` above from your own records. Three: be able to draw the v3 diagram from memory in 60 seconds and walk one request through it, including the trace for a request with one retry. Four: reproduce Little's law (32 / 5.9 = 5.4 s), 1 + p + p^2 = 1.254 and SE = 0.21 points on paper. Five: re-run `make eval` and `make loadtest` if you can, so \"reproducible with one command\" is something you did last week. Six: decide in advance what you will not say about the client. Seven: read the repo's tests for the two bugs and the deadlock so you can describe them without notes."
        },
        {
          "type": "callout",
          "tone": "note",
          "title": "If you only remember five things",
          "text": "1. A model proposes, independent code verifies, a human confirms; the clamp is the last line, not the only one. 2. Every number is synthetic and simulated, and the label travels with it, every time. 3. The two best stories are things found by running the system: a Fahrenheit guess and a connection held across an await. 4. Little's law (32 / 5.9 = 5.4 s) and 1 + p + p^2 = 1.254 are checks you can do on paper, and they matched the measurements. 5. Say the limits first: the regressor ties v3 on synthetic data, YOLO is unmeasured on real foods, the real-key run is pending."
        }
      ]
    }
  ],
  "sources": [
    {
      "title": "Ultralytics YOLOv8 model page",
      "url": "https://docs.ultralytics.com/models/yolov8/",
      "note": "Opened. YOLOv8n: 3.2M parameters, 8.7B FLOPs, 37.3 mAP (50-95) on COCO val at 640 px; describes an anchor-free split head."
    },
    {
      "title": "Ultralytics predict mode and default.yaml",
      "url": "https://docs.ultralytics.com/modes/predict/",
      "note": "Opened, plus the raw default.yaml: conf default 0.25 for predict; NMS iou default 0.5 for predict and 0.7 for val (from the config comments)."
    },
    {
      "title": "Ultralytics COCO dataset page",
      "url": "https://docs.ultralytics.com/datasets/detect/coco/",
      "note": "Opened. 80 classes, 118,287 training images; no muffin, chicken or meat; cake, donut, bowl, cup, bottle present."
    },
    {
      "title": "You Only Look Once: Unified, Real-Time Object Detection (Redmon et al.)",
      "url": "https://arxiv.org/abs/1506.02640",
      "note": "Opened the abstract page. Detection as a single regression from image to boxes and class probabilities in one pass."
    },
    {
      "title": "The Curious Case of Neural Text Degeneration (Holtzman et al., ICLR 2020)",
      "url": "https://arxiv.org/abs/1904.09751",
      "note": "Opened the abstract page. Nucleus (top-p) sampling truncates the unreliable tail of the distribution."
    },
    {
      "title": "Gemini API: structured output",
      "url": "https://ai.google.dev/gemini-api/docs/structured-output",
      "note": "Opened via redirect. A schema guarantees syntactically valid, structure-following JSON, not semantic correctness; some constraints are stripped; validate in your code."
    },
    {
      "title": "Gemini API: thinking",
      "url": "https://ai.google.dev/gemini-api/docs/thinking",
      "note": "Opened via redirect. max_output_tokens includes thought tokens; it did not cover Gemini 2.5 Flash defaults, so that part is unverified."
    },
    {
      "title": "Migrate to the Google GenAI SDK",
      "url": "https://ai.google.dev/gemini-api/docs/migrate",
      "note": "Appeared in search results only; I did not open it. Used with the PyPI listing result to flag google-generativeai as deprecated. Verify before quoting."
    },
    {
      "title": "Little's law (reference article)",
      "url": "https://en.wikipedia.org/wiki/Little%27s_law",
      "note": "Opened. L = lambda x W, independent of arrival and service distributions; cites Little, Operations Research 9(3), 1961."
    },
    {
      "title": "scikit-learn GradientBoostingRegressor",
      "url": "https://scikit-learn.org/stable/modules/generated/sklearn.ensemble.GradientBoostingRegressor.html",
      "note": "Opened. Defaults n_estimators=100, max_depth=3, learning_rate=0.1, squared_error; single-output."
    },
    {
      "title": "Python asyncio event loop: run_in_executor and the default executor",
      "url": "https://docs.python.org/3/library/asyncio-eventloop.html#asyncio.loop.run_in_executor",
      "note": "Opened. Default executor is a lazily created ThreadPoolExecutor; a saturated default pool can delay other users. The worker-count formula was not on this page."
    },
    {
      "title": "Building effective agents (Anthropic)",
      "url": "https://www.anthropic.com/engineering/building-effective-agents",
      "note": "Opened. Workflows versus agents, the evaluator-optimizer workflow, and the advice to use the simplest solution that works."
    },
    {
      "title": "Prometheus: histograms and summaries",
      "url": "https://prometheus.io/docs/practices/histograms/",
      "note": "Opened. histogram_quantile interpolates within a bucket; error is limited by bucket width; histograms aggregate, summaries do not."
    },
    {
      "title": "Circuit Breaker (Martin Fowler)",
      "url": "https://martinfowler.com/bliki/CircuitBreaker.html",
      "note": "Opened. Closed, open and half-open states with a trial call."
    },
    {
      "title": "Mars Climate Orbiter",
      "url": "https://en.wikipedia.org/wiki/Mars_Climate_Orbiter",
      "note": "Opened (first 100,000 characters). Pound-force seconds against newton-seconds, factor 4.45, loss on 23 September 1999."
    },
    {
      "title": "ChefPulse deep-dive and claims register (your own, repo-generated)",
      "note": "The canon for what the system does and what the numbers are: tasks/chefpulse-claims-register.md and the generated interview deep-dive. All accuracy and load numbers are synthetic, simulated-LLM figures."
    }
  ]
}
