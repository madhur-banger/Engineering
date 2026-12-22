import type { Guide } from '../guide-schema'

const r = String.raw

export const guide: Guide = {
  slug: 'linux-os',
  intro:
    "This guide explains how Linux actually runs your programs, and shows each idea working on a real kernel. You will learn what a process is and how it starts and dies, why signals and pid 1 cause 30-second shutdowns, how virtual memory, the page cache and cgroup limits decide who gets killed, why file descriptors run out, what a container really is, and how to read a slow or full host from the command line. Every concept section ends in code you can run in a Linux container (Docker on your Mac is enough), with real output pasted from my runs, and three labs at the end make you break things on purpose. It does not cover kernel development, filesystems internals beyond what an operator needs, eBPF, or detailed networking; the sources point to where to go next.",
  readingMinutes: 90,
  sections: [
  {
    id: 'mental-model',
    title: 'The mental model: a kernel, processes, and everything else is a file',
    blocks: [
      { type: 'p', text: "Linux is a kernel. It is the one program that runs with full hardware privileges, and everything you think of as an application runs on top of it in a restricted mode. The kernel's job is to share three things among many programs that do not trust each other: CPU time, memory, and devices (disks, network cards). It does that by giving every program an illusion. Each one believes it has the whole CPU, a private memory space starting at address zero, and a tidy set of files. The illusion is cheap to maintain and it breaks in predictable ways, and most production incidents on a Linux box are one of those predictable breaks." },
      { type: 'p', text: "A program asks the kernel for anything real through a **system call**: open a file, allocate memory, start a process, send a packet. A system call is a controlled jump from user mode into the kernel and back. Libraries like libc wrap them, so `open()` in C and `open()` in Python both end up at the same `openat` syscall. When you debug a misbehaving process, the syscall boundary is the most honest place to look, because the program can lie in its logs but it cannot lie to the kernel." },
      { type: 'p', text: "The second idea is that the kernel reports its own state as files. `/proc` is a virtual filesystem with one directory per process and a handful of global files such as `/proc/meminfo`. `/sys` exposes devices and, importantly for containers, the cgroup tree at `/sys/fs/cgroup`. None of these files exist on disk. Reading them makes the kernel format its current state into text. That is why the rest of this guide mostly uses `cat` and `grep`: the evidence you need during an incident is a file read away, and it does not require installing anything on a locked-down production host." },
      {
        type: 'terms',
        items: [
          { term: 'Process', meaning: 'A running program with its own virtual address space, file descriptor table, credentials and one or more threads. Identified by a pid.' },
          { term: 'Thread', meaning: 'A schedulable unit of execution inside a process. Threads of one process share memory and file descriptors but each has its own stack and registers.' },
          { term: 'System call', meaning: 'The controlled entry point from user code into the kernel, for example openat, mmap, clone, execve, read, write.' },
          { term: 'Virtual memory', meaning: 'Each process sees a private address space. The kernel and the MMU map pages of it onto physical RAM frames only when they are first used.' },
          { term: 'Signal', meaning: 'A small asynchronous notification the kernel delivers to a process, such as SIGTERM (please stop) or SIGKILL (stop now, no discussion).' },
          { term: 'File descriptor', meaning: 'A small integer that indexes a per-process table of open files, sockets, pipes and other kernel objects.' },
          { term: 'Namespace', meaning: 'A kernel feature that gives a group of processes a private view of one global resource, such as the pid number space, network stack or mount table.' },
          { term: 'cgroup', meaning: 'A kernel feature that groups processes so the kernel can limit and account their CPU, memory, pids and IO.' },
        ],
      },
      { type: 'p', text: "Hold on to this picture of a process as a bundle of kernel-managed handles. A pid, a page table, a table of file descriptors, a set of credentials, a set of namespaces, and a cgroup membership. Every topic in this guide is one of those handles, what it does when things go well, and what you see when it fails. Containers, which people treat as a separate technology, turn out to be nothing more than a process whose namespace and cgroup handles point at private objects." },
      { type: 'code', lang: 'bash', caption: "Run inside any Linux container. Everything printed here is the kernel formatting its own state on demand; none of it is stored. Note that PPid is 1 because the container's first process is its pid 1.", source: r`docker run --rm python:3.12-slim sh -c 'uname -sr; grep -E "^(Name|State|Pid|PPid|Uid|Threads):" /proc/self/status; cat /proc/self/cgroup; ls /proc/self/ns | tr "\n" " "'` },
      { type: 'code', lang: 'text', caption: "Real output from my Docker Desktop VM (kernel 6.12.54-linuxkit). Your kernel version will differ; the shape will not. The cgroup line is just 0::/ because this container sees its own cgroup as the root.", source: r`Linux 6.12.54-linuxkit
Name:	grep
State:	R (running)
Pid:	8
PPid:	1
Uid:	0	0	0	0
Threads:	1
0::/
cgroup ipc mnt net pid pid_for_children time time_for_children user uts` },
      { type: 'callout', tone: 'note', title: 'macOS note', text: "Docker on a Mac runs a small Linux VM, and every container shares that VM's kernel. So `uname -r` inside a container reports the VM kernel, and anything that needs the real host (perf counters, host dmesg) is a different machine from your Mac. All outputs in this guide came from that kind of VM, running Docker 29.0.1, with cgroup v2." },
    ],
  },
  {
    id: 'processes',
    title: 'Processes: fork, exec, threads, zombies and orphans',
    blocks: [
      { type: 'p', text: "Unix starts programs in two steps, and the split is the single most useful thing to understand about processes. `fork()` makes a near-identical copy of the calling process. `execve()` then replaces the program running in that copy with a different one. A shell running `ls` forks itself, and the child calls `execve(\"/usr/bin/ls\", ...)`. Between those two calls the child is still the shell's code, which is where the shell sets up redirections: it rewires file descriptors 0, 1 and 2 and only then execs. That is why `ls > out.txt` works without `ls` knowing anything about files." },
      { type: 'p', text: "Copying a whole address space on every fork would be absurdly slow, so Linux uses **copy-on-write**. Parent and child initially share the same physical pages, marked read-only. The first time either side writes to a page, the kernel makes a private copy of just that page. A fork followed immediately by exec therefore copies almost nothing. This is also why a forked Python worker pool can still blow your memory budget: any page the children write to gets copied, and Python's reference counting writes to objects that you only meant to read." },
      { type: 'p', text: "On Linux the kernel does not have separate concepts for processes and threads. Both are created by the `clone()` system call, and its flags say what the new task shares with its creator: `CLONE_VM` for the address space, `CLONE_FILES` for the descriptor table, `CLONE_SIGHAND` for signal handlers, and so on. A thread is a task that shares nearly everything. A process is a task that shares nothing. The consequence you will feel: threads are cheap to create and trivially share data, but one thread corrupting memory or calling `exit()` takes the whole process down, whereas processes cost more and communicate through pipes and sockets but fail independently." },
      { type: 'p', text: "When a process exits, the kernel frees its memory and descriptors immediately, but it keeps a tiny record: the pid, the exit status and resource usage. That record exists so the parent can ask how the child ended, using `wait()` or `waitpid()`. Until the parent does, the child is a **zombie**, shown as state `Z` in `ps`. A zombie uses no CPU and no memory beyond its process-table slot, so one is harmless. Thousands are not, because pids are a finite resource and a full table blocks new processes from being created. You cannot `kill -9` a zombie, since it is already dead; the fix lives in the parent, which must call wait, or in killing the parent so that init adopts and reaps the children." },
      { type: 'p', text: "The opposite case is an **orphan**: the parent exits first while the child is still running. The kernel reparents the child to pid 1, or to the nearest ancestor that declared itself a subreaper with `prctl(PR_SET_CHILD_SUBREAPER)`. Orphans are fine, because init's job includes calling wait on whatever it adopts. This is the hidden duty of pid 1, and it is why running your app as pid 1 in a container without any reaping logic eventually leaks zombies if your app spawns subprocesses." },
      { type: 'code', lang: 'bash', caption: "Watching fork then exec happen. The shell calls clone (that is fork), the child then calls execve for /usr/bin/ls, and the shell waits with wait4. Needs a container with strace installed.", source: r`strace -f -e trace=clone,clone3,fork,vfork,execve,wait4 bash -c 'ls /tmp > /dev/null'` },
      { type: 'code', lang: 'text', caption: "Real output, trimmed. Look at the three lines in order: clone, then execve in the new pid 13, then wait4 returning 13 with WEXITSTATUS == 0. The flags on clone include SIGCHLD, which is what tells the parent the child ended.", source: r`execve("/usr/bin/bash", ["bash", "-c", "ls /tmp > /dev/null"], ...) = 0
clone(child_stack=NULL, flags=CLONE_CHILD_CLEARTID|CLONE_CHILD_SETTID|SIGCHLD, ...) = 13
[pid    13] execve("/usr/bin/ls", ["ls", "/tmp"], ...) = 0
[pid    13] +++ exited with 0 +++
<... wait4 resumed>[{WIFEXITED(s) && WEXITSTATUS(s) == 0}], 0, NULL) = 13` },
      { type: 'code', lang: 'python', caption: "A zombie on purpose: the child exits immediately and the parent does not wait for half a second, then reads the child's state from /proc, then reaps it. Save as zombie.py.", source: r`import os, time

def state(pid):
    with open(f"/proc/{pid}/stat") as f:
        return f.read().rsplit(")", 1)[1].split()[0]

child = os.fork()
if child == 0:
    os._exit(7)

time.sleep(0.5)
print("child", child, "state", state(child))
_, status = os.waitpid(child, 0)
print("exit code", os.waitstatus_to_exitcode(status))
try:
    state(child)
except FileNotFoundError:
    print("child entry gone after waitpid")` },
      { type: 'code', lang: 'text', caption: "Real output. The state is Z until waitpid runs, the exit status 7 is still available because the kernel kept it for us, and after the reap the /proc entry disappears.", source: r`child 6 state Z
exit code 7
child entry gone after waitpid` },
      { type: 'code', lang: 'text', caption: "Real output of orphan reparenting (the Python script is in Lab 1). The parent exits half a second after the fork; a second later the child's parent is pid 1, which here is sh because it was the container's first process. The first number is the parent's pid and varies between runs.", source: r`child: parent before = 6
child: parent after  = 1 (sh)` },
      { type: 'callout', tone: 'practice', title: "In practice: why Docker has --init", text: "Docker's own `--init` flag runs a tiny init (tini, in my run it showed up as docker-init) as pid 1 specifically so that orphans get reaped and signals get forwarded. Kubernetes has no such flag on the container spec, so teams either bake tini into the image as the entrypoint or set `shareProcessNamespace` so the pause container acts as pid 1. The wait(2) man page documents the same duty for init: it automatically waits on adopted children to remove zombies." },
      { type: 'callout', tone: 'warning', title: 'SIGCHLD set to ignore', text: "Setting SIGCHLD to SIG_IGN, or using SA_NOCLDWAIT, tells the kernel not to keep zombies at all, so children vanish without being waited on (wait(2), NOTES section). That fixes the leak but also throws away every exit status, and wait then fails with ECHILD. Fine for fire-and-forget children, wrong for a supervisor that needs to know whether a worker crashed." },
    ],
  },
  {
    id: 'signals-and-pid1',
    title: 'Signals and why PID 1 is special',
    blocks: [
      { type: 'p', text: "A signal is the kernel tapping a process on the shoulder. Each signal has a number and a name, and each process has a **disposition** per signal: take the default action, ignore it, or run a handler function you registered. For SIGTERM (15) the default action is to terminate the process, but a program can catch it, flush buffers, finish the current request and exit cleanly. SIGINT (2) is what Ctrl-C sends. SIGHUP (1) originally meant the terminal hung up, and many daemons reuse it as 'reload your config'. SIGCHLD tells a parent a child changed state." },
      { type: 'p', text: "SIGKILL (9) and SIGSTOP are different: signal(7) states that they cannot be caught, blocked or ignored. SIGKILL is not delivered to your code at all; the kernel simply removes the process, so no handler runs, no file is flushed and no lock is released. That is why the practice order is always SIGTERM first, wait, then SIGKILL as a last resort. Exit codes follow a convention: a process killed by signal N is reported as 128 + N, so 143 is SIGTERM, 137 is SIGKILL and 139 is SIGSEGV." },
      { type: 'p', text: "Standard signals do not queue. If three SIGCHLDs arrive while the process is busy, it gets one notification, so a handler that reaps exactly one child per signal will leak zombies. The correct handler loops on `waitpid(-1, WNOHANG)` until it returns 0. Handlers also run at arbitrary points in your code, between any two instructions, so the safe pattern is the one in the practice chain: the handler only sets a flag, and the main loop checks the flag between units of work." },
      { type: 'p', text: "Now the part that costs teams their deploy time. Pid 1 in a pid namespace gets special signal treatment. pid_namespaces(7) says other processes in the namespace can signal init only for signals it has installed a handler for, even if they are privileged, and from an ancestor namespace only SIGKILL and SIGSTOP get through regardless. In practice that means a program running as pid 1 without a SIGTERM handler simply does not die when sent SIGTERM from the container runtime. The runtime waits out its timeout and sends SIGKILL. You see a fixed delay (Docker stop defaults to 10 seconds, Kubernetes to 30) and exit code 137." },
      { type: 'p', text: "The second way to get it wrong is the Dockerfile shell form. `CMD python app.py` is run as `/bin/sh -c \"python app.py\"`, so the shell is pid 1 and your app is its child. The Docker reference says shell form 'does not pass signals'. The exec form `CMD [\"python\", \"app.py\"]` makes your app pid 1 directly. The robust answer for apps that spawn children is a real init such as tini, which forwards signals and reaps zombies." },
      { type: 'code', lang: 'python', caption: "sig.py: a loop that optionally installs a SIGTERM handler. Without the argument it has no handler. With the argument 'handler' it prints and exits 0.", source: r`import signal, sys, time, os

def term(signum, frame):
    print("got SIGTERM, draining", flush=True)
    sys.exit(0)

if len(sys.argv) > 1 and sys.argv[1] == "handler":
    signal.signal(signal.SIGTERM, term)
print("pid", os.getpid(), flush=True)
while True:
    time.sleep(1)` },
      { type: 'code', lang: 'dockerfile', caption: "Three images built from the same script. The only differences are whether a handler exists and whether CMD is exec form or shell form. I built them as sig-nohandler, sig-shell and sig-exec.", source: r`# Dockerfile.nohandler
FROM oslab
COPY sig.py /sig.py
CMD ["python", "/sig.py"]

# Dockerfile.shell
FROM oslab
COPY sig.py /sig.py
CMD python /sig.py handler

# Dockerfile.exec
FROM oslab
COPY sig.py /sig.py
CMD ["python", "/sig.py", "handler"]` },
      { type: 'code', lang: 'text', caption: "Real results of docker stop -t 5 on each image (Lab 1 has the script). Timing on a Docker Desktop VM is noisy: over repeated runs nohandler took between 5.3 and 7.3 seconds (one outlier run took 34 seconds, which I attribute to the VM, not Docker) and shell about 5.4 to 6.9, while exec stayed between 1.1 and 1.3. Read it as: two images ran out the 5 second grace and died with 137, the exec image stopped in about a second with exit 0.", source: r`== nohandler   (pid 1 is python, no handler)
stop took ~5 to 7s exit=137
== shell       (pid 1 is /bin/sh -c python /sig.py handler, python is pid 7)
stop took ~5 to 7s exit=137
== exec        (pid 1 is python with handler)
stop took ~1.2s   exit=0     log: got SIGTERM, draining` },
      { type: 'code', lang: 'text', caption: "Proof that the handler is what matters: /proc/1/status lists signals with handlers in SigCgt as a bitmask. Bit N-1 is signal N. Python always catches SIGINT (0x2, bit 1). The handler image also has bit 14 set, which is signal 15, SIGTERM. Running --init instead makes the same no-handler image exit 143 in 1 second, because python is no longer pid 1 and gets the default action.", source: r`# nohandler image                 # exec image
SigCgt: 0000000000000002          SigCgt: 0000000000004002

# --init with the nohandler image
1 docker-init   7 python          exit 143 in 1s` },
      { type: 'callout', tone: 'practice', title: 'In practice: Kubernetes termination order', text: "The Kubernetes pod lifecycle docs describe it directly: on deletion the kubelet asks the runtime to send TERM to the main process in each container, waits out the grace period (30 seconds by default), then sends KILL to whatever remains. If your rollout is always exactly 30 seconds slower than it should be, you are being SIGKILLed, and the cause is nearly always pid 1 not handling SIGTERM. Fix the handler or the Dockerfile; do not just shorten the grace period, because then in-flight requests really do get cut off." },
    ],
  },
  {
    id: 'virtual-memory',
    title: 'Virtual memory: pages, faults, VSZ and RSS',
    blocks: [
      { type: 'p', text: "Every process sees addresses from zero up to a very large number, and no two processes see the same physical RAM at the same address. The CPU's memory management unit translates every access through a **page table** that the kernel maintains: virtual page number in, physical frame number out. The unit is a page, 4096 bytes on the machines I ran (`getconf PAGESIZE` prints it). If an access hits a virtual page with no valid mapping, the CPU raises a **page fault** and the kernel decides what to do about it." },
      { type: 'p', text: "The key trick is laziness. When your program calls `malloc(500 MB)` or `mmap`, the kernel records that a range of addresses is valid and backed by 'zero-fill on demand', and returns immediately without touching RAM. Physical frames are assigned the first time a page is touched. That touch faults, the kernel grabs a free frame, zeroes it, fixes the page table and restarts the instruction. This is a **minor fault**: no disk IO. A **major fault** needs IO: reading a file-backed page that is not in the page cache, or bringing a page back from swap. Minor faults cost microseconds. Major faults cost a disk or network round trip, which is why a process that is swapping feels frozen." },
      { type: 'p', text: "That laziness explains the two memory numbers every tool shows. **VSZ** (VmSize) is the total size of all mappings: heap that was reserved but never touched, thread stacks, mapped libraries, memory-mapped files. It can legitimately exceed RAM, and a JVM reserving a large heap range looks scary on a dashboard while using little. **RSS** (VmRSS) counts pages currently resident in RAM. RSS has its own flaw: a shared library page mapped by 50 processes is counted in all 50, so summing RSS across processes overcounts. **PSS** divides each shared page by the number of sharers and is the right number when you add things up. The kernel is also allowed to overcommit: with the default `vm.overcommit_memory = 0` it only refuses obviously impossible requests, which is why `malloc` almost never fails and the failure shows up later as an OOM kill instead." },
      { type: 'p', text: "So what do you watch on Monday. Not VSZ. Watch RSS (or the cgroup working set), swap used (`VmSwap`), and the major fault rate. RSS steadily climbing toward a limit is a leak or an ever-growing cache. Flat RSS with rising major faults means the working set no longer fits and pages are being fetched from disk or swap over and over." },
      { type: 'code', lang: 'python', caption: "vm.py: reserve 512 MiB with an anonymous mmap, then touch one byte in every 4 KiB page of the first 256 MiB, printing VmSize, VmRSS and the process's minor and major fault counts at each step.", source: r`import mmap, os, resource

def status(keys=("VmSize", "VmRSS")):
    out = {}
    for line in open("/proc/self/status"):
        k = line.split(":")[0]
        if k in keys:
            out[k] = int(line.split()[1]) // 1024
    return out

def faults():
    r = resource.getrusage(resource.RUSAGE_SELF)
    return r.ru_minflt, r.ru_majflt

print("start      ", status(), "minflt/majflt", faults())
m = mmap.mmap(-1, 512 * 1024 * 1024)
print("mmap 512MB ", status(), "minflt/majflt", faults())
for off in range(0, 256 * 1024 * 1024, 4096):
    m[off] = 1
print("touched 256", status(), "minflt/majflt", faults())` },
      { type: 'code', lang: 'text', caption: "Real output (sizes in MiB). Reserving 512 MiB moved VmSize by about 512 and VmRSS by 1: nothing was backed yet. Touching 256 MiB moved RSS by 256 and minor faults went from 2340 to 67876. That is exactly 65536 new faults, which is 256 MiB divided by 4 KiB. Major faults stayed at 2.", source: r`start       {'VmSize': 13, 'VmRSS': 8} minflt/majflt (2340, 2)
mmap 512MB  {'VmSize': 525, 'VmRSS': 9} minflt/majflt (2340, 2)
touched 256 {'VmSize': 525, 'VmRSS': 265} minflt/majflt (67876, 2)` },
      { type: 'callout', tone: 'example', title: 'Worked example: is 12 GB of VSZ on an 8 GB host a problem', text: "Take the numbers from the run above as a pattern. The process had 525 MiB of VmSize but only 265 MiB of VmRSS, a ratio of about 2 to 1, and the untouched half costs nothing. On the 8 GB host, the 12 GB of VSZ is mostly reserved ranges. What matters is whether RSS plus the page cache the process needs fits in 8 GB. If RSS reads 3 GB, the host has 5 GB of room even though VSZ is 12 GB. If RSS is 7.8 GB and VmSwap is climbing, you are about to thrash. Alert on the second case, ignore the first." },
      { type: 'code', lang: 'bash', caption: "The three views of one process I use. smaps_rollup gives Rss and Pss together, which exposes shared pages; ps shows lifetime fault counters.", source: r`grep -E "VmSize|VmRSS|VmSwap" /proc/$PID/status
grep -E "^(Rss|Pss|Swap):" /proc/$PID/smaps_rollup
ps -o pid,vsz,rss,min_flt,maj_flt,cmd -p $PID` },
    ],
  },
  {
    id: 'page-cache',
    title: 'The page cache and why "free" memory is the wrong number',
    blocks: [
      { type: 'p', text: "Disks are slow and RAM is fast, so the kernel keeps recently used file data in RAM. This is the **page cache**. When a process reads a file, the kernel first looks for those pages in the cache; on a hit it copies from RAM, on a miss it reads from disk and leaves a copy behind. Writes go into the cache first and are marked **dirty**, then written back to disk later by background flusher threads, or immediately when a program calls `fsync`. Almost all file IO on Linux goes through this layer, including executables and shared libraries, which are just files mapped into memory." },
      { type: 'p', text: "The kernel uses nearly all RAM that applications are not using for this cache, because unused RAM earns nothing. Clean cache pages can be dropped instantly when an application needs memory, since a copy exists on disk. So `free` shows a small `free` column on any host that has been up a while, and that is health, not a problem. The number that answers 'can applications get more memory' is `MemAvailable` in `/proc/meminfo`, which estimates free memory plus the reclaimable part of the cache and slab. It is the `available` column of `free`." },
      { type: 'p', text: "Real memory pressure looks different. `MemAvailable` is small, swap is actively being used (`si` and `so` columns in `vmstat` are nonzero, not merely `swpd`), major faults are climbing, and `dmesg` shows OOM kills. Modern kernels also expose **pressure stall information** in `/proc/pressure/memory`: the kernel docs define `some` as the share of time at least one task was stalled on memory, and `full` as the share when all non-idle tasks were stalled at once, which they call thrashing. avg10, avg60 and avg300 are percentages over those windows. A database host with 200 MB free and PSI near zero is fine." },
      { type: 'p', text: "The mistake to avoid is a cron job that writes to `/proc/sys/vm/drop_caches`. The kernel docs call it non-destructive but warn against using it outside testing or debugging because it can cause significant IO and CPU. You have thrown away the warm data your database or web server would read next, and nothing was gained because cache never competed with applications. If dirty pages are the worry, the answer is `sync` and tuning writeback, not discarding clean cache." },
      { type: 'code', lang: 'python', caption: "cache.py: write 256 MiB, ask the kernel to evict those pages with posix_fadvise(DONTNEED), then read the file cold, then read it three more times warm. Prints MemAvailable and Cached (MiB) around each step.", source: r`import os, time

path = "/tmp/blob"
with open(path, "wb") as f:
    for _ in range(256):
        f.write(os.urandom(1024 * 1024))
    f.flush()
    os.fsync(f.fileno())

def avail_cached():
    d = {l.split(":")[0]: int(l.split()[1]) // 1024 for l in open("/proc/meminfo")}
    return d["MemAvailable"], d["Cached"]

def read_all():
    t = time.perf_counter()
    with open(path, "rb") as f:
        while f.read(1024 * 1024):
            pass
    return (time.perf_counter() - t) * 1000

print("after write  avail/cached MB:", avail_cached())
fd = os.open(path, os.O_RDONLY)
os.posix_fadvise(fd, 0, 0, os.POSIX_FADV_DONTNEED)
print("after evict  avail/cached MB:", avail_cached())
print(f"cold read: {read_all():.0f} ms   cached: {avail_cached()}")
for _ in range(3):
    print(f"warm read: {read_all():.0f} ms")` },
      { type: 'code', lang: 'text', caption: "Real output from one run. Timing in a Docker Desktop VM is noisy (two runs gave cold reads of 670 and 291 ms and warm reads of 50 to 215 ms), so trust the shape, not the milliseconds. The numbers that do not move are the memory ones: reading the file grew Cached by 256 MiB (2139 to 2395) while MemAvailable stayed within 15 MiB, because cache counts as available.", source: r`after write  avail/cached MB: (2461, 2395)
after evict  avail/cached MB: (2455, 2139)
cold read: 291 ms   cached: (2463, 2395)
warm read: 166 ms
warm read: 55 ms
warm read: 50 ms` },
      { type: 'code', lang: 'text', caption: "free and vmstat on the same VM. Free is 342 MiB of 3918, yet available is 2483 MiB, because 2350 MiB is buff/cache. si and so (swap in and out) are zero, which is the real all-clear. PSI shows low stall percentages.", source: r`$ free -m
       total   used   free  shared  buff/cache  available
Mem:    3918   1435    342      25        2350       2483
Swap:   1023      1   1022

$ vmstat 1 3     (trimmed to the memory, swap and cpu columns)
 r  b   swpd   free   buff  cache   si   so   us sy id wa
 1  0   1548 346248  62360 2344144    0    0    4  3 93  0

$ cat /proc/pressure/memory
some avg10=0.29 avg60=1.44 avg300=0.66 total=2969050
full avg10=0.27 avg60=1.14 avg300=0.51 total=2376855` },
      { type: 'callout', tone: 'example', title: 'Worked example: the 64 GB database host with 200 MB free', text: "A page arrives: 64 GB host, `free` shows 200 MB. Suppose `free -m` shows (hypothetical numbers) used 22000, free 200, buff/cache 41000, available 40800. Check the sum: 22000 + 200 + 41000 = 63200 MB, and the remaining roughly 2300 MB of the 65536 MB total is kernel memory and shared pages. Applications hold 22 GB, and about 40.8 GB could be handed to them without swapping. Then `vmstat 1 5` shows si and so at 0, and PSI memory avg10 is 0.00. Verdict: healthy, close the page, and do not restart anything. The page-worthy version would have available under 1 GB with so above zero." },
    ],
  },
  {
    id: 'memory-limits-oom',
    title: 'Memory limits and the OOM killer',
    blocks: [
      { type: 'p', text: "When the kernel cannot find a free frame and cannot reclaim enough (by dropping clean cache or swapping anonymous pages), it invokes the **OOM killer**. It scores each process, mostly by how much memory it uses adjusted by `oom_score_adj`, picks a victim and sends SIGKILL. There are two situations that look similar and are not. A **global OOM** means the whole machine ran out. A **cgroup OOM** means one cgroup hit its own limit, which is what almost all container kills are, and the rest of the host may have plenty of free memory." },
      { type: 'p', text: "Containers use the cgroup memory controller. On cgroup v2 (the default on current distributions), the kernel documentation describes `memory.max` as the hard limit: if usage reaches it and cannot be reduced, the OOM killer runs inside that cgroup. `memory.high` is a softer throttle that applies reclaim pressure but never invokes the OOM killer. `memory.events` counts what happened: `max` is the number of times usage hit the limit, `oom` the number of times an allocation was about to fail, `oom_kill` the processes killed. `memory.peak` records the high-water mark. `memory.oom.group`, when set to 1, makes the kernel kill the whole cgroup together instead of one process, which is what you want for a container running a coordinated set of workers." },
      { type: 'p', text: "Kubernetes maps its memory limit to `memory.max`; the Kubernetes docs say memory limits are 'enforced reactively' by kernel OOM kills. A killed container shows `reason: OOMKilled` and exit code 137, which is 128 + 9. The exit code alone is ambiguous, because a stop-timeout SIGKILL also produces 137, so confirm with `docker inspect` (State.OOMKilled), `dmesg`, or the `oom_kill` counter in `memory.events`." },
      { type: 'p', text: "Diagnosis is a decision between a leak and a legitimately bigger working set. Graph memory against time. A sawtooth that climbs steadily to the limit, drops at the restart and climbs again is a leak: look for unbounded caches, per-request state kept in a module-level dict, connection or buffer pools that never shrink. A step up that tracks traffic is a bigger working set and needs a bigger limit. Just raising the limit for a leak postpones the page. Size limits from measurement: request near typical use, limit with headroom above the observed peak, and alert at about 80 percent of the limit so a leak pages you before the kill." },
      { type: 'p', text: "Who gets chosen is steerable. Each process has `/proc/PID/oom_score` (the kernel's current badness, mostly proportional to memory use) and `/proc/PID/oom_score_adj`, a value from -1000 to +1000 that is added to that score before the victim is picked (proc_pid_oom_score_adj(5)). Positive values make a process a preferred victim: +500 behaves roughly as if it were using 50 percent more of its allowed memory. Negative values protect it, and -1000 disables OOM killing for that task entirely, which you should reserve for things like sshd or the container runtime. Kubernetes uses this knob to implement its QoS classes (Guaranteed, Burstable, BestEffort): per the pod QoS docs, BestEffort pods are evicted first under node pressure, then Burstable, then Guaranteed, and the kubelet sets oom_score_adj so the kernel's choices agree, strongly negative for Guaranteed and high for BestEffort. I recall the values as -997 and 1000, with Burstable computed from the memory request, but I could not confirm the numbers in the docs I read, so check the kubelet source before relying on them. The practical rule: setting memory request equal to limit (Guaranteed) is the way to make your important pod the last one the kernel picks." },
      { type: 'code', lang: 'bash', caption: "oom_score_adj is a per-container setting in Docker too. This prints the adjustment and the resulting score for three values.", source: r`for a in 0 500 -500; do
  docker run --rm --oom-score-adj=$a python:3.12-slim \
    sh -c 'echo adj=$(cat /proc/self/oom_score_adj) score=$(cat /proc/self/oom_score)'
done` },
      { type: 'code', lang: 'text', caption: "Real output. Raising the adjustment to +500 saturated the score at 1000 (the maximum), lowering it to -500 cut it roughly in half. The kernel scales the adjustment by the memory it may use, so do not try to predict the exact numbers by hand; compare scores between processes instead.", source: r`adj=0 score=666
adj=500 score=1000
adj=-500 score=334` },
      { type: 'p', text: "Swap changes the picture. With swap allowed inside the cgroup, anonymous pages get pushed out instead of killing the process, so the service survives longer but every access to a swapped page is a major fault. The result is a service that is slow before it dies rather than a clean fast failure. Many container platforms disable swap for containers for that reason; I would too, because a fast restart is easier to alert on than a gradual slowdown." },
      { type: 'code', lang: 'python', caption: "leak.py: allocate 10 MiB, touch every page so it is really resident, log, repeat. This is the whole leak, no framework needed.", source: r`import time
hog = []
while True:
    hog.append(bytearray(10 * 1024 * 1024))
    for i in range(0, len(hog[-1]), 4096):
        hog[-1][i] = 1
    print(f"held {len(hog) * 10} MiB", flush=True)
    time.sleep(0.1)` },
      { type: 'code', lang: 'bash', caption: "Run it under a 100 MiB cap with swap disabled (memory-swap equal to memory means no swap), then ask Docker what happened.", source: r`docker run -d --name leaky --memory=100m --memory-swap=100m -v $PWD:/lab oslab python /lab/leak.py
sleep 4
docker logs leaky 2>&1 | tail -3
docker inspect leaky --format 'OOMKilled={{.State.OOMKilled}} exit={{.State.ExitCode}}'` },
      { type: 'code', lang: 'text', caption: "Real output. The last log line is 90 MiB; the next 10 MiB allocation crossed the 100 MiB limit once the interpreter's own few MiB were counted, and the kernel killed it.", source: r`held 70 MiB
held 80 MiB
held 90 MiB
OOMKilled=true exit=137` },
      { type: 'code', lang: 'text', caption: "The cgroup files from a second run, and the kernel's own dmesg lines (read from a privileged throwaway container, since dmesg shows the VM's kernel log). Read the dmesg line: CONSTRAINT_MEMCG means a cgroup limit, not the host; anon-rss is 100092 kB against the 102400 kB limit.", source: r`memory.max   104857600
memory.swap.max  0
memory.events:  low 0 / high 0 / max 39 / oom 1 / oom_kill 1 / oom_group_kill 0
memory.peak  104857600

python invoked oom-killer: gfp_mask=0xcc0(GFP_KERNEL), order=0, oom_score_adj=0
oom-kill:constraint=CONSTRAINT_MEMCG, ... oom_memcg=/docker/64c00dc2d5c9...
Memory cgroup out of memory: Killed process 6599 (python) total-vm:109812kB, anon-rss:100092kB, file-rss:5392kB` },
      { type: 'callout', tone: 'practice', title: 'In practice: what the Kubernetes docs tell you to expect', text: "The Kubernetes resource-management page states CPU limits are enforced by throttling and memory limits by kernel OOM kills, and that memory limits are enforced reactively. That asymmetry drives how teams size things: it is common to keep a CPU request without a CPU limit for latency-sensitive services, but you always keep a memory limit, because without one a single leaking pod can push the node into a global OOM and take innocent neighbours with it." },
    ],
  },
  {
    id: 'file-descriptors',
    title: 'File descriptors, ulimit and "Too many open files"',
    blocks: [
      { type: 'p', text: "A file descriptor is a small integer, 0 upward, that indexes a per-process table in the kernel. Each entry points at an open kernel object: a regular file, a directory, a pipe, an epoll instance, a socket. By convention 0, 1 and 2 are stdin, stdout and stderr. The design is the reason the Unix tools compose: a program that reads fd 0 and writes fd 1 does not care whether those are a terminal, a file or a network socket. The same design means every inbound connection and every outbound call your service makes uses one slot, and so does every open log file and every database connection." },
      { type: 'p', text: "The table has a ceiling, `RLIMIT_NOFILE`, set with `ulimit -n`. There is a soft limit, which the process can raise itself, and a hard limit above it. Hit the soft limit and `open`, `socket` or `accept` fails with `EMFILE`, errno 24, which Python shows as `OSError: [Errno 24] Too many open files`. There is also a system-wide cap (`fs.file-max`), but it is rarely the one you hit first. Limits are inherited, so the value your service sees depends on how it was started: a shell default, a systemd `LimitNOFILE=`, or a container runtime's `--ulimit`." },
      { type: 'p', text: "Two causes look identical in the error and need opposite fixes. **A limit that is too low:** the count of open descriptors is stable and just reaches the ceiling at your peak concurrency, for example a service with a limit of 1024 handling 1100 concurrent connections. Raise the limit. **A leak:** the count grows without bound, because code opens things and never closes them. Raising the limit only delays it. The way to tell is to count `/proc/PID/fd` over time. A line that plateaus is a sizing issue; a line that climbs forever is a bug." },
      { type: 'p', text: "Sockets give you an extra clue. A TCP connection that your peer closed but your code never closed sits in `CLOSE_WAIT`, and a pile of those is almost always a descriptor leak in your own application. `TIME_WAIT` is different and normal: it is protocol housekeeping on the side that closed first. For a listening socket, `ss` reports the accept queue: `Recv-Q` is how many fully established connections are waiting for your application to call `accept()` and `Send-Q` is the maximum backlog. A Recv-Q pinned at the maximum means your accept loop is not keeping up, and clients start timing out." },
      { type: 'code', lang: 'python', caption: "fdleak.py: open client connections to a local listening socket and never close them, until the kernel says no. Then free one slot so the script can inspect itself.", source: r`import os, socket

leaked = []
srv = socket.socket()
srv.bind(("127.0.0.1", 0))
srv.listen(128)
port = srv.getsockname()[1]
try:
    while True:
        leaked.append(socket.create_connection(("127.0.0.1", port)))
except OSError as e:
    print("failed after", len(leaked), "connections:", repr(e))
    leaked.pop().close()  # free one slot so we can inspect ourselves
    print("open fds:", len(os.listdir("/proc/self/fd")))
    print([l for l in open("/proc/self/limits") if "open files" in l][0].strip())` },
      { type: 'code', lang: 'text', caption: "Real output of docker run --ulimit nofile=64:64. Sixty connections plus stdin, stdout, stderr and the listening socket reach 64. The inspection itself needs a descriptor to list the directory, which is why I closed one first; without that, even os.listdir failed with the same errno 24.", source: r`failed after 60 connections: OSError(24, 'Too many open files')
open fds: 64
Max open files            64                   64                   files` },
      { type: 'code', lang: 'python', caption: "cwq.py: a CLOSE_WAIT leak and an unaccepted-connection queue in one script. The server accepts three connections and never closes them while the clients hang up. Then a second listener with backlog 5 never calls accept, and three clients connect to it. Run it in the oslab container (it needs ss).", source: r`import socket, subprocess, time

srv = socket.socket()
srv.bind(("127.0.0.1", 9000))
srv.listen(16)
clients = [socket.create_connection(("127.0.0.1", 9000)) for _ in range(3)]
accepted = [srv.accept()[0] for _ in range(3)]
for c in clients:
    c.close()          # the peer sends FIN
time.sleep(0.5)        # we hold the accepted sockets and never close them
print(subprocess.run("ss -tan state close-wait", shell=True, capture_output=True, text=True).stdout)

queue = socket.socket()
queue.bind(("0.0.0.0", 8000))
queue.listen(5)        # a listener that never calls accept()
pending = [socket.create_connection(("127.0.0.1", 8000)) for _ in range(3)]
time.sleep(0.5)
print(subprocess.run("ss -ltn 'sport = :8000'", shell=True, capture_output=True, text=True).stdout)` },
      { type: 'code', lang: 'text', caption: "Real output of a CLOSE_WAIT demo and a listener's accept queue. In the first, three clients connected and closed, the server accepted but never called close, and ss shows three CLOSE_WAIT sockets on port 9000. In the second, a listener with backlog 5 holds 3 unaccepted connections, shown as Recv-Q 3 and Send-Q 5.", source: r`$ ss -tan state close-wait
Recv-Q Send-Q Local Address:Port Peer Address:Port
1      0          127.0.0.1:9000    127.0.0.1:50242
1      0          127.0.0.1:9000    127.0.0.1:50246
1      0          127.0.0.1:9000    127.0.0.1:50228

$ ss -ltn 'sport = :8000'
State  Recv-Q Send-Q Local Address:Port Peer Address:Port
LISTEN 3      5            0.0.0.0:8000      0.0.0.0:*` },
      { type: 'callout', tone: 'example', title: 'Worked example: sizing nofile for a proxy', text: "A proxy handles 4000 concurrent client connections and opens one upstream connection per client, plus 50 files for logs, config and the listener. Descriptors needed at peak: 4000 clients + 4000 upstream + 50 = 8050. A limit of 8192 clears it with almost no headroom, so I would set 16384 and alert when open fds exceed 80 percent of the limit (13107). If the fd count plotted over a day is a flat plateau under 8100, that is sizing. If it rises 200 per hour while concurrency is flat, that is a leak, and a limit of a million only hides it for about 5000 hours." },
      { type: 'code', lang: 'bash', caption: "Limit, usage and what the descriptors are. The last pipeline groups lsof output by type, which separates a socket leak from a file leak in one line.", source: r`grep "open files" /proc/$PID/limits
ls /proc/$PID/fd | wc -l
lsof -p $PID | awk '{print $5}' | sort | uniq -c | sort -rn` },
    ],
  },
  {
    id: 'containers-namespaces-cgroups',
    title: 'A container is a process: namespaces and cgroups',
    blocks: [
      { type: 'p', text: "There is no container object in the Linux kernel. A container is an ordinary process, or a tree of them, started with two kernel features applied. **Namespaces** change what the process can see. **cgroups** change what it can use. Add dropped capabilities, a seccomp syscall filter and an LSM profile for hardening and you have what Docker, containerd and Kubernetes call a container. Knowing this removes most of the mystery: a container's processes appear in the host's `ps` with ordinary host pids, and you can inspect them with host tools." },
      { type: 'p', text: "Each namespace type virtualises one global resource, and the namespaces(7) man page lists them: **pid** (the process id number space, so the first process sees itself as pid 1), **mnt** (the mount table, so it gets its own root filesystem), **net** (interfaces, routing table, iptables, port space, so two containers can both bind port 8080), **uts** (hostname), **ipc** (System V and POSIX message queues), **user** (user and group ids, so root inside can be an unprivileged user outside), **cgroup** (the visible root of the cgroup tree) and **time** (boot and monotonic clock offsets, Linux 5.6 and later). Each process's namespace membership is visible as symlinks in `/proc/PID/ns/`; two processes share a namespace if the inode numbers match." },
      { type: 'p', text: "cgroups are a tree of groups of processes with controllers attached. On cgroup v2 there is one unified hierarchy under `/sys/fs/cgroup`. You enable controllers for a group's children by writing `+cpu +memory +pids` to its `cgroup.subtree_control`, you move a process in by writing its pid to `cgroup.procs`, and you set limits through files such as `memory.max` (bytes), `cpu.max` (`quota period` in microseconds, default `max 100000`) and `pids.max`. One rule trips people up: the 'no internal process' constraint. A non-root cgroup can only enable controllers for its children if it has no processes of its own, so you move the existing processes into a leaf group first. Docker and systemd do all of this for you; Lab 3 does it by hand." },
      { type: 'p', text: "The security consequence matters more than the plumbing. All containers share the host kernel. That is why they start in milliseconds and pack densely, and also why they are a weaker boundary than a virtual machine: a kernel bug is a bug in every container's isolation, and settings like `--privileged`, a mounted Docker socket or writable host path mounts can hand over the host outright. For code you run yourself, a hardened container is a sensible boundary. For untrusted customer code, add a layer that shrinks the kernel attack surface, such as gVisor or a microVM (Firecracker, Kata)." },
      { type: 'code', lang: 'bash', caption: "Create namespaces by hand with unshare inside a throwaway privileged container (never on a machine you care about). New pid, uts and net namespaces, with /proc remounted so ps sees the new pid view.", source: r`docker run --rm --privileged oslab sh -c '
unshare --pid --fork --mount-proc --uts --net sh -c "
hostname sandbox; hostname
ps -o pid,ppid,comm
ip -br link | head -2
readlink /proc/self/ns/pid /proc/self/ns/net"'` },
      { type: 'code', lang: 'text', caption: "Real output. The new shell is pid 1 and only ps itself is visible. The hostname change did not touch the container's. In the new net namespace only the loopback interface exists, DOWN, plus a few unconfigured tunnel devices (trimmed). Namespace inode numbers differ from the parent's.", source: r`sandbox
    PID    PPID COMMAND
      1       0 sh
      4       1 ps
lo               DOWN           00:00:00:00:00:00 <LOOPBACK>
tunl0@NONE       DOWN           0.0.0.0 <NOARP>
pid:[4026533566]
net:[4026533567]` },
      { type: 'code', lang: 'bash', caption: "ns.sh: start a sleep inside its own pid and net namespaces in the background, then list the pid and net namespaces visible from the parent. Run with docker run --rm --privileged -v $PWD:/lab oslab sh /lab/ns.sh.", source: r`unshare --net --pid --fork --mount-proc sleep 100 &
sleep 1
lsns -t net -t pid` },
      { type: 'code', lang: 'text', caption: "lsns from the parent, real output. Two net namespaces and two pid namespaces exist: the container's own, and the one unshare created around sleep 100 (pid 9 in the parent's view is pid 1 in its own).", source: r`        NS TYPE NPROCS PID USER    NETNSID NSFS COMMAND
4026532558 pid       3   1 root                 sh /lab/ns.sh
4026532560 net       2   1 root unassigned      sh /lab/ns.sh
4026532693 net       2   7 root unassigned      unshare --net --pid --fork --mount-proc sleep 100
4026532692 pid       1   9 root                 sleep 100` },
      { type: 'callout', tone: 'practice', title: 'In practice: what Kubernetes does with your numbers', text: "Per the Kubernetes docs, a CPU request becomes a relative weight used only under contention, a CPU limit becomes a hard quota enforced by throttling, and a memory limit becomes the hard cgroup limit that triggers OOM kills. The scheduler places pods by their requests, not their actual use. That is why an honest request matters even when no limit is set: it is both your scheduling reservation and your share of the CPU when the node is busy." },
    ],
  },
  {
    id: 'cpu-load-throttling',
    title: 'CPU: load average, iowait and cgroup throttling',
    blocks: [
      { type: 'p', text: "The scheduler divides CPU time among runnable tasks. The scheduler for ordinary processes is a fair-share design (the Completely Fair Scheduler for many years, replaced by EEVDF on recent kernels): it tracks how much CPU each task has had and favours the ones that have had less, weighted by priority. What you can observe from outside is a process's state: `R` running or runnable, `S` sleeping and interruptible, `D` uninterruptible sleep (almost always waiting on IO and not killable), `Z` zombie. The state letter is the first thing to read in `ps` or `top` when something is slow." },
      { type: 'p', text: "**Load average** is the number everyone quotes and misreads. On Linux it is the exponentially smoothed average, over 1, 5 and 15 minutes, of the count of tasks that are runnable plus tasks in uninterruptible sleep. It is not CPU utilisation and not divided by core count. A load of 20 on 8 cores with 15 percent CPU usage is entirely possible: it means many tasks are stuck in D state, usually on a slow disk or a hung network filesystem. So the question to answer first is which kind of load it is. `vmstat 1` separates them: `r` is runnable tasks (CPU demand), `b` is tasks blocked in uninterruptible sleep, `wa` is iowait. Runnable well above core count with high user CPU is saturation; `b` high with idle CPU is an IO problem." },
      { type: 'p', text: "**iowait** is commonly misread as CPU busy with IO. It is the opposite. It is idle time during which at least one task was waiting on outstanding IO. A busy CPU hides it, and a nearly idle machine with one blocked reader can show a large percentage. Treat it as a hint to look at `iostat -x` for device latency and queue depth and at `ps` for the D-state tasks and their `wchan` (the kernel function they sleep in), not as a diagnosis." },
      { type: 'p', text: "Containers add a third way to be slow with idle CPUs: **CFS bandwidth throttling**. A CPU limit of 0.5 CPU is implemented as `cpu.max = 50000 100000`, meaning 50 ms of CPU time per 100 ms period, summed over all threads. The kernel scheduler docs describe the mechanics: the group draws its quota from a global pool in slices, and when the quota for the period is spent, all its threads are blocked until the next period. A service with 8 busy threads and a limit of 1 CPU burns its 100 ms in about 12 ms of wall time and then sits frozen for 88 ms. Average CPU looks modest, and requests that arrive during the frozen window wait, which is your p99. `cpu.stat` has the evidence: `nr_periods`, `nr_throttled` and `throttled_usec` (cgroup v2 names; v1 uses `throttled_time`)." },
      { type: 'p', text: "The options, with trade-offs. Raise the limit: simplest and costs capacity. Remove the limit but keep an honest request: the request still gives a proportional share under contention, many teams do this for latency-critical services, but you lose the noisy-neighbour cap and some clusters forbid it. Make the runtime fit the quota: older language runtimes size thread and GC worker pools from the host's core count rather than the cgroup, so an 8-thread pool inside a 1-CPU quota throttles itself constantly. My default: right-size the request, drop or raise the limit on latency-sensitive services, and alert on the throttled ratio `nr_throttled / nr_periods`." },
      { type: 'code', lang: 'bash', caption: "Build a limited cgroup by hand and measure the throttling. Run inside a privileged throwaway container. First move the shell out of the root cgroup (the no-internal-process rule), enable controllers, then create demo with half a CPU.", source: r`cd /sys/fs/cgroup
mkdir init && echo $$ > init/cgroup.procs
echo +cpu +memory +pids > cgroup.subtree_control
mkdir demo
echo "50000 100000" > demo/cpu.max
sh -c 'echo $$ > /sys/fs/cgroup/demo/cgroup.procs; python3 -c "
import time
t=time.process_time(); w=time.time()
while time.process_time()-t < 2: pass
print(\"cpu-seconds 2.0, wall\", round(time.time()-w,1))"'
cat demo/cpu.stat` },
      { type: 'code', lang: 'text', caption: "Real output. Two seconds of CPU work took four seconds of wall clock, which is exactly what a 50 percent quota predicts (2.0 / 0.5 = 4.0). nr_throttled is 43 of 44 periods: the group was throttled in almost every period. throttled_usec of about 2.12 seconds is the time it spent frozen.", source: r`cpu-seconds 2.0, wall 4.0
usage_usec 2199023
user_usec 878378
system_usec 1320645
nr_periods 44
nr_throttled 43
throttled_usec 2120451` },
      { type: 'callout', tone: 'example', title: 'Worked example: why p99 spikes with 25 percent average CPU', text: "A service has a limit of 2 CPUs, so quota is 200 ms of CPU per 100 ms period. It runs 8 worker threads. A burst of requests wakes all 8 at once: they consume 200 ms of CPU in 200 / 8 = 25 ms of wall time, then are frozen for the remaining 75 ms of the period. A request that lands at millisecond 30 waits about 70 ms for no reason related to its own work. Over a 10 second window the service may use only 5 CPU-seconds out of an available 20, which is the 25 percent on your dashboard. Fix by fitting the pool to the quota (2 or 3 workers) or raising the limit to 8; the throttled ratio should fall to near zero." },
      { type: 'code', lang: 'bash', caption: "Triage in this order. If vmstat shows b high and r low, go to the disk; if cpu.stat shows nr_throttled climbing, go to the limits.", source: r`uptime
vmstat 1 5
ps -eo state,pid,wchan:20,cmd | awk '$1=="D"'
cat /sys/fs/cgroup/cpu.max /sys/fs/cgroup/cpu.stat` },
    ],
  },
  {
    id: 'permissions',
    title: 'Permissions, setuid, capabilities and why not root',
    blocks: [
      { type: 'p', text: "Every file has an owner, a group and three permission triplets (owner, group, others) of read, write and execute. A process carries an effective user id and group ids, and the kernel checks them against the file's mode on each open. For directories, execute means 'may traverse', which surprises people who give a directory 644 and then cannot enter it. Root (uid 0) bypasses most of these checks. In modern Linux that bypass is split into **capabilities**, individual powers such as `CAP_NET_BIND_SERVICE` (bind low ports), `CAP_CHOWN`, `CAP_SYS_ADMIN` (a large grab bag you should treat as root) and `CAP_NET_RAW`. The process status file shows them as hex masks: `CapEff` is the set currently in force." },
      { type: 'p', text: "The **setuid** bit on an executable makes it run with the file owner's effective uid instead of the caller's. That is how `passwd` can write the shadow file for an ordinary user. It also means every setuid-root binary is a privilege escalation target: a bug in it hands root to whoever can run it. Hence the hardening habits: strip unneeded setuid binaries from images, mount data volumes `nosuid`, and set `no_new_privs`, a process flag that stops execve from granting privileges through setuid or file capabilities. In Kubernetes that flag is `allowPrivilegeEscalation: false`." },
      { type: 'p', text: "Why not run containers as root when they are isolated. Because isolation is only as strong as the kernel and your configuration. Without a user namespace, uid 0 in the container is uid 0 on the host, and a container escape, a writable host mount or a leaked socket then means host root. A non-root numeric `USER`, `runAsNonRoot`, dropped capabilities, `allowPrivilegeEscalation: false` and a read-only root filesystem together turn many bugs from catastrophes into error messages. Use a numeric uid in the image so Kubernetes can verify it is non-root; a username it cannot resolve fails the `runAsNonRoot` check." },
      { type: 'p', text: "The common complaint after dropping root is that port 80 fails. Ports below 1024 are privileged by default, needing `CAP_NET_BIND_SERVICE` or a lowered `net.ipv4.ip_unprivileged_port_start`. The robust answer is to listen on 8080 in the container and map 80 at the Service or load balancer, so the process needs no capability at all. Note that the default is not the same everywhere: on my Docker 29.0.1 setup the sysctl inside a container was already 0, so a non-root process with every capability dropped could bind port 80 anyway. Pass `--sysctl net.ipv4.ip_unprivileged_port_start=1024` and the bind fails with permission denied. Do not rely on either default; listen on a high port." },
      { type: 'code', lang: 'bash', caption: "What root in a default container holds, versus a non-root user with everything dropped and no_new_privs set. The third command tests port 80 and 8080 as that user.", source: r`docker run --rm python:3.12-slim sh -c 'id; grep CapEff /proc/self/status'
docker run --rm --user 10001:10001 --cap-drop ALL --security-opt no-new-privileges \
  oslab sh -c 'id; grep -E "CapEff|NoNewPrivs" /proc/self/status'
docker run --rm --user 10001:10001 --cap-drop ALL \
  --sysctl net.ipv4.ip_unprivileged_port_start=1024 oslab python -c "
import socket
for p in (80, 8080):
    s = socket.socket()
    try: s.bind(('0.0.0.0', p)); print(p, 'bind ok')
    except OSError as e: print(p, e)"` },
      { type: 'code', lang: 'text', caption: "Real output. Default root holds 14 capabilities (mask a80425fb), including cap_net_bind_service and cap_setuid. The non-root user has an empty CapEff and NoNewPrivs 1. With the sysctl at 1024, port 80 is denied and 8080 works.", source: r`uid=0(root) gid=0(root) groups=0(root)
CapEff: 00000000a80425fb  = cap_chown,cap_dac_override,cap_fowner,cap_fsetid,cap_kill,
  cap_setgid,cap_setuid,cap_setpcap,cap_net_bind_service,cap_net_raw,cap_sys_chroot,
  cap_mknod,cap_audit_write,cap_setfcap

uid=10001 gid=10001 groups=10001
CapEff: 0000000000000000
NoNewPrivs: 1

80 [Errno 13] Permission denied
8080 bind ok` },
      { type: 'code', lang: 'bash', caption: "su.sh: copy /usr/bin/id, make the copy setuid root, then run it as the unprivileged user nobody. Run it twice, once normally and once with --security-opt no-new-privileges, as shown in the commands below it.", source: r`# su.sh
cp /usr/bin/id /tmp/myid
chown root /tmp/myid && chmod u+s /tmp/myid
ls -l /tmp/myid
su -s /bin/sh nobody -c /tmp/myid

# run from the host, with su.sh in the current directory
docker run --rm -v $PWD:/lab oslab sh /lab/su.sh
docker run --rm --security-opt no-new-privileges -v $PWD:/lab oslab sh /lab/su.sh | tail -1` },
      { type: 'code', lang: 'text', caption: "setuid made visible. I copied /usr/bin/id, made it setuid root, and ran it as user nobody. Without no-new-privileges the effective uid becomes root (euid=0). With --security-opt no-new-privileges the same binary stays nobody. This is the whole point of allowPrivilegeEscalation: false.", source: r`-rwsr-xr-x 1 root root 68056 /tmp/myid
uid=65534(nobody) gid=65534(nogroup) euid=0(root) groups=65534(nogroup)     (default)
uid=65534(nobody) gid=65534(nogroup) groups=65534(nogroup)                  (no-new-privileges)` },
      { type: 'code', lang: 'yaml', caption: "The Kubernetes baseline I start from. The deliberate bug in the practice chain was allowPrivilegeEscalation: true; here every line pulls the same way.", source: r`securityContext:
  runAsNonRoot: true
  runAsUser: 10001
  allowPrivilegeEscalation: false
  readOnlyRootFilesystem: true
  capabilities:
    drop: ["ALL"]` },
    ],
  },
  {
    id: 'disk-full',
    title: 'Disk full: blocks, inodes and deleted-but-open files',
    blocks: [
      { type: 'p', text: "A filesystem stores two things with separate budgets: **blocks** hold file contents, and **inodes** hold file metadata (owner, mode, size, where the blocks are). A directory entry is just a name that points at an inode. A file is deleted when its link count reaches zero and no process holds it open. That last clause is the source of the classic 3am mystery: you `rm` a 20 GB log, `df` still says the disk is full, and `du` cannot find the space. The name is gone, but the process that was writing to it still holds a descriptor, so the inode and its blocks stay allocated until that process closes the file or exits. The app keeps writing into a file nobody can see." },
      { type: 'p', text: "Three different 'No space left on device' causes, each with its own check. **Blocks exhausted:** `df -h` shows 100 percent. If `du` accounts for far less, suspect deleted-but-open files; `lsof +L1` lists open files with a link count below one. **Inodes exhausted:** `df -h` shows free space yet writes fail; `df -i` shows 100 percent. This happens on ext4, which fixes the inode count at format time, when millions of tiny files (sessions, a runaway cache, mail spool) fill the table. XFS allocates inodes dynamically and mostly avoids it. **Reserved blocks:** ext4 reserves a slice for root by default, so non-root writes fail while root's succeed." },
      { type: 'p', text: "Other usual suspects on a container host: the json-file container logs under `/var/lib/docker` grow without bound unless you set `max-size` and `max-file`, `docker system df` shows images, containers and volumes, and `journalctl --disk-usage` shows the journal. The lasting fix is never a one-off cleanup. It is retention: logrotate with a size or age rule, log driver limits, a TTL on caches. And note the trap: `rm app.log` on a log the app has open fixes nothing. Truncate in place (`truncate -s 0`), use logrotate's `copytruncate`, or signal the app to reopen its log." },
      { type: 'code', lang: 'bash', caption: "A tiny 20 MiB tmpfs with only 200 inodes, inside a privileged throwaway container, lets you reproduce both failures safely. Write a 15 MiB log, hold it open from a second process, delete it, and look.", source: r`mkdir -p /mnt/small && mount -t tmpfs -o size=20m,nr_inodes=200 tmpfs /mnt/small
cd /mnt/small
dd if=/dev/zero of=app.log bs=1M count=15 2>/dev/null
python3 -c "
import time
f=open('/mnt/small/app.log','ab'); time.sleep(60)" &
sleep 1
rm app.log
df -h /mnt/small | tail -1; du -sh /mnt/small
lsof +L1 /mnt/small
ls -l /proc/$!/fd | grep deleted
: > /proc/$!/fd/3        # truncate through the descriptor
df -h /mnt/small | tail -1` },
      { type: 'code', lang: 'text', caption: "Real output, trimmed. After rm, df says 15M used while du says 0. lsof +L1 shows the culprit: NLINK 0 and the name marked (deleted), held by python3 on fd 3. Truncating through /proc/PID/fd/3 gave the 15 MiB back without restarting the holder.", source: r`tmpfs            20M   15M  5.0M  75% /mnt/small
0	/mnt/small
COMMAND  PID USER FD  TYPE DEVICE SIZE/OFF NLINK NODE NAME
python3   10 root 3w  REG  0,294 15728640     0    2 /mnt/small/app.log (deleted)
l-wx------ 1 root root 64 3 -> /mnt/small/app.log (deleted)
tmpfs            20M     0   20M   0% /mnt/small` },
      { type: 'code', lang: 'bash', caption: "inode.sh: a fresh tmpfs with 200 inodes and plenty of block space. Create empty files until creation fails, then look at both df views. Run with docker run --rm --privileged -v $PWD:/lab oslab sh /lab/inode.sh.", source: r`mkdir -p /mnt/small && mount -t tmpfs -o size=20m,nr_inodes=200 tmpfs /mnt/small
cd /mnt/small
i=0
while touch f$i 2>/dev/null; do i=$((i+1)); done
echo "created $i files, then failed"
touch zzz
df -h /mnt/small | tail -1
df -i /mnt/small | tail -1` },
      { type: 'code', lang: 'text', caption: "Real output of inode.sh. 199 files plus the root directory use the 200 inodes: blocks are 0 percent used and the filesystem is still full. This is why you run df -i whenever df -h looks fine.", source: r`created 199 files, then failed
touch: cannot touch 'zzz': No space left on device
tmpfs            20M     0   20M   0% /mnt/small          (blocks: df -h)
tmpfs             200   200     0  100% /mnt/small         (inodes: df -i)` },
      { type: 'callout', tone: 'practice', title: 'In practice: the order I run the checks', text: "At 3am I run `df -h; df -i` first (blocks or inodes), then `sudo lsof +L1` (deleted but open), then `sudo du -xh --max-depth=1 /var | sort -h | tail` (where the visible space is; -x keeps it on one filesystem), then `docker system df` and `journalctl --disk-usage` on container hosts. That order goes from the cheapest check that rules out half the causes to the slowest. I do not delete anything until I know which of the three causes it is." },
    ],
  },
  {
    id: 'toolbelt',
    title: 'The debugging toolbelt: triage a slow host',
    blocks: [
      { type: 'p', text: "When a Linux host is slow and all you have is SSH, the discipline is to go resource by resource, cheapest tool first, and to form a hypothesis before reaching for anything invasive. Think of four resources: CPU, memory, disk, network. `uptime` and `top` show load and the biggest consumers, including D-state tasks. `vmstat 1` shows runnable and blocked counts, swap traffic, iowait and context switches. `iostat -x 1` shows per-device latency and queue depth. `free -h` and `dmesg -T | tail` expose memory pressure and OOM kills. `ss -s` and `ss -tanp` summarise sockets. `journalctl -u svc --since '15 min ago'` shows what the service itself said." },
      { type: 'p', text: "For one suspicious process, the `/proc/PID` directory is the first stop: `status` for state and memory, `limits` for ulimits, `fd/` for what it has open, `wchan` for the kernel function a sleeping process is in. Then the heavier tools. `strace -p PID` shows the system call it is currently in, which answers 'what is it stuck on' directly. `strace -c` counts syscalls and time by type. `perf record -F 99 -g -p PID` samples CPU stacks. Caution on production: strace stops the process at every syscall and can slow a hot process dramatically, so attach briefly, or prefer perf or eBPF tooling, which sample instead of intercepting." },
      { type: 'p', text: "Listening sockets have a queue worth understanding. When a client connects, the kernel completes the TCP handshake and puts the connection in the **accept queue** until the application calls `accept()`. Its size is the smaller of the application's `listen(backlog)` argument and `net.core.somaxconn`. When it is full, new connections are dropped or their handshakes ignored and clients see timeouts, even though your application is running and healthy-looking. `ss -ltn` shows Recv-Q (current queue length) and Send-Q (the maximum) on a listener, and the counters `TcpExtListenOverflows` and `TcpExtListenDrops` from `nstat` confirm it. Raising the backlog is the last fix, not the first: it hides a slow accept loop behind longer waits. Accept faster, or add workers, first." },
      { type: 'code', lang: 'python', caption: "blocked.py: a server that accepts one connection and then waits for bytes the client never sends. It stays blocked in recv forever.", source: r`import socket, time
s = socket.socket()
s.bind(("127.0.0.1", 7000))
s.listen(1)
conn, _ = s.accept()
conn.recv(10)          # blocks forever: the client never sends` },
      { type: 'code', lang: 'bash', caption: "tb2.sh: start the blocked server, connect a silent client, then diagnose the server with three cheap commands. Run with docker run --rm --cap-add SYS_PTRACE -v $PWD:/lab oslab sh /lab/tb2.sh.", source: r`python3 /lab/blocked.py &
PID=$!
sleep 1
python3 -c "import socket,time; c=socket.create_connection(('127.0.0.1',7000)); time.sleep(20)" &
sleep 1
ps -o pid,stat,wchan:20 -p $PID
timeout 2 strace -p $PID 2>&1 | head -3
ls -l /proc/$PID/fd | awk 'NR>1{print $9,$10,$11}'` },
      { type: 'code', lang: 'text', caption: "Real output, trimmed. The state S with wchan wait_woken says it is sleeping in the kernel waiting for a socket event. strace shows it inside recvfrom on fd 4, and the fd listing tells you fd 4 is a socket. Total time: seconds, no code changes, no restart.", source: r`  PID STAT WCHAN
    7 S    wait_woken
strace: Process 7 attached
recvfrom(4, strace: Process 7 detached
0 -> /dev/null
3 -> socket:[91302]
4 -> socket:[91303]` },
      { type: 'code', lang: 'python', caption: "overflow.py: listen with backlog 2, never call accept, and try eight clients with a 1.2 second connect timeout. Run with docker run --rm --sysctl net.ipv4.tcp_syn_retries=1 -v $PWD:/lab oslab python /lab/overflow.py. The sysctl just makes the kernel give up on SYN retries sooner.", source: r`import socket, subprocess

srv = socket.socket()
srv.bind(("127.0.0.1", 8000))
srv.listen(2)                      # tiny backlog, and we never call accept()
ok = timed_out = 0
keep = []
for _ in range(8):
    c = socket.socket()
    c.settimeout(1.2)
    try:
        c.connect(("127.0.0.1", 8000))
        ok += 1
    except OSError:
        timed_out += 1
    keep.append(c)
print("connected", ok, "timed out", timed_out)
print(subprocess.run("ss -ltn 'sport = :8000'; nstat -az TcpExtListenOverflows TcpExtListenDrops",
                     shell=True, capture_output=True, text=True).stdout)` },
      { type: 'code', lang: 'text', caption: "A deliberately tiny accept queue: listen(2) and a server that never calls accept. Eight clients tried to connect. Real result: 3 connected (the queue holds backlog + 1), 5 timed out. ss on the listener shows Recv-Q 3 against Send-Q 2, and nstat shows ListenOverflows 14. The counter exceeds 5 because it counts every dropped packet, including SYN retransmits.", source: r`connected 3 timed out 5
State  Recv-Q Send-Q Local Address:Port Peer Address:Port
LISTEN 3      2          127.0.0.1:8000      0.0.0.0:*
TcpExtListenOverflows           14                 0.0
TcpExtListenDrops               14                 0.0` },
      { type: 'code', lang: 'bash', caption: "stat.py is a loop of 2000 os.stat calls. strace -c summarises syscalls by count and time and writes the table to a file when the program exits. Run with docker run --rm --cap-add SYS_PTRACE -v $PWD:/lab oslab sh -c 'strace -c -f -o /tmp/sc.txt python3 /lab/stat.py; head -6 /tmp/sc.txt'.", source: r`# stat.py
import os
for _ in range(2000):
    os.stat("/etc/passwd")` },
      { type: 'code', lang: 'text', caption: "Real output. newfstatat (what os.stat becomes) takes 70.9 percent of syscall time with 2051 calls. When a process is slow and CPU is low, this table says which syscall family eats the time. The 14 and 12 errors are Python's startup probing for files that do not exist, not a fault.", source: r`% time     seconds  usecs/call     calls    errors syscall
------ ----------- ----------- --------- --------- ----------------
 70.89    0.082807          40      2051        14 newfstatat
 11.85    0.013837         432        32        12 openat
  4.64    0.005418          82        66           rt_sigaction
  4.06    0.004739        4739         1           execve` },
      { type: 'callout', tone: 'practice', title: 'In practice: strace in production', text: "Tracing slows the traced process, because strace stops it at every system call. The conservative habit I follow is to try the cheap file-based evidence first (`/proc/PID/status`, `wchan`, `ss`), use `strace -c -p` or a short `timeout 5 strace` only on the one suspect process, and reach for perf (sampling, much lower overhead) when the question is where CPU time goes rather than what a process is waiting for." },
    ],
  },
  {
    id: 'field-troubleshooting',
    title: 'Field troubleshooting: five incidents, evidence first',
    blocks: [
      { type: 'p', text: "Each scenario below follows the same shape: the symptom as a human reports it, the first three commands, what each output tells you, root cause, fix and prevention. The outputs referred to are the real ones shown earlier in this guide, so you can reproduce each pattern in a container." },
      { type: 'callout', tone: 'example', title: 'Incident 1: every deploy takes exactly 30 seconds per pod', text: "Symptom: rollout is slow, pods show exit code 137, nothing in the app logs about shutdown. First commands: (1) `kubectl get pod X -o jsonpath='{.status.containerStatuses[0].lastState.terminated}'` shows exit 137 without the OOMKilled reason, so it was a SIGKILL from the grace-period timeout rather than the memory cgroup. (2) `kubectl exec X -- ps -o pid,comm,args` shows pid 1 is `/bin/sh -c ...` rather than your app. (3) `kubectl exec X -- grep SigCgt /proc/1/status` has no bit 14, so pid 1 never registered SIGTERM. Root cause: shell-form CMD, or an app with no SIGTERM handler as pid 1. Fix: exec-form CMD plus a handler, or tini as the entrypoint. Prevention: a CI test that runs the image, sends docker stop, and fails if it takes longer than your shutdown budget." },
      { type: 'code', lang: 'bash', caption: "The first three commands for incident 1, in order. The grep for SigCgt is the decisive one: no bit 14 (0x4000) means no SIGTERM handler.", source: r`kubectl get pod X -o jsonpath='{.status.containerStatuses[0].lastState.terminated}'
kubectl exec X -- ps -o pid,comm,args
kubectl exec X -- grep SigCgt /proc/1/status` },
      { type: 'callout', tone: 'example', title: 'Incident 2: pod restarts every few hours with OOMKilled', text: "Symptom: restart count climbing. First commands: (1) `kubectl describe pod X` shows Last State Terminated, Reason OOMKilled, Exit Code 137. (2) On the node, `dmesg -T | grep -i -E 'out of memory|killed process'` shows 'Memory cgroup out of memory' with the task's anon-rss near the limit, which proves it was the cgroup limit, not the host. (3) `cat memory.events` in the container's cgroup shows `oom_kill` greater than zero, and `memory.peak` the high-water mark. Root cause decision: look at the memory graph. A steady climb is a leak, for example a module-level dict keyed by request input; a step is a bigger working set. Fix: bound the cache (an LRU with a max size) or raise the limit with measured headroom. Prevention: alert at 80 percent of the limit, and a soak test that watches RSS over time." },
      { type: 'code', lang: 'bash', caption: "First three commands for incident 2. The first two prove which limit was hit; the third gives the evidence for the postmortem.", source: r`kubectl describe pod X | grep -A4 'Last State'
dmesg -T | grep -i -E 'out of memory|killed process'
cat /sys/fs/cgroup/memory.events /sys/fs/cgroup/memory.peak` },
      { type: 'callout', tone: 'example', title: 'Incident 3: df says 100 percent, du says 20 percent', text: "Symptom: writes fail with No space left on device after someone deleted a large log. First commands: (1) `df -h; df -i` shows blocks at 100 percent and inodes fine, so it is block space. (2) `du -xh --max-depth=1 /var | sort -h | tail` accounts for only a fifth, so the space is invisible to the directory tree. (3) `sudo lsof +L1` lists the deleted log with NLINK 0, held by the service. Root cause: the log was removed with rm while the service still had it open. Fix right now: truncate through `: > /proc/PID/fd/N`, or restart the service. Prevention: logrotate with copytruncate or a reopen signal, and a disk alert at 80 percent, never rm on live logs." },
      { type: 'code', lang: 'bash', caption: "First three commands for incident 3. Run them in this order: block versus inode, where the visible space is, then what is deleted but open.", source: r`df -h; df -i
du -xh --max-depth=1 /var | sort -h | tail
sudo lsof +L1` },
      { type: 'callout', tone: 'example', title: 'Incident 4: p99 latency spikes while CPU graphs show 25 percent', text: "Symptom: random 100 ms stalls, dashboards look calm. First commands: (1) `cat /sys/fs/cgroup/cpu.max` inside the container shows a quota like `200000 100000` (2 CPUs). (2) `cat /sys/fs/cgroup/cpu.stat` shows nr_throttled rising in step with nr_periods. (3) `vmstat 1 5` on the node shows low iowait and a modest run queue, ruling out disk. Root cause: more runnable threads than the quota allows, so the group is frozen for the rest of each period. Fix: fewer worker threads, or raise or remove the limit while keeping the request. Prevention: alert on nr_throttled divided by nr_periods and size thread pools from the cgroup quota, not the host core count." },
      { type: 'code', lang: 'bash', caption: "First three commands for incident 4. Run the first two inside the container and the third on the node.", source: r`cat /sys/fs/cgroup/cpu.max
cat /sys/fs/cgroup/cpu.stat
vmstat 1 5` },
      { type: 'callout', tone: 'example', title: 'Incident 5: clients time out but the process looks healthy', text: "Symptom: connection timeouts on port 8000, the app is up. First commands: (1) `ss -ltnp 'sport = :8000'` shows Recv-Q equal to Send-Q, a full accept queue. (2) `nstat -az TcpExtListenOverflows TcpExtListenDrops` shows counters rising during the incident. (3) `ss -tan | awk 'NR>1{print $1}' | sort | uniq -c` shows whether sockets are piling up in CLOSE_WAIT (app leaking descriptors) or SYN-RECV (flood or full backlog). Root cause: the accept loop is blocked or too slow, for example a synchronous call on the event loop. Fix: unblock or add workers first, and only then raise backlog and `net.core.somaxconn`. Prevention: alert on listen overflows and on the p99 of accept-to-first-byte." },
      { type: 'code', lang: 'bash', caption: "First three commands for incident 5. A Recv-Q equal to Send-Q on the listener is the signature of a full accept queue.", source: r`ss -ltnp 'sport = :8000'
nstat -az TcpExtListenOverflows TcpExtListenDrops
ss -tan | awk 'NR>1{print $1}' | sort | uniq -c` },
    ],
  },
  {
    id: 'lab-1-processes-signals',
    title: 'Lab 1: Zombies, orphans and the PID 1 shutdown delay',
    blocks: [
      { type: 'callout', tone: 'practice', title: 'Lab 1 setup: 25 minutes', text: "Prerequisites: Docker running (Docker Desktop on macOS is fine; everything runs in a Linux container). You need no packages on the host. Work in a throwaway directory such as ~/oslab. Every command was run on Docker 29.0.1 with a 6.12 kernel; real output is pasted where noted." },
      { type: 'p', text: "Goal: see a zombie appear and disappear, watch an orphan get adopted, then reproduce the 'every container takes the full grace period to stop' bug with three Dockerfiles and fix it. You will observe a process in state Z, a parent pid change to 1, and docker stop timings of about 5 seconds versus about 1 second." },
      { type: 'list', ordered: true, items: [
        "Create the working directory and a base image that has the tools used in this guide (ps, strace, ss, lsof, iostat).",
        "Create zombie.py and run it. Read the state it prints before and after waitpid.",
        "Create orphan.py and run it under a shell so there is a pid 1 that is not the script. Read the parent pid before and after.",
        "Create sig.py and the three Dockerfiles. Build the three images and time docker stop on each.",
        "Look at the signal masks in /proc/1/status for the exec image, then rerun the no-handler image with --init.",
      ] },
      { type: 'code', lang: 'bash', caption: "Step 1. The base image. I deliberately did not add an apt cache cleanup line to keep the file short; add one for real images.", source: r`mkdir -p ~/oslab && cd ~/oslab
cat > Dockerfile <<'EOF'
FROM python:3.12-slim
RUN apt-get update -qq && apt-get install -y -qq --no-install-recommends \
    procps strace iproute2 lsof libcap2-bin sysstat
EOF
docker build -q -t oslab .` },
      { type: 'code', lang: 'bash', caption: "Steps 2 and 3. zombie.py is the script from the Processes section. orphan.py forks a child that outlives its parent and reports who its parent is, before and after. The outer sh keeps a pid 1 alive for three seconds so the container does not exit with the parent.", source: r`cat > zombie.py <<'EOF'
import os, time

def state(pid):
    with open(f"/proc/{pid}/stat") as f:
        return f.read().rsplit(")", 1)[1].split()[0]

child = os.fork()
if child == 0:
    os._exit(7)
time.sleep(0.5)
print("child", child, "state", state(child))
_, status = os.waitpid(child, 0)
print("exit code", os.waitstatus_to_exitcode(status))
EOF
cat > orphan.py <<'EOF'
import os, time

if os.fork() == 0:
    print("child: parent before =", os.getppid(), flush=True)
    time.sleep(1)
    ppid = os.getppid()
    name = open(f"/proc/{ppid}/comm").read().strip()
    print(f"child: parent after  = {ppid} ({name})", flush=True)
    os._exit(0)
time.sleep(0.5)
os._exit(0)
EOF
docker run --rm -v $PWD:/lab oslab python /lab/zombie.py
docker run --rm -v $PWD:/lab oslab sh -c 'python /lab/orphan.py; sleep 3'` },
      { type: 'code', lang: 'text', caption: "Expected observation (real output). The zombie shows state Z with its exit status intact. The orphan's parent was the python parent (pid 6 in my run; the number varies, you may see another) and is pid 1 afterwards. Pid 1 here is sh, the first process of the container, and it adopted the orphan. The parent sleeps half a second before exiting so the first line reliably shows the real parent.", source: r`child 6 state Z
exit code 7
child: parent before = 6
child: parent after  = 1 (sh)` },
      { type: 'code', lang: 'bash', caption: "Step 4. One script, three images. After building, run each image, look at its process tree, then time docker stop with a 5 second grace. The timing uses python3 on the host for sub-second precision (any Python 3 will do).", source: r`cat > sig.py <<'EOF'
import signal, sys, time, os
def term(signum, frame):
    print("got SIGTERM, draining", flush=True)
    sys.exit(0)
if len(sys.argv) > 1 and sys.argv[1] == "handler":
    signal.signal(signal.SIGTERM, term)
print("pid", os.getpid(), flush=True)
while True:
    time.sleep(1)
EOF
printf 'FROM oslab\nCOPY sig.py /sig.py\nCMD ["python", "/sig.py"]\n' > Dockerfile.nohandler
printf 'FROM oslab\nCOPY sig.py /sig.py\nCMD python /sig.py handler\n' > Dockerfile.shell
printf 'FROM oslab\nCOPY sig.py /sig.py\nCMD ["python", "/sig.py", "handler"]\n' > Dockerfile.exec
for v in nohandler shell exec; do docker build -q -f Dockerfile.$v -t sig-$v . >/dev/null; done
for v in nohandler shell exec; do
  docker run -d --name s-$v sig-$v >/dev/null; sleep 1.5
  echo "== $v"; docker exec s-$v ps -o pid,ppid,args
  s=$(python3 -c 'import time; print(time.time())'); docker stop -t 5 s-$v >/dev/null
  e=$(python3 -c 'import time; print(time.time())')
  python3 -c "print('stop took %.1fs' % ($e - $s))"
  echo "exit=$(docker inspect s-$v --format '{{.State.ExitCode}}')"
  docker logs s-$v 2>&1 | tail -1; docker rm s-$v >/dev/null
done` },
      { type: 'code', lang: 'text', caption: "Expected observation. Real runs on my Docker Desktop VM are noisy, so ranges, not single values: the no-handler image took 5.3 to 7.3 seconds to stop (a 5 second grace plus overhead), the shell image 5.4 to 6.9, and the exec image 1.1 to 1.3. One early run of the no-handler image took 34 seconds, which I put down to the VM. What matters: two images used the whole grace period and died with 137, and the exec image handled SIGTERM and exited 0.", source: r`== nohandler   pid 1 = python /sig.py            stop 5 to 7s  exit=137
== shell       pid 1 = /bin/sh -c python ...      stop 5 to 7s  exit=137   (python is pid 7)
== exec        pid 1 = python /sig.py handler     stop ~1.2s    exit=0     got SIGTERM, draining` },
      { type: 'callout', tone: 'warning', title: 'Break it on purpose: signal pid 1 from inside', text: "Run the no-handler image and try to stop it from within its own pid namespace: `docker run -d --name p1 sig-nohandler`, then `docker exec p1 sh -c 'kill -TERM 1; sleep 1; ls /proc/1 >/dev/null && echo still alive'`. Real result: it prints still alive. Then `docker kill -s TERM p1` from the host and `docker inspect p1 --format '{{.State.Status}}'`: it prints running. Symptom: SIGTERM is accepted by the kill command and has no effect. Cause: pid 1 has no SIGTERM handler, so the kernel does not apply the default action (pid_namespaces(7): init can be signalled only for signals it has a handler for). Fix: the exec image, or `--init`. Verify the fix with `docker run -d --init --name t1 sig-nohandler` and `docker stop t1`: it exits 143 in about a second, because python is now pid 7 under docker-init and gets the default action." },
      { type: 'code', lang: 'bash', caption: "Last check and cleanup. The first command shows which signals the exec image catches (SigCgt 4002 is SIGINT plus SIGTERM). Then remove everything this lab created.", source: r`docker run -d --name p2 sig-exec >/dev/null; sleep 1
docker exec p2 grep SigCgt /proc/1/status
docker rm -f p2 p1 t1 2>/dev/null
docker rmi sig-nohandler sig-shell sig-exec` },
    ],
  },
  {
    id: 'lab-2-limits-oom-fds',
    title: 'Lab 2: Hit the memory limit and the file descriptor limit',
    blocks: [
      { type: 'callout', tone: 'practice', title: 'Lab 2 setup: 25 minutes', text: "Prerequisites: the oslab image from Lab 1. No privileged containers needed. All commands below were run; output pasted is real, trimmed." },
      { type: 'p', text: "Goal: cause a cgroup OOM kill and an EMFILE failure on purpose, then use only kernel evidence to tell them apart. You will see OOMKilled=true with exit 137 and a dmesg line for the memory leak, and a plain Python OSError with no kernel kill for the descriptor leak." },
      { type: 'list', ordered: true, items: [
        "Create leak.py (a memory leak) and fdleak.py (a descriptor leak) from the earlier sections.",
        "Run leak.py under a 100 MiB cap with swap disabled and check docker inspect.",
        "Read the cgroup memory.events from a second run and the kernel log line.",
        "Run fdleak.py under --ulimit nofile=64:64 and read the error and the count.",
        "Compare: which signal is in dmesg for each, and which counter moved.",
      ] },
      { type: 'code', lang: 'bash', caption: "Steps 1 and 2. leak.py touches every page of each 10 MiB chunk so the memory is really resident. The container runs in the background so we can read logs after it dies.", source: r`cd ~/oslab
cat > leak.py <<'EOF'
import time
hog = []
while True:
    hog.append(bytearray(10 * 1024 * 1024))
    for i in range(0, len(hog[-1]), 4096):
        hog[-1][i] = 1
    print(f"held {len(hog) * 10} MiB", flush=True)
    time.sleep(0.1)
EOF
docker run -d --name leaky --memory=100m --memory-swap=100m -v $PWD:/lab oslab python /lab/leak.py
sleep 4
docker logs leaky 2>&1 | tail -3
docker inspect leaky --format 'OOMKilled={{.State.OOMKilled}} exit={{.State.ExitCode}}'` },
      { type: 'code', lang: 'text', caption: "Expected observation, real output. The container died at about 90 MiB held plus interpreter overhead, killed by the kernel (OOMKilled=true), reported as 137. If your docker inspect runs a moment too early it may still say false; use docker wait leaky first.", source: r`held 70 MiB
held 80 MiB
held 90 MiB
OOMKilled=true exit=137` },
      { type: 'code', lang: 'bash', caption: "Step 3. dmesg shows the kernel's view and needs a privileged container to read the VM's kernel log. The second command prints the cgroup counters from inside a fresh capped container: the shell survives, python gets killed, and the counters remain readable.", source: r`docker run --rm --privileged oslab sh -c 'dmesg | grep -E "oom-kill|Killed process" | tail -2'
docker run --rm --memory=100m --memory-swap=100m oslab sh -c '
python3 -c "
b=[]
while True: b.append(bytearray(10*1024*1024)); b[-1][::4096]=b\"x\"*2560"
echo exit=$?; cat /sys/fs/cgroup/memory.events /sys/fs/cgroup/memory.peak'` },
      { type: 'code', lang: 'text', caption: "Expected observation. Real output from this lab's rerun. constraint=CONSTRAINT_MEMCG (a cgroup limit, not the host), anon-rss about 100 MB, and in memory.events max was hit 37 times (earlier runs gave 37 and 39, so the exact count varies) with oom and oom_kill both 1, peak exactly 104857600 (100 MiB).", source: r`oom-kill:constraint=CONSTRAINT_MEMCG, ... task=python
Memory cgroup out of memory: Killed process 11997 (python) total-vm:116008kB, anon-rss:101480kB, file-rss:5300kB
exit=137
low 0 / high 0 / max 37 / oom 1 / oom_kill 1 / oom_group_kill 0
104857600` },
      { type: 'code', lang: 'bash', caption: "Step 4. The descriptor leak, with the limit lowered to 64 so it fails in a blink. The script is the fdleak.py from the file descriptors section.", source: r`cat > fdleak.py <<'EOF'
import os, socket

leaked = []
srv = socket.socket()
srv.bind(("127.0.0.1", 0))
srv.listen(128)
port = srv.getsockname()[1]
try:
    while True:
        leaked.append(socket.create_connection(("127.0.0.1", port)))
except OSError as e:
    print("failed after", len(leaked), "connections:", repr(e))
    leaked.pop().close()
    print("open fds:", len(os.listdir("/proc/self/fd")))
    print([l for l in open("/proc/self/limits") if "open files" in l][0].strip())
EOF
docker run --rm --ulimit nofile=64:64 -v $PWD:/lab oslab python /lab/fdleak.py; echo "exit=$?"` },
      { type: 'code', lang: 'text', caption: "Expected observation, real output. No kernel kill, no OOMKilled: the kernel returned errno 24 to the program, which handled the exception and exited normally (exit 0). Memory was flat the entire time.", source: r`failed after 60 connections: OSError(24, 'Too many open files')
open fds: 64
Max open files            64                   64                   files
exit=0` },
      { type: 'callout', tone: 'warning', title: 'Break it on purpose: let it swap, then compare', text: "Rerun the memory leak with swap allowed: `docker run -d --name leaky2 --memory=100m --memory-swap=300m -v $PWD:/lab oslab python /lab/leak.py`, wait 12 seconds, then `docker logs leaky2 | tail -2` and `docker inspect leaky2 --format '{{.State.OOMKilled}} {{.State.ExitCode}}'`. Real result in this lab's rerun: the process reached 280 to 290 MiB held (about 100 in RAM, the rest in the 200 MiB of swap allowed) before the same OOMKilled=true, 137. Symptom: the kill came later. I did not time the slowdown, but expect it: every access to a swapped-out page is a major fault. Cause: memory.swap.max was no longer zero. Lesson: this is why a swapped container fails slowly instead of loudly, and why many platforms disable swap for containers. Which limit to raise is a measurement question; the leak itself is the bug." },
      { type: 'callout', tone: 'note', title: 'Postmortem template, filled from this lab', text: "Impact: a service capped at 100 MiB was OOM-killed and restarted (user-visible errors until the restart). Timeline in UTC: first symptom (the first restart or alert), detection, diagnosis, fix, each with a time. Evidence: the dmesg line (`Memory cgroup out of memory: Killed process ... anon-rss:101480kB`, constraint CONSTRAINT_MEMCG), docker inspect OOMKilled=true with exit 137, memory.events oom_kill 1 and memory.peak equal to the limit, and the VmRSS trend before the kill. For the descriptor leak: errno 24 in the application log, 64 of 64 fds, no kernel kill. Root cause, stated precisely: a loop that keeps every 10 MiB buffer it allocates, so resident memory grows without bound until it reaches the cgroup limit. Detection gap: no alert on working set versus limit and none on open fds versus ulimit. Action items, each with an owner and a date: bound or evict the buffers, alert at 80 percent of memory.max and of nofile, add a soak test that watches RSS and fd count, and review the limit with measured headroom. Keep it blameless, and do not claim the limit change fixed it unless the climb is gone." },
      { type: 'code', lang: 'bash', caption: "Cleanup. The containers were started with --rm or are named, so remove the named ones and the lab files.", source: r`docker rm -f leaky leaky2 2>/dev/null
rm -f leak.py fdleak.py` },
    ],
  },
  {
    id: 'lab-3-namespaces-cgroups',
    title: 'Lab 3: Build a container by hand with namespaces and cgroups',
    blocks: [
      { type: 'callout', tone: 'practice', title: 'Lab 3 setup: 30 minutes', text: "Prerequisites: the oslab image from Lab 1. This lab uses `--privileged` so the container may create namespaces and cgroups. That is acceptable only because it is a disposable container on your laptop; never do it on a shared or production machine. Output pasted is real from Docker 29.0.1, cgroup v2." },
      { type: 'p', text: "Goal: create the three ingredients of a container (a pid namespace with its own /proc, a private hostname and network stack, and a cgroup with CPU, memory and pid limits) without Docker's help, and watch each one take effect. You will see a shell that believes it is pid 1, a half-speed process with a nonzero nr_throttled, and a fork that fails." },
      { type: 'list', ordered: true, items: [
        "Start a privileged throwaway container and look at its namespace inodes.",
        "Use unshare to create new pid, uts and net namespaces and compare what the new shell sees.",
        "Create a cgroup, enable controllers, set cpu.max to half a CPU, and run a CPU-bound task inside it.",
        "Read cpu.stat and compare the wall time to the CPU time.",
        "Set pids.max to 20 and try to start 30 processes.",
      ] },
      { type: 'code', lang: 'bash', caption: "Steps 1 and 2. First lines show the namespaces of the container's own shell. Then unshare gives a sub-shell new pid, uts and net namespaces. The --fork flag is needed because the first process in a new pid namespace must be a child, and --mount-proc remounts /proc so ps shows the new view.", source: r`docker run --rm -it --privileged oslab bash

# inside the container:
readlink /proc/self/ns/pid /proc/self/ns/net /proc/self/ns/uts
unshare --pid --fork --mount-proc --uts --net sh -c '
hostname sandbox; hostname
ps -o pid,ppid,comm
ip -br link | head -2
readlink /proc/self/ns/pid /proc/self/ns/net'
hostname` },
      { type: 'code', lang: 'text', caption: "Expected observation, real output from this lab's own rerun (a non-interactive version of the same commands; the inode numbers are specific to my run and will differ on yours). The inner shell is pid 1 and sees only ps; loopback is the only interface and it is DOWN; the namespace inode numbers differ from the parent's; and the container's own hostname was never changed.", source: r`sandbox
    PID    PPID COMMAND
      1       0 sh
      4       1 ps
lo               DOWN           00:00:00:00:00:00 <LOOPBACK>
pid:[4026532693]
net:[4026532694]` },
      { type: 'code', lang: 'bash', caption: "Steps 3 and 4. Still inside the privileged container. Move the shell out of the root cgroup (the no-internal-process rule), enable controllers for children, create demo with half a CPU, then run two CPU-seconds of work inside it.", source: r`cd /sys/fs/cgroup
cat cgroup.controllers
mkdir init && echo $$ > init/cgroup.procs
echo +cpu +memory +pids > cgroup.subtree_control
cat cgroup.subtree_control
mkdir demo
echo "50000 100000" > demo/cpu.max
echo 64M > demo/memory.max
echo 20 > demo/pids.max
sh -c 'echo $$ > /sys/fs/cgroup/demo/cgroup.procs; python3 -c "
import time
t=time.process_time(); w=time.time()
while time.process_time()-t < 2: pass
print(\"cpu-seconds 2.0, wall\", round(time.time()-w,1))"'
grep -E "nr_periods|nr_throttled|throttled_usec" demo/cpu.stat` },
      { type: 'code', lang: 'text', caption: "Expected observation, real output from this lab's own run (a separate run from the numbers in the CPU section, so the counts differ). The first line is cgroup.subtree_control, read after enabling the three controllers. Two CPU seconds took four seconds of wall time: 2.0 divided by the 0.5 quota. nr_throttled equals nr_periods (47 of 47), so the group was frozen in every period, and about 2.3 seconds of the 4 were spent frozen.", source: r`cpu memory pids
cpu-seconds 2.0, wall 4.0
nr_periods 47
nr_throttled 47
throttled_usec 2295730` },
      { type: 'callout', tone: 'warning', title: 'Break it on purpose: starve the cgroup of pids', text: "With pids.max at 20, run `sh -c 'echo $$ > /sys/fs/cgroup/demo/cgroup.procs; for i in $(seq 1 30); do sleep 5 & done; wait'` and then `cat demo/pids.max demo/pids.current demo/pids.events`. Real output of this lab's rerun: `sh: 0: Cannot fork`, then 20, 19 and `max 1`. The kernel refused the fork with EAGAIN (the cgroup v2 docs say forks that would exceed pids.max fail), pids.current stopped at 19 because the shell itself uses a slot, and the max counter in pids.events recorded one refused fork. Symptom: a program that spawns workers dies part way with an error that looks like a bug in your code. Cause and check: pids.max and pids.events max. In Kubernetes the same limit is the pod pids limit. Fix: raise the limit, or fix the code that forks without bound. Exiting the container removes the cgroup." },
      { type: 'code', lang: 'bash', caption: "Cleanup. Leave the interactive container, which was started with --rm and so deletes itself along with its cgroups and namespaces.", source: r`exit
docker ps -a --filter ancestor=oslab` },
    ],
  },
  ],
  sources: [
    { title: 'Control Group v2 (Linux kernel documentation)', url: 'https://docs.kernel.org/admin-guide/cgroup-v2.html', note: 'Source for memory.max, memory.high, memory.events, memory.peak, cpu.max, cpu.stat, pids.max and the no-internal-process rule. Read the memory and cpu controller sections first.' },
    { title: 'pid_namespaces(7)', url: 'https://man7.org/linux/man-pages/man7/pid_namespaces.7.html', note: 'Defines how pid 1 in a namespace handles signals, what happens when init dies, and orphan reparenting.' },
    { title: 'namespaces(7)', url: 'https://man7.org/linux/man-pages/man7/namespaces.7.html', note: 'The list of namespace types, their clone flags and the /proc/PID/ns files.' },
    { title: 'wait(2)', url: 'https://man7.org/linux/man-pages/man2/wait.2.html', note: 'The definition of a zombie, adoption by init or a subreaper, and what ignoring SIGCHLD does.' },
    { title: 'signal(7)', url: 'https://man7.org/linux/man-pages/man7/signal.7.html', note: 'Default actions of the standard signals, the uncatchable SIGKILL and SIGSTOP, and why standard signals coalesce.' },
    { title: 'Pod lifecycle: termination of Pods (Kubernetes docs)', url: 'https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/', note: 'The documented sequence of SIGTERM, grace period (30 seconds by default) and SIGKILL.' },
    { title: 'Resource management for Pods and containers (Kubernetes docs)', url: 'https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/', note: 'States that CPU limits are enforced by throttling and memory limits by OOM kills, and how requests drive scheduling.' },
    { title: 'Dockerfile reference: ENTRYPOINT and CMD forms', url: 'https://docs.docker.com/reference/dockerfile/', note: 'Explains shell form versus exec form and why shell form does not pass signals to your program.' },
    { title: 'Pressure Stall Information (Linux kernel documentation)', url: 'https://docs.kernel.org/accounting/psi.html', note: 'Format and meaning of /proc/pressure/memory, including some versus full.' },
    { title: 'Documentation for /proc/sys/vm (Linux kernel documentation)', url: 'https://www.kernel.org/doc/html/latest/admin-guide/sysctl/vm.html', note: 'overcommit_memory modes, drop_caches, swappiness and min_free_kbytes.' },
    { title: 'CFS Bandwidth Control (Linux kernel documentation)', url: 'https://docs.kernel.org/scheduler/sched-bwc.html', note: 'How quota, period and slices produce throttling. Written in cgroup v1 file names; the v2 equivalents are in the cgroup v2 document.' },
    { title: 'proc_pid_oom_score_adj(5)', url: 'https://man7.org/linux/man-pages/man5/proc_pid_oom_score_adj.5.html', note: 'Range of oom_score_adj (-1000 to 1000), how it is added to the badness score, and what -1000 means.' },
    { title: 'Pod Quality of Service Classes (Kubernetes docs)', url: 'https://kubernetes.io/docs/concepts/workloads/pods/pod-qos/', note: 'Guaranteed, Burstable and BestEffort criteria and eviction order. The oom_score_adj values are not in the part I read.' },
  ],
}
