import type { Guide } from '../guide-schema'

export const guide: Guide = {
  "slug": "agent-finetuning",
  "intro": "Fine-tuning means continuing to train a model's weights on your own examples so that it behaves differently from the version you downloaded or rented. It sits in Tier D of the roadmap with the priority \"Low for now\", and that ranking is correct: most problems that look like they need a tuned model are solved earlier by a clearer prompt, better context, a retrieval step, a better tool, or an eval that shows what is actually failing. This guide is for the moment after you have done all of that and one narrow, high-volume job is still too slow, too expensive, too private or too inconsistent on the model you use today.\n\nIt builds the topic from the bottom. First the decision (when tuning pays and when it is a distraction), then the mechanisms at concept level with arithmetic you can check: supervised fine-tuning, LoRA and QLoRA, DPO, distillation, and reinforcement-learning fine-tuning, which links to Vertical 3. Then data quality, which decides most outcomes, then serving a tuned model with vLLM and what quantisation costs you in accuracy. The centre of the guide is the roadmap's practical use case, an intent router, walked through end to end with an honest comparison method. I ran everything that fits on a laptop (data preparation, the evaluation harness, the arithmetic and a quantisation experiment) and I did not run any training, because there is no GPU in this environment. Every block says which it is.",
  "readingMinutes": 45,
  "sections": [
    {
      "id": "where-it-sits",
      "title": "1. Where fine-tuning sits, and the vocabulary",
      "blocks": [
        {
          "type": "p",
          "text": "In the \"Agent = Model + Harness\" picture, fine-tuning is the only technique in this vertical that changes the **model** rather than the **harness**. Everything else (prompting, context engineering, tools, retrieval, memory, routing, evals) shapes what goes into the model or what happens to its output. Fine-tuning changes the function the model computes. That is why it is powerful and why it is expensive in a way that prompt changes are not: a prompt edit is a text diff you can revert in a second, while a tuned model is a new artefact that you have to train, evaluate, store, serve, version and eventually retrain when the base model it was built on is retired."
        },
        {
          "type": "p",
          "text": "The syllabus tags this topic \"Low for now\", and gives the reason itself: \"Most problems are solved earlier by better context, tools, retrieval and evals.\" I agree, with one refinement. The skill worth having now is not running a training job. It is being able to say, for a specific task, whether a tuned model could beat the alternative, and what evidence would settle it. The training run is the cheap part. The decision and the measurement are the engineering."
        },
        {
          "type": "terms",
          "items": [
            {
              "term": "Base model / checkpoint",
              "meaning": "The set of trained weights you start from. A **pretrained** base only predicts text; an **instruct** or **chat** model has already been post-trained to follow instructions. Most application fine-tuning starts from an instruct model."
            },
            {
              "term": "Weights / parameters",
              "meaning": "The numbers inside the model that training adjusts. A 7-billion-parameter model has about seven billion of them. Fine-tuning changes some or all of them."
            },
            {
              "term": "SFT (supervised fine-tuning)",
              "meaning": "Training on input-output examples with the same next-token loss used in pretraining, so the model learns to produce the outputs you show it for inputs like yours."
            },
            {
              "term": "PEFT (parameter-efficient fine-tuning)",
              "meaning": "A family of methods that freeze the original weights and train a small number of added parameters instead. LoRA is the most common."
            },
            {
              "term": "LoRA / adapter",
              "meaning": "Low-Rank Adaptation. You learn two thin matrices per target layer whose product is added to the frozen weight. The learned thin matrices, saved as a small file, are the **adapter**."
            },
            {
              "term": "QLoRA",
              "meaning": "LoRA trained on top of a base model whose frozen weights are stored in 4-bit precision, to cut memory enough to tune bigger models on one GPU."
            },
            {
              "term": "DPO (direct preference optimisation)",
              "meaning": "A training method that learns from pairs (a preferred answer and a rejected answer to the same prompt) without training a separate reward model or running a reinforcement-learning loop."
            },
            {
              "term": "Distillation",
              "meaning": "Training a smaller **student** model to imitate a larger **teacher**, either by matching the teacher's output probabilities or, more commonly with hosted models, by training on the teacher's generated text."
            },
            {
              "term": "Quantisation",
              "meaning": "Storing or computing with weights at lower numeric precision (for example 8-bit or 4-bit instead of 16-bit) to save memory and often time, at some cost in accuracy."
            },
            {
              "term": "Serving",
              "meaning": "Running a model behind an endpoint so applications can call it. vLLM is an open-source inference server for this."
            },
            {
              "term": "Held-out set",
              "meaning": "Examples the model never trained on and you never tuned against, used only to measure. It is the thing that makes a before-and-after comparison honest."
            }
          ]
        },
        {
          "type": "callout",
          "tone": "note",
          "title": "Priority, honestly stated",
          "text": "The syllabus gives this topic \"Low for now\" and the study order puts it last, in weeks 17 to 20, \"only if your project needs it\". Reading this guide does not obligate you to run a fine-tune. If you finish it able to say clearly why you would not fine-tune a given system, that is a perfectly good outcome."
        }
      ]
    },
    {
      "id": "when-it-pays",
      "title": "2. When fine-tuning pays, and when it does not",
      "blocks": [
        {
          "type": "p",
          "text": "Start from what fine-tuning is good at. It changes **behaviour**: a format the model keeps getting slightly wrong, a tone or house style, a decision boundary that is specific to your data (this ticket is a refund request, that one is a complaint), the habit of calling your tools with your argument conventions. It can make a small model reliably good at one narrow task, which turns into lower cost per call and lower latency. And it lets you run the model in your own environment when data cannot leave it."
        },
        {
          "type": "p",
          "text": "What it is bad at is **adding knowledge**. If you want a model to answer questions about your product docs, put the docs in context through retrieval (topic 11). Weights are a poor database: facts trained in are hard to update, hard to attribute, and hard to delete, and the model will confabulate around the gaps. The LIMA paper's headline claim points the same way: its authors report tuning a 65B model on only 1,000 carefully curated prompt-response pairs with plain supervised loss and conclude that almost all knowledge is learned in pretraining, so a small amount of instruction data mostly teaches the model which of its existing capabilities to show. Fine-tuning steers; it does not teach new facts at scale."
        },
        {
          "type": "table",
          "head": [
            "Situation",
            "Reach for",
            "Why not fine-tune first"
          ],
          "rows": [
            [
              "Model lacks your private or recent facts",
              "Retrieval, tools",
              "Weights are hard to update and cannot cite a source. Retrieval updates the moment the document does."
            ],
            [
              "Output is the wrong shape or occasionally invalid",
              "Structured outputs, validate-and-retry, a clearer schema",
              "Cheap, reversible, and the provider may enforce the schema for you."
            ],
            [
              "Quality is mediocre and you do not know why",
              "Evals, then trace reading",
              "You cannot tell whether a tuned model is better without a measure; you would be guessing twice."
            ],
            [
              "One narrow task, millions of calls, a small model nearly good enough",
              "Fine-tune (candidate)",
              "Here the per-call saving can repay the fixed cost, if the eval says it holds quality."
            ],
            [
              "Data must stay on your infrastructure or the device is offline",
              "Open model, maybe tuned",
              "A constraint, not an optimisation. Then the question is which open model, and whether it needs tuning at all."
            ],
            [
              "A style or format the base model cannot hold even with examples in the prompt",
              "Fine-tune (candidate)",
              "If few-shot examples in the prompt fail, weights may be the only lever left."
            ]
          ],
          "caption": "A decision table. Fine-tuning is the last row to reach for, not the first."
        },
        {
          "type": "p",
          "text": "The order I would follow is a ladder, and you only climb a rung when the eval says the rung below is exhausted. One: write the eval set and a baseline with the best model you can afford. Two: improve the prompt and few-shot examples. Three: add retrieval or tools if the failure is missing information. Four: route easy cases to a cheaper model and keep the hard tail on the big one (topic 20). Five: only now consider tuning a small model to take over the high-volume part. OpenAI's model-optimisation guide lays out the same sequence: evals first, then prompt engineering, then fine-tuning, with the stated use case that you can \"train a smaller, cheaper, faster model to excel at a particular task where a larger model is not cost-effective\" (read December 2026)."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "Is the failure about missing information?        -> retrieval / tools, not weights\nIs it about format validity?                     -> structured output + retry\nDo you have a frozen eval set and a baseline?    -> no: stop, build that first\nDoes the prompted large model pass the bar?      -> yes: you may still tune for cost/latency\nIs the task narrow, high volume, stable labels?  -> yes: candidate for a tuned small model\nCan the tuned model be re-evaluated on every     -> no: you will drift without noticing;\nbase-model or label change?                         do not ship it",
          "caption": "The decision ladder as a checklist. Every line is something you can answer from your eval set and traces, not from taste."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: the provider guide puts evals before tuning, and warns the menu moves",
          "text": "OpenAI's model-optimization guide (developers.openai.com, read December 2026) orders the work as evals, prompt engineering, then fine-tuning, and lists supervised fine-tuning, vision fine-tuning and DPO as the methods. The same page said eligible customers could create new fine-tuning jobs until December 15, 2026, provided the base model is still available. I am reporting what the page said on the day I read it, not advising on eligibility. The lesson is practical: the set of models you can tune on a hosted service is a moving target, and a tuned model is tied to a base model that can be retired. Check the live page and your own account before planning around it."
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Fine-tuning before you have an eval set",
          "text": "The syllabus names this as the main reason not to tune. Without a frozen eval set you cannot say whether the tuned model is better, equal or worse. Training loss going down tells you the model fits your training data, nothing else. Teams that skip this step ship a model that feels better on the five examples they tried and regresses on cases nobody looked at."
        }
      ]
    },
    {
      "id": "mechanisms",
      "title": "3. What changes in the model: SFT, LoRA, QLoRA, DPO",
      "blocks": [
        {
          "type": "p",
          "text": "You do not need transformer mathematics for this guide, but you do need three facts. A model is a large collection of weight matrices. Generating text is repeatedly computing a probability for the next token and picking one. Training nudges the weights so the probability of the right next token goes up. Everything below is a variation on which weights move and what counts as \"right\"."
        },
        {
          "type": "p",
          "text": "**Supervised fine-tuning** is the simplest case. Each example is a prompt plus the exact completion you want. The loss is token-level cross-entropy: for each target token, take the negative log of the probability the model gave it, and sum. TRL's documentation describes it as minimising the negative log-likelihood of the target sequence conditioned on the input, with padding positions ignored. Two practical details matter more than the maths. First, **loss masking**: do you train on the whole sequence or only on the assistant's reply. For a router whose reply is one word, training on the system prompt and user message as well spends most of the gradient teaching the model to reproduce your prompt. TRL exposes `assistant_only_loss=True` for conversational data, and notes it needs a chat template with generation markers (for some model families TRL patches the template for you). For prompt-completion data the loss is on the completion by default. Second, **the chat template**: the exact special tokens that wrap system, user and assistant turns must match between training and serving, or you train one format and serve another."
        },
        {
          "type": "code",
          "lang": "json",
          "source": "{\"messages\": [\n  {\"role\": \"system\", \"content\": \"Classify the customer message into one of: refund, order_status, cancel, human, other. Reply with the label only.\"},\n  {\"role\": \"user\", \"content\": \"hello! I want my money back for order 29772\"},\n  {\"role\": \"assistant\", \"content\": \"refund\"}\n]}",
          "caption": "One real row of the SFT file my preparation script wrote (the conversational format TRL documents). With assistant-only loss, only the word `refund` contributes to the gradient."
        },
        {
          "type": "p",
          "text": "**Full fine-tuning** updates every weight. It needs memory for the weights, the gradients and the optimiser state, which for the Adam optimiser means two extra values per weight on top of the weight and its gradient. That is why people reach for parameter-efficient methods."
        },
        {
          "type": "p",
          "text": "**LoRA** freezes the original weight matrix `W` and learns a correction as the product of two thin matrices. If `W` is `d_out x d_in`, you train `A` (`r x d_in`) and `B` (`d_out x r`) where the rank `r` is small, and the layer computes `W x + (alpha / r) * B A x`. The LoRA paper (Hu et al., 2021) reports that this can cut trainable parameters by a factor of 10,000 and GPU memory by about three times against full fine-tuning of GPT-3 175B with Adam, and that it adds no inference latency because the product can be merged into `W` after training. Those figures are the authors' abstract claims, not something I reproduced."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import math\n\n# 1. LoRA parameter count for ONE weight matrix (illustrative dims, not a specific model)\nd_out, d_in, r = 4096, 4096, 16\nfull = d_out * d_in\nlora = r * (d_in + d_out)          # A: r x d_in, B: d_out x r\nprint(f\"full matrix params={full:,}  LoRA r={r} params={lora:,}  ratio={lora/full:.4%}\")\n# scale used in forward pass: W' = W + (alpha/r) * B @ A\nfor alpha in (8, 16, 32): print(f\"  alpha={alpha}: scale alpha/r = {alpha/r}\")",
          "caption": "Part one of a script I ran: parameter count for ONE matrix with illustrative dimensions (not a specific model). The same script printed the output shown in the next example."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: how small is a LoRA adapter",
          "text": "Take one 4096 by 4096 weight matrix, which has 4096 x 4096 = 16,777,216 parameters. With rank r = 16 the adapter has r x (d_in + d_out) = 16 x 8192 = 131,072 parameters, which is 0.78 percent of the matrix (the script printed `ratio=0.7812%`). The `alpha / r` factor is only a scale: with r = 16, alpha = 16 gives 1.0, alpha = 32 gives 2.0. That is why changing rank while holding `alpha / r` fixed leaves the update's overall size comparable. A real model has dozens of layers and several matrices per layer, so multiply accordingly, but the ratio holds: you train around one percent of the numbers and save a file that is megabytes rather than gigabytes."
        },
        {
          "type": "p",
          "text": "Which matrices do you adapt? The PEFT documentation lets you set `target_modules` to a list of names, a regex, or `\"all-linear\"`. The Thinking Machines Lab post \"LoRA Without Regret\" (Schulman and colleagues, September 2025) reports that applying LoRA to all layers, especially the MLP layers, works much better than attention-only LoRA even with matched parameter counts, that LoRA matches full fine-tuning on small-to-medium instruction-tuning and reasoning datasets while falling behind when the dataset exceeds the adapter's capacity, and that the best LoRA learning rate was consistently about ten times the full fine-tuning rate. Treat those as one well-regarded lab's findings. TRL's own docs say something consistent about rate: when training adapters you typically use a higher rate, around 1e-4."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: what the TRL and PEFT docs actually default to",
          "text": "From the TRL SFT documentation (read December 2026): `SFTTrainer` takes a `peft_config` and a conversational dataset; its default `SFTConfig` learning rate is 2e-5 for full tuning and the docs advise about 1e-4 when training adapters; `max_length` defaults to 1024 and sequences beyond it are truncated; the model dtype defaults to float32 when you pass a model id string unless you set `model_init_kwargs`. From the PEFT `LoraConfig` reference: `r` defaults to 8, `lora_alpha` to 8, `lora_dropout` to 0.0, `target_modules` to an architecture-dependent choice, and `\"all-linear\"` is available. These defaults are exactly the sort of thing that changes between versions. Print the resolved config of your own run into the run log so you can reproduce it."
        },
        {
          "type": "p",
          "text": "**QLoRA** (Dettmers et al., 2023) keeps the frozen base weights in 4-bit precision during training and backpropagates through them into the LoRA adapters. The abstract credits three ideas: a 4-bit data type called NormalFloat (NF4), double quantisation (quantising the quantisation constants), and paged optimisers to absorb memory spikes, and reports tuning a 65B-parameter model on a single 48 GB GPU while preserving 16-bit fine-tuning task performance. In TRL you combine `quantization_config` (a bitsandbytes config) with `peft_config`. The trade is memory for some speed and some precision: you can tune a bigger base model on a smaller GPU, but, as I understand the method, the frozen weights are dequantised as needed in the forward pass, and the quantisation error in them stays."
        },
        {
          "type": "p",
          "text": "**DPO** learns from preferences instead of single right answers. Each example is a prompt with a `chosen` and a `rejected` completion. The loss pushes up the log-probability ratio (policy over a frozen reference copy) of the chosen answer relative to the rejected one, scaled by a parameter `beta`. The DPO paper's pitch is that this removes the separate reward model and the reinforcement-learning loop of RLHF and replaces them with a classification-style loss. TRL's `DPOTrainer` expects `prompt`, `chosen` and `rejected` fields, and defaults `beta` to 0.1 and the learning rate to 1e-6 (about 1e-5 for adapters, per its docs)."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import math\nbeta = 0.1\ndef dpo_loss(lr_chosen, lr_rejected):\n    margin = beta * (lr_chosen - lr_rejected)   # lr_* = log pi_theta - log pi_ref\n    return -math.log(1 / (1 + math.exp(-margin))), margin",
          "caption": "The DPO loss for one pair, as I ran it (the full script is `math_demo.py`; this is the function). Note it never samples from the model, it only needs log-probabilities of two fixed completions."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: reading the DPO loss",
          "text": "With beta = 0.1 and a model identical to its reference (both log-ratios zero), the margin is 0 and the loss is -ln(0.5) = 0.6931, which is what the script printed. If the tuned model has raised the chosen answer by 2.0 nats and lowered the rejected one by 1.0 relative to the reference, the margin is 0.1 x 3.0 = 0.30 and the loss falls to 0.5544. A pair where training made things worse, chosen down by 6.0 and rejected up by 4.0, has margin -1.00 and loss 1.3133. The practical reading: DPO loss near 0.69 at the start is normal, a steady decline means the model separates your pairs, and a pair set where chosen and rejected differ only in length will teach length, not quality. TRL's docs note that in practice the effect is often to suppress the rejected completion rather than to raise the chosen one."
        },
        {
          "type": "callout",
          "tone": "note",
          "title": "SFT first, preference tuning second",
          "text": "DPO assumes the model can already produce reasonable answers; the pairs only say which is better. In practice that means SFT on good examples, then DPO if you have meaningful preference data. For a classifier-style router, where there is one right label, plain SFT is the right tool and DPO adds nothing."
        }
      ]
    },
    {
      "id": "distill-rl",
      "title": "4. Distillation and reinforcement-learning fine-tuning",
      "blocks": [
        {
          "type": "p",
          "text": "**Distillation** is the oldest of these ideas. Hinton, Vinyals and Dean (2015) showed that you can compress the knowledge of a large model or ensemble into a smaller one by training the small model to match the big one's output probabilities (the soft targets carry more information than a hard label, since they say which wrong answers are nearly right). That version needs access to the teacher's probabilities, which you have when the teacher is an open model you run yourself."
        },
        {
          "type": "p",
          "text": "With a hosted teacher you usually only get text. The common practice is therefore **sequence-level distillation**: run the teacher over a large pool of realistic inputs, optionally filter or grade its outputs, and fine-tune the student on those input-output pairs with ordinary SFT. For the intent router this means taking unlabelled customer messages from your logs, labelling them with the best model you have (and a human spot-check), and using those labels to train the small model. DSPy takes the same view of it: its `BootstrapFinetune` optimiser \"distills a prompt-based DSPy program into weight updates\", producing a program with the same steps where each step runs on a fine-tuned model (DSPy optimisers documentation, read December 2026)."
        },
        {
          "type": "list",
          "items": [
            "**The student inherits the teacher's mistakes.** If the teacher mislabels a class, the student learns the mislabel confidently. Spot-check teacher labels by hand, especially for rare classes.",
            "**The student is capped near the teacher on that task.** Distillation buys cost and latency, not extra accuracy. Your eval compares the student to the teacher, and the honest hope is to lose very little.",
            "**Check the terms.** Providers' terms of service can restrict using model outputs to train other models. Read the terms for the teacher you plan to use before you build a pipeline on its outputs; I did not verify any specific provider's current wording.",
            "**Distribution matters more than volume.** Teacher outputs on realistic inputs from your own traffic beat many more outputs on synthetic prompts that look nothing like production."
          ]
        },
        {
          "type": "p",
          "text": "**Reinforcement-learning fine-tuning** replaces \"imitate this answer\" with \"get a high score\". The model generates attempts, a grader or verifier scores them, and training raises the probability of high-scoring attempts. It is the technique behind much recent progress on reasoning and agentic coding, and it needs two things you may not have: a reliable reward (a code-checking verifier, or a rubric-and-judge setup) and an environment to run attempts in. Vertical 3 of this site covers exactly that (RL foundations, environment and task anatomy, graders and reward hacking, rubrics and judges). The reason to know about it here is one connection: **the grader is the product**. A tuned model will find every gap in a weak grader, so the reward-hacking material in Vertical 3 applies in full."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: LoRA is reported to be enough for RL, and that is the lab's own claim",
          "text": "The Thinking Machines \"LoRA Without Regret\" post reports that policy-gradient reinforcement learning matched full fine-tuning even at LoRA rank 1, and attributes this to RL learning only about one bit of information per episode, far less than supervised learning absorbs. That is the authors' result and reasoning. I could not find an independent reproduction while researching, so treat it as a promising claim rather than settled practice. If it holds, it is good news for small-budget RL work: the capacity you need is small, and the hard parts are the environment and the grader."
        },
        {
          "type": "p",
          "text": "A realistic route for a working engineer: SFT or distillation for the narrow production task, and RL-based tuning only if you are building towards agentic behaviour that a verifier can score (your Vertical 3 environments are the right place to learn that). Do not start with RL because it sounds more advanced. It is the most expensive route in compute, in engineering and in the amount of grader design you have to get right."
        }
      ]
    },
    {
      "id": "data-quality",
      "title": "5. Data quality decides the outcome",
      "blocks": [
        {
          "type": "p",
          "text": "The syllabus line is \"a few hundred excellent examples often beat thousands of noisy ones\". LIMA is the paper people cite for this, and its claim is narrower than the slogan: 1,000 curated pairs were enough to produce a strong instruction-following model from a pretrained base. For your task the lesson is about leverage. One mislabelled example in a hundred is a bug you ship, and in a classifier trained on a few hundred rows, a whole systematic mistake (every message mentioning \"charge\" labelled `refund` regardless of context) is learned perfectly."
        },
        {
          "type": "p",
          "text": "Here is the data work for the router, as code I ran. The generator builds synthetic customer messages from templates (so the example is self-contained, and I say plainly it is synthetic: real traffic is messier, which is a reason to prefer real logs). It then deduplicates after normalising digits, splits **by template** so the test set contains phrasings the training set never saw, and checks for leakage."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "\"\"\"Data preparation for the intent-router fine-tune. Runs on a laptop, no GPU.\"\"\"\nimport json, random, hashlib, collections, re\n\nINTENTS = {\n    \"refund\": [\"I want my money back for order {n}\", \"please refund order {n}\", \"charge me wrongly on {n}, reverse it\", \"refund request, order {n}\"],\n    \"order_status\": [\"where is my order {n}\", \"track order {n}\", \"has order {n} shipped yet\", \"status of {n} please\"],\n    \"cancel\": [\"cancel order {n}\", \"I changed my mind, cancel {n}\", \"stop order {n} before it ships\", \"please cancel my purchase {n}\"],\n    \"human\": [\"let me talk to a person\", \"get me a human agent\", \"I need a real person about {n}\", \"transfer me to support staff\"],\n    \"other\": [\"do you sell gift cards\", \"what are your opening hours\", \"how do I change my password\", \"tell me a joke\"],\n}\nFILLERS = [\"\", \"hi, \", \"hello! \", \"urgent: \", \"quick question - \"]\n\ndef make_rows(seed=7, per_template=12):\n    rng = random.Random(seed)\n    rows = []\n    for label, templates in INTENTS.items():\n        for ti, t in enumerate(templates):\n            for _ in range(per_template):\n                text = rng.choice(FILLERS) + t.format(n=rng.randint(10000, 99999))\n                rows.append({\"text\": text, \"label\": label, \"template\": f\"{label}:{ti}\"})\n    return rows\n\ndef norm(s): return re.sub(r\"\\d+\", \"#\", s.lower().strip())\n\ndef dedup(rows):\n    seen, out = set(), []\n    for r in rows:\n        k = hashlib.sha1(norm(r[\"text\"]).encode()).hexdigest()\n        if k not in seen:\n            seen.add(k); out.append(r)\n    return out\n\ndef split_by_template(rows, test_frac=0.25, seed=7):\n    \"\"\"Hold out whole templates so test is not a paraphrase-free copy of train.\"\"\"\n    rng = random.Random(seed)\n    by_label = collections.defaultdict(list)\n    for t in sorted({r[\"template\"] for r in rows}):\n        by_label[t.split(\":\")[0]].append(t)\n    test_t = set()\n    for label, ts in by_label.items():\n        rng.shuffle(ts)\n        test_t.update(ts[: max(1, round(len(ts) * test_frac))])\n    train = [r for r in rows if r[\"template\"] not in test_t]\n    test = [r for r in rows if r[\"template\"] in test_t]\n    return train, test\n\ndef leakage(train, test):\n    a = {norm(r[\"text\"]) for r in train}\n    return sum(norm(r[\"text\"]) in a for r in test)\n\ndef to_chat(r, system):\n    return {\"messages\": [{\"role\": \"system\", \"content\": system},\n                         {\"role\": \"user\", \"content\": r[\"text\"]},\n                         {\"role\": \"assistant\", \"content\": r[\"label\"]}]}\n\nif __name__ == \"__main__\":\n    raw = make_rows()\n    rows = dedup(raw)\n    train, test = split_by_template(rows)\n    print(f\"raw={len(raw)} after_dedup={len(rows)} train={len(train)} test={len(test)}\")\n    print(\"label counts train:\", dict(collections.Counter(r['label'] for r in train)))\n    print(\"label counts test :\", dict(collections.Counter(r['label'] for r in test)))\n    print(\"exact/normalised leakage train->test:\", leakage(train, test))\n    SYSTEM = \"Classify the customer message into one of: refund, order_status, cancel, human, other. Reply with the label only.\"\n    with open(\"train.jsonl\", \"w\") as f:\n        for r in train: f.write(json.dumps(to_chat(r, SYSTEM)) + \"\\n\")\n    with open(\"test.json\", \"w\") as f: json.dump(test, f)\n    with open(\"train.json\", \"w\") as f: json.dump(train, f)\n    print(open(\"train.jsonl\").readline().strip())",
          "caption": "The whole preparation script, as run. Notice `dedup` keys on a normalised form (digits replaced), and `split_by_template` holds out whole templates rather than random rows."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "raw=240 after_dedup=93 train=70 test=23\nlabel counts train: {'refund': 15, 'order_status': 15, 'cancel': 14, 'human': 12, 'other': 14}\nlabel counts test : {'refund': 4, 'order_status': 5, 'cancel': 4, 'human': 5, 'other': 5}\nexact/normalised leakage train->test: 0\n{\"messages\": [{\"role\": \"system\", \"content\": \"Classify the customer message into one of: refund, order_status, cancel, human, other. Reply with the label only.\"}, {\"role\": \"user\", \"content\": \"hello! I want my money back for order 29772\"}, {\"role\": \"assistant\", \"content\": \"refund\"}]}",
          "caption": "Real output. 240 generated rows collapsed to 93 after dedup, the first sign that the synthetic data has far less variety than its row count suggests."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: 240 rows were really 93",
          "text": "The generator emitted 240 rows (5 intents x 4 templates x 12 draws). After lower-casing and replacing digits, only 93 were distinct, because with five filler prefixes and random order numbers, many draws were the same sentence. If I had trained on the 240 and evaluated on a random 20 percent, about 40 of the test rows would have been duplicates of training rows, and any model that memorised would score near 100 percent while knowing nothing. The template-level split closes that hole, and the leakage check printed 0. The same pattern happens with real data in a subtler form: the same customer pasting the same complaint three times, or a ticket and its follow-up, landing on both sides of a random split."
        },
        {
          "type": "list",
          "items": [
            "**Deduplicate on a normalised form**, not exact string match, and do it before splitting.",
            "**Split by the unit that would leak**: template, conversation, customer or document, not by row.",
            "**Fix the label policy in writing** before labelling: what counts as `cancel` versus `refund` when a message says both. Ambiguous labels are the noisiest part of most datasets.",
            "**Read a random sample by hand** (fifty rows is an afternoon and finds most problems). Look for label noise, boilerplate, personal data that must not be trained on, and class imbalance.",
            "**Keep the test set frozen** and out of every training and prompt-tuning loop. If you edit the prompt to fix a test failure, the test is now a training set.",
            "**Version the dataset** (a hash of the file in the run log) so a result can be tied to the data that produced it."
          ]
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Personal data and secrets in training sets",
          "text": "Training data from production logs contains customer names, emails and sometimes credentials. Weights can memorise and later emit training text. Redact before the data reaches the training pipeline, restrict who can read the dataset, and treat the trained adapter as sensitive too. This is the same threat model as Vertical 1: the data is an asset with an owner and a retention policy, and the trained artefact inherits its sensitivity."
        }
      ]
    },
    {
      "id": "router-build",
      "title": "6. Build it: the intent-router fine-tune, step by step",
      "blocks": [
        {
          "type": "p",
          "text": "The practical use case in the roadmap: fine-tune a small open model with LoRA for one narrow subtask of your agent, such as intent routing, compare accuracy, latency and cost against a prompted frontier model on your eval set, and decide honestly whether it was worth the effort. Here is the build, with what I ran marked."
        },
        {
          "type": "list",
          "items": [
            "**Define the task so it can be scored.** Input: a customer message. Output: exactly one of five labels. Invalid output (anything not in the set) counts as wrong and is also tracked as its own metric.",
            "**Collect and label.** Take real messages from your agent's traces if you have them. Label with the best model plus a human check, under the written label policy. Aim for hundreds of good rows, not thousands of noisy ones. (Ran: the synthetic generator and preparation script above.)",
            "**Freeze the eval set first**, split by the leakage unit, before any prompt or training work.",
            "**Baseline with the best prompted model** and record accuracy, invalid-output rate, latency percentiles and cost per thousand requests under the same decoding settings you will use for the student. (Not run: needs an API key. The harness below shows the method with stand-ins.)",
            "**Train the adapter** with SFT and LoRA on the training split. (Not run: needs a GPU. Script below is syntax-checked only.)",
            "**Evaluate the adapter on the frozen set** with the same harness, and check for regressions on a second set of other-task prompts so you notice if tuning broke something general.",
            "**Serve it with vLLM** and measure latency and throughput under realistic concurrency, not one request at a time.",
            "**Decide** against a threshold you wrote down before seeing results (next section)."
          ],
          "ordered": true
        },
        {
          "type": "code",
          "lang": "python",
          "source": "\"\"\"NOT EXECUTED in this guide: needs a GPU and the training libraries. Syntax-checked only.\nShapes follow the TRL and PEFT docs read in December 2026; re-check names against your installed versions.\"\"\"\nimport torch\nfrom datasets import load_dataset\nfrom peft import LoraConfig\nfrom trl import SFTConfig, SFTTrainer\n\nBASE = \"Qwen/Qwen3-0.6B\"            # the model id the TRL docs use in their examples; pick your own base\n\ntrain = load_dataset(\"json\", data_files=\"train.jsonl\", split=\"train\")   # rows: {\"messages\": [...]}\n\npeft_config = LoraConfig(\n    r=16, lora_alpha=32, lora_dropout=0.05,\n    target_modules=\"all-linear\",    # PEFT docs: all linear modules; the Thinking Machines post prefers this to attention-only\n    task_type=\"CAUSAL_LM\",\n)\nargs = SFTConfig(\n    output_dir=\"router-lora\",\n    learning_rate=1e-4,             # TRL docs: adapters typically use a higher rate (about 1e-4) than full fine-tuning\n    num_train_epochs=3,\n    per_device_train_batch_size=8,\n    assistant_only_loss=True,       # loss on the label tokens only; needs a chat template with generation markers\n    model_init_kwargs={\"dtype\": torch.bfloat16},\n    seed=42,\n)\nSFTTrainer(model=BASE, args=args, train_dataset=train, peft_config=peft_config).train()",
          "caption": "NOT EXECUTED. The training script following the TRL and PEFT docs, syntax-checked with `py_compile` only. Names such as `assistant_only_loss`, `model_init_kwargs` and `all-linear` come from those docs as I read them in December 2026."
        },
        {
          "type": "p",
          "text": "A few choices in that script deserve a reason. `target_modules=\"all-linear\"` follows the Thinking Machines finding that adapting only attention under-trains. `learning_rate=1e-4` is the TRL-docs figure for adapters, and it is a starting point to sweep, not an answer. `assistant_only_loss=True` makes the loss land on the label. The base model is the id the TRL documentation uses in its examples; for a real project pick a small, permissively licensed instruct model your hardware can serve, and read its licence."
        },
        {
          "type": "p",
          "text": "If you only have a laptop, you can still do steps 1, 2, 3 and the whole evaluation harness, which is the harder half of the work. Cloud notebooks or a rented GPU hour cover step 5 for a model this small; I would rather have you run a short job once than read about it. For a first pass keep the run small and the log verbose, and write the resolved `SFTConfig` and `LoraConfig` to disk next to the adapter."
        },
        {
          "type": "callout",
          "tone": "note",
          "title": "What I did not do",
          "text": "I did not train a model, so this guide contains no accuracy number for a tuned LLM and no latency figure for vLLM. The harness in the next section ran against stand-in systems (a keyword-rule function standing in for a prompted model, and a TF-IDF logistic regression standing in for a student). Those numbers show how to measure, not how a LoRA model performs."
        }
      ]
    },
    {
      "id": "honest-comparison",
      "title": "7. Comparing the tuned model with the prompted baseline honestly",
      "blocks": [
        {
          "type": "p",
          "text": "Most fine-tuning write-ups fail at this step. The standard failures: comparing on data the student saw; comparing a tuned model at temperature zero to a prompted model at default temperature; reporting accuracy on a test set of 23 rows as if it were precise; and declaring victory on a difference that is inside the noise. The method below is deliberately plain."
        },
        {
          "type": "list",
          "items": [
            "**Same frozen items, same decoding for every system.** Temperature 0 and a small `max_tokens` for a classifier. Outputs outside the label set are scored wrong.",
            "**Report the interval, not just the point.** A Wilson interval for accuracy is quick and behaves better than a normal approximation at small n.",
            "**Compare on the same items (paired).** For two systems on one test set, what matters is where they disagree. An exact McNemar test looks only at items one got right and the other wrong. A paired bootstrap gives an interval for the accuracy difference.",
            "**Find the real sample size.** If test items cluster (five phrasings of one template, ten messages from one customer), the effective n is the number of clusters. Bootstrap over clusters.",
            "**Decide the decision rule in advance.** Example: ship the student if the lower end of the cluster-bootstrap interval for (student minus baseline) is above minus 2 points, p95 latency is under X ms, and cost per thousand requests including serving is under Y. Write X and Y down first."
          ]
        },
        {
          "type": "code",
          "lang": "python",
          "source": "\"\"\"Honest comparison harness: same held-out items, paired statistics, fixed decoding.\nThe 'systems' here are stand-ins so the harness runs offline; swap in real callables.\"\"\"\nimport json, math, random, time, collections\nfrom sklearn.feature_extraction.text import TfidfVectorizer\nfrom sklearn.linear_model import LogisticRegression\n\ntrain = json.load(open(\"train.json\")); test = json.load(open(\"test.json\"))\nLABELS = sorted({r[\"label\"] for r in train})\n\ndef prompted_baseline(text):\n    \"\"\"Scripted stand-in for 'prompted large model': keyword rules with a known blind spot.\"\"\"\n    t = text.lower()\n    if \"refund\" in t or \"money back\" in t: return \"refund\"\n    if \"cancel\" in t or \"stop order\" in t: return \"cancel\"\n    if \"track\" in t or \"where is\" in t or \"shipped\" in t or \"status\" in t: return \"order_status\"\n    if \"person\" in t or \"human\" in t: return \"human\"\n    return \"other\"\n\nvec = TfidfVectorizer(ngram_range=(1, 2)).fit([r[\"text\"] for r in train])\nclf = LogisticRegression(max_iter=1000).fit(vec.transform([r[\"text\"] for r in train]), [r[\"label\"] for r in train])\ndef small_student(text): return clf.predict(vec.transform([text]))[0]\n\nmajority = collections.Counter(r[\"label\"] for r in train).most_common(1)[0][0]\ndef majority_class(text): return majority\n\ndef run(system):\n    t0 = time.perf_counter()\n    preds = [system(r[\"text\"]) for r in test]\n    ms = (time.perf_counter() - t0) / len(test) * 1000\n    return [p == r[\"label\"] for p, r in zip(preds, test)], preds, ms\n\ndef wilson(k, n, z=1.96):\n    p = k / n; d = 1 + z * z / n\n    c = (p + z * z / (2 * n)) / d; h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d\n    return c - h, c + h\n\ndef mcnemar_exact(a, b):\n    \"\"\"Two-sided exact test on discordant pairs only.\"\"\"\n    only_a = sum(x and not y for x, y in zip(a, b)); only_b = sum(y and not x for x, y in zip(a, b))\n    n = only_a + only_b\n    if n == 0: return only_a, only_b, 1.0\n    k = min(only_a, only_b)\n    p = min(1.0, 2 * sum(math.comb(n, i) for i in range(k + 1)) / 2 ** n)\n    return only_a, only_b, p\n\ndef paired_bootstrap(a, b, iters=5000, seed=0):\n    rng = random.Random(seed); n = len(a); diffs = []\n    for _ in range(iters):\n        idx = [rng.randrange(n) for _ in range(n)]\n        diffs.append(sum(a[i] for i in idx) / n - sum(b[i] for i in idx) / n)\n    diffs.sort(); return diffs[int(.025 * iters)], diffs[int(.975 * iters)]\n\nresults = {n: run(s) for n, s in [(\"majority\", majority_class), (\"prompted(stand-in)\", prompted_baseline), (\"student(stand-in)\", small_student)]}\nprint(f\"n_test={len(test)}\")\nfor name, (ok, preds, ms) in results.items():\n    k = sum(ok); lo, hi = wilson(k, len(ok))\n    print(f\"{name:20s} acc={k}/{len(ok)}={k/len(ok):.3f}  95% Wilson=[{lo:.2f},{hi:.2f}]  local_ms/item={ms:.3f}\")\na, b = results[\"student(stand-in)\"][0], results[\"prompted(stand-in)\"][0]\noa, ob, p = mcnemar_exact(a, b)\nprint(f\"student-only-right={oa} prompted-only-right={ob} McNemar exact p={p:.3f}\")\nprint(\"paired bootstrap 95%% CI of (student - prompted) accuracy: [%.3f, %.3f]\" % paired_bootstrap(a, b))\nprint(\"student errors:\")\nfor r, p_, ok in zip(test, results[\"student(stand-in)\"][1], a):\n    if not ok: print(\"  \", repr(r[\"text\"]), \"gold=\", r[\"label\"], \"pred=\", p_)",
          "caption": "The comparison harness, as run. The three 'systems' are stand-ins so it runs offline. Swap each for a real callable (an API call, or the vLLM endpoint) and nothing else changes."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "n_test=23\nmajority             acc=4/23=0.174  95% Wilson=[0.07,0.37]  local_ms/item=0.000\nprompted(stand-in)   acc=19/23=0.826  95% Wilson=[0.63,0.93]  local_ms/item=0.001\nstudent(stand-in)    acc=9/23=0.391  95% Wilson=[0.22,0.59]  local_ms/item=0.190\nstudent-only-right=0 prompted-only-right=10 McNemar exact p=0.002\npaired bootstrap 95% CI of (student - prompted) accuracy: [-0.652, -0.217]\nstudent errors:\n   'hi, charge me wrongly on 58810, reverse it' gold= refund pred= cancel\n   'charge me wrongly on 81793, reverse it' gold= refund pred= cancel\n   'quick question - charge me wrongly on 66045, reverse it' gold= refund pred= cancel\n   'hello! charge me wrongly on 71027, reverse it' gold= refund pred= cancel\n   'track order 38600' gold= order_status pred= refund\n   'hello! track order 26952' gold= order_status pred= refund\n   'hi, track order 62153' gold= order_status pred= refund\n   'urgent: track order 75078' gold= order_status pred= refund\n   'quick question - track order 46416' gold= order_status pred= refund\n   'hi, tell me a joke' gold= other pred= human\n   'hello! tell me a joke' gold= other pred= human\n   'quick question - tell me a joke' gold= other pred= human\n   'urgent: tell me a joke' gold= other pred= human\n   'tell me a joke' gold= other pred= human",
          "caption": "Real output of the harness on the 23-row held-out set. The per-item errors are the most informative part."
        },
        {
          "type": "p",
          "text": "Read that output the way you would read a real one. The prompted stand-in scores 19 of 23 and the TF-IDF stand-in scores 9 of 23, with a McNemar p of 0.002 on 10 discordant items, all in the prompted stand-in's favour. The paired bootstrap interval for the difference is [-0.652, -0.217]. On those numbers you would say the student is clearly worse. Now look at the errors: they come in blocks of identical phrasing. `track order N` is wrong five times, `tell me a joke` five times, `charge me wrongly ... reverse it` four times. These are not 14 independent mistakes; they are three held-out templates the small model never saw anything like."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import json, random, collections\nexec(open(\"compare.py\").read().split(\"results =\")[0])  # reuse systems and helpers\ntest_ok = {n: run(s)[0] for n, s in [(\"prompted\", prompted_baseline), (\"student\", small_student)]}\nby_t = collections.defaultdict(list)\nfor i, r in enumerate(test): by_t[r[\"template\"]].append(i)\nprint(\"items:\", len(test), \" distinct templates (the real sample size):\", len(by_t))\nfor t, idx in sorted(by_t.items()):\n    print(f\"  {t:14s} n={len(idx)} prompted={sum(test_ok['prompted'][i] for i in idx)}/{len(idx)} student={sum(test_ok['student'][i] for i in idx)}/{len(idx)}\")\nrng = random.Random(0); keys = list(by_t); diffs = []\nfor _ in range(5000):\n    pick = [rng.choice(keys) for _ in keys]; idx = [i for k in pick for i in by_t[k]]\n    diffs.append(sum(test_ok[\"student\"][i] for i in idx)/len(idx) - sum(test_ok[\"prompted\"][i] for i in idx)/len(idx))\ndiffs.sort(); print(\"cluster-bootstrap 95%% CI (student - prompted): [%.3f, %.3f]\" % (diffs[125], diffs[4874]))",
          "caption": "Re-analysis grouping by template, as run. It reuses the systems and helpers from the harness."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "items: 23  distinct templates (the real sample size): 5\n  cancel:3       n=4 prompted=4/4 student=4/4\n  human:1        n=5 prompted=5/5 student=5/5\n  order_status:1 n=5 prompted=5/5 student=0/5\n  other:3        n=5 prompted=5/5 student=0/5\n  refund:2       n=4 prompted=0/4 student=0/4\ncluster-bootstrap 95% CI (student - prompted): [-0.833, 0.000]",
          "caption": "Real output. The test set has 23 rows but only 5 independent templates."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: 23 rows, 5 real data points",
          "text": "The paired bootstrap said the student minus prompted accuracy difference lay in [-0.652, -0.217], which is a confident negative. Grouped by template the picture changes: there are only five clusters, of which the student got two right (4 of 4 and 5 of 5), and failed three (`order_status:1`, `other:3`, `refund:2`). The cluster bootstrap interval is [-0.833, 0.000]: wider, with the upper end touching zero. The honest statement is that this test set cannot separate the systems well, and what it does show is a data coverage problem (the student has no examples near those phrasings), not a verdict on small models. The correction is to collect many more distinct phrasings, not to run a fancier test."
        },
        {
          "type": "p",
          "text": "That is the main methodological point of this section, and I did not invent it for effect: it happened in the run above, with the exact output shown. Correlated test items shrink the effective sample, and a naive interval overstates certainty. Whatever your real data, ask what the independent unit is."
        },
        {
          "type": "table",
          "head": [
            "Check",
            "What it protects you from",
            "Cost"
          ],
          "rows": [
            [
              "Frozen test set split by leakage unit",
              "Memorisation scored as skill",
              "Zero, if done before tuning"
            ],
            [
              "Same decoding and prompt format for all systems",
              "Comparing settings, not models",
              "Zero"
            ],
            [
              "Invalid-output rate tracked separately",
              "A tuned model that is accurate when it answers but often malformed",
              "A line of code"
            ],
            [
              "Paired test and cluster bootstrap",
              "Calling noise a win or a loss",
              "Minutes"
            ],
            [
              "Regression set of unrelated prompts",
              "Tuning that broke general behaviour",
              "Needs a small second set"
            ],
            [
              "Latency and cost measured end to end under load",
              "Quoting a benchmark number you will never see in production",
              "Needs a real endpoint"
            ],
            [
              "Decision rule written beforehand",
              "Moving the goalposts after seeing results",
              "Discipline"
            ]
          ],
          "caption": "The comparison checklist."
        }
      ]
    },
    {
      "id": "serving-quant",
      "title": "8. Serving with vLLM, and what quantisation costs",
      "blocks": [
        {
          "type": "p",
          "text": "**vLLM** is an open-source library for fast LLM inference and serving. Its README highlights PagedAttention for memory-efficient attention caching, continuous batching with prefix caching, an OpenAI-compatible API server, many quantisation formats, and serving multiple LoRA adapters (vllm-project/vllm, read December 2026). The OpenAI-compatible server matters because your application code, and the evaluation script, can point at it with only a base URL change."
        },
        {
          "type": "p",
          "text": "LoRA adapters are served from one base model. From the vLLM LoRA documentation: pass `--enable-lora`, register adapters with `--lora-modules name=path`, and set `--max-lora-rank` to match your largest adapter. A request selects an adapter through the `model` field, the same way it would choose a different base model, and adapter requests run alongside base-model requests. That makes the economics of per-task adapters appealing: one GPU process, several small adapters (the intent router, a style adapter, a tool-call adapter). The alternative is to merge an adapter into the base weights after training (PEFT supports a merge step) and serve it as a plain model, which removes the adapter lookup at the cost of a separate full-size copy."
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "# NOT EXECUTED: needs a GPU and the model weights. Flags are from the vLLM LoRA docs.\nvllm serve <base-model-id> \\\n    --enable-lora \\\n    --lora-modules intent-lora=./router-lora \\\n    --max-lora-rank 16\n\ncurl http://localhost:8000/v1/chat/completions \\\n    -H \"Content-Type: application/json\" \\\n    -d '{\"model\": \"intent-lora\", \"temperature\": 0, \"max_tokens\": 8,\n         \"messages\": [{\"role\": \"system\", \"content\": \"Classify the customer message ... Reply with the label only.\"},\n                      {\"role\": \"user\", \"content\": \"track order 38600\"}]}'",
          "caption": "Serving a LoRA adapter, as documented. The docs show the completions endpoint in their example; the chat endpoint shown here is the OpenAI-compatible one the eval script uses, which I did not exercise."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "\"\"\"NOT EXECUTED: calls an OpenAI-compatible endpoint (vLLM serves one). Same frozen test set, same decoding for every system.\"\"\"\nimport json, time\nfrom openai import OpenAI\n\nLABELS = {\"refund\", \"order_status\", \"cancel\", \"human\", \"other\"}\nSYSTEM = \"Classify the customer message into one of: refund, order_status, cancel, human, other. Reply with the label only.\"\ntest = json.load(open(\"test.json\"))\n\ndef evaluate(base_url, api_key, model):\n    client = OpenAI(base_url=base_url, api_key=api_key)\n    rows = []\n    for r in test:\n        t0 = time.perf_counter()\n        out = client.chat.completions.create(\n            model=model, temperature=0, max_tokens=8,\n            messages=[{\"role\": \"system\", \"content\": SYSTEM}, {\"role\": \"user\", \"content\": r[\"text\"]}],\n        )\n        pred = out.choices[0].message.content.strip()\n        rows.append({\"template\": r[\"template\"], \"gold\": r[\"label\"], \"pred\": pred,\n                     \"valid\": pred in LABELS, \"ms\": (time.perf_counter() - t0) * 1000})\n    return rows\n\n# local = evaluate(\"http://localhost:8000/v1\", \"unused\", \"intent-lora\")\n# frontier = evaluate(\"<provider base url>\", \"<key from env>\", \"<current model id>\")",
          "caption": "NOT EXECUTED. The same frozen test set run against any OpenAI-compatible endpoint, local vLLM or a provider, with per-item latency and a validity flag. Syntax-checked only."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: the vLLM docs warn about runtime adapter loading",
          "text": "The vLLM LoRA documentation describes dynamic loading, enabled by setting `VLLM_ALLOW_RUNTIME_LORA_UPDATING=True` and using `/v1/load_lora_adapter` and `/v1/unload_lora_adapter`, and then warns that the feature carries security risks and should only be used in an isolated, fully trusted environment. That matches the Vertical 1 instinct. An endpoint that loads weights from a path you give it is a code-and-data supply-chain surface. Pin adapter paths, verify checksums, and never expose that endpoint to untrusted callers."
        },
        {
          "type": "p",
          "text": "**Quantisation.** A 16-bit weight uses two bytes. Storing weights in 8 bits halves that and 4 bits quarters it. Weights memory is only part of serving (the key-value cache for long contexts and concurrent requests also needs memory), but it is the part quantisation shrinks directly. The vLLM quantisation documentation lists several supported methods (including AWQ, GPTQ, BitsAndBytes, FP8 and INT4/INT8 variants via LLM Compressor, GGUF and quantised KV cache) with hardware conditions that differ per method: for instance AWQ is listed as supported on Turing and newer NVIDIA GPUs but not AMD GPUs, and FP8 W8A8 in LLM Compressor is listed for Ada, Hopper and AMD GPUs. Support tables like these change. Read the current page for the hardware you actually have."
        },
        {
          "type": "p",
          "text": "The accuracy cost is easy to demonstrate, and the reason it hurts is instructive. I built a random 512 by 512 weight matrix, planted one outlier weight (real models have outliers), quantised it with simple absolute-maximum scaling at 8 and 4 bits, and measured the relative error of the layer's output against the full-precision output. I tried one scale for the whole matrix versus one scale per block of 64 weights."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import numpy as np\nrng = np.random.default_rng(0)\nW = rng.normal(0, 0.02, size=(512, 512)).astype(np.float32)\nW[3, 7] = 0.9   # one outlier weight, as real models have\nx = rng.normal(0, 1, size=(512,)).astype(np.float32)\n\ndef absmax_quant(w, bits, block=None):\n    qmax = 2 ** (bits - 1) - 1\n    if block is None:\n        s = np.abs(w).max() / qmax\n        return np.round(w / s).clip(-qmax, qmax) * s\n    out = w.reshape(-1, block).copy()\n    s = np.abs(out).max(axis=1, keepdims=True) / qmax\n    return (np.round(out / s).clip(-qmax, qmax) * s).reshape(w.shape)\n\nref = W @ x\nfor bits in (8, 4):\n    for block in (None, 64):\n        Wq = absmax_quant(W, bits, block)\n        err = np.linalg.norm(Wq @ x - ref) / np.linalg.norm(ref)\n        print(f\"{bits}-bit {'per-tensor scale' if block is None else f'block={block} scale'}: relative output error = {err:.4f}\")",
          "caption": "A toy, not a real quantisation method: absmax scaling, one random matrix. It shows the mechanism, not the error you will see on a real model."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "8-bit per-tensor scale: relative output error = 0.1025\n8-bit block=64 scale: relative output error = 0.0061\n4-bit per-tensor scale: relative output error = 0.9955\n4-bit block=64 scale: relative output error = 0.1095",
          "caption": "Real output."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: one outlier ruins a single scale",
          "text": "With one scale for the entire matrix, the outlier (0.9, against typical weights of around 0.02) sets the scale, so almost all the normal weights are rounded to a handful of levels. At 8 bits the output error was 10.25 percent; at 4 bits it was 99.55 percent, meaning the output was essentially noise. Giving each block of 64 weights its own scale confines the outlier's damage to its own block: 8-bit error fell to 0.61 percent and 4-bit to 10.95 percent. This is why production methods quantise in groups or blocks, and why QLoRA's double quantisation exists to keep the many per-block constants cheap. The toy overstates how bad naive quantisation is on real weights, but it shows the shape: precision loss concentrates on outliers, and block scaling is the first fix."
        },
        {
          "type": "p",
          "text": "What to do on Monday: pick the quantisation method your serving hardware supports, then **re-run your frozen eval set on the quantised model**. Do not assume the accuracy of the 16-bit model carries over. For a router with five labels the margin between right and wrong is often large and 8-bit is usually safe, but that is a hypothesis to measure, not a rule."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import math\ndef breakeven(one_time_cost, base_cost_per_req, tuned_cost_per_req):\n    saving = base_cost_per_req - tuned_cost_per_req\n    return math.inf if saving <= 0 else one_time_cost / saving",
          "caption": "The break-even function from `math_demo.py`. All three inputs are yours to measure; I deliberately used no real prices."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: break-even with made-up numbers",
          "text": "Suppose building and validating the tuned model costs 500 units once (compute, your time, evaluation), the prompted large model costs 0.004 units per request, and serving the tuned one costs 0.0005 per request including GPU time. The saving is 0.0035 per request, so break-even is 500 / 0.0035 = about 142,857 requests (the script printed 142857.14). At a few thousand requests a day that is weeks to months, not days; at a few million a day it is hours. If the tuned model is not cheaper per request, the function returns infinity: it never pays back on cost, and the only remaining reasons are latency, privacy or control. The units here are invented on purpose. Check current provider pricing and your own GPU costs, and include the engineer-hours for retraining each time the base model changes."
        }
      ]
    },
    {
      "id": "failure-modes",
      "title": "9. How fine-tuning fails, and a debugging walk-through",
      "blocks": [
        {
          "type": "p",
          "text": "Failures cluster into a few families. I list them with the symptom you would see in an eval run, because the diagnosis is usually visible in the evidence before it is visible in the code."
        },
        {
          "type": "table",
          "head": [
            "Failure",
            "Symptom",
            "Likely cause",
            "Check"
          ],
          "rows": [
            [
              "Memorisation",
              "Training accuracy near perfect, held-out low",
              "Too many epochs, tiny or duplicated data, leakage-free split missing",
              "Dedup, template split, fewer epochs, look at per-cluster errors"
            ],
            [
              "Coverage gap",
              "Errors in blocks of similar phrasing",
              "Training set lacks that kind of input",
              "Group errors by template or customer; add distinct examples"
            ],
            [
              "Label noise",
              "Model confidently wrong on a consistent subset",
              "Teacher or annotator mislabelled a pattern",
              "Read the training rows for that class"
            ],
            [
              "Format drift",
              "Valid labels in training, extra words in serving",
              "Chat template mismatch between training and serving",
              "Diff the rendered prompt string from both paths"
            ],
            [
              "Forgetting",
              "Router fine, but general instructions degrade",
              "Learning rate too high, rank too large, too many epochs",
              "Regression set of unrelated prompts"
            ],
            [
              "Quantisation loss",
              "Accuracy drops only on the served model",
              "Aggressive bits or an unsupported kernel path",
              "Evaluate the exact served artefact"
            ],
            [
              "Stale base",
              "Everything fine until the provider retires the base",
              "Tuned model tied to a base model's lifecycle",
              "Keep data and scripts so a retrain is a command"
            ],
            [
              "Judge or label drift",
              "Metric moves with no model change",
              "Teacher model or label policy changed",
              "Pin teacher version and label policy in the run log"
            ]
          ],
          "caption": "Failure families for a fine-tuned router."
        },
        {
          "type": "p",
          "text": "Here is the debugging walk-through, on the real evidence from section 7. The symptom: the student stand-in scores 9 of 23, far under the prompted stand-in, even though training accuracy on its own 70 rows is not in doubt. First hypothesis: the model is too weak. Test: that predicts scattered errors across classes. The evidence instead shows errors concentrated on whole templates: all five rows of `order_status:1` wrong, all five of `other:3` wrong, all four of `refund:2` wrong, while `cancel:3` and `human:1` are fully right. A weak model would miss scattered rows, not entire phrasings. Second hypothesis: a coverage gap. Test: look at the training rows for `order_status` and see what phrasings exist."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "$ python - <<'EOF'\nimport json\nfor r in json.load(open(\"train.json\")):\n    if r[\"label\"] == \"order_status\": print(r[\"template\"], r[\"text\"])\nEOF",
          "caption": "The check I would run next (schematic: shows the command, not output). It lists the `order_status` training phrasings so you can compare them to the held-out `track order N`. In this synthetic set the trained templates are `where is my order`, `has order shipped` and `status of N`, none of which contains the word `track`."
        },
        {
          "type": "p",
          "text": "The fix for that failure is data, not a bigger model: add distinct phrasings for the weak classes, from real traffic where possible, rerun the frozen comparison, and look at the cluster interval again. An equivalent real-world sequence is how most successful tuning projects go: the first model is worse than expected, the error analysis shows a specific hole, and the second round of data fixes it. If you instead respond to the first poor result by changing LoRA rank and learning rate, you are tuning hyperparameters around a data problem."
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Reading training loss as quality",
          "text": "Training loss falling means the model is fitting the training rows. With a small set and several epochs it will fall to near zero while held-out accuracy is flat or worse. The TRL logs also include `mean_token_accuracy` over non-masked tokens in the training batch, which has the same limit: it is a training-set number. Always evaluate on the frozen set with the actual decoding and prompt format of serving."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: DSPy treats weights as one more thing to optimise against a metric",
          "text": "The DSPy optimisers documentation (read December 2026) says a typical optimiser takes a program, a metric and a few training inputs (\"may be very small, only 5 or 10 examples\"), and lists optimisers that tune prompts (such as `MIPROv2` and `GEPA`) as well as `BootstrapFinetune` for weights and a `BetterTogether` meta-optimiser that combines prompt and weight optimisation. The useful idea for you is the ordering it implies: define the metric first, optimise cheap things (instructions, demonstrations) first, and reach for weights when the metric still says you need them. Its own guidance is to start with few-shot optimisers for around 10 examples and to expect 200 or more examples before longer instruction-optimisation runs, to avoid overfitting."
        }
      ]
    },
    {
      "id": "connections",
      "title": "10. Connections, and what to keep",
      "blocks": [
        {
          "type": "p",
          "text": "**Vertical 3 is the evaluation half of this topic.** The comparison method in section 7 is a small version of what that vertical teaches at depth: held-out sets, graders you can trust, paired comparisons and the ways a metric can be gamed. If you tune against a judge or a rubric, read the rubrics-and-judges and graders-and-reward-hacking guides first, because a tuned model will optimise whatever the grader rewards. RL-based fine-tuning only makes sense once you have an environment and a verifier, which is Vertical 3's subject."
        },
        {
          "type": "p",
          "text": "**Vertical 1 is the operational half.** A tuned model is a deployable artefact: version it, store it, control who can load it, plan how to roll it back, and write down what it was trained on and when. Serving is a stateful service with GPU capacity and cold starts; the reliability and observability topics (13, 15, 9) apply unchanged. Model routing (topic 20) is the natural home of a tuned small model: send what it handles confidently to it, escalate the rest to the big model."
        },
        {
          "type": "p",
          "text": "**Your own projects.** For the Deep Research Agent and Verity, a fine-tuned model is not on the critical path today, and I would not add one. A defensible place to experiment is a classifier-shaped subtask such as the router above, only after the project has an eval set that shows the prompted baseline is correct but expensive or slow. If you do it, the README entry you want is the one the syllabus names: accuracy, latency and cost against the prompted baseline, with the decision and its reason, including the case where you decided not to ship."
        },
        {
          "type": "callout",
          "tone": "note",
          "title": "If you only remember five things",
          "text": "1. Fine-tuning changes behaviour, not knowledge: use retrieval for facts and keep tuning for a narrow, high-volume task where a small model can match a large one. 2. Evals first: no frozen held-out set, no fine-tune, and decide your ship rule before you see the result. 3. LoRA trains roughly one percent of the numbers by adding thin matrices to frozen weights, QLoRA adds a 4-bit frozen base, DPO learns from chosen and rejected pairs, and distillation trains a student on a teacher's outputs: pick the least complex one that fits, which for a classifier is SFT. 4. Data quality dominates: deduplicate on a normalised form, split by the unit that leaks, and group your errors before you believe a number, because 23 test rows were really 5. 5. Re-measure the artefact you serve, quantised and behind vLLM, on the same frozen set, and compute break-even from your own costs before you commit."
        }
      ]
    }
  ],
  "sources": [
    {
      "title": "LoRA: Low-Rank Adaptation of Large Language Models (Hu et al., 2021)",
      "url": "https://arxiv.org/abs/2106.09685",
      "note": "Abstract read: rank-decomposition matrices, trainable-parameter and memory claims, no added inference latency."
    },
    {
      "title": "QLoRA: Efficient Finetuning of Quantized LLMs (Dettmers et al., 2023)",
      "url": "https://arxiv.org/abs/2305.14314",
      "note": "Abstract read: NF4, double quantisation, paged optimisers, 65B on one 48 GB GPU claim."
    },
    {
      "title": "Direct Preference Optimization (Rafailov et al., 2023)",
      "url": "https://arxiv.org/abs/2305.18290",
      "note": "Abstract read: closed-form reparameterisation, classification-style loss in place of RLHF's reward model and RL loop."
    },
    {
      "title": "Distilling the Knowledge in a Neural Network (Hinton, Vinyals, Dean, 2015)",
      "url": "https://arxiv.org/abs/1503.02531",
      "note": "Abstract read: compressing an ensemble into one model via soft targets."
    },
    {
      "title": "LIMA: Less Is More for Alignment (Zhou et al., 2023)",
      "url": "https://arxiv.org/abs/2305.11206",
      "note": "Abstract read: 1,000 curated prompt-response pairs with supervised loss, and the conclusion that knowledge is learned in pretraining."
    },
    {
      "title": "LoRA Without Regret (Thinking Machines Lab, Sept 2025)",
      "url": "https://thinkingmachines.ai/blog/lora/",
      "note": "Read: low-regret regime, all-layer LoRA, about 10x learning rate, rank-1 LoRA in policy-gradient RL (lab's own claim)."
    },
    {
      "title": "TRL documentation: SFT Trainer",
      "url": "https://huggingface.co/docs/trl/main/en/sft_trainer",
      "note": "Read: dataset formats, assistant-only and completion-only loss, PEFT integration, default config values."
    },
    {
      "title": "TRL documentation: DPO Trainer",
      "url": "https://huggingface.co/docs/trl/main/en/dpo_trainer",
      "note": "Read: prompt/chosen/rejected format, DPO loss, beta default, logged reward metrics."
    },
    {
      "title": "PEFT LoraConfig reference",
      "url": "https://huggingface.co/docs/peft/main/en/package_reference/lora",
      "note": "Read the key-parameters part: r, lora_alpha, target_modules, lora_dropout, task_type and defaults."
    },
    {
      "title": "vLLM: LoRA adapters",
      "url": "https://docs.vllm.ai/en/latest/features/lora.html",
      "note": "Read: --enable-lora, --lora-modules, --max-lora-rank, selecting adapters by model name, runtime-updating warning."
    },
    {
      "title": "vLLM: Quantization",
      "url": "https://docs.vllm.ai/en/latest/features/quantization/",
      "note": "Read: supported methods and per-method hardware support notes."
    },
    {
      "title": "vLLM repository",
      "url": "https://github.com/vllm-project/vllm",
      "note": "Read the README: PagedAttention, continuous batching, OpenAI-compatible server, Apache-2.0 licence."
    },
    {
      "title": "OpenAI: Model optimization guide",
      "url": "https://developers.openai.com/api/docs/guides/model-optimization",
      "note": "Read: evals, prompt engineering, then fine-tuning; SFT, vision fine-tuning and DPO listed; job-creation date note."
    },
    {
      "title": "DSPy optimizers documentation (source markdown)",
      "url": "https://github.com/stanfordnlp/dspy/blob/main/docs/docs/learn/optimization/optimizers.md",
      "note": "Read: what an optimiser takes, the optimiser list including BootstrapFinetune and BetterTogether, and the which-to-use guidance."
    }
  ]
}
