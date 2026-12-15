# The user's resume (verbatim, as pasted 2026-12-15). Canon for what the interviewer will see.

Madhur — +91 816 808 7261 — Gmail — LinkedIn — GitHub

## Experience
**UnternehmerTUM (Digital Product School)**, Software Engineer, Munich, Germany, Sept 2025 – Nov 2025
- Interviewed professional chefs to define requirements and built a smart-oven cooking-program predictor end to end; re-architected it as a tool-using LLM agent (regressor prior, a critic with retries, tiered failover, and a circuit breaker).
- Cut gross errors from 5.7% to 0% and raised in-tolerance predictions from 78.5% to 99.1% on a 2,000-load benchmark; held 99% accuracy under 3x injected LLM faults, where the previous design fell to 61%.
- Increased throughput 24–30x and cut p95 latency from about 7 s to 0.5 s at 32 concurrent requests by moving LLM calls off the event loop and adding a two-layer Redis/in-process cache with request coalescing, reducing LLM calls by about 80%.
- Fixed a connection-pool deadlock and unit-conversion and duration-parsing bugs, writing regression tests first; added Prometheus, OpenTelemetry, and Grafana observability and GitHub Actions CI, reaching 59 tests at 73% coverage.

**Mercor**, Software Engineer, Remote, Apr 2025 – Aug 2025
- Built and verified several hundred reproducible task environments across 15 open-source Python repositories (20-30 commits per repo, each pinned at a historical commit); existing test suites reached 90-95% coverage once environments were verified, with residual failures documented as known issues.
- Packaged each environment in Docker so results reproduce on a clean machine; root-caused failures (removed NumPy aliases, deprecated imports, old Cython builds, pytest incompatibilities).
- Contributed comparative code-quality evaluations of Grok 4 (and versions) against Claude and OpenAI models using a rubric (functional correctness, readability, output quality and completeness) with written justifications, for xAI's capability reporting.
  (Confirmed facts: tasks/mercor-notes-true.md. The older "5-10 libraries / 30-40% to 95%+ pass rate / 3-4 models" and "75% on SWE-Bench" wording is retired.)

## Projects
**AstriX – Task Management Platform** | Node.js, Express, TypeScript, MongoDB, React, Docker, Terraform, AWS
- Built a full-stack workspace and task management platform with 40 REST endpoints, authentication, workspace management, project tracking, and role-based access control across 3 roles.
- Engineered secure authentication using dual-token JWT architecture, implementing access-token validation, refresh-token rotation, server-side session revocation, and refresh-token reuse detection.
- Integrated Google OAuth 2.0 with CSRF state validation and implemented granular RBAC middleware, enforcing workspace-level permissions across protected API routes.
- Architected AWS deployment using ECS Fargate, Application Load Balancer, VPC, S3, and CloudFront; provisioned infrastructure through modular Terraform configurations.

**Deep Research Agent** | Python, LangGraph, FastAPI, PostgreSQL, SQLite, Docker, GitHub Actions
- Built a durable multi-agent research system using LangGraph and FastAPI with parallel ReAct workers, a critic replanning loop, human-in-the-loop approval, and checkpointed runs on Postgres or SQLite; 117 tests at 92% coverage with mypy and Docker CI gates.
- Raised run success from 16.2% to 97.7% under 10% injected provider failures using selective retries; 886 of 886 injected crashes resumed from checkpoints, saving about 67% of LLM calls versus restarting (simulated, 1,000 seeded runs).

## Education
Bennett University 2022–2026, B.Tech Computer Science, CGPA 7.5

## Technical Skills
Languages: JavaScript, TypeScript, Python, SQL, Bash
Backend: Node.js, Express, FastAPI, REST APIs
Databases: MongoDB, PostgreSQL, DynamoDB
Data/Messaging: SQS, SNS, EventBridge
System Design: Distributed Systems, Microservices, Event-Driven Architecture
Infrastructure: Docker, Terraform, GitHub Actions, AWS (Lambda, ECS, S3, VPC, CloudFront)
Practices: Full SDLC, Unit Testing, Integration Testing, Code Reviews, Agile
Certifications: AWS Solutions Architect – Associate, AWS Community Builder (resume text cut off at "Builde")

## Known resume-vs-evidence gaps the writers must handle honestly (found by the assistant; verify)
1. AstriX bullet lists MongoDB but the repo (`/Users/madhur/Desktop/astrix`) uses Postgres via Drizzle; the interview guide mentions a data-layer migration. Check git history / docs for the truth and coach the user to say it correctly.
2. ChefPulse accuracy/latency/throughput numbers come from a SYNTHETIC benchmark with a SIMULATED LLM; the resume does not say so. Every spoken answer must label them.
3. Deep Research numbers are labelled simulated on the resume; keep that.
4. Mercor title on the resume is "Software Engineer"; the real work was an AI training and evaluation contract for xAI (see tasks/mercor-notes-true.md, which supersedes tasks/mercor-source.md). Coach on explaining the title honestly.
5. Skills list includes DynamoDB, SQS, SNS, EventBridge, Lambda, microservices, AWS SAA, Community Builder. The projects may not use all of them. An interviewer WILL probe each. Never invent usage; write the honest answer ("studied, not shipped" or whatever the evidence in the repos supports) and mark `[confirm: ...]`.
6. 40 REST endpoints and 3 roles (AstriX), 59 tests at 73% (ChefPulse), 117 tests at 92% (Deep Research): verify against the sources/repo; correct the user if off.
