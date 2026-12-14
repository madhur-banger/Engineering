import type { TopicStub } from './schema'

const T1 = 'Tier 1 · Foundations'
const T2 = 'Tier 2 · Infrastructure & DevOps'
const T3 = 'Tier 3 · Security'
const T4 = 'Tier 4 · Platform engineering'
const T5 = 'Tier 5 · Frontend depth'
const T6 = 'Tier 6 · Interview craft'
const T7 = 'Tier 7 · Language & framework fundamentals'
const T8 = 'Tier 8 · RL environments, evals & red teaming'
export const JOBS = 'Jobs'
export const PROJECTS = 'Projects'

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
  { number: 45, slug: 'mercor-experience', title: 'Mercor: restoring legacy repos and grading frontier models', tier: JOBS, emoji: '🧰', blurb: 'Your AI training and evaluation contract: environment forensics, Docker baselines, rubric scoring, and every follow-up an interviewer will ask.' },
  { number: 46, slug: 'chefpulse-unternehmertum', title: 'ChefPulse: AI for a combi oven (UnternehmerTUM x Marmon)', tier: JOBS, emoji: '🍳', blurb: 'Cooking-program prediction for a commercial combi oven: Gemini, YOLO, history, a verifying agent, a regressor fallback, and a benchmark you can defend.' },
  { number: 44, slug: 'verity-builds', title: 'Defending your builds (Verity)', tier: PROJECTS, emoji: '🔬', blurb: 'Walk through a grader-attack lab, an env server and a judge harness.' },
]
