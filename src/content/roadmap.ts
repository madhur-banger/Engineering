import type { TopicStub } from './schema'

const T1 = 'Tier 1 · Foundations'
const T2 = 'Tier 2 · Infrastructure & DevOps'
const T3 = 'Tier 3 · Security'
const T4 = 'Tier 4 · Platform engineering'
const T5 = 'Tier 5 · Frontend depth'
const T6 = 'Tier 6 · Interview craft'
const T7 = 'Tier 7 · Language & framework fundamentals'
const T8 = 'Tier 8 · RL environments, evals & red teaming'
export const TIER_A = 'Tier A · Core skills (learn these first)'
export const TIER_B = 'Tier B · Building real systems'
export const TIER_C = 'Tier C · Production and platform'
export const TIER_D = 'Tier D · Later, or only if your path needs it'
export const FLAGSHIP = 'Flagship project'
export const JOBS = 'Jobs'
export const PROJECTS = 'Projects'
export const INTERVIEW = 'Interview'

export const ROADMAP: TopicStub[] = [
  { number: 1, slug: 'linux-os', title: 'Linux & OS internals', tier: T1, emoji: '🐧', blurb: 'Processes, signals, memory, cgroups, namespaces.' },
  { number: 2, slug: 'networking', title: 'Networking', tier: T1, emoji: '🌐', blurb: 'TCP, DNS, TLS, HTTP, load balancers, VPCs.' },
  { number: 3, slug: 'databases', title: 'Databases in depth', tier: T1, emoji: '🗄️', blurb: 'Indexes, plans, isolation, locking, replication, Redis, DynamoDB.' },
  { number: 4, slug: 'distributed-systems', title: 'Distributed systems', tier: T1, emoji: '🕸️', blurb: 'Consistency, retries, idempotency, queues, outbox, sagas.' },
  { number: 5, slug: 'system-design', title: 'System design', tier: T1, emoji: '📐', blurb: 'Estimation, building blocks, scaling moves, classic problems.' },
  { number: 6, slug: 'api-backend', title: 'API & backend design', tier: T1, emoji: '⚙️', blurb: 'REST, auth, async Python and Node, FastAPI, robustness.' },
  { number: 7, slug: 'containers', title: 'Containers & Docker', tier: T2, emoji: '📦', blurb: 'Layers, multi-stage builds, hardening, runtimes.' },
  { number: 8, slug: 'kubernetes', title: 'Kubernetes', tier: T2, emoji: '☸️', blurb: 'Control plane, scheduling, networking, probes, scaling.' },
  { number: 9, slug: 'gitops', title: 'GitOps, Helm & Kustomize', tier: T2, emoji: '🔁', blurb: 'Argo CD, overlays, promotion, progressive delivery.' },
  { number: 10, slug: 'observability', title: 'Observability', tier: T2, emoji: '🔭', blurb: 'Metrics, logs, traces, OpenTelemetry, SLOs.' },
  { number: 11, slug: 'release-cicd', title: 'Release engineering & CI/CD', tier: T2, emoji: '🚀', blurb: 'Deploy strategies, flags, Actions at depth, DORA.' },
  { number: 12, slug: 'reliability-sre', title: 'Reliability & SRE', tier: T2, emoji: '🛟', blurb: 'Incidents, postmortems, load tests, chaos, DR.' },
  { number: 13, slug: 'terraform', title: 'Terraform at depth', tier: T2, emoji: '🏗️', blurb: 'State, modules, for_each, drift, policy.' },
  { number: 14, slug: 'aws-depth', title: 'AWS beyond the basics', tier: T2, emoji: '☁️', blurb: 'IAM, accounts, compute trade-offs, cost.' },
  { number: 15, slug: 'supply-chain', title: 'Software supply chain security', tier: T3, emoji: '⛓️', blurb: 'SBOM, SLSA, Sigstore, CI hardening.' },
  { number: 16, slug: 'secrets-identity', title: 'Secrets & identity', tier: T3, emoji: '🔑', blurb: 'OIDC federation, IRSA, rotation, least privilege.' },
  { number: 17, slug: 'appsec', title: 'Application security', tier: T3, emoji: '🛡️', blurb: 'OWASP, authz bugs, SSRF, threat modeling.' },
  { number: 18, slug: 'runtime-security', title: 'Runtime & policy security', tier: T3, emoji: '🚨', blurb: 'Pod security, policy as code, Falco, cloud posture.' },
  { number: 19, slug: 'platform-eng', title: 'Internal developer platforms', tier: T4, emoji: '🧭', blurb: 'Golden paths, Backstage, self-service infra.' },
  { number: 20, slug: 'dx-ci-perf', title: 'Developer experience & CI speed', tier: T4, emoji: '⚡', blurb: 'Caching, sharding, monorepos, local dev.' },
  { number: 21, slug: 'browser-rendering', title: 'Browser & rendering', tier: T5, emoji: '🖥️', blurb: 'Critical path, Web Vitals, SSR/CSR, delivery.' },
  { number: 22, slug: 'react-internals', title: 'React internals & state', tier: T5, emoji: '⚛️', blurb: 'Reconciliation, hooks, effects, TypeScript depth.' },
  { number: 23, slug: 'web-security', title: 'Web platform security', tier: T5, emoji: '🍪', blurb: 'CORS, cookies, CSP, XSS, accessibility.' },
  { number: 24, slug: 'frontend-testing', title: 'Frontend testing & delivery', tier: T5, emoji: '🧪', blurb: 'Testing Library, Playwright, MSW, CDN deploys.' },
  { number: 25, slug: 'dsa', title: 'DSA (maintenance)', tier: T6, emoji: '🧩', blurb: 'Patterns, explaining out loud, ops scripting.' },
  { number: 26, slug: 'lld', title: 'Low-level design', tier: T6, emoji: '🧱', blurb: 'SOLID, patterns, hexagonal, classic LLD problems.' },
  { number: 27, slug: 'writing', title: 'Engineering writing', tier: T6, emoji: '✍️', blurb: 'Design docs, ADRs, postmortems, behavioral stories.' },
  { number: 28, slug: 'flagship', title: 'The flagship project', tier: T6, emoji: '🏁', blurb: 'Defend your own system end to end.' },
  { number: 29, slug: 'python-fundamentals', title: 'Python fundamentals', tier: T7, emoji: '🐍', blurb: 'Types, scope, functions, OOP, errors, and the debugging every beginner hits.' },
  { number: 30, slug: 'python-advanced', title: 'Python advanced & internals', tier: T7, emoji: '🧪', blurb: 'Generators, decorators, GIL, asyncio, typing, memory, and profiling.' },
  { number: 31, slug: 'js-ts-fundamentals', title: 'JavaScript & TypeScript fundamentals', tier: T7, emoji: '📜', blurb: 'Scope, this, closures, promises, the event loop, modules, and runtime bugs.' },
  { number: 32, slug: 'typescript-types', title: 'TypeScript type system', tier: T7, emoji: '🧬', blurb: 'Narrowing, generics, unions, utility types, and type-level debugging.' },
  { number: 33, slug: 'fastapi-core', title: 'FastAPI & Pydantic', tier: T7, emoji: '⚡', blurb: 'Routing, validation, dependencies, async, and the errors you will see.' },
  { number: 34, slug: 'node-express', title: 'Node.js & Express', tier: T7, emoji: '🟢', blurb: 'Middleware, error handling, streams, the event loop, and production bugs.' },
  { number: 35, slug: 'rl-foundations', title: 'RL foundations & vocabulary', tier: T8, emoji: '🎯', blurb: 'RL, RLVR, RLHF, GRPO, rollouts, rewards, and the words interviewers use.' },
  { number: 36, slug: 'env-task-anatomy', title: 'Environments & task design', tier: T8, emoji: '🧩', blurb: 'Task anatomy, Harbor format, specifying and packaging an environment.' },
  { number: 37, slug: 'graders-reward-hacking', title: 'Graders & reward hacking', tier: T8, emoji: '🕵️', blurb: 'Verifier design, calibration, attacks on graders, and hardening.' },
  { number: 38, slug: 'rubrics-judges', title: 'Rubrics & LLM judges', tier: T8, emoji: '📋', blurb: 'Rubric engineering, judge bias, calibration, and agreement metrics.' },
  { number: 39, slug: 'benchmarks-evals', title: 'Benchmarks & evaluation methodology', tier: T8, emoji: '📊', blurb: 'Terminal-Bench, OSWorld, SWE-style, pass@k, contamination, and honest numbers.' },
  { number: 40, slug: 'sandbox-infra', title: 'Sandbox & rollout infrastructure', tier: T8, emoji: '🏭', blurb: 'Isolation, determinism, snapshots, orchestration, scale, and cost.' },
  { number: 41, slug: 'data-model-pipelines', title: 'Data model, ledgers & pipelines', tier: T8, emoji: '🗃️', blurb: 'Trajectories, shared tables, synthetic tasks, human-data ops, SFT data.' },
  { number: 42, slug: 'red-teaming', title: 'Red teaming & safety evals', tier: T8, emoji: '🛑', blurb: 'Scoping, method, tooling, reporting, and dangerous-capability evals.' },
  { number: 43, slug: 'ecosystem-careers', title: 'Ecosystem, tools & careers', tier: T8, emoji: '🧭', blurb: 'Vendors, open-source frameworks, builders, and how people get in.' },
  { number: 85, slug: 'arch-chefpulse', group: 'interview', title: 'Architecture: ChefPulse (UnternehmerTUM)', tier: INTERVIEW, emoji: '🍳', blurb: 'The whole combi-oven AI system end to end, no questions: stack, request flow, files, trade-offs, code and how to explain it.' },
  { number: 86, slug: 'arch-mercor', group: 'interview', title: 'Architecture: Mercor', tier: INTERVIEW, emoji: '🧰', blurb: 'The whole environment-building and model-grading pipeline end to end, no questions: stages, tools, artifacts, trade-offs, code and how to explain it.' },
  { number: 87, slug: 'arch-astrix', group: 'interview', title: 'Architecture: AstriX', tier: INTERVIEW, emoji: '⭐', blurb: 'The whole task-management platform end to end, no questions: API, auth, data, frontend, AWS and CI, files, trade-offs, code and how to explain it.' },
  { number: 88, slug: 'arch-deep-research', group: 'interview', title: 'Architecture: Deep Research Agent', tier: INTERVIEW, emoji: '🔎', blurb: 'The whole durable LangGraph research agent end to end, no questions: graph, nodes, checkpoints, retries, files, trade-offs, code and how to explain it.' },
  { number: 80, slug: 'interview-chefpulse', group: 'interview', title: 'Interview: ChefPulse (UnternehmerTUM)', tier: INTERVIEW, emoji: '🍳', blurb: 'Every question, follow-up and follow-up on the follow-up about the combi-oven AI job, from the trivial to the trap.' },
  { number: 81, slug: 'interview-mercor', group: 'interview', title: 'Interview: Mercor', tier: INTERVIEW, emoji: '🧰', blurb: 'Every question, follow-up and follow-up on the follow-up about restoring legacy libraries and grading frontier models.' },
  { number: 82, slug: 'interview-astrix', group: 'interview', title: 'Interview: AstriX', tier: INTERVIEW, emoji: '⭐', blurb: 'Every question, follow-up and follow-up on the follow-up about your task-management platform, auth and AWS deployment.' },
  { number: 83, slug: 'interview-deep-research', group: 'interview', title: 'Interview: Deep Research Agent', tier: INTERVIEW, emoji: '🔎', blurb: 'Every question, follow-up and follow-up on the follow-up about the durable LangGraph research agent.' },
  { number: 84, slug: 'interview-resume', group: 'interview', title: 'Interview: the resume line by line, skills and behavioural', tier: INTERVIEW, emoji: '📄', blurb: 'Skills-list probes (DynamoDB, SQS, Lambda, the certifications), education, why you, why now, and the gaps an interviewer will find.' },
  { number: 45, slug: 'mercor-experience', title: 'Mercor: restoring legacy repos and grading frontier models', tier: JOBS, emoji: '🧰', blurb: 'Your AI training and evaluation contract: environment forensics, Docker baselines, rubric scoring, and every follow-up an interviewer will ask.' },
  { number: 46, slug: 'chefpulse-unternehmertum', title: 'ChefPulse: AI for a combi oven (UnternehmerTUM x Marmon)', tier: JOBS, emoji: '🍳', blurb: 'Cooking-program prediction for a commercial combi oven: Gemini, YOLO, history, a verifying agent, a regressor fallback, and a benchmark you can defend.' },
  { number: 44, slug: 'verity-builds', title: 'Defending your builds (Verity)', tier: PROJECTS, emoji: '🔬', blurb: 'Walk through a grader-attack lab, an env server and a judge harness.' },
  { number: 47, slug: 'deep-research-agent', title: 'Deep Research Agent: a durable, citation-checked LangGraph service', tier: PROJECTS, emoji: '🔎', blurb: 'Guardrails, parallel researchers, a critic loop, checkpointed runs, a budget guard, and a simulation harness that measures failure behaviour.' },
  { number: 48, slug: 'astrix-overview', group: 'astrix', title: 'AstriX 0: Project story, architecture and flows', tier: PROJECTS, emoji: '⭐', blurb: 'Pitches, feature inventory, stack rationale, data model, environments, ten traced request flows, and the project-level questions.' },
  { number: 49, slug: 'astrix-auth-sessions', group: 'astrix', title: 'AstriX 1: Auth, sessions and Redis', tier: PROJECTS, emoji: '🔐', blurb: 'JWT plus rotating refresh tokens, server-side sessions, one-time tokens, OAuth, and Redis-backed rate limiting.' },
  { number: 50, slug: 'astrix-data-rbac', group: 'astrix', title: 'AstriX 2: Data, RBAC and services', tier: PROJECTS, emoji: '🗄️', blurb: 'Postgres and Drizzle schema, transactions, roles and permissions, and the service layer.' },
  { number: 51, slug: 'astrix-api-observability', group: 'astrix', title: 'AstriX 3: API layer and observability', tier: PROJECTS, emoji: '📡', blurb: 'The Express middleware pipeline, validation, error handling, logging, metrics and health checks.' },
  { number: 52, slug: 'astrix-frontend-state', group: 'astrix', title: 'AstriX 4: Frontend architecture, state and data', tier: PROJECTS, emoji: '⚛️', blurb: 'Routing, Zustand, TanStack Query and axios interceptors in the React SPA.' },
  { number: 53, slug: 'astrix-frontend-ui', group: 'astrix', title: 'AstriX 5: Frontend UI, forms and resilience', tier: PROJECTS, emoji: '🧩', blurb: 'Components, forms, error boundaries and the Vite build.' },
  { number: 54, slug: 'astrix-infra-aws', group: 'astrix', title: 'AstriX 6: Infrastructure with Terraform and AWS', tier: PROJECTS, emoji: '☁️', blurb: 'VPC, ALB, ECS Fargate, CloudFront and S3, SSM and IAM.' },
  { number: 55, slug: 'astrix-cicd-security', group: 'astrix', title: 'AstriX 7: CI/CD, Docker, deploys and supply-chain security', tier: PROJECTS, emoji: '🚢', blurb: 'GitHub Actions workflows, OIDC, image scanning, rollbacks and supply-chain controls.' },
  { number: 56, slug: 'astrix-testing-cross', group: 'astrix', title: 'AstriX 8: Testing and cross-layer questions', tier: PROJECTS, emoji: '🧪', blurb: 'The real test suite, plus system-design, security, reliability and behavioural questions across layers.' },
  { number: 57, slug: 'agent-llm-mental-model', title: 'A working mental model of LLMs', tier: TIER_A, emoji: '🧠', blurb: 'Highest priority. Tokens, context windows, sampling, hallucination, reasoning models, prompt caching and model tiers.' },
  { number: 58, slug: 'agent-model-apis', title: 'Model APIs: tool calling, structured output, streaming', tier: TIER_A, emoji: '🔌', blurb: 'Highest priority. The stateless message API, the tool-calling loop, schema-constrained output, streaming, retries and cost controls.' },
  { number: 59, slug: 'agent-prompting', title: 'Prompting as engineering', tier: TIER_A, emoji: '✍️', blurb: 'High priority. System prompt anatomy, structure, examples, prompts as versioned code, and optimizers.' },
  { number: 60, slug: 'agent-loop-tools', title: 'The agent loop and tool design', tier: TIER_A, emoji: '🔁', blurb: 'Highest priority. Build the loop from scratch, workflows vs agents, stopping rails, and designing tools for a model.' },
  { number: 61, slug: 'agent-context', title: 'Context engineering', tier: TIER_A, emoji: '🪟', blurb: 'Highest priority. Selection, compression, offloading, isolation and cache-friendly layout for long tasks.' },
  { number: 62, slug: 'agent-harness', title: 'Harness engineering', tier: TIER_A, emoji: '🧰', blurb: 'Highest priority. Guides and sensors, verification loops, hooks, permissions and the ratchet principle.' },
  { number: 63, slug: 'agent-mcp-skills', title: 'MCP and skills', tier: TIER_A, emoji: '🔗', blurb: 'High priority. MCP architecture and primitives, building servers, auth, context cost, security, and skills.' },
  { number: 64, slug: 'agent-evals', title: 'Evals for agents', tier: TIER_A, emoji: '📏', blurb: 'Highest priority. Levels of evaluation, graders, pass@k vs pass^k, error analysis, datasets and CI gating.' },
  { number: 65, slug: 'agent-observability', title: 'Observability and telemetry for agents', tier: TIER_A, emoji: '📈', blurb: 'High priority. Traces, OpenTelemetry for GenAI, what to record, metrics, alerting and closing the loop.' },
  { number: 66, slug: 'agent-security', title: 'Agent security and guardrails', tier: TIER_A, emoji: '🛡️', blurb: 'Highest priority. Prompt injection, the lethal trifecta, the OWASP agentic Top 10, layered defence and red teaming.' },
  { number: 67, slug: 'agent-rag', title: 'RAG, the modern version', tier: TIER_B, emoji: '📚', blurb: 'High priority. Parsing, chunking, hybrid search, reranking, agentic RAG, access control and evaluating retrieval.' },
  { number: 68, slug: 'agent-memory', title: 'Memory', tier: TIER_B, emoji: '🗂️', blurb: 'Medium-high priority. Memory types, write and read policy, maintenance, privacy and poisoning.' },
  { number: 69, slug: 'agent-orchestration', title: 'Workflows, orchestration and durable execution', tier: TIER_B, emoji: '⛓️', blurb: 'High priority. Graphs, durable execution, human-in-the-loop, idempotency, sagas and async agents.' },
  { number: 70, slug: 'agent-multi', title: 'Multi-agent systems', tier: TIER_B, emoji: '🕸️', blurb: 'Medium priority. When splitting helps, orchestrator-worker and handoff patterns, failure modes and honest evaluation.' },
  { number: 71, slug: 'agent-reliability', title: 'Reliability, cost and latency engineering', tier: TIER_B, emoji: '⚙️', blurb: 'High priority. Failure taxonomy, defences, cost and latency levers, SLOs and safe model upgrades.' },
  { number: 72, slug: 'agent-sandboxing', title: 'Sandboxing, code execution, computer and browser use', tier: TIER_B, emoji: '📦', blurb: 'Medium-high priority. Isolation options, controls, the code interpreter pattern, browser and computer-use agents.' },
  { number: 73, slug: 'agent-voice', title: 'Voice agents', tier: TIER_B, emoji: '🎙️', blurb: 'Medium priority. Cascaded vs realtime, the latency budget, turn-taking, barge-in, telephony and evaluation.' },
  { number: 74, slug: 'agent-deploy', title: 'Deploying agent systems', tier: TIER_C, emoji: '🚀', blurb: 'High priority. Queue-and-worker architecture, streaming, model gateways, multi-tenancy and CI/CD for prompts.' },
  { number: 75, slug: 'agent-governance', title: 'Identity, permissions and governance', tier: TIER_C, emoji: '🪪', blurb: 'Medium-high priority. Agent identity, delegated access, policy engines, approvals, audit and regulation awareness.' },
  { number: 76, slug: 'agent-cost-routing', title: 'Cost, model selection and routing', tier: TIER_C, emoji: '💰', blurb: 'High priority. Unit economics, routing and cascading, caching, batching, budgets and reading pricing.' },
  { number: 77, slug: 'agent-finetuning', title: 'Fine-tuning, distillation and open models', tier: TIER_D, emoji: '🔧', blurb: 'Low priority for now. When it makes sense, LoRA, DPO, distillation, data quality and serving.' },
  { number: 78, slug: 'agent-ecosystem', title: 'Frameworks and ecosystem map', tier: TIER_D, emoji: '🗺️', blurb: 'Reference. Provider SDKs, LangGraph, Pydantic AI, DSPy, voice, retrieval, observability and what to skip.' },
  { number: 79, slug: 'agent-flagship', title: 'The flagship project and study order', tier: FLAGSHIP, emoji: '🏁', blurb: 'Build one agent product that touches most of this vertical, with the 20-week study order and the measured before-and-after write-up.' },
]
