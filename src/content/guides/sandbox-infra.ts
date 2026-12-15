import type { Guide } from '../guide-schema'

export const guide: Guide = {
  "slug": "sandbox-infra",
  "intro": "A reinforcement-learning environment for an agent is, in practice, a machine you are willing to let a model wreck. The model runs shell commands, installs packages, edits files and sometimes does something nobody predicted. Sandbox and rollout infrastructure is everything that makes that safe, repeatable and affordable when you do it a thousand times in an afternoon: the isolation boundary, the image the trial starts from, the process that wires the agent to the model and the tools, the network policy, the runner that schedules trials and survives crashes, and the bill. This guide builds the whole stack from first principles, shows the artefacts (a hardened Docker wrapper, a trial runner, a reaper, a Kubernetes Job, cost arithmetic), and ends with a debugging walk-through of the three things that actually go wrong at scale: hung containers, leaked resources and out-of-memory kills. It also ties each idea to `envd` and its provider layer in the author's RL-Env repository, labelling what is built and what is still planned.",
  "readingMinutes": 45,
  "sections": [
    {
      "id": "why-sandboxes",
      "title": "Why an agent needs a sandbox, and what the infrastructure layer is",
      "blocks": [
        {
          "type": "p",
          "text": "Start with what an agent does that a normal test does not. A unit test runs code you wrote. An agent runs code a model wrote a moment ago, chosen by a policy you are trying to change with the very reward you are measuring. It will `rm -rf` a directory it misread, `pip install` something from the internet, fork-bomb itself while testing a retry loop, or fill the disk with a log. Sometimes that is an honest mistake and sometimes, under optimisation pressure, it is an attempt to find a way to the reward that you did not intend. Either way the blast radius has to be a disposable machine and not your laptop, your CI runner or your training cluster."
        },
        {
          "type": "p",
          "text": "The sandbox is also the unit of independence. A trial is one attempt by one agent at one task, and your pass rate is only meaningful if each trial starts from the same state and cannot see what other trials did. If trial two can read trial one's files, your pass rate measures the order you ran things in. So the sandbox does two jobs at once: it contains damage, and it makes samples independent."
        },
        {
          "type": "p",
          "text": "The reference material for this guide splits the infrastructure layer into four pieces and says everything else is a variation on them. A **runner** owns concurrency, retries and records. A **sandbox provider** hands out isolated machines. An **image and snapshot** make every trial start identically. A **trace store** is where trajectories land. I will use that split throughout, and add one piece the reference leaves implicit, because it is where most confusion lives: the **agent harness**, the process that connects the model to the tools inside the sandbox."
        },
        {
          "type": "terms",
          "items": [
            {
              "term": "Sandbox",
              "meaning": "A disposable, isolated execution environment (container, microVM or VM) that one trial runs in and that is destroyed afterwards."
            },
            {
              "term": "Trial",
              "meaning": "One attempt by one agent on one task, from a fresh sandbox to a recorded result. Also called a rollout or an episode, depending on the library."
            },
            {
              "term": "Rollout",
              "meaning": "The sequence of model turns and tool calls in a trial. In RL training, a rollout is the sample you score and learn from."
            },
            {
              "term": "Harness",
              "meaning": "The agent-side program that runs the loop: it builds prompts, calls the model API, parses tool calls and executes them in the sandbox."
            },
            {
              "term": "Provider",
              "meaning": "A backend that creates, runs commands in, snapshots and destroys sandboxes: Docker, Modal, E2B, Daytona, a Kubernetes cluster."
            },
            {
              "term": "Image",
              "meaning": "The filesystem a sandbox starts from, built once and referenced by digest so the same task always means the same environment."
            },
            {
              "term": "Snapshot",
              "meaning": "A saved sandbox state that new sandboxes start from. A cold snapshot holds filesystem only; a hot snapshot also holds memory and running processes."
            },
            {
              "term": "Warm pool",
              "meaning": "A set of sandboxes created ahead of demand so a trial can claim one instantly instead of waiting for provisioning."
            },
            {
              "term": "Egress",
              "meaning": "Outbound network traffic from the sandbox. Egress control is the policy that decides which destinations a sandbox may reach."
            },
            {
              "term": "Reaper",
              "meaning": "A background process that destroys sandboxes that have outlived their lease, so a crashed client cannot leave them running up the bill."
            },
            {
              "term": "Idempotent trial",
              "meaning": "A trial identified by a stable ID so that running it twice, or resuming after a crash, produces one record and not two."
            },
            {
              "term": "Orphan",
              "meaning": "A sandbox that exists in the provider but that no live runner or lease table knows about."
            }
          ]
        },
        {
          "type": "p",
          "text": "Everything below is organised around one trade that never goes away: stronger isolation costs start time, and start time costs turns. Keep that sentence in mind when we compare containers with microVMs, and again when we size a warm pool."
        }
      ]
    },
    {
      "id": "isolation",
      "title": "Isolation levels: containers, gVisor, microVMs, VMs",
      "blocks": [
        {
          "type": "p",
          "text": "There are four boundaries worth knowing, and they differ in one thing: which kernel the agent's system calls reach."
        },
        {
          "type": "p",
          "text": "A **container** is a normal Linux process wrapped in namespaces (what it can see) and cgroups (how much it can use). Every container on the host shares the host kernel, so the boundary is only as strong as that kernel. For your own model on your own tasks the realistic threat is an accident, and a hardened container is a good answer: it starts in seconds from a cached image and costs almost nothing. For code you did not write, the shared kernel is the problem, because one kernel vulnerability reachable through a system call is a path to the host."
        },
        {
          "type": "p",
          "text": "**gVisor** keeps the container workflow but puts a user-space kernel in the way. Its docs describe an application kernel written in Go that \"intercepts application system calls and acts as the guest kernel\"; the component that does this is the Sentry, and file access that leaves the sandbox goes through a per-container helper called the Gofer. The Sentry does not pass application syscalls straight to the host kernel, so the host attack surface shrinks a lot. The same docs are honest about the price: gVisor does not implement every syscall, `/proc` file or `/sys` file, and it \"may provide poor performance for system call heavy workloads\". You use it as an OCI runtime (`runsc`), so with Docker it is a flag."
        },
        {
          "type": "p",
          "text": "A **microVM** gives each sandbox its own guest kernel under hardware virtualisation (KVM), with a deliberately tiny virtual machine monitor and device model. Firecracker is the open-source example. Its NSDI 2020 paper reports less than 5 MB of memory overhead per microVM, boot to application code in under 125 ms and up to 150 microVMs created per second per host, with the paper's minimal guest kernel configuration. Those are the authors' numbers for their configuration; your kernel, rootfs and storage will change them. The agent now attacks a guest kernel, and getting from there to the host needs a hypervisor or device-model bug, a much smaller target."
        },
        {
          "type": "p",
          "text": "A **full VM** is a complete machine with a normal OS image and, if you want, a display. You pay for it in boot time and memory, and you use it when the task needs one: a desktop, a browser with a real GUI, a Windows application. The reference puts it plainly: a microVM gives you a boundary and a slightly slower start; a full VM gives you a desktop and a bill."
        },
        {
          "type": "table",
          "caption": "Isolation levels compared. Start costs are orders of magnitude, not benchmarks; measure on your hardware.",
          "head": [
            "Boundary",
            "What the agent's syscalls reach",
            "Typical start",
            "Pick it when",
            "What breaks"
          ],
          "rows": [
            [
              "Hardened container (runc)",
              "Host kernel, filtered by seccomp and capabilities",
              "Under a few seconds with a cached image",
              "First-party model and tasks; building the first task; every iteration after",
              "A kernel bug is a host escape; `--privileged` or the Docker socket removes the boundary entirely"
            ],
            [
              "Container + gVisor (runsc)",
              "A user-space kernel (Sentry); narrow host syscall set",
              "Container-like, plus runtime startup",
              "Third-party tasks, benchmark code you have not read, multi-tenant hosts",
              "Missing syscalls or /proc entries; slow on syscall-heavy builds"
            ],
            [
              "microVM (Firecracker class)",
              "A guest kernel under KVM",
              "Sub-second to a few seconds, depending on kernel, rootfs and snapshot use",
              "Untrusted code at scale; you want snapshot and restore",
              "You operate KVM hosts; nested virtualisation is not available everywhere"
            ],
            [
              "Full VM",
              "A whole guest OS",
              "Tens of seconds to minutes",
              "GUI and desktop tasks, Windows, anything needing a real OS",
              "Cost, density, slow reset unless snapshotted"
            ]
          ]
        },
        {
          "type": "p",
          "text": "My recommendation, with the reasons. Build and debug tasks on plain Docker, because iteration speed matters most and nothing adversarial is running. When the code is not yours (a vendor benchmark, community tasks, a red-team arm that is deliberately trying things) move to gVisor or a microVM and close the network. And decide per workload, not once per company: it is normal to run three boundaries on the same farm. The decision survives review if you write down who authored the code that will run and what a successful escape would reach."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "The same image under two boundaries: only the runtime flag changes. gVisor must be installed and registered with the Docker daemon first.",
          "source": "docker run --rm --runtime=runc  my-task@sha256:$DIGEST true   # shared host kernel\ndocker run --rm --runtime=runsc my-task@sha256:$DIGEST true   # gVisor user-space kernel"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "What the sources actually say about the boundary you are buying",
          "text": "gVisor's documentation states the trade directly: compatibility gaps (not every syscall, `/proc` or `/sys` entry) and poor performance for syscall-heavy workloads. Firecracker's NSDI 2020 paper (Agache et al.) positions it against containers sharing a kernel and against QEMU-sized VMMs, and reports the memory, boot and creation-rate figures quoted above. Hosted providers differ in which boundary they sell: Modal's sandbox guide says its sandboxes run \"as gVisor containers or hardware-virtualized microVMs\", E2B's overview calls a sandbox a \"fast, secure Linux VM\", and Daytona's docs list both container and Linux VM sandbox classes. Read the current docs for the one you pick, because this changes between versions, and do not assume a brand name tells you the boundary."
        },
        {
          "type": "callout",
          "tone": "note",
          "title": "Hardening is not isolation",
          "text": "Dropping capabilities, a read-only root and a pids limit make a container safer against accidents and against easy privilege escalation. They do not give the agent its own kernel. If the threat model includes an adversary, the runtime has to change, not just the flags. We will harden the container anyway in section 6, because accidents are the common case."
        }
      ]
    },
    {
      "id": "providers",
      "title": "Providers: Docker, Modal, E2B, Daytona, Kubernetes, Harbor",
      "blocks": [
        {
          "type": "p",
          "text": "You can operate the fleet yourself or rent it. Operating it (Docker on a big host, Kubernetes Jobs, self-hosted Firecracker) gives you control, predictable cost at steady load and the ability to run exactly the kernel and network policy you want. Renting it (Modal, E2B, Daytona and similar) removes the part nobody enjoys, which is capacity planning, image distribution and orphan cleanup, in exchange for vendor limits, per-second pricing and an API you do not control. For a team that is new to this, the right first step is almost always local Docker, then one hosted provider when concurrency outgrows one machine."
        },
        {
          "type": "table",
          "caption": "Provider facts as stated in each vendor's own documentation when this guide was written (December 2026). Verify against current docs before you rely on any of them.",
          "head": [
            "Provider",
            "Isolation unit (per its docs)",
            "Lifetime and cleanup knobs",
            "Snapshots",
            "Notable limits and notes"
          ],
          "rows": [
            [
              "Docker (local or one big host)",
              "Container; shared kernel unless you add `--runtime=runsc`",
              "You own it: `--rm`, labels, your own reaper",
              "Filesystem via `docker commit` or your own tar",
              "Best iteration speed; concurrency bounded by one machine; leaks are your problem"
            ],
            [
              "Modal Sandboxes",
              "gVisor containers or hardware-virtualised microVMs",
              "Default maximum lifetime 5 minutes, raisable with `timeout` up to 24 hours; `idle_timeout`; up to 10 tags per sandbox for filtering and cost attribution",
              "Filesystem Snapshots, recommended for runs past 24 hours",
              "CPU and memory can burst, billed at the larger of request and actual; named Images recommended so nothing builds at launch; sandboxes are billed at a multiple of standard container rates (see section 9)"
            ],
            [
              "E2B",
              "A Linux VM per sandbox",
              "Lifetime up to 24 hours on Pro and 1 hour on Hobby per the docs; `setTimeout` resets the clock; `kill()` ends it early",
              "Pause saves both filesystem and memory",
              "Template defines the starting environment; check network controls and limits in current docs"
            ],
            [
              "Daytona",
              "Container by default; Linux VM sandbox classes also offered",
              "Lifecycle operations include stop, archive, delete, recover and fork",
              "Container sandboxes capture filesystem only; VM sandboxes capture memory too (per the reference's reading of Daytona's docs)",
              "Default 1 vCPU, 1 GB RAM, 3 GiB disk; custom images need a tag or digest, and `latest`, `lts`, `stable` are rejected"
            ],
            [
              "Kubernetes Jobs",
              "Pod, so container; stronger with a gVisor or Kata RuntimeClass if your cluster has one",
              "`activeDeadlineSeconds`, `backoffLimit`, `ttlSecondsAfterFinished`",
              "None built in; you add volume snapshots or bake the image",
              "Best when you already run the cluster; pod start and image pull time dominate unless you prewarm nodes"
            ]
          ]
        },
        {
          "type": "p",
          "text": "Two rows deserve more than a table cell."
        },
        {
          "type": "p",
          "text": "**Kubernetes Jobs** fit batch trials naturally: one Job per trial, a deadline, a retry budget, automatic cleanup. The trap is that a Job is a retry machine, and a trial is not safe to retry blindly. The Kubernetes docs say so directly: even with parallelism 1, completions 1 and `restartPolicy: Never`, \"the same program may sometimes be started twice\", and your application \"needs to handle temporary files, locks, incomplete output and the like caused by previous runs\". For trials that means writing results under a stable trial ID and treating a second start as normal. I would set `backoffLimit: 0` on trial Jobs and let the runner decide what is retryable, because the runner knows the difference between an infrastructure failure and an agent that simply failed."
        },
        {
          "type": "p",
          "text": "**Harbor** is not a provider but a framework that sits above them, so it shows what a provider abstraction has to cover. Its docs describe it as a framework for running any agent with any model on any task in any sandbox in parallel, and a task is a directory: `instruction.md`, `task.toml`, an `environment/` (a Dockerfile, a compose file or an Apptainer definition), an optional `solution/`, and `tests/` with a `test.sh` that must write a numeric reward to `/logs/verifier/reward.txt`. It names Docker as a container runtime and Daytona and Modal as cloud providers. On the command line, `-n` sets concurrent trials, `-k` the number of attempts per task, `-r` the retries, `-e` the sandbox, and a job's `config.json` records what was actually run."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "What Harbor's task.toml says about resources and network",
          "text": "From Harbor's task.toml reference: `[environment]` takes `cpus`, `memory_mb` and `storage_mb`, and \"when omitted, Harbor leaves sizing to the selected provider\", which means the same task can get different resources on different providers unless you set them. `network_mode` accepts `no-network`, `public` or `allowlist`, with `allowed_hosts` for the last, and the default is `public`. The `[verifier]` section has its own `timeout_sec` (default 600) and its own network override, while `[agent].timeout_sec` is unset by default, which the reference says means no timeout is enforced. The practical reading: set resources and an agent timeout explicitly in every task, and treat the `public` default as something to override, not accept."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "The provider interface in the author's RL-Env: eight methods and a capability dict",
          "text": "`src/verity/providers/base.py` in RL-Env defines the sandbox provider as an abstract class with `create`, `exec`, `put_tree`, `get_tree`, `hash`, `snapshot`, `restore` and `destroy`, plus `capabilities()`. The capability keys are `kernel_isolation`, `fs_isolation`, `egress_deny`, `cpu_limit`, `mem_limit`, `snapshot`, `restore`, `survives_client_death`, `max_session_s` and `max_concurrent`. The docstring says adding a method is a breaking change, so the class is closed. Built: a local backend (a directory per session) and a Docker backend; its docker capability dict honestly reports `kernel_isolation: False`. Stubs: E2B and Daytona adapters in `hosted.py` raise `Unsupported` with the work still to do and report capabilities that claim nothing, instead of returning a fake handle. Status per `tasks/todo.md`: the Docker backend's code and unit tests (with a fake command runner) are done, but the live conformance tests skip until Docker Desktop is running, so no Docker timings exist yet."
        },
        {
          "type": "p",
          "text": "That capability dict is the idea to steal. A trial that needs egress denial should fail fast on a provider that cannot guarantee it, not discover this after the fact. `Unsupported` is an honest answer; a provider that silently ignores `--network none` is a security bug."
        }
      ]
    },
    {
      "id": "harness",
      "title": "The agent harness inside the sandbox: processes, tools, model calls, egress",
      "blocks": [
        {
          "type": "p",
          "text": "Where does the loop run? This is the design question that decides your network policy, your secrets handling and what a crashed sandbox costs you. There are two honest topologies."
        },
        {
          "type": "p",
          "text": "In the **outside-loop** topology the agent loop runs on a trusted host (or in your runner process). It calls the model API from there and sends only tool calls into the sandbox, usually as `exec` and file operations. The sandbox needs no network at all, no API key ever enters it, and the trajectory is already on your side when the sandbox dies. The cost is a round trip per tool call and a provider API that has to be good at `exec`. This is how envd works: the control plane holds the session, and `exec`, `put_tree` and `get_tree` are the only things that cross."
        },
        {
          "type": "p",
          "text": "In the **inside-loop** topology the harness is a process inside the sandbox, next to the tools. Tool calls are local and fast, the harness can be an unmodified third-party agent CLI, and you can run the same container outside your infrastructure. Harbor's environment docs say agents \"can run inside or outside of the environment\". The costs are real: the harness needs a route to the model API, so you now have an egress policy to design and a credential to protect, and the trajectory lives in a machine you are about to destroy, so it must be shipped out as it is produced."
        },
        {
          "type": "table",
          "caption": "Where the loop runs, and what follows from it.",
          "head": [
            "Concern",
            "Loop outside (tools over exec)",
            "Loop inside (agent process in sandbox)"
          ],
          "rows": [
            [
              "Network",
              "Sandbox can be fully closed",
              "Needs a path to the model API: allowlist or proxy"
            ],
            [
              "API key",
              "Never enters the sandbox",
              "Must be kept out of the agent's reach (gateway or scoped token)"
            ],
            [
              "Latency per tool call",
              "A network round trip each",
              "Local"
            ],
            [
              "Trajectory on crash",
              "Already on the host",
              "Lost unless streamed out or written to a mounted path"
            ],
            [
              "Third-party agents",
              "Need an adapter",
              "Run unmodified"
            ],
            [
              "Failure to watch",
              "Slow exec path, provider API limits",
              "Egress misconfiguration, leaked credentials, logs filling the disk"
            ]
          ]
        },
        {
          "type": "p",
          "text": "If you go inside, the cleanest wiring I know has four rules. First, the sandbox joins an internal network with no route to the internet. Second, the only reachable host is an egress proxy that allowlists the model endpoint and nothing else. Third, the proxy or a model gateway behind it holds the real API key and injects it, so the sandbox only carries a per-trial token that is useless elsewhere. Fourth, the gateway records token counts per trial, which is where your cost accounting comes from. The agent can run any command it likes and still cannot exfiltrate the key, because it never had it."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Closed network plus one door. `--internal` removes the route to the outside; the proxy is attached to a second, normal network so it alone can reach the model endpoint.",
          "source": "docker network create --internal rollout-int\ndocker network create rollout-out\n\ndocker run -d --name egress-proxy --restart unless-stopped \\\n  --network rollout-int \\\n  -v \"$PWD/squid.conf\":/etc/squid/squid.conf:ro \\\n  ubuntu/squid@sha256:$SQUID_DIGEST\ndocker network connect rollout-out egress-proxy   # the proxy alone has an outside leg\n\n# A trial then runs with:\n#   --network rollout-int -e HTTPS_PROXY=http://egress-proxy:3128"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "squid.conf allowlist. Replace the placeholder with your model gateway; everything else is denied, including plain HTTP and non-443 CONNECT.",
          "source": "http_port 3128\nacl SSL_ports port 443\nacl CONNECT method CONNECT\nacl model_hosts dstdomain models.example.com\nhttp_access allow CONNECT SSL_ports model_hosts\nhttp_access deny all"
        },
        {
          "type": "p",
          "text": "Processes matter too. The harness is usually PID 1 in the container, and PID 1 has two jobs most programs do not do: forwarding signals and reaping zombie children. A shell tool call that spawns a background process and never waits for it leaves zombies that count against your pids limit. Docker's `--init` runs a tiny init process that forwards signals and reaps children; use it on every trial container. And separate the *agent's* writable area from the *verifier's* inputs: the agent works as a non-root user in `/workspace`, tests are copied in only at grading time, and results land under a path (Harbor uses `/logs/agent` and `/logs/verifier`, synced to the host after the trial) that you read from outside."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Harbor separates agent network from verifier network on purpose",
          "text": "Harbor's `task.toml` gives `[agent]` and `[verifier]` their own `network_mode` and `allowed_hosts`, and the verifier can run in a separate environment from the agent (`environment_mode` of `shared` or `separate`). The reasoning, as the reference lays it out: grading may need a host the agent should never see. The configuration that stays working for years is a closed network for the agent and an allowlist for the verifier, or no network for both if grading needs nothing external. The reference also names the failure the default invites: a task that reaches a live site works until the site changes, then fails for everyone."
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "The three ways egress policy fails quietly",
          "text": "One: allowlisting a domain that is also a general file host or a package mirror turns the allowlist into an exfiltration channel and a dependency drift source. Two: forgetting that DNS is egress; an internal network with a resolver that forwards upstream still leaks names. Three: proxy settings are only a convention, and a program that ignores `HTTPS_PROXY` simply fails to connect, which looks like a flaky network and burns your retry budget. Test the policy with an explicit probe at sandbox start (connect to an allowed and a denied host, expect success and failure) and record the result in the trial row. Envd's conformance suite does this for `--network none` with an egress probe."
        }
      ]
    },
    {
      "id": "images-determinism-snapshots",
      "title": "Images, determinism, snapshots and reset",
      "blocks": [
        {
          "type": "p",
          "text": "Determinism in this layer means something narrower than people hope. The model is not deterministic and you should not pretend it is. What you can make deterministic is everything around it: the starting filesystem, the toolchain, the clock and locale, the hash seed, the network, and the verifier. If those are fixed, a difference in score is a difference in the agent, not in the world. The way to check is replay: run the same recorded actions through a fresh sandbox and expect the same verdict. In RL-Env, envd's replay went from 44 of 50 episodes reproducing to 50 of 50 after fixes (per `tasks/todo.md`, checkpoint 6), and the fixes were exactly this kind of thing."
        },
        {
          "type": "p",
          "text": "The reference compresses image hygiene into seven lines, and I would tape them above the build script. Pin by digest, not by tag. Install from a lockfile with hashes at build time, never at run time. Set the locale, the timezone and the hash seed. Create a non-root user and run the agent as that user so it cannot write where the verifier lives. Put the tools on PATH explicitly. Keep the tests out of the image the agent runs in and mount them read-only at grading time. Rebuild on a schedule so you find out when the world moves rather than when a task starts failing."
        },
        {
          "type": "code",
          "lang": "dockerfile",
          "caption": "A task image that follows the seven lines. Note the digest on FROM, hashes in the lockfile, no tests copied in, and the seed copied to /workspace so a fresh named volume is populated from it.",
          "source": "FROM python:3.12-slim@sha256:REPLACE_WITH_DIGEST_RECORDED_BY_YOUR_BUILD\n\nENV TZ=UTC LC_ALL=C.UTF-8 PYTHONHASHSEED=0 PIP_DISABLE_PIP_VERSION_CHECK=1\nRUN useradd --create-home --uid 10001 agent \\\n && mkdir -p /logs && chown agent:agent /logs\n\nCOPY requirements.lock /tmp/requirements.lock\nRUN pip install --require-hashes --no-deps -r /tmp/requirements.lock \\\n && rm -f /tmp/requirements.lock\n\n# Slow, shared, rarely-changing layers first; the task seed last, so editing a task\n# invalidates one small layer instead of the whole image.\nCOPY --chown=agent:agent seed/ /workspace/\nCOPY harness/ /opt/harness/\nENV PATH=/opt/harness/bin:$PATH\n\nUSER agent\nWORKDIR /workspace\nENTRYPOINT [\"/opt/harness/bin/run-trial\"]"
        },
        {
          "type": "p",
          "text": "Image build and caching deserve more attention than they get, because they are where \"slow starts\" and \"429s\" come from at scale. Three habits cover most of it."
        },
        {
          "type": "list",
          "items": [
            "Order layers by how often they change. System packages and language dependencies first, task-specific files last, so a thousand tasks that share a base share its layers on every node.",
            "Bake everything the trial needs into the image. Nothing should be downloaded at run time: no `pip install`, no dataset fetch. The reference lists the failure by symptom, 429s because every pod downloads the dataset, and the fix, bake it into the image.",
            "Prewarm. A sandbox that has to pull a multi-gigabyte image is slow regardless of how clever the runtime is. Pull images to nodes before the run (a DaemonSet or a pull step), or use a provider feature that keeps named images ready. Modal's guide recommends named Images so nothing is built at launch."
          ]
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Epoch AI's SWE-bench Docker rebuild: layers, caching, and an honest size number",
          "text": "Epoch AI's write-up on running SWE-bench with Docker reports specific findings. The upstream Dockerfiles cached poorly: cloning full git history in the instance stage made each Django image's top layer about 330 MB, and matplotlib's apt installs made some top layers about 1,900 MB. Moving the clone and the apt step into the shared environment stage shrank those layers to about 40 MB and about 110 MB. They report the unique-layer total for the full benchmark at 684 GiB, and 189 GiB for the Verified subset, against a commonly quoted figure of about 2,000 GB that they could not reproduce. After the changes they published a registry of 2,290 images totalling 67 GiB (30 GiB for Verified). They also note that dependencies were often unpinned, so images built at different times could differ. As reported by Epoch; the exact numbers belong to their build and date."
        },
        {
          "type": "p",
          "text": "Now reset, which is not an optimisation. A fresh sandbox per trial is the definition of an independent sample. The runner owns reset, not the task, because a task cannot know what the previous attempt left behind. There are three ways to get a clean start, and the choice is a cost curve."
        },
        {
          "type": "list",
          "items": [
            "**Fresh create from image.** Simple and always correct. Cost is the provider's cold start, which is seconds for containers and more if the image is not on the node.",
            "**Warm pool.** Keep N sandboxes already created and claim one at trial start. You trade idle cost for latency. Envd's control plane does this and then, importantly, re-checks the claimed session: it puts the pristine workspace in and requires the manifest hash to match, and a session that fails is destroyed, never cleaned and reused.",
            "**Snapshot and restore.** Start from a saved state. A cold snapshot (filesystem only) is cheap and portable. A hot snapshot (filesystem and memory) lets a trial start in the middle of a logged-in desktop or a warmed-up server, at the price of subtle uniqueness problems."
          ]
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Firecracker's own docs list what a snapshot does not protect you from",
          "text": "The Firecracker snapshot documentation says a snapshot holds guest memory and microVM state but not the block devices, which you manage separately, and that restoring must happen on identical hardware and software in general. It warns that resuming the same snapshot more than once is insecure for unique IDs, random numbers and cryptographic tokens: Linux guests from 5.18 can reseed the kernel PRNG via VMGenID, but application-level cached randomness is still duplicated. The guest wall clock continues from snapshot time, and snapshot files are trusted by Firecracker, so you must authenticate and encrypt them yourself. For RL this means a hot snapshot reused across a thousand trials can hand every trial the same session token and the same random seed. Decide deliberately which of those you want."
        },
        {
          "type": "p",
          "text": "Envd's snapshot layer shows the discipline in miniature, and I would copy it. `src/verity/envd/snapshots.py` stores a tar of the workspace plus a JSON manifest holding a per-file hash and a whole-tree hash, always restores from the tar, and re-verifies the hash afterwards. The manifest records an `EXCLUDED` list with a reason for every omission: caches, sockets, `/tmp`, mtimes and ownership, absolute paths, and \"processes, file descriptors, memory\", with the note that a trial must not inherit a running process. That last line is the honest statement of what a cold snapshot is. One of envd's three deliberately planted defects, `stale`, restores from the live source session instead of the tar, so trial two starts with trial one's output; the test that catches it fails when the defect is switched on, which proves the test can detect the problem."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Why reset by verification beats reset by cleaning",
          "text": "Say a warm-pool session has been used once and returned to the pool after a \"clean\" step that deletes `/workspace/out`. The agent had also written `~/.cache/tool/state.json`, which your cleaner does not know about. Trial B claims the session and passes in 4 turns where trials on fresh sessions need 11. Nothing errors. You see a mysteriously high pass rate for that task and a bimodal turn count. The envd approach would have caught it at claim time: put the pristine tree in, hash the result, compare to the task's expected manifest hash. A mismatch means destroy, not clean. The cost is one hash per claim; the saving is a whole class of results you can no longer trust."
        }
      ]
    },
    {
      "id": "wrapper-runner",
      "title": "Build it: a Docker wrapper and a trial runner",
      "blocks": [
        {
          "type": "p",
          "text": "We will build the smallest stack that survives a thousand trials: a shell wrapper that starts one hardened container and always cleans up after itself, and a Python runner that schedules trials with bounded concurrency, classifies outcomes, retries only what is safe to retry, and can be killed and restarted without losing or duplicating work. The contract between them is deliberately small. The wrapper exits 0 when it managed to run a trial to some conclusion and prints one JSON line describing it. The harness inside the container exits 0 when the agent finished, and 75 when it could not reach the model API."
        },
        {
          "type": "p",
          "text": "First the wrapper. Every flag is there for a named failure. The label and deadline are what the reaper will use later. The named volume (rather than a bind mount) means Docker populates `/workspace` from the image with correct ownership, and it also means the volume is a thing that can leak, so it is labelled and removed too."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "run-trial.sh. Read the flags against section 2 and the failure list in section 10. The trap guarantees removal even if the wrapper itself is interrupted; the reaper covers the case where the wrapper is killed with SIGKILL and no trap can run.",
          "source": "#!/usr/bin/env bash\n# usage: run-trial.sh RUN_ID TRIAL_ID IMAGE_WITH_DIGEST TIMEOUT_S OUT_DIR\nset -euo pipefail\nRUN_ID=$1; TRIAL_ID=$2; IMAGE=$3; TIMEOUT_S=$4; OUT=$5\nNAME=\"trial-${RUN_ID}-${TRIAL_ID}\"\nNETWORK=${NETWORK:-none}                 # \"none\" or the internal network with the proxy\nDEADLINE=$(( $(date +%s) + TIMEOUT_S + 120 ))\nmkdir -p \"$OUT\"\n\ncleanup() { docker rm -f -v \"$NAME\" >/dev/null 2>&1 || true\n            docker volume rm -f \"$NAME-work\" \"$NAME-logs\" >/dev/null 2>&1 || true; }\ntrap cleanup EXIT\ncleanup                                   # a previous attempt with the same name may remain\n\nLABELS=(--label rollout.run=\"$RUN_ID\" --label rollout.trial=\"$TRIAL_ID\"\n        --label rollout.deadline=\"$DEADLINE\")\ndocker volume create \"${LABELS[@]}\" \"$NAME-work\" >/dev/null\ndocker volume create \"${LABELS[@]}\" \"$NAME-logs\" >/dev/null\n\ndocker run -d --name \"$NAME\" \"${LABELS[@]}\" \\\n  --init \\\n  --user 10001:10001 --cap-drop ALL --security-opt no-new-privileges \\\n  --read-only --tmpfs /tmp:rw,size=256m \\\n  -v \"$NAME-work\":/workspace -v \"$NAME-logs\":/logs \\\n  --memory 4g --memory-swap 4g --cpus 2 --pids-limit 256 \\\n  --log-opt max-size=10m --log-opt max-file=2 \\\n  --network \"$NETWORK\" \\\n  -e TRIAL_ID=\"$TRIAL_ID\" -e TZ=UTC -e LC_ALL=C.UTF-8 -e PYTHONHASHSEED=0 \\\n  ${HTTPS_PROXY:+-e HTTPS_PROXY=\"$HTTPS_PROXY\"} \\\n  ${MODEL_TOKEN:+-e MODEL_TOKEN=\"$MODEL_TOKEN\"} \\\n  \"$IMAGE\" >/dev/null\n\nSTARTED=$(date +%s)\nTIMED_OUT=false\nif ! EXIT=$(timeout \"$TIMEOUT_S\" docker wait \"$NAME\"); then\n  TIMED_OUT=true; docker kill \"$NAME\" >/dev/null 2>&1 || true\n  EXIT=$(docker wait \"$NAME\" 2>/dev/null || echo 137)\nfi\nEXIT=${EXIT:-137}                          # empty if the daemon call itself failed\nOOM=$(docker inspect -f '{{.State.OOMKilled}}' \"$NAME\" 2>/dev/null || echo false)\n\ndocker cp \"$NAME:/logs/.\" \"$OUT/\" 2>/dev/null || true       # trajectory and verifier output\ndocker logs --tail 200 \"$NAME\" >\"$OUT/container.log\" 2>&1 || true\n\nprintf '{\"trial\":\"%s\",\"exit\":%s,\"timed_out\":%s,\"oom\":%s,\"seconds\":%s}\\n' \\\n  \"$TRIAL_ID\" \"$EXIT\" \"$TIMED_OUT\" \"$OOM\" \"$(( $(date +%s) - STARTED ))\""
        },
        {
          "type": "p",
          "text": "Three details are worth pausing on. `--memory-swap` equal to `--memory` disables swap, so a memory hog is killed instead of thrashing the host (Docker's docs: setting it equal to `--memory` disables swap for the container). Exit code 137 is 128 plus signal 9, and both our timeout kill and the kernel's OOM killer produce it, so the wrapper reads `State.OOMKilled` from `docker inspect` to tell them apart. Envd's `DockerProvider` faces the same ambiguity and resolves it with elapsed time: `exec` runs the shell under `timeout -s KILL` inside the container and treats a 137 that arrives at roughly the timeout as a timeout, reported as exit code 124. /logs is a named volume and not a tmpfs on purpose: `docker cp` reads a stopped container through its filesystem and its volumes, and a tmpfs mount is gone once the container exits, so the copy would silently return nothing. And the logs are copied out of the container before it is removed, because anything left inside the sandbox dies with it."
        },
        {
          "type": "p",
          "text": "Now the runner. Its identity rule is the most important line: a trial ID is a hash of the run, the task and the sample number, so a restart computes the same IDs and skips what already has a result. Results are one file per trial, written to a temp name and renamed, so a crash mid-write never leaves a half record."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "runner.py. Notice that only infrastructure outcomes are retried; an agent that fails, times out or runs out of memory is a result, and retrying it would bias the pass rate upward.",
          "source": "import hashlib, json, os, random, subprocess, time\nfrom concurrent.futures import ThreadPoolExecutor, as_completed\nfrom dataclasses import dataclass\nfrom pathlib import Path\nfrom threading import Lock\n\nHARNESS_NO_MODEL = 75          # contract with the harness: model API unreachable\nMAX_ATTEMPTS = 3\nRETRYABLE = {\"infra_error\"}\n\n\n@dataclass(frozen=True)\nclass TrialSpec:\n    run_id: str\n    task_id: str\n    sample: int\n    image: str                 # always name@sha256:...\n    timeout_s: int = 900\n\n    @property\n    def trial_id(self) -> str:\n        key = f\"{self.run_id}|{self.task_id}|{self.sample}\"\n        return hashlib.sha256(key.encode()).hexdigest()[:12]\n\n\nclass Store:\n    def __init__(self, root: Path):\n        self.root = root\n        root.mkdir(parents=True, exist_ok=True)\n\n    def path(self, trial_id: str) -> Path:\n        return self.root / f\"{trial_id}.json\"\n\n    def get(self, trial_id: str):\n        p = self.path(trial_id)\n        return json.loads(p.read_text()) if p.exists() else None\n\n    def put(self, trial_id: str, row: dict) -> None:\n        tmp = self.path(trial_id).with_suffix(\".tmp\")\n        tmp.write_text(json.dumps(row, sort_keys=True))\n        os.replace(tmp, self.path(trial_id))      # atomic on one filesystem\n\n\ndef classify(info: dict) -> str:\n    if info[\"oom\"]:\n        return \"oom\"                     # the agent used too much memory: a result\n    if info[\"timed_out\"]:\n        return \"agent_timeout\"           # a result, scored zero\n    if info[\"exit\"] == HARNESS_NO_MODEL:\n        return \"infra_error\"             # not the agent's fault\n    return \"finished\" if info[\"exit\"] == 0 else \"agent_crash\"\n\n\ndef attempt(spec: TrialSpec, out: Path) -> dict:\n    cmd = [\"./run-trial.sh\", spec.run_id, spec.trial_id, spec.image,\n           str(spec.timeout_s), str(out)]\n    try:\n        done = subprocess.run(cmd, capture_output=True, text=True,\n                              timeout=spec.timeout_s + 180)\n        info = json.loads(done.stdout.strip().splitlines()[-1])\n        info[\"outcome\"] = classify(info)\n    except (subprocess.TimeoutExpired, IndexError, json.JSONDecodeError, OSError) as e:\n        subprocess.run([\"docker\", \"rm\", \"-f\", \"-v\", f\"trial-{spec.run_id}-{spec.trial_id}\"],\n                       capture_output=True)       # the wrapper may not have cleaned up\n        info = {\"outcome\": \"infra_error\", \"why\": type(e).__name__}\n    return info\n\n\ndef run_trial(spec: TrialSpec, store: Store) -> dict:\n    if (cached := store.get(spec.trial_id)) is not None:\n        return cached                             # resume: already finished\n    history = []\n    for n in range(1, MAX_ATTEMPTS + 1):\n        info = attempt(spec, Path(\"out\") / spec.run_id / spec.trial_id / f\"a{n}\")\n        history.append(info[\"outcome\"])\n        if info[\"outcome\"] not in RETRYABLE:\n            break\n        time.sleep(min(60, 2 ** n) + random.random())   # jittered backoff\n    row = {**spec.__dict__, \"trial_id\": spec.trial_id, \"attempts\": history,\n           \"outcome\": history[-1], \"finished_at\": time.time()}\n    store.put(spec.trial_id, row)\n    return row\n\n\ndef run_all(specs, store: Store, concurrency: int, budget_usd: float, usd_per_trial: float):\n    spent, lock, rows = 0.0, Lock(), []\n\n    def guarded(spec):\n        nonlocal spent\n        with lock:\n            if spent + usd_per_trial > budget_usd:\n                return {\"trial_id\": spec.trial_id, \"outcome\": \"skipped_budget\"}\n            spent += usd_per_trial                 # reserve before launching\n        return run_trial(spec, store)\n\n    with ThreadPoolExecutor(max_workers=concurrency) as pool:\n        for fut in as_completed([pool.submit(guarded, s) for s in specs]):\n            rows.append(fut.result())\n    return rows"
        },
        {
          "type": "p",
          "text": "This is a teaching runner, not a product. It reserves budget optimistically per trial and does not refund trials that resumed from cache, and it submits every spec up front, which is fine for thousands and wasteful for millions. But the shape is right, and every piece maps to a production concern: bounded concurrency, idempotent IDs, a classification that separates the agent's failure from the infrastructure's, a retry budget, and a budget cap that stops the run rather than the invoice."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "What the author's envd control plane adds to this shape",
          "text": "`src/verity/envd/controlplane.py` is the same idea as a server on one machine. It has a warm pool, a concurrency cap with a bounded queue (the queue holds at most twice the cap, then it refuses with a 503 `capacity` error and a retry-after hint, \"refuse, never degrade\"), a lease table with a TTL measured from `last_seen` (renewed on every step and verify) and a hard cap measured from creation, and an orphan sweep that asks the provider for labelled containers no lease owns. A session that is still being destroyed still holds a slot, because the provider's own cap would otherwise be hit by the next waiter. It also exposes `/cp/stats` with pool depth, hit rate, queued, refused, reaped, orphan_reaped, dirty_pool and p50 and p95 for cold and warm starts. Built and tested on the local backend; the Docker path is code-complete with unit tests but its live run is pending Docker Desktop."
        }
      ]
    },
    {
      "id": "scale",
      "title": "A thousand rollouts: queueing, concurrency, retries, timeouts, reaping",
      "blocks": [
        {
          "type": "p",
          "text": "A runner has five jobs, and the reference observes that most home-grown ones do three. Concurrency with per-trial isolation. Retries that are safe because trial IDs are idempotent. Resumability, so a killed run continues instead of restarting. A budget cap that stops the run rather than the invoice. And records: one row per trial, with the trajectory stored outside the sandbox. The two people most often forgotten are resume and the budget cap, and they are the two you will be most grateful for at hour three."
        },
        {
          "type": "p",
          "text": "**Queueing and admission.** Decide what happens when demand exceeds capacity before it happens. The options are: block callers (simple, and a thousand blocked threads is a different problem), queue with a bound (what envd does), or refuse with a retry hint. Unbounded queues are the dangerous choice, because they convert overload into latency and then into timeouts that look like model failures. Pace creation as well: the Sandman paper (Amazon's sandbox service for agentic RL, as reported in its abstract) describes pacing creation requests and checking readiness precisely because a burst of ten thousand create calls overwhelms the control plane that is supposed to absorb it."
        },
        {
          "type": "p",
          "text": "**Timeouts at three levels.** A per-command timeout inside the sandbox (so a hung test does not eat the trial), a per-trial wall-clock timeout enforced by the runner and not by the agent, and a lease TTL enforced by the control plane for the case where the runner itself dies. Set the trial timeout from a measured distribution, a little above the p99 of healthy trials, so you separate \"slow\" from \"hung\". In Kubernetes, `activeDeadlineSeconds` on the Job is the trial timeout, and the docs note it takes precedence over `backoffLimit`: a Job retrying failed pods will not start more once the deadline passes."
        },
        {
          "type": "p",
          "text": "**Retries.** Retry only failures that say nothing about the agent: the sandbox failed to start, the model API was unreachable, the node was lost. Never retry an agent failure, timeout or OOM, because retrying until success is selection bias that inflates the pass rate. Use jittered exponential backoff so a thousand trials that failed together do not retry together. Record every attempt's outcome in the trial row, so a task with a 30% retry rate gets noticed."
        },
        {
          "type": "p",
          "text": "**Idempotent trials and resume.** Derive the trial ID from the run, the task and the sample index, write the result atomically, and make the runner skip IDs that already have results. Kubernetes tells you why this matters: a Job may start the same pod twice, and in an Indexed Job only the first pod to complete successfully counts. Your result writer should behave the same way, first successful write wins and later ones are discarded or flagged. Store generation (the trajectory) and grading (the verdict) as separate steps: AI21's account of running over 200,000 SWE-bench evaluations (as summarised by a secondary source; the reference cites it too) says separating generation from evaluation is what enabled resumability and analysis even when some runs failed. And a re-grade of stored patches then costs seconds of CPU instead of fresh trajectories."
        },
        {
          "type": "code",
          "lang": "yaml",
          "caption": "One Kubernetes Job per trial. Retries are the runner's job (backoffLimit 0), the deadline is the trial timeout, and the TTL cleans the finished Job and its pod. runtimeClassName names a gVisor class that your cluster must define; remove the line if it does not.",
          "source": "apiVersion: batch/v1\nkind: Job\nmetadata:\n  name: trial-r0412-3f9a1c2b7d10          # run + trial id; stable across resubmission\n  labels: {rollout.run: r0412, rollout.trial: 3f9a1c2b7d10}\nspec:\n  backoffLimit: 0\n  activeDeadlineSeconds: 1080              # trial timeout 900 s + setup slack\n  ttlSecondsAfterFinished: 600\n  template:\n    metadata:\n      labels: {rollout.run: r0412}\n    spec:\n      restartPolicy: Never\n      runtimeClassName: gvisor             # cluster-specific; omit if not installed\n      automountServiceAccountToken: false\n      containers:\n      - name: trial\n        image: registry.example.com/tasks/chunk-last@sha256:REPLACE_ME\n        securityContext:\n          runAsNonRoot: true\n          runAsUser: 10001\n          allowPrivilegeEscalation: false\n          readOnlyRootFilesystem: true\n          capabilities: {drop: [ALL]}\n        resources:\n          requests: {cpu: \"2\", memory: 4Gi, ephemeral-storage: 4Gi}\n          limits:   {cpu: \"2\", memory: 4Gi, ephemeral-storage: 4Gi}\n        env:\n        - {name: TRIAL_ID, value: 3f9a1c2b7d10}\n        volumeMounts:\n        - {name: logs, mountPath: /logs}\n      volumes:\n      - name: logs\n        emptyDir: {sizeLimit: 64Mi}"
        },
        {
          "type": "p",
          "text": "Requests equal to limits on both CPU and memory matters. The reference's one-line diagnosis for variable latency is that there were no CPU limits, only requests, so noisy neighbours made the same task take different times. The same applies to ephemeral storage: the reference lists \"disk full\" as a failure that appears at a thousand because logs were written inside the sandbox, and the fix is to ship them out and set a storage limit."
        },
        {
          "type": "p",
          "text": "**Reaping.** The reference says it bluntly: a cancelled run that leaves a sandbox alive is not a leak, it is a bill. Cleanup belongs to the service, not the client, so you need three layers. The runner destroys sandboxes it created. The provider has a lifetime bound (a TTL on the sandbox, a Job deadline). And an independent reaper, which does not trust either, finds anything labelled as yours whose deadline has passed. The script below is that third layer for Docker; it defaults to a dry run because a reaper with a wrong filter is a fast way to delete someone else's work."
        },
        {
          "type": "code",
          "lang": "python",
          "caption": "reaper.py. It trusts only labels and clocks. Run it from cron or a loop every minute; pass --apply to delete. Volumes get the same treatment because they are the leak nobody looks for.",
          "source": "import argparse, subprocess, time\n\ndef docker(*args: str) -> list[str]:\n    out = subprocess.run([\"docker\", *args], capture_output=True, text=True, check=True).stdout\n    return [line for line in out.splitlines() if line]\n\n\ndef expired(rows: list[str], now: float):\n    for row in rows:\n        name, deadline = row.split(\"\\t\")\n        if deadline.isdigit() and int(deadline) < now:\n            yield name, int(now - int(deadline))\n\n\ndef main() -> None:\n    ap = argparse.ArgumentParser()\n    ap.add_argument(\"--run-id\", help=\"limit to one run; default is every labelled sandbox\")\n    ap.add_argument(\"--apply\", action=\"store_true\", help=\"delete; default is a dry run\")\n    args = ap.parse_args()\n    label = f\"label=rollout.run={args.run_id}\" if args.run_id else \"label=rollout.run\"\n    now = time.time()\n\n    containers = docker(\"ps\", \"-a\", \"--filter\", label, \"--format\",\n                        '{{.Names}}\\t{{.Label \"rollout.deadline\"}}')\n    volumes = docker(\"volume\", \"ls\", \"--filter\", label, \"--format\",\n                     '{{.Name}}\\t{{.Label \"rollout.deadline\"}}')\n\n    for kind, rows, remove in (\n        (\"container\", containers, lambda n: [\"rm\", \"-f\", \"-v\", n]),\n        (\"volume\", volumes, lambda n: [\"volume\", \"rm\", n]),\n    ):\n        for name, overdue in expired(rows, now):\n            print(f\"{'reap' if args.apply else 'would reap'} {kind} {name} overdue {overdue}s\")\n            if args.apply:\n                subprocess.run([\"docker\", *remove(name)], capture_output=True)\n\n\nif __name__ == \"__main__\":\n    main()"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Envd plants three failures to prove its tests can see them",
          "text": "Envd's control plane has a switch (`ENVD_PLANTED` or a constructor argument) that turns on one deliberate defect at a time, and the corresponding test must fail when it is on. `leak` registers a lease only after the first step, so a client that dies during reset leaves a session nothing knows about (and disables the orphan sweep). `stale` restores a snapshot from the live source session, so trial two inherits trial one's output. `reaper` measures idleness from creation instead of last activity, so an active session is killed at the same moment as an abandoned one. Per `tasks/todo.md` (5.10b and checkpoint 5), all three planted failures are caught. Copy the method, not just the code: a reaper test that has never been seen to fail is a hope."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Scale numbers reported in the reference, with the caveat they carry",
          "text": "The reference cites two production accounts. Sandman (Amazon): 3.1M sandboxes for 122 training runs in two weeks, peak concurrency 11,858, and a 10,000-request burst where half the sandboxes were usable in 116 s and all in 308 s. AI21: 200,000+ SWE-bench evaluations with up to 8,000 parallel runs supported, from a design that separated generation from evaluation. I opened only secondary summaries of both (an abstract aggregator for Sandman, a Plushcap summary for AI21) and not the primary papers or posts, so treat the figures as reported, not verified. The detail that AI21 shared one environment per task across many trials is from the reference and I could not confirm it in the summary. The design lesson survives either way: the hard part at that scale is scheduling and cleanup, not the model."
        }
      ]
    },
    {
      "id": "observability",
      "title": "Observability: logs, traces and trajectory capture",
      "blocks": [
        {
          "type": "p",
          "text": "You cannot debug a thousand sandboxes by logging into them, because by the time you look they are gone. So everything you will want later has to be shipped out while the trial runs or captured as the trial ends. There are three layers and each answers a different question."
        },
        {
          "type": "list",
          "items": [
            "**The trial row** answers which trials ran, with what image, how long they took, and how they ended. One row per trial in a database or a file per trial, written by the runner, including every attempt's outcome and timings.",
            "**The trajectory** answers what the agent did: every model request and response, every tool call and its output, in order, with timestamps. It is the artefact you replay, re-grade and read when a score looks wrong. Store it outside the sandbox, keyed by trial ID.",
            "**Infrastructure signals** answer whether the farm is healthy: queue depth, active sandboxes, create latency p50 and p95, reaped and orphan counts, refusals, pool hit rate, host memory and disk. These are the numbers on your dashboard during a run."
          ]
        },
        {
          "type": "p",
          "text": "Envd's trajectory format is a good minimal model. Each episode is a JSONL stream that opens with a header line recording the contract version, backend, the determinism environment, and the SHA-256 of the starting workspace, and then one row per action and observation. The header is what makes a trajectory replayable, and the starting hash is what makes it comparable: two trials with different starting hashes were not the same task. The first line below is the real header from a stored envd episode (`results/envd/envd-after-trajectories.jsonl`, hash shortened); the second is a schematic step row showing the kind of fields a step carries."
        },
        {
          "type": "code",
          "lang": "json",
          "caption": "A trajectory header (real, from envd's results) and a step row (schematic). Notice that the header pins everything needed to reproduce the start state.",
          "source": "{\"record\":\"trajectory\",\"contract_version\":\"1.0.0\",\"backend\":\"local\",\"episode_id\":\"ep-b42fed3243\",\"task_id\":\"chunk-last\",\"started_at\":\"2026-12-12T17:25:05Z\",\"env\":{\"LC_ALL\":\"C\",\"PYTHONHASHSEED\":\"0\",\"TZ\":\"UTC\"},\"workspace_sha256\":\"c2d20515...a0f3\"}\n{\"record\":\"step\",\"episode_id\":\"ep-b42fed3243\",\"n\":1,\"action\":{\"kind\":\"patch\",\"diff\":\"--- a/chunking.py ...\"},\"observation\":{\"exit_code\":0,\"stdout_bytes\":312},\"t_ms\":1840}"
        },
        {
          "type": "p",
          "text": "For an inside-loop harness, stream the trajectory out as it is produced, to a mounted path that the wrapper copies out, or over a socket to a collector, instead of writing it once at the end. A sandbox that is OOM-killed at turn 31 should still give you 31 turns of evidence. Also capture the container's last lines of stdout and stderr (the wrapper above does `docker logs --tail 200`), the exit code, the OOM flag and the wall time. Those four facts classify most failures without opening anything else."
        },
        {
          "type": "code",
          "lang": "sql",
          "caption": "Two queries to run on the trial table before you trust any pass rate: where do trials end, per task, and how long do sandboxes take to become ready.",
          "source": "-- 1. Outcome mix per task: a task whose failures are mostly 'oom' or 'infra_error' is not measuring the agent\nSELECT task_id,\n       count(*)                                        AS n,\n       count(*) FILTER (WHERE outcome = 'finished')    AS finished,\n       count(*) FILTER (WHERE outcome = 'oom')         AS oom,\n       count(*) FILTER (WHERE outcome = 'agent_timeout') AS timed_out,\n       count(*) FILTER (WHERE outcome = 'infra_error') AS infra,\n       avg(array_length(attempts, 1))                  AS mean_attempts\nFROM trials\nWHERE run_id = 'r0412'\nGROUP BY task_id\nORDER BY count(*) FILTER (WHERE outcome IN ('oom', 'infra_error'))::float / count(*) DESC;\n\n-- 2. Start latency by hour: a creeping p95 usually means image pulls, not the runtime\nSELECT date_trunc('hour', started_at) AS hour,\n       percentile_cont(0.50) WITHIN GROUP (ORDER BY create_s) AS p50,\n       percentile_cont(0.95) WITHIN GROUP (ORDER BY create_s) AS p95\nFROM trials WHERE run_id = 'r0412' GROUP BY 1 ORDER BY 1;"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Label everything at creation so a bill can be explained",
          "text": "Modal's sandbox guide lets you attach up to 10 key-value tags to a sandbox, used for filtering with `Sandbox.list` and for cost attribution. Envd's Docker backend does the same with a `verity=1` container label, which is what lets a restarted control plane find containers a dead client left behind. Whatever the provider, put run ID, trial ID, task ID and a deadline on every sandbox at creation. Without them, cost attribution is guesswork and the reaper has nothing to filter on."
        }
      ]
    },
    {
      "id": "cost-capacity",
      "title": "Cost and capacity arithmetic, with the corrected numbers",
      "blocks": [
        {
          "type": "p",
          "text": "Write the cost down per trial, not at the end of the month. The reference gives the shape, and it is worth memorising because every design decision in this layer moves one of its terms."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Per-trial cost. Tokens are usually the largest term by far; the sandbox term is small but it is the one that grows without bound when something leaks.",
          "source": "cost = in_tokens * p_in + out_tokens * p_out\n     + seconds * (cpu_rate * cpus + mem_rate * GiB)\n     + storage + egress"
        },
        {
          "type": "p",
          "text": "First, a correction. The reference's concurrency arithmetic (Part 6.5, page 42) says a thousand rollouts at a 40-turn average and 20 seconds a turn is \"about 11 hours of agent time per rollout\" and \"11,000 hours in total\", then 110 hours at 100 concurrent. Those numbers do not follow from their own inputs. The right arithmetic is below, and the rest of this guide uses it."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Wall-clock arithmetic for a thousand rollouts, corrected",
          "text": "One rollout: 40 turns × 20 s = 800 s of agent time, which is 13.3 minutes (800 / 60 = 13.33), not 11 hours. A thousand rollouts: 1,000 × 800 s = 800,000 s, which is 222.2 hours (800,000 / 3,600 = 222.2), not 11,000 hours. At 100 concurrent: 222.2 / 100 = 2.22 hours, about 2 hours 13 minutes, not 110 hours. At 1,000 concurrent: 800 s, 13.3 minutes, plus whatever queueing and start-up add. The reference's conclusion still stands, and for a better reason than its numbers: at 1,000 concurrent sandboxes, every failure mode in section 10 is live at once, so this is a scheduling problem and not a model problem. The numbers above assume nothing about setup and grading; add them per trial."
        },
        {
          "type": "p",
          "text": "Now sizing. Say each trial holds a sandbox for 900 s (800 s of agent turns plus about 100 s for start-up, grading and copy-out), with 2 vCPU and 4 GiB. You want the thousand trials done in about an hour."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Capacity sizing for one hour",
          "text": "Sandbox time needed: 1,000 × 900 s = 900,000 s = 250 sandbox-hours. To finish in 1 hour you need about 250 sandboxes alive at once. Resources: 250 × 2 vCPU = 500 vCPU and 250 × 4 GiB = 1,000 GiB of memory. On hosts with 64 vCPU and 256 GiB, reserve about 10% for the OS and daemon, which leaves roughly 230 GiB, so 230 / 4 = 57 sandboxes per host by memory (memory is the binding constraint, since sandboxes are mostly waiting on the model). 250 / 57 = 4.4, so 5 hosts. CPU on each host would be 57 × 2 = 114 vCPU against 64 physical, a 1.8× overcommit. That is reasonable only because agent turns are dominated by model latency; measure CPU steal during a pilot before committing, because a test suite running in every sandbox at once breaks the assumption."
        },
        {
          "type": "p",
          "text": "Now money. Modal publishes its rates, which makes it a good worked example, with one catch the reference misses. The reference quotes $0.0000131 per core-second and $0.00000222 per GiB-second, which are Modal's standard container rates. Modal's pricing page, when I fetched it, says Sandboxes are billed at 3 times the list container rate: $0.00003942 per core-second and $0.00000667 per GiB-second, and notes that its \"core\" is a physical core (two vCPU). So the two-cent figure in the reference is the container price, and a Sandbox costs about three times that. I have not seen a dated rate card, so check the page before budgeting."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Cost of one trial and of a thousand, at both rates",
          "text": "Resources: 2 cores and 4 GiB, held 600 s (the reference's ten-minute example). Container rates: per second 2 × 0.0000131 + 4 × 0.00000222 = 0.0000262 + 0.00000888 = 0.00003508; times 600 = $0.0210, the reference's \"about two cents\". Sandbox rates: 2 × 0.00003942 + 4 × 0.00000667 = 0.00007884 + 0.00002668 = 0.00010552 per second; times 600 = $0.0633, about six cents. For our 900 s trial: container rates 0.00003508 × 900 = $0.0316; sandbox rates 0.00010552 × 900 = $0.0950. A thousand trials: $31.57 or $94.97. Tokens: the reference puts the total near $1,300 with about 98% in tokens, so back-solving gives about $1,274, or $1.27 per trial. Total per 1,000 at sandbox rates: 1,274 + 95 = $1,369, so the sandbox is 95 / 1,369 = 6.9%, not 2%. The conclusion barely moves: fewer, better turns and prompt caching on the system prompt beat any sandbox optimisation. The sandbox term matters because of what multiplies it: leaks and retries."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "What a leak costs, and why the lifetime cap is your friend",
          "text": "Suppose a cancelled run leaves 200 sandboxes alive over a weekend, 48 hours, at the sandbox rate: 0.00010552 × 3,600 = $0.380 per sandbox-hour; 200 × 48 = 9,600 sandbox-hours; 9,600 × 0.380 = $3,647. A provider-side lifetime cap bounds the damage: with a 5-minute lifetime (Modal's documented default maximum), the same 200 orphans cost 200 × (5/60) × 0.380 = $6.33. This is why you set the provider TTL even when you trust your reaper, and why you raise it per trial from a measured distribution and not globally to 24 hours \"just in case\"."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Retry arithmetic: what a 3% infrastructure failure rate costs",
          "text": "With up to 3 attempts and an independent 3% infrastructure failure per attempt, expected attempts per trial are 1 + 0.03 + 0.03² = 1.0309, so about 3.1% more sandbox time and tokens. Trials that fail all three: 0.03³ = 0.000027, which is 0.027 trials per thousand. The independence assumption is the weak part. Real failures are correlated: an API outage or a bad node takes out many trials in the same minute, and three attempts spaced a few seconds apart all land inside it. That is why the runner's backoff is jittered and grows, and why a production runner adds a circuit breaker that pauses new starts when the recent infrastructure failure rate crosses a threshold."
        },
        {
          "type": "p",
          "text": "Latency is part of the bill too, in turns. The reference cites Sandman's measurement of 2.0 ms median for a no-op command inside a sandbox, against 14.3 ms and 203.5 ms for two open-source managers (as reported; I did not read the paper). Multiply by 40 turns with several tool calls each and a 200 ms command path adds minutes per trial across a thousand-trial run, which is why the reference concludes that packaging is a latency decision. In an outside-loop design this is the exec round trip, and you should measure it for your provider."
        }
      ]
    },
    {
      "id": "failure-modes",
      "title": "How it fails, and a debugging walk-through",
      "blocks": [
        {
          "type": "p",
          "text": "The reference condenses the failures that appear at a thousand into one line each, and I find the list more useful with the mechanism attached. Slow starts happen because every sandbox pulls the image, so use snapshots or prewarm. 429s come from every pod downloading the dataset, so bake it into the image. Orphans come from the client owning cleanup, so use a TTL and a service-side reaper. Disk full comes from logs written inside the sandbox, so ship them out and set a storage limit. Variable latency comes from requests without limits, so set CPU and memory limits and not just requests. And a lost half-run comes from no resume path, so use idempotent trial IDs and store generation and grading separately."
        },
        {
          "type": "table",
          "caption": "Failure modes, how you know, and the fix.",
          "head": [
            "Failure",
            "What you see",
            "Root cause",
            "Fix"
          ],
          "rows": [
            [
              "Hung container",
              "Trial never returns; sandbox count above the cap; no output for minutes",
              "A command with no timeout, a deadlocked test, a wrapper killed so no cleanup ran",
              "Three timeout levels; `timeout -s KILL` inside; runner destroys on wrapper timeout; reaper by label"
            ],
            [
              "Leaked resources",
              "Provider list or `docker ps -a` larger than the runner's active count; disk growing; bill higher than expected",
              "Cancelled runs, crashed clients, unlabelled volumes, TTL missing",
              "Labels with deadline; service-side TTL; independent reaper; alert on `orphan_reaped` above zero"
            ],
            [
              "OOM",
              "Exit 137, `State.OOMKilled` true, trajectory ends abruptly; clustered on one task",
              "Limit too low for the task or an agent building a huge object",
              "Per-task memory in the task spec; record OOM as its own outcome; never retry it silently"
            ],
            [
              "Flaky network",
              "Harness exit 75 clustered in time; 429 or 5xx from the model gateway; timeouts at start",
              "Rate limits at concurrency, upstream outage, proxy misconfiguration",
              "Jittered backoff, a circuit breaker, a gateway with its own queue, a startup probe"
            ],
            [
              "Dirty reuse",
              "Pass rate too high for one task; bimodal turn counts",
              "A pooled sandbox reused without verification",
              "Hash the starting tree on every claim; destroy on mismatch"
            ],
            [
              "Disk full",
              "Writes fail mid-trial; node pressure; evictions",
              "Logs and caches inside the sandbox or Docker's json log driver unbounded",
              "`--log-opt max-size`, storage limits, ship logs out, volume cleanup"
            ]
          ]
        },
        {
          "type": "p",
          "text": "Now a walk-through. The evidence below is illustrative, not from a real run, but each command and field is real and each symptom is one I would expect to see. The run is `r0412`: 1,000 trials on one 64-vCPU, 256 GiB host, a concurrency cap of 48 (48 × 4 GiB = 192 GiB, with headroom), 13.3 minutes of agent time per trial. Expected throughput is 48 / 13.3 = 3.6 trials per minute, so after an hour you would expect roughly 200 finished. The dashboard shows 171 finished, about 2.9 per minute, and the gap is growing. One more fact: about 41 minutes ago someone restarted the runner with `kill -9` to pick up a config change. The run resumed from its stored results, as designed."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "The first look: the runner's own view against the daemon's view. Illustrative output.",
          "source": "runner:  active=48 queued=412 finished=171 refused=0\n$ docker ps -a --filter label=rollout.run=r0412 --format '{{.State}} {{.Status}}' | sort | uniq -c\n     48 running Up 3 minutes\n     11 running Up 41 minutes\n      2 created Created\n$ docker system df\nTYPE            TOTAL   ACTIVE   SIZE      RECLAIMABLE\nLocal Volumes   84      61       63.4GB    21.7GB (34%)"
        },
        {
          "type": "p",
          "text": "Read it before theorising. The runner believes 48 trials are active and the daemon has 48 young running containers, which agrees. It also has 11 running for 41 minutes against a 15-minute trial timeout, 2 in Created (acquisitions in flight, which is normal), and 23 volumes attached to no container (84 total, 61 attached). Two separate stories, and I take them cheapest check first. A third question, why 9 trials in this run ended as OOM, comes from the trial table and not from the daemon, because the wrapper has already removed those containers."
        },
        {
          "type": "p",
          "text": "**Story one: eleven containers older than any trial should be.** Hypothesis: hung containers, or containers the runner stopped tracking. Check: are they past their deadline label, and what are they doing."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Identify a suspect by its labels and what it is doing. Commands are real; the interpretation is in the comments.",
          "source": "docker inspect trial-r0412-9c1e0d4a77b2 \\\n  -f '{{.State.Status}} started={{.State.StartedAt}} deadline={{index .Config.Labels \"rollout.deadline\"}}'\n# running started=<41 min ago> deadline=<24 min ago>  -> past its deadline, so the lifecycle failed\n\ndocker top trial-r0412-9c1e0d4a77b2 | head\n# PID 1 is the harness, a child python process using CPU  -> the agent is still working, not hung\n\ngrep 9c1e0d4a77b2 runner.log | head -3\n# attempt 1 started 14:19, then the runner log ends: the runner was killed -9 at 14:20"
        },
        {
          "type": "p",
          "text": "The labels and the log settle it. The container is past its deadline and still running, and the agent inside it is not hung; it is simply unsupervised. The 900-second timeout lives in the wrapper (`timeout \"$TIMEOUT_S\" docker wait`), and `kill -9` on the runner took its process group, including these 11 wrappers. SIGKILL skips the `trap`, so nothing killed or removed the containers. They then kept consuming memory while the resumed runner worked through its queue and had not yet reached their trial IDs. Two root causes: the only enforcer of the deadline was a process that can die, and nothing independent was cleaning up. Fix both: give the harness its own deadline from the `rollout.deadline` value (a `timeout` around the entrypoint, so the container exits by itself), and run the reaper. Its dry run on this host would have listed exactly these 11 plus their volumes. When the resumed runner does reach those IDs, the wrapper's first `cleanup` call removes the old same-named container, which is why names derive from the stable trial ID."
        },
        {
          "type": "p",
          "text": "**Story two: nine trials ended as OOM.** Exit 137 is SIGKILL, which our timeout kill and the kernel's OOM killer both produce, so the exit code alone does not tell you which. The wrapper recorded `State.OOMKilled` before it removed each container, and the runner stored it as the outcome, so the answer is in the trial rows, one command away. Confirm against the host log."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Finding which task is responsible, from stored trial rows (the runner's Store writes one JSON file per trial), and confirming against the kernel log.",
          "source": "jq -r 'select(.outcome==\"oom\") | .task_id' store/*.json | sort | uniq -c\n#   9 etl-merge-large          (out of 12 samples of that task; the rest finished)\n\ndmesg -T | grep -i 'out of memory' | tail -2\n# Memory cgroup out of memory: Killed process 28811 (python) ... memory: usage 4194304kB, limit 4194304kB"
        },
        {
          "type": "p",
          "text": "All nine are real cgroup OOM kills, concentrated in one task. Nothing is wrong with the runner here; the task needs more memory than 4 GiB, and the harm is subtler than a crash. Our classifier correctly labels these `oom` and does not retry them, but if you had folded them into \"agent failed\" the task would show a pass rate (3 of 12, 25%) that measures a resource limit, not the agent. Raise the limit for that task in its spec (Harbor's `memory_mb` is the analogue), record the limit in the trial row, and re-run those samples. Keeping OOM as its own outcome is what made the problem visible in one command."
        },
        {
          "type": "p",
          "text": "**Story three: the burst of exit 75.** The throughput dip itself is explained by story one: the cap counted 48 live trials, but the daemon was running 59, so the host was memory-pressured and pulls and starts slowed. But the runner log also shows a burst of exit 75, so check it separately instead of assuming one cause."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "The runner log around the burst. Illustrative output; every line is the kind a runner should emit.",
          "source": "14:02:11 trial=a41f... attempt=1 outcome=infra_error why=harness_exit_75\n14:02:11 trial=0be7... attempt=1 outcome=infra_error why=harness_exit_75\n14:02:12 trial=77d3... attempt=1 outcome=infra_error why=harness_exit_75\n... 17 more between 14:02:11 and 14:02:38 ...\n14:02:41 gateway: 429 rate_limited (tokens_per_minute) concurrency=48\n14:03:20 trial=a41f... attempt=2 outcome=finished"
        },
        {
          "type": "p",
          "text": "Twenty exit-75 results in 27 seconds, all aligned with the gateway's 429. The model gateway hit a tokens-per-minute limit because 48 trials with long contexts were issuing requests together. The retry design did its job: attempt two succeeded about a minute later and the jittered backoff prevented a second stampede. What was missing is visibility and a cap: add a gateway-side queue or a token-rate limiter so the harness sees latency and not errors, track `infra_error` rate on the dashboard, and add the circuit breaker. If the same burst had hit a runner with no jitter, all 20 retries would have fired together and failed together."
        },
        {
          "type": "p",
          "text": "The method is the same each time, and it is the general debugging loop applied to this layer. Compare the runner's view with the provider's view, because the gap is where leaks live. Classify by cheap, durable signals (exit code, OOM flag, labels, deadline) before theorising. Make each hypothesis predict something you can check in one command. And fix the class of problem, not the instance: timeouts at every level, cleanup on every path, a reaper that does not trust anyone, a classifier that never merges the agent's failure with the machine's."
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Do not let a reaper or a retry hide a real problem",
          "text": "An orphan sweep that quietly cleans up after a bug turns a leak into a cost nobody sees. Alert when `orphan_reaped` is above zero in a healthy run, and treat it as a defect to fix, not as the reaper working. The same goes for retries: a task with a high retry rate is telling you about the environment. Envd's stats endpoint exposes `orphan_reaped`, `dirty_pool` and `refused` for exactly this reason."
        }
      ]
    },
    {
      "id": "ship-checklist",
      "title": "Shipping checklist, common mistakes, where to go next",
      "blocks": [
        {
          "type": "p",
          "text": "A pre-flight list for the first thousand-trial run. Each line is something I would want a colleague to have checked before I spend the money."
        },
        {
          "type": "list",
          "items": [
            "Images are referenced by digest, built from a hashed lockfile, with no tests or solutions in the agent-visible image, and every dependency and dataset baked in.",
            "A pilot of 20 trials ran on the real provider and measured start latency p50 and p95, memory high-water mark per task, and the exec round trip.",
            "Resource requests equal limits, for CPU, memory and storage, set per task and recorded in the trial row.",
            "Network is closed or allowlisted for the agent, with a separate policy for the verifier, and a startup probe proves it. The API key is not inside the sandbox.",
            "Timeouts exist at three levels: per command, per trial, and lease TTL or Job deadline. The trial timeout comes from a measured distribution.",
            "Trial IDs are deterministic, results are written atomically, and the runner skips finished IDs. You have killed the runner mid-run and restarted it once to prove it.",
            "Retries cover infrastructure failures only, with jittered backoff and a circuit breaker. Agent timeouts, crashes and OOMs are results.",
            "Every sandbox carries run, trial and task labels and a deadline, and an independent reaper has run in dry-run mode against the real environment.",
            "Trajectories and logs are shipped out of the sandbox as they are produced, and generation is stored separately from grading.",
            "A budget cap stops the run, estimated cost per trial is known from the cost formula, and someone is alerted on orphan and infrastructure-error counts."
          ],
          "ordered": true
        },
        {
          "type": "p",
          "text": "The mistakes I see most often, in order of how much damage they do. Retrying agent failures until success, which quietly inflates the pass rate. Leaving the network public because the task \"needs pip\", and then discovering the task depends on a package index that changed. Putting the API key into the sandbox environment. Treating `--privileged` or the Docker socket as a convenience for tasks that build images. Reusing a sandbox after \"cleaning\" it. Measuring a pass rate before looking at the outcome mix, so OOMs and infrastructure errors are counted as agent failures. And leaving cleanup to the client."
        },
        {
          "type": "p",
          "text": "Where to go next, by interest. For the grading side that runs in this infrastructure, read the guides on graders and reward hacking: much of what a verifier is allowed to see is a sandbox decision. For the harness loop itself, the environment-and-task-anatomy guide. In RL-Env, read `src/verity/providers/base.py` and `src/verity/envd/controlplane.py` side by side, run the planted-failure tests, and then finish what is still open: the Docker backend's live conformance run and a Docker bench, which `tasks/todo.md` lists as pending (3.3 and 5.9), and the E2B and Daytona adapters, which are stubs. A real bench row for Docker will teach you more about cold and warm starts than any table here, because the local backend's numbers are nearly flat (a session is a directory, so a warm pool has almost nothing to save)."
        },
        {
          "type": "callout",
          "tone": "note",
          "title": "If you only remember five things",
          "text": "1. Isolation strength trades against start time, and start time costs turns: pick the boundary by who wrote the code, not by brand. 2. A fresh, verified sandbox per trial is what makes samples independent; verify the start state, do not clean it. 3. Trial IDs must be idempotent, and retries cover infrastructure failures only. 4. Cleanup belongs to the service: labels, deadlines, provider TTLs and a reaper that trusts no one. 5. Write cost down per trial and size capacity with correct arithmetic: 1,000 rollouts at 800 s is 222 hours, not 11,000."
        }
      ]
    }
  ],
  "sources": [
    {
      "title": "From a failing trace to a number you trust (the reference PDF), Part 6: The infrastructure layer, pp. 41-43",
      "note": "Main source for the four-piece model, the seven image lines, network policy, the concurrency and cost formulas, and the failure list. Its p.42 arithmetic (11 hours, 11,000 hours) is corrected in this guide."
    },
    {
      "title": "gVisor documentation: What is gVisor",
      "url": "https://gvisor.dev/docs/",
      "note": "Opened. Sentry and Gofer, syscall interception, and the stated compatibility and performance trade-offs."
    },
    {
      "title": "Firecracker: Snapshot support",
      "url": "https://github.com/firecracker-microvm/firecracker/blob/main/docs/snapshotting/snapshot-support.md",
      "note": "Opened. What a snapshot contains, restore semantics, same-host constraints and the uniqueness warning for resumed clones."
    },
    {
      "title": "Agache et al., Firecracker: Lightweight Virtualization for Serverless Applications (NSDI 2020)",
      "url": "https://www.usenix.org/system/files/nsdi20-paper-agache.pdf",
      "note": "Opened (text extracted). Source of the under-5 MB overhead, under-125 ms boot and 150 microVMs per second per host claims, for the authors' configuration."
    },
    {
      "title": "Modal docs: Sandboxes",
      "url": "https://modal.com/docs/guide/sandbox",
      "note": "Opened. gVisor or microVM isolation, default 5-minute maximum lifetime, 24-hour timeout, idle_timeout, tags, billing at max of request and actual."
    },
    {
      "title": "Modal pricing",
      "url": "https://modal.com/pricing",
      "note": "Opened. Container and Sandbox per-second rates (Sandboxes at 3x list) and volume price, undated; check before budgeting."
    },
    {
      "title": "E2B documentation",
      "url": "https://docs.e2b.dev/",
      "note": "Opened the overview and the sandbox lifetime page: Linux VM per sandbox, pause saves filesystem and memory, 24-hour Pro and 1-hour Hobby maximum lifetime as documented."
    },
    {
      "title": "Daytona docs: Sandboxes",
      "url": "https://www.daytona.io/docs/en/sandboxes/",
      "note": "Opened. Default and maximum resources, container and Linux VM snapshot classes, tag or digest requirement for custom images. The page excerpt did not include lifecycle intervals or network limits."
    },
    {
      "title": "Harbor documentation: tasks, task.toml configuration, running jobs",
      "url": "https://docs.harborframework.com/tasks/configuration",
      "note": "Opened the overview, the configuration reference and run-a-job page. Task layout, network_mode and allowed_hosts, timeouts, and the -n, -k, -r and -e flags."
    },
    {
      "title": "Kubernetes docs: Jobs",
      "url": "https://kubernetes.io/docs/concepts/workloads/controllers/job/",
      "note": "Opened. activeDeadlineSeconds precedence over backoffLimit, ttlSecondsAfterFinished, and the statement that a program may be started twice."
    },
    {
      "title": "Docker docs: resource constraints and docker run reference",
      "url": "https://docs.docker.com/engine/containers/resource_constraints/",
      "note": "Opened both. --memory-swap semantics, OOM behaviour, and confirmation of --init, --pids-limit, --read-only, --tmpfs, --cap-drop and no-new-privileges. The State.OOMKilled field is standard in docker inspect but was not shown on the pages I opened."
    },
    {
      "title": "Epoch AI: Run SWE-bench evaluations with Docker",
      "url": "https://epoch.ai/blog/swebench-docker",
      "note": "Opened. Layer-caching problems, image size figures and the published registry; numbers are Epoch's as reported."
    },
    {
      "title": "AI21: How to scale agentic evaluation, lessons from 200,000 SWE-bench runs (via Plushcap summary)",
      "url": "https://www.plushcap.com/content/ai21-labs/blog/ai21-labs-how-to-scale-agentic-evaluation-lessons-from-200000-swe-bench-runs",
      "note": "Opened a secondary summary only, not the original post. Used for the 200,000 evaluations, 8,000 parallel runs and generation-versus-evaluation split."
    },
    {
      "title": "Sandman: A Sandbox Service for Production Agentic Reinforcement Learning (via aggregator abstract)",
      "url": "https://deeplearn.org/arxiv/860818/sandman:-a-sandbox-service-for-production-agentic-reinforcement-learning",
      "note": "Seen as a search-result abstract only; the full paper was not read. Figures are as reported in that abstract and the reference."
    },
    {
      "title": "RL-Env (the author's repository): providers, envd control plane and snapshots",
      "note": "Read locally: src/verity/providers/base.py, docker.py, hosted.py; src/verity/envd/controlplane.py, snapshots.py; tasks/todo.md; reports/bench.md. Built versus planned is labelled from tasks/todo.md."
    }
  ]
}
