import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'linux-os',
  number: 1,
  title: 'Linux & OS internals',
  tier: 'Tier 1 · Foundations',
  emoji: '🐧',
  blurb: 'Processes, signals, memory, cgroups, namespaces.',
  chains: [
    // ───────────────────────── A. Processes, fork/exec, zombies ─────────────────────────
    {
      id: 'linux-proc-fork',
      title: 'Processes, threads, fork/exec and zombies',
      level: 'warmup',
      setup:
        "You're interviewing for a backend role. The interviewer opens with process basics, then moves to a worker service that leaves defunct processes behind.",
      steps: [
        {
          id: 'linux-proc-fork-1',
          kind: 'open',
          interviewer:
            "Explain the difference between a process and a thread. Then walk me through what actually happens when a shell runs 'ls'.",
          modelAnswer:
            "A process is an isolated container for resources: its own virtual address space, file descriptor table, and credentials. A thread is a unit of execution inside a process. Threads share the address space and the fd table, but each has its own stack, registers and thread id. On Linux both are 'tasks' created with `clone()`, and the flags decide what gets shared, so the kernel barely distinguishes them.\n\nWhen the shell runs `ls`, it calls `fork()`, which creates a child that is a copy-on-write clone of the shell. Pages are only copied when one side writes. The child then calls `execve(\"/bin/ls\", ...)`, which throws away the child's address space and loads the new program into the same process, keeping the pid and, by default, open fds. That is how redirection works: the shell rewires fds 0, 1 and 2 between fork and exec. Meanwhile the parent calls `wait()` to collect the exit status.\n\nThe practical consequence is that threads are cheaper to create and share data easily, but one thread's memory corruption kills the whole process, while processes give fault isolation at the cost of IPC.",
          keyPoints: [
            'Threads share address space and fds; processes do not',
            'On Linux both are tasks made by clone() with different flags',
            'fork creates a copy-on-write copy; exec replaces the program image',
            'Shell redirection is done between fork and exec',
            'Parent must wait() to collect the exit status',
          ],
          code: {
            lang: 'bash',
            caption: 'Watch the fork and exec happen.',
            source:
              'strace -f -e trace=clone,clone3,fork,vfork,execve bash -c "ls /tmp > /dev/null"',
          },
        },
        {
          id: 'linux-proc-fork-2',
          kind: 'mcq',
          bridge: 'Good. You mentioned the parent collecting the exit status, so let me push on that.',
          interviewer:
            "ps shows hundreds of processes in state 'Z' (defunct) under one long-running service, and kill -9 on them does nothing. What is going on?",
          options: [
            {
              text: 'The children exited, but the parent never called wait(), so their process table entries remain.',
              why: 'Correct. A zombie has already exited and holds only a process table entry and exit status, waiting for the parent to reap it. The fix is in the parent (call wait or ignore SIGCHLD properly), or kill the parent so init adopts and reaps them.',
            },
            {
              text: 'The children are stuck in uninterruptible disk sleep and need a stronger signal.',
              why: 'That describes state D, not Z. A zombie is not running or sleeping at all, so there is nothing for a signal to act on.',
            },
            {
              text: 'The children are orphans because the parent died.',
              why: 'Orphans are reparented to PID 1 (or a subreaper) and keep running. Here the parent is alive and simply not reaping.',
            },
            {
              text: 'The kernel is swapping the children out and they will exit once memory is free.',
              why: 'Swapping does not produce state Z. The processes have already terminated and freed their memory.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'linux-proc-fork-3',
          kind: 'oneword',
          bridge: 'Right, the parent has to clean up after its children.',
          interviewer: 'Which system call (or its waitpid variant) does a parent use to reap a terminated child?',
          accepted: ['wait', 'waitpid', 'wait4', 'waitid', 'wait()', 'waitpid()'],
          explanation:
            'wait/waitpid returns the child exit status and lets the kernel free the process table entry. Without it, the child stays a zombie until the parent exits.',
        },
        {
          id: 'linux-proc-fork-4',
          kind: 'code-bug',
          bridge: 'Here is the kind of code that produced those zombies. Find the line.',
          interviewer: 'This supervisor forks a short-lived child every two seconds. Which line causes the zombies?',
          code: {
            lang: 'python',
            source:
              'import os\nimport time\n\ndef spawn_worker():\n    pid = os.fork()\n    if pid == 0:\n        time.sleep(1)\n        os._exit(0)\n    return pid\n\nfor _ in range(100):\n    spawn_worker()\n    time.sleep(2)',
          },
          bugLines: [12],
          explanation:
            'The returned pid is discarded and nothing ever calls os.waitpid, so every exited child stays a zombie for as long as the supervisor lives. Keep the pid and reap it, or reap with os.waitpid(-1, os.WNOHANG) in the loop or from a SIGCHLD handler.',
          fixedSource:
            'import os\nimport time\n\ndef spawn_worker():\n    pid = os.fork()\n    if pid == 0:\n        time.sleep(1)\n        os._exit(0)\n    return pid\n\nfor _ in range(100):\n    pid = spawn_worker()\n    time.sleep(2)\n    os.waitpid(pid, 0)',
        },
      ],
      takeaway:
        'Zombies are a parent bug (missing wait), orphans are harmless and get adopted by init, and fork then exec is the root of how every Unix process starts.',
    },

    // ───────────────────────── B. Signals and PID 1 ─────────────────────────
    {
      id: 'linux-signals-pid1',
      title: 'Signals and the PID 1 shutdown delay',
      level: 'core',
      setup:
        "A Kubernetes platform team is chasing slow rollouts. Every pod takes the full grace period to terminate, and the interviewer wants to know why.",
      steps: [
        {
          id: 'linux-signals-pid1-1',
          kind: 'open',
          interviewer:
            'During deploys, each pod of your API takes exactly 30 seconds to go away and then shows exit code 137. Explain what is happening, starting from the difference between SIGTERM, SIGKILL and SIGHUP.',
          modelAnswer:
            "SIGTERM is a polite request: the default action terminates the process, but a program can catch it, flush buffers, drain connections and exit. SIGKILL cannot be caught, blocked or ignored; the kernel just removes the process, so no cleanup runs. SIGHUP originally meant the terminal hung up, and many daemons reuse it to mean reload configuration.\n\nOn a pod deletion the kubelet sends SIGTERM to the container's main process, waits `terminationGracePeriodSeconds`, which defaults to 30, and then sends SIGKILL. Exit code 137 is 128 plus 9, so my app got SIGKILLed after the full wait.\n\nThe usual cause is PID 1. In a pid namespace, PID 1 gets special treatment: the kernel does not apply the default action for a signal unless the process installed a handler. So an app that never registered a SIGTERM handler simply ignores it when it runs as PID 1. The same happens when the Dockerfile uses shell form, because `/bin/sh -c` becomes PID 1 and may not forward the signal.\n\nMy fix is exec-form `CMD`, a real SIGTERM handler that stops accepting work and drains, and `tini` or `docker run --init` if the app spawns children. I'd also add a `preStop` sleep only if the load balancer needs time to deregister the pod.",
          keyPoints: [
            'SIGTERM is catchable; SIGKILL cannot be caught or ignored',
            'SIGHUP is conventionally used for config reload',
            'Kubelet sends SIGTERM, waits the grace period (default 30s), then SIGKILL',
            'PID 1 gets no default signal actions, so it needs a handler',
            'Fixes: exec-form CMD, a handler, tini or --init',
          ],
          code: {
            lang: 'yaml',
            caption: 'Grace period and init-process hygiene in a pod spec.',
            source:
              'spec:\n  terminationGracePeriodSeconds: 30\n  shareProcessNamespace: false\n  containers:\n    - name: api\n      image: registry.example.com/api:1.4.2\n      command: ["/sbin/tini", "--", "python", "-m", "uvicorn", "app:app", "--host", "0.0.0.0"]',
          },
        },
        {
          id: 'linux-signals-pid1-2',
          kind: 'mcq',
          bridge: 'You mentioned the PID 1 special case. Let me check that you can state it precisely.',
          interviewer:
            'A container runs a Python script as PID 1 with no signal handlers. You run docker stop. What happens to the SIGTERM?',
          options: [
            {
              text: 'The process dies immediately because SIGTERM defaults to terminate.',
              why: 'That is the default for ordinary processes, but not for PID 1 in a pid namespace. The kernel skips the default action for signals the init process has not handled.',
            },
            {
              text: 'The signal is ignored, so Docker waits its timeout and then sends SIGKILL.',
              why: 'Correct. With no handler installed, PID 1 does not get the default terminate action. Docker escalates to SIGKILL after the timeout (10s by default for docker stop), which a pid-namespace init cannot ignore when sent from outside.',
            },
            {
              text: 'The kernel forwards the signal to the child processes of PID 1 instead.',
              why: 'The kernel never forwards signals to children. Forwarding is the job of the init program, which is exactly what tini does.',
            },
            {
              text: 'The container runtime converts SIGTERM into SIGKILL right away.',
              why: 'The runtime sends SIGTERM first and only escalates after the grace timeout. That wait is the visible delay.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'linux-signals-pid1-3',
          kind: 'code-bug',
          bridge: 'So how would that show up in a Dockerfile? Find the line that creates the problem.',
          interviewer: 'This image ignores SIGTERM in production even though uvicorn handles it fine locally. Which line is the problem?',
          code: {
            lang: 'text',
            source:
              'FROM python:3.12-slim\nWORKDIR /app\nCOPY . .\nRUN pip install -r requirements.txt\nCMD python -m uvicorn app:app --host 0.0.0.0 --port 8000',
          },
          bugLines: [5],
          explanation:
            'Shell-form CMD runs as /bin/sh -c "...", so the shell is PID 1 and may not pass SIGTERM to uvicorn. Use exec form so uvicorn is PID 1 itself (it installs its own SIGTERM handler), or add tini as the entrypoint.',
          fixedSource:
            'FROM python:3.12-slim\nWORKDIR /app\nCOPY . .\nRUN pip install -r requirements.txt\nCMD ["python", "-m", "uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8000"]',
        },
        {
          id: 'linux-signals-pid1-4',
          kind: 'code-fill',
          bridge: 'Good. Now write the graceful shutdown for a worker that is not uvicorn.',
          interviewer: 'Register a handler so the worker finishes the current job and exits cleanly on SIGTERM.',
          lang: 'python',
          template:
            'import signal\nimport sys\n\nstopping = False\n\ndef handle_term(signum, frame):\n    global stopping\n    stopping = True\n\nsignal.signal(signal.___, ___)\n\nwhile not stopping:\n    process_next_job()\nsys.exit(0)',
          blanks: [['SIGTERM'], ['handle_term']],
          explanation:
            'signal.signal(signal.SIGTERM, handle_term) installs the handler. The handler only sets a flag, which keeps it async-signal-safe, and the main loop notices the flag between jobs and exits with status 0 so Kubernetes sees a clean stop.',
        },
      ],
      takeaway:
        'A 30-second shutdown plus exit 137 means SIGTERM never reached a handler: fix PID 1 with exec-form CMD, a real handler, or an init like tini.',
    },

    // ───────────────────────── C. Virtual memory ─────────────────────────
    {
      id: 'linux-vm',
      title: 'Virtual memory, page faults, RSS vs VSZ',
      level: 'core',
      setup:
        "The interviewer shows you a monitoring dashboard where a service has 12 GB of virtual size on an 8 GB machine, and asks whether to panic.",
      steps: [
        {
          id: 'linux-vm-1',
          kind: 'open',
          interviewer:
            'A Java service reports VSZ of 12 GB on an 8 GB host and nothing is wrong. Explain virtual memory, what a page fault is, and why VSZ and RSS tell different stories.',
          modelAnswer:
            "Each process sees its own virtual address space, and the MMU translates virtual pages to physical frames through page tables. The kernel hands out address space lazily: `malloc` or `mmap` only reserves a range, and physical memory is assigned on first touch. That first touch raises a **page fault**, the kernel picks a free frame, and the instruction retries.\n\nFaults come in two kinds. A minor fault is resolved without disk IO, for example a zeroed anonymous page or a file page already in the page cache. A major fault needs IO, such as reading a file page from disk or bringing a page back from swap, and those are the ones that hurt latency.\n\nVSZ is the total size of mappings, including reserved but never touched heap, thread stacks, mapped libraries and mmapped files, so it can legitimately exceed RAM. RSS is the pages currently resident in RAM, though shared pages are counted in every process that maps them, so summing RSS overcounts; PSS divides shared pages fairly.\n\nSo I would not alert on VSZ. I'd watch RSS or the cgroup's working set, `VmSwap`, and the major fault rate, and compare them against the limit.",
          keyPoints: [
            'Virtual address space is allocated lazily; physical pages come on first touch',
            'Minor fault: no disk IO. Major fault: needs disk or swap IO',
            'VSZ counts all mappings, RSS only resident pages',
            'Shared pages are double counted in RSS; PSS corrects it',
            'Alert on RSS, swap and major faults rather than VSZ',
          ],
          code: {
            lang: 'bash',
            caption: 'Compare virtual and resident size for one process.',
            source:
              'grep -E "VmSize|VmRSS|VmSwap" /proc/$PID/status\ngrep -E "^(Rss|Pss|Swap):" /proc/$PID/smaps_rollup\nps -o pid,vsz,rss,min_flt,maj_flt,cmd -p $PID',
          },
        },
        {
          id: 'linux-vm-2',
          kind: 'mcq',
          bridge: 'Good. Let me check the fault distinction.',
          interviewer:
            'A process calls malloc for 100 MB and then writes to a page it has never touched. What kind of fault is that first write?',
          options: [
            {
              text: 'A major fault, because malloc has to read the page from disk.',
              why: 'Anonymous memory has no backing file. The kernel supplies a zero-filled frame with no disk read, so this is not a major fault.',
            },
            {
              text: 'A minor fault: the kernel maps a zeroed page without any disk IO.',
              why: 'Correct. The page fault handler allocates a frame, zeroes it, and updates the page table. No IO is needed.',
            },
            {
              text: 'No fault, because malloc already allocated 100 MB of physical memory.',
              why: 'malloc usually only reserves address space. Physical frames are assigned lazily when pages are touched.',
            },
            {
              text: 'A segmentation fault, because the page is not mapped yet.',
              why: 'The range is mapped, only not backed by a frame yet. The kernel resolves it transparently; a segfault would only occur for an address outside any mapping.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'linux-vm-3',
          kind: 'code-fill',
          bridge: 'Now show me how you would watch it live on a box with no monitoring.',
          interviewer: 'Fill in the fields to read resident memory and swap usage for a process straight from /proc.',
          lang: 'bash',
          template: 'grep -E "___|___" /proc/$PID/status',
          blanks: [['VmRSS'], ['VmSwap']],
          explanation:
            'VmRSS is resident memory and VmSwap is how much of the process currently lives in swap. Growing VmRSS points at a leak or a cache; growing VmSwap with a stable RSS means the kernel is already evicting it, which usually shows up as major faults and latency.',
        },
      ],
      takeaway:
        'VSZ is address space, RSS is what is resident: alert on RSS or working set plus swap and major faults, never on VSZ alone.',
    },

    // ───────────────────────── D. Page cache ─────────────────────────
    {
      id: 'linux-pagecache',
      title: 'The page cache and "free memory is low"',
      level: 'warmup',
      setup:
        "A junior engineer pages you because a database host shows only 200 MB free out of 64 GB. The interviewer asks how you would respond.",
      steps: [
        {
          id: 'linux-pagecache-1',
          kind: 'open',
          interviewer:
            'The host shows 200 MB free out of 64 GB and someone wants to restart it. How do you tell whether memory is actually a problem?',
          modelAnswer:
            "On Linux, unused RAM is wasted RAM. The kernel uses almost everything not claimed by processes as page cache for file data and as buffers, and it drops that cache immediately when a process needs the memory. So a small `free` value is normal and healthy.\n\nWhat I look at is `available` in `free -h`, which is `MemAvailable` in `/proc/meminfo`. It estimates how much could be given to applications without swapping, including reclaimable cache. If that is large, nothing is wrong.\n\nReal pressure looks different. `available` is small, swap is being used, and `vmstat 1` shows nonzero `si` and `so`, major page faults are climbing, or `dmesg` shows OOM kills. On modern kernels the pressure stall information in `/proc/pressure/memory` is a good direct signal.\n\nI would also say don't schedule a job that drops the caches. `echo 3 > /proc/sys/vm/drop_caches` throws away data that the database will immediately read back from disk, so it only makes latency worse. On this database host a big page cache is exactly what we want.",
          keyPoints: [
            'Free memory is not the metric; MemAvailable is',
            'Page cache is reclaimable and reused on demand',
            'Real pressure: swap activity, major faults, PSI, OOM kills',
            'drop_caches hurts performance and does not fix anything',
          ],
          code: {
            lang: 'bash',
            caption: 'Is it cache or real pressure?',
            source:
              'free -h\ngrep -E "MemAvailable|^Cached|Dirty|SwapFree" /proc/meminfo\nvmstat 1 5\ncat /proc/pressure/memory',
          },
        },
        {
          id: 'linux-pagecache-2',
          kind: 'oneword',
          bridge: 'Right, so which number do you read?',
          interviewer: 'Which /proc/meminfo field estimates how much memory is available for new applications without swapping?',
          accepted: ['MemAvailable', 'Mem Available', 'available'],
          explanation:
            'MemAvailable adds free memory and the portion of page cache and reclaimable slab that can be dropped without hurting the system. It is what the available column of free reports.',
        },
        {
          id: 'linux-pagecache-3',
          kind: 'mcq',
          bridge: 'Good. Now a trap people fall into with the cache.',
          interviewer:
            'A teammate adds a nightly cron that runs sync and drops caches "to keep memory clean". What is the most likely effect?',
          options: [
            {
              text: 'Nothing, since the kernel would have freed the cache anyway.',
              why: 'The kernel frees cache only when it needs the memory. Dropping it early discards useful data that would have stayed warm.',
            },
            {
              text: 'Applications gain memory and run faster.',
              why: 'Cache was never taking memory away from applications, because it is reclaimed on demand. Nothing is gained.',
            },
            {
              text: 'After the drop, reads go to disk again, causing a latency spike while the cache warms up.',
              why: 'Correct. Hot file data must be re-read from storage, so latency and disk IO spike until the cache is repopulated.',
            },
            {
              text: 'The cron fixes memory leaks in long-running processes.',
              why: 'drop_caches only affects the page cache, dentries and inodes. It never touches anonymous process memory, so it cannot fix a leak.',
            },
          ],
          answerIndex: 2,
        },
      ],
      takeaway:
        'Low free memory is normal on Linux; judge by MemAvailable, swap activity, major faults and PSI, and never schedule drop_caches as a fix.',
    },

    // ───────────────────────── E. OOM killer ─────────────────────────
    {
      id: 'linux-oom',
      title: 'The OOM killer and container memory limits',
      level: 'deep',
      setup:
        "A FastAPI service in Kubernetes restarts every few hours. The interviewer wants to see a disciplined diagnosis, not a guess.",
      steps: [
        {
          id: 'linux-oom-1',
          kind: 'open',
          interviewer:
            "Your pod's restart count keeps climbing and kubectl shows the last state as OOMKilled. Explain what the OOM killer is, how a container limit triggers it, and how you would confirm the cause.",
          modelAnswer:
            "The OOM killer is the kernel's last resort when it cannot reclaim enough memory. It picks a victim by badness score, which is mostly about memory use adjusted by `oom_score_adj`, and sends it SIGKILL. In a container there are two flavours. With a cgroup limit (`memory.max` in cgroup v2), the kernel first reclaims page cache within that cgroup, and if usage still exceeds the limit it kills a process inside the cgroup. That is not the host running out of memory. The other flavour is a global OOM when the whole node is exhausted.\n\nI confirm it three ways. `kubectl describe pod` shows `OOMKilled` and exit code 137. On the node, `dmesg -T | grep -i -E 'oom|killed process'` shows a line naming the cgroup and the process, with its RSS at the time. And the cgroup files, `memory.events` with its `oom_kill` counter and `memory.peak` where available, show the high-water mark.\n\nThen I need to decide between a leak and an undersized limit. A sawtooth that climbs steadily to the limit suggests a leak. A step on traffic suggests a legitimately larger working set. I'd fix the leak first; just raising the limit is a trade-off that buys time but moves the same crash to a later date.",
          keyPoints: [
            'Kernel OOM kills a victim with SIGKILL when reclaim fails',
            'cgroup limit OOM is per-container, not the whole host',
            'Evidence: OOMKilled/137, dmesg kill line, memory.events',
            'Distinguish a leak (steady climb) from a bigger working set',
            'Raising the limit only delays a leak',
          ],
          code: {
            lang: 'bash',
            caption: 'Evidence on the node.',
            source:
              'dmesg -T | grep -i -E "out of memory|killed process"\ncat /sys/fs/cgroup/memory.events\ncat /sys/fs/cgroup/memory.max\ngrep -E "VmRSS|VmSwap" /proc/$PID/status',
          },
        },
        {
          id: 'linux-oom-2',
          kind: 'code-bug',
          bridge: 'Right. Here is the service. Where is the leak?',
          interviewer: 'This endpoint grows without bound under real traffic. Which line leaks?',
          code: {
            lang: 'python',
            source:
              'from fastapi import FastAPI\n\napp = FastAPI()\n_reports: dict[str, bytes] = {}\n\n@app.get("/report/{key}")\nasync def report(key: str):\n    if key not in _reports:\n        _reports[key] = b"x" * 5_000_000\n    return {"size": len(_reports[key])}',
          },
          bugLines: [9],
          explanation:
            'The module-level dict is keyed by caller-supplied input and never evicts, so each new key pins about 5 MB forever and a client can walk the key space. Bound the cache (functools.lru_cache, cachetools TTLCache, or an external cache such as Redis) and validate the key.',
          fixedSource:
            'from functools import lru_cache\nfrom fastapi import FastAPI\n\napp = FastAPI()\n\n@lru_cache(maxsize=32)\ndef build_report(key: str) -> bytes:\n    return b"x" * 5_000_000\n\n@app.get("/report/{key}")\nasync def report(key: str):\n    return {"size": len(build_report(key))}',
        },
        {
          id: 'linux-oom-3',
          kind: 'mcq',
          bridge: 'Good. Now what does the platform report when that happens?',
          interviewer:
            'The container is killed by the cgroup OOM killer. What exit code does the runtime report for the main process?',
          options: [
            {
              text: '1, a generic application error.',
              why: 'Exit code 1 means the program itself exited with an error. A SIGKILL from the kernel gives the process no chance to choose a status.',
            },
            {
              text: '139, which means segmentation fault.',
              why: '139 is 128 plus 11 (SIGSEGV). That is a crash from an invalid memory access, not an OOM kill.',
            },
            {
              text: '143, which means graceful shutdown.',
              why: '143 is 128 plus 15 (SIGTERM). The OOM killer uses SIGKILL, not SIGTERM.',
            },
            {
              text: '137, which is 128 plus signal 9 (SIGKILL).',
              why: 'Correct. Shells and runtimes report death by signal N as 128 + N. Note that 137 also appears when anything else SIGKILLs the process, such as a grace-period timeout, so confirm with dmesg or the OOMKilled reason.',
            },
          ],
          answerIndex: 3,
        },
        {
          id: 'linux-oom-4',
          kind: 'open',
          bridge: 'That covers diagnosis. Last part: you have the root cause.',
          interviewer:
            'How would you size memory requests and limits for this service, and what would you put in the postmortem?',
          modelAnswer:
            "I would size from measurements. I take the steady-state working set and the peak under load, then set the request near the typical working set so scheduling is honest, and the limit with headroom above the observed peak, roughly 20 to 30 percent, depending on how spiky it is. Setting request equal to limit for memory is attractive, since memory is not compressible like CPU. Overcommitting memory means a node-level OOM can kill innocent neighbours.\n\nI would also bound the application's own appetite: cache size caps, request body limits, and worker counts. I would alert on working set as a fraction of the limit well before it reaches 100 percent, so a leak pages us at 80 percent instead of at the kill.\n\nThe postmortem has a timeline with the first restart, the dmesg and `memory.events` evidence, the leak's root cause, why it was not caught (no memory alert, no soak test), and the fixes: bounded cache, alert on working set, and a load test that watches RSS over time. I would keep it blameless, with owners and dates on each action item. I would not claim the limit change fixed it unless the sawtooth is gone.",
          keyPoints: [
            'Size from measured steady state and peak, with headroom',
            'Memory request near typical use; limit above peak',
            'Alert on working set before the limit, not after the kill',
            'Postmortem: timeline, evidence, root cause, detection gap, owners',
          ],
          code: {
            lang: 'yaml',
            caption: 'Requests and limits sized from measurements.',
            source:
              'resources:\n  requests:\n    cpu: 250m\n    memory: 192Mi\n  limits:\n    memory: 256Mi',
          },
        },
      ],
      takeaway:
        'OOMKilled means a cgroup hit its limit and got SIGKILL (exit 137); prove it with dmesg and memory.events, then fix the leak before touching the limit.',
    },

    // ───────────────────────── F. File descriptors ─────────────────────────
    {
      id: 'linux-fds',
      title: 'File descriptors, ulimit and "too many open files"',
      level: 'core',
      setup:
        "Under load tests your service starts returning 500s with 'Too many open files'. The interviewer wants the whole story, from kernel object to fix.",
      steps: [
        {
          id: 'linux-fds-1',
          kind: 'open',
          interviewer:
            "Your service logs 'OSError: [Errno 24] Too many open files' under load. What is a file descriptor, why do sockets count, and how do you find and fix the cause?",
          modelAnswer:
            "A file descriptor is a small integer that indexes a per-process table of open file descriptions in the kernel. Regular files, pipes, epoll instances, and sockets all live in that table, so every inbound connection and every outbound call consumes one. Under load, a service with a limit of 1024 can hit that with a thousand concurrent connections, and then `accept` or `open` fails with EMFILE, which is errno 24.\n\nTo investigate, I check the limit with `cat /proc/$PID/limits` or `ulimit -n`, which is a soft limit bounded by a hard limit, and then count usage with `ls /proc/$PID/fd | wc -l`. `lsof -p $PID` shows what they are. If the count is stable and just near the limit, the limit is too low for the concurrency, so I raise it, for example `LimitNOFILE` in systemd or the container's ulimit. If it grows without bound, it is a leak, and the fix is closing resources: context managers, a shared HTTP client with a connection pool, and timeouts.\n\nI wouldn't just set the limit to a million to make the error go away, since that would hide a leak until the kernel-wide file limit becomes the problem.",
          keyPoints: [
            'fd is an index into a per-process table; sockets, pipes, files all count',
            'EMFILE is errno 24; limit is soft/hard ulimit -n',
            'Inspect /proc/PID/limits, /proc/PID/fd, lsof',
            'Stable near limit means raise it; unbounded growth means a leak',
            'Fix leaks with context managers and pooled clients',
          ],
          code: {
            lang: 'bash',
            caption: 'Limit, usage and contents.',
            source:
              'grep "open files" /proc/$PID/limits\nls /proc/$PID/fd | wc -l\nlsof -p $PID | awk \'{print $5}\' | sort | uniq -c | sort -rn',
          },
        },
        {
          id: 'linux-fds-2',
          kind: 'code-bug',
          bridge: 'Good. Here is a handler that triggers it. Find the leak.',
          interviewer: 'This health-probe endpoint exhausts descriptors after enough calls. Which line is the root cause?',
          code: {
            lang: 'python',
            source:
              'import socket\nfrom fastapi import FastAPI\n\napp = FastAPI()\n\n@app.get("/probe/{host}")\ndef probe(host: str):\n    s = socket.create_connection((host, 80), timeout=2)\n    s.sendall(b"PING")\n    data = s.recv(100)\n    return {"ok": bool(data)}',
          },
          bugLines: [8],
          explanation:
            'The socket is opened and never closed, so each request leaks one descriptor until the process hits ulimit -n; any exception between open and return leaks it too. Use a with block so it is closed on every path.',
          fixedSource:
            'import socket\nfrom fastapi import FastAPI\n\napp = FastAPI()\n\n@app.get("/probe/{host}")\ndef probe(host: str):\n    with socket.create_connection((host, 80), timeout=2) as s:\n        s.sendall(b"PING")\n        data = s.recv(100)\n    return {"ok": bool(data)}',
        },
        {
          id: 'linux-fds-3',
          kind: 'oneword',
          bridge: 'Right. Now suppose ss shows thousands of sockets stuck in a particular state.',
          interviewer: 'In ss output, which TCP state means the peer has closed its side but your application has not yet called close()?',
          accepted: ['CLOSE_WAIT', 'CLOSE WAIT', 'closewait'],
          explanation:
            'CLOSE_WAIT piles up when the remote end sent FIN and the local app never closed its socket. It points at a bug in your code, usually a leaked connection, unlike TIME_WAIT, which is normal protocol housekeeping.',
        },
        {
          id: 'linux-fds-4',
          kind: 'code-fill',
          bridge: 'Good. Finally, reproduce it deliberately so you can see it fail.',
          interviewer: 'Fill in the command to run the container with a 256 MB memory cap and a deliberately low open-files limit.',
          lang: 'bash',
          template:
            'docker run --memory=___ --ulimit ___=64:64 -p 8000:8000 leaky-api:latest',
          blanks: [['256m', '256M', '256mb'], ['nofile']],
          explanation:
            '--memory=256m sets the cgroup memory limit and --ulimit nofile=soft:hard sets RLIMIT_NOFILE for the container. With 64 descriptors the leaking handler fails within a few dozen requests, which makes the symptom easy to capture with lsof and ss.',
        },
      ],
      takeaway:
        'Too many open files is either a limit that is too low or a leak; count /proc/PID/fd over time to tell them apart, and use CLOSE_WAIT as the leak tell.',
    },

    // ───────────────────────── G. cgroups and namespaces ─────────────────────────
    {
      id: 'linux-cgroups-ns',
      title: 'A container is a process: namespaces and cgroups',
      level: 'core',
      setup:
        "The interviewer asks the question that separates people who use Docker from people who understand it.",
      steps: [
        {
          id: 'linux-cgroups-ns-1',
          kind: 'open',
          interviewer:
            "What is a container, really? Don't use the word 'lightweight VM'.",
          modelAnswer:
            "A container is an ordinary Linux process, or a tree of them, started with two kernel features applied: namespaces to limit what it can see, and cgroups to limit what it can use. There is no container object in the kernel.\n\nNamespaces give it a private view. The pid namespace makes it see itself as PID 1 and hides other processes. The net namespace gives it its own interfaces, routing table and ports. The mnt namespace gives it its own mount table, typically a root filesystem from the image layers. The uts namespace gives its own hostname, and ipc and cgroup namespaces do the same for their areas. The user namespace maps uids, so root inside can be an unprivileged user outside.\n\nCgroups handle resource control and accounting: `memory.max` for memory limits, `cpu.max` for a CPU quota, `pids.max`, and IO limits. Add dropped capabilities, seccomp filters, and an LSM like AppArmor or SELinux for hardening.\n\nThe key trade-off: all containers share the host kernel, so you get fast startup and density but a weaker boundary than a VM. A kernel exploit escapes every container, so for hostile multi-tenant workloads I would add gVisor, Kata or a VM layer.",
          keyPoints: [
            'No kernel container object: it is a process plus namespaces and cgroups',
            'Namespaces limit visibility: pid, net, mnt, uts, ipc, user, cgroup',
            'cgroups limit and account resources: memory, CPU, pids, IO',
            'Containers share the host kernel, so isolation is weaker than a VM',
          ],
          code: {
            lang: 'bash',
            caption: 'Create the namespaces by hand.',
            source:
              'sudo unshare --pid --fork --mount-proc --uts --net bash\nhostname sandbox\nps aux\nip link',
          },
        },
        {
          id: 'linux-cgroups-ns-2',
          kind: 'mcq',
          bridge: 'Good. Let me map specific symptoms to specific namespaces.',
          interviewer:
            'Two containers on the same host both listen on port 8080 without conflict, each with its own eth0. Which namespace makes that possible?',
          options: [
            {
              text: 'The mount namespace.',
              why: 'It isolates the filesystem view. It has no effect on network ports or interfaces.',
            },
            {
              text: 'The network namespace.',
              why: 'Correct. Each net namespace has its own interfaces, routing table, iptables rules and port space, so two sockets can bind the same port in different namespaces.',
            },
            {
              text: 'The pid namespace.',
              why: 'It isolates process ids. Two processes could still collide on a port if they shared a network namespace.',
            },
            {
              text: 'The user namespace.',
              why: 'It remaps uids and gids and does not isolate network resources.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'linux-cgroups-ns-3',
          kind: 'code-fill',
          bridge: 'Now the resource side. Show me you can do what Docker does with a limit.',
          interviewer: 'With cgroup v2, fill in the files to cap a new group at 256 MiB and move the current shell into it.',
          lang: 'bash',
          template:
            'sudo mkdir /sys/fs/cgroup/demo\necho 268435456 | sudo tee /sys/fs/cgroup/demo/___\necho $$ | sudo tee /sys/fs/cgroup/demo/___',
          blanks: [['memory.max'], ['cgroup.procs']],
          explanation:
            'memory.max is the hard limit in bytes and cgroup.procs takes a pid to move into the group. This assumes the memory controller is enabled in the parent via cgroup.subtree_control, which systemd usually arranges on a modern distribution.',
        },
        {
          id: 'linux-cgroups-ns-4',
          kind: 'open',
          bridge: 'You mentioned the shared kernel. Follow that thread.',
          interviewer:
            'Your security team asks whether running untrusted customer code in plain Docker containers is acceptable. What do you tell them?',
          modelAnswer:
            "I would say it depends on how hostile the code is. Containers are a good isolation boundary between cooperating services but not a strong one against an attacker, because every container shares the host kernel and its attack surface of roughly 300 syscalls and many subsystems. One kernel bug or a misconfiguration such as `--privileged`, a mounted Docker socket, or host path mounts can mean full host compromise.\n\nIf customers run arbitrary code, I want layers. Rootless or user-namespace remapping so container root is not host root. A seccomp profile and dropped capabilities. A read-only root filesystem, no privilege escalation, and limits on memory, CPU and pids so a fork bomb is contained. Network policy so it cannot reach internal services or the cloud metadata endpoint.\n\nAnd for truly untrusted code I'd move the boundary: a sandboxed runtime like gVisor, which intercepts syscalls in user space, or microVMs like Firecracker or Kata. The trade-off is some startup time and IO overhead against a much smaller attack surface. For my own first-party services, hardened plain containers are fine. For multi-tenant execution, I'd recommend a microVM-class boundary.",
          keyPoints: [
            'Shared kernel means a kernel bug breaks isolation for all containers',
            'Harden: userns or rootless, seccomp, dropped caps, read-only fs, pids limit',
            'Avoid --privileged and mounting the Docker socket',
            'For hostile code use gVisor, Kata or a microVM',
          ],
        },
      ],
      takeaway:
        'A container is a process with namespaces (what it sees) and cgroups (what it uses); because the kernel is shared, treat the boundary as weaker than a VM.',
    },

    // ───────────────────────── H. CPU, load, throttling ─────────────────────────
    {
      id: 'linux-cpu-load',
      title: 'Load average, iowait and CPU throttling',
      level: 'deep',
      setup:
        "An API has random latency spikes. Dashboards show CPU well below capacity, and the interviewer wants you to explain why.",
      steps: [
        {
          id: 'linux-cpu-load-1',
          kind: 'open',
          interviewer:
            'uptime shows a load average of 20 on an 8-core host, but top says the CPUs are 15% busy. Walk me through how that can be true and how you investigate.',
          modelAnswer:
            "Load average on Linux counts tasks that are runnable plus tasks in uninterruptible sleep, state D, averaged over 1, 5 and 15 minutes. It's not CPU utilization and it's not normalised by core count. So a load of 20 on 8 cores with idle CPUs means a lot of tasks are blocked, almost always on IO such as a slow disk or an NFS mount, rather than waiting for CPU.\n\nFirst I run `vmstat 1`. The `r` column is runnable tasks, `b` is blocked tasks, `wa` is iowait, and `cs` is context switches. High `b` and `wa` with a low `r` confirms an IO bottleneck. Note that iowait is just CPU idle time while IO is outstanding, so it's a hint, not a cause. Next, `iostat -x 1` shows device latency and queue depth, and `ps -eo state,pid,wchan:20,cmd | awk '$1==\"D\"'` shows which tasks are stuck and where. `dmesg` may show disk or NFS errors.\n\nIf instead `r` is well above the core count and user CPU is high, it's real CPU saturation, so I'd use `perf top` or a profiler. The opposite signal, high load with low CPU, is a very different fix: storage, not compute.",
          keyPoints: [
            'Load counts runnable plus uninterruptible (D) tasks; not normalised by cores',
            'High load with idle CPU usually means tasks blocked on IO',
            'vmstat columns r, b, wa, cs separate CPU from IO waiting',
            'iowait is idle time with IO pending, a hint rather than a cause',
            'Find D-state tasks and device latency with ps and iostat',
          ],
          code: {
            lang: 'bash',
            caption: 'Separate CPU wait from IO wait.',
            source:
              'uptime\nvmstat 1 5\niostat -x 1 3\nps -eo state,pid,wchan:20,cmd | awk \'$1=="D"\'',
          },
        },
        {
          id: 'linux-cpu-load-2',
          kind: 'mcq',
          bridge: 'Good. Let me check the iowait nuance.',
          interviewer: 'What does a high iowait percentage in top actually measure?',
          options: [
            {
              text: 'The share of time CPUs were idle while at least one task was waiting on outstanding IO.',
              why: 'Correct. It is a flavour of idle time, so a busy CPU hides it, and a mostly idle system with one blocked reader can show a high value.',
            },
            {
              text: 'The share of time the CPU was busy performing disk IO.',
              why: 'Waiting for IO does not use the CPU. DMA and the device do the transfer while the CPU is idle or running something else.',
            },
            {
              text: 'The disk utilisation percentage reported by the device.',
              why: 'Device utilisation comes from iostat and is a different metric. iowait is computed per CPU from scheduler accounting.',
            },
            {
              text: 'The time spent in interrupt handlers for disk controllers.',
              why: 'Interrupt time is reported separately as hi and si. iowait is idle time with IO pending.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'linux-cpu-load-3',
          kind: 'code-fill',
          bridge: 'Now the container case: CPU is "idle" yet requests are slow.',
          interviewer: 'Fill in the cgroup v2 stat field that counts how many scheduling periods the container was throttled, and the file that holds the quota.',
          lang: 'bash',
          template:
            'cat /sys/fs/cgroup/cpu.stat | grep ___\ncat /sys/fs/cgroup/___',
          blanks: [['nr_throttled'], ['cpu.max']],
          explanation:
            'cpu.stat reports nr_periods, nr_throttled and throttled_usec; rising nr_throttled means the container used its quota early in a period and was paused. cpu.max holds "quota period", for example 50000 100000 for half a CPU. On cgroup v1 the equivalents are cpu.cfs_quota_us and cpu.stat.',
        },
        {
          id: 'linux-cpu-load-4',
          kind: 'open',
          bridge: 'That is the symptom. What do you do about it?',
          interviewer:
            'A Kubernetes service with a 1-CPU limit has fine average CPU but bad p99 latency, and nr_throttled is climbing. What do you do?',
          modelAnswer:
            "The CFS quota is enforced per period, typically 100 ms. A limit of 1 CPU means 100 ms of CPU time per 100 ms window across all threads. A multi-threaded service can burn that quota in a few milliseconds of wall time with many threads running in parallel, then every thread is frozen until the next period. Average CPU looks low, but requests that land in the frozen window wait, and that is your p99.\n\nI would confirm by graphing the throttled periods ratio from `container_cpu_cfs_throttled_periods_total` against p99, and see if they correlate. Then the options are trade-offs. Raising the CPU limit is simplest. Removing CPU limits while keeping a correct request is common practice, since the request already gives a proportional share under contention, but it removes the noisy-neighbour cap and some clusters forbid it. I would also reduce thread and worker counts to fit the quota, for example making the runtime aware of the cgroup limit, since older runtimes sized pools from the host core count. Finally, consider the CPU manager's static policy for latency-critical pods.\n\nMy recommendation: right-size the request, raise or drop the limit for latency-sensitive services, and alert on throttle ratio.",
          keyPoints: [
            'CFS quota is per period (about 100 ms) across all threads',
            'Bursty multi-threaded work exhausts quota early, then stalls',
            'Confirm: nr_throttled or throttled periods correlates with p99',
            'Options: raise or drop limit, fit thread pools to the quota',
            'Requests still guarantee a share under contention',
          ],
        },
      ],
      takeaway:
        'Load average mixes CPU and IO waiting, and a cgroup quota can throttle a container that looks idle: check vmstat for IO and cpu.stat for throttling.',
    },

    // ───────────────────────── I. Permissions ─────────────────────────
    {
      id: 'linux-perms',
      title: 'Permissions, setuid and why not root',
      level: 'core',
      setup:
        "A security review flags that every image in your fleet runs as root. The interviewer asks you to defend the finding.",
      steps: [
        {
          id: 'linux-perms-1',
          kind: 'open',
          interviewer:
            'Explain the Linux permission model briefly, what setuid does, and why containers should not run as root even though they are isolated.',
          modelAnswer:
            "Every file has an owner, a group, and three permission triplets for owner, group and others, covering read, write and execute. A process has an effective uid and gids, and the kernel checks those against the file mode. Root, uid 0, bypasses most checks, though in practice that bypass is split into capabilities such as `CAP_NET_BIND_SERVICE` or `CAP_SYS_ADMIN`.\n\nThe setuid bit on an executable makes the process run with the file owner's effective uid rather than the caller's. That's how `passwd` can edit the shadow file for an ordinary user. It's also dangerous: a bug in a setuid root binary is a privilege escalation, so I'd mount data volumes `nosuid` and strip unneeded setuid binaries from images.\n\nContainers shouldn't run as root because isolation is only as strong as the kernel and configuration. Without user namespaces, uid 0 in the container is uid 0 on the host, so a container escape, a writable host mount, or a leaked socket gives full host control. Non-root narrows the blast radius, and many exploits need root inside the container.\n\nMy baseline is a numeric `USER` in the Dockerfile, `runAsNonRoot`, `allowPrivilegeEscalation: false`, dropped capabilities, and a read-only root filesystem.",
          keyPoints: [
            'Owner/group/other with rwx, checked against effective uid and gids',
            'setuid runs the binary as its owner; a bug becomes privilege escalation',
            'Capabilities split root powers; drop the ones not needed',
            'Without a user namespace, container root is host uid 0',
            'Baseline: non-root USER, no privilege escalation, drop caps, read-only fs',
          ],
          code: {
            lang: 'text',
            caption: 'Create an unprivileged user in the image.',
            source:
              'RUN groupadd --gid 10001 app && useradd --uid 10001 --gid app --no-create-home app\nUSER 10001:10001',
          },
        },
        {
          id: 'linux-perms-2',
          kind: 'oneword',
          bridge: 'Good. Name the mechanism.',
          interviewer: 'What is the name of the permission bit that makes an executable run with its file owner\'s effective user id?',
          accepted: ['setuid', 'suid', 'set-uid', 'set user id', 'setuid bit'],
          explanation:
            'The setuid bit (chmod u+s) shows as an s in the owner execute position. The process starts with the owner as its effective uid, which is how passwd and sudo gain the privilege they need.',
        },
        {
          id: 'linux-perms-3',
          kind: 'mcq',
          bridge: 'A practical point about non-root services now.',
          interviewer:
            'You switch a web server image to a non-root user and it now fails to start on port 80. What is the best fix?',
          options: [
            {
              text: 'Go back to running as root.',
              why: 'That removes the protection you were adding. The failure is a configuration problem and does not need root.',
            },
            {
              text: 'Run the container with --privileged so it can bind any port.',
              why: 'Privileged mode removes most isolation and is far worse than the problem it solves.',
            },
            {
              text: 'Listen on an unprivileged port such as 8080 and map 80 to it at the Service or load balancer.',
              why: 'Correct. Ports below 1024 are privileged by default (CAP_NET_BIND_SERVICE or the net.ipv4.ip_unprivileged_port_start sysctl). Using a high port in the container avoids needing any capability.',
            },
            {
              text: 'Make the binary setuid root.',
              why: 'That reintroduces root for the process and adds an escalation path. It is the opposite of the goal.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'linux-perms-4',
          kind: 'code-bug',
          bridge: 'Last check: review this hardening block as if it were a pull request.',
          interviewer: 'This pod spec is meant to be locked down. Which line undermines it?',
          code: {
            lang: 'yaml',
            source:
              'securityContext:\n  runAsNonRoot: true\n  runAsUser: 10001\n  allowPrivilegeEscalation: true\n  readOnlyRootFilesystem: true\n  capabilities:\n    drop: ["ALL"]',
          },
          bugLines: [4],
          explanation:
            'allowPrivilegeEscalation: true lets a process gain more privileges than its parent, for example through a setuid binary, which defeats the rest of the block. Set it to false.',
          fixedSource:
            'securityContext:\n  runAsNonRoot: true\n  runAsUser: 10001\n  allowPrivilegeEscalation: false\n  readOnlyRootFilesystem: true\n  capabilities:\n    drop: ["ALL"]',
        },
      ],
      takeaway:
        'Run as a numeric non-root user with no privilege escalation and dropped capabilities, because setuid binaries and shared-kernel escapes make root inside a container risky.',
    },

    // ───────────────────────── J. Toolbelt triage ─────────────────────────
    {
      id: 'linux-toolbelt',
      title: 'Debugging toolbelt: triage a slow host',
      level: 'core',
      setup:
        "The interviewer gives you SSH access to a misbehaving production box and asks you to think out loud.",
      steps: [
        {
          id: 'linux-toolbelt-1',
          kind: 'open',
          interviewer:
            'A service on a Linux host is slow and you have SSH access, nothing else. Walk me through your first five minutes and which tools you reach for.',
          modelAnswer:
            "I'd start broad and narrow down, using resources one at a time: CPU, memory, disk, network. First `uptime` for load and `top` or `htop` to see who is consuming CPU and memory, including state D tasks. Then `vmstat 1` for run queue, swap in and out, iowait and context switches, and `iostat -x 1` for device latency and queue depth.\n\nFor memory, `free -h` and `dmesg -T | tail` to look for OOM kills or disk errors. For the process itself, `ps`, then `/proc/$PID/status` and `/proc/$PID/limits`, and `lsof -p` to count descriptors. For the network, `ss -s` for socket totals and `ss -tnp` to see states and queues, noticing CLOSE_WAIT piles or full Recv-Q.\n\nFor logs and service state, `systemctl status` and `journalctl -u svc --since '15 min ago'`. If those don't explain it, I go deeper: `strace -f -p $PID -c` to see which syscalls dominate or block, and `perf top` or `perf record -g` for the hot functions on CPU.\n\nThe discipline is to form a hypothesis from the cheap tools before reaching for the invasive ones, since strace can slow a hot process a lot, so I'd attach briefly and in production prefer perf or eBPF-based tools.",
          keyPoints: [
            'Go resource by resource: CPU, memory, disk, network',
            'Cheap tools first: top, vmstat, iostat, free, ss, dmesg',
            'Process internals via /proc, lsof, systemctl and journalctl',
            'Deep tools: strace for syscalls, perf for CPU hot spots',
            'strace has real overhead on a hot production process',
          ],
          code: {
            lang: 'bash',
            caption: 'A first-pass triage script.',
            source:
              'uptime; free -h; vmstat 1 3\niostat -x 1 2\nss -s\ndmesg -T | tail -20\njournalctl -u myapp --since "15 min ago" -p warning',
          },
        },
        {
          id: 'linux-toolbelt-2',
          kind: 'mcq',
          bridge: 'Good. Let me test tool selection with a specific symptom.',
          interviewer:
            'A process is alive but uses almost no CPU and is not answering. You suspect it is blocked on a syscall. Which tool tells you what it is stuck on?',
          options: [
            {
              text: 'iostat, because blocked processes always mean disk problems.',
              why: 'Processes can block on a socket, futex, or pipe as easily as on disk. iostat only shows device-level statistics, not what one process is waiting for.',
            },
            {
              text: 'strace -p, which shows the system call the process is currently in.',
              why: 'Correct. strace attaches and shows the in-flight syscall, for example read on fd 7 or futex, and lsof or /proc/PID/fd then identifies that fd. Looking at /proc/PID/stack or wchan also helps.',
            },
            {
              text: 'vmstat, which lists blocked processes by name.',
              why: 'vmstat only reports counts in its b column. It cannot say which process is blocked or why.',
            },
            {
              text: 'dmesg, which logs every blocked syscall.',
              why: 'dmesg holds kernel messages. It does not record per-process syscall state, apart from rare hung-task warnings.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'linux-toolbelt-3',
          kind: 'code-fill',
          bridge: 'Now put commands on it. I would like to see the invocation.',
          interviewer: 'Fill in the blanks to summarise a process\'s network syscalls with strace, then record CPU stacks with perf.',
          lang: 'bash',
          template:
            'sudo strace -f -p $PID -e trace=___ -c\nsudo ___ record -F 99 -g -p $PID -- sleep 30',
          blanks: [['network', '%network', 'connect'], ['perf']],
          explanation:
            'trace=network limits strace to socket-related syscalls and -c prints a count and time summary when you detach with Ctrl-C. perf record -F 99 -g samples at 99 Hz with call graphs for 30 seconds, and perf report or a flamegraph shows the hot code paths with far lower overhead than strace.',
        },
        {
          id: 'linux-toolbelt-4',
          kind: 'open',
          bridge: 'Good tools. Now a specific, common production question.',
          interviewer:
            'The service listens on port 8000 but clients time out. How do you check the listener, the connection states and the backlog from the host?',
          modelAnswer:
            "First I check that something is actually listening and who owns it: `ss -ltnp 'sport = :8000'`. For a listening socket, `Recv-Q` is the current accept-queue length and `Send-Q` is its configured maximum. If Recv-Q sits at or near the max, the app isn't calling `accept` fast enough, perhaps because workers are busy or the event loop is blocked, and the kernel will start dropping SYNs or ACKs, which shows up as client timeouts.\n\nNext I look at established connections: `ss -tn state established '( sport = :8000 )'`, and I count states with `ss -tan | awk '{print $1}' | sort | uniq -c`. Lots of CLOSE_WAIT means the app isn't closing sockets. Lots of SYN-RECV suggests a SYN flood or a full backlog. Then `netstat -s` or `nstat` for counters like ListenOverflows and ListenDrops confirm the queue overflow.\n\nIf the listener is fine, I'd check the path: firewall rules, security groups, and a `curl` from the host itself versus from the client. That separates an app problem from a network problem. The fix for a queue overflow is faster accepting or more workers first, and only then raising the backlog and `net.core.somaxconn`, since a bigger queue just hides a slow app behind longer waits.",
          keyPoints: [
            'ss -ltnp shows the listener and its owning process',
            'On listeners, Recv-Q is the accept queue size and Send-Q its max',
            'Count TCP states to spot CLOSE_WAIT or SYN-RECV buildup',
            'Kernel counters such as ListenOverflows confirm drops',
            'Raising the backlog masks a slow accept loop',
          ],
          code: {
            lang: 'bash',
            caption: 'Listener, states, and overflow counters.',
            source:
              "ss -ltnp 'sport = :8000'\nss -tan | awk 'NR>1 {print $1}' | sort | uniq -c\nnstat -az TcpExtListenOverflows TcpExtListenDrops",
          },
        },
      ],
      takeaway:
        'Triage resource by resource with cheap tools first, then reach for strace and perf when you have a hypothesis, remembering their overhead.',
    },

    // ───────────────────────── K. Leak postmortem ─────────────────────────
    {
      id: 'linux-leak-postmortem',
      title: 'Break it on purpose: leak, limit, postmortem',
      level: 'deep',
      setup:
        "The interviewer asks about a hands-on exercise: a service with a deliberate memory leak and another that leaks sockets, both run in constrained containers.",
      steps: [
        {
          id: 'linux-leak-postmortem-1',
          kind: 'open',
          interviewer:
            'Two services die in Docker with a 256 MB memory limit and a low ulimit -n. One leaks memory, the other leaks sockets. Using only dmesg, lsof, ss and /proc/PID/status, how do you tell which is which?',
          modelAnswer:
            "I'd read the evidence rather than guess. For the memory leaker, `dmesg -T` shows a line like 'Memory cgroup out of memory: Killed process', naming the process and its RSS near the limit. Before it dies, `/proc/PID/status` shows `VmRSS` climbing steadily, and `docker inspect` shows `OOMKilled: true` with exit code 137. The fd count stays flat, so `ls /proc/PID/fd | wc -l` doesn't move.\n\nFor the socket leaker, memory is flat and the symptom is an application error, 'Too many open files', not a kernel kill, so dmesg is quiet. `/proc/PID/limits` shows the open-files limit, and the fd count climbs to it. `lsof -p PID` is full of entries of type IPv4 or IPv6, and `ss -tanp` shows many sockets owned by that pid, often stuck in CLOSE_WAIT if the peer closed first, or ESTAB if nobody ever closes.\n\nSo the discriminating signals are: does dmesg show a kill, which counter grows in /proc (VmRSS versus the number of fds), and what states the sockets are in. With these I can tell a leak from a limit that is just too low by whether growth is bounded.",
          keyPoints: [
            'Memory leak: dmesg cgroup OOM line, VmRSS climbing, OOMKilled 137',
            'Socket leak: EMFILE in app logs, fd count at the limit, no kernel kill',
            'lsof and ss show what the descriptors are and their TCP states',
            'Growth that is unbounded means leak; a plateau means a low limit',
          ],
          code: {
            lang: 'bash',
            caption: 'Distinguishing signals side by side.',
            source:
              'dmesg -T | grep -i -E "oom|killed process"\ngrep -E "VmRSS|VmSwap|Threads" /proc/$PID/status\nls /proc/$PID/fd | wc -l\nss -tanp | grep "pid=$PID" | awk \'{print $1}\' | sort | uniq -c',
          },
        },
        {
          id: 'linux-leak-postmortem-2',
          kind: 'code-fill',
          bridge: 'Right. Now reproduce the memory case exactly.',
          interviewer: 'Fill in the run command and the check that proves the kernel killed it for memory.',
          lang: 'bash',
          template:
            'docker run -d --name leaky --memory=256m leaky-api:latest\ndocker inspect leaky --format "{{.State.___}} {{.State.ExitCode}}"',
          blanks: [['OOMKilled']],
          explanation:
            'State.OOMKilled is true when the kernel killed the container for exceeding its memory limit, and the exit code is 137. Keep in mind that a docker stop timeout also ends in 137, so pair it with the dmesg line to be sure.',
        },
        {
          id: 'linux-leak-postmortem-3',
          kind: 'mcq',
          bridge: 'One more diagnostic detail before the writeup.',
          interviewer:
            'In your measurements the leaking container shows steady RSS growth, but on a host with swap enabled it survives much longer than expected and gets very slow before dying. Why?',
          options: [
            {
              text: 'The kernel compresses the heap, so growth is cheaper than it looks.',
              why: 'Compression only applies if zswap or zram is configured, and it is not the default explanation. The usual cause is simpler.',
            },
            {
              text: 'Pages are being pushed to swap, so the limit is not reached quickly, but every access to swapped pages is a major fault.',
              why: 'Correct. Depending on how swap is configured for the cgroup, anonymous pages can be swapped out, delaying the OOM kill while major faults and IO make the service crawl. This is why many teams disable swap for containers.',
            },
            {
              text: 'The OOM killer waits for a fixed 30 seconds before acting.',
              why: 'There is no fixed delay. The kill happens when reclaim cannot free enough memory, which swap can postpone.',
            },
            {
              text: 'RSS includes page cache, so the real usage is smaller than reported.',
              why: 'RSS counts the process mapped resident pages, not the whole host page cache, so this does not explain the slowdown before death.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'linux-leak-postmortem-4',
          kind: 'open',
          bridge: 'That covers the diagnosis. Last piece: documenting it.',
          interviewer:
            'You have diagnosed both failures. What goes into the one-page postmortem, and what do you want a reader to take away?',
          modelAnswer:
            "I'd keep it to one page with a fixed structure. A summary of impact in one or two sentences. A timeline in UTC: first symptom, detection, diagnosis, fix. Then the root cause, stated precisely, for example 'an unbounded in-process dict keyed by user input grew about 5 MB per new key until the cgroup limit of 256 MB triggered the OOM killer', and for the other service, 'sockets opened per request were never closed, so the process hit the nofile limit of 64'.\n\nI'd include the evidence I used, because a postmortem without it is opinion: the dmesg line, the `VmRSS` trend, the fd count, and the `ss` state breakdown. Then 'what went well and what didn't', in particular the detection gap, such as no memory working-set alert and no fd-count metric.\n\nAction items must have owners and dates and be of the right type: fix the code with a bounded cache and context managers, add alerts on working set versus limit and on fd usage versus ulimit, add a soak test, and set a sensible limit. I'd keep the tone blameless. The takeaway for the reader is a diagnostic rule of thumb: a kernel kill with a climbing RSS means memory, and an application error with a climbing fd count means descriptors.",
          keyPoints: [
            'Impact, UTC timeline, precise root cause',
            'Include the evidence: dmesg, VmRSS trend, fd count, ss states',
            'Name the detection gap, not only the bug',
            'Action items with owners and dates, blameless tone',
          ],
        },
      ],
      takeaway:
        'Memory leaks end in a kernel OOM kill with climbing VmRSS, socket leaks end in EMFILE with a climbing fd count; the evidence tells you which, and a good postmortem records it.',
    },

    // ───────────────────────── L. Disk full ─────────────────────────
    {
      id: 'linux-disk-full',
      title: 'Disk full, inodes and deleted-but-open files',
      level: 'core',
      setup:
        "It is 3am and a host is throwing 'No space left on device'. The interviewer wants the checks in the order you would run them.",
      steps: [
        {
          id: 'linux-disk-full-1',
          kind: 'open',
          interviewer:
            "Writes fail with 'No space left on device'. df -h shows /var at 100% but du -sh /var adds up to maybe a fifth of that. Separately, on another host df -h shows plenty of free space and writes still fail. Explain both.",
          modelAnswer:
            "Two different things. When df says full and du doesn't add up, the usual cause is **deleted-but-still-open files**. Someone ran `rm` on a big log while the process kept its file descriptor, so the directory entry is gone, du can't see it, but the inode and its blocks stay allocated until the last fd closes. I find them with `lsof +L1` or `lsof -nP | grep '(deleted)'`, then restart or signal the owning process so it reopens its logs. If I can't restart, I can truncate through the fd with `: > /proc/PID/fd/N`.\n\nWhen df shows free blocks but writes fail, I run `df -i`. A filesystem has a fixed number of inodes on ext4, and millions of tiny files, such as session files, mail spool or a runaway cache directory, can exhaust them before blocks run out. The fix is deleting the files, and the lasting fix is a retention job. XFS allocates inodes dynamically, so it mostly avoids this.\n\nOther suspects: ext4 reserves around 5 percent of blocks for root, so non-root writes fail while root still works. On container hosts, check `docker system df` and the json-file container logs under `/var/lib/docker`, which grow without bound unless you set `max-size` and `max-file`. Also check journald with `journalctl --disk-usage`.",
          keyPoints: [
            'df full but du small: deleted files still held open by a process',
            'Find them with lsof +L1; restart the process or truncate via /proc/PID/fd',
            'df -i checks inode exhaustion when blocks are free',
            'Reserved root blocks, container logs and journald are the other usual suspects',
            'Fix with retention and log rotation, not one-off cleanup',
          ],
          code: {
            lang: 'bash',
            caption: 'The order I run these in.',
            source:
              'df -h; df -i\nsudo lsof +L1\nsudo du -xh --max-depth=1 /var | sort -h | tail\ndocker system df\njournalctl --disk-usage',
          },
        },
        {
          id: 'linux-disk-full-2',
          kind: 'oneword',
          bridge: 'Right, so what do you type to list open files that have already been unlinked?',
          interviewer: 'Which lsof option lists open files whose link count is below one, meaning deleted but still held open?',
          accepted: ['+L1', 'L1', 'lsof +L1'],
          explanation:
            'lsof +L1 selects open files with a link count under 1, which are exactly the deleted-but-open files. The space comes back when the holder closes the fd or exits.',
        },
        {
          id: 'linux-disk-full-3',
          kind: 'code-bug',
          bridge: 'Good. Here is the cron job someone wrote after the last incident. Does it fix it?',
          interviewer: 'This job is meant to keep the app log under 1 GB, yet the disk keeps filling. Which line is the problem?',
          code: {
            lang: 'bash',
            source:
              '#!/bin/bash\nset -e\nLOG=/var/log/app/app.log\nif [ "$(stat -c %s "$LOG")" -gt 1073741824 ]; then\n  rm "$LOG"\nfi',
          },
          bugLines: [5],
          explanation:
            'The app still holds the old file open, so rm only unlinks the name and the blocks stay allocated while the app keeps writing to the invisible file. Truncate in place (or use logrotate with copytruncate, or have the app reopen its log on a signal).',
          fixedSource:
            '#!/bin/bash\nset -e\nLOG=/var/log/app/app.log\nif [ "$(stat -c %s "$LOG")" -gt 1073741824 ]; then\n  truncate -s 0 "$LOG"\nfi',
        },
      ],
      takeaway:
        'df full with a small du means deleted-but-open files (lsof +L1); free space with failing writes means inodes (df -i); fix the retention, not just the symptom.',
    },
  ],
}
