import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'interview-chefpulse',
  number: 80,
  title: 'ChefPulse (UnternehmerTUM): architecture, then interview questions',
  tier: 'Interview',
  emoji: '🍳',
  blurb: 'The combi-oven AI job: read the architecture end to end first (stack, request flow, files, trade-offs, code), then drill every question, follow-up and follow-up on the follow-up.',
  chains: [
    {
      id: 'icp-explain-project',
      title: 'Explain it end to end: the ChefPulse system, one request at a time',
      level: 'core',
      setup: 'The classic opener of a technical loop: walk me through the project. The interviewer then traces one request with you, asks where state lives and what survives a crash, and ends by asking you to draw it and name the weakest part.',
      steps: [
        {
          id: 'icp-explain-project-1',
          kind: 'open',
          interviewer: 'Explain the project to me end to end: what it does, the components, and how a request flows through it.',
          modelAnswer: `ChefPulse predicts the cooking program for a commercial combi oven: phases of temperature, humidity, fan speed and time. A chef picks a recipe and a load, or photographs the tray, and reviews the suggestion.\n\nThe backend is FastAPI with a database of recipes, past sessions, predictions and chef ratings, plus a prediction agent: a gradient-boosted regressor, Gemini 2.5 Flash, a programmatic critic and a rule tier. A request goes like this. The route loads the recipe and releases its database connection. The orchestrator checks the cache and shares work with identical requests in flight, then selects rated history and builds a context. The agent computes the regressor prior, calls the LLM, the critic checks it, and it retries or fails over. The orchestrator clamps every value, saves it and returns the program with a trace.\n\nThe accuracy and load numbers I quote come from a synthetic benchmark with a simulated LLM.`,
          keyPoints: [
            'Purpose and user: chef picks a recipe and load, reviews the suggested program; probe decides doneness',
            'Components: React/Vite UI, FastAPI, DB, orchestrator, agent (regressor prior, Gemini 2.5 Flash, critic, rule tier), camera path',
            'Main flow: route, cache, single flight, history, context, agent, critic, blend, clamp, save',
            'Failure story: retries, tiered failover, circuit breaker; state the synthetic label once',
            '[confirm: how the client platform called the endpoint and what the UI looked like there]',
          ],
          extra: 'Endpoints worth naming: the prediction route (POST /api/predictions/), the camera route, /api/agent/stats for live counters and /api/agent/results for the committed evaluation output behind the insights page. The v3 modules are the orchestrator, agent loop, critic, breaker, providers (llm, ml, rule), cache agent and single-flight, and an evalkit package with the synthetic generator, pipelines, run_eval and loadtest.',
          pushbacks: [
            { challenge: 'That is a lot of machinery for predicting a number. Where is the actual intelligence?', answer: 'The honest answer is that most of the machinery is there to make a model\'s output safe to use, not to be clever. The learning is in the regressor and in what history the model sees. On the synthetic benchmark with the simulated LLM the regressor alone is as good as the whole system, and I say that. The LLM is meant for recipes with no history, which is unproven until a real-key run.' },
          ],
          code: {
            lang: 'text',
            caption: 'The request path in one view (names from the ChefPulse deep dive)',
            source: `POST /api/predictions/
  route        load recipe, db.rollback() to release the connection
  orchestrator cache L1 (in-process) -> L2 (Redis, optional)
               single flight: identical in-flight requests share one compute
               history in a worker thread: pool of 50, rated >= 4, closest 5
               build PredictionContext
  agent        prior (regressor) -> LLM (8 s timeout) -> critic
               rejected: retry with issues (max 2) -> regressor -> rule tier
               accepted LLM answer: blend with prior (weight 0.5)
  orchestrator clamp to oven limits, save Prediction, cache llm/ml tiers only
  response     program + tier + retries + issues + trace`,
          },
        },
        {
          id: 'icp-explain-project-2',
          kind: 'open',
          bridge: 'Next: trace one specific request for me, a 4 kilogram load on a recipe where the LLM times out once.',
          interviewer: 'Trace one specific request: the LLM times out once and then answers. What happens, step by step, and what does the chef get back?',
          modelAnswer: `The route loads the recipe and releases the database connection. The orchestrator misses both cache layers and registers as the leader for that key. It loads history in a worker thread, builds the context, and the agent computes the regressor prior first, which takes milliseconds.\n\nThe first LLM call times out after eight seconds, which counts as a failure for the breaker. A retry is a legal action, so it calls again and the model answers. The critic checks phase count, ranges and divergence from the prior and accepts. The answer is blended with the prior, the confidence drops a level because there was a failure, and the orchestrator clamps and saves it.\n\nThe chef gets the program, the tier, the retry count and a trace with step timings. The next request for the same load within ten minutes comes from the cache.`,
          keyPoints: [
            'Order: route, cache miss, single-flight leader, history, context, prior first, LLM call',
            'Timeout counts as a breaker failure; retry is a legal action; critic then decides',
            'Accepted answer: blend with prior, confidence lowered one level, clamp, save',
            'Response carries tier, retries, issues, trace; cache holds it for ten minutes',
            'Worst case wait is about 24 s by arithmetic (3 x 8 s), derived not measured',
          ],
          extra: 'A trace for this request reads: compute prior, call LLM (failed), retry LLM, critique (accepted), blend. If the critic had rejected it, the trace would add critique (rejected) and another retry; after two retries the next legal action is the regressor, then the rule tier. The metrics counters for retries, failovers and step latency increment as each step happens.',
          pushbacks: [
            { challenge: 'Why compute the prior first? You are spending work before you know you need it.', answer: 'Because it is cheap, a few milliseconds, and it is needed for two things: the critic needs an independent reference to judge the LLM, and failover is instant if the LLM never answers. The cost of computing it unnecessarily is tiny compared with one wasted model call.' },
          ],
          code: {
            lang: 'text',
            caption: 'Trace of the request above (step names as in the agent trace; illustrative timings omitted)',
            source: `1  compute_prior     regressor prior for each phase
2  call_llm          timeout after 8 s  -> breaker.record_failure()
3  retry_llm         prompt now carries the retry context
4  critique          phase count ok, ranges ok, within 25 C and 0.6-1.6x of prior -> accepted
5  blend             0.5 * LLM + 0.5 * prior, confidence one step lower
then clamp -> save Prediction -> cache (tier llm) -> return with trace`,
          },
        },
        {
          id: 'icp-explain-project-3',
          kind: 'open',
          bridge: 'Staying with that: where does state live, and what happens if the process crashes mid-request?',
          interviewer: 'Where does state live? What is in memory, what is durable, and what happens on a crash or a retry?',
          modelAnswer: `Durable state is the database: recipes seeded from the manufacturer files, cooking sessions, predictions and chef ratings. The trained regressor is a file on disk, loaded at startup. Redis is an optional shared cache that holds only what I can recompute.\n\nIn memory, per process: the first-layer cache, the in-flight map, the circuit breaker and the stats behind the insights page. If the process dies mid-request, that request is lost and the client retries. Nothing is half-written, because the prediction is saved only after the result exists, and the cache and breaker start empty, which is safe.\n\nWith several replicas those in-memory parts are per replica, and I have not run a crash drill.`,
          keyPoints: [
            'Durable: DB (recipes, sessions, predictions, ratings) and the regressor file ml_model.joblib',
            'Redis: optional shared cache, recomputable',
            'Per process: L1 cache, in-flight map, breaker, stats',
            'Prediction saved after compute; a crash loses only the in-flight request',
            'No crash drill run; replicas do not share breaker or in-flight state',
          ],
          extra: 'The regressor is loaded or trained in a worker thread at startup (about two seconds to train) so the first request does not pay for it. Cache entries have a ten minute TTL and are not invalidated when a new rating arrives. Start-up also creates tables and configures tracing; the app attaches Redis with quarter-second socket timeouts only if a URL is set.',
          pushbacks: [
            { challenge: 'You say nothing needs recovery, but a lost request is a lost request. What does the chef see?', answer: 'The chef sees an error or a timeout and presses the button again; the program is a suggestion and nothing is dispatched to the oven by this path. For a suggestion service I think that is the right level of durability. If predictions were used for automatic starts I would add idempotency keys and a queue, and I would not use this design.' },
          ],
        },
        {
          id: 'icp-explain-project-4',
          kind: 'mcq',
          bridge: 'Quick check on ownership of the stages.',
          interviewer: 'Which component enforces the oven limits as the very last step, even if the critic has a bug?',
          options: [
            { text: 'The circuit breaker', why: 'The breaker only decides whether to call the LLM provider; it knows nothing about values.' },
            { text: 'The single-flight map', why: 'It shares in-flight computations; it does not validate output.' },
            { text: 'The orchestrator\'s clamp, applied after the agent returns', why: 'Correct. The clamp runs after the agent as a last line of defence, so a critic bug cannot send an out-of-range value on.' },
            { text: 'The Redis cache', why: 'The cache stores answers; it does not check them.' },
          ],
          answerIndex: 2,
        },
        {
          id: 'icp-explain-project-5',
          kind: 'open',
          bridge: 'Trap: draw the architecture on the whiteboard and tell me the weakest part.',
          interviewer: 'Draw the architecture and tell me the weakest part, what you would change and how it scales.',
          modelAnswer: `On the left the chef's UI, then the FastAPI route, then the orchestrator with the cache and single flight, then the agent with regressor, LLM, critic and rule tier, the database below and Redis on the side.\n\nThe weakest part is the evidence. Every accuracy and load number is from a synthetic benchmark with a simulated model, and the LLM tier's value over the regressor is unproven. Technically: per-process state, no total request deadline so the worst case is about 24 seconds, a breaker that admits every caller when half-open, untuned critic thresholds, and observability I defined but did not run.\n\nFirst I would run the real-key evaluation and add a deadline. To scale, add replicas with Redis shared; the provider's latency and rate limits would be the limit.`,
          keyPoints: [
            'Draw: UI, route, orchestrator (cache, single flight), agent (prior, LLM, critic, rule), DB, Redis',
            'Weakest: unproven evidence (synthetic, simulated); then deadline, half-open gap, untuned thresholds, unrun observability',
            'First changes: real-key evaluation, total request deadline, fix half-open probe',
            'Scale: replicas plus Redis; per-process state and provider limits are the limits',
          ],
          pushbacks: [
            { challenge: "You listed a dozen weaknesses. Why should I trust anything you built?", answer: "Trust the parts that have tests: failover, retries, the deadlock fix and the unit and duration fixes each have a test that failed first, and the benchmark regenerates with one command. Do not trust any real-world accuracy claim from me, because there is none yet. That split is the answer." },
          ],
          extra: 'Name the limits in the order of risk to the chef: output quality (unproven on real data), latency worst case, then operations (alerts not run). A sentence that always works: "everything I can show is a mechanism, the next step is evidence".',
          code: {
            lang: 'text',
            caption: 'Whiteboard version of the architecture (names from the deep dive)',
            source: `chef UI (React, Vite)  --POST /api/predictions/-->  FastAPI route
   |                                                     |
   | trace panel <-- program, tier, retries, trace       v
   |                                            orchestrator
   |                                   cache L1 -> Redis L2, single flight
   |                                                     |
   |                                                     v
   |                              agent: prior(ml) -> LLM -> critic -> retry
   |                                         -> ml tier -> rule tier -> blend
   |                                                     |
   +-- camera: Gemini (food) + YOLOv8n (count)           v
                                            clamp -> DB (Prediction) -> response`,
          },
        },
      ],
      takeaway: 'Purpose, components, one traced request, where state lives, then the weakest part named by you; label every number synthetic.',
    },
    {
      id: 'icp-pitch',
      title: 'The 30-second pitch and what is actually in production',
      level: 'warmup',
      setup: 'A hiring manager opens with your most recent job. They will take your first sentence and keep asking until they find the edge of what you can honestly claim.',
      steps: [
        {
          id: 'icp-pitch-1',
          kind: 'open',
          interviewer: 'Tell me about your UnternehmerTUM work in about thirty seconds.',
          modelAnswer: `At UnternehmerTUM's Digital Product School we worked on AI for a commercial combi-oven business. The product predicts a cooking program for a load: phases, each with temperature, humidity, fan speed and time.\n\nThe first version was one prompt to Gemini, a clamp and an in-memory cache. I re-architected it into a small agent loop: a gradient-boosted regressor gives a prior, the LLM proposes a program, a programmatic critic checks it against the prior, and it retries, then fails over to the regressor and finally to a rule tier, behind a circuit breaker.\n\nOn a synthetic benchmark with a simulated LLM, gross errors went from 5.7 percent to zero. I want to be clear that those are not real-kitchen numbers.`,
          keyPoints: [
            'What: cooking-program prediction for a combi oven; stack: FastAPI, Gemini, scikit-learn regressor, Redis',
            'The interesting part: verify-and-fail-over loop around an unreliable model',
            'One number only, with its synthetic and simulated label in the same sentence',
            'Stop at about 30 seconds; every other answer in this chain is a superset',
            '[confirm: your exact title, dates and team size; the resume says Software Engineer, Sept to Nov 2025]',
          ],
          extra: "Interviewers usually score the first answer on structure: what, how, one proof point, one limit. The stack facts to have ready are FastAPI and SQLAlchemy on Python 3.12, Gemini 2.5 Flash for prediction and food naming, YOLOv8n for counting, a scikit-learn gradient-boosting regressor, and an optional Redis layer. The resume title is Software Engineer and the dates are Sept to Nov 2025; the sources do not show team size or what shipped to the client.",
        },
        {
          id: 'icp-pitch-2',
          kind: 'open',
          bridge: 'Right, you said "we". Which parts did you personally build?',
          interviewer: 'Which parts did you personally build, and which parts did the team or the client own?',
          modelAnswer: `The parts I can point at in the repository are the prediction pipeline, the agent loop with the critic and the circuit breaker, the evaluation harness, the load test and the bug fixes. The wider platform around it and the oven side I did not build, and I do not claim them.\n\nFor each claim I can show a script that regenerates the number or a test that proves the behaviour.`,
          keyPoints: [
            'Use "I" only for things the source repo shows you built; "we" for team work',
            'Offer evidence: a script or test behind every claim',
            '[confirm: scope: who wrote the first version, team size, who owned the platform and oven integration, who reviewed your code, your title; the resume says "built end to end" and "re-architected", so settle which is true]',
            'Never imply you owned the client platform or the oven firmware',
          ],
          pushbacks: [
            { challenge: "That sounds like you are claiming the whole system. A re-architecture is a team effort.", answer: "Right, which is why I split the claim. The prediction service is the part I will own; the platform it plugs into is not. If you want a specific piece, I will tell you whether I wrote it, reviewed it or only used it, and show the test or script behind it." },
            { challenge: "Your resume says you built the predictor end to end, and here you say re-architected. Who owned what?", answer: "Both describe the predictor. There was a first version, and my work was re-architecting it: the agent loop, the critic, the cache, the fixes, the benchmark. If the resume reads as building everything from scratch, that overstates it and I would reword it to say re-architected." },
          ],
        },
        {
          id: 'icp-pitch-3',
          kind: 'open',
          bridge: 'Different angle: is it in production? Who is using it?',
          interviewer: 'Is it in production today, and who uses it?',
          modelAnswer: `I cannot claim a deployed server. I ran the app locally with uvicorn and exercised it with real requests, and the Docker, Prometheus and Grafana files exist but I did not run that stack. Everything I quote about accuracy and speed comes from my own synthetic benchmark and an in-process load test with a simulated model.\n\nHow the prediction endpoint is used inside the client's platform is something I would describe carefully, because I do not have production figures and I will not make any up. What I can defend is the architecture, the tests and the benchmark method.`,
          keyPoints: [
            'Ran locally; infra files defined, not run; no production claims',
            'Client integration: describe only what you saw; no invented usage figures',
            '[confirm: whether a pilot or demo reached chefs, and what feedback came back]',
          ],
          extra: "The deep dive's own trap answer is: not to a server; the Docker, Prometheus and Grafana files exist but were not run; the app was run locally with uvicorn and exercised with real requests. Do not add a pilot, user count or kitchen name unless you can confirm it. [confirm: whether any chef or client team used a build of it, and what they said].",
          pushbacks: [
            { challenge: "So it is a prototype, not a product.", answer: "For my part of it, yes: I can defend the architecture, the tests and the benchmark method, but I cannot show production traffic. How the client's platform used the endpoint is not something I will guess at. What I can say is what I would need to close the gap: a real-key evaluation, real chef feedback and a shadow-mode rollout." },
          ],
        },
        {
          id: 'icp-pitch-4',
          kind: 'mcq',
          bridge: 'I am not convinced: let me check which sentences you could defend.',
          interviewer: 'Which sentence would you be unable to defend if it appeared in your pitch?',
          options: [
            { text: 'On a synthetic benchmark with a simulated LLM, in-tolerance predictions rose from 78.5% to 99.1%.', why: 'Defensible: it names the data, the model and both systems.' },
            { text: 'In real kitchens, 99.1% of predictions are within tolerance.', why: 'Correct. 99.1% is a synthetic-benchmark number with a simulated LLM. No real-kitchen result exists in the sources.' },
            { text: 'I fixed a connection-pool deadlock and wrote the regression test first.', why: 'Defensible: the failing test (pool of two, twelve concurrent requests) is in the repo.' },
            { text: 'The Grafana dashboard is defined but I have not run the stack.', why: 'Defensible and honest: the JSON parses but nobody ran the full compose stack.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'icp-pitch-5',
          kind: 'open',
          bridge: 'What would you do before calling this production-ready?',
          interviewer: 'What is the first thing you would do before calling this production-ready?',
          modelAnswer: `Run the real-model evaluation, because every accuracy number I have is from a simulated model, and I do not yet know whether the LLM tier adds anything over the regressor alone. The harness already takes a provider flag, so it is the same cases and the same scoring with a real key.\n\nThen I would collect real chef-approved final settings and ratings as ground truth, run the observability stack for real, and roll out behind a flag in shadow mode, comparing against the old path before any traffic moves.`,
          keyPoints: [
            'Real-key run first; it decides whether the LLM tier earns its place',
            'Real ground truth: chef-approved settings and ratings',
            'Shadow mode and a flag for rollout; rollback is a config change',
            'Every item replaces an assumption with evidence',
          ],
        },
      ],
      takeaway: 'One labelled number, a plain split of I and we, and no production claim beyond what you ran.',
    },
    {
      id: 'icp-chef-interviews',
      title: 'Interviewing chefs: what to say and what the sources do not show',
      level: 'warmup',
      setup: 'Your resume opens with "Interviewed professional chefs to define requirements". An interviewer who likes user research will dig here. The ChefPulse repository and deep dive do not record these interviews, so this chain is mostly about honest framing.',
      steps: [
        {
          id: 'icp-chef-interviews-1',
          kind: 'open',
          interviewer: 'Your resume says you interviewed professional chefs. Tell me about that.',
          modelAnswer: `Early in the project we spoke with professional chefs about how they use a combi oven and what they would need from a prediction.\n\nWhat I took away is that a suggestion has to be something a chef can read, check and override, because they already have their own way of choosing a program. That is why the program is shown before cooking and why the response carries the tier, the retries and a trace.`,
          keyPoints: [
            'Facts to fill in: how many chefs, how you met them, what they said, which design choices truly came from them',
            'The activity is yours to claim; the repo and deep dive record nothing about the interviews, so the takeaway in the default answer is a placeholder inference',
            '[confirm: number of chefs, how you met them, whether you ran them or sat in, and what they actually said]',
            '[confirm: which design decisions truly came from those talks; delete any that did not]',
            'If you only took part, say "took part in" and change the resume wording',
            'Do not name the chefs or their kitchens; confidentiality',
          ],
          extra: "The repo and the deep dive record the system, not the research. Prepare four facts from your own notes before any interview: how many chefs, what kind of kitchen in generic terms, how the sessions ran, and the two or three findings you can honestly tie to a design choice. If you cannot, change the resume line to say you took part in the interviews. [confirm: all four facts]. Never name chefs or kitchens.",
        },
        {
          id: 'icp-chef-interviews-2',
          kind: 'open',
          bridge: 'Follow-up: what is one thing a chef told you that changed what you built?',
          interviewer: 'Give me one concrete thing a chef told you that changed the design.',
          modelAnswer: `The clearest example is the review step. The program is shown to the chef before cooking, and the response says which tier produced it, how many retries it needed and what the critic complained about, so a chef can judge whether to trust it.\n\nThat design follows what I understood from talking to chefs.`,
          keyPoints: [
            'One precise example beats three vague ones',
            '[confirm: replace this with a real thing a chef said, and delete the sentence "That design follows what I understood" if it is only your inference]',
            'Tie the example to a design choice an interviewer can verify in the code',
            'Never invent a quote',
          ],
          pushbacks: [
            { challenge: "That sounds like your inference after the fact, not something a chef told you.", answer: "Partly. The review step is my reading of those conversations, and what I can show for certain is the design in the code. For what an individual chef said I would go by my notes, and where I am inferring I will say so." },
          ],
        },
        {
          id: 'icp-chef-interviews-3',
          kind: 'open',
          bridge: 'Follow-up on that: how did you turn what chefs want into something testable?',
          interviewer: 'How do you turn "chefs want trustworthy programs" into a requirement you can test?',
          modelAnswer: `By defining measurable terms and being honest about who defined them. I defined within tolerance as every phase within 10 degrees, 15 percent on duration and one fan step, and gross error as more than 30 degrees or 50 percent. Those thresholds are my definitions, not numbers agreed with chefs.\n\nThat is a weakness I would fix: I would take real final settings that chefs accepted, look at the error distribution, and set tolerances with chefs in the room. On the synthetic benchmark with the simulated LLM the thresholds only let me compare designs, not claim that chefs would accept the output.`,
          keyPoints: [
            'Tolerance 10 C, 15%, 1 fan step; gross 30 C or 50%: author definitions in evalkit',
            'Goodhart risk: you then optimised against your own definition',
            '[confirm: whether any threshold was reviewed by a chef or the client]',
            'Fix: derive thresholds from real accepted settings',
          ],
        },
        {
          id: 'icp-chef-interviews-4',
          kind: 'mcq',
          bridge: 'Push back: how would you phrase it if you only sat in on one session?',
          interviewer: 'Which resume phrasing is safest if you only observed or joined a few chef conversations?',
          options: [
            { text: 'Led a user-research programme with professional chefs', why: 'Overclaims ownership; an interviewer will ask for the study design.' },
            { text: 'Validated the model with chefs in real kitchens', why: 'No real-kitchen validation exists in the sources; this would be false.' },
            { text: 'Established ground truth from chef interviews', why: 'Ground truth in this project is synthetic; chef talks did not produce labelled data.' },
            { text: 'Took part in chef interviews to shape the requirements', why: 'Correct. It claims the activity and your role without implying you led it or ran many.' },
          ],
          answerIndex: 3,
        },
        {
          id: 'icp-chef-interviews-5',
          kind: 'open',
          bridge: 'What would you do differently in the research?',
          interviewer: 'What would you do differently if you ran those interviews again?',
          modelAnswer: `I would watch chefs cook instead of only talking, because what people say they do with an oven and what they do differ. I would collect a small set of real loads with the program the chef actually settled on, so the benchmark has real ground truth instead of my generator's rule.\n\nI would also ask directly what error they could tolerate, in degrees and minutes, so that my tolerance thresholds come from them. Right now those are my assumptions.`,
          keyPoints: [
            'Observe real cooking; capture the final accepted settings',
            'Ask for tolerable error directly; replace the 10 C and 15% assumptions',
            'Real ground truth would remove the synthetic circularity',
            'Short, concrete, forward-looking',
          ],
        },
      ],
      takeaway: 'Claim the activity, give one example you are certain of, and say plainly that the tolerances are yours, not the chefs.',
    },
    {
      id: 'icp-combi-basics',
      title: 'What does the system actually predict? The trivial questions',
      level: 'warmup',
      setup: 'A recruiter or a non-specialist asks the plain questions first. They test whether you can explain your own project in simple words.',
      steps: [
        {
          id: 'icp-combi-basics-1',
          kind: 'open',
          interviewer: 'Explain to me, as if I have never seen a combi oven, what your system predicts.',
          modelAnswer: `A combi oven cooks with hot air and steam. A chef sets a program: a sequence of phases, and each phase has a temperature, a humidity level, a fan speed from one to five and a duration. Choosing that program for a given tray, say four kilograms of chicken pieces, normally comes from experience.\n\nOur system predicts that program from the manufacturer's recipe, the size of the load and what earlier, well-rated cooks looked like. The chef still reviews it, and the core-temperature probe decides when the food is done.`,
          keyPoints: [
            'Program = phases of temperature, humidity, fan 1-5, duration',
            'Inputs: baseline recipe, load weight and pieces, rated history',
            'Chef reviews; probe decides doneness; prediction is a suggestion',
            'Plain words, no jargon, under 30 seconds',
          ],
        },
        {
          id: 'icp-combi-basics-3',
          kind: 'open',
          bridge: 'Let me narrow that: why is it hard? Cooking twice the food is not just twice the time, right?',
          interviewer: 'Why is it hard to scale a program from a small load to a big one?',
          modelAnswer: `Because time does not grow in proportion to weight. Heat has to conduct into the food, and conduction time scales with the square of a characteristic length. For similarly shaped loads of the same density, mass goes with length cubed, so time goes with mass to the power of about two thirds. Doubling a single big load gives roughly 1.6 times the time, not two.\n\nI used that rule of thumb in the rule tier and to generate my synthetic data, so it is my assumption and not a finding from oven measurements. It is also wrong for trays of many small pieces, where each piece's thickness sets the time.`,
          keyPoints: [
            'Derivation: L ~ m^(1/3), time ~ L^2, so time ~ m^(2/3), about 0.67',
            '2^0.67 is about 1.59',
            'It is an assumption used in the synthetic generator, not a fit',
            'Fails for many small pieces; ignores steam, fan and layout',
          ],
          extra: "Worked example: a single 2 kg load takes time T. At 4 kg the rule gives 2^0.67 = 1.59 times T, at 8 kg 2.52 times T. A 20 percent weight overestimate gives 1.2^0.67 = 1.13, so about 13 percent longer. The exponent comes from conduction time proportional to length squared and mass proportional to length cubed. It is my generator rule and the rule tier, not a fitted value; real combi cooking also depends on steam, fan and tray layout.",
          pushbacks: [
            { challenge: "A chef would tell you that doubling the load roughly doubles the time on a full tray.", answer: "That could well be true for a tray of many small pieces, where thickness sets the time and more pieces just fills more of the oven. My exponent is a rule of thumb for similarly shaped single loads, and I flagged it as an assumption that I used to generate synthetic data. It is exactly why the real system should learn from rated history, not trust my formula." },
          ],
        },
        {
          id: 'icp-combi-basics-5',
          kind: 'open',
          bridge: 'And if the prediction is wrong anyway? What is the worst case?',
          interviewer: 'What is the worst case if your prediction is badly wrong?',
          modelAnswer: `The worst realistic case is a program that is wrong but still inside the oven's limits, like a cook time two and a half times too long. A range check never sees it. That is why I do not claim to prevent it. I reduce the chance by grounding the prompt in rated history, and I bound the damage in layers: the critic compares against an independent estimate, a clamp enforces oven limits as a last line, the chef sees the program before cooking, and the probe decides doneness.\n\nI would also say the system never actuates by itself in what I built. It is an advisor.`,
          keyPoints: [
            'Plausible-but-wrong passes range checks; that is the dangerous class',
            'Layers: grounding, critic, clamp, human review, probe',
            'Never claim prevention; claim reduced likelihood and bounded impact',
            '[confirm: whether the real platform auto-starts a predicted program or always waits for the chef]',
          ],
        },
      ],
      takeaway: 'Explain the product in plain words, give the m^0.67 derivation as an assumption, and keep the probe as the safety control.',
    },
    {
      id: 'icp-why-rearchitect',
      title: 'Why re-architect it, and how did you know?',
      level: 'core',
      setup: 'A senior engineer wants to know whether the redesign was driven by evidence or by taste.',
      steps: [
        {
          id: 'icp-why-rearchitect-1',
          kind: 'open',
          interviewer: 'Why did you re-architect the predictor instead of tuning the prompt?',
          modelAnswer: `Because the problems were structural, not prompt wording. The first version had one blocking Gemini call inside an async handler, so requests ran one at a time. It picked history by recency, not by relevance. It trusted whatever parsed as JSON and clamped it. The fallback scaled durations linearly and contradicted its own prompt. And there was no way to tell a plausible wrong number from a right one.\n\nSo I split it into a context builder, a regressor prior, an LLM, a critic with retries and tiers, and a clamp as the last line. Each piece answers a specific failure I had seen or measured.`,
          keyPoints: [
            'v1.5 defects: blocking call, recency history, parse-and-clamp trust, linear fallback',
            'Redesign: prior, LLM, critic with retry, tiered failover, clamp last',
            'Each part traces to an observed failure',
            'One-sentence version of the first design: one prompt, a clamp, an in-memory cache',
          ],
          extra: "The original defects are all measurable: blocking call (load test serial at about 6 req/s on the simulated model), recency history (limit(5) before ranking), parse-and-clamp trust, a linear fallback that contradicted the prompt's own rule, and temperature units guessed from magnitude. The fallback's 10-minute floor also stretched any short phase. Each maps to one of the new components.",
        },
        {
          id: 'icp-why-rearchitect-2',
          kind: 'open',
          bridge: 'Okay, how did you know those were the real problems and not your guesses?',
          interviewer: 'How did you know these were real problems and not guesses?',
          modelAnswer: `I measured. A load test with a simulated 150 millisecond LLM gave about 6 requests per second for the old handler, which is almost exactly one over the mean service time, so it was strictly serial. A hang at higher concurrency led me to the pool deadlock with a thread-stack dump. A failing loader test and a live end-to-end run exposed the Fahrenheit misread. Nothing in that list came from reading code and suspecting.\n\nAnd the old docs carried performance claims nobody had measured, so I replaced them with numbers produced by scripts and put them in a claims register.`,
          keyPoints: [
            'Load test arithmetic: 1 / mean service time matches the serial ceiling (about 6.5 rps; measured 5.6-5.9, simulated LLM)',
            'Hang, then faulthandler stack dump, then the pool deadlock',
            'Failing test, then live run, then the unit bug',
            'Claims register: measured, derived or assumption, with a reproduce command',
          ],
          pushbacks: [
            { challenge: "You measured it on your own simulated model. That is not evidence the redesign was needed.", answer: "The bugs I fixed are real code defects that do not depend on the simulator: a blocking call in an async handler, a limit applied before ranking, a unit guess that misreads 266 Fahrenheit. Those show up in tests and live runs. What the simulator gives me is a controlled way to compare designs under faults, and I label every number from it. I agree it does not prove the redesign pays off with a real model." },
          ],
        },
        {
          id: 'icp-why-rearchitect-3',
          kind: 'open',
          bridge: 'And: walk me through the final shape in one breath.',
          interviewer: 'Give me the final request path in one breath.',
          modelAnswer: `The route loads the recipe and releases the database connection before waiting on anything slow. The orchestrator checks a two-layer cache, then shares work with any identical request in flight, loads rated history in a worker thread and picks the five closest well-rated sessions.\n\nThe agent computes the regressor prior, asks the LLM, and the critic checks the answer. If it rejects, we re-prompt with the specific complaints; if that keeps failing we fail over to the regressor and then to a rule tier. An accepted LLM answer is blended with the prior, the orchestrator clamps every number, saves it and returns the program with a trace.`,
          keyPoints: [
            'Route: load, release connection, then await',
            'Orchestrator: cache, single flight, history, clamp, metrics',
            'Agent: prior, LLM, critic, retry, failover, blend',
            'Response includes tier, retries, issues and a trace',
          ],
          code: { lang: "python", caption: "ChefPulse v3 orchestrator entry point (from the deep dive): cache, then single-flight, then compute", source: "async def run(self, db, recipe, weight, pieces):\n    cached = cache_agent.get(recipe.id, weight, pieces)\n    if cached is not None:\n        return self._finish({**cached, \"cache_hit\": True}, start)\n    key = cache_agent.key_for(recipe.id, weight, pieces)\n    result, shared = await self._flight.do(key, lambda: self._compute(db, recipe, weight, pieces))\n    return self._finish({**result, \"cache_hit\": False, \"coalesced\": shared}, start)" },
        },
        {
          id: 'icp-why-rearchitect-4',
          kind: 'mcq',
          bridge: 'Skeptical probe: which of these was NOT one of the v1.5 defects you fixed?',
          interviewer: 'Which of these was not a defect in the first version?',
          options: [
            { text: 'The Gemini SDK was called synchronously inside an async def', why: 'This was a real defect; the call froze the event loop.' },
            { text: 'History was limited to the five most recent sessions before ranking', why: 'A real defect: limit(5) ran in the database before the sort.' },
            { text: 'It used cosine similarity on embeddings that ignored load size', why: 'Correct. v1.5 never used embeddings; an old doc described them, the code did not. The doc was wrong and was corrected.' },
            { text: 'Temperatures with no unit were guessed from magnitude', why: 'A real defect: values between 251 and 300 Fahrenheit were read as Celsius.' },
          ],
          answerIndex: 2,
        },
        {
          id: 'icp-why-rearchitect-5',
          kind: 'open',
          bridge: 'Isn\'t this over-engineered? Why not just ship the regressor?',
          interviewer: 'Is this over-engineered? On your own data the regressor alone matches the whole system. Why not ship that?',
          modelAnswer: `On my synthetic data, yes, the regressor alone scores the same 99.1 percent in tolerance as the full system on the simulated LLM. It is also circular: it is trained and tested on data from the same generator, so it only shows it learned my rule.\n\nWhat the LLM tier is meant to add is recipes with no training data and explanations, and that is unproven until a real-key run. The design lets me reorder the tiers or drop the LLM if real data says it does not help. I would rather ship the simpler thing if it wins.`,
          keyPoints: [
            'Concede first: synthetic regressor 99.1% equals v3 99.1%',
            'Circular: same generator for train and test',
            'LLM value (cold start, explanation) is unproven; real-key run decides',
            'Design lets tiers be reordered; prefer the simplest thing that works',
          ],
        },
      ],
      takeaway: 'Every part of the redesign traces to a failure you measured; concede that the regressor matches v3 on synthetic data before being asked.',
    },
    {
      id: 'icp-agent-definition',
      title: 'Is it really an agent? Tools, loop and who decides',
      level: 'core',
      setup: 'A sceptical staff engineer dislikes the word agent. They will test whether the loop is real and bounded.',
      steps: [
        {
          id: 'icp-agent-definition-1',
          kind: 'open',
          interviewer: 'You call it a tool-using LLM agent. Is it really an agent?',
          modelAnswer: `It is closer to a supervised workflow with feedback loops. It is a bounded loop with a fixed set of tools, and by default a rule-based planner picks the next action. There is an optional LLM planner that chooses among the legal actions, but I have not measured it on a real key.\n\nIn Anthropic's vocabulary it is the evaluator-optimizer pattern with a programmatic evaluator, the critic, plus fixed tiers for failover. I say supervised agent loop. I would not claim open-ended autonomy, and for a hardware-adjacent task I prefer that.`,
          keyPoints: [
            'Workflow = predefined paths; agent = model directs its own steps; this is in between',
            'Default planner is rule-based; LLM planner exists but is unmeasured',
            'Evaluator-optimizer with a programmatic critic',
            'The resume says tool-using LLM agent; be ready to qualify it',
          ],
          extra: "Anthropic's Building Effective Agents separates workflows (code paths orchestrate the model) from agents (the model directs its own process). The evaluator-optimizer pattern is a generator plus an evaluator in a loop. Here the evaluator is code, the optimizer is the LLM with the critic's complaints in the prompt, and the planner is rules by default (PLANNER=llm switches it, unmeasured).",
          pushbacks: [
            { challenge: "Calling that an agent is marketing. It is a retry loop.", answer: "There is truth in that, which is why I say supervised agent loop and not autonomous agent. It is a bounded loop with tools, a critic and tiered failover, and the sequence is chosen by rules. I used the word because the resume reader expects it, but I will happily describe it as a workflow with feedback, and I think the design is better for being that." },
          ],
        },
        {
          id: 'icp-agent-definition-2',
          kind: 'open',
          bridge: 'Next: what are the tools, and what stops it from skipping the critic?',
          interviewer: 'What are the tools, and what stops a planner from skipping the critic?',
          modelAnswer: `The actions are: compute the regressor prior, call the LLM, critique a candidate, retry the LLM with the critic's complaints, fall back to the regressor, fall back to the rule tier, blend and finalize. At every step the code computes which actions are legal, and the planner only chooses among those.\n\nIf the planner proposes something illegal, it is replaced with the first legal action. So the critic cannot be skipped and the loop cannot run forever: there is a hard step budget of 12, after which the rule tier is forced and accepted.`,
          keyPoints: [
            'Legal-action masking makes illegal sequences unrepresentable',
            'Step budget 12; rule tier is pure arithmetic and cannot fail',
            'Retries capped at 2, so at most 3 LLM calls',
            'Test: a planner that tries to finalize early is ignored',
          ],
          extra: "MAX_STEPS is 12, MAX_CRITIC_RETRIES is 2 and each LLM call is wrapped in asyncio.wait_for with an 8 second default timeout. Because the rule tier is accepted unconditionally once the budget runs out, the loop always returns an answer.",
          code: { lang: "python", caption: "ChefPulse agent loop guard (from the deep dive and the topic notes): hard step budget and legal-action masking", source: "for _ in range(MAX_STEPS):\n    allowed = self._allowed(st)\n    action = await self.planner.choose(self._summary(st), allowed)\n    if action not in allowed:\n        action = allowed[0]\n    if action == \"finalize\":\n        return self._finalize(st)\n    await self._execute(action, ctx, st)" },
        },
        {
          id: 'icp-agent-definition-3',
          kind: 'code-fill',
          bridge: 'Follow-up on that: show me the guard.',
          interviewer: 'Fill in the hard bound on the loop and the fallback when the planner picks an illegal action.',
          lang: 'python',
          template: `for _ in range(___):
    allowed = self._allowed(st)
    action = await self.planner.choose(self._summary(st), allowed)
    if action not in allowed:
        action = ___[0]`,
          blanks: [['MAX_STEPS', 'self.max_steps', 'max_steps'], ['allowed']],
          explanation: 'The step budget (12) is a hard stop after which the rule tier is forced. An action outside the legal set is replaced by the first legal one, so a planner cannot skip validation.',
        },
        {
          id: 'icp-agent-definition-4',
          kind: 'open',
          bridge: 'Hold on: why not let the LLM drive everything? That is the point of an agent.',
          interviewer: 'Why not let the model decide the whole sequence? Isn\'t that the point?',
          modelAnswer: `Because correctness and safety matter more than flexibility here. An LLM planner pays off when the tool set is large, when the right sequence depends on content, or when tools change often. Here there are a handful of actions and one sensible order, so a rule is simpler, cheaper and testable with scripted fakes.\n\nThe real risks with agents are compounding errors and cost, since every extra step can add a failure or token spend. So I have a step budget, a retry cap, a circuit breaker, metrics on steps and retries, and a last tier that cannot fail.`,
          keyPoints: [
            'LLM planner suits big or changing tool sets; not this one',
            'Risks: compounding error and cost',
            'Mitigations: budget 12, retry cap 2, breaker, safe last tier',
            'Pick the simplest design that works',
          ],
          extra: "Real-world agent risks: compounding error (each extra step can add a failure), cost (every step may be a model call) and unbounded loops. Masking and a budget handle the last two by construction; the first is handled by validating at each step, not at the end.",
        },
        {
          id: 'icp-agent-definition-5',
          kind: 'open',
          bridge: 'Did you use LangGraph or another agent framework? Why or why not?',
          interviewer: 'Did you use an agent framework like LangGraph? Why or why not?',
          modelAnswer: `No, the loop is hand-written: a small state machine in one module. With five or six actions and one correct order, a framework would add a dependency and an abstraction I would then have to debug, without giving me anything I needed.\n\nA framework earns its place when you need durable checkpoints, human approval pauses or a big graph. I would reach for one if I needed those, and I did use LangGraph in my other project for exactly that reason. Here, a plain loop is easier to test.`,
          keyPoints: [
            'Hand-written loop in the agent module; no framework in the sources',
            'Frameworks earn their place with durable state, interrupts, large graphs',
            '[confirm: whether any team standard or the client required a framework]',
            'Link to the Deep Research project only if you are ready to defend it',
          ],
        },
      ],
      takeaway: 'Say supervised agent loop, explain legal-action masking and the step budget, and justify not using a framework.',
    },
    {
      id: 'icp-regressor-prior',
      title: 'The regressor prior: what it is and what it proves',
      level: 'core',
      setup: 'A data-science-minded interviewer sees scikit-learn in an LLM system and wants to know why it is there and whether the numbers mean anything.',
      steps: [
        {
          id: 'icp-regressor-prior-1',
          kind: 'open',
          interviewer: 'What is the regressor prior, and why does an LLM system need one?',
          modelAnswer: `It is a gradient-boosted model that predicts adjustments to the recipe baseline from load features. It does three jobs. It is an independent estimate the critic can compare the LLM against, it is the second tier when the LLM fails, and it is averaged with an accepted LLM answer to cut sampling noise.\n\nThere are four models, one per target: the log of the duration ratio, the temperature delta, the fan delta and the humidity delta. It trains in about two seconds on synthetic sessions generated from the real recipes, and it loads or trains at startup in a worker thread.`,
          keyPoints: [
            'Roles: critic reference, failover tier, blend partner',
            'Four GradientBoostingRegressor models, one per target',
            'Trained on 4,000 synthetic sessions, rated 4 or higher',
            'About 2 s to train; loaded or trained in a thread at startup',
          ],
          extra: "Feature set: log weight ratio, piece density, phase index and the baseline phase values. Targets: log duration ratio, temperature delta, fan delta, humidity delta. Training uses only sessions rated four or higher (about 70 percent of the 4,000 synthetic ones), seeded with 7; evaluation loads use seed 1234. Model file: backend/data/ml_model.joblib, generated on first run and gitignored.",
        },
        {
          id: 'icp-regressor-prior-2',
          kind: 'open',
          bridge: 'Follow-up: how does gradient boosting actually work?',
          interviewer: 'How does gradient boosting work, and why depth 3 with 120 trees?',
          modelAnswer: `You start from a constant, the mean of the targets. Then repeatedly you compute the residuals, which for squared error are the negative gradient of the loss, fit a small tree to those residuals, and add it to the model scaled by a learning rate. Many weak trees correct each other's errors.\n\nI used 120 trees, depth 3 and learning rate 0.1. Shallow trees stay weak so boosting does the work, and many small steps generalise better than a few big ones. I did not tune it or run cross-validation. It suits small tabular data and needs no feature scaling.`,
          keyPoints: [
            'Constant start, fit trees to residuals, add with shrinkage',
            'Boosting reduces bias sequentially; random forests reduce variance by averaging',
            'Settings 120, depth 3, 0.1; untuned, no CV',
            'Neural net would add tuning with no expected gain on tiny tabular data',
          ],
          extra: "For squared error the residual equals the negative gradient of the loss, which is why fitting trees to residuals is gradient descent in function space (Friedman, 2001). Shrinkage (learning rate 0.1) trades more trees for better generalisation. A random forest averages deep independent trees to reduce variance; boosting adds shallow trees in sequence to reduce bias.",
          pushbacks: [
            { challenge: "Why a tree ensemble at all? A linear model would extrapolate and be easier to explain.", answer: "Because the relationships are non-linear and mixed: duration in log space, interactions between load and phase. A linear model would extrapolate beyond the training range, which is a real advantage, and I flagged that trees cannot do it. I did not compare models or run cross-validation, so I cannot show boosting beats a linear baseline here. That is a comparison I would run first." },
          ],
          code: { lang: "python", caption: "ChefPulse regressor training call (from the deep dive): one model per target column", source: "GradientBoostingRegressor(n_estimators=120, max_depth=3, learning_rate=0.1, random_state=seed).fit(X, Y[:, j])" },
        },
        {
          id: 'icp-regressor-prior-4',
          kind: 'mcq',
          bridge: 'I am not convinced: a kitchen asks for a 15 kg load. Your training loads stop around 8 kg.',
          interviewer: 'Training loads run from about 0.3 to 8 kg. What does the tree ensemble predict for 15 kg?',
          options: [
            { text: 'A linear continuation of the trend', why: 'That is what a linear model does, not a tree ensemble.' },
            { text: 'Roughly what it predicts at the top of its range, because trees do not extrapolate', why: 'Correct. Trees are piecewise constant, so beyond the training range they hold the edge value. Neither critic nor clamp would flag it, so out-of-range loads should be flagged or rejected.' },
            { text: 'An error, because the model rejects unseen inputs', why: 'scikit-learn trees accept any numeric value.' },
            { text: 'A duration following mass to the 0.67', why: 'The regressor never encoded that formula; it learned from examples.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'icp-regressor-prior-5',
          kind: 'open',
          bridge: 'How do you know the regressor is any good on real data?',
          interviewer: 'Your regressor scores a temperature error of about 0.23 degrees. How do you know it is any good on real ovens?',
          modelAnswer: `I do not, and 0.23 degrees is a synthetic number I would not quote as real accuracy. It is trained on sessions from my generator and tested on loads from the same generator with a different seed, so it shows only that it learned my rule. That is circular.\n\nTo know, I would need real sessions with the program a chef accepted, held out by recipe or by time, and compare error and chef acceptance. The cold-start test on the synthetic data shows 99.3 percent in tolerance for an unseen recipe, but because the rule is shared across recipes, that says more about the generator than about real recipes.`,
          keyPoints: [
            'Synthetic temp MAE 0.227 C shows it learned the generator, nothing more',
            'Different seed is not a different distribution',
            'Real check: held-out real sessions and chef acceptance',
            'Cold start (synthetic): 99.3% in tolerance; still circular',
          ],
        },
      ],
      takeaway: 'Define the prior by its three jobs, explain boosting from residuals, and call its synthetic score circular yourself.',
    },
    {
      id: 'icp-critic',
      title: 'The critic: how it decides and what it cannot catch',
      level: 'core',
      setup: 'The interviewer treats the critic as the most interesting part and tries to break it.',
      steps: [
        {
          id: 'icp-critic-1',
          kind: 'open',
          interviewer: 'How does your critic decide whether to accept an LLM answer?',
          modelAnswer: `It is a plain function, not another LLM. It raises an issue for the wrong number of phases, for any value outside its range, and, if the answer looks valid, for a value far from the regressor's prior: a temperature more than 25 degrees away, or a duration outside 0.6 to 1.6 times the prior.\n\nIf there are issues, the agent re-prompts with the specific complaints, up to two retries. Then it fails over. A programmatic critic is cheap, deterministic and does not share the generator's blind spots, which is why I chose it over an LLM judge here.`,
          keyPoints: [
            'Three issue kinds: phase_count, range, prior_divergence',
            'Prior check only when no range issue exists',
            '25 C and 0.6x to 1.6x thresholds',
            'Programmatic: cheap, deterministic, independent of the LLM',
          ],
          extra: "The prior check is skipped when range issues exist because the answer is already rejected and the feedback stays focused. Critic thresholds (25 C, 0.6 to 1.6) are judgement calls and live in critic.py.",
          code: { lang: "python", caption: "backend/app/agent/critic.py (v3), critique, trimmed to the three issue kinds", source: "def critique(phases, expected_phase_count, prior):\n    issues = []\n    if len(phases) != expected_phase_count:\n        issues.append(Issue(\"phase_count\", f\"expected {expected_phase_count} phases, got {len(phases)}\"))\n    for p in phases:\n        for key, (lo, hi) in ((\"temperature\", TEMP_RANGE), (\"humidity\", HUM_RANGE),\n                              (\"fan_speed\", FAN_RANGE), (\"duration\", DUR_RANGE)):\n            v = p.get(key)\n            if not isinstance(v, (int, float)) or not lo <= v <= hi:\n                issues.append(Issue(\"range\", f\"phase {p.get('phase_number', '?')} {key}={v!r} outside {lo}-{hi}\"))\n    if prior and not issues:\n        for p, q in zip(phases, prior):\n            if abs(p[\"temperature\"] - q[\"temperature\"]) > MAX_TEMP_DIVERGENCE_C:\n                issues.append(Issue(\"prior_divergence\", f\"phase {p['phase_number']} temperature {p['temperature']}\"))\n            ratio = p[\"duration\"] / max(q[\"duration\"], 1)\n            if not DURATION_RATIO_BOUNDS[0] <= ratio <= DURATION_RATIO_BOUNDS[1]:\n                issues.append(Issue(\"prior_divergence\", f\"phase {p['phase_number']} duration {p['duration']}\"))\n    return issues" },
        },
        {
          id: 'icp-critic-2',
          kind: 'open',
          bridge: 'Go on: where do 25 degrees and 0.6 to 1.6 times come from?',
          interviewer: 'Where do 25 degrees and 0.6 to 1.6 times come from?',
          modelAnswer: `They are judgement calls, not fitted values. They are wide enough to allow legitimate differences between the model and the prior, and tight enough to catch a cook time two and a half times too long. I did not tune them.\n\nThe proper way is to look at the error distribution on real accepted sessions and set the bounds at a chosen quantile, then measure how often the critic rejects answers a chef would have accepted. I have not done that.`,
          keyPoints: [
            'Judgement, untuned; say so',
            'Derive from real error distribution at a chosen quantile',
            'Measure the false-reject rate against chef acceptance',
            'Do not defend them as optimal',
          ],
        },
        {
          id: 'icp-critic-3',
          kind: 'code-fill',
          bridge: 'Staying with that: show me the duration check.',
          interviewer: 'Fill in the guard against a zero prior and the index of the upper bound.',
          lang: 'python',
          template: `ratio = p["duration"] / max(q["duration"], ___)
if not DURATION_RATIO_BOUNDS[0] <= ratio <= DURATION_RATIO_BOUNDS[___]:
    issues.append(Issue("prior_divergence", "duration"))`,
          blanks: [['1'], ['1']],
          explanation: 'max(prior, 1) prevents division by zero, and index 1 of the bounds tuple is the upper limit (1.6x the prior). Index 0 is the lower limit (0.6x).',
        },
        {
          id: 'icp-critic-4',
          kind: 'open',
          bridge: 'Skeptical probe: can the critic reject a correct answer? Who checks the checker?',
          interviewer: 'Can the critic reject a correct answer, and who checks the checker?',
          modelAnswer: `Yes. If the regressor prior is poor, for example for a recipe it never saw, a correct LLM answer can disagree with it and be rejected. After the retries the system falls back to the same prior, so the better answer is lost.\n\nOn the synthetic run with a simulated LLM and injected faults, about 1.3 percent of requests ended on a non-LLM tier where the fault arithmetic predicts 0.93 percent. I do not know why the gap exists. Wrongly rejected answers are one candidate and I have not checked.\n\nI would log every rejection with the answer and the prior, review a sample by hand, and set the thresholds from real error distributions.`,
          keyPoints: [
            'Critic is only as good as the prior',
            'Theory: p^3 with p = 0.21 is 0.93%; synthetic measured about 1.3% (simulated LLM); the cause of the gap is not investigated, so do not claim one',
            'Log disagreements; review a sample by hand',
            'LLM-as-judge suits fuzzy criteria but shares model blind spots',
          ],
          pushbacks: [
            { challenge: "If the critic can reject correct answers and the prior is what it compares with, why not drop the LLM and ship the prior?", answer: "On this data you are right: the regressor alone scores 99.1 percent in tolerance on the synthetic benchmark with the simulated LLM, the same as the full system. The case for the LLM is recipes with no training data and explanations, and I cannot show that yet. If a real-key run shows no gain I would ship the regressor with the rule tier and remove the LLM." },
          ],
        },
        {
          id: 'icp-critic-5',
          kind: 'mcq',
          bridge: 'What can it never catch?',
          interviewer: 'Which failure would the critic definitely not catch?',
          options: [
            { text: 'A fan speed of 80 on a 1 to 5 scale', why: 'Caught by the range check.' },
            { text: 'A cook time 2.6 times the prior', why: 'Caught by the duration ratio bound.' },
            { text: 'A missing phase', why: 'Caught by the phase count check.' },
            { text: 'The model and the regressor are wrong in the same way by the same amount', why: 'Correct. The critic only compares with an independent estimate, so shared errors pass.' },
          ],
          answerIndex: 3,
        },
      ],
      takeaway: 'Verification is only as independent as its reference. Say what the critic cannot know and admit the thresholds are untuned.',
    },
    {
      id: 'icp-retries',
      title: 'Retries, the critic loop and the arithmetic of failure',
      level: 'core',
      setup: 'The interviewer wants numbers: how often does a retry happen, what does it cost, and what is the worst case a chef waits.',
      steps: [
        {
          id: 'icp-retries-1',
          kind: 'open',
          interviewer: 'How do the retries work, and what does the second attempt contain that the first did not?',
          modelAnswer: `When the critic rejects an answer, the agent calls the LLM again with the critic's specific complaints in the prompt, for example phase 2 fan_speed equals 80 outside 1 to 5. So the second attempt is not a repeat of the first; it has new information, which is why even a near-greedy model can fix the mistake.\n\nThere are at most two retries, so at most three LLM calls. If those fail, the agent fails over to the regressor, and if that fails to the rule tier. Each retry shows up in the trace and in a retry counter, and the confidence label drops one step when an answer needed one.`,
          keyPoints: [
            'Retry carries the critic issues; not a blind repeat',
            'MAX_CRITIC_RETRIES = 2, so up to 3 LLM calls',
            'Retries counted in the trace and a Prometheus counter',
            'Confidence lowered one level after a retry',
          ],
          extra: "Expected LLM calls per request are 1 + p + p squared; with p = 0.21 that is 1.254, and the simulated runs measured 1.248 to 1.256, so the loop behaves as the model of it predicts. Probability that all three attempts fail: 0.21 cubed = 0.93 percent.",
          code: { lang: "python", caption: "backend/tests/test_agent_loop.py (v3): retry with critic feedback", source: "@pytest.mark.asyncio\nasync def test_retries_with_critic_feedback_then_accepts():\n    bad = [{**GOOD[0], \"fan_speed\": 80}]\n    llm = Scripted(\"llm\", \"llm\", [bad, GOOD])\n    r = await agent(llm).run(ctx())\n    assert r.source == \"llm\" and r.retries == 1\n    assert llm.feedbacks[1] and \"fan_speed\" in llm.feedbacks[1][0]\n    assert r.parsed[\"confidence\"] == \"medium\"  # downgraded because a retry was needed" },
        },
        {
          id: 'icp-retries-2',
          kind: 'mcq',
          bridge: 'Okay, the injected fault rates add up to 21 percent per call. How many LLM calls does a request need on average?',
          interviewer: 'With a per-call failure probability p = 0.21 and up to two retries, what is the expected number of LLM calls per request, using 1 + p + p squared?',
          options: [
            { text: 'About 1.21', why: 'That ignores the second retry term p squared and rounds p in as the only extra call.' },
            { text: 'About 3.0', why: 'Three is the worst case, not the average; most requests succeed on the first call.' },
            { text: 'About 1.25', why: 'Correct. 1 + 0.21 + 0.0441 = 1.254. The simulated runs measured 1.248 to 1.256, so the model of the loop matches the code.' },
            { text: 'About 1.63', why: 'This adds p three times instead of using p and p squared.' },
          ],
          answerIndex: 2,
        },
        {
          id: 'icp-retries-3',
          kind: 'open',
          bridge: 'Different angle: what is the worst-case wait for the chef?',
          interviewer: 'What is the worst-case latency a chef could see before getting an answer?',
          modelAnswer: `By arithmetic, with the default eight second timeout per LLM call and up to three attempts, the worst case is about 24 seconds of waiting before the regressor takes over. That is derived, not measured, and the step budget bounds the number of steps, not wall-clock time.\n\nThat tells me something I would improve: a total deadline per request, so that a slow provider cannot spend 24 seconds. The circuit breaker softens it, since after five consecutive failures later requests skip the LLM for thirty seconds, but the first few unlucky requests still pay.`,
          keyPoints: [
            'Derived: 3 attempts x 8 s timeout = 24 s worst case before failover',
            'Step budget limits steps, not seconds; add an overall request deadline',
            'Breaker avoids paying the wait repeatedly during an outage',
            '[confirm: whether the provider SDK adds its own retries underneath, which would multiply the worst case]',
          ],
          pushbacks: [
            { challenge: "24 seconds is unacceptable for a chef standing at an oven. Why not fix it?", answer: "You are right, and there is no defence for it. It comes from the defaults, three attempts at eight seconds, and I never set a total deadline because I had no real model latency to base one on. What I would do: a deadline of a couple of seconds on the LLM path before failing over to the regressor, set from measured latency. Until then I will not say this has a latency budget." },
          ],
        },
        {
          id: 'icp-retries-4',
          kind: 'oneword',
          bridge: 'Be straight with me: for a transient 429 from the provider, you would not retry immediately. What do you add to the backoff so many clients do not retry in lockstep?',
          interviewer: 'What do you add to exponential backoff so that many clients do not retry at the same instant?',
          accepted: ['jitter', 'random jitter', 'randomness'],
          explanation: 'Jitter randomises the delay so a crowd of clients that failed together does not retry together and re-create the spike. Critic re-prompts do not need it because they change the input, but provider errors like rate limits do.',
        },
        {
          id: 'icp-retries-5',
          kind: 'open',
          bridge: 'What would you change about the retry design?',
          interviewer: 'What would you change about the retry design if the provider started rate limiting you?',
          modelAnswer: `I would separate two kinds of retry. Critic re-prompts are semantic, they carry new information and I keep them. Provider errors like timeouts or rate limits are transient and need exponential backoff with jitter, a retry budget so that retries cannot become most of the traffic, and honouring any retry-after hint. I did not need that in the simulated runs because the fault injector is not a real provider.\n\nI would also be careful about retries multiplying across layers: if the SDK retries three times and my loop retries three times, one request can mean nine provider calls. So I would turn off the SDK retries and own the policy in one place.`,
          keyPoints: [
            'Two retry kinds: semantic (critic) and transient (provider)',
            'Backoff with jitter, a retry budget, honour retry-after',
            'Layered retries multiply: 3 x 3 = 9 calls',
            'One owner for retry policy; alert on retries per request',
          ],
        },
      ],
      takeaway: 'Know 1 + p + p^2 and p^3 cold, say the worst case is 24 s by arithmetic, and name the missing total deadline yourself.',
    },
    {
      id: 'icp-failover-breaker',
      title: 'Tiered failover and the circuit breaker',
      level: 'core',
      setup: 'A reliability-minded interviewer asks what happens when the provider goes down and then asks you to define a circuit breaker precisely.',
      steps: [
        {
          id: 'icp-failover-breaker-2',
          kind: 'open',
          interviewer: 'What is a circuit breaker, exactly? You already have timeouts.',
          modelAnswer: `A circuit breaker is a small state machine around a dependency. It starts closed, so calls go through. After a run of consecutive failures, five in my case, it opens and calls skip the dependency entirely for a cooldown, thirty seconds here. After the cooldown it half-opens, lets a trial through, and a success closes it while a failure reopens it.\n\nA timeout still costs the wait on every request. Once the provider is clearly down, the breaker lets the agent go straight to the regressor, so users do not each pay eight seconds to learn the same thing.`,
          keyPoints: [
            'Closed, open after 5 consecutive failures, 30 s cooldown, half-open, close or reopen',
            'Timeouts cost time on every request; the breaker removes it',
            'Counts consecutive failures; success resets the counter',
            'A gauge exposes breaker open per provider',
          ],
          extra: "The clock is injected, which is how the test advances time without sleeping: it sets t to 11 after two failures with a 10 second cooldown and asserts half_open, then a success closes it.",
          code: { lang: "python", caption: "backend/app/agent/breaker.py (v3), CircuitBreaker, trimmed", source: "class CircuitBreaker:\n    CLOSED, OPEN, HALF_OPEN = \"closed\", \"open\", \"half_open\"\n\n    def __init__(self, failure_threshold: int = 5, cooldown_s: float = 30.0, clock=time.monotonic):\n        self._threshold = failure_threshold\n        self._cooldown = cooldown_s\n        self._clock = clock\n        self._failures = 0\n        self._opened_at: float | None = None\n\n    @property\n    def state(self) -> str:\n        if self._opened_at is None:\n            return self.CLOSED\n        if self._clock() - self._opened_at >= self._cooldown:\n            return self.HALF_OPEN\n        return self.OPEN\n\n    def allow(self) -> bool:\n        return self.state != self.OPEN\n\n    def record_success(self) -> None:\n        self._failures = 0\n        self._opened_at = None\n\n    def record_failure(self) -> None:\n        self._failures += 1\n        if self.state == self.HALF_OPEN or self._failures >= self._threshold:\n            self._opened_at = self._clock()" },
        },
        {
          id: 'icp-failover-breaker-1',
          kind: 'open',
          bridge: 'Okay, zoom out: what does the whole failover sequence look like?',
          interviewer: 'Explain the tiers. What happens, in order, when the LLM provider is down?',
          modelAnswer: `There are three tiers. The LLM is first. If it fails or the critic keeps rejecting it, the agent fails over to the gradient-boosted regressor, which is local and fast. If that fails, a rule tier takes over, which is pure arithmetic and cannot fail. So there is always an answer.\n\nThe rule tier is the weakest, which is why I do not cache it: it would keep serving a degraded answer for the cache lifetime after the outage ends. The cache stores only LLM and regressor answers. And the share of rule-tier answers is the first thing I would alert on.`,
          keyPoints: [
            'Tier order: LLM, regressor, rule',
            'Rule tier is pure arithmetic: always answers',
            'Rule tier not cached; only llm and ml tiers are cached',
            'Alert on rule-tier share, retries and breaker open',
          ],
          extra: "Tier names in code: llm, ml (the regressor) and rule. Cache admits only llm and ml. The rule tier scales durations with mass to the 0.67 and uses baseline values, which is why it cannot fail; the price is quality.",
        },
        {
          id: 'icp-failover-breaker-3',
          kind: 'code-bug',
          bridge: 'Follow-up on that: my notes say half-open lets exactly one trial call through. Read allow() and tell me if that is true.',
          interviewer: 'Does this code let exactly one trial call through when half-open? Find the line.',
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
          explanation: 'allow() returns True for every caller while the state is half-open, so a burst of concurrent requests would all reach the struggling provider, not a single probe. The documented single trial is not what the code does. A fix tracks a probe-in-flight flag and admits one caller. This is a gap I found by reading, not a measured production bug.',
          fixedSource: `def allow(self) -> bool:
    if self.state == self.HALF_OPEN:
        if self._probe_in_flight:
            return False
        self._probe_in_flight = True
        return True
    return self.state != self.OPEN

def record_success(self) -> None:
    self._failures = 0
    self._opened_at = None
    self._probe_in_flight = False

def record_failure(self) -> None:
    self._failures += 1
    self._probe_in_flight = False
    if self.state == self.HALF_OPEN or self._failures >= self._threshold:
        self._opened_at = self._clock()`,
        },
        {
          id: 'icp-failover-breaker-5',
          kind: 'open',
          bridge: 'How does this behave with several replicas, and would you change the trip rule?',
          interviewer: 'How does your breaker behave with ten replicas, and would you change when it trips?',
          modelAnswer: `The breaker is per process, so ten replicas each learn the provider is down independently, and each pays its own five failures. A shared breaker would need Redis or a sidecar, which adds a dependency to the failure path, so I would only do that if the cost of the extra failures were real.\n\nOn the trip rule, consecutive failures is simple and fine for a hard outage. For a flaky provider I would use a failure rate over a sliding window with a minimum request count. And I would fix the half-open gap so only one probe goes through, since the code today admits every caller.`,
          keyPoints: [
            'Per process; shared state needs Redis; weigh the extra dependency',
            'Rate-in-window with a minimum count for flaky providers',
            'Fix the half-open single-probe gap',
            'Mention you found the gap yourself; it shows you read your own code',
          ],
          pushbacks: [
            { challenge: "You found the half-open bug and left it. Why is that acceptable?", answer: "It is not acceptable for production. The code admits every caller while half-open, and nothing in my runs measured it as a problem, so I left it as a documented gap. The fix is a probe-in-flight flag cleared on success and on failure, plus a test with concurrent callers. I will not claim the breaker limits load to the provider until that is done." },
          ],
        },
      ],
      takeaway: 'Define the breaker in one breath, name the three states, and volunteer that half-open admits everyone in the current code.',
    },
    {
      id: 'icp-gross-errors',
      title: 'Gross errors from 5.7% to 0%: of what, and what does zero prove?',
      level: 'core',
      setup: 'The interviewer circles the first number on your resume bullet and asks about denominators and definitions.',
      steps: [
        {
          id: 'icp-gross-errors-1',
          kind: 'open',
          interviewer: 'Your resume says gross errors went from 5.7 percent to 0 percent. Explain that.',
          modelAnswer: `On a synthetic benchmark of 2,000 held-out loads with a simulated LLM and injected faults, the old design produced a gross error in 5.7 percent of cases, about 114 loads, and the new design produced none. A gross error is any phase with temperature off by more than 30 degrees or duration off by more than 50 percent from the ideal program.\n\nThe point of reporting it separately from accuracy is that averages hide rare dangerous answers. I want to be upfront that the number comes from my synthetic benchmark and a simulated model, so it measures the system around the model, not real-kitchen safety.`,
          keyPoints: [
            'Synthetic, 2,000 held-out loads, simulated LLM, injected faults',
            'Gross = any phase > 30 C or > 50% duration error',
            '5.7% of 2,000 is about 114 cases',
            'The resume omits "synthetic" and "simulated"; say them aloud every time',
          ],
          extra: "Rule of three: if you observe zero events in n independent trials, an approximate 95 percent upper bound on the rate is 3/n. Here 3/2000 = 0.15 percent. That bound is for the synthetic cases only. The baseline's 5.7 percent is about 114 of 2,000 cases.",
        },
        {
          id: 'icp-gross-errors-2',
          kind: 'open',
          bridge: 'Follow-up: what produced those 114 gross errors in the old design?',
          interviewer: 'What produced the gross errors in the old design?',
          modelAnswer: `In the simulated runs, mostly the fault types the old design could not catch: plausible nonsense and bad values that parsed fine and were then only clamped, plus the weak linear scaling when it fell back, and history that was just the five most recent sessions. The new design catches those with the critic against the regressor prior, retries, and better history.\n\nI should be careful: the fault rates are assumptions in a fault profile, not measurements from a real model. So 5.7 percent is what that old pipeline does under my assumed faults on the simulated LLM. A real model might fail more or less, and in different ways.`,
          keyPoints: [
            'Causes: unchecked plausible nonsense, clamp-only handling, linear fallback, recency history',
            'Fault rates: malformed 6%, schema 5%, missing phase 3%, timeout 3%, nonsense 4%; assumptions',
            '[confirm: the per-cause breakdown of the 114 cases; the register gives only the headline]',
            'Do not claim a real model fails 5.7% of the time',
          ],
          pushbacks: [
            { challenge: "You do not know the causes of the 114, so why believe your fixes are what removed them?", answer: "The ablation is what ties fixes to outcomes: history alone, the agent alone and both together give different in-tolerance shares on the synthetic benchmark with the simulated LLM, so each change has a measured effect. What I do not have is a per-fault breakdown of those 114 cases, and I would add that to the harness. I would not claim more causal precision than the ladder gives." },
          ],
        },
        {
          id: 'icp-gross-errors-3',
          kind: 'mcq',
          bridge: 'Let me narrow that: zero out of 2,000. What can you claim?',
          interviewer: 'The new design had zero gross errors in 2,000 synthetic cases. What is the most defensible statement?',
          options: [
            { text: 'The new design never produces a gross error', why: 'Zero observed is not zero possible; and the benchmark is synthetic.' },
            { text: 'On this benchmark, gross errors were below roughly 0.15 percent at about 95 percent confidence, which is not the same as zero in general', why: 'Correct. The rule of three says zero events in n trials bounds the rate at about 3/n, here 3/2000 = 0.15 percent. And it is a synthetic bound.' },
            { text: 'The gross error rate is exactly 0 percent with no uncertainty', why: 'A finite sample always leaves uncertainty; the standard error of an observed zero is not zero.' },
            { text: 'Zero errors means the model is safe in real kitchens', why: 'No real-kitchen data exists in the sources.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'icp-gross-errors-4',
          kind: 'open',
          bridge: 'Hold on: isn\'t the baseline a straw man?',
          interviewer: 'Is the baseline a straw man? Did you make the old system look bad?',
          modelAnswer: `It reproduces what the old code did: last-five history, one call, a clamp and the old linear fallback, on the same simulated model with the same seed and fault profile, so the comparison is paired. One thing is unfavourable and it was a real flaw in the original: the old code gave the model a baseline weight equal to the target weight, so there was no scaling signal. It is marked as a TODO in the code.\n\nThe fair reading is that this shows what the extra machinery buys against the old design under assumed faults, not that the old design was bad in production.`,
          keyPoints: [
            'Same simulated model, same seed, same fault profile for both',
            'Baseline reproduces old behaviour; its missing scaling signal was a real v1 flaw',
            'Paired comparison; name the unfavourable detail yourself',
            'No claim about the old design in production',
          ],
          pushbacks: [
            { challenge: "A baseline you wrote yourself is always going to lose.", answer: "That is why I show what the baseline does: same simulated model, same seed, same faults, and the old code's own logic including its flaws. Where it is unfavourable I name it, the missing scaling signal. The honest limit is that the author of both systems builds the comparison, so I would welcome a reviewer rerunning it with a real key and a baseline built by someone else." },
          ],
          code: { lang: "python", caption: "backend/evalkit/pipelines.py (v3), V1Pipeline.predict: how the old design is reproduced for the comparison", source: "async def predict(self, ctx: PredictionContext) -> dict[str, Any]:\n    try:\n        if hasattr(self.llm, \"predict_blocking\"):\n            res = self.llm.predict_blocking(ctx)  # v1 called its SDK synchronously inside async def\n        else:\n            res = await self.llm.predict(ctx)\n        phases, tier, fell_back = res[\"parsed\"][\"predicted_phases\"], \"llm\", False\n    except (ProviderError, KeyError):\n        phases, tier, fell_back = v1_fallback(ctx), \"rule\", True\n    raw = phases\n    try:\n        clamped = Validator.validate_and_clamp_phases(phases)\n    except (KeyError, TypeError):\n        clamped, fell_back, tier = Validator.validate_and_clamp_phases(v1_fallback(ctx)), True, \"rule\"\n    return {\"phases\": clamped, \"tier\": tier, \"retries\": 0, \"fell_back\": fell_back,\n            \"clamped\": clamped != raw and tier == \"llm\", \"llm_calls\": 1}" },
        },
        {
          id: 'icp-gross-errors-5',
          kind: 'open',
          bridge: 'How would you word that resume bullet to be safe?',
          interviewer: 'If I asked you to reword that bullet so no one could accuse you of overclaiming, what would it say?',
          modelAnswer: `I would write: on a synthetic 2,000-load benchmark with a simulated LLM and injected faults, the new design cut gross errors from 5.7 percent to none, with the gap measured by a script I can rerun. It is longer, but every part is true and checkable.\n\nIn conversation I say the same thing in two sentences. The number is a comparison of two systems under controlled faults, and I have not yet measured a real model.`,
          keyPoints: [
            'Safe wording: synthetic, 2,000 loads, simulated LLM, injected faults',
            'Mention the reproduce command: make eval',
            'Never let the number appear without the label',
            'Consider updating the resume to include the word synthetic',
          ],
        },
      ],
      takeaway: 'Define gross error, know 114 cases and the rule of three, and say synthetic and simulated each time the number is spoken.',
    },
    {
      id: 'icp-in-tolerance',
      title: 'In-tolerance from 78.5% to 99.1%: definition, ablation, uncertainty',
      level: 'core',
      setup: 'A quantitative interviewer wants the metric defined, the gain decomposed and the uncertainty stated.',
      steps: [
        {
          id: 'icp-in-tolerance-1',
          kind: 'open',
          interviewer: 'What does in-tolerance mean, and how did you get from 78.5 to 99.1 percent?',
          modelAnswer: `A prediction is in tolerance if every phase has temperature within 10 degrees, duration within 15 percent and fan speed within one step of the ideal program. On a synthetic benchmark of 2,000 held-out loads with a simulated LLM, the old design was 78.5 percent in tolerance and the new one 99.1 percent.\n\nIt came in steps. Better history selection alone took the old design to 91.4 percent. The agent with the critic alone took it to 85.7. Both together reached 98.2, and the prior blend added the last 0.9 points.`,
          keyPoints: [
            'Within tolerance: 10 C, 15%, 1 fan step on every phase',
            'Ladder (synthetic, simulated LLM): 78.5, +history 91.4, agent only 85.7, agent+history 98.2, v3 99.1',
            'The two levers: evidence quality and verification',
            'Say synthetic and simulated in the first sentence',
          ],
          extra: "Counts on 2,000 cases: 99.1 percent is 1,982 in tolerance, 78.5 percent is 1,570. Reproduce with make eval; the claims register ids are A1 to A11.",
          code: { lang: "python", caption: "backend/evalkit/run_eval.py (v3), the ablation ladder in run_pair", source: "variants = {\n    \"v1\": (V1Pipeline(make_llm(provider, fault_scale, seed)), \"recent\"),\n    \"v1+rated_history\": (V1Pipeline(make_llm(provider, fault_scale, seed)), \"selected\"),\n    \"agent_only\": (V3Pipeline(make_llm(provider, fault_scale, seed), prior_blend=0.0), \"recent\"),\n    \"agent_no_blend\": (V3Pipeline(make_llm(provider, fault_scale, seed), prior_blend=0.0), \"selected\"),\n    \"v3\": (V3Pipeline(make_llm(provider, fault_scale, seed)), \"selected\"),\n    \"ml_only\": (MLOnlyPipeline(), \"selected\"),\n}" },
        },
        {
          id: 'icp-in-tolerance-2',
          kind: 'open',
          bridge: 'Right, which part of that ladder would you ship first, and why?',
          interviewer: 'Which part of that ladder would you ship first?',
          modelAnswer: `The history selection, because it is a low-risk query change: fetch the fifty most recent completed sessions, keep only well-rated ones, and take the five closest to the target load. On the synthetic benchmark with the simulated LLM it moved in-tolerance from 78.5 to 91.4 percent on its own, with no extra model cost.\n\nThe agent costs more per request, so I would gate it on a real-key run. Ablations have interactions, so the ladder is one path through the combinations, but the order I would ship follows risk and cost, not just effect size.`,
          keyPoints: [
            'History selection: SQL, no extra LLM cost, low risk',
            'Agent: more calls per request; gate on real-key evidence',
            'Ablation order matters; interactions exist',
            'Selection bias caveat: history contains only accepted sessions',
          ],
          extra: "Ablation is one path through a combinatorial space: gains from history and from the critic overlap, so their separate effects do not add (12.9 + 7.2 is not the whole story). Ship order is about risk and cost: history selection is SQL with no model cost.",
        },
        {
          id: 'icp-in-tolerance-3',
          kind: 'mcq',
          bridge: 'And: give me the uncertainty on 99.1 percent.',
          interviewer: 'The headline is 99.1 percent on 2,000 synthetic cases. What is its standard error, using sqrt(p(1-p)/n)?',
          options: [
            { text: 'About 0.21 percentage points', why: 'Correct. sqrt(0.991 x 0.009 / 2000) is about 0.0021. So an approximate 95 percent interval is about 98.7 to 99.5 percent, on the synthetic cases.' },
            { text: 'About 2.1 percentage points', why: 'Off by a factor of ten; check the square root.' },
            { text: 'About 0.009 percentage points', why: 'That is just 1 - p expressed oddly, not the standard error.' },
            { text: 'Zero, because the run is seeded and deterministic', why: 'Determinism removes rerun noise but not the sampling uncertainty of a finite set of 2,000 cases.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'icp-in-tolerance-4',
          kind: 'open',
          bridge: 'Skeptical probe: is 98.2 versus 99.1 a real difference?',
          interviewer: 'Is the gap between 98.2 and 99.1 percent real? How would you test it?',
          modelAnswer: `On this synthetic benchmark it is small: about 0.9 points, roughly two and a half standard errors if I treat the rates as independent, so suggestive only. Both systems ran on the same 2,000 cases, so a paired test is the right tool: McNemar looks only at the cases where they disagree, and a bootstrap over the cases gives an interval.\n\nI did not run either, so I do not build a claim on that gap. From 78.5 to 99.1 is about 20 points against a standard error of the difference under one point, more than twenty standard errors, so that one is not noise on this data.`,
          keyPoints: [
            '0.9 points is about 2.5 SE unpaired (sqrt(.982*.018/2000 + .991*.009/2000) = 0.37 points)',
            'McNemar on disagreements; bootstrap over cases; neither was run',
            '78.5 to 99.1 is 20.6 points; SE of the difference about 0.94 points; more than 20 SE (synthetic)',
            'Never invent a confidence interval you did not compute',
          ],
          pushbacks: [
            { challenge: "A 0.9 point gain at two standard errors is noise. Why keep the blend?", answer: "I would not defend it on that gap, and I said so. I kept it because it halves temperature error on the synthetic benchmark with the simulated LLM, about 1.94 to 0.99 degrees, which is a larger and clearer effect, and because it hedges against a bad LLM answer that slipped past the critic. The weight is a setting, and I would fit it on real feedback or remove it if it does not help." },
          ],
        },
      ],
      takeaway: 'Define the metric, walk the ablation ladder, quote the 0.21-point standard error, and name Goodhart before being asked.',
    },
    {
      id: 'icp-faults-3x',
      title: '99% versus 61% under 3x faults: what it proves and what it does not',
      level: 'deep',
      setup: 'The interviewer picks the robustness claim on your resume and asks what exactly was injected and why the new design held.',
      steps: [
        {
          id: 'icp-faults-3x-1',
          kind: 'open',
          interviewer: 'Your resume says you held 99 percent under 3x injected LLM faults where the old design fell to 61. Walk me through it.',
          modelAnswer: `I multiplied the simulated fault probabilities by zero, one, two and three and reran the same 2,000 held-out loads for both systems. At three times the faults, on the synthetic benchmark with the simulated LLM, the old design fell to 60.8 percent in tolerance and the new design held 99.2 percent.\n\nOne wording point: the resume says accuracy, but the measure is the share of predictions within tolerance, and it is synthetic. What it shows is that the verifying design degrades gracefully across fault rates, so the result does not depend on one assumed rate.`,
          keyPoints: [
            'Fault sweep x0, x1, x2, x3; same cases; paired',
            'Synthetic, simulated LLM: 60.8% (old) vs 99.2% (v3) at 3x',
            'Resume says "accuracy"; the metric is in-tolerance share',
            'Shows graceful degradation, not real-provider behaviour',
          ],
          extra: "Claims register A11: at 3x injected faults the baseline is 60.8 percent in tolerance and v3 is 99.2 percent, both synthetic with a simulated LLM.",
        },
        {
          id: 'icp-faults-3x-2',
          kind: 'open',
          bridge: 'Go on: what faults, and where do the rates come from?',
          interviewer: 'What exactly was injected, and where do the rates come from?',
          modelAnswer: `Five kinds of fault on the simulated LLM: malformed JSON at 6 percent, schema violations at 5, a missing phase at 3, a timeout at 3 and plausible nonsense at 4, which adds up to 21 percent per call at the baseline setting. They are assumptions in a fault profile in the code, not rates measured from a real model.\n\nSo three times means 18, 15, 9, 9 and 12 percent. The real value of the experiment is the shape: whether the design's accuracy falls off a cliff or degrades smoothly as the provider gets worse.`,
          keyPoints: [
            'Fault profile: 6, 5, 3, 3, 4 percent; assumptions, not measurements',
            'Times three: 18, 15, 9, 9, 12 percent',
            'The experiment tests the shape of degradation',
            '[confirm: whether the five faults are mutually exclusive draws or independent flags in the injector]',
          ],
        },
        {
          id: 'icp-faults-3x-3',
          kind: 'open',
          bridge: 'Follow-up on that: if faults are that frequent, how many requests ended up on the fallback tier?',
          interviewer: 'At 3x, roughly what share of requests ended on a non-LLM tier, and why was the result still 99 percent?',
          modelAnswer: `If the five rates simply add, the per-call failure probability at three times is about 63 percent. Three attempts all failing then has probability 0.63 cubed, about 25 percent, so roughly a quarter of requests would end on the regressor tier. That is arithmetic on my assumptions, not a measured share.\n\nAnd that explains why the result held: the tier they land on is the regressor, which on the synthetic data scores about 99.1 percent in tolerance by itself. So this experiment mostly shows that failover works and that the regressor is good on synthetic data, which is circular.`,
          keyPoints: [
            'Derived: p about 0.63; p^3 about 0.25; expected calls 1 + p + p^2 about 2.03',
            'Failover target is the regressor, which is strong on synthetic data (circular)',
            'The test shows the mechanism works; it does not show the LLM tier is valuable',
            '[confirm: measured non-LLM tier share at 3x from results.local.json fault_sweep before quoting]',
          ],
          pushbacks: [
            { challenge: "So your 99 percent under faults is just the regressor. What did the agent add?", answer: "On the synthetic data, mostly yes, and I said it first. What the agent adds is the mechanism: detect a bad answer, retry, fail over, keep serving, and the fault sweep shows that mechanism works at three times the faults. Whether the LLM tier adds accuracy over the regressor is unproven until a real-key run, because on this synthetic data the regressor alone is as good." },
          ],
        },
        {
          id: 'icp-faults-3x-4',
          kind: 'mcq',
          bridge: 'Push back: which claim from this experiment would be an overreach?',
          interviewer: 'Which statement overreaches given the fault sweep?',
          options: [
            { text: 'On a simulated LLM with injected faults, the verifying design degraded gracefully while the old design fell to 60.8 percent.', why: 'Defensible: names the data, the model and both systems.' },
            { text: 'The result does not rest on a single assumed fault rate.', why: 'Defensible: the sweep covers zero to three times.' },
            { text: 'Our system stays at 99 percent when a real provider degrades threefold.', why: 'Correct as the overreach. Real faults are correlated and different from the five injected types, and the result leans on a regressor that is circularly strong.' },
            { text: 'Failover to the regressor kept predictions in tolerance in the synthetic benchmark.', why: 'Defensible and honest about the mechanism.' },
          ],
          answerIndex: 2,
        },
        {
          id: 'icp-faults-3x-5',
          kind: 'open',
          bridge: 'What real failure mode would break that claim?',
          interviewer: 'What kind of real-world failure would your fault sweep not have shown you?',
          modelAnswer: `Correlated and regime-changing failures. In my injector each call fails independently, so retries help. A real outage or a model update fails every call for a period, so retries do not help, and what saves you is the circuit breaker and the failover. A silent model update that changes output style without raising errors would show up only in drift metrics, not as faults.\n\nSo I would add an outage window to the injector, test the breaker under it, and with a real key monitor rule-tier share, retry rate and critic rejection kinds, so I can see a provider degrading before chefs do.`,
          keyPoints: [
            'Independent faults vs correlated outages; retries help only the first',
            'Silent model drift is invisible to fault injection',
            'Add an outage window; test the breaker under it',
            'Monitor rule-tier share, retries and critic rejection kinds',
          ],
        },
      ],
      takeaway: 'Say the faults are assumptions, show that failover lands on a circularly strong regressor, and say accuracy means in-tolerance share.',
    },
    {
      id: 'icp-synthetic-honesty',
      title: 'Synthetic data and a simulated LLM: is it rigged?',
      level: 'deep',
      setup: 'This is the make-or-break integrity round. The interviewer has noticed that the resume numbers sit on a benchmark and wants to see whether you volunteer it.',
      steps: [
        {
          id: 'icp-synthetic-honesty-1',
          kind: 'open',
          interviewer: 'These numbers all come from your own benchmark with a fake LLM. Isn\'t that cheating?',
          modelAnswer: `It would be if I claimed anything about how Gemini or Claude would score, and I do not. With no API key during the evaluation, I needed something that behaves like an LLM prompt: it reads the history it is given, scales it to the target load with a slightly wrong exponent, 0.75 instead of 0.67, adds noise and injects faults. It is labelled simulated everywhere.\n\nThe point is the comparison. The same simulated model with the same seed and the same fault profile drives both the old pipeline and the new one, so what differs is the system around the model: history, critic, retries, failover and blend. That is what the benchmark measures.`,
          keyPoints: [
            'Labelled simulated everywhere; no claim about real model accuracy',
            'Same model, seed and faults for both systems; paired',
            'Simulator exponent 0.75 vs generator 0.67 mimics a model that is slightly wrong',
            'Resume does not say synthetic or simulated: say it aloud yourself',
          ],
          pushbacks: [
            { challenge: "A synthetic benchmark proves nothing about the real world.", answer: "It proves less, and I do not claim otherwise. It does show how the system behaves around an imperfect model under controlled faults: retries, failover, history selection, and the old design against the new one. It cannot show how accurate Gemini is on real combi-oven loads. I label every number from it, and the real-key run is what would convert it into evidence about the world." },
          ],
        },
        {
          id: 'icp-synthetic-honesty-2',
          kind: 'open',
          bridge: 'Follow-up: where is the evaluation circular?',
          interviewer: 'Where is the evaluation circular?',
          modelAnswer: `In several places, and I would list them. The ideal program comes from my own generator rule, mass to the 0.67 with my temperature, fan and humidity adjustments. The simulated model scales with a nearby exponent. The regressor is trained on sessions from that rule and tested on loads from the same generator with a different seed, so its near-perfect synthetic score shows only that it learned the rule.\n\nThere is also Goodhart: I defined the tolerance thresholds and then optimised against them, with no sensitivity analysis. So the numbers show system behaviour under stated assumptions, not discovery about real ovens.`,
          keyPoints: [
            'Truth, simulated LLM and regressor come from the same generator family',
            'Regressor synthetic temperature error 0.227 C shows it learned the rule',
            'Tolerance thresholds are author definitions; no sensitivity analysis',
            'Reproducible by one command; real key and chef feedback are the next evidence levels',
          ],
          extra: "Generator ingredients: 11 real recipes in canonical units, log-normal weights around 2 kg, about six pieces per kg, mass^0.67 time, 70 percent careful chefs (small noise, rated 4 or 5) and 30 percent careless ones (large noise, 15 percent chance of a gross mistake, rated 3 or lower). Training seed 7 and evaluation seed 1234.",
        },
        {
          id: 'icp-synthetic-honesty-3',
          kind: 'open',
          bridge: 'Staying with that: then what is a legitimate claim, and what changes with a real key?',
          interviewer: 'What can you legitimately claim, and what changes when you plug in a real key?',
          modelAnswer: `Under stated fault assumptions on a synthetic benchmark, the added machinery improves in-tolerance share and removes gross errors against the old design, and the system fails over cleanly. The tests, the concurrency fix and the load-test method are real code behaviour.\n\nWith a real key, everything labelled simulated gets replaced by measurements: fault rates, accuracy, latency, cost. The harness takes a provider flag, so the same cases and scoring run. I would compare a fast Gemini model and a small Claude model on gross error, in-tolerance, latency percentiles and cost per thousand requests, then log chef-approved settings as real ground truth.`,
          keyPoints: [
            'Claim: relative improvement under stated assumptions, and real engineering behaviour',
            'Real key replaces fault rates, accuracy, latency and cost with measurements',
            'Same harness and scoring; provider flag',
            'Real-provider code is tested only with fakes; the key path is unverified',
          ],
        },
        {
          id: 'icp-synthetic-honesty-4',
          kind: 'mcq',
          bridge: 'Be straight with me: pick the statement you could say to a client.',
          interviewer: 'Which sentence is the most defensible to say to a client?',
          options: [
            { text: 'The system is 99.1% accurate on real recipes.', why: 'Drops the synthetic label and implies real-world accuracy.' },
            { text: 'Gemini gets 99% of cooking programs right.', why: 'No Gemini run was done; the model was simulated.' },
            { text: 'The system reduced food waste for the client.', why: 'No production or waste data exists in the sources.' },
            { text: 'On a synthetic benchmark with a simulated LLM and injected faults, the new design kept 99.1% of predictions in tolerance against 78.5% for the old one.', why: 'Correct. It names the data, the model, the metric and both systems and makes no production claim.' },
          ],
          answerIndex: 3,
        },
        {
          id: 'icp-synthetic-honesty-5',
          kind: 'open',
          bridge: 'Trap: your resume does not say synthetic. Why not?',
          interviewer: 'Your resume does not mention that these are synthetic. Why not, and does that bother you?',
          modelAnswer: `It was a space decision on a one-page resume, and I agree it is better with the words in. I will change the resume. In an interview I put the label in the same sentence as the number every time, because a number without its label is the thing that gets people into trouble.\n\nThe label also helps me: it lets me say what I know, which is how the system behaves under controlled faults, and what I do not, which is real model accuracy.`,
          keyPoints: [
            'Own it: do not blame the format; say you will add the label',
            'Update the resume: "on a synthetic benchmark with a simulated LLM"',
            'Label in the same sentence, every time',
            '[confirm: whether the client or UnternehmerTUM ever saw these numbers framed as production results]',
          ],
        },
      ],
      takeaway: 'Own the missing label, list the circular spots yourself, and say what a real key would replace.',
    },
    {
      id: 'icp-throughput',
      title: 'Throughput 24-30x: where it came from',
      level: 'core',
      setup: 'The interviewer takes your throughput claim and asks you to decompose it and check it against theory.',
      steps: [
        {
          id: 'icp-throughput-1',
          kind: 'open',
          interviewer: 'You say throughput went up 24 to 30 times. Explain.',
          modelAnswer: `On an in-process load test with a simulated 150 millisecond LLM and 32 concurrent requests, the old-style handler did about 6 requests per second and the new service did well over a hundred. Over three runs the speedup was 29.6, 24.9 and 23.7 times, a mean of 26.1, and I quote the range, never the best run.\n\nIt comes from three changes: moving the model call off the event loop, a two-layer cache, and request coalescing. These numbers describe the system around the model, not Gemini's latency.`,
          keyPoints: [
            'Simulated 150 ms LLM; 32 concurrent; in-process ASGI test',
            'Old 5.6-5.9 rps; v3 about 140-175 rps (three-run table in the deep dive; not in the claims register); speedups 29.6x, 24.9x, 23.7x (mean 26.1x, register L1)',
            'Quote the range; resume range is 24-30x',
            'Not a deployed-server measurement',
          ],
          extra: "Weights 1/(i+1) over 66 combinations are a Zipf-style skew: a handful of loads account for most requests. That is the single biggest assumption behind the cache gain.",
          code: { lang: "python", caption: "backend/evalkit/loadtest.py (v3), the traffic generator behind the load test", source: "def traffic(n: int, recipe_ids: list[int], seed: int = 5) -> list[dict]:\n    rng = random.Random(seed)\n    weights = [1 / (i + 1) for i in range(len(TYPICAL_BATCHES_KG) * len(recipe_ids))]\n    combos = [(rid, kg) for rid in recipe_ids for kg in TYPICAL_BATCHES_KG]\n    rng.shuffle(combos)\n    picks = rng.choices(combos, weights=weights, k=n)\n    return [{\"recipe_id\": rid, \"weight\": kg, \"pieces\": round(kg * synthetic.PIECES_PER_KG)} for rid, kg in picks]" },
        },
        {
          id: 'icp-throughput-2',
          kind: 'open',
          bridge: 'Next: how much of that is the cache and how much is the threading?',
          interviewer: 'How much of that gain is the cache and how much is the thread change?',
          modelAnswer: `I measured them separately. Moving the call to a worker thread with no cache gave about 53 to 56 requests per second on the simulated model, roughly ten times the old handler. Adding the cache and coalescing took it well beyond that.\n\nThe thread gain does not depend on traffic. The cache gain depends on my assumed traffic mix, a skewed mix over six batch sizes and 11 recipes, so if real traffic repeats less the cache part shrinks and the thread part stays.`,
          keyPoints: [
            'Threads only: 52.6-56.3 rps (about 10x, register L6); full: about 140-175 rps (deep dive table, not in the register)',
            'Thread gain independent of traffic; cache gain depends on assumed Zipf mix',
            'Isolating row prevents "it is just caching"',
            'All with a simulated 150 ms model',
          ],
          pushbacks: [
            { challenge: "A tenfold gain from threads is trivial: you swapped a blocking call for a thread on a fake 150 ms model.", answer: "True, and it is a simple fix: that is the point, the original code serialised everything by accident. The simulated model matters for the absolute numbers, but the mechanism is real: one request at a time versus many in flight. What I would not claim is a particular throughput for a real server with a real model, only that blocking calls inside an async handler are a defect that I measured and fixed." },
          ],
        },
        {
          id: 'icp-throughput-3',
          kind: 'mcq',
          bridge: 'Different angle: check your own number. 32 requests in flight, baseline throughput 5.9 requests per second.',
          interviewer: "By Little's law, what average time in the system do you expect for the baseline?",
          options: [
            { text: 'About 150 milliseconds', why: 'That is service time, not time in the system; with a serial server and 32 in flight, waiting dominates.' },
            { text: 'About 5.4 seconds', why: 'Correct. W = L / lambda = 32 / 5.9 = 5.42 s, and the measured baseline median was about 5.40 s on the simulated LLM. The extra time over 150 ms is queueing.' },
            { text: 'About 0.18 seconds', why: 'That is 1 over the throughput, the spacing between completions, not the time each request spends in the system.' },
            { text: 'About 190 seconds', why: 'That multiplies 32 by 5.9 instead of dividing.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'icp-throughput-4',
          kind: 'open',
          bridge: 'Skeptical probe: is that speedup real, or did you pick a flattering test?',
          interviewer: 'Is that speedup real, or did you design a test that flatters you?',
          modelAnswer: `Part of the baseline gap is structural and real: a blocking call inside an async handler really does serialise requests, and the serial ceiling is about 6.5 requests per second for a 154 millisecond mean service time, which matches the measured 5.6 to 5.9. So I am not inventing the baseline.\n\nWhat I would not claim is the absolute number. The model is simulated, the traffic mix is my assumption, the test is in-process with no network, and the driver is closed-loop, so it understates latency under overload. The honest summary is a large relative gain under stated assumptions, with the threading part robust and the cache part traffic dependent.`,
          keyPoints: [
            'Baseline matches theory: about 6.5 rps serial ceiling vs 5.6-5.9 measured (simulated LLM)',
            'Absolute numbers depend on simulated model, assumed traffic, in-process test',
            'Closed-loop driver: coordinated omission under overload',
            'Quote the range, never the best run',
          ],
          extra: "Serial ceiling arithmetic: a log-normal with a 150 ms median and sigma 0.25 has mean about 154.8 ms, so one-at-a-time service gives about 6.5 requests per second; measured baseline was 5.6 to 5.9, which is the check that the baseline is serial and not otherwise broken.",
        },
        {
          id: 'icp-throughput-5',
          kind: 'open',
          bridge: 'How would you test this properly?',
          interviewer: 'How would you load test this properly before launch?',
          modelAnswer: `I would run an open-loop test with a fixed arrival rate against a deployed instance, because a closed-loop driver sends less when the system slows and hides overload. I would use a realistic traffic mix taken from real request logs, a real model or a latency distribution recorded from one, and several repeated runs with the range reported. I would watch p50, p95 and p99 with enough samples, since 400 requests leave about four points above p99.\n\nAnd I would test failure shapes too: provider slow, provider down, and Redis down, to see the breaker, the failover and the cache bypass work under load.`,
          keyPoints: [
            'Open-loop constant arrival rate; deployed instance; realistic mix from logs',
            'Real or recorded latency distribution; repeat runs; report the range',
            'Enough samples for p99',
            'Test provider slow, provider down and Redis down',
          ],
        },
      ],
      takeaway: 'Decompose the gain (threads about 10x, cache the rest), check Little\'s law aloud, and quote the range with the simulated label.',
    },
    {
      id: 'icp-p95',
      title: 'p95 from about 7 s to 0.5 s: percentiles, queueing and sample size',
      level: 'core',
      setup: 'The interviewer picks the latency bullet and tests whether you understand what p95 is, why the old one was so slow, and how much to trust it.',
      steps: [
        {
          id: 'icp-p95-1',
          kind: 'open',
          interviewer: 'Your resume says p95 latency went from about 7 seconds to 0.5 seconds at 32 concurrent requests. What does that mean?',
          modelAnswer: `It is the 95th percentile of request latency in my in-process load test with a simulated 150 millisecond LLM and 32 requests in flight. Over three runs the old-style handler's p95 was 5.9 to 8.4 seconds, so about 7 is the middle of that range, and the new service's p95 was 0.49 to 0.60 seconds.\n\nSo 95 percent of requests finished faster than that value. It is a simulated-model number for the system around the model, not a production latency, and with a real Gemini call the model time would dominate.`,
          keyPoints: [
            'p95 = 95% of requests are faster than this',
            'Simulated 150 ms LLM, 32 in flight: old 5.9-8.4 s, new 0.49-0.60 s over three runs',
            '"About 7 s" is the middle of the old range; say the range if pressed',
            'Not a production latency',
          ],
          code: { lang: "python", caption: "backend/evalkit/loadtest.py (v3), drive: a closed-loop driver with a semaphore of 32", source: "async def drive(app, reqs: list[dict], concurrency: int) -> dict:\n    lat: list[float] = []\n    sem = asyncio.Semaphore(concurrency)\n    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url=\"http://t\", timeout=120) as c:\n        async def one(body):\n            async with sem:\n                t0 = time.perf_counter()\n                r = await c.post(\"/api/predictions/\", json=body)\n                lat.append((time.perf_counter() - t0) * 1000)\n        t0 = time.perf_counter()\n        await asyncio.gather(*(one(b) for b in reqs))\n        wall = time.perf_counter() - t0\n    return {\"rps\": round(len(reqs) / wall, 1), \"p95_ms\": round(percentile(lat, 0.95), 1)}" },
        },
        {
          id: 'icp-p95-2',
          kind: 'open',
          bridge: 'Right, the model takes 150 milliseconds. Why was the old p95 six to eight seconds?',
          interviewer: 'If the model takes 150 ms, why was the old p95 several seconds?',
          modelAnswer: `Queueing. The old handler's blocking call let only one request run at a time, and the load test keeps 32 in flight. Each request therefore waits for those ahead of it: about 32 times 155 milliseconds is roughly five seconds of queueing before its own 150 milliseconds of work. Little's law agrees: 32 in flight divided by 5.9 requests per second is 5.4 seconds, and the measured median on the simulated model was 5.40.\n\nSo it was not that each call was slow. It was that the system could do only one at a time.`,
          keyPoints: [
            'Serial service plus 32 in flight means each waits for about 31 others',
            'Little: W = L / lambda = 32 / 5.9 = 5.42 s vs measured median 5.40 s (simulated LLM)',
            'p95 above median because of variance in service time and queue order',
            'The fix removed the serialisation, not the model latency',
          ],
          extra: "Little's law: L = lambda x W, valid for any stable system. 32 in flight at 5.9 req/s gives W = 5.42 s, against a measured baseline median of 5.40 s on the simulated model. For the new service at about 140 to 175 req/s the same law gives a mean time in system of roughly 0.18 to 0.23 s (derived, not measured).",
          pushbacks: [
            { challenge: "You derived W from the measured throughput, so Little's law is circular. It cannot validate anything.", answer: "It is not a proof, it is a consistency check. Throughput and latency are measured separately, so if they had not matched, something in the harness would have been wrong, for example a hidden queue or dropped requests. They matched, so I trust that the test is measuring what I think. It does not say anything about real traffic." },
          ],
        },
        {
          id: 'icp-p95-3',
          kind: 'code-fill',
          bridge: 'Follow-up on that: show me how you computed the percentile.',
          interviewer: 'Fill in the missing length so the index is floor(q times n), clamped to the last element.',
          lang: 'python',
          template: `def percentile(vals, q):
    s = sorted(vals)
    return s[min(len(s) - 1, int(math.floor(q * ___)))] if s else 0.0`,
          blanks: [['len(s)', 'len(vals)']],
          explanation: 'It sorts the latencies and takes the value at fraction q of the list, a nearest-rank style estimate. Fine for a load test, noisy for p99 with few samples.',
        },
        {
          id: 'icp-p95-5',
          kind: 'open',
          bridge: 'How much should I trust p95 and p99 from 400 requests?',
          interviewer: 'You ran 400 requests. How much should I trust p95 and especially p99?',
          modelAnswer: `p95 is reasonable with 400 samples because it rests on about twenty requests above it, but I would still quote a range across repeated runs, which is why I report 0.49 to 0.60 and not one number. p99 rests on about four samples, so I treat it as indicative only.\n\nTo trust tail latency I would run far more requests, use an open-loop driver, and keep histograms, not averages, so that I can aggregate across replicas. In production metrics I use Prometheus histograms, and I remember that histogram_quantile is only as accurate as the bucket boundaries I chose.`,
          keyPoints: [
            '400 samples: p95 about 20 points above; p99 about 4',
            'Quote the range across runs',
            'Histograms aggregate across replicas; averages hide tails',
            'histogram_quantile accuracy depends on bucket edges',
          ],
        },
      ],
      takeaway: 'Give the range, explain the old p95 as queueing with Little\'s law, and say p99 on 400 samples is indicative only.',
    },
    {
      id: 'icp-llm-calls',
      title: 'About 80% fewer LLM calls: how it was counted',
      level: 'core',
      setup: 'The interviewer takes the cost bullet and asks how the reduction was measured and whether it would survive different traffic.',
      steps: [
        {
          id: 'icp-llm-calls-1',
          kind: 'open',
          interviewer: 'You say you cut LLM calls by about 80 percent. How was that measured?',
          modelAnswer: `In the in-process load test with a simulated model, I counted model calls. For 400 requests the old handler made 400 calls, one per request. The new service made 72 to 77 across runs, which is about 81 to 82 percent fewer, so I say about 80. Scaled to a thousand requests, that is roughly a thousand calls down to under two hundred.\n\nThe calls are measured counts. The reduction comes from the cache, which served about 76 to 77 percent of requests, and from coalescing, where requests for the same key in flight share one call.`,
          keyPoints: [
            '400 calls to 72-77 on 400 requests (simulated LLM, assumed traffic): about 81-82% fewer',
            'Call counts are measured; dollars are modelled with placeholder prices',
            'Mechanisms: cache hit rate 76-77%, plus coalescing',
            'Resume says about 80%: conservative',
          ],
          extra: "The report scales to 1,000 requests: 1,000 calls to 192, about 81 percent fewer. Calls are measured; dollars use assumed 2,500 input and 400 output tokens and a placeholder price of 0.003 dollars per thousand tokens.",
          code: { lang: "python", caption: "backend/evalkit/report.py (v3), lines 99-101: calls per thousand requests and the modelled cost", source: "c1 = v1l[\"llm_calls\"] / lt[\"requests\"] * 1000\nc3 = v3l[\"llm_calls\"] / lt[\"requests\"] * 1000\nusd = lambda calls: calls * (TOKENS_IN + TOKENS_OUT) / 1000 * USD_PER_1K" },
        },
        {
          id: 'icp-llm-calls-2',
          kind: 'open',
          bridge: 'Follow-up: that depends entirely on how repetitive the traffic is. What traffic did you assume?',
          interviewer: 'That depends on how repetitive the traffic is. What mix did you use?',
          modelAnswer: `A skewed mix over six typical batch sizes and 11 recipes, which is 66 distinct keys, with Zipf-style weights so a few combinations dominate. That is my assumption, not real traffic. With 66 keys and 400 requests the highest possible hit rate is about 83.5 percent, since each key must miss once, and the measured 76 to 77 percent sits just below that ceiling.\n\nSo the number says: if real kitchens repeat a small set of loads, the cache removes most calls. If traffic is close to unique, the saving would be much smaller. I would not claim a real saving without real request logs.`,
          keyPoints: [
            '6 batch sizes x 11 recipes = 66 keys; Zipf-like weights; assumption',
            'Ceiling: 1 - 66/400 = 83.5%; measured 76-77%',
            'Unique traffic means little saving',
            'Need real request logs before claiming savings',
          ],
        },
        {
          id: 'icp-llm-calls-3',
          kind: 'mcq',
          bridge: 'Let me narrow that: what if every request were unique?',
          interviewer: 'If every request had a different cache key, what would the call reduction be from the cache and coalescing?',
          options: [
            { text: 'Still about 80 percent because the cache is two-layer', why: 'The number of layers does not create hits; repeated keys do.' },
            { text: 'About 50 percent because coalescing halves the calls', why: 'Coalescing only merges identical in-flight keys.' },
            { text: 'Close to zero: there are no hits and no duplicates in flight to share', why: 'Correct. Both mechanisms need repeated keys. The saving is a property of the traffic, not of the code alone.' },
            { text: 'Negative, because the cache adds extra calls', why: 'A cache lookup does not add model calls.' },
          ],
          answerIndex: 2,
        },
        {
          id: 'icp-llm-calls-4',
          kind: 'open',
          bridge: 'I am not convinced: the key rounds weight to 0.25 kg. Isn\'t serving a cached program for a different load a correctness bug?',
          interviewer: 'The cache key rounds weight to a quarter kilogram. Isn\'t serving a cached program for a slightly different load wrong?',
          modelAnswer: `It is a trade-off. Rounding to 0.25 kilograms means 0.77 and 0.75 kilograms share an answer. Under the mass to the 0.67 rule, a quarter-kilo step on a 2 kilogram load changes the time by about 8 percent, inside my 15 percent duration tolerance, and the chef reviews the program anyway.\n\nThere is also staleness: nothing invalidates the cache when a rating arrives, so an answer lives for its ten minutes. I picked the bucket width by judgement, not from data.`,
          keyPoints: [
            'Key: recipe, weight rounded to 0.25 kg, pieces',
            'Trade-off: hit rate vs fidelity; width chosen by judgement',
            'TTL 10 min; no invalidation on new feedback',
            'Arithmetic: 12% weight step is about 8% time under mass^0.67 (derived, assumption-based)',
          ],
          pushbacks: [
            { challenge: "Rounding weight to a quarter kilogram means you serve the wrong program. That is a correctness bug for the sake of a metric.", answer: "It is a trade-off and the width is a judgement, not a measurement. Under the mass to the 0.67 rule a quarter kilo step on a 2 kg load moves the time by about 8 percent, which is inside my 15 percent duration tolerance, and the chef reviews the program anyway. But you are right that I have not validated the bucket against real acceptance, so I would make it a setting and tune it on real data, or shrink it." },
          ],
        },
        {
          id: 'icp-llm-calls-5',
          kind: 'open',
          bridge: 'So how much money did that save?',
          interviewer: 'So how much money did that save the client?',
          modelAnswer: `I cannot give a real figure and I would not make one up. The call counts are measured on a simulated model, but the dollars in my report use assumed token counts, 2,500 in and 400 out, and a placeholder price per thousand tokens, so they are a model of cost, not a bill. The ratio, about 80 percent fewer calls, would hold under real prices if the traffic mix held, but the amount would not.\n\nTo give a real figure I would need real request logs, the real provider price and the real hit rate, and then I would report calls, tokens and dollars separately.`,
          keyPoints: [
            'Calls measured; dollars modelled (2,500 in + 400 out tokens, placeholder price)',
            'No real savings figure exists; say so',
            'Ratio would survive real prices; amount would not',
            'Never quote the placeholder dollars as real',
          ],
        },
      ],
      takeaway: 'Counts are measured on a simulated model under an assumed mix; dollars are a model; savings depend on repeated traffic.',
    },
    {
      id: 'icp-cache-coalescing',
      title: 'The two-layer cache and request coalescing',
      level: 'core',
      setup: 'A backend interviewer wants the cache design, the failure behaviour of Redis and the mechanism of coalescing.',
      steps: [
        {
          id: 'icp-cache-coalescing-1',
          kind: 'open',
          interviewer: 'Describe the two-layer cache. What happens when Redis is down?',
          modelAnswer: `The first layer is an in-process TTL cache, 512 entries and ten minutes. The second is an optional shared Redis layer, checked on a first-layer miss, and a Redis hit is promoted into the first layer. The key is the recipe, the weight rounded to 0.25 kilograms and the piece count.\n\nIf Redis fails, the error is caught, counted in a metric and the request goes on to compute, because a cache outage must never fail a prediction. The Redis client has short socket timeouts of a quarter second so a dead server cannot stall requests, and a test uses a client that always raises. I only tested Redis through a fake, not a real server.`,
          keyPoints: [
            'L1 in-process TTL 512 / 10 min; L2 Redis optional; promote on L2 hit',
            'Redis errors caught and counted; prediction still succeeds',
            'Socket timeouts 0.25 s; fakeredis in tests, no real Redis run',
            'Only llm and ml tiers are cached',
          ],
          extra: "Tier caching rule: only llm and ml answers are cached because the rule tier is degraded. The key rounds weight to 0.25 kg. TTL bounds staleness to ten minutes; there is no invalidation when feedback arrives. Redis is tested only through a fake client, never a real server.",
        },
        {
          id: 'icp-cache-coalescing-2',
          kind: 'open',
          bridge: 'Okay, what is request coalescing, and how is it different from the cache?',
          interviewer: 'What is request coalescing, and how is it different from the cache?',
          modelAnswer: `If several identical requests arrive while the first is still computing, the others wait for that result instead of each calling the model. I keep a dictionary of in-flight futures keyed by the cache key. The first caller, the leader, creates a future, runs the work and sets the result. Followers find the existing future and await it.\n\nThe cache helps after an answer exists. Coalescing helps during the first computation, which is the cache stampede or thundering herd case. It is the same idea as singleflight in Go's sync package. In the load test with a simulated model, 36 of 400 requests shared an in-flight computation, and that depends on my assumed traffic.`,
          keyPoints: [
            'Dict of in-flight futures; leader computes; followers await',
            'Cache covers after; coalescing covers during the first computation',
            'Same idea as Go singleflight',
            '36 of 400 shared in-flight work (simulated, assumed mix)',
          ],
          code: { lang: "python", caption: "ChefPulse SingleFlight.do (from the deep dive): leader computes, followers await the shared future", source: "async def do(self, key, fn):\n    existing = self._inflight.get(key)\n    if existing is not None:\n        coalesced_requests_total.inc()\n        return await asyncio.shield(existing), True\n    fut = asyncio.get_running_loop().create_future()\n    self._inflight[key] = fut\n    try:\n        result = await fn()\n        fut.set_result(result)\n        return result, False\n    except BaseException as e:\n        fut.set_exception(e)\n        fut.exception()\n        raise\n    finally:\n        self._inflight.pop(key, None)" },
        },
        {
          id: 'icp-cache-coalescing-3',
          kind: 'code-fill',
          bridge: 'And: two details matter. Fill them in.',
          interviewer: 'Fill in the call that protects the shared future from a cancelled follower, and the call that always clears the in-flight entry.',
          lang: 'python',
          template: `return await asyncio.___(existing), True
...
finally:
    self._inflight.___(key, None)`,
          blanks: [['shield'], ['pop']],
          explanation: 'asyncio.shield stops cancelling one follower from cancelling the future that the others still await. pop in a finally removes the key whether the work succeeded or failed, so the next request starts fresh.',
        },
        {
          id: 'icp-cache-coalescing-4',
          kind: 'code-bug',
          bridge: 'Push back: a teammate wants a higher hit rate. Review this change.',
          interviewer: 'A teammate wants to cache every tier to raise the hit rate. What is wrong with this change?',
          code: {
            lang: 'python',
            source: `res = await self.agent.run(ctx)
result = {"source": res.source, "tier": res.tier, "validated_phases": validated}
# raise the hit rate: cache every tier
if res.tier in ("llm", "ml", "rule"):
    cache_agent.set(recipe.id, weight, pieces, result)`,
            caption: 'A tempting change, not the shipped code',
          },
          bugLines: [4],
          explanation: 'The rule tier is a degraded answer produced when the LLM and regressor failed. Caching it keeps serving that answer for the whole ten-minute TTL after the outage is over. The shipped code caches only the llm and ml tiers.',
          fixedSource: `res = await self.agent.run(ctx)
result = {"source": res.source, "tier": res.tier, "validated_phases": validated}
# the rule tier is degraded; caching it would outlive the outage
if res.tier in ("llm", "ml"):
    cache_agent.set(recipe.id, weight, pieces, result)`,
        },
        {
          id: 'icp-cache-coalescing-5',
          kind: 'open',
          bridge: 'What if the leader fails, or you run ten replicas?',
          interviewer: 'What happens to the followers if the leader fails, and what changes with ten replicas?',
          modelAnswer: `Followers get the same exception, and the next request tries again, because the finally block clears the key. A test with four concurrent callers where the work raises once shows one underlying call, four errors and a later success. One bad request fails every follower, which is right for an outage and wrong for a one-off blip. Leader cancellation is an edge I would test more.\n\nWith ten replicas each has its own in-flight map, so the same key can compute ten times at once. Redis shares finished answers only. Cross-replica coalescing would need a lock, which I did not build.`,
          keyPoints: [
            'Failure shared once; key cleared; next call retries',
            'Test: 4 callers, 1 underlying call, all see error, later call succeeds',
            'Per-process in-flight map: replicas do not coalesce with each other',
            'Cross-replica coalescing needs a lock or lease; not built',
          ],
          pushbacks: [
            { challenge: "Why not use a Redis lock for cross-replica coalescing right now? Isn't the duplicated work your own point?", answer: "Because of cost against benefit. A distributed lock adds a dependency and a new failure mode to the request path, with leases, expiry and the risk of a stuck lock, for a saving I have not measured on real traffic. Redis already shares the finished answers. If real traffic showed many replicas computing the same key at once, I would add it, with a short lease and a fall-through when the lock is unavailable." },
          ],
        },
      ],
      takeaway: 'Layer 1, layer 2, leader and followers; cache only good tiers; say that coalescing is per process.',
    },
    {
      id: 'icp-event-loop',
      title: 'Off the event loop: what it means and why it worked',
      level: 'warmup',
      setup: 'The interviewer picks "moving LLM calls off the event loop" and checks you understand it from first principles.',
      steps: [
        {
          id: 'icp-event-loop-1',
          kind: 'open',
          interviewer: 'What does moving LLM calls off the event loop mean, and why did it matter?',
          modelAnswer: `An async server like FastAPI on uvicorn runs many requests on one thread, and a request only yields control at an await. The first version declared async def, but inside it called the Gemini SDK's synchronous generate_content. That call has no suspension point, so the whole thread was stuck for the model's latency and no other request could run, even one needing microseconds.\n\nI moved the blocking call to a worker thread with asyncio.to_thread, so the loop stays free while the thread waits on the network. On a load test with a simulated 150 millisecond model that alone took throughput from about 6 to about 53 to 56 requests per second.`,
          keyPoints: [
            'Event loop yields only at await',
            'Sync SDK call inside async def blocks everything',
            'Fix: asyncio.to_thread, or an async client',
            'Threads alone: about 6 to 53-56 rps (simulated 150 ms LLM)',
          ],
          code: { lang: "python", caption: "ChefPulse blocking call fix (from the deep dive and topic): run the SDK call in a worker thread", source: "async def predict_phases(self, prompt: str):\n    response = await asyncio.to_thread(self.model.generate_content, prompt, generation_config=cfg)\n    raw_output = response.text\n    return self._parse_ai_response(raw_output)" },
        },
        {
          id: 'icp-event-loop-2',
          kind: 'code-bug',
          bridge: 'Next: which line blocks?',
          interviewer: 'Which line blocks the event loop?',
          code: {
            lang: 'python',
            source: `async def predict_phases(self, prompt: str):
    response = self.model.generate_content(prompt, generation_config=cfg)
    raw_output = response.text
    return self._parse_ai_response(raw_output)`,
            caption: 'v1.5 predictor, condensed',
          },
          bugLines: [2],
          explanation: 'generate_content is synchronous, so the loop is held for the whole network call. Fix: response = await asyncio.to_thread(self.model.generate_content, prompt, generation_config=cfg).',
          fixedSource: `async def predict_phases(self, prompt: str):
    response = await asyncio.to_thread(self.model.generate_content, prompt, generation_config=cfg)
    raw_output = response.text
    return self._parse_ai_response(raw_output)`,
        },
        {
          id: 'icp-event-loop-3',
          kind: 'open',
          bridge: 'Follow-up on that: Python has a GIL. Why do threads help at all?',
          interviewer: 'Python has a GIL. Why do threads help here?',
          modelAnswer: `The GIL lets only one thread run Python bytecode at a time, but a thread waiting on network I/O or sleeping releases it. The model call is almost all waiting, so threads overlap well. For CPU-bound work you need processes or native code that releases the lock.\n\nA test proves the overlap: five fake calls of 0.2 seconds each must finish in under 0.6 seconds, where serial would take a second. YOLO inference is a partial case, since the heavy parts run in native code, but I did not stress that path with concurrency.`,
          keyPoints: [
            'GIL released during I/O waits',
            'CPU-bound work needs processes',
            'Test: five 0.2 s calls finish under 0.6 s',
            'YOLO thread safety was not stress-tested',
          ],
          pushbacks: [
            { challenge: "The GIL means threads are useless in Python. You just added overhead.", answer: "Not for this workload. The GIL is released while a thread waits on network I/O, and the model call is almost all waiting. A test with five fake calls of 0.2 seconds finishing under 0.6 seconds shows the overlap, and the load test with a simulated model showed the tenfold effect. For CPU-bound work you would be right, and I would use processes or native code." },
          ],
        },
        {
          id: 'icp-event-loop-5',
          kind: 'open',
          bridge: 'What are the limits of that fix?',
          interviewer: 'What are the limits of putting blocking calls in threads?',
          modelAnswer: `The pool is bounded, so throughput tops out at roughly the number of workers divided by the call time. In my no-cache run on the simulated 150 millisecond model throughput was about 53 to 56 requests per second, which by Little's law is around eight to nine calls in flight.\n\nAnother limit is timeouts: wait_for around a thread-backed call cancels the await but cannot kill the thread, so a timeout leaves that worker busy until the call returns. That one is my general knowledge, not something I measured. And a genuinely async client would be better than threads, since it avoids both the pool bound and the stuck-worker problem.`,
          keyPoints: [
            'Default executor bounded: min(32, cpu + 4)',
            'Little: 54 rps x 0.155 s is about 8-9 calls in flight (simulated)',
            'A timeout does not stop the underlying thread',
            'Prefer a native async client where one exists',
          ],
          extra: "asyncio.to_thread uses the loop's default executor, bounded at min(32, os.cpu_count() + 4) threads in current CPython. A wait_for timeout cancels the awaiting task but a running thread cannot be interrupted, so the worker stays busy until the SDK call returns. A truly async client avoids both limits.",
        },
      ],
      takeaway: 'Yield points, to_thread, why the GIL does not matter for I/O, and the bounded pool and stuck-thread limits.',
    },
    {
      id: 'icp-debug-pool',
      title: 'Debug: the connection-pool deadlock',
      level: 'deep',
      setup: 'The interviewer asks for the hardest bug you found. This is the strongest story: a hang, a stack dump, a mechanism and a regression test written first.',
      steps: [
        {
          id: 'icp-debug-pool-1',
          kind: 'open',
          interviewer: 'Tell me about the hardest bug you found on this project.',
          modelAnswer: `When I raised concurrency in the load test it hung. Instead of guessing I dumped thread stacks with faulthandler, and the event loop thread was sitting inside SQLAlchemy's pool checkout. The route kept its database connection open while it awaited the agent, so with more concurrent requests than pool connections, new requests blocked the loop waiting for a connection, and the requests holding connections could not resume to release them.\n\nThe fix was to load what I need, release the connection, and only then wait on the model. I reproduced it first with a pool of two connections and twelve simultaneous requests, wrote a test that timed out, and then made it pass.`,
          keyPoints: [
            'Evidence: faulthandler stack dump showed the loop blocked in pool checkout',
            'Cause: connection held across an await; waiters block the loop that holders need',
            'Repro: pool size 2, 12 concurrent requests; failing test first',
            '[confirm: whether you worked alone on it or paired with a teammate]',
          ],
          extra: "Mechanism in order: the query checks out a pooled connection and opens a transaction; the route awaits the slow agent while holding it; more concurrent requests than pool slots make new requests block inside pool checkout, which blocks the event loop thread itself; the holders cannot resume to release. faulthandler's dump_traceback_later is what exposed the loop thread sitting in checkout.",
          code: { lang: "python", caption: "Condensed route before the fix (from the deep dive): the connection is held across the await", source: "async def create_prediction(body, db: Session = Depends(get_session)):\n    recipe = db.query(Recipe).filter(Recipe.id == body.recipe_id).first()\n    result = await _orchestrator.run(db, recipe, body.weight, body.pieces)\n    return result" },
        },
        {
          id: 'icp-debug-pool-2',
          kind: 'code-bug',
          bridge: 'Follow-up: here is the route. Where is the problem?',
          interviewer: 'Find the line where the route holds a resource it should not be holding.',
          code: {
            lang: 'python',
            source: `async def create_prediction(body, db: Session = Depends(get_session)):
    recipe = db.query(Recipe).filter(Recipe.id == body.recipe_id).first()
    result = await _orchestrator.run(db, recipe, body.weight, body.pieces)
    return result`,
            caption: 'Condensed route before the fix',
          },
          bugLines: [3],
          explanation: 'The query on line 2 opens a transaction and checks out a pooled connection, and line 3 awaits the slow agent while still holding it. That is hold and wait. The fix loads the recipe, calls db.rollback() to return the connection, and only then awaits.',
          fixedSource: `async def create_prediction(body, db: Session = Depends(get_session)):
    recipe = _load_recipe(db, body.recipe_id)
    result = await _orchestrator.run(db, recipe, body.weight, body.pieces)
    return result`,
        },
        {
          id: 'icp-debug-pool-3',
          kind: 'mcq',
          bridge: 'Staying with that: deadlock has four classic conditions. Which one did you break?',
          interviewer: 'Which of the four Coffman conditions did the fix break?',
          options: [
            { text: 'Mutual exclusion', why: 'A connection is still held by one user at a time; that is inherent to a pool.' },
            { text: 'Hold and wait', why: 'Correct. The fix releases the connection before awaiting the slow call, so no request waits while holding one.' },
            { text: 'No preemption', why: 'Connections still cannot be taken away.' },
            { text: 'Circular wait', why: 'The cycle was a consequence of hold and wait; the condition actually changed was hold and wait.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'icp-debug-pool-4',
          kind: 'open',
          bridge: 'Skeptical probe: why not just raise the pool size? And why did v1.5 never hit this?',
          interviewer: 'Why is a bigger pool not the fix, and why did the first version not have this problem?',
          modelAnswer: `A bigger pool only moves the threshold. The first version did not have this problem because its blocking call serialised everything, so nothing could hold a connection while others waited. Fixing that bottleneck exposed the next.\n\nWhat I added is a rule that no connection is held across an await, and a ten second pool timeout so exhaustion becomes a visible error, not a hang. The baseline in my benchmark did get a larger pool so it measured the model path. Pool size should follow how many requests need the database at the same moment.`,
          keyPoints: [
            'Bigger pool shifts the threshold, does not fix hold-and-wait',
            'Serial blocking masked the bug; concurrency exposed it',
            'Pool timeout 10 s turns a hang into an error',
            'Disclose that the baseline benchmark used a larger pool',
          ],
          pushbacks: [
            { challenge: "A bigger pool is a one-line change. Your fix is more code for the same effect.", answer: "A bigger pool only moves the threshold: with enough concurrent requests it deadlocks again, and a hang is the worst way to find out. Releasing the connection before the slow call removes the hold-and-wait, so the number of requests holding a connection no longer depends on how slow the model is. I also added a pool timeout of ten seconds so a future exhaustion fails loudly, and a test with a pool of two and twelve requests." },
          ],
        },
        {
          id: 'icp-debug-pool-5',
          kind: 'code-fill',
          bridge: 'Show me the two settings that matter.',
          interviewer: 'Fill in the call that ends the transaction and returns the connection, and the engine option value that makes pool exhaustion fail loudly.',
          lang: 'python',
          template: `db.___()  # ends the transaction and returns the connection
engine = create_engine(url, pool_pre_ping=True, pool_timeout=___)`,
          blanks: [['rollback'], ['10']],
          explanation: 'rollback ends the open transaction so the connection returns to the pool. pool_timeout of 10 seconds makes a waiter raise instead of hanging forever.',
        },
      ],
      takeaway: 'Evidence, mechanism, Coffman condition, deterministic repro, failing test first, and a guard rule.',
    },
    {
      id: 'icp-debug-units',
      title: 'Debug: the Fahrenheit versus Celsius misread',
      level: 'core',
      setup: 'An interviewer asks for a data bug. Manufacturer recipe files store temperatures with no unit; the first version guessed from magnitude.',
      steps: [
        {
          id: 'icp-debug-units-1',
          kind: 'open',
          interviewer: 'Tell me about the unit-conversion bug on your resume.',
          modelAnswer: `The manufacturer recipe files store temperatures with no unit, and they are Fahrenheit. The first version guessed that anything above 300 is Fahrenheit. But 266, 284 and 293 are Fahrenheit, 130 to 145 Celsius, and they are below 300, so they were read as Celsius, above the oven's own 250 degree limit. Four of the 11 seed recipes were affected.\n\nI found it two ways. A loader test failed on a 293 degree phase, and later an end-to-end run on a live server predicted 247 degrees for one recipe seeded at 248 Fahrenheit, stored raw. That showed the seeding path was also wrong, so I fixed that too.`,
          keyPoints: [
            'Unit guessed from magnitude; collision for 251-300 F',
            'Found by failing loader test, then by a live end-to-end run',
            'Four of 11 seed recipes affected',
            '[confirm: whether you told the manufacturer or platform team that the data has no unit]',
          ],
          pushbacks: [
            { challenge: "Why did you not just ask the manufacturer what unit the files use?", answer: "That is the right instinct and what I would do: the missing unit is a data-contract gap, and the fix belongs in the data. In the meantime I treated the files as Fahrenheit throughout, which the 248 Fahrenheit versus 120 Celsius case confirmed, and converted at the seeding boundary. I would also ask the platform team to add an explicit unit field, so nobody has to guess again." },
          ],
        },
        {
          id: 'icp-debug-units-2',
          kind: 'code-bug',
          bridge: 'Go on: find the line.',
          interviewer: 'Which line causes the misread?',
          code: {
            lang: 'python',
            source: `def normalize_to_celsius(value):
    if value is None:
        return None
    if value > 300:
        return round((value - 32) * 5 / 9)
    return value`,
            caption: 'v1.5 units helper',
          },
          bugLines: [4],
          explanation: 'A threshold of 300 treats every Fahrenheit value from 251 to 300 as Celsius. Moving it to 250 catches those, but Fahrenheit values from 212 to 250 still read as Celsius: 248 Fahrenheit is 120 Celsius, yet it becomes 248, just under the oven limit, so even a range check passes it. No threshold can fix that. The fix is to convert at the boundary where the unit is known.',
          fixedSource: `def fahrenheit_to_celsius(value):
    if value is None:
        return None
    return round((value - 32) * 5 / 9)

# seeding: the manufacturer files are Fahrenheit throughout
chamber_temperature=fahrenheit_to_celsius(phase["chamberTemperature"])`,
        },
        {
          id: 'icp-debug-units-3',
          kind: 'oneword',
          bridge: 'Different angle: quick arithmetic.',
          interviewer: 'What is 248 degrees Fahrenheit in Celsius, rounded to a whole number?',
          accepted: ['120', '120c', '120 c', '120 degrees', '120°c'],
          explanation: '(248 - 32) x 5 / 9 = 120. A phase seeded as 248 was read as 248 Celsius, about double the real value and just under the 250 degree oven limit, so a range check would not catch it either.',
        },
        {
          id: 'icp-debug-units-4',
          kind: 'open',
          bridge: 'Hold on: why not just move the threshold to 250 and be done?',
          interviewer: 'Why not change the threshold to 250 and ship?',
          modelAnswer: `A threshold is still a guess. A value of 230 could be 230 Celsius or 230 Fahrenheit, which is 110 Celsius, and no number tells you which. Moving it to 250 catches 266 and 284 but still misses 248 Fahrenheit, which reads as 248 Celsius, just under the oven's limit.\n\nThe fix is to make the unit part of the data: convert at the boundary where the unit is known, which the seeding script now does, and store the unit explicitly. That needs a schema migration and I did not make one without asking. I would do it expand and contract: add a nullable column, write both, backfill in batches, switch readers, drop the old path.`,
          keyPoints: [
            'Threshold narrows, does not close the ambiguity (212-250 band)',
            'Convert at the boundary; store the unit explicitly',
            'Expand and contract migration; get approval before touching production data',
            'A database seeded before the fix still holds raw Fahrenheit',
          ],
          extra: "Why a threshold cannot be correct: Fahrenheit values from 212 to 250 and Celsius values from 212 to 250 overlap, so a bare number carries no unit. The Mars Climate Orbiter loss (1999) is the textbook example: one team used pound-force seconds and another newton-seconds.",
          code: { lang: "python", caption: "ChefPulse v1.5 units helper (from the topic notes): the magnitude guess", source: "def normalize_to_celsius(value):\n    if value is None:\n        return None\n    if value > 300:\n        return round((value - 32) * 5 / 9)\n    return value" },
        },
        {
          id: 'icp-debug-units-5',
          kind: 'open',
          bridge: 'How did tests help here, and how would you stop this class of bug?',
          interviewer: 'How did you use tests, and how would you stop this class of bug returning?',
          modelAnswer: `The test came first: it asserts specific converted values such as 266 giving 130 and 284 giving 140, and it failed for the right reason before I changed the code. A second test asserts the seeded temperatures of one named recipe, which is a test of the data, not just the code, and it would have caught the unit bug at seeding time.\n\nTo stop the class of bug I would validate at the boundary: reject or flag values outside a plausible range, add a unit field, add a range constraint in the database, and make the conversion function explicit about its input unit instead of guessing.`,
          keyPoints: [
            'Failing test first with explicit converted values',
            'Test the data: assert seeded values of a specific recipe',
            'Boundary validation, explicit unit field, range constraint',
            'Explicit function name, not a guessing helper',
          ],
          extra: "Test shape: parametrised cases such as 266 giving 130 and 284 giving 140, plus a data test asserting the seeded phases of one named recipe are 120 and 140 after the fix. The data test would have caught the bug at seeding time, before any model ran.",
        },
      ],
      takeaway: 'Tell it as unit-less data, a magnitude guess, two independent discoveries, boundary conversion and an unmade migration.',
    },
    {
      id: 'icp-debug-duration',
      title: 'Debug: the 00:00:20 phase and duration parsing',
      level: 'core',
      setup: 'The second bug on your resume. Two manufacturer recipes contain a phase with a cooking time of 00:00:20, and the first parser returned zero minutes.',
      steps: [
        {
          id: 'icp-debug-duration-1',
          kind: 'open',
          interviewer: 'What was the duration-parsing bug?',
          modelAnswer: `Two recipes ship a phase with cooking time 00:00:20. The old parser read hours and minutes and threw away the seconds, so it returned zero minutes. A zero duration then fails validation downstream and can make the whole prediction fail, or the validator raises it to the minimum and you silently get the wrong time.\n\nThe new parser rounds seconds to the nearest minute and never lets a non-zero duration collapse to zero. I wrote the test first, and it failed for the right reason: 00:00:20 must give one minute, 00:01:40 two, and 00:20:00 twenty.`,
          keyPoints: [
            'Seconds dropped; 00:00:20 became 0 minutes',
            'New parser: round, floor at 1 minute for any non-zero input',
            'Test first with three cases',
            'Parsing lived in three copies in v1; consolidate to one',
          ],
          extra: "v1 had three copies of time parsing; v3 has one. Rounding rule: 30 seconds or more rounds up, and any non-zero duration is floored at one minute; only a true zero stays zero.",
          code: { lang: "python", caption: "ChefPulse v1.5 cooking_time_to_minutes (from the topic notes): the seconds are unpacked and ignored", source: "parts = value.split(\":\")\nif len(parts) == 3:\n    h, m, _s = (int(p) for p in parts)\n    return h * 60 + m\nraise ValueError(f\"Cannot parse cooking_time value: {value!r}\")" },
        },
        {
          id: 'icp-debug-duration-2',
          kind: 'code-bug',
          bridge: 'Okay, show me where the seconds disappear.',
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
          explanation: 'The seconds are unpacked into _s and never used, and the return value ignores them, so 00:00:20 is zero minutes. A zero-minute phase then fails validation or is silently inflated to the minimum.',
        },
        {
          id: 'icp-debug-duration-3',
          kind: 'code-fill',
          bridge: 'Follow-up on that: show me the fixed rounding.',
          interviewer: 'Fill in the rounding threshold and the floor so that a non-zero duration never becomes zero.',
          lang: 'python',
          template: `minutes = h * 60 + m + (1 if sec >= ___ else 0)
return max(minutes, ___) if (h or m or sec) else 0`,
          blanks: [['30'], ['1']],
          explanation: 'Thirty seconds or more rounds up to the next minute, and any non-zero input is floored at one minute. Only a truly zero input stays zero.',
        },
        {
          id: 'icp-debug-duration-4',
          kind: 'open',
          bridge: 'I am not convinced: is that twenty seconds or twenty minutes?',
          interviewer: 'Is 00:00:20 twenty seconds or twenty minutes? How did you decide?',
          modelAnswer: `I did not decide, and I think that is the right answer. The literal reading is twenty seconds, but it might be a mis-formatted twenty minutes, and only the manufacturer can confirm. I flagged it instead of guessing and made the parser safe: round up to one minute so the system keeps running and the issue stays visible.\n\nIt is a parse-do-not-just-validate case: convert untrusted input once, at the edge, into a precise internal type, and do not let ambiguity leak silently into the rest of the code. It is still listed as an open data problem.`,
          keyPoints: [
            'Literal reading vs likely intent; unresolved, flagged',
            'Rounding to 1 minute keeps the system up and the issue visible',
            'Parse at the edge into one internal type',
            '[confirm: whether the manufacturer ever clarified the 00:00:20 phases]',
          ],
          pushbacks: [
            { challenge: "You rounded 20 seconds up to a minute, which is three times too long. That is a wrong answer.", answer: "It is the less harmful of two wrong options, and I chose it deliberately. Zero minutes either fails validation or gets silently inflated, and exact seconds cannot be represented in a minute-based program. Rounding up keeps the system running and the data issue visible. The real fix is the manufacturer clarifying whether it is 20 seconds or 20 minutes, which I flagged and have not seen resolved." },
          ],
        },
        {
          id: 'icp-debug-duration-5',
          kind: 'open',
          bridge: 'Why does test-first matter for a bug like this?',
          interviewer: 'You said you wrote the regression test first. Why does that order matter?',
          modelAnswer: `Because a test that has never failed has not proven anything. If I write the test after the fix, I do not know it would have caught the bug. Writing it first and watching it fail for the right reason, here zero minutes instead of one, proves it detects the defect, and then the fix turns it green.\n\nIt also forces me to state the intended behaviour in examples before I decide how to implement it, and it leaves a permanent guard. For data bugs like this one I also test the data, asserting specific seeded values.`,
          keyPoints: [
            'Watch it fail for the right reason before the fix',
            'Examples state intended behaviour: 20 s to 1, 100 s to 2, 20 min to 20',
            'Permanent regression guard',
            'Do not claim test-first for work you did test-after',
          ],
          extra: "Test-first protocol: write the test, run it, read the failure, check it fails for the stated reason (zero minutes, not an import error), then fix. A test that has never failed is unproven. Say this only for work you actually did test-first.",
        },
      ],
      takeaway: 'Bug, test first, safe fix, and the honest statement that the real intent of the data is unresolved.',
    },
    {
      id: 'icp-debug-history',
      title: 'Debug: the history that was not ranked, kNN and bias',
      level: 'deep',
      setup: 'The interviewer asks about retrieval: how the model decides which past sessions to see, and a bug where "ranked by similarity" meant nothing.',
      steps: [
        {
          id: 'icp-debug-history-1',
          kind: 'open',
          interviewer: 'How does the system choose which past cooking sessions the model sees?',
          modelAnswer: `In the new version I fetch a pool of the 50 most recent completed sessions that used a prediction, attach the chef's one to five rating, keep only those rated four or higher, rank them by a relative distance to the target load, and put the closest five in the prompt. If nobody has rated anything yet, it falls back to unrated sessions so a fresh deployment still works.\n\nIt is retrieval with SQL and a ranking, not vector search. Retrieval quality matters most because the model believes what it is shown. On the synthetic benchmark with the simulated LLM, better history alone moved in-tolerance predictions from 78.5 to 91.4 percent.`,
          keyPoints: [
            'Pool 50, rating >= 4, closest 5 by relative weight and piece distance, unrated fallback',
            'Structured retrieval, not embeddings',
            'Synthetic ablation: 78.5% to 91.4% from history alone (simulated LLM)',
            'Rating lives on the feedback for the prediction that seeded the session',
          ],
          code: { lang: "python", caption: "ChefPulse v1.5 fetch plus rank (from the topic notes): limit(5) runs before the sort", source: "sessions = (db.query(CookingSession)\n    .filter(CookingSession.recipe_id == recipe_id, CookingSession.used_prediction.is_(True))\n    .order_by(desc(CookingSession.start_time))\n    .limit(5).all())\nreturn sorted(sessions, key=distance)[:5]" },
        },
        {
          id: 'icp-debug-history-2',
          kind: 'code-bug',
          bridge: 'Follow-up: the first version said it ranked by similarity. Why could that not help?',
          interviewer: 'Find why this "ranking" could not improve anything.',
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
          explanation: 'limit(5) happens in the database before ranking, so the sort only reorders the same five most recent sessions. A bad session or a 0.5 kg run could be the main reference for a 6 kg request. The fix fetches a pool of 50, filters by rating, then ranks and takes five.',
          fixedSource: `sessions = (db.query(CookingSession)
    .filter(CookingSession.recipe_id == recipe_id, CookingSession.used_prediction.is_(True))
    .order_by(desc(CookingSession.start_time))
    .limit(pool_size).all())
return sorted(sessions, key=distance)[:5]`,
        },
        {
          id: 'icp-debug-history-3',
          kind: 'open',
          bridge: 'Let me narrow that: is this kNN? Why not cosine similarity or embeddings?',
          interviewer: 'Is that k-nearest-neighbours? Did you use cosine similarity or a vector database?',
          modelAnswer: `Yes, it is kNN with k equal to five and a custom distance: the absolute weight difference over the target plus the absolute piece difference over the target. No, I did not use cosine similarity or embeddings. An older document described embeddings, HNSW and Weaviate, but none of that is in the code, and I put correction notices on those files.\n\nCosine ignores magnitude. One kilogram with six pieces and four kilograms with 24 pieces point the same way, so cosine says exactly one, yet they cook very differently. Here size is the signal. With two features and a pool of 50 an exact sort is instant.`,
          keyPoints: [
            'kNN with k = 5 and a relative L1-style dissimilarity',
            'Cosine ignores length; length is the signal for loads',
            'Embeddings and HNSW were in an old doc, not the code; corrected',
            'Embeddings could help for similar-dish lookup on cold start; not built',
          ],
          pushbacks: [
            { challenge: "Embeddings and a vector database are the standard approach. You did something naive.", answer: "For two numeric features, weight and pieces, an exact sort over a pool of 50 is simpler, instant and explainable, so I would call it appropriate, not naive. Embeddings help when similarity is semantic, for example finding similar dishes for a recipe with no history, and I named that as a real next step. An older document claimed embeddings and HNSW were already in the code, which was wrong, and I corrected it." },
          ],
        },
        {
          id: 'icp-debug-history-4',
          kind: 'mcq',
          bridge: 'Skeptical probe: quick sanity check on the maths.',
          interviewer: 'What is the cosine similarity of the load vectors (1 kg, 6 pieces) and (4 kg, 24 pieces)?',
          options: [
            { text: '0.25, because the weights differ by a factor of four', why: 'Cosine ignores the factor entirely; that is the point.' },
            { text: '0, because the loads are very different', why: 'Zero would mean orthogonal vectors; these point the same way.' },
            { text: '4, the ratio of the lengths', why: 'Cosine similarity lies between -1 and 1.' },
            { text: '1.0, because one vector is a scalar multiple of the other', why: 'Correct. The second is exactly 4 times the first, so the angle is zero.' },
          ],
          answerIndex: 3,
        },
        {
          id: 'icp-debug-history-5',
          kind: 'open',
          bridge: 'What bias is hiding in that history?',
          interviewer: 'What bias is hiding in the history you retrieve?',
          modelAnswer: `Selection bias with a feedback loop. History only contains sessions where a chef used a prediction and finished the cook, and the model's earlier outputs shaped those sessions. So over time it could learn mostly from its own past suggestions.\n\nI flag it as a limitation. A real deployment needs some exploration or a baseline arm, and I would watch whether ratings drift. In my synthetic data this effect does not exist, because sessions are generated independently of any prediction, so the 91.4 percent on the simulated LLM says nothing about it.`,
          keyPoints: [
            'Only accepted and finished sessions appear; the model influenced them',
            'Mitigation: exploration or a baseline arm; monitor rating drift',
            'Synthetic data cannot show this effect',
            'If every recent session is rated badly, the pool is empty and unrated fallback applies',
          ],
          extra: "Selection bias with feedback: the training signal is the set of sessions a chef accepted after seeing a prediction, so the system partly learns its own past suggestions. Standard remedies are exploration (occasionally show a different suggestion), a holdout arm, and monitoring rating drift. The synthetic generator draws sessions independently of predictions, so it cannot show this effect.",
        },
      ],
      takeaway: 'Own the retrieval design, show the limit-before-sort bug, defend the distance with the cosine counter-example, and name the feedback loop.',
    },
    {
      id: 'icp-tests-coverage',
      title: '59 tests at 73% coverage: what it means and how you test an LLM',
      level: 'core',
      setup: 'The interviewer takes the last half of your resume bullet and asks what the numbers cover and what they miss.',
      steps: [
        {
          id: 'icp-tests-coverage-1',
          kind: 'open',
          interviewer: 'You reached 59 tests at 73 percent coverage. What does that number mean, and is it good?',
          modelAnswer: `It is line coverage from pytest with the coverage plugin: 1,451 of 1,993 statements in the app, which is 72.8 percent, rounded to 73. It is line coverage, not branch coverage, and it includes the evaluation code. The 59 is the count pytest collects.\n\nIs it good? It is reasonable for this stage, and I would not oversell it. The untested parts are mostly the older camera and session routes and the real provider calls, which are only tested through fakes. Coverage tells me what code ran, not whether the assertions are meaningful, so I care more about which behaviours are pinned: failover, retries, the deadlock, the unit and duration bugs.`,
          keyPoints: [
            '72.8% = 1,451 / 1,993 statements; line, not branch; includes evalkit',
            '59 tests collected by pytest',
            'Untested: older camera and session routes, real provider calls',
            'Coverage measures execution, not assertion quality',
          ],
          extra: "1,451 of 1,993 statements is 72.8 percent. pytest-cov reports line coverage by default; branch coverage needs the branch option. The deep dive's note: untested parts are mostly the old camera and session routes and the real provider calls.",
          pushbacks: [
            { challenge: "73 percent is mediocre. Most teams require 80 or more.", answer: "Coverage targets differ, and I would not defend 73 as a goal. What I would defend is that the pinned behaviours are the risky ones: failover, retries, the deadlock and the unit and duration bugs, and that the uncovered code is mostly older routes and real provider calls that I say are untested. Raising it would start with the camera and session routes, and branch coverage on the loop and critic." },
          ],
        },
        {
          id: 'icp-tests-coverage-2',
          kind: 'open',
          bridge: 'Right, how do you test code whose core dependency is a non-deterministic LLM?',
          interviewer: 'How do you test an agent that depends on an LLM?',
          modelAnswer: `With a scripted fake provider that returns or raises whatever the test says on each call, so every path is deterministic. I never write a test that assumes identical LLM output; I assert on properties.\n\nExamples: when the LLM keeps timing out, the tier is the regressor after three calls. When the regressor output is invalid, the tier is rule. A first answer with fan speed 80 is retried with feedback that mentions fan speed, and the confidence is downgraded. A planner that tries to finalize early is ignored. A duration of 60 against a prior near 22 is caught by the prior.`,
          keyPoints: [
            'Scripted fake provider; deterministic paths',
            'Assert on tier, retry count, issue names, ranges',
            'Cover retry feedback, failover, illegal planner action, plausible nonsense',
            'Real providers only tested with fakes; real-key run pending',
          ],
          code: { lang: "python", caption: "backend/tests/test_agent_loop.py (v3): a plausible-nonsense answer is caught by the prior", source: "@pytest.mark.asyncio\nasync def test_plausible_nonsense_is_caught_by_the_ml_prior():\n    wild = [{**GOOD[0], \"duration\": 60}]  # valid range, 2.7x the expected time\n    llm = Scripted(\"llm\", \"llm\", [wild])\n    r = await agent(llm, max_retries=1).run(ctx())\n    assert r.tier == \"ml\"\n    assert any(\"duration\" in i for i in r.issues)" },
        },
        {
          id: 'icp-tests-coverage-3',
          kind: 'code-fill',
          bridge: 'And: complete this failover test.',
          interviewer: 'With max_retries equal to 2 and a provider that always times out, fill in the expected tier and the number of LLM calls.',
          lang: 'python',
          template: `assert (r.tier, llm.calls) == ("___", ___)`,
          blanks: [['ml'], ['3']],
          explanation: 'One initial call plus two retries is three LLM calls, then failover to the regressor tier, which is named ml in the code.',
        },
        {
          id: 'icp-tests-coverage-4',
          kind: 'mcq',
          bridge: 'Be straight with me: which assertion belongs in a unit test of an LLM-backed function?',
          interviewer: 'Which assertion belongs in a unit test of a function that calls an LLM?',
          options: [
            { text: 'That the real model returns exactly the same JSON string every time', why: 'Hosted models are not guaranteed deterministic even at temperature 0.' },
            { text: 'That the response contains a specific phrase from the model', why: 'Free text varies between runs and model versions.' },
            { text: 'Properties of the result given a scripted fake: tier, retry count, issue names, ranges', why: 'Correct. Deterministic, fast, and independent of provider drift.' },
            { text: 'That the live API call returns in under 100 ms', why: 'That is a flaky integration or load test, not a unit test.' },
          ],
          answerIndex: 2,
        },
        {
          id: 'icp-tests-coverage-5',
          kind: 'open',
          bridge: 'What would you add that coverage would not tell you about?',
          interviewer: 'What would you add to the test suite that the coverage number would not reveal as missing?',
          modelAnswer: `Branch coverage on the agent loop and critic, since line coverage can hit a line without exercising both sides of a condition. Property-style tests on the critic and the clamp: any output the pipeline returns is always inside the oven limits. A contract test against a real provider with recorded responses, kept separate from unit tests, to catch provider drift. And a data test over every seeded recipe asserting units and plausible ranges, because two of my worst bugs lived in data.\n\nI would also make the evaluation a regression check: a small seeded run on pull requests that fails if in-tolerance share drops below a floor.`,
          keyPoints: [
            'Branch coverage on loop and critic',
            'Property test: output always within oven limits',
            'Recorded-response contract test for provider drift',
            'Data tests over all seeded recipes; eval smoke run as a gate',
          ],
        },
      ],
      takeaway: 'Define 72.8% precisely, name what it misses, and describe fakes plus property assertions as your LLM testing method.',
    },
    {
      id: 'icp-ci',
      title: 'GitHub Actions CI: what exists and what has run',
      level: 'warmup',
      setup: 'The interviewer takes "GitHub Actions CI" at face value and asks what the pipeline does. The deep dive states the workflow has not yet run on GitHub, so this chain is about honest wording.',
      steps: [
        {
          id: 'icp-ci-1',
          kind: 'open',
          interviewer: 'What does your GitHub Actions pipeline do?',
          modelAnswer: `The workflow runs the test suite with a coverage floor of 70 percent and a short seeded evaluation on pull requests. I wrote it as part of this work, and I want to be accurate: in my own repository notes it has not yet run on GitHub, so I can describe what it is configured to do but I cannot show you a green run.\n\nI also left a type-check step out on purpose, because the frontend's tsconfig sets a flag newer than the installed TypeScript, and I preferred an honest gap to a failing or fake check.`,
          keyPoints: [
            'Workflow: tests, 70% coverage floor, short eval on pull requests',
            'Has not run on GitHub per the deep dive; say so',
            'Type-check step omitted deliberately; honest gap',
            '[confirm: whether the client org later ran it or has its own pipeline; the resume says "added GitHub Actions CI", so be ready to say "wrote the workflow"]',
          ],
          extra: "Wording options for the resume line: 'wrote a GitHub Actions workflow that runs the test suite with a 70 percent coverage floor and a short seeded evaluation on pull requests'. Do not say CI 'ran' or 'is passing' unless you confirm it has run. [confirm: whether it has run since the deep dive was written].",
          pushbacks: [
            { challenge: "So you do not actually have CI. You have a YAML file.", answer: "Accurate for the version I can show: the workflow is written and has not yet run on GitHub, so I cannot point at a green run. What I can show is what it does, tests with a coverage floor and a short evaluation, and the deliberate gap, the type check. The first thing I would do is push it, watch it fail or pass, and fix what it finds." },
          ],
        },
        {
          id: 'icp-ci-2',
          kind: 'open',
          bridge: 'Go on: why a 70 percent floor when you are at 72.8?',
          interviewer: 'Why a 70 percent coverage floor when you are at 72.8?',
          modelAnswer: `A floor is a ratchet to stop silent decline, not a target. Setting it just under the current level means a pull request that deletes tests or adds a lot of untested code fails, without pretending 70 is a quality bar. If I wanted more, I would raise the floor as coverage grows and add branch coverage.\n\nI would not use the number to judge quality. A suite can hit 90 percent with weak assertions. The point of the gate is the conversation it forces.`,
          keyPoints: [
            'Floor as a ratchet below current level',
            'Gate catches silent decline, not quality',
            'Raise over time; add branch coverage',
            'Beware Goodhart: coverage as a target',
          ],
        },
        {
          id: 'icp-ci-4',
          kind: 'mcq',
          bridge: 'Hold on: the type-check step is missing. What is the best way to explain that?',
          interviewer: 'Why was the type-check step left out of the pipeline, and what is the best way to say it?',
          options: [
            { text: 'TypeScript checks are not important for a frontend', why: 'Dismissive and wrong; types catch real bugs.' },
            { text: 'The existing tsconfig is incompatible with the installed TypeScript, and I chose an honest gap over a failing or fake check', why: 'Correct. It is specific, true, and shows you would rather leave a visible gap than mask it.' },
            { text: 'The CI is too slow for type checking', why: 'Not what the sources say.' },
            { text: 'It is enabled but allowed to fail', why: 'That would be a fake check, which is what was avoided.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'icp-ci-5',
          kind: 'open',
          bridge: 'What would you add to this pipeline?',
          interviewer: 'What would you add to the pipeline before relying on it?',
          modelAnswer: `First, run it on GitHub and fix whatever it finds. Then fix the TypeScript configuration and add the type-check. I would add secret scanning, since I know an old key sat in git history, and a dependency vulnerability scan. A Docker build step so the container is verified, and the seeded evaluation as a gate on in-tolerance share and gross errors.\n\nHeavier checks such as the load test I would run on a schedule, not on every pull request, because the numbers are noisy and should be read as ranges.`,
          keyPoints: [
            'Run it, then fix what it finds',
            'Type-check once tsconfig is fixed; secret scan; dependency scan',
            'Docker build step; eval as a gate',
            'Load test on a schedule, not per PR',
          ],
        },
      ],
      takeaway: 'Say "I wrote the workflow; it has not run on GitHub yet", name the deliberate type-check gap, and show what you would add.',
    },
    {
      id: 'icp-observability',
      title: 'Prometheus, OpenTelemetry and Grafana: what exists',
      level: 'core',
      setup: 'The interviewer takes the observability sentence on your resume and tests the depth: metrics design, cardinality, alerts, and whether you ran any of it.',
      steps: [
        {
          id: 'icp-observability-1',
          kind: 'open',
          interviewer: 'What did you instrument, and why those things?',
          modelAnswer: `Prometheus metrics for the agent and the HTTP layer: agent steps by outcome, a step-latency histogram, provider calls by outcome, retries, failovers by tier pair, critic issues by kind, a breaker-open gauge, estimated tokens and cost, cache events per layer, coalesced requests and HTTP latency. Each agent step also runs inside an OpenTelemetry span, so a trace shows where a slow request spent time.\n\nI chose them to answer the questions I would have when it misbehaves: is the provider degrading, how often do we fall back, is the cache working, and where is the time going. Latency uses histograms, not averages, so I can compute p95 and aggregate across replicas.`,
          keyPoints: [
            'Counters, histograms, a breaker gauge, spans per agent step',
            'Chosen to answer: provider degrading? fallback rate? cache working? where is the time?',
            'Histograms aggregate across replicas; averages hide tails',
            'Token and cost metrics use an estimate of about 4 characters per token',
          ],
          code: { lang: "python", caption: "backend/app/agent/telemetry.py (v3), lines 13-31 (trimmed): the agent metrics", source: "agent_steps_total = Counter(\"chefpulse_agent_steps_total\", \"Agent steps executed\", [\"step\", \"ok\"])\nagent_step_latency_ms = Histogram(\n    \"chefpulse_agent_step_latency_ms\", \"Latency per agent step\", [\"step\"],\n    buckets=[1, 2, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000],\n)\nagent_retries_total = Counter(\"chefpulse_agent_retries_total\", \"Critic-triggered re-prompts\")\nagent_failovers_total = Counter(\"chefpulse_agent_failovers_total\", \"Tier failovers\", [\"from_tier\", \"to_tier\"])\ncritic_issues_total = Counter(\"chefpulse_critic_issues_total\", \"Critic issues found\", [\"kind\"])\nbreaker_state = Gauge(\"chefpulse_breaker_open\", \"1 when the provider circuit is open\", [\"provider\"])\ncache_events_total = Counter(\"chefpulse_cache_events_total\", \"Cache lookups\", [\"layer\", \"result\"])" },
        },
        {
          id: 'icp-observability-2',
          kind: 'code-bug',
          bridge: 'Follow-up: here is a metrics middleware. What goes wrong at scale?',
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
          explanation: 'Labelling with the raw path makes /recipes/1, /recipes/2 and so on separate time series, which is unbounded cardinality that can exhaust memory. Use the matched route template, for example the path of request.scope["route"], so all recipe ids share one series.',
          fixedSource: `start = time.perf_counter()
response = await call_next(request)
label = getattr(request.scope.get("route"), "path", "unmatched")
http_request_latency_ms.labels(request.method, label, str(response.status_code)).observe((time.perf_counter() - start) * 1000)`,
        },
        {
          id: 'icp-observability-3',
          kind: 'open',
          bridge: 'Follow-up on that: what would you alert on, and what would you not?',
          interviewer: 'What would you alert on, and what would you deliberately not page for?',
          modelAnswer: `I would alert on the symptoms that mean chefs are getting worse answers: the share of rule-tier answers, retries per request, critic rejections by kind, breaker open, p95 latency and cost per request. A rising fallback or retry rate is the early warning that a provider is degrading, before anyone complains.\n\nI would not page on raw error counts without a rate, or on a single slow request. And cache hit rate would be a dashboard, not a page, since it moves with traffic. The thresholds would come from a baseline of real traffic, which I do not have, so today they are a list of what to watch, not numbers.`,
          keyPoints: [
            'Page on symptoms: rule-tier share, retries, critic rejection kinds, breaker open, p95, cost',
            'Not on single events or raw counts',
            'Cache hit rate belongs on a dashboard',
            'Thresholds need real baselines; none exist yet',
          ],
          extra: "RED is a handy frame: rate, errors, duration. For this service the symptoms of a degrading provider are a rising failover and retry rate and a rising rule-tier share before errors appear. Token and cost are estimates at about four characters per token when the SDK does not report usage.",
        },
        {
          id: 'icp-observability-4',
          kind: 'mcq',
          bridge: 'Skeptical probe: what do your OpenTelemetry spans do if no exporter is configured?',
          interviewer: 'What happens to OpenTelemetry spans when no exporter is configured?',
          options: [
            { text: 'They are written to the Grafana dashboard automatically', why: 'Grafana needs a backend such as a tracing store; spans do not appear by themselves.' },
            { text: 'They crash the request', why: 'Missing exporters do not break requests.' },
            { text: 'They are stored in Redis', why: 'Redis is the cache; spans are not stored there.' },
            { text: 'They are effectively no-ops: nothing is shipped anywhere until an exporter is set up', why: 'Correct. In this project the spans exist in the code but produce no visible trace until an exporter and a backend are configured.' },
          ],
          answerIndex: 3,
        },
        {
          id: 'icp-observability-5',
          kind: 'open',
          bridge: 'Was Grafana actually running? How should I read "added observability"?',
          interviewer: 'Was the Grafana dashboard actually running? How should I read "added observability" on your resume?',
          modelAnswer: `The dashboard JSON and the compose file exist and parse, but I did not run the stack, so I say defined, not running. The Prometheus metrics are real in the code and feed a live in-process summary for the UI, and the spans are no-ops until an exporter is set up.\n\nSo the accurate reading is: I instrumented the service and defined the dashboard and the alerts I would use, and I have not yet verified them against a live Prometheus and Grafana. If I joined your team, standing that stack up against a real deployment would be an early task.`,
          keyPoints: [
            'Dashboard JSON and compose parse; stack never run',
            'Metrics instrumented in code; spans are no-ops without an exporter',
            'Safe phrase: "instrumented and defined the dashboards; not yet run live"',
            '[confirm: whether the client ran any of it]',
          ],
          pushbacks: [
            { challenge: "So 'added observability' on your resume is an overclaim.", answer: "In part, yes. The accurate version is: instrumented the service with Prometheus metrics and OpenTelemetry spans and wrote a Grafana dashboard, not yet run against a live stack. The metrics and spans exist in the code; the verification does not. I would reword the resume line to that." },
          ],
        },
      ],
      takeaway: 'Say instrumented and defined, not running; know cardinality and why route templates; never claim a dashboard you did not run.',
    },
    {
      id: 'icp-security-confidentiality',
      title: 'Security, secrets and what you can say about the client',
      level: 'core',
      setup: 'A security-minded interviewer asks what you did and what is still weak. The client is a named industrial group, so confidentiality is part of every answer.',
      steps: [
        {
          id: 'icp-security-confidentiality-1',
          kind: 'open',
          interviewer: 'What did you do for security on this service?',
          modelAnswer: `The principle is that LLM output is untrusted input, so it is parsed, range-checked and verified before it can influence hardware, and the clamp is the last line. On the API: optional API-key auth with a constant-time comparison, explicit CORS origins instead of a wildcard with credentials, and a rate limit of 30 requests a minute per IP on the prediction route, which also bounds model spend. On uploads: a size cap that returns 413, decoding the bytes with OpenCV rather than trusting the content type, random filenames and a retention sweep.\n\nWhat is weak: no per-user authentication, a per-IP limit shared by users behind one NAT, and no secret rotation process.`,
          keyPoints: [
            'LLM output = untrusted input; clamp last',
            'compare_digest, explicit CORS, 30/min per-IP limit, upload cap, decode, random names',
            'Weak: no per-user auth, per-IP limit, no rotation',
            'Rate limit is also a cost control',
          ],
          extra: "Note the design weakness: if no keys are configured the check returns and the route is open. That is intentional for local runs but must be configured in any shared environment. Rate limit is slowapi-style 30 per minute per IP on the prediction route.",
          code: { lang: "python", caption: "backend/app/core/auth.py (v3), require_api_key: constant-time comparison", source: "async def require_api_key(x_api_key: str | None = Header(default=None)) -> None:\n    keys = [k.strip() for k in settings.API_KEYS.split(\",\") if k.strip()]\n    if not keys:\n        return\n    if not x_api_key or not any(hmac.compare_digest(x_api_key, k) for k in keys):\n        raise HTTPException(status_code=401, detail=\"Missing or invalid API key\")" },
        },
        {
          id: 'icp-security-confidentiality-2',
          kind: 'oneword',
          bridge: 'Next: which Python function compares two secrets in constant time?',
          interviewer: 'Which Python function does a constant-time comparison of two secrets to avoid timing leaks?',
          accepted: ['hmac.compare_digest', 'compare_digest', 'compare digest'],
          explanation: 'hmac.compare_digest takes the same time whether the first or last character differs, so an attacker cannot measure how many leading characters of a key were right.',
        },
        {
          id: 'icp-security-confidentiality-3',
          kind: 'open',
          bridge: 'Staying with that: you mentioned secrets. What happened with them, and is CORS a security control?',
          interviewer: 'What happened with secrets in this project, and is CORS a security control?',
          modelAnswer: `An environment file with a Gemini key and a database password had been committed earlier in the history. I removed the file, but that does not make a leaked secret safe, because git history keeps it. The remedy is to rotate: revoke, issue a new one, check the logs for misuse. Those old ones stay exposed until rotated.\n\nCORS is a browser control. It stops other websites reading responses in a user's browser, but not curl or another server, so authentication has to be enforced on the server. I use explicit allowed origins because browsers refuse credentialed requests to a wildcard origin.`,
          keyPoints: [
            'Committed secrets persist in history; rotate, do not just delete',
            'Prefer env vars or a secret store; scan with gitleaks or GitHub secret scanning',
            'CORS limits browsers only; it is not authentication',
            '[confirm: whether the keys were rotated by the client afterwards; never say a key value aloud]',
          ],
          pushbacks: [
            { challenge: "You committed a key and a password to git and you call this secure?", answer: "No, I do not. The secrets were committed before my change and they are still exposed until someone rotates them. I removed the file and moved configuration to environment variables, but that is not a fix. What I would insist on is rotation now and secret scanning in CI so it cannot happen silently again." },
          ],
        },
        {
          id: 'icp-security-confidentiality-4',
          kind: 'open',
          bridge: 'Push back: could someone trick the model into harmful oven settings?',
          interviewer: 'Could someone trick the model into producing dangerous settings, for example through prompt injection?',
          modelAnswer: `The risk is low in this design because the prompt contains numbers and ids from the database, not free text from users. And even a successful trick is bounded: the critic compares against an independent estimate, the clamp enforces oven limits, the chef sees the program, and the probe decides doneness.\n\nIf chef free text were added to prompts, say notes or instructions, I would treat it as untrusted data: delimit it, keep it out of the instruction part, never let the model's output choose a tool or a value without validation. Defence in depth, because no prompt-level defence is reliable on its own.`,
          keyPoints: [
            'Inputs are numeric and from the database; low injection surface',
            'Layers bound the damage: critic, clamp, human, probe',
            'If free text is added: delimit, treat as data, validate outputs',
            'No single prompt defence is reliable',
          ],
          extra: "Prompt-injection surface is the content of the prompt. Here the prompt holds recipe baseline numbers, load size and rated history from the database, so there is no attacker-controlled free text today. If chef notes were added, they must be delimited and treated as data, and outputs validated regardless.",
        },
        {
          id: 'icp-security-confidentiality-5',
          kind: 'mcq',
          bridge: 'A confidentiality check: the client is a named industrial group.',
          interviewer: 'Which of these is safest to say in an interview about this job?',
          options: [
            { text: 'The actual manufacturer recipe names and temperatures, since they make good examples', why: 'Manufacturer recipe data is client material. Use generic examples.' },
            { text: 'How much food waste it saved the client', why: 'No production results exist in the sources; stating one would be fabrication.' },
            { text: 'The architecture and techniques, plus labelled synthetic results, without client data, recipes or real production figures', why: 'Correct. Techniques and your own synthetic benchmark are yours to discuss; the client\'s recipes, internal systems and real numbers are not.' },
            { text: 'The client\'s API keys, to show how you handle them', why: 'Never mention real secrets. Talk about how they are handled, not what they are.' },
          ],
          answerIndex: 2,
        },
      ],
      takeaway: 'Untrusted LLM output, rotate leaked secrets, CORS is not auth, and talk techniques not client data.',
    },
    {
      id: 'icp-camera-traps',
      title: 'The camera path and the model-name trap',
      level: 'core',
      setup: 'The interviewer has the whole repository open, not just your resume bullets, and asks about the camera feature and which model you used.',
      steps: [
        {
          id: 'icp-camera-traps-1',
          kind: 'open',
          interviewer: 'How does the camera feature work, and which models are involved?',
          modelAnswer: `A tray photo is uploaded. Gemini names the food from a closed list of seven options, and YOLOv8n counts the pieces. The API converts the count to an estimated weight, using a rough 0.15 kilograms per piece, which is an assumption, and the app uses that to request a prediction. A Gemini counting function exists but is commented out, so counting is YOLO only, and I did not measure which is more accurate.\n\nThe Gemini model is Gemini 2.5 Flash, from the camera model setting. A separate setting names a Pro model but nothing reads it, so I would not say I used Pro.`,
          keyPoints: [
            'Gemini: closed-set food name; YOLOv8n: counts boxes; count x 0.15 kg',
            'Model is Gemini 2.5 Flash; the Pro setting is unused config',
            'Counting accuracy never measured',
            '[confirm: whether the camera feature shipped in the client platform or stayed a prototype]',
          ],
          extra: "Camera model is Gemini 2.5 Flash (models/gemini-2.5-flash from the camera model setting); a Pro setting in config.py is never read. YOLO is yolov8n at confidence 0.25. Upload route: 413 over the size cap, OpenCV decode, random UUID filenames, and a sweep that deletes captures older than an hour or beyond 200 files.",
        },
        {
          id: 'icp-camera-traps-2',
          kind: 'code-bug',
          bridge: 'Right, look at the classes that count as food. What is wrong?',
          interviewer: 'Look at the set of classes that count as food. What is wrong with it?',
          code: {
            lang: 'python',
            source: `self.include_classes = {
    "cake", "donut", "sandwich", "pizza", "hot dog",
    "bowl", "cup", "bottle", "banana", "apple",
    "broccoli", "carrot", "muffin", "chicken", "meat"
}`,
            caption: 'Detector class filter, v1.5',
          },
          bugLines: [3, 4],
          explanation: 'Line 3 counts bowls, cups and bottles, which are tableware, not food. Line 4 lists muffin, chicken and meat, which are not COCO classes, so yolov8n can never output them and those names never match. Both make the count wrong, in opposite directions.',
        },
        {
          id: 'icp-camera-traps-3',
          kind: 'open',
          bridge: 'Different angle: how do the confidence threshold and NMS affect a count?',
          interviewer: 'Explain the 0.25 threshold, IoU and non-maximum suppression, and how they affect a count.',
          modelAnswer: `The confidence threshold drops detections below a score. Lower means more recall and more false positives, so extra counted items inflate the weight estimate and the predicted time; higher means missed pieces. 0.25 is the library default and I did not tune it.\n\nIoU is the overlap area of two boxes divided by the area they cover together. A detector often fires several boxes on one object, so NMS keeps the highest-scoring box and drops the others that overlap it too much. For counting the catch is that two real pieces that touch can be merged, so the count comes out low.`,
          keyPoints: [
            'Threshold trades recall against precision; errors move the weight and time',
            'IoU = intersection over union; NMS keeps best box among overlaps',
            'Touching pieces can be merged, lowering the count',
            'Default NMS IoU varies by Ultralytics version; verify it in the docs for the version you used before quoting a number [confirm: version]',
          ],
          pushbacks: [
            { challenge: "If NMS merges touching pieces, just raise the IoU threshold.", answer: "That helps with touching pieces but lets duplicate boxes on a single piece survive, so the count goes up instead. I have not measured either direction on tray photos. I would label some trays, measure per-image count error at a few NMS and confidence settings, and pick by that." },
          ],
        },
        {
          id: 'icp-camera-traps-4',
          kind: 'mcq',
          bridge: 'Be straight with me: twelve packed muffins.',
          interviewer: 'Twelve muffins are tightly packed and many boxes overlap by more than the NMS threshold. What is the most likely effect on the count?',
          options: [
            { text: 'The count is too high, because every overlapping box is kept', why: 'The opposite of what NMS does.' },
            { text: 'The count is too low, because NMS suppresses boxes of touching real pieces', why: 'Correct. Heavy true overlap looks like duplicate detections to NMS.' },
            { text: 'The count is exact, because NMS is designed to count', why: 'NMS removes duplicate detections of one object; it knows nothing about distinct touching objects.' },
            { text: 'The count is unaffected, only the labels change', why: 'Suppressed boxes are not counted at all.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'icp-camera-traps-5',
          kind: 'open',
          bridge: 'What is the biggest flaw in the vision step, and how would you fix it?',
          interviewer: 'What is the biggest flaw in the vision step, and how would you fix it?',
          modelAnswer: `Domain shift plus a class mismatch. The weights are trained on COCO: everyday photos, 80 classes, no muffin, chicken or meat. Our inputs are top-down tray photos under oven lighting. So for some foods the count comes from look-alike classes like cake or donut, or is zero.\n\nThe fix, in order of effort: collect and label real tray photos, a few hundred per food to start, fine-tune the small model, and evaluate by per-image count error, not only mAP. I have not built or measured any of that, and the counting accuracy is simply unknown.`,
          keyPoints: [
            'COCO: 80 classes; no muffin, chicken, meat; top-down photos shift the domain',
            'Fix: label real trays, fine-tune, evaluate by per-image count error by food',
            'Say it is unbuilt and unmeasured',
            'Disagreements between Gemini and YOLO are cheap labelling candidates',
          ],
        },
      ],
      takeaway: 'Name the two models and the 0.15 kg assumption, admit the class-list errors, and never claim Pro or a measured count accuracy.',
    },
    {
      id: 'icp-scale-rollout',
      title: 'Scaling, replicas and rollout',
      level: 'deep',
      setup: 'A staff engineer asks how this would run for a fleet of kitchens and how you would ship it safely.',
      steps: [
        {
          id: 'icp-scale-rollout-1',
          kind: 'open',
          interviewer: 'How would you roll this out to real kitchens without risking the existing behaviour?',
          modelAnswer: `Behind a flag, in shadow mode first: run the new path next to the old one on live requests, serve the old answer, and compare the two offline. Then send a small share of traffic to the new path while watching the rule-tier share, retries, critic rejections, latency and chef acceptance. Roll back by flipping the flag, because the provider and blend settings are environment variables.\n\nI would also decide up front what would make me stop: a rising fallback rate, a worse chef acceptance than the old path, or a cost per request above a limit. I have not done this rollout; it is the plan.`,
          keyPoints: [
            'Flag, shadow mode, small share, watch fallback, retries, acceptance, latency, cost',
            'Rollback: configuration flip; settings are env vars',
            'Define stop conditions in advance',
            'It is a plan, not something you ran',
          ],
          pushbacks: [
            { challenge: "Shadow mode doubles your model cost. Is that acceptable?", answer: "For a bounded time and a sample, yes. I would shadow a fraction of requests, or only requests that miss the cache, to cap cost, and set a budget and end date. The cost buys evidence that I am not hurting chefs before they see the output. If the cost were too high, I would compare offline on a replayed request log instead." },
          ],
        },
        {
          id: 'icp-scale-rollout-2',
          kind: 'open',
          bridge: 'Follow-up: with ten replicas, which state is per process and what breaks?',
          interviewer: 'With ten replicas behind a load balancer, which of your state is per process, and what breaks?',
          modelAnswer: `Four things are per process: the first-layer cache, the in-flight map for coalescing, the circuit breaker, and the in-process stats that feed the UI summary. So each replica warms its own cache, can compute the same key at the same time as another replica, and learns independently that a provider is down. The shared Redis layer fixes the cache duplication after the first answer.\n\nNothing breaks outright, because each of those degrades to extra work, not wrong answers. If the cost matters I would share the breaker state and add a lease for cross-replica coalescing. Prometheus aggregates the metrics across replicas, so the dashboards are fine; only the UI summary is per instance.`,
          keyPoints: [
            'Per process: L1 cache, in-flight map, breaker, stats collector',
            'Degrades to extra work, not wrong answers',
            'Shared breaker needs Redis; coalescing across replicas needs a lease',
            'The regressor is loaded or trained at startup per replica from a stored file',
          ],
          code: { lang: "python", caption: "backend/app/main.py (v3), lifespan: per-process startup, Redis attach and regressor warm-up", source: "@asynccontextmanager\nasync def lifespan(app: FastAPI):\n    Base.metadata.create_all(bind=engine)\n    configure_tracing()\n    if settings.REDIS_URL:\n        import redis\n        from app.services.agents.cache_agent import cache_agent\n        cache_agent.attach_redis(redis.Redis.from_url(settings.REDIS_URL, socket_timeout=0.25, socket_connect_timeout=0.25))\n    from app.agent.providers import ml\n    await asyncio.to_thread(ml.load_or_train)  # first request should not pay for model training\n    yield" },
        },
        {
          id: 'icp-scale-rollout-3',
          kind: 'oneword',
          bridge: 'Follow-up on that: what is the name for running the new version beside the old one on live traffic without serving its answers?',
          interviewer: 'What is the deployment technique called where a new version receives live traffic copies but its answers are not served to users?',
          accepted: ['shadow mode', 'shadow', 'shadowing', 'shadow deployment', 'traffic shadowing'],
          explanation: 'Shadow mode runs the new path on real requests and records its output for comparison while users still get the old answer, so you learn about quality and cost without risk.',
        },
        {
          id: 'icp-scale-rollout-4',
          kind: 'open',
          bridge: 'Skeptical probe: what dominates at 100 times the load, your code or the provider?',
          interviewer: 'At 100 times the load, what dominates: your code, or the model provider?',
          modelAnswer: `The provider, almost certainly. I have only measured against a simulated model; a real call takes much longer than my 150 milliseconds, and rate limits and cost per call become the constraints. That is why the cache and coalescing matter, and the saving depends on how repetitive real traffic is.\n\nOn my side the bounded resources are the database pool and the worker thread pool. The regressor and rule tier are cheap. I would size from real numbers: request rate times real model latency gives calls in flight, by Little's law.`,
          keyPoints: [
            'Provider latency, rate limits and cost dominate',
            'Cache and coalescing reduce provider calls; value depends on traffic',
            'Bounded resources: DB pool, worker thread pool',
            "Little's law to size: in flight = rate x latency",
          ],
          extra: "Sizing with Little's law: calls in flight = request rate x real model latency. At 100 req/s and a 2 s model call that is 200 concurrent calls, far above the default thread pool of min(32, cpu + 4) and above any sensible DB pool, which is why an async client and real rate-limit handling matter. These are illustrative numbers, not measurements.",
        },
        {
          id: 'icp-scale-rollout-5',
          kind: 'open',
          bridge: 'What would be the first page, and what would the runbook say?',
          interviewer: 'It is 3 a.m. and the rule-tier share has jumped from near zero to 40 percent. What do you do?',
          modelAnswer: `A rule-tier jump means the LLM and the regressor are both failing or being skipped, so chefs are getting the weakest answers. First I check whether the breaker is open and the provider's error and timeout metrics, to see an outage or a rate limit. Then the critic rejection kinds: a spike in prior divergence points at the regressor, for example a bad model file; a spike in range issues points at a changed output format.\n\nMitigation follows the cause: wait for the provider, flip the flag back to the old path, or restore the model file. Afterwards I write up the cause and add the missing alert or test.`,
          keyPoints: [
            'Rule-tier jump: LLM and regressor both unavailable or rejected',
            'Check breaker, provider errors and timeouts, critic rejection kinds',
            'Mitigate: wait, flip the flag, restore the model file',
            'Postmortem: add the missing alert or test',
          ],
          extra: "Triage order for a rule-tier spike: breaker state and provider error rate, then critic issue kinds (range issues point at output format, prior_divergence at the regressor), then recent deploys and the model file. Keep the first mitigation reversible: a configuration flag.",
        },
      ],
      takeaway: 'Shadow mode and flags for rollout, list what is per process, and size by Little\'s law with a real model latency.',
    },
    {
      id: 'icp-differently',
      title: 'What would you do differently, trade-offs and the one lesson',
      level: 'deep',
      setup: 'The closing round. The interviewer wants reflection, a trade-off you owned and a time you corrected yourself.',
      steps: [
        {
          id: 'icp-differently-1',
          kind: 'open',
          interviewer: 'What would you do differently if you started again?',
          modelAnswer: `I would run the real-model evaluation first, to learn whether the LLM tier adds anything over the regressor, because everything I have is a simulated comparison. I would add an explicit unit column instead of guessing units, collect real chef ratings because history selection and the critic thresholds depend on them, fine-tune the detector on real tray photos, and run the observability stack and the pipeline for real.\n\nThe pattern is that every item replaces an assumption with evidence. I would also start the claims register on day one instead of after the first round of unmeasured numbers.`,
          keyPoints: [
            'Real-model evaluation first; unit column; real ratings; fine-tune detector; run observability and CI',
            'Each item replaces an assumption with evidence',
            'Start the claims register early',
            'Short and concrete; not a long list of regrets',
          ],
          pushbacks: [
            { challenge: "That is a list of things you did not finish. What decision of yours was actually wrong?", answer: "The units. I trusted a magnitude heuristic that looked right on the first recipes and it misread four of the 11 until a test and a live run exposed it. Also, early documents carried performance claims I had not measured. Since then every number gets a script and a label." },
          ],
        },
        {
          id: 'icp-differently-2',
          kind: 'open',
          bridge: 'Okay, tell me about a time you found your own earlier work was wrong.',
          interviewer: 'Tell me about a time you found that your own earlier work was wrong.',
          modelAnswer: `Earlier project documents carried performance claims nobody had measured, and some described embeddings and a vector database that were never in the code. I marked the unmeasured claims as unmeasured, replaced them with numbers produced by scripts, put correction notices on the wrong files and documented the limits. Every figure now traces to a reproducible run with a source and a status of measured, derived or assumption.\n\nA smaller example is the circuit breaker: the notes said half-open lets one trial call through, and when I read the code it admits every caller. I wrote that down as a gap instead of leaving the claim in.`,
          keyPoints: [
            'Situation: unmeasured claims and a wrong embeddings description',
            'Action: relabel, regenerate numbers from scripts, correct files',
            'Result: claims register with measured, derived, assumption',
            '[confirm: whether the earlier documents were your own or a teammate\'s; adjust "my" accordingly]',
          ],
        },
        {
          id: 'icp-differently-3',
          kind: 'open',
          bridge: 'Let me narrow that: describe a trade-off you made and owned.',
          interviewer: 'Describe a trade-off you made, and how you decided.',
          modelAnswer: `Averaging the LLM answer with the regressor. On synthetic data with the simulated LLM it lowered temperature error from about 1.9 to about 1.0 degrees, at the cost of hiding some of the LLM's own judgement. The inverse-variance weight on this data would put about 99 percent on the regressor, so 0.5 is a hedge, not an optimum.\n\nI kept 0.5 deliberately, because tuning the weight to my own generator would overfit to my synthetic world. I made it a setting, so real chef feedback can set it later. I knowingly accepted a worse number on synthetic data to avoid fooling myself.`,
          keyPoints: [
            'Synthetic: temp MAE 1.94 to 0.99 C with the blend (simulated LLM)',
            'Inverse-variance weight about 0.986 on the regressor; 0.5 is a hedge',
            'Configurable weight; fit on real feedback',
            'Trade-off stated as a decision, with a reason',
          ],
          extra: "Inverse-variance weighting: for independent unbiased estimates with variances sx^2 and sy^2, the minimum-variance weight on y is sx^2 / (sx^2 + sy^2). Using MAE as a rough stand-in for the standard deviation: 1.94^2 / (1.94^2 + 0.23^2) = 0.986.",
          code: { lang: "python", caption: "backend/app/agent/loop.py (v3), PredictionAgent._blend: weight on the prior is prior_blend", source: "def _blend(self, phases: list[dict], prior: list[dict]) -> list[dict]:\n    w = self.prior_blend\n    mix = lambda a, b: a * (1 - w) + b * w\n    return [\n        {\"phase_number\": p[\"phase_number\"],\n         \"temperature\": int(round(mix(p[\"temperature\"], q[\"temperature\"]))),\n         \"humidity\": int(round(mix(p[\"humidity\"], q[\"humidity\"]))),\n         \"fan_speed\": int(round(mix(p[\"fan_speed\"], q[\"fan_speed\"]))),\n         \"duration\": max(1, int(round(mix(p[\"duration\"], q[\"duration\"]))))}\n        for p, q in zip(phases, prior)\n    ]" },
        },
        {
          id: 'icp-differently-4',
          kind: 'mcq',
          bridge: 'I am not convinced: check the maths behind that weight.',
          interviewer: 'The simulated-LLM agent had a temperature error of about 1.94 C and the regressor about 0.23 C on synthetic data. Using w = sx^2 / (sx^2 + sy^2) with x the agent and y the regressor, what is the weight on the regressor?',
          options: [
            { text: 'About 0.99', why: 'Correct. 1.94^2 / (1.94^2 + 0.23^2) = 3.76 / (3.76 + 0.053) which is about 0.986. The best blend on this synthetic data nearly ignores the LLM.' },
            { text: 'Exactly 0.5', why: 'That holds only if both estimators were equally accurate; the regressor is about eight times better here.' },
            { text: 'About 0.01', why: 'This is the weight on the noisier estimator, not on the regressor.' },
            { text: 'About 0.23', why: 'That is the regressor\'s error, not a weight.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'icp-differently-5',
          kind: 'open',
          bridge: 'And the single most important lesson?',
          interviewer: 'What is the single most important lesson from this project?',
          modelAnswer: `Measuring finds the real problems. The two worst bugs, the pool deadlock and the unit misread, were found by load testing and by running the system end to end, not by reading code. And the first impressive numbers in the old documents fell apart because nobody had measured them.\n\nSo claims need a script behind them and a label on them. When I say on a synthetic benchmark with a simulated LLM, 99.1 percent of predictions were within tolerance against 78.5 percent for the old design, I can regenerate that with one command and I can say exactly what it does not show: real-kitchen accuracy.`,
          keyPoints: [
            'Measure: both worst bugs found by running, not reading',
            'Claims need a script and a label',
            'One labelled number to close',
            'Offer the reproduce command',
          ],
          extra: "Close with the one labelled number and the reproduce command: on a synthetic benchmark with a simulated LLM, 99.1 percent in tolerance against 78.5 percent for the old design; make eval regenerates it and the claims register lists each figure with its status.",
        },
      ],
      takeaway: 'Reflect with specifics: replace assumptions with evidence, own the 0.5 blend decision, and close on the label.',
    },
    {
      id: 'icp-agent-vs-regressor',
      title: 'So what did the agent add over the regressor alone?',
      level: 'deep',
      setup: 'A sceptical staff engineer has read your benchmark table. They start from the number that undercuts the whole design.',
      steps: [
        {
          id: 'icp-agent-vs-regressor-1',
          kind: 'open',
          interviewer: 'Your regressor alone scores the same as your whole agent. So what did the agent add?',
          modelAnswer: `Not accuracy, on this benchmark. On the synthetic data with the simulated LLM the regressor alone is 99.1 percent in tolerance, the same as the full system. On the cold-start test, a recipe it never saw, it is 99.3 percent against 98.3 for the agent.\n\nWhat the agent adds is behaviour around a model: it checks an LLM answer against an independent estimate, retries with the specific complaints, fails over, and returns a trace of what happened. Whether the LLM improves any answer is unproven until a real-key run.`,
          keyPoints: [
            'Register A9: regressor alone 99.1% (temp MAE 0.227 C); A10 cold start: baseline 68.7%, v3 98.3%, regressor 99.3%; all synthetic, simulated LLM',
            'Concede accuracy; claim robustness, checking, explainability (trace)',
            'The regressor result is circular: same generator for training and test',
            '[confirm: whether the client or a teammate asked for an LLM in the design from the start]',
          ],
          extra: 'The fair framing is that the LLM is a hypothesis the benchmark cannot test. The benchmark does test the mechanism: the fault sweep shows that when the LLM is bad, the system degrades to the regressor, and the critic and clamp keep unsafe values out. That is a safety and availability property, not an accuracy one.',
          pushbacks: [
            { challenge: 'Then the LLM is dead weight and the critic is theatre.', answer: 'On this data you are right that I cannot show a gain from either. The critic only has work to do because the LLM exists. If the real-key run shows the LLM adds nothing, I would ship the regressor and the rule tier with the clamp and delete the LLM path. I will not claim it earns its place before that run.' },
          ],
        },
        {
          id: 'icp-agent-vs-regressor-2',
          kind: 'mcq',
          bridge: 'Check that you read your own table correctly.',
          interviewer: 'What does the cold-start result (baseline 68.7%, agent 98.3%, regressor alone 99.3%, all synthetic) show?',
          options: [
            { text: 'The agent generalises to new recipes better than the regressor', why: 'The regressor is higher, 99.3 against 98.3, so this reading is wrong.' },
            { text: 'The old design was much worse on unseen recipes, and the regressor generalises easily because the synthetic rule is shared across recipes', why: 'Partly right but it omits the agent; the agent is far above the old design too.' },
            { text: 'Both new designs beat the old one by about 30 points, and the regressor matching the agent says more about the shared generator than about real recipes', why: 'Correct. The synthetic rule is the same for every recipe, so the regressor transfers easily; the result does not show real cold-start behaviour.' },
            { text: 'Cold start proves the LLM tier is needed for new recipes', why: 'The opposite: the regressor alone does at least as well on this data.' },
          ],
          answerIndex: 2,
        },
        {
          id: 'icp-agent-vs-regressor-3',
          kind: 'open',
          bridge: 'Curveball: I am your CTO and I say delete the LLM tomorrow. What breaks?',
          interviewer: 'I am the CTO and I tell you to delete the LLM tomorrow. What breaks, and what do you lose?',
          modelAnswer: `On the synthetic metrics nothing breaks, and that is the problem with the benchmark. What I lose is the thing I could not test: an answer for a recipe with no history or training data, and the natural-language reasoning over history that I never showed to be better.\n\nI would keep the regressor, the rule tier and the clamp, remove the LLM call and the critic, and keep the trace. That simpler service would be cheaper, faster and testable. I would only put the LLM back if a real-key run beat it on gross errors and chef acceptance.`,
          keyPoints: [
            'Nothing breaks on the synthetic metrics; say that',
            'Lost: unproven value on unseen recipes; kept: regressor, rule tier, clamp, trace',
            'Cost and latency benefit of removing the LLM',
            'Bring it back only on real evidence',
          ],
        },
        {
          id: 'icp-agent-vs-regressor-4',
          kind: 'open',
          bridge: 'One line: why would the critic still matter without an LLM?',
          interviewer: 'In one sentence: without the LLM, does the critic still matter?',
          modelAnswer: `No. The critic exists to judge an LLM answer against the regressor, so with no LLM it has nothing to check; the clamp and the oven limits are what remain.`,
          keyPoints: [
            'The critic is the evaluator for the LLM; no generator, no evaluator',
            'Clamp stays as the last line of defence',
          ],
        },
      ],
      takeaway: 'Concede that accuracy does not favour the agent, say what it adds instead, and say what you would remove if the real run does not support it.',
    },
    {
      id: 'icp-why-gemini',
      title: 'Why Gemini, and what would you compare it with',
      level: 'core',
      setup: 'A hiring manager asks about the model choice. The sources record which Gemini model the code used, not why it was chosen.',
      steps: [
        {
          id: 'icp-why-gemini-1',
          kind: 'open',
          interviewer: 'Why Gemini and not another model?',
          modelAnswer: `The code uses Gemini 2.5 Flash for both the program prediction and the food naming on the camera path. A fast, lower-cost tier fits a request that should come back quickly, and one multimodal model covers the photo step and the text step with one SDK.\n\nI did not benchmark Gemini against other models, so I cannot say it was the best. The harness has a provider flag, so comparing is a configuration change, and it is the first thing I would do once there is a real key.`,
          keyPoints: [
            'Gemini 2.5 Flash is the model in the camera-model setting; a Pro setting exists in config but is never read',
            'Reasons you can state: speed and cost tier, one multimodal model for photo and text, one SDK',
            '[confirm: whether the model choice was yours, the team\'s or the client\'s, and what keys or credits were available]',
            'No comparison with other models was run',
          ],
          extra: 'Do not say the system uses Pro. Do not quote Gemini pricing or limits from memory; check the current Google pages if asked. The accuracy numbers in this project come from a simulated LLM and say nothing about Gemini.',
          pushbacks: [
            { challenge: 'So you picked a vendor without evidence.', answer: 'For the prediction path I did not have a real-key evaluation, so yes, the choice rests on speed, cost tier and the multimodal need, not on a measured comparison. I would not defend it as the best model. I would defend that the system does not depend on the choice, because the provider is behind an interface and a flag.' },
          ],
        },
        {
          id: 'icp-why-gemini-2',
          kind: 'open',
          bridge: 'How would you actually compare two models here?',
          interviewer: 'How would you run that comparison properly?',
          modelAnswer: `Same held-out loads and the same scoring for each model: gross-error rate, in-tolerance share, retry and fail-over rates, latency percentiles and cost per thousand requests. I would sweep temperature for each, run each several times because outputs vary, and report ranges.\n\nI would also test the unseen-recipe case separately, since that is where an LLM is supposed to beat the regressor. And the ground truth should be chef-approved final settings, not my generator.`,
          keyPoints: [
            'Metrics: gross error, in-tolerance, retries, failovers, p50/p95, cost per 1,000',
            'Temperature sweep; repeated runs; ranges not best runs',
            'Separate cold-start test; real ground truth',
          ],
        },
        {
          id: 'icp-why-gemini-3',
          kind: 'open',
          bridge: 'Curveball: is it acceptable to send the recipes and tray photos to a third-party API?',
          interviewer: 'The recipes are the client\'s data and the photos show their kitchen. Is sending them to a third-party API acceptable?',
          modelAnswer: `It depends on the client's contract and the provider's data terms, and that is a decision for them, not for me. What leaves the system is the baseline recipe numbers, the load, selected history and, on the camera path, the tray photo. I would check what the provider retains and whether it trains on API data, and use terms or a region that the client accepts.\n\nIf the answer were no, the design still works: the regressor and rule tier run locally, and a smaller local model or a vision model on the device could replace the cloud call.`,
          keyPoints: [
            'What is sent: recipe numbers, load, rated history, tray photos on the camera path',
            'Decision belongs to the client contract and the provider terms; check retention and training use',
            'Fallback: regressor and rule tier run locally; YOLO already runs locally',
            '[confirm: what the client agreed to about third-party APIs]',
          ],
        },
        {
          id: 'icp-why-gemini-4',
          kind: 'mcq',
          bridge: 'Quick fact check on your own config.',
          interviewer: 'Your config has a Pro model setting and a Flash model setting. Which statement is true about the code?',
          options: [
            { text: 'The code uses Pro for prediction and Flash for the camera', why: 'No: the Pro setting is never read.' },
            { text: 'The code reads the camera-model setting, Gemini 2.5 Flash, for both prediction and food naming; the Pro setting is unused', why: 'Correct. Do not imply you used Pro.' },
            { text: 'The code picks Pro when the load is large', why: 'There is no such logic.' },
            { text: 'The code uses YOLO instead of Gemini for prediction', why: 'YOLO counts pieces on the camera path; it does not predict programs.' },
          ],
          answerIndex: 1,
        },
      ],
      takeaway: 'State the model plainly (Flash, never Pro), admit no comparison was run, and know what data would leave the system.',
    },
    {
      id: 'icp-disagreement',
      title: 'A time you pushed back or disagreed',
      level: 'warmup',
      setup: 'A behavioural round. The sources do not record any disagreement with a named person, so the only honest story is the one the source does show: a fix you believed in but did not make on your own.',
      steps: [
        {
          id: 'icp-disagreement-1',
          kind: 'open',
          interviewer: 'Tell me about a time you disagreed with a decision, or had to push for something.',
          modelAnswer: `The one I can describe is the temperature units. The recipe files have no unit, and the first version guessed from magnitude. I thought the right fix was an explicit unit field, which means a schema migration on data that was not mine to change.\n\nSo I did not make it on my own. I fixed what was safe, converting at the seeding boundary with a test, wrote up the case for the migration with an expand-and-contract plan, and left the decision with the people who own the data.`,
          keyPoints: [
            'Facts from the sources: unit-less files, magnitude guess, migration deliberately not made without asking',
            '[confirm: who you raised it with, what they said, whether it was approved; the sources do not record a disagreement, so do not invent one]',
            'Structure: situation, what you believed, what you did safely, how you escalated, result',
            'If there was no real disagreement, say "a time I pushed for a change that I could not make alone"',
          ],
          extra: 'Alternative honest stories from the sources: replacing unmeasured claims in earlier documents with script-generated numbers and a register, and choosing to keep the blend weight at 0.5 instead of the 0.99 the synthetic data suggested. Pick the one you actually lived.',
          pushbacks: [
            { challenge: 'That is not a disagreement. Nobody pushed back on you.', answer: 'You are right that I cannot point to an argument with a named person. What it shows is how I handle a change I believe in but do not own: do the safe part, make the case in writing with a plan, and let the owners decide. If you want a story with a real argument, I would tell you the blend-weight decision, where the data argued one way and I chose another.' },
          ],
        },
        {
          id: 'icp-disagreement-2',
          kind: 'open',
          bridge: 'What if they had said no to the migration?',
          interviewer: 'What if the owners had said no to the migration?',
          modelAnswer: `Then I would keep the safe fix and make the risk visible. Conversion at the boundary stays, the unit-guessing helper is gone, and I would add a test over every seeded recipe asserting plausible ranges, so a wrong unit fails loudly. I would write down that the data still carries no unit and what would trigger revisiting it.\n\nIt is their system and their risk call. My job is to give them the evidence and the cost of each option.`,
          keyPoints: [
            'Keep the boundary conversion and data tests',
            'Make the residual risk visible in writing',
            'Disagree and commit; revisit on a trigger',
          ],
        },
        {
          id: 'icp-disagreement-3',
          kind: 'open',
          bridge: 'Now one where the evidence disagreed with your choice.',
          interviewer: 'Tell me about a decision where the data pointed one way and you chose another.',
          modelAnswer: `The blend between the LLM answer and the regressor. On the synthetic data with the simulated LLM, the inverse-variance weight puts about 99 percent on the regressor, so the data said to nearly ignore the LLM. I kept the weight at 0.5.\n\nMy reason was that the synthetic data is my own generator, and tuning to it would overfit to my assumptions. I made the weight a setting so real chef feedback can set it, and I wrote the 99 percent number down next to the 0.5 so nobody thinks 0.5 is optimal.`,
          keyPoints: [
            'Inverse-variance weight about 0.986 on the regressor (1.94 vs 0.23 C, synthetic)',
            'Chose 0.5 as a hedge against overfitting a synthetic generator',
            'Configurable; fit on real feedback',
            'Say it was a judgement, not a finding',
          ],
        },
        {
          id: 'icp-disagreement-4',
          kind: 'open',
          bridge: 'Last one: what do you do when a senior engineer disagrees with your design?',
          interviewer: 'A senior engineer disagrees with your design in review. What do you do?',
          modelAnswer: `I ask for the concrete failure they see and try to turn it into a test or a measurement, because that settles most technical disagreements faster than arguing. If it is a trade-off, I write both options with their costs and let the owner decide. If they are right I change it, and if I still disagree I say why once and then follow the decision.`,
          keyPoints: [
            'Turn opinions into a test or a measurement',
            'Write options and costs for trade-offs',
            'Disagree once, then commit',
          ],
        },
      ],
      takeaway: 'Use the unit-migration story as a case of pushing for something you did not own, and be explicit that no named argument is recorded.',
    },
    {
      id: 'icp-first-week',
      title: 'Walk me through your first week on this system',
      level: 'warmup',
      setup: 'The closing question of many loops: what would you actually do on day one, using the real commands and checks from your repository.',
      steps: [
        {
          id: 'icp-first-week-1',
          kind: 'open',
          interviewer: 'Suppose you join and inherit ChefPulse. What does your first week look like?',
          modelAnswer: `Day one is to run it: tests, the evaluation, the load test, and read the claims register so I know which numbers are measured and which are assumptions. Then I read the request path and the agent loop with the trace panel open, and trace three requests by hand: a cache hit, a retry and a fail-over.\n\nBy the end of the week I want three things written down: what is verified, what is only defined, such as the Grafana stack and the CI run, and the top risks. I would fix nothing big before I can say that.`,
          keyPoints: [
            'Run: make test, make eval, make loadtest (as named in the claims register); make coverage',
            'Read the claims register; separate measured, derived, assumption',
            'Trace three request shapes by hand',
            'Write up verified versus defined-only versus risks',
          ],
          code: {
            lang: 'bash',
            caption: 'Reproduce commands as named in the claims register (tasks/chefpulse-claims-register.md); run from the repo root',
            source: `make test        # 59 tests (Q1)
make coverage    # backend/app line coverage (Q2)
make eval        # accuracy, ablation, cold start, fault sweep (A1-A12)
make loadtest    # speedup, p95, call counts (L1-L6)`,
          },
          pushbacks: [
            { challenge: 'Nothing about talking to the people who use it?', answer: 'That belongs in week one too and it is a gap in my plan as I said it. I would sit with a chef or whoever owns the oven platform, watch them use a prediction, and ask what they ignore and what they distrust. The code tells me what the system does; only they can tell me whether it is useful.' },
          ],
        },
        {
          id: 'icp-first-week-2',
          kind: 'open',
          bridge: 'What would you check first on a service someone else built?',
          interviewer: 'What would you check first on a service you did not build, before changing anything?',
          modelAnswer: `Whether it can fail safely and whether I would know. For this service: what answers a chef gets when the provider is down, is the rule tier alerting, what is the worst-case wait, is anything secret in the repository history, and does CI actually run. Those are questions about failure, not features.\n\nThen I read the tests for the behaviours I care about and run them, because tests tell me what the authors thought mattered.`,
          keyPoints: [
            'Failure behaviour, alerts, worst-case latency, secrets in history, CI actually running',
            'Known answers for ChefPulse: rule tier answers; alert not run; 24 s worst case derived; old key in history until rotated; CI not yet run on GitHub',
            'Read and run tests as documentation',
          ],
        },
        {
          id: 'icp-first-week-3',
          kind: 'mcq',
          bridge: 'Quick check on reproducing the numbers.',
          interviewer: 'Which command regenerates the accuracy, ablation, cold-start and fault-sweep numbers?',
          options: [
            { text: 'make loadtest', why: 'That regenerates the speedup, p95 and call-count numbers.' },
            { text: 'make coverage', why: 'That produces the line coverage figure.' },
            { text: 'make test', why: 'That runs the 59 tests; it does not produce the benchmark.' },
            { text: 'make eval', why: 'Correct. The claims register lists make eval as the reproduce command for the accuracy rows.' },
          ],
          answerIndex: 3,
        },
        {
          id: 'icp-first-week-4',
          kind: 'open',
          bridge: 'And by day thirty, what ships?',
          interviewer: 'By day thirty, what would you have shipped?',
          modelAnswer: `The real-key evaluation, so that every simulated number gets a measured counterpart or is retired. A total request deadline and the half-open breaker fix. CI running on GitHub with secret scanning. And a shadow-mode rollout plan with stop conditions.\n\nI would also have rotated or confirmed rotation of the old secrets, because that one does not wait.`,
          keyPoints: [
            'Real-key evaluation; request deadline; breaker fix',
            'CI running, secret scanning, rotation of old keys',
            'Shadow rollout plan with stop conditions',
            'Real chef feedback collection started',
          ],
        },
      ],
      takeaway: 'Name the real commands, say what is verified versus defined-only, and fit the one-month plan to the gaps you already know.',
    },
  ],
}
