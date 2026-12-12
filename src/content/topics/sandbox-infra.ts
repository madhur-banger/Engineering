import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'sandbox-infra',
  number: 40,
  title: 'Sandbox & rollout infrastructure',
  tier: 'Tier 8 · RL environments, evals & red teaming',
  emoji: '🏭',
  blurb: 'Isolation, determinism, snapshots, orchestration, scale, and cost.',
  chains: [
    // ───────────────────────── 1. Isolation technologies ─────────────────────────
    {
      id: 'sbx-isolation',
      title: 'Choosing an isolation boundary',
      level: 'warmup',
      setup:
        'You are interviewing for an infra role on an RL environments team at a lab. The interviewer wants to know whether you can pick a sandbox technology on trade-offs rather than on brand names.',
      steps: [
        {
          id: 'sbx-isolation-1',
          kind: 'open',
          interviewer:
            'We run agent rollouts that execute arbitrary shell commands. Walk me through the isolation options, plain Docker, gVisor, Firecracker microVMs, hosted sandboxes and full VMs, and how you would choose between them.',
          modelAnswer:
            "I think of it as one axis: stronger isolation costs start time, and start time costs turns. Plain Docker shares the host kernel. It starts in seconds, is cached, and is great while you build the first task and when the agent is your own model doing your own work. It is not a boundary I would trust for untrusted code, because one kernel bug is a host escape.\n\ngVisor sits between: a user-space kernel intercepts syscalls, so the attack surface shrinks, at the price of some syscall overhead and the odd compatibility gap. Firecracker gives each sandbox its own guest kernel on KVM, a real hardware boundary with a small device model and fast boot, and it supports snapshot and restore. A full VM gives you a desktop and a bill, and I would use it only for GUI tasks.\n\nHosted providers such as Modal, E2B and Daytona let you buy this instead of operating a fleet, and they are not interchangeable. As far as I know Modal documents gVisor, E2B describes its sandboxes as isolated Linux VMs, and Daytona's default sandbox is a Linux container with VM sandboxes as an option, so check which boundary you are actually buying for your version. The trade-off is less control, vendor limits and per-second pricing.\n\nMy recommendation: Docker locally, a microVM or gVisor for anything where the agent or the tasks are not fully trusted, and I would measure start latency and density before committing.",
          keyPoints: [
            'Isolation strength trades against start time, density and cost',
            'Containers share the host kernel; unacceptable for untrusted code',
            'gVisor intercepts syscalls in user space; microVM has its own guest kernel',
            'Full VM only when the task needs a desktop',
            'Hosted providers trade control for not operating the fleet',
            'Measure start latency and density rather than assuming',
          ],
          code: {
            lang: 'bash',
            caption: 'Same image, different boundary: only the runtime flag changes (gVisor must be installed and registered with Docker).',
            source:
              'docker run --rm --runtime=runc  my-task:pinned true   # shared host kernel\ndocker run --rm --runtime=runsc my-task:pinned true   # gVisor user-space kernel',
          },
        },
        {
          id: 'sbx-isolation-2',
          kind: 'mcq',
          bridge: 'That is the framing I wanted. Let me check you know what the container boundary actually is.',
          interviewer:
            'A container escape exploit lands in the wild for the Linux kernel version your nodes run. Which sandbox setup is exposed most directly?',
          options: [
            {
              text: 'Hardened Docker containers sharing the host kernel',
              why: 'Namespaces and cgroups are enforced by the one host kernel all containers share, so a kernel vulnerability reachable through syscalls is a path out. Hardening reduces attack surface but does not give each sandbox its own kernel.',
            },
            {
              text: 'Firecracker microVMs, one per sandbox',
              why: 'The agent hits the guest kernel, not the host kernel. An attacker would need a guest kernel bug plus a hypervisor or device-model escape, a much smaller and harder target.',
            },
            {
              text: 'gVisor containers',
              why: 'Application syscalls are handled by a user-space kernel, and only a narrower set of host syscalls is ever exposed. A host-kernel bug is much harder to reach, though not impossible.',
            },
            {
              text: 'They are all equally exposed because they all run on the same node',
              why: 'A common misconception. Running on the same node does not mean sharing the same kernel attack surface; the isolation layer decides which kernel code the agent can actually reach.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'sbx-isolation-3',
          kind: 'oneword',
          bridge: 'Right. Now name one of the alternatives precisely.',
          interviewer:
            'Which open-source virtual machine monitor, built on KVM with a deliberately minimal device model, is the usual building block behind microVM-per-session sandbox services?',
          accepted: ['Firecracker', 'AWS Firecracker'],
          explanation:
            'Firecracker is the KVM-based microVM monitor originally built at AWS for Lambda and Fargate. Its minimal device model keeps the attack surface and boot time small, and it supports snapshot and restore. Not every hosted provider documents its internals, so treat exact stack claims as vendor statements.',
        },
        {
          id: 'sbx-isolation-4',
          kind: 'open',
          bridge: 'Good. Now apply it: here are three workloads and I need one recommendation each.',
          interviewer:
            'Pick an isolation approach for each: (a) your own model on your own curated tasks, (b) a vendor-supplied benchmark whose tests you have not read, (c) a desktop-automation task that needs a browser and a GUI. Justify each.',
          modelAnswer:
            "For the first, hardened Docker. The tasks and the model are mine, so the threat is accidents, not an adversary, and the container's cached sub-second to few-second start keeps turns cheap. I would still drop capabilities and cap resources, because a runaway process is an accident too.\n\nFor the vendor benchmark, I do not know what is in it, so I treat the code as untrusted. I would run it under gVisor or a microVM, with a closed or allowlisted network. If it is large I would take a hosted provider so I am not operating a KVM fleet. I accept slower start and measure whether it moves total wall clock; usually it does not, because model latency dominates each turn.\n\nFor desktop tasks, a full VM or a microVM image with a display stack. Containers are awkward for GUI state, and you need snapshots to make resets cheap. That is the expensive option, so I would run fewer, longer trials and snapshot the logged-in desktop state.\n\nIn all three I would write down the reason, so the decision survives the next review.",
          keyPoints: [
            'Matches trust level of code and tasks to boundary strength',
            'Docker acceptable when model and tasks are first-party, still hardened',
            'Untrusted benchmark code gets gVisor or microVM and restricted network',
            'GUI tasks need a VM-class environment and snapshots',
            'Notes model latency usually dominates, so start-time cost is bounded',
          ],
        },
      ],
      takeaway:
        'Pick the boundary from who wrote the code you are about to run, then pay for the minimum start-time cost that boundary requires. A shared kernel is fine for your own tasks and not for someone else\'s.',
    },

    // ───────────────────────── 2. Docker hardening ─────────────────────────
    {
      id: 'sbx-hardening',
      title: 'Hardening a rollout container',
      level: 'core',
      setup:
        'The team is running rollouts in plain Docker on a shared node pool. The interviewer asks you to harden the launcher before it goes near a thousand trials.',
      steps: [
        {
          id: 'sbx-hardening-1',
          kind: 'open',
          interviewer:
            'List the concrete settings you would put on every `docker run` for an agent rollout, and for each say what failure or attack it prevents.',
          modelAnswer:
            "I would start from deny-by-default. Run as a non-root user, and make that the same user the agent works as, so it cannot write where the verifier lives. Drop all Linux capabilities and add back only what a task proves it needs. Set `no-new-privileges` so setuid binaries cannot escalate. A read-only root filesystem with a small tmpfs and one writable workspace volume stops the agent from rewriting its own tools and keeps disk use bounded.\n\nThen limits. Memory, CPU and a pids limit stop fork bombs and noisy neighbours. A hard wall-clock timeout enforced by the runner, not by the agent, handles stuck processes. Network: `none` by default, an allowlist when the task needs hosts.\n\nTwo things I never do: mount the Docker socket, and run `--privileged`. Either one is root on the host.\n\nIf the tasks are untrusted I add a stronger runtime, gVisor or a microVM, because every setting above still relies on the shared kernel. I would encode all of this in one launcher function, so a task cannot opt out of it by accident.",
          keyPoints: [
            'Non-root user, all capabilities dropped, no-new-privileges',
            'Read-only root filesystem plus bounded writable workspace',
            'Memory, CPU and pids limits, plus an external wall-clock timeout',
            'Network none or allowlisted by default',
            'Never mount the Docker socket or use --privileged',
            'Hardening still relies on the shared kernel, so untrusted code needs gVisor or a microVM',
          ],
          code: {
            lang: 'bash',
            caption: 'One launcher, no per-task opt-out.',
            source:
              'docker run --rm \\\n  --user 10001:10001 \\\n  --cap-drop ALL \\\n  --security-opt no-new-privileges \\\n  --read-only --tmpfs /tmp:size=256m \\\n  --pids-limit 256 --memory 4g --cpus 2 \\\n  --network none \\\n  --init \\\n  -v "$WORKDIR":/workspace \\\n  my-task@sha256:$DIGEST',
          },
        },
        {
          id: 'sbx-hardening-2',
          kind: 'code-fill',
          bridge: 'Good list. Let me see you write the two most commonly forgotten flags.',
          interviewer:
            'Complete the launcher: drop every capability, and block privilege escalation through setuid binaries.',
          lang: 'bash',
          template:
            'docker run --rm --user 10001:10001 \\\n  --cap-drop ___ \\\n  --security-opt ___ \\\n  --read-only --pids-limit 256 \\\n  my-task@sha256:$DIGEST',
          blanks: [['ALL', 'all'], ['no-new-privileges', 'no-new-privileges:true', 'no-new-privileges=true']],
          explanation:
            '--cap-drop ALL removes every Linux capability from the container, and --security-opt no-new-privileges sets the kernel flag that stops execve from gaining privileges through setuid binaries or file capabilities. Together with a non-root user, these remove most of the easy local privilege escalations inside the container.',
        },
        {
          id: 'sbx-hardening-3',
          kind: 'code-bug',
          bridge: 'Now review a launcher a colleague wrote so the agent could run docker-based tests.',
          interviewer: 'Which line quietly defeats the rest of the hardening?',
          code: {
            lang: 'bash',
            source:
              'docker run --rm \\\n  --user 10001:10001 \\\n  --cap-drop ALL \\\n  --read-only --memory 4g --pids-limit 256 \\\n  -v /var/run/docker.sock:/var/run/docker.sock \\\n  my-task@sha256:$DIGEST',
          },
          bugLines: [5],
          explanation:
            'Mounting the host Docker socket lets anything in the container ask the host daemon to start a container with the host filesystem mounted or in privileged mode. That is effectively root on the node, whatever the other flags say. If a task needs to build or run containers, give it rootless Docker or a nested runtime inside a microVM, not the host socket.',
          fixedSource:
            'docker run --rm \\\n  --user 10001:10001 \\\n  --cap-drop ALL \\\n  --read-only --memory 4g --pids-limit 256 \\\n  my-task@sha256:$DIGEST',
        },
      ],
      takeaway:
        'Hardening is a set of defaults the launcher enforces: non-root, no capabilities, read-only root, limits, closed network. The Docker socket and --privileged are root on the host, so they never belong in a rollout.',
    },

    // ───────────────────────── 3. Image pinning ─────────────────────────
    {
      id: 'sbx-image-pinning',
      title: 'Digest-pinned images and what goes in them',
      level: 'warmup',
      setup:
        'A task that passed in March fails in April and nobody changed it. The interviewer asks how you would build the image layer so that cannot happen.',
      steps: [
        {
          id: 'sbx-image-pinning-1',
          kind: 'open',
          interviewer:
            'What do you do at image build time so that the same task ID always means the same environment, and what do you deliberately keep out of the image?',
          modelAnswer:
            "Pin the base image by digest, not by tag. A tag is a moving pointer, so the same task ID would refer to two different environments and the manifest would be a lie. Install dependencies from a lockfile with hashes at build time, never at run time, so an upstream release cannot change what the agent sees in three weeks. Set the locale, the timezone and the hash seed explicitly, put tools on PATH explicitly, and create a non-root user that the agent runs as, which also means it cannot write where the verifier lives.\n\nWhat stays out: the tests and the reference solution. If the agent can read the tests, it will. They are mounted read-only at grading time, in the verifier step. Secrets also stay out, because images are copied around and cached.\n\nThen I rebuild on a schedule against the pinned set, so I find out when the world moves rather than when a task starts failing. I record the image digest per trial in the run manifest, so any score can be traced to an exact environment.",
          keyPoints: [
            'Digest not tag, because tags move',
            'Lockfile with hashes, installed at build time only',
            'Fixed locale, timezone, hash seed; tools on PATH; non-root agent user',
            'Tests and solutions stay out of the agent image and are mounted read-only at grading',
            'Scheduled rebuilds to detect upstream drift early',
            'Record image digest per trial',
          ],
          code: {
            lang: 'text',
            caption: 'Dockerfile skeleton for a task image.',
            source:
              'FROM python:3.12-slim@sha256:<digest-recorded-by-your-build>\nENV TZ=UTC LANG=C.UTF-8 PYTHONHASHSEED=0\nCOPY requirements.lock /tmp/requirements.lock\nRUN pip install --require-hashes --no-deps -r /tmp/requirements.lock\nRUN useradd -m -u 10001 agent\nUSER agent\nWORKDIR /app',
          },
        },
        {
          id: 'sbx-image-pinning-2',
          kind: 'code-bug',
          bridge: 'That is the target. Here is a Dockerfile from a task that has been leaking solutions. Find the line.',
          interviewer: 'The agent keeps passing a task suspiciously fast. Which line is the problem?',
          code: {
            lang: 'text',
            source:
              'FROM node:22-slim@sha256:<digest>\nWORKDIR /app\nCOPY package.json package-lock.json ./\nRUN npm ci\nCOPY src/ ./src/\nCOPY tests/ ./tests/\nUSER node',
          },
          bugLines: [6],
          explanation:
            'The tests are baked into the image the agent runs in, so the agent can read exactly what is checked and special-case it. Keep tests out of the agent image and mount them read-only at grading time. The agent-visible image should contain only the starting state of the task.',
          fixedSource:
            'FROM node:22-slim@sha256:<digest>\nWORKDIR /app\nCOPY package.json package-lock.json ./\nRUN npm ci\nCOPY src/ ./src/\nUSER node',
        },
        {
          id: 'sbx-image-pinning-3',
          kind: 'code-fill',
          bridge: 'Fixed. Now the dependency step itself.',
          interviewer: 'Fill in the pip flag that refuses any package whose hash is not listed in the lockfile.',
          lang: 'bash',
          template: 'pip install ___ --no-deps -r requirements.lock',
          blanks: [['--require-hashes']],
          explanation:
            '--require-hashes makes pip fail on any requirement that lacks a matching hash, so a re-published or tampered package cannot slip in. Pairing it with --no-deps means only the fully pinned, hashed set from the lockfile is installed.',
        },
        {
          id: 'sbx-image-pinning-4',
          kind: 'code-bug',
          bridge: 'Last piece: the registry. A teammate says tags are fine because CI always pushes `v2`.',
          interviewer: 'Spot the Terraform setting that lets someone overwrite an image behind your back.',
          code: {
            lang: 'hcl',
            source:
              'resource "aws_ecr_repository" "tasks" {\n  name                 = "rollout-tasks"\n  image_tag_mutability = "MUTABLE"\n\n  image_scanning_configuration {\n    scan_on_push = true\n  }\n}',
          },
          bugLines: [3],
          explanation:
            'With MUTABLE tags, pushing v2 again silently repoints the tag, so the same reference means a different environment. IMMUTABLE makes ECR reject the overwrite. Digests are still the right way to reference images in manifests, and immutability is the guard rail that protects people who forget.',
          fixedSource:
            'resource "aws_ecr_repository" "tasks" {\n  name                 = "rollout-tasks"\n  image_tag_mutability = "IMMUTABLE"\n\n  image_scanning_configuration {\n    scan_on_push = true\n  }\n}',
        },
      ],
      takeaway:
        'Same task ID must mean same environment: digest-pinned base, hashed lockfile installed at build time, tests mounted only at grading, and the digest recorded per trial.',
    },

    // ───────────────────────── 4. Snapshots and resets ─────────────────────────
    {
      id: 'sbx-snapshots-reset',
      title: 'Snapshots, warm pools and resets',
      level: 'core',
      setup:
        'The interviewer is probing whether you understand that reset is part of what makes a trial an independent sample, not a performance tweak.',
      steps: [
        {
          id: 'sbx-snapshots-reset-1',
          kind: 'open',
          interviewer:
            'Explain snapshots, warm pools and resets. Which of them are optimisations and which are correctness requirements?',
          modelAnswer:
            "Snapshots and warm pools are optimisations; reset is correctness.\n\nA snapshot is a saved known-good state you start trials from, so you do not rebuild each time. Providers distinguish two kinds. A cold snapshot captures filesystem state only. A hot snapshot, for VM-style sandboxes, captures filesystem and memory, so a running process tree can resume. A warm pool goes one step further: it keeps a configured number of already running sandboxes so a create request claims one instantly instead of provisioning.\n\nReset is the definition of an independent sample. A fresh sandbox per trial means trial two cannot see trial one's files, processes or cache, so the pass rate measures the model and not the order in which I ran things. The runner owns reset, not the task, because a task cannot know what the previous attempt left behind.\n\nSo the rule is: a warm pool may hand out a pre-created sandbox only if it was never used for a trial. I destroy after use and create a replacement, I never recycle a dirty one. I would verify with a canary file test, which I will describe next.",
          keyPoints: [
            'Cold snapshot is filesystem only; hot snapshot adds memory',
            'Warm pool keeps pre-created running sandboxes for instant claims',
            'Fresh sandbox per trial is what makes samples independent',
            'Runner owns reset, not the task',
            'Warm pool hands out only never-used sandboxes; destroy after use',
          ],
        },
        {
          id: 'sbx-snapshots-reset-2',
          kind: 'mcq',
          bridge: 'Agreed. A teammate wants to save money on a warm pool.',
          interviewer:
            'To cut sandbox create time, a teammate proposes returning finished sandboxes to the warm pool after deleting /workspace. What is the main problem?',
          options: [
            {
              text: 'Deleting /workspace is slow, so it will not save time',
              why: 'Speed is not the real issue here. Even if it were fast, the approach would still be wrong for a different reason.',
            },
            {
              text: 'Residue outside /workspace survives: other files, installed packages, background processes, caches, shell history',
              why: 'The agent can change anything it has permission to touch. Cleaning one directory does not restore the rest of the state, so later trials are no longer independent samples and results depend on run order.',
            },
            {
              text: 'Warm pools cannot contain used sandboxes for licensing reasons',
              why: 'There is no such general rule. The restriction is about statistical independence and leaking state between trials.',
            },
            {
              text: 'A reused sandbox always has a higher memory footprint',
              why: 'Memory may differ, but that is a performance side effect. The correctness failure is leaked state, not footprint.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'sbx-snapshots-reset-3',
          kind: 'code-bug',
          bridge: 'Right. Now a Kubernetes version of the same trap.',
          interviewer: 'This Job reruns failed trials, and the second attempt sometimes passes instantly. Which line is the cause?',
          code: {
            lang: 'yaml',
            source:
              'apiVersion: batch/v1\nkind: Job\nmetadata:\n  name: trial-0042\nspec:\n  backoffLimit: 2\n  template:\n    spec:\n      restartPolicy: OnFailure\n      containers:\n        - name: agent\n          image: registry.example.com/task@sha256:abc123\n          volumeMounts:\n            - { name: work, mountPath: /workspace }\n      volumes:\n        - name: work\n          emptyDir: {}',
          },
          bugLines: [9],
          explanation:
            'restartPolicy OnFailure restarts the container inside the same pod, and an emptyDir volume survives container restarts, so the retry inherits the previous attempt\'s files. Use restartPolicy Never so each retry is a new pod with a fresh volume, and let backoffLimit create the replacement pods.',
          fixedSource:
            'apiVersion: batch/v1\nkind: Job\nmetadata:\n  name: trial-0042\nspec:\n  backoffLimit: 2\n  template:\n    spec:\n      restartPolicy: Never\n      containers:\n        - name: agent\n          image: registry.example.com/task@sha256:abc123\n          volumeMounts:\n            - { name: work, mountPath: /workspace }\n      volumes:\n        - name: work\n          emptyDir: {}',
        },
        {
          id: 'sbx-snapshots-reset-4',
          kind: 'open',
          bridge: 'Good catch. Finally, how would you prove the reset actually works rather than assuming it?',
          interviewer: 'Design a test that proves trial N+1 cannot observe trial N.',
          modelAnswer:
            "I would write it as a canary test that runs in CI and also as a sampled check in production runs.\n\nThe canary task writes a unique token to several places: the workspace, /tmp, the home directory, an installed package location, an environment variable it exports in a shell, and a background process with a recognisable name. The next trial, scheduled on purpose to land on the same node and the same provider slot, runs a probe that looks for the token anywhere it could be left. The probe must find nothing. If it finds anything, the reset is leaking and I fail the build.\n\nFor production I scan a small percentage of fresh sandboxes at start for files newer than the image build time, unexpected processes and mounts. That catches drift in the pool itself.\n\nI also run the same task twice from the same snapshot and compare the starting state hash. It should be byte-identical for everything the task depends on. If the check says clean, I have evidence. If I only believe the reset is fine, I have a hope.",
          keyPoints: [
            'Canary token planted in files, temp dirs, env and processes',
            'Next trial is deliberately scheduled onto the same node or slot',
            'Probe must find nothing; failure breaks the build',
            'Sampled start-state scans in production',
            'Compares start-state hash across runs from the same snapshot',
          ],
          code: {
            lang: 'bash',
            caption: 'Probe run at the start of the second trial.',
            source:
              '#!/usr/bin/env bash\nset -u\nleaks=$(find / -xdev -newer /etc/image-build-stamp -type f -not -path "/proc/*" -not -path "/workspace/*" 2>/dev/null | head -20)\nprocs=$(ps -eo comm= | grep -c canary-worker)\nif [ -n "$leaks" ] || [ "$procs" -gt 0 ]; then\n  echo "RESET LEAK" >&2; echo "$leaks" >&2; exit 1\nfi',
          },
        },
      ],
      takeaway:
        'Snapshots and warm pools buy speed; reset buys valid statistics. Hand out only never-used sandboxes, destroy after use, and prove isolation with a canary test.',
    },

    // ───────────────────────── 5. Egress and secrets ─────────────────────────
    {
      id: 'sbx-egress-secrets',
      title: 'Network allowlists, egress and secrets',
      level: 'core',
      setup:
        'The interviewer is a security-minded infra lead. A task has been failing for everyone since a live website changed, and someone asks where the model API key lives.',
      steps: [
        {
          id: 'sbx-egress-secrets-1',
          kind: 'open',
          interviewer:
            'How do you design network policy for rollout sandboxes, and why does the verifier get its own setting separate from the agent?',
          modelAnswer:
            "Default to no network, then allowlist. The Harbor docs list the default `network_mode` as `public`, and that is the single most common way a long-lived task rots: it reaches a live site, the site changes, and the task fails for everyone. So I set the mode to allowlist, name the two or three hosts the task genuinely needs, and vendor every fixture I can, so the task needs the internet less.\n\nThe verifier has its own setting on purpose. Grading may need a host the agent must never see. The strictest useful setup is a closed network for the agent and an allowlist for the verifier. If grading needs nothing external, closed for both is the configuration that still works in two years.\n\nTwo more details. Egress control at IP level is blunt for hostnames behind CDNs, so I use a forward proxy or a DNS-aware policy engine to enforce hostnames, and I log every blocked and allowed request. And I block the cloud metadata address and internal ranges, because a sandbox that can reach link-local services can read node credentials.",
          keyPoints: [
            'Default closed or allowlist, not public',
            'Vendor fixtures to reduce dependence on live sites',
            'Verifier network is configured separately from the agent network',
            'Hostname allowlists need a proxy or DNS-aware policy; IP rules alone are blunt',
            'Block metadata endpoint and internal ranges',
            'Log allowed and blocked egress',
          ],
          code: {
            lang: 'text',
            caption: 'Harbor task.toml: agent baseline in [environment], optional override for the verify step (key names per the Harbor configuration docs; check your version).',
            source:
              '[environment]\nnetwork_mode = "allowlist"\nallowed_hosts = ["pypi.org", "files.pythonhosted.org"]\n\n[verifier]\nnetwork_mode = "no-network"',
          },
        },
        {
          id: 'sbx-egress-secrets-2',
          kind: 'code-bug',
          bridge: 'Now translate the intent into Kubernetes. This policy is supposed to confine sandboxes to an egress proxy.',
          interviewer: 'Which line makes the allowlist meaningless?',
          code: {
            lang: 'yaml',
            source:
              'apiVersion: networking.k8s.io/v1\nkind: NetworkPolicy\nmetadata:\n  name: sandbox-egress\nspec:\n  podSelector:\n    matchLabels: { role: sandbox }\n  policyTypes: [Egress]\n  egress:\n    - to:\n        - ipBlock: { cidr: 0.0.0.0/0 }\n      ports:\n        - { protocol: TCP, port: 3128 }',
          },
          bugLines: [11],
          explanation:
            'Port 3128 is the proxy port, but the destination is any IP on the internet, so the agent can reach any host that listens on 3128, or the proxy can be bypassed with a different server on that port. Point the rule at the proxy with a podSelector or namespaceSelector (or the proxy\'s fixed address). Also note that standard NetworkPolicy is IP-based and the hostname allowlist belongs in the proxy.',
          fixedSource:
            'apiVersion: networking.k8s.io/v1\nkind: NetworkPolicy\nmetadata:\n  name: sandbox-egress\nspec:\n  podSelector:\n    matchLabels: { role: sandbox }\n  policyTypes: [Egress]\n  egress:\n    - to:\n        - podSelector:\n            matchLabels: { app: egress-proxy }\n      ports:\n        - { protocol: TCP, port: 3128 }',
        },
        {
          id: 'sbx-egress-secrets-3',
          kind: 'open',
          bridge: 'Good. Next the secrets question, because agents will look in places you did not expect.',
          interviewer:
            'The agent needs to call a model API from inside the sandbox, or the task needs a token for a package index. How do you get credentials in without leaking them?',
          modelAnswer:
            "First rule: secrets are injected at start-up, never baked into images. Images get cached, copied and pushed, so a baked secret lives forever in places I do not control.\n\nSecond: assume anything in the sandbox's environment or filesystem is readable by the agent, because the agent runs shell commands. So the best secret is one the sandbox never holds. For model calls I would keep the key outside and put a thin proxy in front that adds the credential and enforces a per-trial token budget. The sandbox only sees a short-lived, single-trial token that is useless anywhere else.\n\nWhen a task really needs a credential, for a package index, say, I use a scoped, read-only, expiring token that I mint per trial, and I rotate or revoke it when the trial ends.\n\nThird: separate what the agent sees from what the grader holds. Grader files and any answer keys never enter the agent's mounts. I would also scan trajectories for secret-looking strings, because logs and stored traces are another leak path. No secrets in logs, prompts or the image.",
          keyPoints: [
            'Inject at start-up, never bake into images',
            'Assume the agent can read env vars and files',
            'Prefer a proxy so the sandbox never holds the real key',
            'Per-trial, scoped, expiring tokens, revoked at trial end',
            'Separate grader files and answer keys from the agent view',
            'Scan trajectories and logs for leaked secrets',
          ],
        },
        {
          id: 'sbx-egress-secrets-4',
          kind: 'mcq',
          bridge: 'One more on the verifier, since I asked about it.',
          interviewer:
            'Grading a task needs to call an internal reference service that the agent must never reach. What is the right network arrangement?',
          options: [
            {
              text: 'Give the sandbox access to the service during the whole trial; the agent will not use it',
              why: 'An agent will probe whatever it can reach. If it can query the reference service, it can read the answer, which breaks the grade.',
            },
            {
              text: 'Run the agent on a closed network, and run the verifier as a separate step with its own allowlist that includes the service',
              why: 'This matches the stated best practice: agent view and grader view are separated, so only the verifier can reach the host the agent must not see.',
            },
            {
              text: 'Hide the service URL in an environment variable named obscurely',
              why: 'Obscurity is not a control. Agents run shell commands and can print the environment.',
            },
            {
              text: 'Block the service with a firewall rule only while the agent is typing',
              why: 'There is no reliable notion of the agent typing versus the verifier running inside one network context. Separating the steps and their networks is the robust approach.',
            },
          ],
          answerIndex: 1,
        },
      ],
      takeaway:
        'Closed or allowlisted egress for the agent, a separate network posture for the verifier, hostnames enforced by a proxy, and secrets injected per trial or never held by the sandbox at all.',
    },

    // ───────────────────────── 6. Determinism ─────────────────────────
    {
      id: 'sbx-determinism',
      title: 'Determinism, and Debug: same start, different reward',
      level: 'core',
      setup:
        'A task starts from the same snapshot every time, yet the same agent trajectory earns 1.0 on one run and 0.0 on another. The interviewer wants a method, not a guess.',
      steps: [
        {
          id: 'sbx-determinism-1',
          kind: 'open',
          interviewer:
            'Which sources of nondeterminism do you control in an environment, and how do you verify that two runs from the same starting state behave the same?',
          modelAnswer:
            "Four families. Dependencies: digest-pinned images and hashed lockfiles installed at build time. Time: the timezone and locale fixed, and for tasks that depend on the clock I either inject a frozen time or make the checker independent of it. Randomness: set seeds for the task's own code, `PYTHONHASHSEED`, test-order randomisers off or seeded. External world: vendor the fixtures and block live sites, because a site that changes breaks the task for everyone.\n\nI cannot control the model's sampling, and I should not pretend to. What I can do is make the environment and the verifier deterministic, so any variance left is attributable to the agent.\n\nTo verify, I run a replay test: take a recorded command sequence, replay it from the same snapshot ten or more times, and compare the final-state hash and the reward. They must match. If they do not, I diff the two final states. I also run the oracle solution repeatedly in CI as part of the three-test rule. A verifier that is flaky on the oracle is a bug in the task, and I want to find it before any model sees it.",
          keyPoints: [
            'Pinned dependencies, fixed timezone and locale, seeded randomness',
            'Vendored fixtures and no live-site dependence',
            'Cannot control model sampling; makes the environment and verifier deterministic',
            'Replay a recorded command sequence repeatedly and compare state hash and reward',
            'Oracle solution must pass repeatedly in CI',
          ],
          code: {
            lang: 'bash',
            caption: 'Replay determinism check: ten identical runs, one distinct outcome expected.',
            source:
              '#!/usr/bin/env bash\nset -eu\nfor i in $(seq 1 10); do\n  docker run --rm --network none -v "$PWD/replay.sh":/replay.sh:ro my-task@sha256:$DIGEST bash /replay.sh\n  docker run --rm --network none -v "$PWD/replay.sh":/replay.sh:ro my-task@sha256:$DIGEST sh -c "bash /replay.sh >/dev/null; find /workspace -type f -exec sha256sum {} + | sort | sha256sum"\ndone | sort | uniq -c',
          },
        },
        {
          id: 'sbx-determinism-2',
          kind: 'mcq',
          bridge: 'Now the debugging. Two trial directories, same image digest, same commands, different rewards.',
          interviewer:
            'You diff the final workspaces of the passing and failing runs and the only difference is an output file ordered differently. What is the best next move?',
          options: [
            {
              text: 'Re-run the failing trial until it passes and report the pass',
              why: 'That hides the flake instead of explaining it, and it inflates the score. Any retry policy should be about infrastructure faults, not about hiding a grader that disagrees with itself.',
            },
            {
              text: 'Check how that file is produced and checked: unordered iteration, hash seed, filesystem listing order, parallel test order',
              why: 'Reordered output means the producer or the checker depends on an unstable ordering. Finding which one is the root cause, and the fix is usually to sort in the task or to make the verifier order-insensitive.',
            },
            {
              text: 'Blame the model, since the model is stochastic',
              why: 'The model\'s sampling is a separate source of variance. Here the final state differs only in ordering with identical commands, pointing at the environment or grader.',
            },
            {
              text: 'Increase the memory limit',
              why: 'Nothing in the evidence suggests resource pressure; reordered output is not a memory symptom.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'sbx-determinism-3',
          kind: 'code-fill',
          bridge: 'You found the verifier compared a Python set\'s iteration order. Pin the environment side of it too.',
          interviewer: 'Fill in the image settings that fix the timezone and make Python string hashing reproducible.',
          lang: 'text',
          template: 'ENV TZ=___ \\\n    LANG=C.UTF-8 \\\n    PYTHONHASHSEED=___',
          blanks: [['UTC', 'Etc/UTC'], ['0']],
          explanation:
            'TZ=UTC removes local-time surprises, and PYTHONHASHSEED=0 disables hash randomisation so set and dict-of-string ordering is repeatable between runs. It is a guard rail, not a substitute for sorting where order matters in the output.',
        },
        {
          id: 'sbx-determinism-4',
          kind: 'open',
          bridge: 'Good. Last question: how do you stop this class of bug from coming back?',
          interviewer:
            'How do you prevent nondeterministic tasks from entering the benchmark in the first place?',
          modelAnswer:
            "I make it a gate in CI, not a review comment. Every task has to run its oracle solution many times, say 10 to 20, in fresh sandboxes, and score 1.0 every time. It also has to run its plausible-wrong and lazy inputs and score 0.0 every time. Any flip fails the merge.\n\nThen I add environment-level checks: the same image digest and the same start-state hash across runs, and a scan for network calls during grading, since a verifier that fetches anything is a flake in waiting.\n\nFor tasks that pass the gate but still show high variance in production, I track per-task outcome variance. A task whose oracle never flips but whose agent results are noisy may simply be hard; one whose result depends on queue position or concurrency is a harness problem, which I find by comparing the same task at different concurrency levels.\n\nI keep every flake that I find as a permanent regression test, because the classes repeat: ordering, clocks, ports, temp paths, race conditions between background processes and the verifier.",
          keyPoints: [
            'Repeated oracle runs in fresh sandboxes as a CI gate',
            'Plausible-wrong and lazy inputs must consistently score 0',
            'Checks image digest and start-state hash stability',
            'Flags network use during grading',
            'Compares variance across concurrency to detect harness effects',
            'Keeps each found flake as a regression test',
          ],
        },
      ],
      takeaway:
        'You cannot make the model deterministic, but you can make everything else deterministic and prove it by replaying the same commands from the same snapshot and comparing state and reward.',
    },

    // ───────────────────────── 7. Resource limits, PID 1, OOM, zombies ─────────────────────────
    {
      id: 'sbx-limits-pid1',
      title: 'Resource limits, PID 1, OOM and zombies',
      level: 'core',
      setup:
        'Rollouts are failing in odd ways: some hang forever, some leave dead processes, some end with exit code 137. The interviewer starts with the fundamentals of process management in a sandbox.',
      steps: [
        {
          id: 'sbx-limits-pid1-1',
          kind: 'open',
          interviewer:
            'What limits do you set per rollout, and why should the agent not be PID 1 in the container?',
          modelAnswer:
            "Per rollout I set CPU, memory, disk, process count and wall-clock time. On Kubernetes I set requests equal to limits for CPU and memory, which gives the pod Guaranteed QoS: with requests below limits, a trial's speed depends on what else landed on the node, and you get variable latency and node-level memory evictions. Disk gets a cap too, including ephemeral storage, because logs and artifacts written inside the sandbox fill it. A pids limit stops fork bombs. Wall-clock timeouts are enforced by the runner outside the sandbox, not by the agent.\n\nThe agent should not be PID 1 for three reasons. PID 1 has special signal semantics: it gets no default signal handlers, so a SIGTERM it does not explicitly handle is ignored. PID 1 is also responsible for reaping orphaned children, and most agent code does not do that, so exited children pile up as zombies and eventually exhaust the pids limit. And if PID 1 exits the container is gone, taking any trajectory data with it.\n\nSo I run a tiny init, tini or Docker's `--init`, as PID 1. It forwards signals and reaps zombies, and the agent is a normal child. I also cap output size, because a runaway process printing forever fills disk and memory in the log pipeline.",
          keyPoints: [
            'CPU and memory limits, not just requests; disk, pids and wall-clock too',
            'Timeouts enforced by the runner, not the agent',
            'PID 1 has special signal semantics and must reap orphans',
            'Use a tiny init such as tini or docker --init',
            'Cap output size to stop runaway logs',
            'Ship logs out of the sandbox instead of filling its disk',
          ],
          code: {
            lang: 'yaml',
            caption: 'Kubernetes: explicit limits including ephemeral storage, and a hard deadline.',
            source:
              'spec:\n  activeDeadlineSeconds: 1800\n  template:\n    spec:\n      restartPolicy: Never\n      containers:\n        - name: agent\n          resources:\n            requests: { cpu: "2", memory: 4Gi, ephemeral-storage: 2Gi }\n            limits:   { cpu: "2", memory: 4Gi, ephemeral-storage: 4Gi }',
          },
        },
        {
          id: 'sbx-limits-pid1-2',
          kind: 'oneword',
          bridge: 'Good. Name the dead-process problem precisely.',
          interviewer:
            'What do you call a process that has exited but still occupies a process-table entry because its parent has not collected its exit status?',
          accepted: ['zombie', 'zombie process', 'defunct'],
          explanation:
            'A zombie (shown as defunct in ps) has terminated but its parent has not called wait on it. A sandbox whose PID 1 never reaps children accumulates them until the pids limit is hit. A small init such as tini reaps them automatically.',
        },
        {
          id: 'sbx-limits-pid1-3',
          kind: 'oneword',
          bridge: 'And the other symptom you mentioned from the logs.',
          interviewer:
            'A container is killed by the kernel OOM killer. What numeric exit code does the runtime typically report, which is 128 plus the signal number for SIGKILL?',
          accepted: ['137', 'exit 137', 'exit code 137'],
          explanation:
            'SIGKILL is signal 9, and shells and runtimes report death by signal as 128 plus the signal number, so 128 + 9 = 137. Kubernetes also records the reason OOMKilled on the container status. Exit 137 can come from other SIGKILLs too, so confirm with the reason and the memory metrics.',
        },
        {
          id: 'sbx-limits-pid1-4',
          kind: 'code-fill',
          bridge: 'Now put it into one command.',
          interviewer:
            'Complete the launcher: run a minimal init as PID 1 and cap memory at 4 GiB.',
          lang: 'bash',
          template:
            'docker run --rm ___ \\\n  --memory ___ --cpus 2 --pids-limit 256 \\\n  my-task@sha256:$DIGEST',
          blanks: [['--init'], ['4g', '4G', '4096m', '4GiB']],
          explanation:
            '--init runs a small init process (tini) as PID 1 to forward signals and reap zombies, and --memory sets the cgroup memory limit past which the OOM killer fires. Setting --memory-swap equal to --memory also prevents swap from hiding memory pressure.',
        },
      ],
      takeaway:
        'Every rollout gets explicit CPU, memory, disk, pids and time limits, an init as PID 1, and a runner-owned timeout, so stuck, zombie and runaway cases end as clean, labelled failures.',
    },

    // ───────────────────────── 8. Debug: exit 137 ─────────────────────────
    {
      id: 'sbx-debug-oom',
      title: 'Debug: a task with a 0% pass rate and exit 137',
      level: 'deep',
      setup:
        'A task in your benchmark shows a 0% pass rate across four models. A colleague wants to retire it as too hard. You are asked to look at the trial records first.',
      steps: [
        {
          id: 'sbx-debug-oom-1',
          kind: 'open',
          interviewer:
            'Here is what you see: every trajectory ends the same way. The last command is the test run, the output is just "Killed", and the pod status shows the evidence below. What is your first move, and how do you narrow down to a root cause?',
          modelAnswer:
            "My first move is to not trust the 0% as a measure of difficulty. Four different models all dying on the same command is a signature of the environment, not of the models.\n\nThe pod status says OOMKilled, exit code 137, with a 2 GiB limit. So the kernel killed the test process for exceeding memory. The question is whose memory. I would run the oracle solution in the same sandbox spec: by the three-test rule it must score 1.0, and if it also gets killed, the task is unsolvable as configured. Then I measure peak memory of the oracle run, with `/usr/bin/time -v` or the cgroup's `memory.peak`, to see the real need. If the test suite needs about 3 GiB, the limit is wrong for the task.\n\nThen the fix: raise the memory limit for this task with a headroom margin, or reduce what the tests load, whichever is the intended design. I re-run the oracle several times, then a pilot of real trials.\n\nPrevention: classify OOM and timeouts as infrastructure outcomes with their own label, not as a task failure of 0. And add an oracle run with the production resource spec to CI, so a mismatched limit fails the merge, not a quarter of benchmark runs.",
          keyPoints: [
            'Same death across models points at the environment, not task difficulty',
            'Reads OOMKilled and exit 137 against the memory limit',
            'Runs the oracle under the same spec; it must pass',
            'Measures peak memory to size the limit',
            'Labels OOM and timeout as infra outcomes, not as 0 score',
            'Adds oracle-under-production-limits to CI',
          ],
          code: {
            lang: 'text',
            caption: 'Evidence from the trial record.',
            source:
              'agent log (last lines):\n  $ python -m pytest -q\n  Killed\n\nkubectl describe pod trial-0187 (excerpt):\n  Last State:   Terminated\n    Reason:     OOMKilled\n    Exit Code:  137\n  Limits:\n    memory:  2Gi',
          },
        },
        {
          id: 'sbx-debug-oom-2',
          kind: 'mcq',
          bridge: 'The oracle also dies. So what do you do about the 400 past trials already recorded as failures?',
          interviewer:
            'The past trials all scored 0 because of the memory limit. How should they be treated in the results table?',
          options: [
            {
              text: 'Keep them as 0, since the agent did fail to pass',
              why: 'The agent never had a chance to be graded; the environment killed the verifier. Counting that as 0 measures your infrastructure, not the model.',
            },
            {
              text: 'Re-label them as infrastructure errors, exclude them from the pass rate, and re-run the task under the corrected spec',
              why: 'This keeps the number meaningful. With stored trajectories you can re-grade or re-run cheaply, and the original records stay for audit.',
            },
            {
              text: 'Delete the records so they do not confuse anyone',
              why: 'Deleting loses history and audit trail. Mislabelled data should be re-classified with the reason, not erased.',
            },
            {
              text: 'Multiply the pass rate by a correction factor',
              why: 'There is no principled correction factor for trials that were never validly graded.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'sbx-debug-oom-3',
          kind: 'open',
          bridge: 'Agreed. Now a harder variant. The same limit exists, but the OOM killer picks a child process instead.',
          interviewer:
            'In another task the container is not restarted, the agent keeps running, and the test run just says "Killed". Why does this look different, and what do you add to the harness so it is visible?',
          modelAnswer:
            "The kernel OOM killer works inside the cgroup: when the cgroup hits its memory limit it picks a victim process by its own scoring, usually the one using the most memory. If that is a child, like the test runner, PID 1 and the agent can survive and the container shows no restart. Whether the container status says OOMKilled then depends on your runtime and cgroup settings (newer Kubernetes on cgroup v2 can be configured to kill the whole container), so check your version rather than relying on the status. The agent just sees its command die with signal 9.\n\nThat is dangerous because it looks like a normal task failure, for example a failing test. The fix is observability, and it does not depend on the status. I read the cgroup's `memory.events` file for `oom_kill` counts at the end of every trial and store it in the trial record. On Kubernetes I also watch node-level events and the kubelet's OOM reports. I record peak memory per trial as well, so I can see trials that were near the limit but not killed.\n\nThen a rule in the failure classifier: if `oom_kill` is greater than zero, the trial is labelled an OOM outcome, regardless of the agent's exit code, and it is excluded from the model-quality pass rate or at least reported separately. Otherwise memory pressure shows up as an agent weakness.",
          keyPoints: [
            'OOM killer picks a victim within the cgroup, which may be a child process',
            'Container may show no restart and no OOMKilled status',
            'Reads cgroup memory.events oom_kill at the end of each trial',
            'Records peak memory per trial',
            'Classifies trials with oom_kill > 0 as an infra outcome',
          ],
          code: {
            lang: 'bash',
            caption: 'End-of-trial check (cgroup v2 path inside the sandbox).',
            source:
              'oom=$(awk \'/^oom_kill /{print $2}\' /sys/fs/cgroup/memory.events)\npeak=$(cat /sys/fs/cgroup/memory.peak 2>/dev/null || echo unknown)\necho "{\\"oom_kill\\": $oom, \\"mem_peak_bytes\\": \\"$peak\\"}" > /logs/verifier/resources.json',
          },
        },
      ],
      takeaway:
        'A uniform failure across models is an environment signal. Confirm with the oracle, measure real resource need, label infrastructure outcomes separately, and record cgroup OOM counts so a killed child cannot masquerade as a model failure.',
    },

    // ───────────────────────── 9. Orchestration ─────────────────────────
    {
      id: 'sbx-orchestration',
      title: 'Runner design: queues, retries and idempotent trials',
      level: 'core',
      setup:
        'You are asked to design the runner behind 1,000 rollouts a night. The interviewer wants the design to survive a killed worker, a cancelled run and a duplicate message.',
      steps: [
        {
          id: 'sbx-orchestration-1',
          kind: 'open',
          interviewer:
            'Design the orchestration layer for rollouts: queueing, concurrency caps, retries, and what happens when the runner itself dies halfway through.',
          modelAnswer:
            "I would give the runner five jobs. Concurrency with per-trial isolation. Retries that are safe because trial IDs are idempotent. Resumability, so a killed run continues instead of restarting. A budget cap that stops the run rather than the invoice. And one record per trial, with the trajectory stored outside the sandbox.\n\nMechanically: a queue of trial specs, each with a deterministic ID such as a hash of run ID, task ID and trial index. Workers pull a spec, claim it, create a sandbox under a global concurrency cap, run it, write trajectory to object storage and a row to Postgres, then ack. Queues like SQS are at-least-once, so duplicate delivery is expected, and the write is an upsert on the trial ID. A killed worker's message reappears after the visibility timeout and another worker picks it up.\n\nI retry only infrastructure faults: sandbox creation failure, node loss, provider 5xx. A genuine agent failure is a result, not a retry. Retries use backoff with jitter and a ceiling.\n\nResume is then free: on restart, the runner enqueues only trial IDs without a final row. I would also store generation and grading separately, so a lost grading pod costs seconds rather than a two-hour trajectory.",
          keyPoints: [
            'Deterministic idempotent trial IDs',
            'Queue with at-least-once delivery and upsert on write',
            'Global concurrency cap and creation pacing',
            'Retries only for infrastructure faults, with backoff and jitter',
            'Resume by enqueueing trial IDs that have no final row',
            'Separate generation from grading; trajectory stored outside the sandbox',
            'Budget cap that stops the run',
          ],
          code: {
            lang: 'python',
            caption: 'Deterministic trial IDs make retries and resume safe.',
            source:
              'import hashlib\n\ndef trial_id(run_id: str, task_id: str, trial_index: int) -> str:\n    key = f"{run_id}:{task_id}:{trial_index}".encode()\n    return hashlib.sha256(key).hexdigest()[:20]',
          },
        },
        {
          id: 'sbx-orchestration-2',
          kind: 'code-bug',
          bridge: 'That is the shape. Here is a retry loop from a home-grown runner. The totals look too high after a bad night.',
          interviewer: 'Which line breaks idempotency?',
          code: {
            lang: 'python',
            source:
              'import uuid\n\nasync def run_with_retries(spec, max_attempts=3):\n    for attempt in range(max_attempts):\n        trial_id = str(uuid.uuid4())\n        try:\n            result = await run_trial(trial_id, spec)\n            await store.upsert(trial_id, result)\n            return result\n        except InfraError:\n            await asyncio.sleep(2 ** attempt)',
          },
          bugLines: [5],
          explanation:
            'A fresh uuid4 per attempt means every retry is a new trial as far as the store is concerned. A trial that finished but whose ack was lost gets executed again and counted twice, and a resume cannot tell what already ran. Derive the ID from run, task and trial index once, outside the loop, and keep the attempt number as a separate field.',
          fixedSource:
            'import uuid\n\nasync def run_with_retries(spec, max_attempts=3):\n    trial_id = trial_id_for(spec.run_id, spec.task_id, spec.index)\n    for attempt in range(max_attempts):\n        try:\n            result = await run_trial(trial_id, spec)\n            await store.upsert(trial_id, result)\n            return result\n        except InfraError:\n            await asyncio.sleep(2 ** attempt)',
        },
        {
          id: 'sbx-orchestration-3',
          kind: 'mcq',
          bridge: 'Fixed. Now which failures does the retry loop catch?',
          interviewer:
            'Which of these outcomes should the runner automatically retry?',
          options: [
            {
              text: 'The agent ran to completion and the verifier returned reward 0',
              why: 'That is a valid result. Retrying until it passes inflates the pass rate and turns the benchmark into pass-at-many with hidden k.',
            },
            {
              text: 'The sandbox provider returned a 5xx while creating the sandbox, or the node was lost mid-trial',
              why: 'These are infrastructure faults unrelated to the model. A retry in a fresh sandbox with the same trial ID is safe and keeps the sample count intact.',
            },
            {
              text: 'The agent hit the 30-minute task timeout',
              why: 'A timeout caused by the agent is normally a legitimate outcome of the trial. Retrying hides slow or looping behaviour. Only timeouts attributable to infrastructure, such as the sandbox never becoming ready, should be retried.',
            },
            {
              text: 'The verifier detected that the agent modified protected files',
              why: 'That is a detected integrity violation and should be recorded as such, not retried away.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'sbx-orchestration-4',
          kind: 'code-fill',
          bridge: 'Good. Finally the write side: a duplicate message must be a no-op.',
          interviewer: 'Fill in the Postgres upsert so inserting a trial that already has a row does nothing.',
          lang: 'sql',
          template:
            'INSERT INTO trials (trial_id, run_id, task_id, reward, image_digest)\nVALUES ($1, $2, $3, $4, $5)\nON CONFLICT (___) DO ___;',
          blanks: [['trial_id'], ['NOTHING', 'nothing']],
          explanation:
            'With trial_id as the primary key, ON CONFLICT (trial_id) DO NOTHING makes a duplicate delivery harmless. If a later attempt should replace an earlier infrastructure-failed row, use DO UPDATE guarded by the row status instead of overwriting a finished result.',
        },
      ],
      takeaway:
        'Deterministic trial IDs plus an at-least-once queue plus upserts give you safe retries and free resume. Retry infrastructure faults, never inconvenient scores.',
    },

    // ───────────────────────── 10. Preemption, warm pools, spot ─────────────────────────
    {
      id: 'sbx-preemption',
      title: 'Spot capacity, preemption and the 50-rollout service',
      level: 'deep',
      setup:
        'The interviewer asks you to build a small environment-execution service on AWS: an API takes a task and agent config, launches an isolated container, enforces limits, runs the verifier, stores the trajectory and reward, and supports 50 parallel rollouts.',
      steps: [
        {
          id: 'sbx-preemption-1',
          kind: 'open',
          interviewer:
            'Sketch the architecture on AWS, say how you would use spot capacity, and what happens to a trial when its node is reclaimed.',
          modelAnswer:
            "The API writes a run and trial specs to Postgres and enqueues them. Workers launch each trial as a Kubernetes Job on EKS, or an ECS task, using a digest-pinned image from ECR. Trajectories and artifacts go to S3, results and cost rows go to Postgres, and Terraform owns all of it, with GitHub Actions validating tasks on every change. For 50 parallel rollouts I would start with Jobs on a dedicated node group tainted for sandboxes, so nothing else lands there.\n\nSpot cuts compute cost, but the node can be reclaimed on short notice; EC2 gives a two-minute warning. Rollouts are mostly waiting on model calls, so lost compute is cheap, but a lost two-hour trajectory is not. So I design for it: trials are idempotent, the runner treats node loss as an infrastructure fault and requeues the same trial ID, and the agent loop checkpoints state at turn boundaries if the task allows resuming. Where it does not, I accept restarting from turn zero.\n\nI would handle the termination notice by letting the pod drain and flush its log buffer within the grace period, and ensure preemption does not count against a Job's failure budget. I would keep the control plane and Postgres on on-demand capacity.",
          keyPoints: [
            'API, queue, workers, Jobs or ECS tasks, ECR, S3 trajectories, Postgres results',
            'Dedicated tainted node group for sandboxes',
            'Spot saves cost but nodes can be reclaimed on short notice',
            'Preemption is an infra fault: requeue the same idempotent trial ID',
            'Checkpoint at turn boundaries where possible',
            'Control plane and database on on-demand capacity',
          ],
        },
        {
          id: 'sbx-preemption-2',
          kind: 'code-fill',
          bridge: 'Let me see the node group in Terraform.',
          interviewer: 'Fill in the capacity type that uses spot, and the taint effect that keeps ordinary pods off these nodes.',
          lang: 'hcl',
          template:
            'resource "aws_eks_node_group" "sandboxes" {\n  cluster_name    = aws_eks_cluster.main.name\n  node_group_name = "sandboxes"\n  node_role_arn   = aws_iam_role.node.arn\n  subnet_ids      = var.private_subnet_ids\n  capacity_type   = "___"\n  instance_types  = ["m6i.xlarge", "m5.xlarge"]\n\n  scaling_config {\n    desired_size = 0\n    min_size     = 0\n    max_size     = 50\n  }\n\n  taint {\n    key    = "role"\n    value  = "sandbox"\n    effect = "___"\n  }\n}',
          blanks: [['SPOT', 'spot'], ['NO_SCHEDULE', 'NoSchedule']],
          explanation:
            'capacity_type = "SPOT" requests spot instances, and listing several instance types widens the pool the scheduler can draw from, which reduces interruptions. The NO_SCHEDULE taint (NoSchedule in Kubernetes terms) keeps pods without a matching toleration off the nodes, so only sandbox Jobs land there.',
        },
        {
          id: 'sbx-preemption-3',
          kind: 'oneword',
          bridge: 'Good. One word for the property that makes requeueing after preemption safe.',
          interviewer:
            'What property of a trial operation means running it twice has the same effect as running it once, so retries cannot double count?',
          accepted: ['idempotent', 'idempotency', 'idempotence'],
          explanation:
            'Idempotent trial IDs let the store treat a repeated write as the same trial. Without this property, spot interruptions, visibility-timeout redelivery and runner restarts would double count results or skip trials.',
        },
      ],
      takeaway:
        'Spot is a cost lever only if trials are idempotent and node loss is classified as infrastructure. Taint the node group, requeue the same trial ID, and keep control-plane state on stable capacity.',
    },

    // ───────────────────────── 11. What breaks at a thousand ─────────────────────────
    {
      id: 'sbx-thousand',
      title: 'What breaks at a thousand concurrent sandboxes',
      level: 'deep',
      setup:
        'Your runner works at 10 and at 100. The interviewer asks what changes when you ask for 1,000 at once, and then shows you a failing run.',
      steps: [
        {
          id: 'sbx-thousand-1',
          kind: 'open',
          interviewer:
            'List what breaks when you go from 100 to 1,000 concurrent sandboxes and give the fix for each.',
          modelAnswer:
            "At a thousand it stops being a script and becomes a distributed system, and every failure mode is live at once. The usual list:\n\nSlow starts and registry timeouts, because every sandbox pulls the image. Fix: snapshot or prewarm, and mirror the registry. 429s from dataset hosts, because every pod downloads the benchmark. Fix: bake the data into the image. Orphans and a surprise bill, because the client owned cleanup and died. Fix: TTL plus a service-side reaper. Disk full, because logs and artifacts were written inside the sandbox. Fix: ship them out and set an explicit storage limit. Variable latency, because of noisy neighbours on oversubscribed nodes. Fix: set `cpus` and `memory_mb` explicitly, with requests equal to limits. Half the run lost at hour three, because there was no resume path. Fix: idempotent trial IDs and generation stored apart from grading.\n\nI would add pacing. Creation requests should be rate-limited and readiness checked, as the Sandman paper describes, because a burst of 10,000 creates will overload the control plane.\n\nThe common thread: these are scheduling and platform problems, not model problems. I would load-test at 2x my target before the real run.",
          keyPoints: [
            'Image pulls: snapshot or prewarm, mirror the registry',
            'Dataset 429s: bake data into the image',
            'Orphans: TTL plus a service-side reaper',
            'Disk full: ship logs out, set storage limits',
            'Variable latency: explicit CPU and memory limits',
            'No resume: idempotent IDs, generation and grading stored separately',
            'Paced creation with readiness checks; load test at 2x target',
          ],
        },
        {
          id: 'sbx-thousand-2',
          kind: 'mcq',
          bridge: 'Good list. Now the arithmetic that makes people underestimate it.',
          interviewer:
            'A thousand rollouts, each averaging 40 turns at 20 seconds a turn. Ignoring queueing and startup, roughly how long does the whole batch take at 100 concurrent sandboxes?',
          options: [
            {
              text: 'About 22 minutes',
              why: 'Too short by a factor of six. Total agent time is 1,000 x 800 s = 800,000 s, and 100 slots cannot finish that in 22 minutes.',
            },
            {
              text: 'About 2.2 hours',
              why: 'Each rollout is 40 x 20 = 800 s. A thousand rollouts is 800,000 s of agent time. Divided across 100 slots that is 8,000 s, about 2.2 hours.',
            },
            {
              text: 'About 22 hours',
              why: 'That would be 10x too long. It would be the result at roughly 10 concurrent sandboxes, not 100.',
            },
            {
              text: 'About 13 minutes',
              why: '13 minutes is one rollout (800 s) running alone, which is also the whole batch only at 1,000 concurrent sandboxes. At 100 concurrent it takes ten rounds of 800 s.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'sbx-thousand-3',
          kind: 'code-bug',
          bridge: 'That is why people push concurrency up. Here is the worker body after someone pushed it to 1,000.',
          interviewer: 'The bill has orphaned sandboxes after every timeout. Which line is the problem?',
          code: {
            lang: 'python',
            source:
              'sem = asyncio.Semaphore(1000)\n\nasync def run_trial(spec):\n    async with sem:\n        sb = await provider.create(image=spec.image_digest, ttl_s=3600)\n        result = await sb.exec(spec.cmd, timeout=spec.timeout_s)\n        await sb.destroy()\n        return result',
          },
          bugLines: [7],
          explanation:
            'If exec raises (timeout, connection drop, cancellation), destroy never runs and the sandbox lives on until its TTL, if there is one. Put destroy in a finally block, shield it from cancellation, and keep the service-side reaper as the backstop. A cancelled run that leaves a sandbox alive is not a leak, it is a bill.',
          fixedSource:
            'sem = asyncio.Semaphore(1000)\n\nasync def run_trial(spec):\n    async with sem:\n        sb = await provider.create(image=spec.image_digest, ttl_s=3600)\n        try:\n            return await sb.exec(spec.cmd, timeout=spec.timeout_s)\n        finally:\n            await asyncio.shield(sb.destroy())',
        },
        {
          id: 'sbx-thousand-4',
          kind: 'open',
          bridge: 'Now a real symptom set from a bad run at scale.',
          interviewer:
            'Debug: at 1,000 concurrent, 30% of trials are stuck in Pending or ErrImagePull, the dataset host returns 429, and p99 command latency tripled. Here is the evidence. What do you check first and what do you change?',
          modelAnswer:
            "These look like three problems with one shape: every sandbox does the same expensive thing at the same instant.\n\nFirst, the image pulls. Pending pods with ErrImagePull or registry throttling mean 1,000 nodes or pods pull the same image at once. I check the registry's rate limits and the pull durations in the events. The fix is prewarming: a snapshot or pre-pulled image on the nodes, a pull-through cache or mirrored registry in the same region, and a smaller image.\n\nSecond, 429s from the dataset host: every pod downloads the benchmark at start-up. I would bake the data into the image so the sandbox needs no download at all.\n\nThird, the latency. If requests sit well below what the pods actually use, nodes are oversubscribed and neighbours contend for CPU. I check node CPU saturation and per-container throttling, then set cpus and memory_mb explicitly with requests equal to limits, and cap pods per node.\n\nI would not just retry harder: more retries add load to the same bottleneck. I would pace creation, ramp from 100 to 1,000 in steps while watching the three metrics, and make Pending and pull time part of the dashboard so it never surprises me again.",
          keyPoints: [
            'Recognises the shared cause: every sandbox repeats the same expensive step at once',
            'Prewarm or snapshot and mirror the registry for image pulls',
            'Bake the dataset into the image to avoid 429s',
            'Sets explicit CPU and memory limits, not just requests',
            'Paces creation and ramps up in steps instead of retrying harder',
            'Adds pull time and pending count to dashboards',
          ],
          code: {
            lang: 'text',
            caption: 'Evidence from the run.',
            source:
              'kubectl get pods -l run=nightly | awk "{print \\$3}" | sort | uniq -c\n   612 Running\n   241 ContainerCreating\n   147 ImagePullBackOff\n\nEvents: Failed to pull image: toomanyrequests: rate limit exceeded\nagent log: GET https://datasets.example.org/bench.tar.gz -> 429 Too Many Requests\ntrial p99 exec latency: 0.4 s (at 100 concurrent) -> 1.3 s (at 1000)',
          },
        },
      ],
      takeaway:
        'At 1,000 concurrent, every per-sandbox startup cost becomes a thundering herd. Bake, snapshot, mirror, pace creation, set explicit limits, and make cleanup the service\'s job.',
    },

    // ───────────────────────── 12. Orphans and the surprise bill ─────────────────────────
    {
      id: 'sbx-orphans',
      title: 'Debug: the Monday surprise bill and the TTL reaper',
      level: 'core',
      setup:
        'Finance asks why compute spend ran flat all weekend. An engineer ran an evaluation on Friday, hit Ctrl-C when the laptop lid closed, and went home.',
      steps: [
        {
          id: 'sbx-orphans-1',
          kind: 'open',
          interviewer:
            'Here is the cluster state on Monday morning. What happened, what do you do right now, and what design prevents it from ever happening again?',
          modelAnswer:
            "What happened: the client created the sandboxes and owned their cleanup, and the client died. Four hundred sandboxes are about 60 hours old, so they have been billing since Friday. A cancelled run that leaves a sandbox alive is not a leak, it is a bill.\n\nRight now I identify them by label and age rather than by guessing, check that none belongs to a live run, dump their logs and any trajectory buffer if I want the data, and delete them. Then I count the cost from the age and the per-second rate so the postmortem has a number.\n\nPrevention is a design change, not a reminder. First, every sandbox gets a TTL, set at creation, shorter than the longest legitimate trial, plus a label with the run ID and an expiry timestamp. Second, a service-side reaper, a scheduled job independent of any client, deletes anything past its expiry or whose run has ended. Third, the caller never owns cleanup; Sandman, as reported, leaves no sandboxes at client exit because cleanup belongs to the service. Fourth, a budget cap that stops the run, an alert on sandbox count and oldest sandbox age, and idle-time auto-stop in the provider where available.",
          keyPoints: [
            'Root cause: the client owned cleanup and died',
            'Finds orphans by label and age, checks no live run owns them, then removes',
            'TTL set at creation on every sandbox',
            'Independent service-side reaper keyed on expiry and run status',
            'Cleanup responsibility belongs to the service, not the caller',
            'Alerts on oldest sandbox age and total sandbox count; budget cap',
          ],
          code: {
            lang: 'text',
            caption: 'Monday morning.',
            source:
              '$ kubectl get jobs -l app=rollout --no-headers | wc -l\n412\n$ kubectl get jobs -l app=rollout -o json | jq -r ".items[] | [.metadata.name, .metadata.creationTimestamp] | @tsv" | sort -k2 | head -3\ntrial-0007   2026-12-11T17:02:11Z\ntrial-0008   2026-12-11T17:02:11Z\ntrial-0009   2026-12-11T17:02:12Z\n(run controller process: not running)',
          },
        },
        {
          id: 'sbx-orphans-2',
          kind: 'code-bug',
          bridge: 'Here is the reaper a teammate wrote over the weekend for the Docker host. On its first run it killed a live trial and left stray files in the working directory.',
          interviewer: 'Which line is wrong?',
          code: {
            lang: 'bash',
            source:
              '#!/usr/bin/env bash\nset -u\nnow=$(date +%s)\nfor id in $(docker ps -q --filter label=rollout=1); do\n  expires=$(docker inspect -f \'{{ index .Config.Labels "expires" }}\' "$id")\n  if [ "$expires" > "$now" ]; then\n    docker rm -f "$id"\n  fi\ndone',
          },
          bugLines: [6],
          explanation:
            'Inside single brackets, > is a shell redirection, not a comparison: the shell creates a file named after $now and runs `[ "$expires" ]`, which is true whenever the label is non-empty. So every labelled container is removed, live trials included, regardless of timestamps. The intended direction would also be backwards, since you want to remove containers whose expiry is in the past. Use a numeric comparison: [ "$now" -gt "$expires" ].',
          fixedSource:
            '#!/usr/bin/env bash\nset -u\nnow=$(date +%s)\nfor id in $(docker ps -q --filter label=rollout=1); do\n  expires=$(docker inspect -f \'{{ index .Config.Labels "expires" }}\' "$id")\n  if [ "$now" -gt "$expires" ]; then\n    docker rm -f "$id"\n  fi\ndone',
        },
        {
          id: 'sbx-orphans-3',
          kind: 'code-fill',
          bridge: 'Good. On Kubernetes you get part of this for free. Show me the two Job fields.',
          interviewer:
            'Fill in the first field to delete a finished Job and its pods 10 minutes after it ends, and the second to kill any Job that runs longer than 30 minutes.',
          lang: 'yaml',
          template:
            'apiVersion: batch/v1\nkind: Job\nmetadata:\n  name: trial-0042\nspec:\n  ___: 600\n  ___: 1800\n  backoffLimit: 0\n  template:\n    spec:\n      restartPolicy: Never',
          blanks: [['ttlSecondsAfterFinished'], ['activeDeadlineSeconds']],
          explanation:
            'ttlSecondsAfterFinished is handled by the TTL-after-finished controller and cleans up completed or failed Jobs. activeDeadlineSeconds bounds how long the Job may run before the system terminates its pods. Together they cover finished and stuck Jobs, but neither helps if the Job object itself was never created or sits in another namespace, so the reaper still audits by label.',
        },
      ],
      takeaway:
        'Cleanup belongs to the service: TTL at creation, an independent reaper keyed on labels and expiry, deadlines on every Job, and alerts on the oldest sandbox. Never leave it to the client that may die.',
    },

    // ───────────────────────── 13. Cost ─────────────────────────
    {
      id: 'sbx-cost',
      title: 'Where the bill goes',
      level: 'core',
      setup:
        'A planning meeting needs an answer to "what does a thousand rollouts cost" and "how many tasks can we afford to maintain". The interviewer wants numbers you can defend.',
      steps: [
        {
          id: 'sbx-cost-1',
          kind: 'open',
          interviewer:
            'Write the cost model per trial and tell me where the money actually goes for a typical agentic rollout. What would you change first?',
          modelAnswer:
            "Four terms, written down per trial rather than estimated at the end: input tokens times input price, plus output tokens times output price, plus sandbox seconds times the CPU and memory rates, plus storage and egress.\n\nThe guide's worked example, which depends on a model at $3 per million input and $15 per million output tokens and on Modal's published December 2026 sandbox rates, is a typical 40-turn rollout with 320k input and 20k output tokens. Tokens come to $1.26. The guide's two-cent sandbox figure uses Modal's Functions rates; Modal's pricing page lists Sandboxes at 3x that (about $0.0000394 per core-second and $0.0000067 per GiB-second when I checked), so a two-core, four-gigabyte sandbox for ten minutes is closer to six cents, roughly $1.32 a trial. At a thousand rollouts that is about $1,300, with about 95% of it tokens. So sandboxes are not the bill. I would still verify against my own provider's pricing.\n\nThat changes what I optimise. The cheapest lever is fewer, better turns: a tighter instruction, smaller tool output, and prompt caching on the system prompt, because they cut the dominant term. Second, grade separately from generation, so a re-grade of 1,000 stored patches costs CPU seconds instead of 1,000 fresh trajectories. Third, record cost per trial, so I can say a task costs 40 cents and a team can decide how many tasks it can afford.",
          keyPoints: [
            'Four terms: input tokens, output tokens, sandbox CPU and memory seconds, storage and egress',
            'Worked typical rollout is dominated by tokens (about 95% with Sandbox rates)',
            'Optimise turns, tool output size and prompt caching first',
            'Separate grading so re-grading is cheap',
            'Per-trial cost accounting supports planning decisions',
            'Treats provider prices as inputs to verify',
          ],
          code: {
            lang: 'python',
            caption: 'Per-trial cost, using Modal Sandbox list rates seen in December 2026 (3x the Functions rates; plug in your own).',
            source:
              'def trial_cost(in_tok, out_tok, seconds, cpus, gib,\n               p_in=3 / 1e6, p_out=15 / 1e6,\n               cpu_rate=0.00003942, mem_rate=0.00000667):\n    tokens = in_tok * p_in + out_tok * p_out\n    sandbox = seconds * (cpu_rate * cpus + mem_rate * gib)\n    return tokens + sandbox\n\n# typical: 320k in, 20k out, 10 minutes, 2 cores, 4 GiB -> about 1.32\nprint(round(trial_cost(320_000, 20_000, 600, 2, 4), 2))',
          },
        },
        {
          id: 'sbx-cost-2',
          kind: 'mcq',
          bridge: 'Check my arithmetic on the heavy case.',
          interviewer:
            'A "thorough" variant uses 1.2M input and 80k output tokens at $3 and $15 per million, plus about $0.25 of sandbox time. What is the cost per rollout, and what share is sandbox?',
          options: [
            {
              text: 'About $5.05; sandbox is about 5%',
              why: 'Input is 1.2 x $3 = $3.60 and output is 0.08 x $15 = $1.20, so tokens are $4.80. Adding $0.25 gives $5.05, and 0.25 / 5.05 is about 5%.',
            },
            {
              text: 'About $4.80; sandbox is about 25%',
              why: '$4.80 is the token cost alone. Including sandbox the total is $5.05, and the sandbox share is roughly 5%, not 25%.',
            },
            {
              text: 'About $0.25; sandbox is essentially all of it',
              why: 'That reverses the cost structure. Tokens are the dominant term in this example.',
            },
            {
              text: 'About $12; sandbox is about 2%',
              why: 'This misplaces the decimal on the token price. At $3 per million, 1.2M input tokens cost $3.60, not $12.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'sbx-cost-3',
          kind: 'open',
          bridge: 'So if sandboxes are not the bill, does sandbox efficiency not matter?',
          interviewer:
            'Argue the other side. When does sandbox cost or sandbox time stop being negligible?',
          modelAnswer:
            "It matters in several cases, just not in the average token-heavy agent rollout.\n\nFirst, wall clock. Sandbox time is cheap, but it is also the time you wait. A thousand 40-turn rollouts at 20 seconds a turn is about 222 hours of agent time in total; at 100 concurrent sandboxes that is about 2.2 hours, and each extra second of start time is multiplied across every trial.\n\nSecond, tasks that are heavy: a desktop VM, GPU work, or a 150-turn thorough case where the sandbox line goes from cents to a quarter.\n\nThird, waste. Orphaned sandboxes, sandboxes held while the agent waits, and idle warm pools have no token cost but accumulate sandbox cost with no value. That is why TTLs and reapers matter. A warm pool trades idle cost against start latency, so I size it from measured claim rates.\n\nFourth, egress, storage and volumes if trajectories and screenshots are large.\n\nSo my position: optimise tokens first, but instrument sandbox seconds per trial, because the day the share changes you want to see it, and because waste scales with the number of concurrent sandboxes, not with model price.",
          keyPoints: [
            'Sandbox time sets wall clock even when it is a small share of dollars',
            'Heavy environments (desktop, GPU, long tasks) change the ratio',
            'Orphans and idle warm pools are pure waste',
            'Size warm pools from measured claim rates',
            'Instrument sandbox seconds per trial anyway',
          ],
        },
      ],
      takeaway:
        'Write cost per trial as tokens plus sandbox seconds plus storage and egress. For typical agent rollouts tokens dominate, so cut turns first, but still meter sandbox time to catch waste and heavy environments.',
    },

    // ───────────────────────── 14. Observability ─────────────────────────
    {
      id: 'sbx-observability',
      title: 'Observability of rollouts',
      level: 'core',
      setup:
        'A stakeholder asks you to explain why a score moved by four points last week. The interviewer wants to know what you recorded so that you can answer.',
      steps: [
        {
          id: 'sbx-observability-1',
          kind: 'open',
          interviewer:
            'What do you capture for every rollout, and what metrics and manifest would you want on the dashboard so that you can debug reward hacking, grader bugs and infra regressions?',
          modelAnswer:
            "Per rollout I want the full trajectory as a stored record, not printed logs: every command and output, plus screenshots, video and state diffs for GUI tasks. Without these I cannot debug reward hacking or a grader bug, because I cannot see what the agent actually did. Trajectories go to object storage, never only inside the sandbox, and the Postgres row points at them. I ship logs out as they are produced so a killed sandbox does not take the evidence with it.\n\nThe row itself carries: trial ID, task ID, image digest, harness version, model and date, turns, tokens in and out, sandbox seconds, queue wait and start latency, reward, and a status that separates pass, fail, timeout, OOM and infrastructure error. That classification is crucial; lumping infra errors in with zeros makes the model look worse.\n\nFor the run as a whole, a manifest: task repository git SHA, image digest per task, harness version, model, seeds, trials per task, concurrency, retry policy, total cost, date. Dashboard metrics: pass rate with an interval, cost per rollout, failure categories, queue depth, active sandboxes against the cap, p50 and p99 sandbox start, oldest sandbox age, and pull time.\n\nWith that, the four-point move is traceable to the model, to a task edit, or to my own infrastructure.",
          keyPoints: [
            'Full trajectories, command logs, screenshots, video and state diffs stored outside the sandbox',
            'Per-trial row with image digest, harness version, tokens, sandbox seconds, latency',
            'Status taxonomy separating pass, fail, timeout, OOM and infra error',
            'Run manifest so a stranger can recompute the number',
            'Dashboard: pass rate with interval, cost per rollout, failure categories, queue and sandbox health',
          ],
          code: {
            lang: 'sql',
            caption: 'Failure categories for one run, with infrastructure kept apart from model failures.',
            source:
              "SELECT status,\n       count(*) AS trials,\n       round(100.0 * count(*) / sum(count(*)) OVER (), 1) AS pct,\n       round(avg(cost_usd)::numeric, 2) AS avg_cost\nFROM trials\nWHERE run_id = 'nightly-2026-12-11'\nGROUP BY status\nORDER BY trials DESC;",
          },
        },
        {
          id: 'sbx-observability-2',
          kind: 'mcq',
          bridge: 'Good. Here is a subtle one about comparing runs.',
          interviewer:
            'Run A used concurrency 4 and scored 41%. Run B, same model and tasks, used concurrency 100 and scored 35%. Which observation should you check before blaming the model?',
          options: [
            {
              text: 'Whether timeouts and infrastructure errors behave differently at the higher concurrency, so the gap is your own queue',
              why: 'Timeouts, rate limits and slow starts all change with concurrency. If trials in B were killed by slow starts or 429s, the difference reflects the harness, not the model. That is why concurrency belongs in the manifest.',
            },
            {
              text: 'Whether the model was upgraded by the provider mid-run',
              why: 'Possible in principle, but you recorded model ID and date, and the more likely cause is the large change you made yourself: concurrency.',
            },
            {
              text: 'Whether the pass rate is a decimal or a percentage',
              why: 'Formatting does not produce a six-point gap.',
            },
            {
              text: 'Nothing; any difference between two runs is model variance',
              why: 'Run-to-run variance exists, which is why you report intervals, but you also changed an infrastructure variable. Compare with an interval and check status counts before concluding anything.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'sbx-observability-3',
          kind: 'code-fill',
          bridge: 'Show me how you would let a stranger find which trials were hurt by infrastructure.',
          interviewer: 'Fill in the SQL that returns the share of trials per task that ended in an infrastructure status, worst first.',
          lang: 'sql',
          template:
            "SELECT task_id,\n       avg((status IN ('oom', 'infra_error', 'sandbox_timeout'))::int) AS infra_share\nFROM trials\nWHERE run_id = $1\n___ BY task_id\nORDER ___ infra_share DESC;",
          blanks: [['GROUP'], ['BY']],
          explanation:
            'Casting the boolean test to int and averaging it gives the fraction of trials per task that ended in an infrastructure status. GROUP BY task_id aggregates per task, and ORDER BY ... DESC puts the most affected tasks first. Tasks with a high share are candidates for a broken limit or image, not for model blame.',
        },
        {
          id: 'sbx-observability-4',
          kind: 'open',
          bridge: 'One more: storage. The trajectories are piling up.',
          interviewer:
            'How do you store trajectories and artifacts for thousands of rollouts so they stay debuggable but do not become an unbounded cost?',
          modelAnswer:
            "I split by access pattern. The Postgres row is small and always kept: IDs, status, reward, cost, pointers. The heavy payload goes to S3 under a predictable key such as run, task and trial ID, so I can fetch any trial directly. Large things like video and screenshots get a shorter retention, because they are most valuable in the first weeks, while the structured trajectory stays.\n\nI use lifecycle rules to move data to cheaper storage classes after a while and expire it on a schedule, and I abort incomplete multipart uploads so failed uploads do not accrue cost. I compress text trajectories. And I keep a pinned set: trials that exposed a reward hack or a grader bug are tagged and exempt from expiry, because those are the regression tests and the history worth having.\n\nOne caution: trajectories can contain secrets or sensitive data, so the bucket is private, encrypted, with access limited by role, and I scan for secret patterns before long-term retention. The expiry policy goes in Terraform so it is reviewed like any other change.",
          keyPoints: [
            'Small row in Postgres, heavy payload in S3 under predictable keys',
            'Shorter retention for bulky media, longer for structured trajectories',
            'Lifecycle rules for tiering and expiry, abort incomplete multipart uploads',
            'Pin trials that exposed exploits or grader bugs',
            'Private, encrypted buckets and secret scanning',
          ],
          code: {
            lang: 'hcl',
            caption: 'Lifecycle policy for the trajectory bucket.',
            source:
              'resource "aws_s3_bucket_lifecycle_configuration" "trajectories" {\n  bucket = aws_s3_bucket.trajectories.id\n\n  rule {\n    id     = "media-expire"\n    status = "Enabled"\n    filter { prefix = "media/" }\n    expiration { days = 30 }\n  }\n\n  rule {\n    id     = "traj-tier"\n    status = "Enabled"\n    filter { prefix = "trajectories/" }\n    transition {\n      days          = 60\n      storage_class = "STANDARD_IA"\n    }\n    abort_incomplete_multipart_upload { days_after_initiation = 7 }\n  }\n}',
          },
        },
      ],
      takeaway:
        'If it is not recorded per trial, you cannot debug it: store full trajectories outside the sandbox, keep infrastructure statuses apart from model failures, and write a manifest so every number can be traced to an environment.',
    },

    // ───────────────────────── 15. Debug: hung rollouts ─────────────────────────
    {
      id: 'sbx-debug-hang',
      title: 'Debug: rollouts that hang past their timeout',
      level: 'core',
      setup:
        'At 3am the nightly run is at 94% and has not moved for an hour. A dozen trials show "running" far beyond the 10-minute command timeout the runner is supposed to enforce.',
      steps: [
        {
          id: 'sbx-debug-hang-1',
          kind: 'open',
          interviewer:
            'You are paged. What do you check first, how do you narrow it down, and what do you do about the run while you investigate?',
          modelAnswer:
            "First I protect the run: those twelve trials are a small fraction, so I do not kill the whole thing. I list the stuck trials with their age and look at what they have in common: same task, same node, same provider, same command. Same task usually means a test that blocks on stdin or a port; same node means a sick host.\n\nThen I look inside one stuck sandbox, not at the runner logs. `ps -ef --forest` tells me whether there is a live process tree, and what it is waiting on: `cat /proc/<pid>/wchan` or `ls -l /proc/<pid>/fd` shows a read on a pipe or a socket. A typical shape is a runner that enforced the timeout on the shell but left the grandchild alive, and the grandchild still holds the output pipe, so the runner's read never returns.\n\nThe fix is to put each command in its own process group or session and kill the group on timeout, then verify the pipe actually closes. I also add a second, outer deadline at the platform level (Job activeDeadlineSeconds or the provider's TTL), because an in-process timeout is only as good as the process that enforces it. Finally the stuck trials get labelled as timeouts attributable to the harness, not scored as agent failures, and I add the hang as a regression task.",
          keyPoints: [
            'Contain first: find what the stuck trials share (task, node, provider, command)',
            'Inspect inside one sandbox: process tree, what the process is blocked on',
            'Timeout on the shell does not kill grandchildren that hold the pipe open',
            'Kill the process group, and add an outer platform-level deadline',
            'Label as a harness timeout, keep as a regression case',
          ],
          code: {
            lang: 'bash',
            caption: 'What 3am looks like inside one stuck sandbox.',
            source:
              '$ ps -ef --forest\nagent  41  1  sh -c pytest -x tests/ | tee out.log\nagent  42 41  python -m pytest -x tests/\nagent  57 42  python tests/helpers/server.py --port 8080\n$ cat /proc/41/wchan; echo\npipe_read',
          },
        },
        {
          id: 'sbx-debug-hang-2',
          kind: 'code-bug',
          bridge: 'That matches. Here is the runner helper that is supposed to enforce the limit.',
          interviewer: 'Which line fails to enforce the timeout when the command leaves a background child behind?',
          code: {
            lang: 'python',
            source:
              'import subprocess\n\ndef run_cmd(cmd: str, timeout_s: int):\n    try:\n        p = subprocess.run(cmd, shell=True, capture_output=True, timeout=timeout_s)\n        return p.returncode, p.stdout\n    except subprocess.TimeoutExpired:\n        return 124, b""',
          },
          bugLines: [5],
          explanation:
            'With shell=True, on timeout run() kills only the shell it started, then waits for the output pipes to close. A grandchild such as a helper server keeps the pipe open, so the wait can block well past timeout_s (the Python docs warn about this for shell=True with pipes). Start the command in its own session and kill the whole process group on timeout.',
          fixedSource:
            'import os, signal, subprocess\n\ndef run_cmd(cmd: str, timeout_s: int):\n    p = subprocess.Popen(cmd, shell=True, stdout=subprocess.PIPE,\n                         stderr=subprocess.STDOUT, start_new_session=True)\n    try:\n        out, _ = p.communicate(timeout=timeout_s)\n        return p.returncode, out\n    except subprocess.TimeoutExpired:\n        os.killpg(p.pid, signal.SIGKILL)\n        p.communicate()\n        return 124, b""',
        },
        {
          id: 'sbx-debug-hang-3',
          kind: 'mcq',
          bridge: 'Good. Last point: where should the deadline live?',
          interviewer:
            'The helper is fixed. Which arrangement of timeouts do you want for a trial that should take at most 30 minutes?',
          options: [
            {
              text: 'One timeout inside the agent loop, since the agent knows what it is doing',
              why: 'The thing being limited cannot be the thing that enforces the limit. A hung or looping agent never checks its own clock.',
            },
            {
              text: 'A per-command timeout in the runner, a trial deadline in the runner, and an outer platform deadline slightly longer than both',
              why: 'Layered deadlines mean each failure is caught by the closest enforcer, and a bug in the runner still ends at the platform level. The outer limit is the backstop, not the primary control.',
            },
            {
              text: 'Only a Kubernetes activeDeadlineSeconds on the Job',
              why: 'It is a good backstop but too coarse: it kills the whole trial and loses the per-command context you need to label the failure.',
            },
            {
              text: 'No timeouts, because retries will eventually free the slot',
              why: 'A hung trial holds a slot and a bill indefinitely, and retries do not fire for a trial that never fails.',
            },
          ],
          answerIndex: 1,
        },
      ],
      takeaway:
        'A timeout that kills only the shell is not a timeout. Use process groups, layer the deadlines (command, trial, platform), and label harness hangs separately from agent failures.',
    },

    // ───────────────────────── 16. Debug: read-only rootfs surprises ─────────────────────────
    {
      id: 'sbx-debug-readonly',
      title: 'Debug: it passed on my laptop, fails in the hardened container',
      level: 'core',
      setup:
        'You switched the launcher to a non-root user and a read-only root filesystem. Overnight, a third of the tasks failed in their first command and the oracle solution fails too.',
      steps: [
        {
          id: 'sbx-debug-readonly-1',
          kind: 'open',
          interviewer:
            'Here is the evidence from one trial. What is your first move, what is the root cause, and why do you not simply remove the read-only flag?',
          modelAnswer:
            "The oracle failing tells me this is the environment, and the error text is specific: something tried to write under the agent's home directory, which now lives on a read-only root filesystem and is owned by nobody useful. pip, pytest and many tools write caches to `$HOME/.cache`, and with a non-root user whose home is not created or not writable, they fail on the first write.\n\nFirst move: reproduce it by hand with the exact launcher flags and the failing command, then run `strace -f -e trace=openat,mkdir` or just read the traceback to list every path being written. That gives me the real set rather than guessing.\n\nThe fix is to give the process writable places on purpose: a small tmpfs for `/tmp`, and point `HOME` and cache variables (`XDG_CACHE_HOME`, `PIP_CACHE_DIR` if used) into the workspace or a tmpfs. For Python I can also set `PYTHONDONTWRITEBYTECODE=1`. I keep `--read-only` because it is what stops the agent from rewriting its own tools or the verifier's inputs. Removing it to make errors disappear would trade a visible failure for an invisible integrity hole.\n\nPrevention: the launcher gets a smoke test that runs the oracle of two or three representative tasks under the full hardened flags, and CI runs it on every launcher change.",
          keyPoints: [
            'Oracle failing means environment, not model',
            'Read the write target from the traceback or strace instead of guessing',
            'Give writable paths deliberately: tmpfs for /tmp, HOME and caches in the workspace',
            'Keep --read-only; it protects tools and verifier inputs',
            'CI smoke test: oracle under the full hardened flags',
          ],
          code: {
            lang: 'text',
            caption: 'Evidence from the failing trial.',
            source:
              '$ pip install -e .\nERROR: Could not install packages due to an OSError: [Errno 30] Read-only file system: \'/home/agent/.cache/pip\'\n\n$ docker inspect -f \'{{.HostConfig.ReadonlyRootfs}} {{.Config.User}}\' trial-0311\ntrue 10001:10001',
          },
        },
        {
          id: 'sbx-debug-readonly-2',
          kind: 'code-fill',
          bridge: 'Right. Show me the launcher change for the two cheapest fixes.',
          interviewer: 'Fill in the flag that gives a writable in-memory /tmp, and the env var that stops Python writing .pyc files into the read-only tree.',
          lang: 'bash',
          template:
            'docker run --rm --read-only \\\n  --___ /tmp:rw,size=256m \\\n  -e HOME=/workspace/.home \\\n  -e PYTHONDONTWRITEBYTECODE=___ \\\n  my-task@sha256:$DIGEST',
          blanks: [['tmpfs'], ['1']],
          explanation:
            '--tmpfs mounts an in-memory filesystem at the path, so tools that need scratch space work while the root stays read-only, and the size cap bounds memory use. PYTHONDONTWRITEBYTECODE=1 tells the interpreter not to write .pyc files. Pointing HOME at the workspace gives caches a writable, per-trial, disposable home.',
        },
        {
          id: 'sbx-debug-readonly-3',
          kind: 'mcq',
          bridge: 'One more consequence of that fix.',
          interviewer:
            'HOME now points into /workspace, which the agent can write. A teammate says that is fine. What is the one thing you must check?',
          options: [
            {
              text: 'That nothing the verifier trusts (tests, config, reference files) lives under a path the agent can now write',
              why: 'A writable home inside the workspace is fine for caches, but if the verifier reads configs or fixtures from there, the agent can alter its own grading inputs. Keep trusted files outside agent-writable mounts.',
            },
            {
              text: 'That the home directory name is short',
              why: 'Length is irrelevant to correctness or security here.',
            },
            {
              text: 'That the directory is encrypted',
              why: 'Encryption at rest does nothing about the agent writing to files it can already access.',
            },
          ],
          answerIndex: 0,
        },
      ],
      takeaway:
        'Hardening breaks sloppy assumptions about where tools write. Find the write targets from evidence, give them deliberate writable homes, keep the root read-only, and smoke-test the oracle under the real flags.',
    },

    // ───────────────────────── 17. Picking a provider ─────────────────────────
    {
      id: 'sbx-provider-pick',
      title: 'Hosted sandbox providers: what to check before you commit',
      level: 'core',
      setup:
        'The team wants to stop operating its own fleet and is comparing E2B, Daytona and Modal. The interviewer wants the questions you ask, not a ranking you memorised.',
      steps: [
        {
          id: 'sbx-provider-pick-1',
          kind: 'open',
          interviewer:
            'How do you compare hosted sandbox providers for rollouts, and how do you keep from being locked in?',
          modelAnswer:
            "I do not rank brands; I write down the properties my workload needs and test them. The list: isolation boundary (VM, gVisor or plain container, which the vendor's own docs state, and which can change), start latency and density at my target concurrency, maximum session length per plan, whether it can pause and resume or snapshot, network controls for egress and a separate grader posture, resource limits you can set per sandbox, image support, and the billing unit.\n\nFacts shift quickly, so I verify against current docs rather than memory. When I last checked, E2B documented a 1-hour session cap on its free Hobby plan and 24 hours on Pro; Modal listed Sandboxes at 3x its Functions rates; Daytona's default sandbox was a Linux container with VM sandboxes as a newer option. Treat those as examples of the kind of difference that matters, and re-check.\n\nThen a pilot: 100 trials of my real task image at my real concurrency, measuring p50 and p99 create time, failures per thousand creates, and cost per trial. Provider-reported speed is a vendor claim until I have measured it.\n\nTo avoid lock-in I code against a thin interface of my own, create, exec, read and write files, snapshot, destroy and a capabilities object, so the runner asks what a backend can do instead of assuming. The conformance test suite runs against every backend. Switching providers is then a config change plus a re-run of the pilot.",
          keyPoints: [
            'Compare on isolation, start latency and density, session limits, snapshots, network controls, limits, billing',
            'Verify provider facts against current docs; they change',
            'Pilot with real image and concurrency; measure p99 create time and failure rate',
            'Own a thin interface with a capabilities object and a conformance suite',
            'Vendor numbers are claims until measured',
          ],
          code: {
            lang: 'python',
            caption: 'A minimal provider interface. The capabilities object lets the runner refuse a backend that cannot do what the task needs.',
            source:
              'from dataclasses import dataclass\nfrom typing import Protocol\n\n@dataclass(frozen=True)\nclass Capabilities:\n    snapshots: bool\n    network_allowlist: bool\n    max_session_s: int\n\nclass Sandbox(Protocol):\n    async def exec(self, cmd: str, timeout_s: int) -> tuple[int, bytes]: ...\n    async def destroy(self) -> None: ...\n\nclass Provider(Protocol):\n    capabilities: Capabilities\n    async def create(self, image: str, ttl_s: int) -> Sandbox: ...',
          },
        },
        {
          id: 'sbx-provider-pick-2',
          kind: 'mcq',
          bridge: 'Apply it to a concrete case.',
          interviewer:
            'Your trials run up to 3 hours each, and the candidate provider caps a session at 1 hour on your plan tier. What is the right response?',
          options: [
            {
              text: 'Move to a plan or provider whose session cap exceeds the trial length, or design the task to checkpoint and resume across sandboxes, then verify the cap in current docs',
              why: 'The limit is a hard constraint on the trial design, so you either change the plan or the design. Resume only works if the task state can be snapshotted or paused, which you must test.',
            },
            {
              text: 'Ignore the cap and rely on retries',
              why: 'A retry restarts from turn zero, so a 3-hour trial would be killed at 1 hour every time and never complete.',
            },
            {
              text: 'Run the same trial three times and add the scores',
              why: 'That is not a measurement of one trajectory; it produces a number that means nothing.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'sbx-provider-pick-3',
          kind: 'open',
          bridge: 'Good. Finally, how do you know your adapter for a provider is honest?',
          interviewer:
            'You wrote an adapter for a new backend. What do you test before trusting it with a nightly run?',
          modelAnswer:
            "I run the same conformance suite that the other backends pass, and I make it check behaviour I will actually depend on: exec returns the right exit code and separates stdout from stderr; a timeout really kills the process; files written in one sandbox are absent in a fresh one; destroy really releases the sandbox, which I confirm by listing from the provider's side rather than trusting the return value; the network setting really blocks, which I test by trying to reach something it should refuse.\n\nTwo more. Failures must surface as typed errors, so the runner can tell an infrastructure fault from an agent failure, since that decides retry. And anything the backend cannot do must be declared in the capabilities object and raise a clear error, not silently degrade: a backend that ignores the network allowlist is worse than one that refuses to start.\n\nUntil a live test has run against the real service, I label the adapter as untested. A stub with a nice interface is not evidence.",
          keyPoints: [
            'Same conformance suite across every backend',
            'Tests the behaviours you rely on: exit codes, timeouts, isolation between sandboxes, destroy, network block',
            'Verifies destroy from the provider side',
            'Typed infrastructure errors so retry logic is correct',
            'Unsupported features fail loudly, adapter labelled untested until a live run',
          ],
        },
      ],
      takeaway:
        'Compare providers on the properties your trials need and verify them against current docs and a pilot. Keep your own thin interface and conformance suite so a provider is replaceable.',
    },
  ],
}
