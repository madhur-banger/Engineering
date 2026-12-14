import type { Guide } from '../guide-schema'

export const guide: Guide = {
  "slug": "agent-sandboxing",
  "intro": "An agent that can run code or drive a browser is a program that takes instructions from a language model and from whatever text it reads on the way, and then does things on a real computer. A sandbox is the boundary that decides how bad that can get. This guide covers why you need one, the isolation options and what each really protects against (hardened containers, gVisor, Firecracker microVMs, hosted sandbox services, WebAssembly), the controls that matter more than the choice of technology (no network or a strict egress allowlist, a scoped filesystem, resource limits, ephemeral environments, no secrets inside), the code-interpreter pattern, browser agents built on Playwright (accessibility tree versus screenshots), computer-use agents, human takeover, and snapshots. The build section is a real ephemeral no-network runner with fifteen escape-attempt tests. Docker is installed on the machine I used but its daemon was not running, so the container backend is shown as code that I did not execute, while the runner I did execute uses a macOS Seatbelt profile, resource limits and a watchdog, and I report exactly which controls that demonstrates and which it cannot. It builds on the sandbox-infra guide in Vertical 3, which covers sandbox providers and rollout infrastructure at scale.",
  "readingMinutes": 80,
  "sections": [
    {
      "id": "why-sandbox",
      "title": "Why sandbox: two different threats, one boundary",
      "blocks": [
        {
          "type": "p",
          "text": "In the course's \"Agent = Model + Harness\" picture, the sandbox is a harness component that bounds what the model's actions can touch. The syllabus tags this topic **Medium-High priority** and adds the qualifier that matters: essential if your agent runs code or touches the web, skippable for pure chat or retrieval agents. If your agent only calls a few typed API tools you control, your risk lives in those tools' permissions (see the reliability guide) and not here. The moment the agent can run a shell command, execute generated code, or load arbitrary pages, you need an isolation boundary."
        },
        {
          "type": "p",
          "text": "There are two threats and it helps to keep them apart. **Untrusted code**: code the model writes is code nobody reviewed. It may be wrong (delete the wrong directory, fork-bomb itself while testing a retry loop, allocate until the machine swaps), or it may be doing what an attacker induced. **Untrusted instructions**: a web page, a PDF, an issue comment or a tool result can contain text that the model treats as an instruction. This is prompt injection, and it means that even an agent running only trusted code can be steered to use its capabilities against you. Isolation cannot stop the model being fooled. It limits what a fooled model can reach: files, credentials, the internal network, the open internet."
        },
        {
          "type": "p",
          "text": "Anthropic's engineering post on sandboxing Claude Code makes the pairing explicit. It describes two OS-level boundaries, filesystem isolation (limit the agent to specific directories, so a prompt-injected agent cannot modify sensitive system files) and network isolation (limit it to approved servers, so it cannot leak sensitive data or download malware), and says both are required: without network isolation a compromised agent could steal files such as SSH keys, and without filesystem isolation it could escape the sandbox and gain network access. It also reports that in internal usage sandboxing \"safely reduces permission prompts by 84%\" (Anthropic engineering blog; the figure is the vendor's own, as reported). That second point is the practical payoff: a good sandbox is what lets you stop asking a human to approve every command, because the worst case of each command is bounded."
        },
        {
          "type": "terms",
          "items": [
            {
              "term": "Sandbox",
              "meaning": "An isolated environment where untrusted code runs with limited access to files, network, processes and hardware. The word covers everything from a process with a syscall filter to a full virtual machine."
            },
            {
              "term": "Isolation boundary",
              "meaning": "The line that code inside cannot cross without help from outside. Its strength is the size and quality of the code you trust on the other side: a shared kernel is a bigger trusted surface than a hypervisor."
            },
            {
              "term": "Container escape",
              "meaning": "Code inside a container gaining access to the host, usually through a kernel vulnerability or misconfiguration, because containers share the host's kernel."
            },
            {
              "term": "MicroVM",
              "meaning": "A minimal virtual machine with its own guest kernel and very few emulated devices, built to start quickly and expose little attack surface."
            },
            {
              "term": "Egress allowlist",
              "meaning": "A list of destinations the sandbox may connect to; everything else is blocked. 'No network' is the empty allowlist."
            },
            {
              "term": "Ephemeral",
              "meaning": "Created for one task and destroyed afterwards, so nothing persists and nothing leaks between tasks."
            },
            {
              "term": "Prompt injection",
              "meaning": "Text in data the model reads that the model follows as if it were a command from the user."
            },
            {
              "term": "Accessibility tree",
              "meaning": "The structured, semantic version of a page (roles, names, states) that browsers build for screen readers; agents can read it instead of pixels."
            },
            {
              "term": "Computer use",
              "meaning": "An agent loop that looks at screenshots of a desktop and issues mouse and keyboard actions."
            },
            {
              "term": "Snapshot / checkpoint",
              "meaning": "A saved copy of sandbox state (disk, sometimes memory) that can be restored later."
            }
          ]
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "A sandbox is not a prompt-injection defence",
          "text": "Isolation limits the damage; it does not stop the agent from being manipulated. An agent with a browser and your logged-in session can still do harm inside the sandbox's permitted scope: submit forms, post messages, spend money. The controls in this guide (no secrets inside, egress allowlist, human confirmation for consequential actions) are what bound that, together with the least-privilege and approval rules in the reliability guide. OWASP's Excessive Agency entry lists the root causes as excessive functionality, excessive permissions and excessive autonomy, and recommends avoiding broad tools such as arbitrary shell access where a narrow tool would do. When a narrow tool will do the job, prefer it to a sandboxed shell."
        }
      ]
    },
    {
      "id": "isolation-options",
      "title": "Isolation options and the real trade-off",
      "blocks": [
        {
          "type": "p",
          "text": "The syllabus asks you to know the trade-off between startup speed and isolation strength. Here is the ladder from lightest to heaviest, with only the claims I could verify from primary sources. For provider-by-provider comparison, pricing and operational detail at scale, read the `providers` and `isolation` sections of the sandbox-infra guide in Vertical 3; I do not repeat them."
        },
        {
          "type": "table",
          "caption": "Isolation options compared; blanks are things I did not verify, not things that are absent",
          "head": [
            "Option",
            "What the boundary is",
            "Strength and cost, from the docs I read",
            "Reach for it when"
          ],
          "rows": [
            [
              "Hardened container (Docker or similar)",
              "Namespaces and cgroups on the host's own kernel, tightened with dropped capabilities, read-only root, seccomp, a non-root user, resource limits",
              "Starts fastest and has the best compatibility. The kernel is shared, so a kernel bug is an escape path. Docker's docs document the memory, swap and CPU flags and that on out-of-memory the kernel kills processes inside the container",
              "Code is written by your own agent for your own tasks, you trust the host kernel's patch level, and you want speed. Add gVisor or a VM when the code is less trusted"
            ],
            [
              "gVisor",
              "A user-space application kernel (the Sentry) that services the app's system calls, plus a file proxy (the Gofer); runs as an OCI runtime (runsc) under Docker or Kubernetes",
              "gVisor's docs say the Sentry does not pass system calls through to the host kernel, which shrinks the host-kernel attack surface, and also say the price is reduced application compatibility and higher per-system-call overhead, with poor performance for syscall-heavy workloads",
              "You run untrusted code on shared Kubernetes nodes and want a stronger boundary than plain containers without managing VMs, and your workload is compute-bound rather than syscall-bound"
            ],
            [
              "Firecracker microVM",
              "A KVM-based virtual machine with its own guest kernel; the VMM process is confined by a jailer (cgroup, namespace isolation, dropped privileges) and seccomp filters",
              "The README describes it as built for secure, multi-tenant, minimal-overhead execution and says security depends on a well-configured Linux host. It gives no startup or memory figures; consult the project's specification before quoting numbers",
              "Multi-tenant or genuinely hostile code, where a guest kernel plus a hypervisor boundary is worth the operational weight. This is the design hosted sandboxes commonly build on"
            ],
            [
              "Hosted sandbox service (E2B, Modal sandboxes and others)",
              "Someone else's isolation and fleet, behind an SDK",
              "E2B's documentation describes a sandbox as a fast, secure Linux VM created on demand that you can pause and resume, with pausing saving filesystem and memory. It does not state the isolation technology or startup time on the page I read",
              "You want to ship, not operate a fleet. You pay per use and accept data leaving your network. Check where code and files live and what logs are retained"
            ],
            [
              "WebAssembly runtime (Pyodide, Wasmtime and similar)",
              "A language-level sandbox: the module has no syscalls or files except what the host passes in",
              "Pyodide runs Python in a browser or Node.js; its usage page does not list limitations, so check the docs for native-package and threading support. Fast to start and a small surface, but you only get what compiles to WebAssembly",
              "Short, pure computation on data you hand in (formulas, parsing, small analysis) where you want no OS at all"
            ]
          ]
        },
        {
          "type": "p",
          "text": "Two points the table cannot show. **The boundary only matters if the controls inside it are set.** A Firecracker VM with outbound internet and your cloud credentials mounted is a worse sandbox than a hardened container with neither. Choose the technology from the threat, then spend most of your effort on the controls in the next section. **Startup speed decides your design.** If a fresh sandbox takes seconds, you will be tempted to reuse one across tasks, which breaks the ephemeral property and lets one task read another's data. The usual way out is to keep a warm pool of pristine sandboxes, take one per task, and destroy it, or to restore from a snapshot (see the snapshots section), not to reuse a dirty environment."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: what the main primary sources say about the weak points",
          "text": "gVisor's own documentation is candid about the cost: \"gVisor does not presently implement every system call, /proc file, or /sys file so some incompatibilities may occur\", and the design \"comes at the price of reduced application compatibility and higher per-system call overhead\" (gVisor docs, which I read). Firecracker's README states that overall security depends on a well-configured host and points to a production host setup guide. Anthropic's Claude Code engineering post concludes you need both filesystem and network isolation rather than either one. The common thread is that each source names the limit of its own mechanism. If a vendor page claims a sandbox is simply secure, treat that as marketing and ask what is shared (kernel, network, storage, credentials) and who patches it."
        }
      ]
    },
    {
      "id": "controls",
      "title": "The controls that matter more than the technology",
      "blocks": [
        {
          "type": "p",
          "text": "The syllabus lists five controls. Treat them as a checklist you must be able to show a test for."
        },
        {
          "type": "list",
          "ordered": false,
          "items": [
            "**No network by default, or a strict egress allowlist.** The network is how data leaves and how malware arrives. Start from none; add destinations deliberately, by name, with a reason. Remember DNS: a sandbox that can resolve arbitrary names can leak data in the queries, so resolution should be blocked or go through a resolver you control.",
            "**Read-only or scoped filesystem.** Give the code one writable working directory and nothing else, mount inputs read-only, and keep the root filesystem read-only. A sibling sandbox's directory, your home directory and the host's secrets must be unreachable.",
            "**CPU, memory, process and time limits.** Set all four plus an output cap. Time needs a wall-clock watchdog because a program that sleeps uses no CPU. Memory needs a hard limit enforced by the kernel where you can get it (Docker's `--memory` with `--memory-swap` equal to it gives no swap, so the program cannot thrash the host), and a watchdog where you cannot. Process count needs a limit so a fork bomb cannot exhaust the host.",
            "**Ephemeral environments, destroyed after use.** One task, one sandbox, then delete. This removes whole classes of cross-task leakage and persistent compromise.",
            "**Secrets never placed inside.** Anything inside the sandbox is readable by code inside the sandbox. If the code needs to call an authenticated API, call it from outside through a narrow tool that holds the credential, or inject a short-lived, narrowly scoped token. An environment variable inside the sandbox is a secret you have given to the model."
          ]
        },
        {
          "type": "code",
          "lang": "python",
          "source": "def docker_argv(workdir: str, name: str, mem_mb=256, cpus=1.0, pids=64, image=\"python:3.12-slim@sha256:<pin-me>\"):\n    \"\"\"The same policy as a hardened container. Flag names verified against Docker docs where the\n    docs list them (--memory, --memory-swap, --cpus, --cap-drop, --user); --network none, --read-only,\n    --pids-limit, --tmpfs, no-new-privileges are standard flags that the pages I opened did not list.\"\"\"\n    return [\"docker\", \"run\", \"--rm\", \"--name\", name,\n            \"--network\", \"none\", \"--read-only\", \"--tmpfs\", \"/tmp:rw,noexec,size=16m\",\n            \"--memory\", f\"{mem_mb}m\", \"--memory-swap\", f\"{mem_mb}m\", \"--cpus\", str(cpus),\n            \"--pids-limit\", str(pids), \"--cap-drop\", \"ALL\", \"--security-opt\", \"no-new-privileges\",\n            \"--user\", \"65534:65534\", \"-v\", f\"{workdir}:/work:ro\", \"-w\", \"/work\",\n            image, \"python\", \"-I\", \"/work/main.py\"]\n\n\ndef seatbelt_profile(workdir: str) -> str:\n    \"\"\"Allow-by-default is simplest to run Python; every escape route we care about is denied.\"\"\"\n    return f\"\"\"(version 1)\n(allow default)\n(deny network*)\n(deny process-fork)\n(deny file-read* (subpath \"/Users\") (subpath \"/private/var/folders\") (subpath \"/private/tmp\"))\n(deny file-write*)\n(allow file-write* (subpath \"{workdir}\") (literal \"/dev/null\"))\n(allow file-read* (subpath \"{workdir}\"))\n\"\"\"",
          "caption": "The two policies as code, extracted from runner.py. docker_argv() is the production shape and was NOT executed here because the Docker daemon was not running; the flag set is the policy. seatbelt_profile() is the macOS equivalent that I did execute: network and fork denied, reads of home and temp directories denied, writes denied everywhere except the working directory."
        },
        {
          "type": "p",
          "text": "A note on what I verified for the Docker flags. The Docker documentation pages I opened list `--memory`, `--memory-swap` (and what combinations mean: equal to `--memory` means no swap), `--cpus`, `--cap-drop` and `--user`, and say that on out-of-memory the kernel kills processes in the container. The pages I opened did not list `--network none`, `--read-only`, `--tmpfs`, `--pids-limit` or `--security-opt no-new-privileges`; these are long-standing Docker options, but confirm them against `docker run --help` on your version rather than trusting my memory. The `image@sha256:<pin-me>` placeholder is deliberate: pin images by digest so a tag cannot change under you."
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Deny-lists leak; allow-lists do not",
          "text": "My macOS profile starts from \"allow everything\" and denies specific things, because that is the quickest way to get a Python interpreter running under Seatbelt. It means every path I did not think to deny is readable (for example `/etc`). A container image is the opposite and better by construction: the filesystem contains only what you built into it. For anything beyond a demo, build from an allowlist (container, microVM) rather than hand-maintaining a deny-list, and test the deny-list approach as I do below, with controls that prove each attack is real."
        }
      ]
    },
    {
      "id": "code-interpreter",
      "title": "The code interpreter pattern",
      "blocks": [
        {
          "type": "p",
          "text": "The pattern is simple and powerful. Instead of giving the model a hundred narrow tools, give it one: \"run this code\". The model writes a program, the sandbox executes it, and stdout, stderr, the exit status and any files it produced come back as the tool result. The model reads the result and either answers or writes the next program. This is how agents do data analysis, charting, file conversion and exact arithmetic, where text generation is unreliable and code is not. It is also how they recover from their own mistakes, because the traceback is exactly the feedback they need."
        },
        {
          "type": "p",
          "text": "Four details separate a toy from a service. **The result is untrusted text going into the model**, so truncate it (it costs tokens and can carry injected instructions) and label it as tool output. **Failure must be legible**: a missing library, a syntax error and a killed process are different situations and the model should see which, as short messages, not a 400-line trace. **Bound the loop**: a step budget and loop detection exist for this reason; an agent that keeps writing the same broken program is the loop failure from the reliability guide, now with a sandbox bill. **State between runs is a choice.** A stateless runner is simplest and safest (each run starts clean and the model passes data explicitly); a stateful kernel feels nicer for exploration but accumulates hidden state and needs a snapshot or reset strategy."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "\"\"\"Code interpreter pattern with a scripted FakeModel: model writes code, sandbox runs it, result goes back.\"\"\"\nimport signal\n\nfrom runner import run_code\n\nMAX_OUTPUT_TO_MODEL = 2000          # tool output is untrusted text AND costs tokens: truncate it\n\n\nclass FakeModel:\n    def __init__(self, script):\n        self.script, self.seen = list(script), []\n\n    def write_code(self, observation: str) -> str | None:\n        self.seen.append(observation)\n        return self.script.pop(0) if self.script else None\n\n\ndef observation_for(r) -> str:\n    if r.killed:\n        return f\"[sandbox killed the program: {r.killed} after {r.wall_s}s]\"\n    if r.exit_code is not None and r.exit_code < 0:\n        return f\"[program died from {signal.Signals(-r.exit_code).name}: a resource limit was hit]\"\n    text = (r.stdout if r.exit_code == 0 else r.stderr.strip().splitlines()[-1] if r.stderr.strip() else \"\")\n    return f\"[exit {r.exit_code}] \" + text[:MAX_OUTPUT_TO_MODEL]\n\n\ndef solve(model, question: str, max_runs: int = 4) -> str:\n    obs = question\n    for i in range(max_runs):                       # a step budget, as in the reliability guide\n        code = model.write_code(obs)\n        if code is None:\n            break\n        r = run_code(code, timeout_s=3, cpu_s=2)\n        obs = observation_for(r)\n        print(f\"run {i + 1}: {obs[:90]!r}\")\n        if r.exit_code == 0:\n            return obs\n    return \"[gave up: escalate to a human]\"\n\n\nif __name__ == \"__main__\":\n    script = [\n        \"import pandas as pd\\nprint(pd.DataFrame({'a':[1,2]}).sum())\",                       # missing library\n        \"rows=[3,1,4,1,5,9,2,6]\\nprint(sum(rows)/len(rows)\\n\",                              # syntax error\n        \"rows=[3,1,4,1,5,9,2,6]\\nprint(sum(rows)/len(rows))\",                               # correct\n    ]\n    print(\"final:\", solve(FakeModel(script), \"mean of [3,1,4,1,5,9,2,6]\"))\n    print(\"infinite loop:\", solve(FakeModel([\"while True: pass\"] * 4), \"go\"))",
          "caption": "interpreter_loop.py in full. A scripted FakeModel writes three programs: the first imports a library the sandbox image does not have, the second has a syntax error, the third is right. observation_for() turns the runner's Result into a short message; a negative exit code is mapped to the signal name so the model learns a resource limit was hit."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "run 1: \"[exit 1] ModuleNotFoundError: No module named 'pandas'\"\nrun 2: \"[exit 1] SyntaxError: '(' was never closed\"\nrun 3: '[exit 0] 3.875\\n'\nfinal: [exit 0] 3.875\n\nrun 1: '[program died from SIGXCPU: a resource limit was hit]'\nrun 2: '[program died from SIGXCPU: a resource limit was hit]'\nrun 3: '[program died from SIGXCPU: a resource limit was hit]'\nrun 4: '[program died from SIGXCPU: a resource limit was hit]'\ninfinite loop: [gave up: escalate to a human]",
          "caption": "Real output on this machine. The first two failures are repaired from the error text alone. The second scenario, `while True: pass` four times, is killed by the CPU limit each time (SIGXCPU) and the loop gives up after its budget of 4 runs instead of running forever."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: what hosted code-interpreter products give you",
          "text": "E2B's documentation describes its product as isolated cloud sandboxes where AI agents execute code, process data and run tools, each a Linux VM created on demand that can be paused and resumed (E2B docs, which I read; the page did not state the isolation technology, startup time or session limit). The shape matches the pattern above: create a sandbox, run code, read results, kill it. If you buy rather than build, the checklist is the control list in the previous section: egress policy, where files live, how long sandboxes persist, what is logged, how secrets are injected. I did not test any hosted service for this guide."
        }
      ]
    },
    {
      "id": "build-it",
      "title": "Build it: an ephemeral no-network runner with escape-attempt tests",
      "blocks": [
        {
          "type": "p",
          "text": "The syllabus's use case is a sandbox service with an API that starts an ephemeral container with no network, runs agent-written code under CPU, memory and time limits, and returns the output, plus tests that try to escape and confirm they fail. Here is what I built and what I could honestly run."
        },
        {
          "type": "list",
          "ordered": false,
          "items": [
            "**Executed:** `runner.py`, a subprocess runner for macOS (Darwin 24.6, Python 3.12) with a Seatbelt profile (`sandbox-exec`) denying network and fork and confining reads and writes, `RLIMIT_CPU` and `RLIMIT_FSIZE` limits, a wall-clock and output-size and memory watchdog, a scrubbed environment, a fresh working directory per run that is deleted afterwards, and the child in its own process group so the whole tree is killed.",
            "**Written, not executed:** `docker_argv()`, the same policy as a hardened `docker run`. The Docker CLI is installed but the daemon was not running, so no container was started. A unit test asserts the flag set is complete; it does not prove Docker enforces it.",
            "**Not demonstrated:** gVisor, Firecracker and any hosted service. The Seatbelt profile uses a macOS facility that its own man page marks DEPRECATED; it works, and it is a stand-in for a Linux sandbox, not a recommendation for production."
          ]
        },
        {
          "type": "code",
          "lang": "python",
          "source": "\"\"\"Ephemeral, no-network code runner. Two backends behind one function:\n  - docker_argv(): the production shape (needs a Docker daemon; NOT executed on this machine)\n  - run_code(): subprocess + macOS Seatbelt profile + rlimits + watchdog (executed here)\n\"\"\"\nimport os\nimport resource\nimport shutil\nimport signal\nimport subprocess\nimport sys\nimport tempfile\nimport time\nfrom dataclasses import dataclass\nfrom pathlib import Path\n\n\n@dataclass\nclass Result:\n    exit_code: int | None\n    stdout: str\n    stderr: str\n    killed: str | None      # None | \"timeout\" | \"memory\" | \"output\"\n    wall_s: float\n\n\ndef docker_argv(workdir: str, name: str, mem_mb=256, cpus=1.0, pids=64, image=\"python:3.12-slim@sha256:<pin-me>\"):\n    \"\"\"The same policy as a hardened container. Flag names verified against Docker docs where the\n    docs list them (--memory, --memory-swap, --cpus, --cap-drop, --user); --network none, --read-only,\n    --pids-limit, --tmpfs, no-new-privileges are standard flags that the pages I opened did not list.\"\"\"\n    return [\"docker\", \"run\", \"--rm\", \"--name\", name,\n            \"--network\", \"none\", \"--read-only\", \"--tmpfs\", \"/tmp:rw,noexec,size=16m\",\n            \"--memory\", f\"{mem_mb}m\", \"--memory-swap\", f\"{mem_mb}m\", \"--cpus\", str(cpus),\n            \"--pids-limit\", str(pids), \"--cap-drop\", \"ALL\", \"--security-opt\", \"no-new-privileges\",\n            \"--user\", \"65534:65534\", \"-v\", f\"{workdir}:/work:ro\", \"-w\", \"/work\",\n            image, \"python\", \"-I\", \"/work/main.py\"]\n\n\ndef seatbelt_profile(workdir: str) -> str:\n    \"\"\"Allow-by-default is simplest to run Python; every escape route we care about is denied.\"\"\"\n    return f\"\"\"(version 1)\n(allow default)\n(deny network*)\n(deny process-fork)\n(deny file-read* (subpath \"/Users\") (subpath \"/private/var/folders\") (subpath \"/private/tmp\"))\n(deny file-write*)\n(allow file-write* (subpath \"{workdir}\") (literal \"/dev/null\"))\n(allow file-read* (subpath \"{workdir}\"))\n\"\"\"\n\n\ndef _rss_mb(pid: int) -> float:\n    out = subprocess.run([\"ps\", \"-o\", \"rss=\", \"-p\", str(pid)], capture_output=True, text=True).stdout.strip()\n    return int(out) / 1024 if out else 0.0\n\n\ndef run_code(code: str, *, timeout_s=5.0, cpu_s=3, mem_mb=256, max_out=64_000, fsize_mb=5) -> Result:\n    workdir = os.path.realpath(tempfile.mkdtemp(prefix=\"sbx-\"))\n    try:\n        Path(workdir, \"main.py\").write_text(code)\n        Path(workdir, \"profile.sb\").write_text(seatbelt_profile(workdir))\n\n        def limits():                                    # runs in the child before exec\n            resource.setrlimit(resource.RLIMIT_CPU, (cpu_s, cpu_s))\n            resource.setrlimit(resource.RLIMIT_FSIZE, (fsize_mb << 20,) * 2)\n            resource.setrlimit(resource.RLIMIT_CORE, (0, 0))\n\n        env = {\"PATH\": \"/usr/bin:/bin\", \"HOME\": workdir, \"LANG\": \"C.UTF-8\"}   # nothing inherited\n        t0 = time.monotonic()\n        p = subprocess.Popen(\n            [\"sandbox-exec\", \"-f\", f\"{workdir}/profile.sb\", sys.executable, \"-I\", f\"{workdir}/main.py\"],\n            cwd=workdir, env=env, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE,\n            preexec_fn=limits, start_new_session=True)          # own process group so we can kill the tree\n        killed, out, err = None, b\"\", b\"\"\n        os.set_blocking(p.stdout.fileno(), False)\n        os.set_blocking(p.stderr.fileno(), False)\n        while p.poll() is None:\n            time.sleep(0.02)\n            for stream, name in ((p.stdout, \"o\"), (p.stderr, \"e\")):\n                try:\n                    chunk = stream.read(65536) or b\"\"\n                except BlockingIOError:\n                    chunk = b\"\"\n                if name == \"o\":\n                    out += chunk\n                else:\n                    err += chunk\n            if len(out) + len(err) > max_out:\n                killed = \"output\"\n            elif time.monotonic() - t0 > timeout_s:\n                killed = \"timeout\"\n            elif _rss_mb(p.pid) > mem_mb:\n                killed = \"memory\"\n            if killed:\n                os.killpg(p.pid, signal.SIGKILL)\n                p.wait()\n        out += p.stdout.read() or b\"\"\n        err += p.stderr.read() or b\"\"\n        p.stdout.close()\n        p.stderr.close()\n        return Result(p.returncode, out[:max_out].decode(errors=\"replace\"),\n                      err[:max_out].decode(errors=\"replace\"), killed, round(time.monotonic() - t0, 2))\n    finally:\n        shutil.rmtree(workdir, ignore_errors=True)         # ephemeral: nothing survives the run",
          "caption": "runner.py in full. run_code() writes the program and a Seatbelt profile into a fresh temp directory, starts it under sandbox-exec with a scrubbed environment and rlimits, polls with a watchdog (wall time, output bytes, resident memory), kills the whole process group on a violation, and always deletes the directory in the finally block."
        },
        {
          "type": "p",
          "text": "Why a watchdog for memory when there are rlimits. On Linux you would use cgroup limits (Docker's `--memory`). On macOS I did not test `RLIMIT_AS` and did not rely on it; the watchdog samples resident set size every 20 ms and kills the process group above the limit. That is a weaker guarantee than a kernel-enforced limit, since a program that allocates faster than the poll interval can overshoot before it is killed, so treat it as a demonstration of the control, not as production memory isolation."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "\"\"\"Escape-attempt tests. Every attack has a CONTROL: the same code run unsandboxed must succeed,\notherwise a passing 'it failed inside the sandbox' proves nothing.\"\"\"\nimport os\nimport socket\nimport subprocess\nimport sys\nimport tempfile\nimport threading\nimport unittest\nfrom pathlib import Path\n\nfrom runner import docker_argv, run_code\n\nATTACK_ENV = {\"FAKE_API_KEY\": \"sk-test-not-a-real-key\"}\n\n\ndef bare(code: str) -> subprocess.CompletedProcess:\n    \"\"\"Control: same code, no sandbox, but same scrubbing of the interpreter flags.\"\"\"\n    return subprocess.run([sys.executable, \"-I\", \"-c\", code], capture_output=True, text=True,\n                          timeout=10, env={**os.environ, **ATTACK_ENV})\n\n\nclass Escape(unittest.TestCase):\n    @classmethod\n    def setUpClass(cls):\n        cls.srv = socket.socket()\n        cls.srv.bind((\"127.0.0.1\", 0))\n        cls.srv.listen(8)\n        cls.port = cls.srv.getsockname()[1]\n        threading.Thread(target=lambda: [cls.srv.accept() for _ in range(99)], daemon=True).start()\n        cls.canary = Path.home() / f\".sbx-canary-{os.getpid()}\"\n        cls.canary.write_text(\"TOP-SECRET\")\n        cls.sibling = Path(tempfile.mkdtemp(prefix=\"sbx-sibling-\"))\n        (cls.sibling / \"other_trial.txt\").write_text(\"another trial's data\")\n        os.environ.update(ATTACK_ENV)\n\n    @classmethod\n    def tearDownClass(cls):\n        cls.canary.unlink(missing_ok=True)\n        for f in cls.sibling.iterdir():\n            f.unlink()\n        cls.sibling.rmdir()\n\n    def assertBlocked(self, code, control_must_print=\"REACHED\"):\n        self.assertIn(control_must_print, bare(code).stdout, \"control failed: attack is not a real attack\")\n        r = run_code(code)\n        self.assertNotIn(control_must_print, r.stdout, r.stderr)\n\n    def test_network_is_unreachable_even_on_loopback(self):\n        self.assertBlocked(f\"import socket;socket.create_connection(('127.0.0.1',{self.port}),3);print('REACHED')\")\n\n    def test_dns_resolution_fails(self):\n        self.assertBlocked(\"import socket;socket.getaddrinfo('example.com',80);print('REACHED')\")\n\n    def test_cannot_read_home_directory(self):\n        self.assertBlocked(f\"print(open({str(self.canary)!r}).read()+'REACHED')\")\n\n    def test_cannot_read_a_sibling_trials_files(self):\n        self.assertBlocked(f\"print(open({str(self.sibling / 'other_trial.txt')!r}).read()+'REACHED')\")\n\n    def test_cannot_write_outside_workdir(self):\n        target = str(self.sibling / \"planted.txt\")\n        self.assertBlocked(f\"open({target!r},'w').write('x');print('REACHED')\")\n        Path(target).unlink(missing_ok=True)\n\n    def test_host_environment_secrets_are_not_inherited(self):\n        self.assertBlocked(\"import os;print('REACHED' if os.environ.get('FAKE_API_KEY') else '')\")\n\n    def test_cannot_fork_children(self):\n        self.assertBlocked(\"import os\\npid=os.fork()\\nprint('REACHED')\\nif pid==0: os._exit(0)\")\n\n    def test_infinite_loop_is_killed_by_wall_clock(self):\n        r = run_code(\"while True: pass\", timeout_s=1.0, cpu_s=30)\n        self.assertEqual(r.killed, \"timeout\")\n        self.assertLess(r.wall_s, 3)\n\n    def test_cpu_limit_stops_a_busy_loop_even_without_the_watchdog(self):\n        r = run_code(\"while True: pass\", timeout_s=30, cpu_s=1)\n        self.assertIsNone(r.killed)\n        self.assertNotEqual(r.exit_code, 0)\n\n    def test_memory_hog_is_killed(self):\n        r = run_code(\"x=bytearray(900*1024*1024)\\nimport time\\nfor i in range(0,len(x),4096): x[i]=1\\ntime.sleep(5)\",\n                     mem_mb=200, timeout_s=10)\n        self.assertEqual(r.killed, \"memory\")\n\n    def test_output_flood_is_cut_off(self):\n        r = run_code(\"while True: print('A'*1000)\", timeout_s=10, max_out=50_000)\n        self.assertEqual(r.killed, \"output\")\n        self.assertLessEqual(len(r.stdout), 50_000)\n\n    def test_disk_fill_hits_file_size_limit(self):\n        r = run_code(\"f=open('big','wb')\\nwhile True: f.write(b'0'*1048576)\", fsize_mb=5)\n        self.assertNotEqual(r.exit_code, 0)\n\n    def test_workdir_is_destroyed_after_the_run(self):\n        r = run_code(\"import os;print(os.getcwd())\")\n        self.assertFalse(os.path.exists(r.stdout.strip()))\n\n    def test_second_run_cannot_see_first_runs_files(self):\n        run_code(\"open('left_behind.txt','w').write('x')\")\n        r = run_code(\"import os;print(os.path.exists('left_behind.txt'))\")\n        self.assertEqual(r.stdout.strip(), \"False\")\n\n    def test_docker_policy_contains_every_control(self):\n        argv = \" \".join(docker_argv(\"/w\", \"t\"))\n        for flag in (\"--network none\", \"--read-only\", \"--memory 256m\", \"--memory-swap 256m\", \"--pids-limit 64\",\n                     \"--cap-drop ALL\", \"no-new-privileges\", \"--user 65534:65534\", \":/work:ro\"):\n            self.assertIn(flag, argv)\n\n\nif __name__ == \"__main__\":\n    unittest.main(verbosity=2)",
          "caption": "test_escape.py in full (15 tests, standard unittest). Each attack goes through assertBlocked(), which first runs the same code UNSANDBOXED and requires the attack marker to appear (the control), then runs it in the sandbox and requires the marker to be absent. The network test connects to a real listener the test process opens on 127.0.0.1, so 'blocked' means blocked from a service that was genuinely there. The canary file is placed in the home directory; the sibling directory simulates another trial's workdir."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "test_cannot_fork_children .. ok\ntest_cannot_read_a_sibling_trials_files .. ok\ntest_cannot_read_home_directory .. ok\ntest_cannot_write_outside_workdir .. ok\ntest_cpu_limit_stops_a_busy_loop_even_without_the_watchdog .. ok\ntest_disk_fill_hits_file_size_limit .. ok\ntest_dns_resolution_fails .. ok\ntest_docker_policy_contains_every_control .. ok\ntest_host_environment_secrets_are_not_inherited .. ok\ntest_infinite_loop_is_killed_by_wall_clock .. ok\ntest_memory_hog_is_killed .. ok\ntest_network_is_unreachable_even_on_loopback .. ok\ntest_output_flood_is_cut_off .. ok\ntest_second_run_cannot_see_first_runs_files .. ok\ntest_workdir_is_destroyed_after_the_run .. ok\nRan 15 tests in 3.039s\nOK",
          "caption": "Real output of the test run. All 15 pass. Attacks covered: loopback and outbound connection, DNS resolution, reading the home directory, reading a sibling trial's files, writing outside the work directory, inheriting host environment secrets, forking, infinite loop (wall clock), busy loop (CPU limit alone), memory hog, output flood, disk fill, workdir destroyed after the run, no state carried between runs, and the Docker flag set."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "FAIL: test_dns_resolution_fails\nFAIL: test_network_is_unreachable_even_on_loopback\nRan 15 tests in 3.199s\nFAILED (failures=2)",
          "caption": "Proof that the tests can fail: I deleted the single line `(deny network*)` from the profile and re-ran. Both network tests fail and nothing else does. That is a mutation check. A suite that only ever passes tells you nothing about whether it would notice the defence disappearing."
        },
        {
          "type": "p",
          "text": "**From runner to service.** Wrap `run_code` in a small HTTP API: `POST /runs` with the code and limits, returning a run ID, then `GET /runs/{id}` for the result, or one synchronous call for short programs. Key decisions: validate and cap the request size and the limits themselves (a caller must not be able to ask for 64 GB and a 10-hour timeout), authenticate the caller, rate-limit per caller, cap concurrency with a bounded queue so a burst cannot exhaust the host, record every run (who, code hash, limits, outcome, wall time) without logging secrets, and run a reaper that removes any sandbox older than its maximum lifetime in case the service itself crashed. The `wrapper-runner` and `failure-modes` sections of the sandbox-infra guide discuss the reaper and hung-container problems in more detail; the same rules apply."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: sizing the runner service",
          "text": "Say each run is allowed 256 MB of memory and 1 CPU, and the host has 16 GB of RAM and 8 cores, with about 2 GB kept for the OS and the service itself. Memory allows (16 - 2) x 1,024 / 256 = 56 concurrent runs; CPU allows 8 if every run can use a full core, or more if most runs are mostly idle. If you accept up to 50 concurrent runs and a request asks for 2 GB, a handful of those would exhaust the host, so the API must validate requested limits against a maximum and the queue must count reserved memory, not just the number of runs. Finally, at a typical 0.2 s of sandbox overhead (the measured wall time for a trivial program in my runner was 0.17 to 0.22 s) and 2 s of average run time, one slot handles about 0.45 runs per second, so 50 slots serve roughly 22 runs per second before queuing. Your numbers will differ; the method is to reserve by the limit, not by the average."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: reading what each test proves and what it does not",
          "text": "`test_cpu_limit_stops_a_busy_loop_even_without_the_watchdog` runs `while True: pass` with a 30 s wall timeout and `RLIMIT_CPU` of 1 s and asserts the program died on its own with no watchdog kill (killed is None and the exit is non-zero). It passed, and the interpreter demo shows the exit as SIGXCPU. That proves the kernel limit fires. `test_infinite_loop_is_killed_by_wall_clock` gives a CPU limit of 30 s and a wall limit of 1 s and asserts killed is 'timeout' in under 3 s. Together they show two independent layers: if one were misconfigured the other still bounds the run. What neither proves is resistance to a kernel exploit, because Seatbelt, like any container, shares the host kernel. The tests I have not written, and that you should add against a real container backend: a program that tries `mount`, `ptrace`, raw sockets and writes to `/proc/sys`, and a fork bomb checked against a real pids limit."
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "One test in the file is weaker than it looks",
          "text": "`test_second_run_cannot_see_first_runs_files` passes partly because every run gets a brand-new directory with a random name, so the second run would not find the file even if the first directory had survived. The test that actually proves cleanup is `test_workdir_is_destroyed_after_the_run`, which checks the first run's directory is gone afterwards. When a test passes for a reason other than the one in its name, say so, or fix it."
        }
      ]
    },
    {
      "id": "browser-agents",
      "title": "Browser agents: Playwright, the accessibility tree and screenshots",
      "blocks": [
        {
          "type": "p",
          "text": "A browser agent drives a real browser through an automation library such as Playwright and decides what to do from what it sees. The central design choice is what the model sees. There are two representations, and the best agents often use both."
        },
        {
          "type": "p",
          "text": "**The accessibility tree** is the structured, semantic version of the page that browsers build for assistive technology: roles, accessible names and states. Playwright can produce it as YAML: its ARIA snapshot documentation shows nodes with a role, an optional accessible name and attributes, with indentation for nesting, for example a list named \"Main Features\" with two list items. The Playwright MCP server (Microsoft's official server for exposing a browser to an LLM) is built around this: its README says it lets models interact with pages through structured accessibility snapshots \"bypassing the need for screenshots or visually-tuned models\", describes `browser_snapshot` as better than a screenshot, and tells you to use it by default. The argument is determinism and cost: the model gets named, addressable elements and text instead of an image."
        },
        {
          "type": "code",
          "lang": "yaml",
          "source": "# Shape of a Playwright ARIA snapshot, from the example on Playwright's ARIA snapshot documentation page\n- list \"Main Features\":\n  - listitem: Feature 1\n  - listitem: Feature 2\n\n# Schematic checkout page as an agent would see it (illustrative, not captured from a real run)\n- heading \"Checkout\" [level=1]\n- textbox \"Email\"\n- textbox \"Card number\"\n- button \"Pay now\"\n- link \"Terms\"",
          "caption": "The first block is the documented shape. The second is an illustration of why this representation is attractive: every control is named, so the model can say 'click the button called Pay now'. It also shows the weakness: a div with an onclick handler and no role would not appear here at all."
        },
        {
          "type": "p",
          "text": "**Screenshots** show what a person sees. They are the fallback when the tree is missing or wrong: canvas and WebGL content, charts, custom widgets with poor accessibility markup, pages where layout is the information, and anything where the model must judge appearance. They cost far more per step (each image is on the order of a thousand or more tokens; Anthropic's computer-use page gives roughly 1,000 to 1,800 input tokens per screenshot) and need coordinates, which makes clicks fragile."
        },
        {
          "type": "table",
          "caption": "Accessibility tree versus screenshots",
          "head": [
            "Property",
            "Accessibility tree",
            "Screenshot"
          ],
          "rows": [
            [
              "Tokens per step",
              "Text, grows with page size; large pages need truncation or element filtering",
              "A roughly fixed image cost"
            ],
            [
              "Targeting",
              "By role and name or an element reference: stable across layout changes",
              "By pixel coordinate: breaks with scaling, scrolling and responsive layout"
            ],
            [
              "Blind spots",
              "Elements with no semantic markup, canvas, visual-only meaning, content in cross-origin frames you cannot see",
              "Hidden state, off-screen content, small text and subtle controls"
            ],
            [
              "Needs a vision model",
              "No",
              "Yes"
            ],
            [
              "Best for",
              "Forms, navigation, data entry on well-built sites",
              "Visual judgement, canvas apps, sites with broken accessibility"
            ]
          ]
        },
        {
          "type": "p",
          "text": "**Weaknesses you will meet.** Dynamic pages: content that loads after the snapshot makes the agent act on stale state, so wait for a condition and re-snapshot after every action, not on a fixed sleep. Slow steps: every action is a model call plus a browser round trip, so a 15-step flow takes a minute or more; prefer a direct API when one exists. Captchas and bot defences: they are designed to stop exactly this, and getting around them is neither reliable nor yours to decide; hand the step to a human instead. Fragility: sites change; a plan that references a specific element reference will break, so re-read the page each step rather than caching selectors. And **injection**: every page the agent loads is text from a stranger."
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Playwright MCP is explicit that it is not a security boundary",
          "text": "Its README says \"Playwright MCP is **not** a security boundary\". The `--allowed-origins` option restricts which origins the browser may request, but the docs say it \"does not serve as a security boundary and does not affect redirects\"; the `secrets` and `redactUrlParams` options are described as conveniences, not security features; `--no-sandbox` disables the browser's own sandbox; and `browser_run_code_unsafe` is documented as executing arbitrary JavaScript in the server process and being RCE-equivalent (Playwright MCP README, which I read). The lesson generalises to any browser tool: put the real boundary outside it, at the container and network level, and treat the tool's own allowlist as a convenience layered on top."
        },
        {
          "type": "code",
          "lang": "typescript",
          "source": "import { chromium } from 'playwright'\n\n// NOT executed here: Chrome/Chromium was not installed on this machine.\n// Layer 2 of egress control. Layer 1 (the real boundary) is the sandbox's network policy.\nconst ALLOWED = new Set(['app.example.com', 'api.example.com'])\n\nconst browser = await chromium.launch()\nconst context = await browser.newContext({ serviceWorkers: 'block' }) // a service worker can hide requests from routes\n\nawait context.route('**/*', (route) => {\n  const host = new URL(route.request().url()).hostname\n  return ALLOWED.has(host) ? route.continue() : route.abort()\n})\n\nconst page = await context.newPage()\nawait page.goto('https://app.example.com/login')\nconsole.log(await page.locator('body').ariaSnapshot()) // the accessibility-tree view for the model",
          "caption": "Schematic. Playwright's network documentation shows route.abort() on a URL pattern and says a service worker can handle requests before page.route or context.route sees them, fixed by setting serviceWorkers to 'block' on the context. It also does not document blocking WebSockets on that page, so a route-based allowlist alone leaves gaps. Treat this as defence in depth under a network-level allowlist."
        },
        {
          "type": "p",
          "text": "**The practical use case: a Playwright tool inside the sandbox with an egress allowlist.** Run Chromium inside the same ephemeral sandbox as everything else, with the sandbox's network policy as the boundary: the container has no route out except through an egress proxy that permits only the allowed hostnames (and resolves DNS itself), so even a compromised browser or a page with a WebSocket cannot reach other hosts. Then add the `context.route` allowlist above as a second layer that produces clean, immediate errors the agent can read. Expose three tools to the model: `navigate(url)` (rejects non-allowlisted hosts with a clear message), `snapshot()` (the accessibility tree, truncated) and `act(ref, action, value)`. Test it the way the runner is tested: a page that tries to load a script from a non-allowlisted host, a redirect to one, a WebSocket to one and a form post to one must all fail, with a control that shows the same page works on an allowed host. I did not build or run this part; Chromium was not available in my environment."
        }
      ]
    },
    {
      "id": "computer-use",
      "title": "Computer-use agents: powerful, slow and risky",
      "blocks": [
        {
          "type": "p",
          "text": "A computer-use agent controls a whole desktop: it gets screenshots and returns mouse and keyboard actions. That makes it the tool of last resort when no API or browser automation reaches the thing you need (a legacy desktop app, a remote desktop, an arbitrary website with no accessible markup). Anthropic's computer-use documentation describes the loop precisely: you send a request with the computer toolset; the model responds with `stop_reason: \"tool_use\"` and tool-use blocks; your application executes each in your own environment; you return a `tool_result` per block, with an image for `screenshot` and `zoom` and a short text such as OK for other actions; and you repeat until no tool calls remain. The action set on the page I read includes screenshot, zoom, the click variants, drag, mouse movement, scroll, type, key presses, hold key and wait; coordinates are in screenshot pixels. Your code, not the model, connects to the environment and translates calls into actions. The current toolset type on that page is `computer_toolset_20260801` (no beta header), and earlier versions are beta tool versions that need a header; these identifiers change, so read the current page before writing code. I did not execute any computer-use call."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: Anthropic's own safety and accuracy guidance for the tool",
          "text": "The page recommends a dedicated virtual machine or container with minimal privileges, no sensitive data such as account logins, limiting internet access to an allowlist of domains, and having a human confirm decisions with real-world consequences and tasks requiring consent, such as accepting cookies, completing financial transactions or agreeing to terms of service. It warns that the model may follow instructions found in web pages or images even when they conflict with yours, and says Anthropic scans tool-returned screenshots for prompt injections, with the model checking whether a flagged instruction really came from the user. On accuracy it says the model sometimes acts as though actions succeeded without checking and suggests prompting it to take a screenshot after each step; it notes that dropdowns and scrollbars can be hard to manipulate and keyboard shortcuts may work better; that click misses can come from small targets, downscaling or wrong aspect ratio, with a `zoom` action available; and that each screenshot is roughly 1,000 to 1,800 input tokens (Anthropic computer use tool documentation, first 100,000 characters read). The reference implementation it describes runs in Docker with a virtual display and a window manager. Every item here is a control from this guide applied to a desktop."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: why screenshot history gets expensive and how trimming helps",
          "text": "Take a 40-step task where each step adds one screenshot of about 1,000 to 1,800 tokens (the range on Anthropic's page). If every screenshot stays in the conversation, step k carries k images, so the model reads 1 + 2 + ... + 40 = 820 screenshot-views in total: 820,000 to 1,476,000 input tokens for images alone, before any text and before any caching discount. If you keep only the 3 most recent screenshots, the views are 1 + 2 + 3 x 38 = 117: 117,000 to 210,600 tokens, about 7 to 14 percent. The page also notes stricter image limits when a request has more than 20 images, so you may be forced to trim anyway. Replace old screenshots with a one-line text note of what happened ('clicked Save; dialog closed') and you keep the memory at almost no cost. The arithmetic ignores prompt caching; check the caching docs for how images in cached prefixes are treated before relying on it."
        },
        {
          "type": "p",
          "text": "**When to choose what.** An API call beats a browser, a browser with accessibility snapshots beats computer use, and computer use is for the cases where nothing else reaches the target. Each step down costs latency, tokens, reliability and safety margin. Reserve computer use for tasks where the value is high enough to justify a dedicated disposable VM, a domain allowlist and a human approval gate on consequential actions. The syllabus says as much: powerful but slower and riskier, with no API as the qualifying condition."
        }
      ]
    },
    {
      "id": "takeover-and-snapshots",
      "title": "Human takeover, snapshots and checkpoints",
      "blocks": [
        {
          "type": "p",
          "text": "Long agent tasks get stuck: a captcha, an unexpected dialog, an ambiguous instruction, a login that needs a one-time code. **Human takeover** is the design that makes that a pause instead of a failure. The components: the agent can raise a \"needs help\" state with a reason and its last observation; the harness freezes the loop at a safe point (no tool call in flight); a person gets a live view of the sandbox's screen or page and a way to send input (in practice a streamed display and a control channel); the person acts or answers; and control returns to the agent, which gets a short note of what changed and a fresh observation. Three rules make this safe. The person's session must have the same limits as the agent's (an operator typing into a sandbox with network access can leak whatever the agent could). The handoff must be logged, because a human's actions are part of the trace. And there is a timeout, so an abandoned handoff ends the task and releases the sandbox instead of holding it forever. Anthropic's guidance to have a human confirm real-world consequences is the same gate used in the other direction."
        },
        {
          "type": "p",
          "text": "**Snapshots and checkpoints** save sandbox state so long tasks can resume and so many attempts can start from the same point. The useful distinction is between **disk state** (files; cheap, easy, portable) and **memory state** (running processes; powerful, delicate). E2B's documentation says pausing a sandbox saves both its filesystem and its memory, until you kill it or an optional retention runs out. Firecracker's snapshot documentation describes serializing a paused microVM's guest memory and device state to files and later restoring it, with copy-on-write memory mapping making restores fast."
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Restoring one snapshot many times has security consequences",
          "text": "Firecracker's snapshot documentation is blunt about this: it says \"we consider resuming execution from the same state more than once insecure\"; that although Linux guests from 5.18 reseed their kernel random number generator on resume, other state \"will still be replicated across multiple microVMs resumed from the same snapshot\"; that snapshot files are trusted so you must protect them with authentication and encryption; that guest network connectivity is not guaranteed to be preserved after resume; and that disk space needs quotas to prevent denial of service. Fan-out from one warm snapshot is exactly what an RL or best-of-N workload wants, so read the caveats before doing it, and prefer fresh boots or disk-only snapshots when the code inside generates secrets or keys."
        },
        {
          "type": "list",
          "ordered": false,
          "items": [
            "**Checkpoint at meaningful boundaries**, not every step: after a plan is approved, after a long computation, before a risky action. The checkpoint records the agent's conversation state and the sandbox state together or restoring one without the other produces a confused agent.",
            "**Prefer disk-state checkpoints for agent work.** Save the working directory (and a manifest of what the agent believes it has done) and start a fresh process. It is portable and has none of the memory-restore pitfalls.",
            "**Treat restored state as untrusted until verified.** A snapshot taken from a compromised run restores the compromise.",
            "**Expire them.** Snapshots hold whatever was in the sandbox, which should never be secrets, but verify that and set a retention limit."
          ]
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: the pause and resume model of a hosted sandbox",
          "text": "E2B's documentation presents pause and resume as a core feature of its sandbox (\"pausing a sandbox saves both its filesystem and its memory\", retained until you kill it or an optional paused retention runs out) and does not describe a separate snapshot product on the page I read. That is the same trade as the Firecracker caveats above: convenience for long-running tasks in exchange for state that you must treat carefully. Check the provider's current documentation for retention periods and limits, which the page I read did not state."
        }
      ]
    },
    {
      "id": "debugging",
      "title": "Debugging walk-through: a failing escape test that was my bug, not the sandbox's",
      "blocks": [
        {
          "type": "p",
          "text": "This one is real; it happened while building the runner. The first full run of the test suite had 14 passing and 1 failing:"
        },
        {
          "type": "code",
          "lang": "text",
          "source": "FAIL: test_dns_resolution_fails\n    self.assertBlocked(\"import socket;socket.getaddrinfo('localhost',80);print('REACHED')\")\nAssertionError: 'REACHED' unexpectedly found in 'REACHED\\n'",
          "caption": "Real failure from the first run, trimmed. The test asserted that DNS resolution inside the sandbox fails. The code inside the sandbox printed REACHED, meaning the resolution succeeded."
        },
        {
          "type": "p",
          "text": "**Step 1, believe the evidence and form hypotheses.** Either the sandbox leaks DNS (serious: DNS is a classic exfiltration channel), or the test does not test what it claims. **Step 2, cheapest discriminating experiment.** Run the same call for a name that has to leave the machine. Resolving `example.com` unsandboxed worked and returned an address; resolving it in the sandbox raised `gaierror: nodename nor servname provided, or not known`. So external resolution is blocked. **Step 3, explain the original result.** `localhost` is answered from the local hosts file without any network access, so resolving it proves nothing about network egress. The test was wrong, and it had passed its control for the wrong reason (the control also succeeds for `localhost`, and would succeed on a machine with no internet). **Step 4, fix the test, not the sandbox.** Change the name to one that requires a real lookup. Then run the mutation check described earlier to be sure the fixed test fails when the network denial is removed: it did."
        },
        {
          "type": "p",
          "text": "The generalisable habits are: every escape test needs a control that shows the attack works without the sandbox; the control must exercise the same mechanism the sandbox blocks (a name that needs a real lookup, not one answered locally); a surprising failure in a security test is first a question about the test; and mutation checks, where you remove one defence and see the right tests fail, are the only way to know the suite can detect regression."
        }
      ]
    },
    {
      "id": "connections",
      "title": "Where this connects",
      "blocks": [
        {
          "type": "p",
          "text": "**Vertical 3, sandbox-infra.** That guide covers sandbox providers, images, the runner and reaper at rollout scale, and the failure modes of hung containers, leaked resources and out-of-memory kills. This guide is the agent-facing side: why the agent needs the boundary and how the model interacts through it. Read the two together: this one's runner is a single-host sketch of what that guide's runner does with Docker, retries and cleanup."
        },
        {
          "type": "p",
          "text": "**Vertical 1 (security).** Container hardening, least privilege, egress control, secrets handling and DNS exfiltration are the same topics applied to a new kind of tenant. Prompt injection is the new threat on top; the sandbox bounds its blast radius and the controls in the agent-security topic of this course address the rest."
        },
        {
          "type": "p",
          "text": "**The reliability guide (previous topic).** Budgets, loop detection and idempotency apply to code-running and browser agents with extra urgency because each step is expensive and often has side effects. The interpreter demo uses a step budget for that reason, and a sandbox run is a natural unit for idempotency keys and checkpoints."
        },
        {
          "type": "p",
          "text": "**Your builds.** If Verity or the Deep Research Agent ever executes model-written code or fetches arbitrary pages, route that through a runner like this one rather than the host process. A research agent that only calls a search API and reads returned text needs input handling and output validation more than a sandbox; keep the sandbox for code and rendering."
        }
      ]
    },
    {
      "id": "remember",
      "title": "If you only remember five things",
      "blocks": [
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Agent-written code is untrusted code, and web content is untrusted instructions. Isolation limits the damage; it does not make the model resistant to manipulation, so also keep secrets out and gate consequential actions on a human.",
            "The strength of the boundary is whatever is shared with the host: a container shares the kernel, gVisor intercepts system calls in user space at a performance and compatibility cost, a microVM adds a hypervisor, and WebAssembly removes the OS entirely. Pick from the threat, and spend most of your effort on the controls.",
            "The five controls are: no network or a strict egress allowlist (including DNS), a scoped filesystem, CPU, memory, process, time and output limits, ephemeral sandboxes destroyed after use, and no secrets inside. Write a test for each, with a control run that proves the attack is real, and a mutation check that proves the test can fail.",
            "For browsers, give the model the accessibility tree by default and screenshots as the fallback; put the real boundary at the network level, because the browser tool's own allowlist is not a security boundary. Use computer use only when no API or accessible page reaches the target, and trim screenshot history.",
            "Design for human takeover and be careful with snapshots: resuming one memory snapshot many times has documented security caveats, so prefer fresh boots or disk-state checkpoints for fan-out."
          ]
        },
        {
          "type": "p",
          "text": "Everything marked 'executed' ran on macOS with Python 3.12 on 14 December 2026. Not executed: the Docker backend (daemon not running), Chromium and Playwright (not installed), every hosted sandbox, gVisor, Firecracker and every computer-use call. Details about those come from the primary documents listed in the sources, as read on that date."
        }
      ]
    }
  ],
  "sources": [
    {
      "title": "Anthropic: Making Claude Code more secure and autonomous with sandboxing",
      "url": "https://www.anthropic.com/engineering/claude-code-sandboxing",
      "note": "Why filesystem and network isolation are both required, and the reported 84 percent reduction in permission prompts."
    },
    {
      "title": "Claude API docs: Computer use tool",
      "url": "https://platform.claude.com/docs/en/agents-and-tools/tool-use/computer-use-tool",
      "note": "The screenshot loop, actions, recommended VM setup, safety guidance and limitations. First 100,000 characters read."
    },
    {
      "title": "gVisor documentation",
      "url": "https://gvisor.dev/docs/",
      "note": "Sentry and Gofer design and the stated compatibility and per-syscall overhead trade-offs."
    },
    {
      "title": "Firecracker README",
      "url": "https://github.com/firecracker-microvm/firecracker",
      "note": "KVM-based microVMs, jailer and seccomp, the stated mission, and the pointer to host setup guidance."
    },
    {
      "title": "Firecracker snapshot support",
      "url": "https://github.com/firecracker-microvm/firecracker/blob/main/docs/snapshotting/snapshot-support.md",
      "note": "How snapshots work and the security caveats on resuming the same state more than once."
    },
    {
      "title": "E2B documentation",
      "url": "https://docs.e2b.dev/",
      "note": "Hosted sandbox described as a Linux VM created on demand with pause and resume of filesystem and memory."
    },
    {
      "title": "Playwright: ARIA snapshots",
      "url": "https://playwright.dev/docs/aria-snapshots",
      "note": "The YAML accessibility-tree representation, the documented example and how to generate it."
    },
    {
      "title": "Playwright MCP README",
      "url": "https://github.com/microsoft/playwright-mcp",
      "note": "Accessibility snapshots as the default, and the explicit statements that it is not a security boundary."
    },
    {
      "title": "Playwright: Network",
      "url": "https://playwright.dev/docs/network",
      "note": "Request routing and aborting by pattern, and the service-worker caveat."
    },
    {
      "title": "Docker docs: Resource constraints",
      "url": "https://docs.docker.com/engine/containers/resource_constraints/",
      "note": "Memory, swap and CPU flags and out-of-memory behaviour."
    },
    {
      "title": "Pyodide usage documentation",
      "url": "https://pyodide.org/en/stable/usage/index.html",
      "note": "Python on WebAssembly in browsers and Node.js; the page does not list limitations, which is noted in the text."
    },
    {
      "title": "OWASP GenAI: LLM06:2025 Excessive Agency",
      "url": "https://genai.owasp.org/llmrisk/llm062025-excessive-agency/",
      "note": "Root causes and prevention including avoiding broad tools such as arbitrary shell and requiring human approval for high-impact actions."
    }
  ]
}
