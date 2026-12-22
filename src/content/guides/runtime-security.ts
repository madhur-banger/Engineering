import type { Guide } from '../guide-schema'

const r = String.raw

export const guide: Guide = {
  slug: 'runtime-security',
  intro:
    "This guide explains how a container is actually confined on Linux and how that confinement is checked, enforced and watched once it runs on Kubernetes and AWS. You will learn what Linux capabilities, seccomp filters and AppArmor profiles each take away from a process, what the Kubernetes Pod Security Standards and securityContext translate into, how NetworkPolicy and RBAC limit what a compromised pod can reach, how admission policy (Kyverno, Gatekeeper, ValidatingAdmissionPolicy) and policy in CI (OPA, Conftest, Checkov) stop bad manifests, how Falco sees behaviour at runtime, and what the cloud side adds (GuardDuty, Security Hub, Config, CloudTrail, KMS, the metadata service, etcd encryption, audit logs). Every concept section ends in commands with real output from a Linux VM running Docker, and three labs have you harden a container, test policies offline and trigger Falco, each with a break-it step. It is defensive only: every attack shown runs against your own throwaway containers. It does not cover service meshes, image signing (see the supply-chain guide), or sandboxed runtimes such as gVisor beyond a mention.",
  readingMinutes: 85,
  sections: [
    {
      id: 'threat-model',
      title: 'The threat model: a container is a process with fences, and the kernel is shared',
      blocks: [
        {
          type: 'p',
          text: "A container is not a small virtual machine. It is an ordinary Linux process that the kernel has been told to treat specially: it sees a private view of the filesystem, process table and network (namespaces), it is limited in CPU and memory (cgroups), and it is fenced in by three permission systems that this guide is mostly about: **capabilities** (which privileged operations root may do), **seccomp** (which system calls the process may make at all) and **AppArmor** or SELinux (which files, sockets and capabilities a named profile allows). Everything runs on the host's kernel. If an attacker gets code execution inside the container, those fences decide what the next step costs. If they find a kernel bug, the fences are the only thing left between them and the node.",
        },
        {
          type: 'p',
          text: "Runtime security is the work of choosing those fences deliberately instead of accepting whatever the defaults give you, and then proving they stay in place. I split it into four jobs. **Reduce** what a workload can do (capabilities, seccomp, AppArmor, read-only filesystem, non-root). **Gate** what is allowed to start (Pod Security Admission, Kyverno, Gatekeeper, ValidatingAdmissionPolicy, plus the same rules in CI). **Contain** what a compromised pod can reach (NetworkPolicy, RBAC, short-lived cloud credentials, metadata service limits). **Detect and respond** when something slips through (Falco, audit logs, CloudTrail, GuardDuty, an isolation runbook). A control in one job does not replace a control in another; the point of the layers is that each one assumes the one before it failed.",
        },
        {
          type: 'code',
          lang: 'text',
          caption: 'The layers from a request to deploy something to a syscall inside the container. Controls on the left run before the process exists, controls on the right run while it lives. The guide follows this order.',
          source: r`  git push ──> CI policy ──> API server ──> admission ──> kubelet ──> container runtime
              (Conftest,   (RBAC,        (PSA, Kyverno,   (pulls     (runc: caps, seccomp,
               Checkov)     audit log)     VAP, Gatekeeper) image)     AppArmor, userns)
                                                                          |
   deploy time  <----------------------------------------------------------+
   run time     ---->  kernel enforces:  capabilities | seccomp | AppArmor | cgroups
                       Falco watches syscalls ──> alert ──> isolate (NetworkPolicy, RBAC revoke)
                       Cloud side: IMDSv2, IRSA, KMS, CloudTrail, GuardDuty, Security Hub`,
        },
        {
          type: 'terms',
          items: [
            { term: 'Capability', meaning: 'One slice of what used to be all-powerful root, for example CAP_CHOWN or CAP_NET_RAW. A process holds sets of them; the kernel checks the effective set before a privileged operation.' },
            { term: 'seccomp', meaning: 'A kernel feature that attaches a filter to a process. Every system call is checked against the filter and allowed, denied with an error, logged or kills the process. Filters are inherited by children and cannot be removed.' },
            { term: 'AppArmor', meaning: 'A Linux security module that confines a program by a named profile listing the paths, capabilities and network access it may use. Path-based; Ubuntu and Debian ship it, Red Hat systems use SELinux instead.' },
            { term: 'no_new_privs', meaning: 'A per-process flag that stops execve from granting more privilege than the caller had, which defuses setuid binaries. Kubernetes sets it when allowPrivilegeEscalation is false.' },
            { term: 'Pod Security Standards', meaning: 'Three Kubernetes-defined profiles (privileged, baseline, restricted) enforced per namespace by the built-in Pod Security Admission controller.' },
            { term: 'Admission policy', meaning: 'Rules evaluated by the API server on create and update, before an object is stored. Implemented by built-in admission, webhooks (Kyverno, Gatekeeper) or CEL expressions (ValidatingAdmissionPolicy).' },
            { term: 'Runtime detection', meaning: 'Watching what processes actually do (syscalls, file opens, connections) and alerting on behaviour that does not fit. Falco is the common open source tool.' },
          ],
        },
        {
          type: 'p',
          text: "Before changing anything, look at what a default container gets. The lab VM for this guide is Ubuntu on Linux 6.8 running Docker with AppArmor and seccomp enabled (Docker Desktop on a Mac, Colima or any Linux box gives you the same thing). The two runs below show a normal container and a privileged one. The numbers on the `CapEff` line are bitmasks of capabilities and are decoded in the next section.",
        },
        {
          type: 'code',
          lang: 'bash',
          caption: 'Real output from the lab VM (kernel 6.8.0-64-generic, Docker 28.3.3). Notice that the default container is already filtered by seccomp and AppArmor, and that --privileged turns both off and sets every capability bit.',
          source: r`# a normal container
docker run --rm alpine sh -c 'id -u; grep -E "^(CapEff|NoNewPrivs|Seccomp):" /proc/self/status; cat /proc/self/attr/current'
# 0
# CapEff:	00000000a80425fb
# NoNewPrivs:	0
# Seccomp:	2
# docker-default (enforce)

# a privileged container
docker run --rm --privileged alpine sh -c 'grep -E "^(CapEff|NoNewPrivs|Seccomp):" /proc/self/status; cat /proc/self/attr/current'
# CapEff:	000001ffffffffff
# NoNewPrivs:	0
# Seccomp:	0
# unconfined`,
        },
        {
          type: 'p',
          text: "Read that output as a baseline. Uid 0 inside the container, 14 capabilities of the roughly 41 the kernel defines, a seccomp filter (`Seccomp: 2` means filter mode), the `docker-default` AppArmor profile, and `NoNewPrivs: 0`, so a setuid binary inside the image can still raise privilege. That is a decent default for a stranger's container and a poor one for your own service, which does not need to be root and does not need most of those capabilities. The rest of the guide is about closing that gap on purpose, and about the four ways teams reopen it by accident: `--privileged`, `hostPath` mounts, a mounted container-runtime socket, and `hostPID` or `hostNetwork`.",
        },
        {
          type: 'callout',
          tone: 'warning',
          title: 'What these controls do not stop',
          text: "Capabilities, seccomp and AppArmor shrink the kernel surface a process can touch. They do not stop an attacker from using what the application legitimately holds: its network reach, its service account token, its cloud role and its secrets. They also do not stop a kernel vulnerability that is reachable through an allowed syscall. For hostile multi-tenant workloads, treat sandboxed runtimes (gVisor, Kata Containers) or separate nodes as the next boundary. Sections 6, 10 and 11 cover the application-level containment.",
        },
      ],
    },
    {
      id: 'capabilities',
      title: 'Linux capabilities: breaking root into pieces',
      blocks: [
        {
          type: 'p',
          text: "Historically a process was either root (uid 0, the kernel skips nearly every permission check) or it was not. Capabilities split root's power into about forty named privileges so that a program can hold one without holding all of them. A web server that only needs to listen on port 80 can hold `CAP_NET_BIND_SERVICE` and nothing else. The kernel keeps five sets per thread, per the capabilities(7) man page. **Effective** is the set the kernel actually checks. **Permitted** is the ceiling the effective set may use. **Inheritable** survives `execve` only if the file also marks it. **Bounding** limits what an `execve` can ever gain and can only shrink. **Ambient** (Linux 4.3+) is preserved across `execve` of unprivileged programs. Inside a container, the container runtime sets these before your process starts, and what you see in `/proc/self/status` is the result.",
        },
        {
          type: 'p',
          text: "The `CapEff` value is a hexadecimal bitmask where bit n is capability number n. Take the Docker default, `0xa80425fb`. The low bytes `0x25fb` have bits 0, 1, 3, 4, 5, 6, 7, 8, 10 and 13 set (CHOWN, DAC_OVERRIDE, FOWNER, FSETID, KILL, SETGID, SETUID, SETPCAP, NET_BIND_SERVICE, NET_RAW), `0x00040000` sets bit 18 (SYS_CHROOT) and `0xa8000000` sets bits 27, 29 and 31 (MKNOD, AUDIT_WRITE, SETFCAP). That is 14 capabilities. `--privileged` sets `0x1ffffffffff`, which is 41 one-bits, one per capability this kernel knows. You rarely decode by hand, `capsh --decode` does it, but the arithmetic is worth doing once so the numbers stop being magic.",
        },
        {
          type: 'table',
          caption: 'The capabilities that matter most in container security reviews. The dangerous ones are dangerous because they reach past the container, not because of what they do inside it.',
          head: ['Capability', 'What it allows', 'Why a reviewer cares'],
          rows: [
            ['CAP_SYS_ADMIN', 'Mounts, namespace creation, many BPF and perf operations, dozens more', 'The man page calls it the new root. Granting it is close to --privileged; refuse it unless you can name the exact reason.'],
            ['CAP_NET_ADMIN', 'Configure interfaces, routing, firewall rules', 'Lets a compromised pod rewrite its own network; not allowed in the restricted Pod Security profile.'],
            ['CAP_NET_RAW', 'RAW and PACKET sockets', 'Packet crafting and ARP spoofing in flat networks; in the Docker default set, so drop it explicitly.'],
            ['CAP_SYS_PTRACE', 'Trace and read memory of other processes', 'With hostPID it reads any process on the node.'],
            ['CAP_DAC_OVERRIDE', 'Bypass file read, write and execute permission checks', 'Root in the container can read any file the mount exposes regardless of mode bits.'],
            ['CAP_SETUID / CAP_SETGID', 'Change uids and gids', 'Needed by su and sudo, and by exploits that pivot to another user.'],
            ['CAP_NET_BIND_SERVICE', 'Bind ports below 1024', 'The only capability the restricted profile lets you add back.'],
          ],
        },
        {
          type: 'p',
          text: "The recommendation is the one the restricted profile enforces: drop everything, add back by name, and write the reason next to the line. Dropping `ALL` rather than a hand-picked list matters because the default set changes with runtime versions, and a new default capability should never arrive in your service silently. Pair it with `no_new_privs` so a setuid binary in the image, the classic escalation path, cannot lift the process above the bounding set. The commands below show each step on a live kernel.",
        },
        {
          type: 'code',
          lang: 'bash',
          caption: 'Real output. chown needs CAP_CHOWN: it works by default, fails with every capability dropped, and works again once CAP_CHOWN alone is added back. Note that busybox ping still succeeded with an empty set in the same VM, so do not use ping as a test for CAP_NET_RAW.',
          source: r`docker run --rm alpine sh -c 'apk add -q libcap >/dev/null 2>&1; capsh --decode=00000000a80425fb'
# 0x00000000a80425fb=cap_chown,cap_dac_override,cap_fowner,cap_fsetid,cap_kill,cap_setgid,cap_setuid,
#   cap_setpcap,cap_net_bind_service,cap_net_raw,cap_sys_chroot,cap_mknod,cap_audit_write,cap_setfcap

docker run --rm --cap-drop ALL alpine sh -c 'grep CapEff /proc/self/status; chown nobody /tmp || echo chown-blocked'
# CapEff:	0000000000000000
# chown: /tmp: Operation not permitted
# chown-blocked

docker run --rm --cap-drop ALL --cap-add CHOWN alpine sh -c 'grep CapEff /proc/self/status; chown nobody /tmp && echo chown-ok'
# CapEff:	0000000000000001
# chown-ok

docker run --rm --security-opt no-new-privileges alpine grep NoNewPrivs /proc/self/status
# NoNewPrivs:	1`,
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'Practice: what the restricted profile and Docker actually do',
          text: "The Kubernetes Pod Security Standards (kubernetes.io/docs/concepts/security/pod-security-standards) make the same choice: the restricted profile requires every container to drop ALL capabilities and permits adding back only NET_BIND_SERVICE, and it requires allowPrivilegeEscalation to be false. Docker's default is a looser posture, the 14-capability set decoded above, chosen so that common images keep working; the lab output shows it still includes NET_RAW and DAC_OVERRIDE, so treat it as a starting point you tighten, not a hardened baseline.",
        },
        {
          type: 'p',
          text: "How it fails in production: an image that quietly depended on a dropped capability. A container that runs `chown` on a mounted volume at start-up, a Java service that binds port 443 as non-root, or an image that runs `ping` as a health check. The symptom is almost always `Operation not permitted` or `Permission denied` on an operation that worked in development, with the container restarting. Debug it by reading `CapEff` and then running the failing step by hand with `docker run --cap-drop ALL --cap-add <name>` until it passes, which tells you the exact capability to add back. Do not add `SYS_ADMIN` to make an error go away.",
        },
      ],
    },
    {
      id: 'seccomp',
      title: 'seccomp: deciding which system calls exist at all',
      blocks: [
        {
          type: 'p',
          text: "Capabilities answer who may do a privileged thing. seccomp answers a blunter question: may this process call that system call at all. A seccomp profile is a list of rules, each mapping a syscall name to an action. Allow runs it. `SCMP_ACT_ERRNO` makes it fail with an error code of your choice, so the program sees `Operation not permitted` and can carry on. `SCMP_ACT_LOG` lets it run but writes an audit record, which is how you learn what a workload needs. `SCMP_ACT_KILL_PROCESS` ends the process. The filter is attached by the runtime just before your program starts, it is inherited by every child, and nothing inside the container can remove it. That last property is why a filter is worth having even when the process is root.",
        },
        {
          type: 'p',
          text: "Docker's default profile is an allow list: according to the Docker seccomp documentation, its `defaultAction` is `SCMP_ACT_ERRNO`, so any syscall not explicitly allowed fails. It blocks a few dozen calls by leaving them off the list; the docs group them as kernel module loading (`init_module`), namespace and mount operations (`unshare`, `setns`, `mount`, `pivot_root`), clock changes, the kernel keyring, tracing (`perf_event_open`), host control (`reboot`, `kexec_load`) and `io_uring`, which has a record of security bugs. Many of them are also blocked a second way because they need a capability the container lacks. Dropping a capability and filtering a syscall are independent layers, and an exploit usually has to defeat both.",
        },
        {
          type: 'p',
          text: "On Kubernetes the field is `securityContext.seccompProfile`, with three types. `RuntimeDefault` uses the container runtime's default profile (Docker's or containerd's). `Localhost` loads a JSON file from the node, by default under the kubelet's seccomp directory. `Unconfined` turns filtering off. Pods run Unconfined unless you set a profile or the kubelet is started with its seccomp-default option, so the restricted Pod Security profile requires you to set `RuntimeDefault` or `Localhost` explicitly. My advice is to start every workload on `RuntimeDefault`. Only write a custom profile if you have a specific reason, for example a high-value service whose real syscall set is small enough to allow-list, because a custom list you cannot keep current is worse than the default.",
        },
        {
          type: 'code',
          lang: 'bash',
          caption: 'Real output. unshare(CLONE_NEWUSER) is refused by the default profile and allowed when seccomp is off. The strace summary shows how few distinct syscalls even ls uses, which is the idea behind a custom allow list.',
          source: r`docker run --rm alpine unshare -U true && echo unshare-ok
# unshare: unshare(0x10000000): Operation not permitted

docker run --rm --security-opt seccomp=unconfined alpine unshare -U true && echo unshare-ok
# unshare-ok

docker run --rm --cap-add SYS_PTRACE alpine sh -c 'apk add -q strace >/dev/null 2>&1; strace -f -c -o /tmp/s.txt ls / >/dev/null; head -8 /tmp/s.txt'
# % time     seconds  usecs/call     calls    errors syscall
# ------ ----------- ----------- --------- --------- ----------------
#  63.44    0.001732          96        18           newfstatat
#   6.56    0.000179          89         2           mprotect
#   6.04    0.000165          82         2           getdents64
#   5.35    0.000146         146         1           execve
#   5.35    0.000146          48         3           mmap
#   (timings are machine-dependent; the syscall names are what matter)`,
        },
        {
          type: 'p',
          text: "A custom profile is JSON. The smallest useful one flips the model: allow everything by default and deny a few calls, which is how you add a targeted block to the default behaviour. A production allow-list profile does the reverse, `defaultAction` set to `SCMP_ACT_ERRNO` with a long list of allowed names, and is generated by running the workload under `strace` or with `SCMP_ACT_LOG` during a full test run, then reviewing the result by hand. Note the `architectures` list: syscall numbers differ between x86-64 and arm64, so the profile names calls and lists the architectures it covers.",
        },
        {
          type: 'code',
          lang: 'json',
          caption: 'A targeted deny profile for a lab: mkdir and mkdirat return EPERM (errno 1), everything else is allowed. Save as deny-mkdir.json.',
          source: r`{
  "defaultAction": "SCMP_ACT_ALLOW",
  "architectures": ["SCMP_ARCH_AARCH64", "SCMP_ARCH_X86_64"],
  "syscalls": [
    { "names": ["mkdir", "mkdirat"], "action": "SCMP_ACT_ERRNO", "errnoRet": 1 }
  ]
}`,
        },
        {
          type: 'code',
          lang: 'bash',
          caption: 'Real output. Seccomp: 2 confirms a filter is attached; the mkdir call fails inside the profile and works with the default profile.',
          source: r`docker run --rm --security-opt seccomp=deny-mkdir.json alpine sh -c 'grep Seccomp: /proc/self/status; mkdir /tmp/x && echo mkdir-ok'
# Seccomp:	2
# mkdir: can't create directory '/tmp/x': Operation not permitted

docker run --rm alpine sh -c 'mkdir /tmp/x && echo default-mkdir-ok'
# default-mkdir-ok`,
        },
        {
          type: 'code',
          lang: 'yaml',
          caption: 'The Kubernetes equivalents. RuntimeDefault is the one to use almost everywhere; Localhost needs the JSON file present on every node that can run the pod, which is the operational cost of custom profiles.',
          source: r`# Pod-level default for every container
securityContext:
  seccompProfile:
    type: RuntimeDefault
---
# A custom profile, path relative to the kubelet seccomp directory on the node
securityContext:
  seccompProfile:
    type: Localhost
    localhostProfile: profiles/api-service.json`,
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'Practice: Docker and Kubernetes both default to a generic profile, not a tailored one',
          text: "The Docker seccomp documentation tells operators to use the default profile and not to modify it, and keeps its blocked-call list public with a reason per group (for example, calls guarded by CAP_SYS_MODULE, or calls that act on host-global state such as the clock and the kernel keyring). Kubernetes follows the same idea with RuntimeDefault, which is why the Pod Security restricted profile accepts RuntimeDefault or Localhost and rejects Unconfined. Tailored profiles exist, but they are the exception.",
        },
        {
          type: 'p',
          text: "How it fails: a profile that is correct on your laptop and wrong on the node. A different architecture, a newer libc that starts calling `clone3` or `statx`, or a language runtime upgrade can each add a syscall your allow list never saw, and the symptom is `Operation not permitted` from a call that has nothing to do with permissions. A seccomp denial leaves no obvious trace, so debug by comparing: run the same image with `seccomp=unconfined` in a throwaway environment. If it works, run `strace -f` to find which call returned `EPERM`, add that name to the profile, and test again. Never ship `Unconfined` as the fix.",
        },
      ],
    },
    {
      id: 'apparmor',
      title: 'AppArmor: a named profile per program',
      blocks: [
        {
          type: 'p',
          text: "seccomp looks at which syscall; AppArmor looks at what the syscall touches. A profile lists the file paths, Linux capabilities and network families a program may use, with rules such as `file,` (all file access), `deny /etc/** w,` (no writes under /etc) or `network inet tcp,`. The kernel checks every file open and socket operation against the profile of the calling process, on top of normal Unix permissions, so a root process in a confined container still cannot write where the profile says no. AppArmor is path-based. That is easy to read and write and is also its weakness: a file reachable through a different path, such as a bind mount, can slip past a rule written for the original path. SELinux labels objects instead of matching paths and is the equivalent on Red Hat systems; the ideas carry over, the syntax does not.",
        },
        {
          type: 'p',
          text: "Docker applies a profile called `docker-default` to every container on a host with AppArmor, which you saw in the first section as `docker-default (enforce)`. It is generated by the runtime from a template, and you can read the loaded copy with `aa-status`. Profiles are loaded into the kernel on the node with `apparmor_parser`, and a container selects one by name. Two modes matter. **Enforce** blocks violations. **Complain** allows them and only logs, which is the right mode while you are writing a profile.",
        },
        {
          type: 'p',
          text: "One behaviour catches everybody the first time. A plain `deny` rule blocks silently: in the lab below the write failed with `Permission denied` and no kernel audit record appeared. Prefixing the rule with `audit` (`audit deny /tmp/** w,`) makes the kernel log each denial, with the profile name, the operation, the path and the pid. You want `audit deny` on the rules you care about, because a silent denial is the hardest kind to debug.",
        },
        {
          type: 'code',
          lang: 'text',
          caption: 'A small profile for the lab. It allows ordinary file, network and capability use, then denies writes under /tmp and /etc. Save as lab-readonly-etc. Deny rules win over allow rules.',
          source: r`#include <tunables/global>

profile lab-no-write-tmp flags=(attach_disconnected,mediate_deleted) {
  #include <abstractions/base>

  file,
  network,
  capability,

  deny /tmp/** w,
  deny /etc/** w,
}`,
        },
        {
          type: 'code',
          lang: 'bash',
          caption: 'Real output. The profile is loaded into the VM kernel (Docker on Colima here; on Docker Desktop use a Linux VM or a Linux host), selected by name, and enforced against a root process. The second block reloads the same profile with audit deny and shows the kernel record.',
          source: r`# load into the kernel of the machine that runs the container
cat lab-readonly-etc | colima ssh -p rtsec -- sudo apparmor_parser -r -W
colima ssh -p rtsec -- sudo aa-status | head -3
# apparmor module is loaded.
# 114 profiles are loaded.
# 19 profiles are in enforce mode.

docker run --rm --security-opt apparmor=lab-no-write-tmp alpine sh -c \
  'cat /proc/self/attr/current; echo hi > /tmp/a || echo tmp-blocked; echo hi > /root/a && echo root-write-ok'
# lab-no-write-tmp (enforce)
# sh: line 0: can't create /tmp/a: Permission denied
# tmp-blocked
# root-write-ok

# same profile with "audit deny" on /tmp, renamed lab-audit-tmp, then try again
docker run --rm --security-opt apparmor=lab-audit-tmp alpine sh -c 'echo x > /tmp/a'
colima ssh -p rtsec -- sudo dmesg | grep DENIED | tail -1
# audit: type=1400 audit(...): apparmor="DENIED" operation="mknod" class="file" profile="lab-audit-tmp"
#   name="/tmp/a" pid=6197 comm="sh" requested_mask="c" denied_mask="c" fsuid=0 ouid=0`,
        },
        {
          type: 'p',
          text: "On Kubernetes, the profile must already be loaded on every node where the pod can land, because the kubelet does not load it for you. Older clusters select a profile with the annotation `container.apparmor.security.beta.kubernetes.io/<container>: localhost/<profile>`, and newer releases add a field, `securityContext.appArmorProfile`, with type `RuntimeDefault`, `Localhost` or `Unconfined`. Check which form your Kubernetes version supports before you write manifests. The baseline Pod Security profile forbids overriding the runtime's AppArmor profile with an unsafe one, which is another reason to leave the default alone unless you are tightening it.",
        },
        {
          type: 'callout',
          tone: 'note',
          title: 'Where AppArmor is not available',
          text: "AppArmor is a Linux security module the kernel must have enabled, and only some distributions enable it by default (Ubuntu and Debian do; Red Hat family systems use SELinux instead). On a node without it the field is ignored or the pod fails to start, depending on the version and the setting. Check `cat /sys/module/apparmor/parameters/enabled` on a node before you design around it, and document which of your clusters can use it.",
        },
        {
          type: 'p',
          text: "How it fails: the pod fails to start because the named profile is not loaded on the node it was scheduled to, or the application misbehaves with write errors that appear in no application log. For the first, check the pod events and run `aa-status` on that node. For the second, switch the profile to complain mode while you reproduce, read the `DENIED` and `ALLOWED` records with `dmesg` or the audit log, and add exactly the rules the program needs. Never run `aa-disable` on a node to make a deploy pass.",
        },
      ],
    },
    {
      id: 'securitycontext-psa',
      title: 'securityContext and Pod Security Admission: the Kubernetes face of all this',
      blocks: [
        {
          type: 'p',
          text: "You do not call `docker run --cap-drop` on Kubernetes. You write a `securityContext` in the pod spec and the kubelet and container runtime translate it into the same kernel settings. The mapping is direct, and knowing it lets you reason about what a field really does instead of treating the YAML as incantation. `runAsNonRoot` and `runAsUser` set the uid. `allowPrivilegeEscalation: false` sets `no_new_privs`. `capabilities.drop` edits the capability sets. `seccompProfile` picks the filter. `readOnlyRootFilesystem` mounts the image layers read-only. `privileged: true` undoes most of it.",
        },
        {
          type: 'table',
          caption: 'securityContext fields and what the kernel ends up doing. The last column is the docker run flag that produces the same effect, which is how the labs test them without a cluster.',
          head: ['Field', 'Kernel effect', 'docker run equivalent'],
          rows: [
            ['runAsNonRoot: true, runAsUser: 10001', 'Process uid is 10001; kubelet refuses to start an image whose user resolves to 0', '--user 10001:10001'],
            ['allowPrivilegeEscalation: false', 'no_new_privs set; setuid binaries cannot raise privilege', '--security-opt no-new-privileges'],
            ['capabilities.drop: [ALL]', 'Effective, permitted and bounding sets emptied', '--cap-drop ALL'],
            ['seccompProfile.type: RuntimeDefault', 'Runtime default syscall filter attached', 'default; --security-opt seccomp=<file> for custom'],
            ['readOnlyRootFilesystem: true', 'Root filesystem mounted read-only; writes need volumes', '--read-only --tmpfs /tmp'],
            ['privileged: true', 'All capabilities, no seccomp, host devices visible', '--privileged'],
          ],
        },
        {
          type: 'p',
          text: "The cluster-wide guardrail is **Pod Security Admission**, a built-in admission controller configured with namespace labels. It enforces the three Pod Security Standards. **Privileged** is unrestricted. **Baseline** blocks the known escalations: privileged containers, host namespaces (`hostNetwork`, `hostPID`, `hostIPC`), hostPath-style host access, dangerous capabilities and unsafe AppArmor or SELinux settings. **Restricted** adds the hardening best practice: according to the Kubernetes documentation, seccomp must be `RuntimeDefault` or `Localhost`, every container must drop ALL capabilities (adding back only `NET_BIND_SERVICE`), `runAsNonRoot` must be true, `allowPrivilegeEscalation` must be false, and volumes are limited to a safe list (configMap, csi, downwardAPI, emptyDir, ephemeral, persistentVolumeClaim, projected, secret). Restricted is cumulative, so everything in baseline applies too.",
        },
        {
          type: 'p',
          text: "Each namespace chooses a level and a mode per label. `enforce` rejects violating pods. `audit` lets them in and adds an annotation to the audit log. `warn` lets them in and returns a warning to the client that created them. Every label also has a `-version` twin that pins which Kubernetes release's definition of the profile applies, so an upgrade does not silently change what your namespaces accept. Roll out in the order warn and audit, then enforce: set `warn` and `audit` to restricted while `enforce` stays at baseline, read the warnings for a sprint, fix or except the violators, and only then flip `enforce`. Enforcement works on pods, not on Deployments, so a Deployment is accepted and its ReplicaSet then fails to create pods. That is why a rejected rollout looks like a stuck rollout rather than a failed apply, and why `warn` matters: it tells the developer at apply time.",
        },
        {
          type: 'code',
          lang: 'yaml',
          caption: 'Phase one on a namespace: baseline is enforced, restricted is only observed. The server-side dry-run in the next block previews the effect of flipping enforce without changing anything.',
          source: r`apiVersion: v1
kind: Namespace
metadata:
  name: payments
  labels:
    pod-security.kubernetes.io/enforce: baseline
    pod-security.kubernetes.io/enforce-version: v1.31
    pod-security.kubernetes.io/audit: restricted
    pod-security.kubernetes.io/audit-version: v1.31
    pod-security.kubernetes.io/warn: restricted
    pod-security.kubernetes.io/warn-version: v1.31`,
        },
        {
          type: 'code',
          lang: 'bash',
          caption: 'Run against a real cluster you own (not run in this guide: no cluster is created). The server-side dry-run evaluates the existing pods in the namespace against the new level and prints a warning per violator; a client-side dry-run cannot, because it never contacts the API server.',
          source: r`kubectl label --overwrite ns payments pod-security.kubernetes.io/enforce=restricted --dry-run=server
# you should see something like:
# Warning: existing pods in namespace "payments" violate the new PodSecurity enforce level "restricted:latest"
# Warning: web-6d9c7b-x2k4p (and 1 other pod): allowPrivilegeEscalation != false, unrestricted capabilities, runAsNonRoot != true, seccompProfile
# namespace/payments labeled (server dry run)`,
        },
        {
          type: 'p',
          text: "Below is a Deployment that passes restricted, with the writable paths an application usually needs given to `emptyDir` volumes. Two settings that are not in the standard but belong in every review: `automountServiceAccountToken: false` unless the app calls the Kubernetes API, and resource limits so a compromised pod cannot starve the node. The commands after it run the same combination as `docker run` flags so you can see the kernel state it produces.",
        },
        {
          type: 'code',
          lang: 'yaml',
          caption: 'A Deployment that satisfies the restricted profile. Notice that the seccomp and runAsNonRoot settings are at pod level and the other three at container level, and that /tmp is an emptyDir because the root filesystem is read-only.',
          source: r`apiVersion: apps/v1
kind: Deployment
metadata:
  name: api
  namespace: payments
spec:
  replicas: 2
  selector:
    matchLabels: {app: api}
  template:
    metadata:
      labels: {app: api}
    spec:
      automountServiceAccountToken: false
      securityContext:
        runAsNonRoot: true
        runAsUser: 10001
        seccompProfile:
          type: RuntimeDefault
      containers:
        - name: api
          image: registry.example.com/api:2.3.0
          securityContext:
            allowPrivilegeEscalation: false
            readOnlyRootFilesystem: true
            capabilities:
              drop: ["ALL"]
          resources:
            limits: {cpu: 500m, memory: 256Mi}
          volumeMounts:
            - {name: tmp, mountPath: /tmp}
      volumes:
        - name: tmp
          emptyDir: {}`,
        },
        {
          type: 'code',
          lang: 'bash',
          caption: 'Real output. The same hardening as docker run flags: not root, no capabilities, no_new_privs set, seccomp filter attached, writes possible only on the tmpfs.',
          source: r`docker run --rm --user 10001:10001 --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges alpine \
  sh -c 'id; grep -E "CapEff|NoNewPrivs|Seccomp:" /proc/self/status; echo x > /tmp/ok && echo tmp-write-ok; echo x > /etc/evil || echo etc-blocked'
# uid=10001 gid=10001 groups=10001
# CapEff:	0000000000000000
# NoNewPrivs:	1
# Seccomp:	2
# tmp-write-ok
# sh: can't create /etc/evil: Read-only file system
# etc-blocked`,
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'Practice: the Kubernetes docs roll out Pod Security by namespace, in modes',
          text: "The Kubernetes documentation describes Pod Security Admission as a per-namespace, label-driven controller with the enforce, audit and warn modes and version pinning, and recommends it as the replacement for the removed PodSecurityPolicy. The audit and warn modes exist precisely so that an operator can measure the blast radius before enforcing. System namespaces that need privilege (a CNI or a node agent) get an explicit privileged or baseline label and a written exception rather than a silent gap.",
        },
        {
          type: 'p',
          text: "Where PSA stops: it has three fixed profiles and no custom rules. It cannot say your images must come from one registry, or that every workload needs an owner label, or that a particular namespace may use `NET_ADMIN`. It also only sees pods. Those gaps are what admission policy fills, in section 7.",
        },
      ],
    },
    {
      id: 'netpol-rbac',
      title: 'Containing a compromised pod: NetworkPolicy and RBAC',
      blocks: [
        {
          type: 'p',
          text: "Assume the hardening above holds and an attacker still gets code execution in your app through a deserialisation bug. They are now a non-root process with no capabilities, and they inherit exactly what the pod can reach. That is two things: the network, and the identity. Kubernetes gives you one control for each, and the defaults for both are generous. Every pod can talk to every other pod and to the internet. Every pod gets a service account token mounted. The work in this section is to take those defaults away.",
        },
        {
          type: 'p',
          text: "**NetworkPolicy** is a namespaced allow list over pod traffic. A pod that no policy selects accepts and sends everything. The moment one policy selects a pod for a direction (ingress or egress), that direction is denied except what policies explicitly allow. Policies are purely additive: there are no deny rules and no ordering, and the effective rule set is the union of every policy that selects the pod. So the pattern is a default-deny policy with an empty `podSelector` (selects every pod in the namespace) and both policy types, then small allow policies per flow. The first thing that breaks is DNS, because with egress denied the pod cannot reach CoreDNS, so the DNS allow goes in on day one. The second thing that bites is that policies are enforced by the network plugin (Calico, Cilium and others), not by Kubernetes itself. On a plugin that does not implement NetworkPolicy the objects are accepted and do nothing, which is worse than no policy because it looks like protection.",
        },
        {
          type: 'code',
          lang: 'yaml',
          caption: 'Default deny both directions, allow DNS to kube-dns, then allow exactly one flow: web to api on 8080. Read the selectors: inside one from item, namespaceSelector and podSelector are ANDed; as separate list items they are ORed.',
          source: r`apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata: {name: default-deny-all, namespace: shop}
spec:
  podSelector: {}
  policyTypes: [Ingress, Egress]
---
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata: {name: allow-dns, namespace: shop}
spec:
  podSelector: {}
  policyTypes: [Egress]
  egress:
    - to:
        - namespaceSelector:
            matchLabels: {kubernetes.io/metadata.name: kube-system}
          podSelector:
            matchLabels: {k8s-app: kube-dns}
      ports:
        - {protocol: UDP, port: 53}
        - {protocol: TCP, port: 53}
---
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata: {name: allow-web-to-api, namespace: shop}
spec:
  podSelector:
    matchLabels: {app: api}
  policyTypes: [Ingress]
  ingress:
    - from:
        - podSelector:
            matchLabels: {app: web}
      ports:
        - {protocol: TCP, port: 8080}`,
        },
        {
          type: 'p',
          text: "Standard NetworkPolicy works on IPs, ports, namespaces and pod labels. It has no domain names and no layer 7. For an egress allow list of SaaS hostnames you need the plugin's extension (Cilium FQDN policies, Calico's DNS-based rules) or an egress proxy. For the cloud metadata address, an `ipBlock` with `except: [169.254.169.254/32]` works, and section 10 adds the AWS-side fix. Test policies from inside a pod. A Hubble or Calico flow log, or a short-lived test pod running `wget` against the target, tells you what is really allowed.",
        },
        {
          type: 'code',
          lang: 'bash',
          caption: 'A connectivity test to run before and after the policies go in. Not run here (no cluster); on a policy-enforcing cluster you should see the first request time out and the second succeed once the allow policy exists.',
          source: r`kubectl -n shop run probe --rm -it --restart=Never --image=busybox:1.36 --labels=app=other -- \
  wget -qO- -T 3 http://api.shop.svc:8080/healthz
# wget: download timed out          <- blocked: label app=other is not allowed

kubectl -n shop run probe --rm -it --restart=Never --image=busybox:1.36 --labels=app=web -- \
  wget -qO- -T 3 http://api.shop.svc:8080/healthz
# ok                                <- allowed: matches the allow-web-to-api policy`,
        },
        {
          type: 'p',
          text: "**RBAC** decides what an identity may do through the Kubernetes API, and for a pod the identity is its service account. A Role (namespaced) or ClusterRole lists verbs on resources. A RoleBinding or ClusterRoleBinding attaches it to subjects. The most common finding in a pen test is a pod token that can read secrets across the cluster, and it usually happens like this: someone bound a broad ClusterRole to the namespace's `default` service account to make something work, every pod that does not name a service account uses `default`, and Kubernetes mounts the token into every pod. The fixes stack: one service account per workload, a namespaced Role with explicit resources and verbs, `automountServiceAccountToken: false` unless the app calls the API, and no wildcards.",
        },
        {
          type: 'code',
          lang: 'yaml',
          caption: 'A service account with no automounted token and a Role that lets it read one named ConfigMap and nothing else. resourceNames narrows a verb to specific objects.',
          source: r`apiVersion: v1
kind: ServiceAccount
metadata: {name: web, namespace: shop}
automountServiceAccountToken: false
---
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata: {name: web-read-config, namespace: shop}
rules:
  - apiGroups: [""]
    resources: ["configmaps"]
    resourceNames: ["web-config"]
    verbs: ["get"]
---
apiVersion: rbac.authorization.k8s.io/v1
kind: RoleBinding
metadata: {name: web-read-config, namespace: shop}
subjects:
  - {kind: ServiceAccount, name: web, namespace: shop}
roleRef: {kind: Role, name: web-read-config, apiGroup: rbac.authorization.k8s.io}`,
        },
        {
          type: 'p',
          text: "Four RBAC traps worth memorising. **list and watch on secrets reveal values**, because a list returns full objects, so there is no read-only-names permission for secrets. **escalate** on roles lets a subject write rules it does not itself hold, and **bind** lets it create bindings to roles it does not hold; both are administrator-equivalent and must stay out of ordinary roles. **create on pods** is a path to every secret in the namespace, since the pod can mount them. **impersonate** lets a subject act as someone else. Audit for these with `kubectl auth can-i --list --as=system:serviceaccount:<ns>:<name>`, and review the audit log for what an identity actually uses.",
        },
        {
          type: 'code',
          lang: 'bash',
          caption: 'Ask the API server what a service account can do. Not run here (needs a cluster). The second command should print "no" for a correctly scoped identity; "yes" means a binding grants cluster-wide secret access.',
          source: r`kubectl auth can-i --list --as=system:serviceaccount:shop:web -n shop
# Resources                       Non-Resource URLs   Resource Names   Verbs
# configmaps                      []                  [web-config]     [get]
# selfsubjectreviews.authentication.k8s.io   []        []               [create]

kubectl auth can-i list secrets --all-namespaces --as=system:serviceaccount:shop:web
# no`,
        },
      ],
    },
    {
      id: 'admission-policy',
      title: 'Admission policy: Kyverno, Gatekeeper and ValidatingAdmissionPolicy',
      blocks: [
        {
          type: 'p',
          text: "When you run `kubectl apply`, the API server authenticates you, authorises the verb with RBAC, then runs the object through admission controllers before storing it. Mutating admission may change the object (add a default label, inject a sidecar). Validating admission may reject it. This is the last gate: it sees every create and update whatever its source, a developer's laptop, a CI pipeline or a controller that generates pods. CI checks cannot make that claim, which is why admission policy and CI policy are complements. There are three ways to put your own rules there.",
        },
        {
          type: 'table',
          caption: 'The three options for custom admission rules. The choice mostly turns on who writes the policies and whether you need more than yes or no.',
          head: ['Aspect', 'Kyverno', 'OPA Gatekeeper', 'ValidatingAdmissionPolicy'],
          rows: [
            ['Runs as', 'Admission webhook (a controller in the cluster)', 'Admission webhook (OPA inside Gatekeeper)', 'Built into the API server; no extra pod'],
            ['Policy language', 'Kubernetes YAML with patterns and JMESPath', 'Rego in a ConstraintTemplate, parameters in a Constraint', 'CEL expressions'],
            ['Can mutate or generate', 'Yes: mutate, generate, verify image signatures', 'Validation and audit; mutation is a separate, newer feature', 'Validation only (mutation has its own, newer API)'],
            ['Fails when', 'Webhook is down or slow and failurePolicy is Fail', 'Same', 'Does not depend on a webhook being reachable'],
            ['Pick it when', 'Platform team writes for app teams; you want mutation and generation', 'You already use Rego (Conftest, OPA elsewhere) and want one language', 'Simple field checks you want with zero moving parts'],
          ],
        },
        {
          type: 'p',
          text: "My default for a platform team that mostly writes Kubernetes is Kyverno, because every developer can read its policies and it generates and mutates as well as validates. I would choose Gatekeeper if Rego is already the house language for CI and services. And I would use ValidatingAdmissionPolicy for simple guardrails, because a check built into the API server cannot be taken down by a webhook outage. A binding is required: according to the Kubernetes documentation, VAP is stable since v1.30 and a policy without a `ValidatingAdmissionPolicyBinding` has no effect, and the binding's `validationActions` (`Deny`, `Warn`, `Audit`) decide what happens on failure. Deny and Warn cannot be combined.",
        },
        {
          type: 'code',
          lang: 'yaml',
          caption: 'A Kyverno ClusterPolicy with three validate rules: approved registry, no privileged containers, runAsNonRoot required. The =(field) syntax means "if present, it must equal"; a plain field means "must be present and match". This is the file the lab tests offline. Kyverno 1.12.5 (the CLI used here) uses spec.validationFailureAction; later releases move the setting into each rule, so check your version.',
          source: r`apiVersion: kyverno.io/v1
kind: ClusterPolicy
metadata:
  name: restrict-pods
spec:
  validationFailureAction: Enforce
  background: true
  rules:
    - name: approved-registry
      match:
        any:
          - resources:
              kinds: [Pod]
      validate:
        message: "Images must come from registry.example.com."
        pattern:
          spec:
            containers:
              - image: "registry.example.com/*"
    - name: no-privileged
      match:
        any:
          - resources:
              kinds: [Pod]
      validate:
        message: "Privileged containers are not allowed."
        pattern:
          spec:
            containers:
              - =(securityContext):
                  =(privileged): "false"
    - name: require-run-as-non-root
      match:
        any:
          - resources:
              kinds: [Pod]
      validate:
        message: "securityContext.runAsNonRoot must be true on every container."
        pattern:
          spec:
            containers:
              - securityContext:
                  runAsNonRoot: true`,
        },
        {
          type: 'code',
          lang: 'bash',
          caption: 'Real output from kyverno apply (CLI 1.12.5) with no cluster: one compliant pod, one that runs a latest-tagged third-party image as privileged. The rule count is higher than three because Kyverno auto-generates equivalent rules for pod controllers. The non-zero exit code is what a CI job gates on.',
          source: r`kyverno apply restrict-pods.yaml --resource good-pod.yaml --resource bad-pod.yaml
# Applying 9 policy rule(s) to 2 resource(s)...
# pass: 3, fail: 3, warn: 0, error: 0, skip: 0

kyverno apply restrict-pods.yaml --resource bad-pod.yaml > /dev/null || echo blocked-in-ci
# blocked-in-ci`,
        },
        {
          type: 'p',
          text: "Gatekeeper splits the same idea in two. A `ConstraintTemplate` defines a new kind and holds the Rego. A `Constraint` instance of that kind says where it applies and with what parameters. The benefit is that the template is written once by the platform team and reused by many constraints with different parameters. Gatekeeper also audits existing objects on a schedule, which finds drift that admission never sees. And below is the same registry rule as a ValidatingAdmissionPolicy, where CEL replaces both patterns and Rego.",
        },
        {
          type: 'code',
          lang: 'yaml',
          caption: 'The same intent two other ways, not run here (both need a cluster). The Gatekeeper template and constraint come first; the CEL policy and its binding after the --- line. Without the binding, the CEL policy does nothing.',
          source: r`apiVersion: templates.gatekeeper.sh/v1
kind: ConstraintTemplate
metadata:
  name: k8sallowedrepos
spec:
  crd:
    spec:
      names: {kind: K8sAllowedRepos}
      validation:
        openAPIV3Schema:
          type: object
          properties:
            repos: {type: array, items: {type: string}}
  targets:
    - target: admission.k8s.gatekeeper.sh
      rego: |
        package k8sallowedrepos
        import rego.v1
        violation contains {"msg": msg} if {
          some c in input.review.object.spec.containers
          not startswith_any(c.image, input.parameters.repos)
          msg := sprintf("image %v is not from an allowed repo", [c.image])
        }
        startswith_any(s, prefixes) if {
          some p in prefixes
          startswith(s, p)
        }
---
apiVersion: constraints.gatekeeper.sh/v1beta1
kind: K8sAllowedRepos
metadata: {name: only-our-registry}
spec:
  match:
    kinds: [{apiGroups: [""], kinds: ["Pod"]}]
  parameters:
    repos: ["registry.example.com/"]
---
apiVersion: admissionregistration.k8s.io/v1
kind: ValidatingAdmissionPolicy
metadata: {name: approved-registry}
spec:
  failurePolicy: Fail
  matchConstraints:
    resourceRules:
      - apiGroups: [""]
        apiVersions: ["v1"]
        operations: ["CREATE", "UPDATE"]
        resources: ["pods"]
  validations:
    - expression: "object.spec.containers.all(c, c.image.startsWith('registry.example.com/'))"
      message: "Images must come from registry.example.com."
---
apiVersion: admissionregistration.k8s.io/v1
kind: ValidatingAdmissionPolicyBinding
metadata: {name: approved-registry}
spec:
  policyName: approved-registry
  validationActions: [Deny]`,
        },
        {
          type: 'p',
          text: "Because a webhook sits in the request path, operate it like a production dependency. Run multiple replicas with a PodDisruptionBudget. Exclude `kube-system` and the policy engine's own namespace from matching, or a node upgrade that evicts the webhook pods deadlocks the cluster: nothing can be created, including the pods that would fix it. Set a short `timeoutSeconds`. Decide `failurePolicy` per policy on purpose: `Fail` (closed) for security-critical rules, `Ignore` (open) for hygiene rules, never one global setting. Roll policies out in audit first, read the report, then enforce. A Kyverno policy left at Audit enforces nothing: it records violations in a policy report and lets the request through, which is the single most common reason a policy that everyone believes is live does not block anything.",
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'Practice: audit before enforce, and measure the exceptions',
          text: "The Kubernetes ValidatingAdmissionPolicy documentation builds the same staged rollout into the API: a binding can use Warn or Audit before Deny, and Kyverno's Audit mode records violations in policy reports without blocking. Treat enforcement as a migration: rank violations by risk (privileged and hostPath first, labels last), make the compliant path the default with a mutating policy or a template, give exceptions an owner and an expiry date, and track the number of open exceptions as a metric.",
        },
      ],
    },
    {
      id: 'policy-in-ci',
      title: 'Policy as code: Rego, OPA tests, Conftest and Checkov in CI',
      blocks: [
        {
          type: 'p',
          text: "Admission is the guarantee; CI is the fast feedback. A failed check in a pull request shows the author the problem in minutes with the diff in front of them. A rejected admission request shows up at deploy time, often mid-rollout. So the same rules should run in both places, and the cheapest way to keep them in step is to write them once in a language that runs in both. **Rego** is that language for OPA and Gatekeeper. **Conftest** runs Rego against structured files (Kubernetes manifests, rendered Helm output, Terraform plan JSON, Dockerfiles) and exits non-zero on any `deny` result. **Checkov** is a scanner with a large built-in rule library for Terraform, CloudFormation, Kubernetes and Dockerfiles, so it gives you baseline coverage (public buckets, open security groups) without writing anything. My split: Checkov for the broad built-in baseline, Conftest for your organisation's own rules.",
        },
        {
          type: 'p',
          text: "Rego is a query language over JSON, and three ideas carry most of it. A rule produces a value when its body is true, and is undefined otherwise. A rule like `deny contains msg if {...}` builds a set: every way the body can succeed adds a message, and an empty set means the input passed. Negation (`not`) succeeds when its argument is undefined or false, which is why `not has_pinned_tag(c.image)` reads as the image has no pinned tag. And `some c in containers` iterates, so each failing container produces its own message. The file below is Conftest-compatible (package `main`, a `deny` set) and uses the `if`, `contains` and `in` keywords of Rego v1, the default syntax in OPA 1.x; the `import rego.v1` line keeps the file valid on OPA 0.x too.",
        },
        {
          type: 'code',
          lang: 'text',
          caption: 'policy/workload.rego. Four deny rules over a Pod or Deployment: unpinned image, privileged container, no runAsNonRoot, capabilities not dropped. has_pinned_tag treats a digest as pinned, and rejects the latest tag or an image with no tag. The check on the last path segment avoids mistaking a registry port (localhost:5000/api) for a tag.',
          source: r`package main

import rego.v1

pod_spec := input.spec.template.spec if input.kind == "Deployment"

pod_spec := input.spec if input.kind == "Pod"

containers contains c if some c in pod_spec.containers

deny contains msg if {
	some c in containers
	not has_pinned_tag(c.image)
	msg := sprintf("container %s: image %q must use a version tag or digest, not latest", [c.name, c.image])
}

deny contains msg if {
	some c in containers
	c.securityContext.privileged == true
	msg := sprintf("container %s: privileged is not allowed", [c.name])
}

deny contains msg if {
	some c in containers
	not run_as_non_root(c)
	msg := sprintf("container %s: runAsNonRoot must be true on the pod or the container", [c.name])
}

deny contains msg if {
	some c in containers
	not drops_all(c)
	msg := sprintf("container %s: capabilities.drop must contain ALL", [c.name])
}

has_pinned_tag(image) if contains(image, "@sha256:")

has_pinned_tag(image) if {
	parts := split(image, ":")
	count(parts) > 1
	parts[count(parts) - 1] != "latest"
	not contains(parts[count(parts) - 1], "/")
}

run_as_non_root(c) if c.securityContext.runAsNonRoot == true

run_as_non_root(_) if pod_spec.securityContext.runAsNonRoot == true

drops_all(c) if "ALL" in c.securityContext.capabilities.drop`,
        },
        {
          type: 'p',
          text: "Policies are code, so they need tests, and `opa test` is built in. Test the passing case and then each way to fail, one test per rule, plus the edge cases that hide bugs. The registry-port case below is the kind of bug that ships when nobody writes the test: a naive check that splits on a colon treats `localhost:5000/api` as a tagged image and lets an untagged one through. Run `opa check --strict` for static errors and `opa fmt` for formatting in the same CI job.",
        },
        {
          type: 'code',
          lang: 'text',
          caption: 'policy/workload_test.rego. One passing case, then each failure mode. json.patch edits the known-good input so every test changes exactly one thing, which makes a failing test point at one rule.',
          source: r`package main

import rego.v1

good := {
	"kind": "Deployment",
	"spec": {"template": {"spec": {
		"securityContext": {"runAsNonRoot": true},
		"containers": [{
			"name": "api",
			"image": "registry.example.com/api:2.3.0",
			"securityContext": {"capabilities": {"drop": ["ALL"]}},
		}],
	}}},
}

test_good_deployment_passes if count(deny) == 0 with input as good

test_latest_tag_denied if {
	bad := json.patch(good, [{"op": "replace", "path": "/spec/template/spec/containers/0/image", "value": "registry.example.com/api:latest"}])
	count(deny) == 1 with input as bad
}

test_untagged_image_denied if {
	bad := json.patch(good, [{"op": "replace", "path": "/spec/template/spec/containers/0/image", "value": "registry.example.com/api"}])
	count(deny) == 1 with input as bad
}

test_registry_port_is_not_a_tag if {
	bad := json.patch(good, [{"op": "replace", "path": "/spec/template/spec/containers/0/image", "value": "localhost:5000/api"}])
	count(deny) == 1 with input as bad
}

test_privileged_denied if {
	bad := json.patch(good, [{"op": "add", "path": "/spec/template/spec/containers/0/securityContext/privileged", "value": true}])
	"container api: privileged is not allowed" in deny with input as bad
}

test_root_denied if {
	bad := json.patch(good, [{"op": "remove", "path": "/spec/template/spec/securityContext"}])
	count(deny) == 1 with input as bad
}

test_digest_pinned_passes if {
	ok := json.patch(good, [{"op": "replace", "path": "/spec/template/spec/containers/0/image", "value": "registry.example.com/api@sha256:0123456789abcdef"}])
	count(deny) == 0 with input as ok
}`,
        },
        {
          type: 'code',
          lang: 'bash',
          caption: 'Real output (OPA 1.23.3). The test summary, then the policy evaluated against a deliberately bad Deployment: four problems found in one container, each with its own message. opa eval reads YAML input directly.',
          source: r`opa check --strict policy/ && echo check-ok
# check-ok

opa test policy/ | tail -1
# PASS: 7/7

opa eval --format pretty -i manifests/bad-deploy.yaml -d policy/workload.rego 'data.main.deny'
# [
#   "container web: capabilities.drop must contain ALL",
#   "container web: image \"nginx:latest\" must use a version tag or digest, not latest",
#   "container web: privileged is not allowed",
#   "container web: runAsNonRoot must be true on the pod or the container"
# ]`,
        },
        {
          type: 'p',
          text: "Wiring it into CI is three commands, and the way it goes wrong is that the commands are present but cannot fail. Conftest exits non-zero when any `deny` fires, so `conftest test` is the gate. For Terraform, scan the plan, not only the source: the plan JSON contains resolved values (computed ports and CIDRs, module outputs) that static scanning of `.tf` files can miss, at the price of needing credentials and a plan step in the pipeline. And never leave `--soft-fail` on: it makes Checkov exit zero whatever it finds, the job is green, and the findings scroll past in a log nobody reads.",
        },
        {
          type: 'code',
          lang: 'yaml',
          caption: 'A GitHub Actions job that gates a pull request. Conftest and Checkov are not run in this guide (not installed in the lab); the OPA tests above are the same policy. Compare it to the failure mode in the comment: --soft-fail turns the scan into decoration.',
          source: r`name: policy
on: [pull_request]
jobs:
  policy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Rego unit tests and static check
        run: |
          opa check --strict policy/
          opa test policy/
      - name: Kubernetes manifests against org policy
        run: conftest test --policy policy/ manifests/
      - name: Terraform plan against built-in rules
        run: |
          terraform -chdir=infra plan -out=tfplan
          terraform -chdir=infra show -json tfplan > plan.json
          checkov -f plan.json --framework terraform_plan
          # checkov ... --soft-fail    <- never: always exits 0, so nothing is ever blocked`,
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'Practice: Gatekeeper and Conftest share one language on purpose',
          text: "Gatekeeper embeds OPA for admission and Conftest runs OPA over files in CI, so the same Rego logic can serve both. The OPA documentation lists Kubernetes, CI/CD, Terraform and Docker among the uses of Rego, which describes it as working over structured data such as API requests and infrastructure-as-code files. The Gatekeeper template in the previous section and the Conftest policy here express the same kind of check, and an opa test suite is what keeps copies of a rule from drifting apart. If your team writes Kyverno instead, the Kyverno CLI gives you the same offline test loop (see Lab 2).",
        },
      ],
    },
    {
      id: 'falco',
      title: 'Runtime detection with Falco: watching syscalls and saying something',
      blocks: [
        {
          type: 'p',
          text: "Every control so far judges a workload by what it declared. None of them can see an attacker who exploits a legitimate app, or a dependency that turns hostile after start-up. Falco watches behaviour instead. A kernel driver (by default the modern eBPF probe on current kernels) streams system calls to a userspace engine, which enriches them with container and Kubernetes metadata (container name, image, pod, namespace) and evaluates them against rules. A rule is a condition on those events plus an output template and a priority. Falco detects and alerts; it does not block. Blocking is a separate decision made by whatever consumes the alert, and I would automate enrichment and reversible isolation but keep destructive actions with a human.",
        },
        {
          type: 'p',
          text: "A rule has `rule`, `desc`, `condition`, `output`, `priority` and optional `tags`. Conditions combine event fields (`evt.type`, `proc.name`, `proc.tty`, `fd.name`, `container.id`) with operators, and reusable fragments live in macros and lists. Priorities run from EMERGENCY down to DEBUG; per the Falco documentation, priority is a severity label for routing and does not affect which rule runs. The signal-to-noise discipline is the whole craft. The rules worth paging on for a normal web service are the rare-in-healthy-workloads ones: an interactive shell, a package manager in a live container, a read of the service account token or `/etc/shadow`, a binary executed from a writable directory, and an outbound connection the service never makes.",
        },
        {
          type: 'code',
          lang: 'yaml',
          caption: 'Two custom rules for the lab (Falco 0.45.2). The first is the rule behind kubectl exec -it: a shell process with a terminal attached inside a container. The second fires on any open of the service account token directory. Save as falco-rules/lab.yaml.',
          source: r`- rule: Lab shell with tty in container
  desc: An interactive shell started inside a container, which is what kubectl exec -it produces.
  condition: >
    evt.type in (execve, execveat) and container.id != host
    and proc.name in (sh, bash) and proc.tty != 0
  output: >
    Interactive shell in container
    (user=%user.name container=%container.name image=%container.image.repository
    cmd=%proc.cmdline tty=%proc.tty)
  priority: WARNING
  tags: [lab, shell]

- rule: Lab read of service account token path
  desc: A process opened the Kubernetes service account token file.
  condition: >
    evt.type in (open, openat, openat2) and container.id != host
    and fd.name startswith /var/run/secrets/kubernetes.io/serviceaccount/
  output: >
    Service account token read
    (container=%container.name file=%fd.name proc=%proc.name cmd=%proc.cmdline)
  priority: NOTICE
  tags: [lab, credentials]`,
        },
        {
          type: 'code',
          lang: 'bash',
          caption: 'Real output. Falco runs as a privileged container on the Docker host, mounts the Docker socket for container metadata, loads the rules, and prints JSON. Then a victim container is exec-ed into with and without a terminal, and reads a fake token. Only the terminal shell and the token read alert; the plain exec does not.',
          source: r`docker run -d --name falco-lab --privileged \
  -v /var/run/docker.sock:/host/var/run/docker.sock -v /proc:/host/proc:ro -v /etc:/host/etc:ro \
  -v $HOME/rtlab/falco-rules:/etc/falco/rules.d:ro \
  falcosecurity/falco:latest falco -o json_output=true -o engine.kind=modern_ebpf -o rule_matching=all
docker run -d --name victim alpine sleep 300

docker exec -t victim sh -c 'echo hello'                      # terminal attached
docker exec victim sh -c 'echo no-tty'                        # no terminal
docker exec -t victim sh -c 'cat /var/run/secrets/kubernetes.io/serviceaccount/token'
docker logs falco-lab 2>&1 | grep '^{' | python3 -c "
import sys, json
for l in sys.stdin:
    d = json.loads(l); print(d['priority'], '|', d['rule'], '|', d['output'].split(': ', 1)[-1][:150])"
# Notice | Terminal shell in container | Notice A shell was spawned in a container with an attached terminal | evt_type=execve user=root ...
# Warning | Lab shell with tty in container | Warning Interactive shell in container (user=root container=victim image=alpine cmd=sh -c echo hello tty=34816) ...
# Notice | Lab read of service account token path | Notice Service account token read (container=victim file=/var/run/secrets/kubernetes.io/serviceaccount/token proc=cat ...`,
        },
        {
          type: 'p',
          text: "Two things in that run are easy to miss. First, the custom shell rule did not fire at all until `-o rule_matching=all` was added: Falco's default, `rule_matching: first`, stops at the first rule that matches an event, and Falco's default rule set already matched the terminal shell. The configuration comments mark `all` as an incubating option with a possible performance cost. If a rule you wrote never fires, check whether a stock rule is shadowing it. Second, loading the first version of the rules printed a `LOAD_DEPRECATED_ITEM` warning for `evt.dir`: with the drop of enter events, `evt.dir = <` is always true and the condition can be removed, so the rules above omit it. Read the loader output when you write rules; it tells you about problems the rule would otherwise hide.",
        },
        {
          type: 'p',
          text: "Run Falco in a cluster as a DaemonSet, one pod per node, from the official Helm chart, and forward alerts with Falcosidekick to Slack, a SIEM, an incident tool or an object store. A month after you deploy it the on-call will be muting the channel unless you tune. The fix is scoped exceptions on a rule (a named workload and process, not a blanket disable), routing by priority so a small set of high-signal rules page and the rest are searchable, and a weekly review of false-positive rate per rule. Do not sample nodes to cut noise: an attacker lands wherever they land.",
        },
        {
          type: 'code',
          lang: 'yaml',
          caption: 'Not run here (needs a cluster). A scoped exception keeps the rule alive for everything else: this version lets one known debug image open a shell and alerts on every other image. The Helm values forward alerts at WARNING and above to a webhook.',
          source: r`# a named list of known-good images, then the rule narrowed by it
- list: debug_images
  items: [registry.example.com/tools/netshoot]

- rule: Lab shell with tty in container
  desc: An interactive shell started inside a container, except in approved debug images.
  condition: >
    evt.type in (execve, execveat) and container.id != host
    and proc.name in (sh, bash) and proc.tty != 0
    and not container.image.repository in (debug_images)
  output: >
    Interactive shell in container
    (user=%user.name container=%container.name image=%container.image.repository cmd=%proc.cmdline)
  priority: WARNING

# helm values for the falcosecurity/falco chart
falcosidekick:
  enabled: true
  config:
    webhook:
      address: https://alerts.example.com/falco
      minimumpriority: warning`,
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'Practice: stock rules first, custom rules for your own workloads',
          text: "The Falco project ships a default rule set (loaded from /etc/falco/falco_rules.yaml in the container, as the loader output in the lab shows) covering the common behaviours, and its documentation expects operators to add their own rules in a separate file instead of editing the stock ones, so upgrades do not overwrite local changes. Treat the stock set as a starting point, read what each rule matches before you page on it, and tag your own rules so they can be routed separately.",
        },
      ],
    },
    {
      id: 'cloud-identity-kms',
      title: 'Cloud credentials and data: metadata service, IRSA and KMS envelope encryption',
      blocks: [
        {
          type: 'p',
          text: "The classic route from one vulnerable pod to a cloud account is a server-side request forgery bug that makes the app fetch `http://169.254.169.254/latest/meta-data/iam/security-credentials/...` and return the answer. That address is the EC2 instance metadata service (IMDS), and on a Kubernetes node it hands out the node role's credentials to anything that can route to it, including every pod unless you stop it. Three layers close it. At the cloud: require **IMDSv2**, which needs a session token obtained with a PUT request, and set the response hop limit to **1**, so the token response cannot cross the extra network hop into a container. According to the AWS documentation, the hop limit ranges from 1 to 64, and AWS warns that a hop limit of 1 can cause issues in container environments, so test before you roll it across a fleet. At the network: an egress policy that excepts 169.254.169.254/32. At the identity: stop relying on the node role at all.",
        },
        {
          type: 'p',
          text: "That last layer is **IRSA** (IAM Roles for Service Accounts) on EKS, or workload identity on other clouds. The pod gets a projected, short-lived, audience-bound service account token, and AWS STS exchanges it for credentials of an IAM role whose trust policy names exactly one service account. The detail that matters in review is the trust policy condition. If it checks only the audience, any service account in the cluster can assume the role. It must pin the `sub` claim to `system:serviceaccount:<namespace>:<name>`.",
        },
        {
          type: 'code',
          lang: 'json',
          caption: 'An IRSA trust policy, not run here (needs an AWS account). The StringEquals on :sub is the line that makes this role usable by one service account (shop/web) instead of by every pod in the cluster. The account ID and OIDC provider ID are placeholders.',
          source: r`{
  "Version": "2012-10-17",
  "Statement": [{
    "Effect": "Allow",
    "Principal": {
      "Federated": "arn:aws:iam::111122223333:oidc-provider/oidc.eks.eu-west-1.amazonaws.com/id/EXAMPLED539D4633E53DE1B71EXAMPLE"
    },
    "Action": "sts:AssumeRoleWithWebIdentity",
    "Condition": {
      "StringEquals": {
        "oidc.eks.eu-west-1.amazonaws.com/id/EXAMPLED539D4633E53DE1B71EXAMPLE:aud": "sts.amazonaws.com",
        "oidc.eks.eu-west-1.amazonaws.com/id/EXAMPLED539D4633E53DE1B71EXAMPLE:sub": "system:serviceaccount:shop:web"
      }
    }
  }]
}`,
        },
        {
          type: 'code',
          lang: 'hcl',
          caption: 'Terraform for instances that require IMDSv2 with a hop limit of 1, and a KMS key with rotation and a deletion window. Validate offline with terraform validate; applying is a separate, reviewed step. The deletion window (7 to 30 days) is your chance to notice and cancel a mistaken or malicious key deletion.',
          source: r`resource "aws_launch_template" "node" {
  name_prefix = "eks-node-"

  metadata_options {
    http_endpoint               = "enabled"
    http_tokens                 = "required"
    http_put_response_hop_limit = 1
  }
}

resource "aws_kms_key" "data" {
  description             = "customer documents"
  enable_key_rotation     = true
  deletion_window_in_days = 30
}`,
        },
        {
          type: 'p',
          text: "**KMS envelope encryption** is how you encrypt customer data with keys you can audit. KMS keys never leave KMS, and the direct `Encrypt` API accepts at most 4,096 bytes of plaintext for a symmetric key (per the AWS API reference). For real data you ask KMS for a data key with `GenerateDataKey`, which returns the key in plaintext and also encrypted under your KMS key. You encrypt locally with the plaintext key using AES-GCM, store the ciphertext next to the encrypted data key, and discard the plaintext key. To read, you call `Decrypt` on the encrypted key and decrypt locally. Large data never crosses the network to KMS, a leaked data key exposes one object, and every unwrap is a KMS call that CloudTrail records. The **encryption context** is a set of non-secret key-value pairs (a tenant ID, say) bound to the wrapped key as additional authenticated data: decryption must present the identical context or it fails. The same AWS reference says the context may appear in plaintext in CloudTrail logs, so never put secrets in it.",
        },
        {
          type: 'p',
          text: "The script below implements the same protocol with a local stand-in for KMS (a master key that never leaves one object) so you can run it with no AWS account. It encrypts a 5 MB document, then proves the context binding by trying to unwrap the key as a different tenant. The arithmetic: 5,000,000 plaintext bytes plus a 12-byte nonce plus a 16-byte GCM tag is 5,000,028. The wrapped key is a 12-byte nonce plus a 32-byte key plus a 16-byte tag, 60 bytes.",
        },
        {
          type: 'code',
          lang: 'python',
          caption: 'envelope.py. LocalKms plays the part of KMS GenerateDataKey and Decrypt, with the context passed as AES-GCM additional authenticated data. The real boto3 calls are generate_data_key(KeyId, KeySpec, EncryptionContext) and decrypt(CiphertextBlob, EncryptionContext).',
          source: r`import os
from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.ciphers.aead import AESGCM


class LocalKms:
    """Stands in for KMS: the master key never leaves this object."""

    def __init__(self) -> None:
        self._master = AESGCM(AESGCM.generate_key(bit_length=256))

    def generate_data_key(self, context: dict[str, str]) -> tuple[bytes, bytes]:
        plaintext_key = AESGCM.generate_key(bit_length=256)
        nonce = os.urandom(12)
        wrapped = nonce + self._master.encrypt(nonce, plaintext_key, repr(sorted(context.items())).encode())
        return plaintext_key, wrapped

    def decrypt(self, wrapped: bytes, context: dict[str, str]) -> bytes:
        nonce, body = wrapped[:12], wrapped[12:]
        return self._master.decrypt(nonce, body, repr(sorted(context.items())).encode())


kms = LocalKms()
doc = os.urandom(5_000_000)
ctx = {"tenant": "acme"}

key, wrapped = kms.generate_data_key(ctx)
nonce = os.urandom(12)
blob = nonce + AESGCM(key).encrypt(nonce, doc, b"acme")
del key
print(f"document bytes={len(doc)} ciphertext bytes={len(blob)} wrapped key bytes={len(wrapped)}")

key2 = kms.decrypt(wrapped, ctx)
assert AESGCM(key2).decrypt(blob[:12], blob[12:], b"acme") == doc
print("decrypt with tenant=acme: ok")

try:
    kms.decrypt(wrapped, {"tenant": "globex"})
except InvalidTag:
    print("decrypt with tenant=globex: rejected (InvalidTag)")`,
        },
        {
          type: 'code',
          lang: 'bash',
          caption: 'Real output (Python 3.12, cryptography installed in a virtualenv).',
          source: r`python3 -m venv .venv && .venv/bin/pip install -q cryptography
.venv/bin/python envelope.py
# document bytes=5000000 ciphertext bytes=5000028 wrapped key bytes=60
# decrypt with tenant=acme: ok
# decrypt with tenant=globex: rejected (InvalidTag)`,
        },
        {
          type: 'p',
          text: "Access control in KMS surprises people. For a customer managed key the **key policy** is the root of authorization: an IAM policy that allows `kms:Decrypt` does nothing unless the key policy permits the principal directly or delegates to IAM for the account. A denied Decrypt with a correct IAM policy is almost always the key policy. Operationally, enable automatic rotation, keep the key policy narrow, and watch for throttling if a hot path calls KMS per object; for S3, SSE-KMS with bucket keys cuts the number of calls.",
        },
      ],
    },
    {
      id: 'etcd-audit',
      title: 'Cluster data and evidence: etcd encryption and Kubernetes audit logs',
      blocks: [
        {
          type: 'p',
          text: "A Kubernetes Secret is base64, which is an encoding, not protection. By default the API server writes it to etcd in plaintext, so anyone who reads an etcd disk, a snapshot or a backup reads every secret. **Encryption at rest** is configured on the API server with an `EncryptionConfiguration` file. Per the Kubernetes documentation, providers are tried in list order, the first provider encrypts all new writes, and any listed provider can decrypt what it wrote. The providers are `identity` (no encryption), `aescbc`, `secretbox`, `aesgcm` and `kms` (v2), which keeps the key outside the cluster and is the one to use in production; the docs recommend secretbox over aescbc for local keys and caution against aesgcm because of nonce rotation. Two traps: data written before you turned encryption on stays plaintext until each object is rewritten, and the API server still decrypts for anyone RBAC lets read secrets, so encryption at rest protects the disk, not the API.",
        },
        {
          type: 'code',
          lang: 'yaml',
          caption: 'EncryptionConfiguration with a KMS v2 provider first (writes), then identity so existing plaintext Secrets stay readable until they are rewritten. The endpoint is the KMS plugin socket and its name is a placeholder. Not run here (needs a control plane you operate).',
          source: r`apiVersion: apiserver.config.k8s.io/v1
kind: EncryptionConfiguration
resources:
  - resources: ["secrets"]
    providers:
      - kms:
          apiVersion: v2
          name: aws-kms
          endpoint: unix:///var/run/kmsplugin/socket.sock
          timeout: 3s
      - identity: {}`,
        },
        {
          type: 'code',
          lang: 'bash',
          caption: 'Rewrite existing Secrets so they pass through the new provider, then verify at the source: read the raw value from etcd and look for the provider prefix instead of readable text. Not run here (needs a cluster and etcd access). Restrict who can run the first command; it touches every Secret.',
          source: r`kubectl get secrets --all-namespaces -o json | kubectl replace -f -

ETCDCTL_API=3 etcdctl --cacert=/etc/kubernetes/pki/etcd/ca.crt \
  --cert=/etc/kubernetes/pki/etcd/server.crt --key=/etc/kubernetes/pki/etcd/server.key \
  get /registry/secrets/default/db-password | hexdump -C | head
# you should see something like: 6b 38 73 3a 65 6e 63 3a 6b 6d 73 ...   "k8s:enc:kms:v2:aws-kms:..."
# readable secret text here means the object is still plaintext`,
        },
        {
          type: 'p',
          text: "**Audit logging** is the evidence you will want after an incident, and it has to exist before the incident. The API server records each request at a level you choose per rule: `None`, `Metadata` (who, what, when, no bodies), `Request` (adds the request body) and `RequestResponse` (adds the response). Per the Kubernetes documentation, rules are checked in order and the first match decides the level, and with no `--audit-policy-file` nothing is logged. So specific rules go first and a catch-all goes last. Log Secrets at `Metadata` only, because `Request` and `RequestResponse` would write the secret values into the log. Log `pods/exec` and `pods/portforward` at `Request`, since who ran a shell in which pod is the first question in a pod incident. On managed Kubernetes you enable the provider's control plane logging; on self-managed clusters you pass the flags, and you ship the logs somewhere admins cannot rewrite them.",
        },
        {
          type: 'code',
          lang: 'yaml',
          caption: 'An audit policy in first-match-wins order. Secrets stay at Metadata, exec and port-forward are recorded with request detail, noisy read-only system traffic is dropped, and everything else is Metadata. Pass it with --audit-policy-file on the kube-apiserver. Not run here.',
          source: r`apiVersion: audit.k8s.io/v1
kind: Policy
omitStages: ["RequestReceived"]
rules:
  - level: Metadata
    resources:
      - group: ""
        resources: ["secrets", "configmaps", "serviceaccounts/token"]
  - level: Request
    resources:
      - group: ""
        resources: ["pods/exec", "pods/portforward", "pods/attach"]
  - level: RequestResponse
    resources:
      - group: "rbac.authorization.k8s.io"
        resources: ["roles", "rolebindings", "clusterroles", "clusterrolebindings"]
  - level: None
    users: ["system:kube-proxy"]
    verbs: ["watch"]
  - level: Metadata`,
        },
      ],
    },
    {
      id: 'cloud-detection-response',
      title: 'Cloud posture, CloudTrail, and isolating a compromised workload',
      blocks: [
        {
          type: 'p',
          text: "Three AWS services answer different questions, and the mistake is to enable them and never read them. **AWS Config** records resource configuration and evaluates rules against it: is this bucket encrypted, does this security group allow 0.0.0.0/0 on SSH. That is posture. **GuardDuty** is threat detection: it analyses CloudTrail events, VPC flow logs and DNS logs (and optionally EKS audit logs) for behaviour such as credential exfiltration, crypto-mining DNS lookups or calls from known-bad addresses, with finding types out of the box. **Security Hub** aggregates findings from those and others in one schema, the AWS Security Finding Format (ASFF), and runs benchmark checks. For thirty accounts, delegate an administrator account per service under AWS Organizations, auto-enable for existing and new member accounts in every region, and route findings through EventBridge to a ticket or pager at a severity threshold. I would measure open high-severity findings, their median age and the percentage of accounts and regions covered, because enablement is not coverage.",
        },
        {
          type: 'p',
          text: "**CloudTrail** records API calls and is the audit trail for everything above. A trail is only evidence if an attacker with admin on the account cannot quietly edit it, so deliver it to an S3 bucket in a separate log-archive account with log file validation on, and use a Service Control Policy to deny `cloudtrail:StopLogging`, `DeleteTrail` and `UpdateTrail` to everyone but a break-glass role. Then alert on the handful of calls that mean someone is covering tracks or widening access.",
        },
        {
          type: 'code',
          lang: 'json',
          caption: 'An EventBridge event pattern that matches the CloudTrail calls worth paging on: stopping or deleting a trail, turning off GuardDuty, deleting a Config recorder, and disabling or scheduling deletion of a KMS key. Not run here (needs an AWS account); validate the JSON with python3 -m json.tool before using it.',
          source: r`{
  "source": ["aws.cloudtrail", "aws.guardduty", "aws.config", "aws.kms"],
  "detail-type": ["AWS API Call via CloudTrail"],
  "detail": {
    "eventName": [
      "StopLogging", "DeleteTrail", "UpdateTrail",
      "DeleteDetector", "StopMonitoringMembers",
      "StopConfigurationRecorder", "DeleteConfigurationRecorder",
      "DisableKey", "ScheduleKeyDeletion"
    ]
  }
}`,
        },
        {
          type: 'p',
          text: "When something does get through, the first hour is about **isolating without destroying evidence**. Deleting the pod throws away the process tree, memory and files you need, and the controller just recreates it. Instead, change the pod's labels so its Deployment stops managing it (and starts a clean replacement), apply a deny-all NetworkPolicy keyed on a quarantine label, snapshot the node's disk if you can, and revoke what the pod's identity held: delete or rotate the credentials it could reach, and attach a deny-all policy to its IAM role. Then work out how it got in before you rebuild from a clean image. This is the sequence for a cryptomining finding as well: the miner is the symptom, so map the GuardDuty finding to a pod, scope the identity, isolate, then hunt the entry point (a vulnerable endpoint, a leaked token, a poisoned image).",
        },
        {
          type: 'code',
          lang: 'bash',
          caption: 'A scripted first response, ready before you need it. The label swap detaches the pod from its ReplicaSet and attaches it to the quarantine policy; the policy denies all traffic for pods with that label. Not run here (needs a cluster); rehearse it on a test namespace first.',
          source: r`# 1. quarantine: detach from the controller and cut the network (pod stays running)
kubectl -n shop label pod web-6d9c7b-x2k4p app- quarantine=true --overwrite

# 2. capture state before anything changes
kubectl -n shop get pod web-6d9c7b-x2k4p -o yaml > evidence/pod.yaml
kubectl -n shop logs web-6d9c7b-x2k4p --all-containers > evidence/pod.log

# 3. who ran exec in this pod (needs the audit log from the previous section)
jq 'select(.objectRef.subresource == "exec" and .objectRef.name == "web-6d9c7b-x2k4p")
    | {user: .user.username, time: .requestReceivedTimestamp}' audit.log`,
        },
        {
          type: 'code',
          lang: 'yaml',
          caption: 'The pre-built quarantine policy from the first step. It selects any pod labelled quarantine=true and, with both policy types and no rules, denies all ingress and egress. Apply it once per namespace in advance so the label change is the only action during an incident.',
          source: r`apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: quarantine
  namespace: shop
spec:
  podSelector:
    matchLabels: {quarantine: "true"}
  policyTypes: [Ingress, Egress]`,
        },
        {
          type: 'callout',
          tone: 'practice',
          title: 'Practice: AWS lets you enforce the metadata settings with account defaults and SCPs',
          text: "The EC2 documentation on instance metadata options describes three levels of control. Account-level defaults per region set the IMDS version and hop limit for new instances. An AMI can be registered with IMDSv2 support. And IAM condition keys in an IAM policy or an SCP can refuse to launch instances unless IMDSv2 is required, or limit the allowed hop count, or turn off metadata access. The same page warns that enforcing IMDSv2 breaks anything still using IMDSv1, so measure first with a report of which instances and agents still call v1, then enforce.",
        },
      ],
    },
    {
      id: 'lab-1-harden-container',
      title: 'Lab 1: Harden a container and debug what the hardening breaks',
      blocks: [
        { type: 'callout', tone: 'practice', title: 'Lab 1 logistics', text: "Time: 25 minutes. Prerequisites: Docker on a Linux kernel with AppArmor (Docker Desktop's VM, Colima with Ubuntu, or a Linux host). Everything runs in throwaway containers; nothing touches a cluster. The AppArmor step needs shell access to the VM that runs the Docker daemon." },
        { type: 'p', text: "Goal: take an nginx container from the defaults to the restricted-profile settings, watch it fail for a real reason, and fix it by reading the error. You will see the kernel state change at each step." },
        { type: 'list', ordered: true, items: [
          "Create a working directory and the nginx config that listens on an unprivileged port.",
          "Run nginx hardened with every flag at once and read the failure.",
          "Fix the first failure, then the second, until the container serves a request.",
          "Confirm the kernel state: uid, empty capability set, no_new_privs, seccomp filter.",
          "Load the AppArmor profile and prove a root process cannot write under /tmp.",
        ] },
        {
          type: 'code', lang: 'bash',
          caption: 'Steps 1 and 2. nginx writes cache files under /var/cache/nginx at start-up, and the root filesystem is now read-only. Real output (nginx:alpine, trimmed).',
          source: r`mkdir -p ~/rtlab && cd ~/rtlab
cat > nginx.conf <<'EOF'
server { listen 8080; location / { return 200 "ok\n"; } }
EOF

docker run --rm --name web --user 10001:10001 --read-only --cap-drop ALL \
  --security-opt no-new-privileges nginx:alpine 2>&1 | tail -2
# 2026/12/22 21:03:31 [emerg] 1#1: mkdir() "/var/cache/nginx/client_temp" failed (30: Read-only file system)
# nginx: [emerg] mkdir() "/var/cache/nginx/client_temp" failed (30: Read-only file system)`,
        },
        {
          type: 'p', text: "Cause: error 30 is a read-only filesystem, which is the intended effect of `--read-only`. Fix: give nginx writable tmpfs mounts for the paths it writes. Add them and try again. The next failure is different and is the part people get stuck on." },
        {
          type: 'code', lang: 'bash',
          caption: 'Step 3, first attempt: tmpfs mounts are owned by root, and the process is uid 10001, so the error changes from error 30 to error 13 (permission denied). Real output.',
          source: r`docker run --name web --user 10001:10001 --read-only --cap-drop ALL --security-opt no-new-privileges \
  --tmpfs /var/cache/nginx --tmpfs /var/run --tmpfs /tmp \
  -v $PWD/nginx.conf:/etc/nginx/conf.d/default.conf:ro nginx:alpine 2>&1 | tail -2
# 2026/12/22 21:03:49 [emerg] 1#1: mkdir() "/var/cache/nginx/client_temp" failed (13: Permission denied)
docker rm -f web`,
        },
        {
          type: 'code', lang: 'bash',
          caption: 'Step 3, the fix: give the tmpfs mounts to the container user. This is what fsGroup or an initContainer does on Kubernetes. Real output: the request succeeds and the container stays up.',
          source: r`docker run -d --name web --user 10001:10001 --read-only --cap-drop ALL --security-opt no-new-privileges \
  --tmpfs /var/cache/nginx:uid=10001,gid=10001 --tmpfs /var/run:uid=10001,gid=10001 --tmpfs /tmp \
  -v $PWD/nginx.conf:/etc/nginx/conf.d/default.conf:ro nginx:alpine
sleep 2; docker exec web wget -qO- 127.0.0.1:8080
# ok
docker ps --format '{{.Names}} {{.Status}}' | grep web
# web Up 2 seconds
docker exec web sh -c 'id; grep -E "CapEff|NoNewPrivs|Seccomp:" /proc/self/status'
# uid=10001 gid=10001 groups=10001
# CapEff:	0000000000000000
# NoNewPrivs:	1
# Seccomp:	2
docker rm -f web`,
        },
        {
          type: 'code', lang: 'bash',
          caption: 'Step 5: load the profile from the AppArmor section into the Docker VM and test it. Real output. Replace "colima ssh -p rtsec --" with however you reach a shell on the daemon host (on a Linux host, just run sudo apparmor_parser directly).',
          source: r`cat lab-readonly-etc | colima ssh -p rtsec -- sudo apparmor_parser -r -W
docker run --rm --security-opt apparmor=lab-no-write-tmp alpine \
  sh -c 'cat /proc/self/attr/current; echo hi > /tmp/a || echo tmp-blocked; echo hi > /root/a && echo root-write-ok'
# lab-no-write-tmp (enforce)
# sh: line 0: can't create /tmp/a: Permission denied
# tmp-blocked
# root-write-ok`,
        },
        { type: 'callout', tone: 'warning', title: 'Break it on purpose: a seccomp profile that blocks a real syscall', text: "Run the mkdir deny profile from the seccomp section against nginx with docker run --security-opt seccomp=deny-mkdir.json and the same flags. nginx creates temp directories at start-up, so it fails with an Operation not permitted error that mentions no permission you set. Symptom: a start-up crash with EPERM. Cause: the filter. Confirm by rerunning with seccomp=unconfined (it starts), then strace to find the call, then fix the profile. Expected: you learn that a seccomp denial looks like a permissions bug and that the unconfined comparison is the first test." },
        {
          type: 'code', lang: 'bash',
          caption: 'Cleanup. Removes the containers and unloads nothing from the kernel; the AppArmor profile stays loaded until reboot or apparmor_parser -R.',
          source: r`docker rm -f web victim 2>/dev/null
rm -f nginx.conf deny-mkdir.json lab-readonly-etc`,
        },
      ],
    },
    {
      id: 'lab-2-policy-tests',
      title: 'Lab 2: Test admission and CI policy offline with OPA and Kyverno',
      blocks: [
        { type: 'callout', tone: 'practice', title: 'Lab 2 logistics', text: "Time: 30 minutes. Prerequisites: the opa CLI (brew install opa, version 1.x) and the kyverno CLI (brew install kyverno, 1.12 used here). No cluster, no Docker. Conftest, Checkov and the Gatekeeper and ValidatingAdmissionPolicy pieces are not run in this lab; the Rego and Kyverno logic is." },
        { type: 'p', text: "Goal: write the policy from the earlier sections to disk, prove it passes on a good manifest and fails on a bad one, and then see a test catch a regression you introduce." },
        { type: 'list', ordered: true, items: [
          "Create the policy directory and save policy/workload.rego and policy/workload_test.rego from the policy-in-CI section.",
          "Run opa check, opa test and opa eval against the bad Deployment below.",
          "Save the Kyverno policy from the admission section as kyverno/restrict-pods.yaml, plus the two pods below.",
          "Run kyverno apply on the good and the bad pod and read the exit code.",
          "Write a kyverno-test.yaml that pins the expected results and run kyverno test.",
          "Break the Rego on purpose and watch the suite catch it.",
        ] },
        {
          type: 'code', lang: 'yaml',
          caption: 'The three input manifests for the lab. bad-deploy.yaml is for OPA; good-pod.yaml and bad-pod.yaml are for Kyverno. Save them under manifests/ and kyverno/.',
          source: r`# manifests/bad-deploy.yaml
apiVersion: apps/v1
kind: Deployment
metadata: {name: web}
spec:
  replicas: 1
  selector: {matchLabels: {app: web}}
  template:
    metadata: {labels: {app: web}}
    spec:
      containers:
        - name: web
          image: nginx:latest
          securityContext: {privileged: true}
---
# kyverno/good-pod.yaml
apiVersion: v1
kind: Pod
metadata: {name: api, namespace: shop}
spec:
  containers:
    - name: api
      image: registry.example.com/api:2.3.0
      securityContext: {runAsNonRoot: true, allowPrivilegeEscalation: false, capabilities: {drop: [ALL]}}
---
# kyverno/bad-pod.yaml
apiVersion: v1
kind: Pod
metadata: {name: miner, namespace: shop}
spec:
  containers:
    - name: miner
      image: docker.io/xmrig/xmrig:latest
      securityContext: {privileged: true}`,
        },
        {
          type: 'code', lang: 'bash',
          caption: 'Steps 2 and 4. Real output. Split the multi-document file above into three files first. opa test passes 7 of 7; Kyverno reports failures for the bad pod and exits non-zero.',
          source: r`opa check --strict policy/ && opa test policy/ | tail -1
# PASS: 7/7
opa eval --format pretty -i manifests/bad-deploy.yaml -d policy/workload.rego 'data.main.deny'
# [
#   "container web: capabilities.drop must contain ALL",
#   "container web: image \"nginx:latest\" must use a version tag or digest, not latest",
#   "container web: privileged is not allowed",
#   "container web: runAsNonRoot must be true on the pod or the container"
# ]

cd kyverno
kyverno apply restrict-pods.yaml --resource good-pod.yaml --resource bad-pod.yaml
# Applying 9 policy rule(s) to 2 resource(s)...
# pass: 3, fail: 3, warn: 0, error: 0, skip: 0
kyverno apply restrict-pods.yaml --resource bad-pod.yaml > /dev/null || echo blocked-in-ci
# blocked-in-ci`,
        },
        {
          type: 'code', lang: 'yaml',
          caption: 'Step 5: kyverno-test.yaml pins the expected outcome per rule and resource. A test passes when the actual result equals the expected one, so a "fail" expectation for the miner pod is a passing test.',
          source: r`apiVersion: cli.kyverno.io/v1alpha1
kind: Test
metadata:
  name: restrict-pods
policies:
  - restrict-pods.yaml
resources:
  - good-pod.yaml
  - bad-pod.yaml
results:
  - {policy: restrict-pods, rule: approved-registry, kind: Pod, resources: [api], result: pass}
  - {policy: restrict-pods, rule: approved-registry, kind: Pod, resources: [miner], result: fail}
  - {policy: restrict-pods, rule: no-privileged, kind: Pod, resources: [miner], result: fail}
  - {policy: restrict-pods, rule: require-run-as-non-root, kind: Pod, resources: [api], result: pass}`,
        },
        {
          type: 'code', lang: 'text',
          caption: 'Real output of kyverno test . (table borders and colour codes removed).',
          source: r`  Applying 1 policy to 2 resources ...
  Checking results ...
 1  restrict-pods  approved-registry        Pod/api    Pass  Ok
 2  restrict-pods  approved-registry        Pod/miner  Pass  Ok
 3  restrict-pods  no-privileged            Pod/miner  Pass  Ok
 4  restrict-pods  require-run-as-non-root  Pod/api    Pass  Ok
Test Summary: 4 tests passed and 0 tests failed`,
        },
        { type: 'callout', tone: 'warning', title: 'Break it on purpose: delete the registry-port guard', text: "In policy/workload.rego delete the line not contains(parts[count(parts) - 1], \"/\") from the second has_pinned_tag rule and rerun opa test. Symptom: one failure, test_registry_port_is_not_a_tag, 6 of 7 pass. Cause: localhost:5000/api splits into [localhost, 5000/api], the last part is not latest, so an untagged image looks pinned. Fix: restore the line. Real run: FAIL 1/7, PASS 6/7. Lesson: a policy without a test for its edge cases ships the bug." },
        {
          type: 'code', lang: 'bash',
          caption: 'Cleanup. Nothing was installed in a cluster, so deleting the directory is all that is needed.',
          source: r`cd ~ && rm -r rtlab/policy rtlab/manifests rtlab/kyverno`,
        },
      ],
    },
    {
      id: 'lab-3-falco',
      title: 'Lab 3: Catch a shell and a token read with Falco',
      blocks: [
        { type: 'callout', tone: 'practice', title: 'Lab 3 logistics', text: "Time: 20 minutes. Prerequisites: Docker on a recent Linux kernel (6.8 in the VM used here) so the modern eBPF probe can load. Falco needs a privileged container on the Docker host. Run it only on a machine you own; it reads syscalls for the whole VM." },
        { type: 'p', text: "Goal: run Falco against a victim container, trigger two behaviours, read the alerts, then make a rule silently fail and find out why." },
        { type: 'list', ordered: true, items: [
          "Save the two rules from the Falco section as falco-rules/lab.yaml.",
          "Start Falco with the rules mounted and JSON output.",
          "Start the victim container and exec into it with and without a terminal.",
          "Read the Falco logs and decode the JSON alerts.",
          "Restart Falco without rule_matching=all and observe the missing alert.",
        ] },
        {
          type: 'code', lang: 'bash',
          caption: 'Steps 2 and 3. Falco 0.45.2 on the lab VM. The startup log prints the rule files it loaded and any warnings; look for "schema validation: ok" next to lab.yaml.',
          source: r`docker run -d --name falco-lab --privileged \
  -v /var/run/docker.sock:/host/var/run/docker.sock -v /proc:/host/proc:ro -v /etc:/host/etc:ro \
  -v $HOME/rtlab/falco-rules:/etc/falco/rules.d:ro \
  falcosecurity/falco:latest falco -o json_output=true -o engine.kind=modern_ebpf -o rule_matching=all
sleep 12
docker logs falco-lab 2>&1 | grep -E "lab.yaml|LOAD_"
# 2026-12-22T21:00:00+0000:    /etc/falco/rules.d/lab.yaml | schema validation: ok

docker run -d --name victim alpine sleep 300
docker exec -t victim sh -c 'echo hello' > /dev/null
docker exec victim sh -c 'echo no-tty' > /dev/null
docker exec -t victim sh -c 'cat /var/run/secrets/kubernetes.io/serviceaccount/token' > /dev/null`,
        },
        {
          type: 'code', lang: 'bash',
          caption: 'Step 4. Real output (trimmed). Three alerts: the stock terminal-shell rule, the custom rule, and the token read. The exec without a terminal produced nothing, which is the point of the proc.tty condition.',
          source: r`sleep 3
docker logs falco-lab 2>&1 | grep '^{' | python3 -c "
import sys, json
for l in sys.stdin:
    d = json.loads(l); print(d['priority'], '|', d['rule'], '|', d['output'].split(': ', 1)[-1][:120])"
# Notice | Terminal shell in container | Notice A shell was spawned in a container with an attached terminal | evt_type=execve user=root ...
# Warning | Lab shell with tty in container | Warning Interactive shell in container (user=root container=victim image=alpine cmd=sh -c echo hello tty=34816)
# Notice | Lab read of service account token path | Notice Service account token read (container=victim file=/var/run/secrets/kubernetes.io/serviceaccount/token proc=cat ...`,
        },
        { type: 'callout', tone: 'warning', title: 'Debug this: a rule that never fires', text: "Remove -o rule_matching=all from the docker run command, recreate falco-lab and repeat the terminal exec. Symptom: only the stock Terminal shell in container alert appears; Lab shell with tty in container is missing, with no error. Cause: the default rule_matching is first, and the stock rule matched the event first. Fix: set rule_matching=all, or narrow or disable the overlapping stock rule. Real run: with first matching, only the stock alert appeared." },
        {
          type: 'code', lang: 'bash',
          caption: 'Cleanup. Removes both containers; Falco leaves nothing on the host.',
          source: r`docker rm -f falco-lab victim`,
        },
      ],
    },
    {
      id: 'field-troubleshooting',
      title: 'Field troubleshooting: four failures and how to read them',
      blocks: [
        { type: 'p', text: "Runtime security failures share a pattern: something is denied, and the denial leaves little or no trace in the application log. The first three commands are almost always the same family: look at the kernel state of the process, compare against a relaxed run, and read the policy or audit record." },
        { type: 'callout', tone: 'example', title: 'Scenario 1: the hardened pod crash-loops with Read-only file system or Permission denied', text: "Symptom: after enabling the restricted profile, the pod restarts and kubectl logs shows mkdir() failed (30: Read-only file system) or (13: Permission denied). First three commands: kubectl logs --previous, kubectl get pod -o yaml to read securityContext, then reproduce with docker run using the same flags. Reading: error 30 means the path needs a writable volume; error 13 on a freshly mounted emptyDir means ownership, so set fsGroup or the volume mode. Root cause: readOnlyRootFilesystem plus a non-root user and writable paths the image assumed. Fix: emptyDir for each written path with fsGroup matching the user. Prevention: run the hardened flags in CI against the image before release (Lab 1)." },
        { type: 'callout', tone: 'example', title: 'Scenario 2: operation not permitted that is not file permissions', text: "Symptom: a service starts fine in dev and fails in the hardened namespace with Operation not permitted on a call that has nothing to do with files. First three commands: grep -E 'CapEff|Seccomp|NoNewPrivs' /proc/1/status in the container, rerun in a throwaway environment with seccomp=unconfined, then strace -f to find the call returning EPERM. Reading: a non-zero CapEff mismatch points at capabilities; success under unconfined points at seccomp. Root cause: a dropped capability or a syscall missing from a custom profile. Fix: add back the one capability by name, or add the call to the profile. Prevention: record the syscalls during a full integration run and regenerate the profile when the runtime or libc changes." },
        { type: 'callout', tone: 'example', title: 'Scenario 3: the policy is live but nothing is blocked', text: "Symptom: a privileged pod was admitted although a Kyverno policy forbids it. First three commands: kubectl get clusterpolicy -o yaml and read validationFailureAction, kubectl get policyreport -A to see whether the violation was recorded, kubectl get validatingwebhookconfigurations to check failurePolicy and namespace exclusions. Reading: Audit with a recorded report means the policy works but is not enforcing; a missing report means the pod's namespace is excluded or the webhook never fired. Root cause: policy left in Audit after the trial, or a ValidatingAdmissionPolicy created without a binding that has Deny. Fix: switch to Enforce (or per-rule failureAction on newer Kyverno) and add the binding. Prevention: a CI test with kyverno test that expects fail results, and a dashboard of policies older than 30 days still in Audit." },
        { type: 'callout', tone: 'example', title: 'Scenario 4: a custom Falco rule never alerts', text: "Symptom: the rule loads without errors and the behaviour happens, but no alert. First three commands: docker logs on Falco for LOAD_ warnings, falco -L or the rules listing to confirm the rule is loaded and enabled, then trigger the event while tailing the JSON output. Reading: a stock alert for the same event with no custom alert means the default first-match mode is shadowing your rule; a LOAD_DEPRECATED_ITEM warning on evt.dir means the condition should drop it. Root cause: rule_matching is first. Fix: rule_matching=all, or override the stock rule. Prevention: add a CI step that replays the trigger against a Falco container and asserts the expected rule name appears, as in Lab 3." },
        { type: 'callout', tone: 'note', title: 'AppArmor denials can be silent', text: "A plain deny rule in an AppArmor profile blocked the write in the lab and logged nothing to the kernel audit log, while the same rule with audit deny produced a DENIED record with the profile, operation and path. When a confined process gets Permission denied and no log explains it, check aa-status for the profile name from /proc/self/attr/current and temporarily add audit to the suspect rules." },
      ],
    },
  ],
  sources: [
    { title: 'Kubernetes: Pod Security Standards', url: 'https://kubernetes.io/docs/concepts/security/pod-security-standards/', note: 'Opened; restricted profile requirements (seccomp, drop ALL, runAsNonRoot, volume list) as summarised by the fetch tool, first 100,000 characters only.' },
    { title: 'Docker: seccomp security profiles', url: 'https://docs.docker.com/engine/security/seccomp/', note: 'Opened; default profile is an allow list with defaultAction SCMP_ACT_ERRNO, custom profile via --security-opt, advice not to change the default.' },
    { title: 'capabilities(7) man page', url: 'https://man7.org/linux/man-pages/man7/capabilities.7.html', note: 'Opened; the five capability sets, CAP_SYS_ADMIN overload, NET_RAW and NET_BIND_SERVICE.' },
    { title: 'Kubernetes: ValidatingAdmissionPolicy', url: 'https://kubernetes.io/docs/reference/access-authn-authz/validating-admission-policy/', note: 'Opened; stable since v1.30, bindings required, validationActions Deny, Warn, Audit.' },
    { title: 'Falco: rule basic elements', url: 'https://falco.org/docs/concepts/rules/basic-elements/', note: 'Opened; rule fields, macros, lists and priority ordering. rule_matching and evt.dir behaviour come from the lab run and the Falco 0.45.2 container config.' },
    { title: 'Kubernetes: encrypting Secret data at rest', url: 'https://kubernetes.io/docs/tasks/administer-cluster/encrypt-data/', note: 'Opened; providers, first provider writes, etcd verification, rewriting Secrets. First 100,000 characters only.' },
    { title: 'Kubernetes: auditing', url: 'https://kubernetes.io/docs/tasks/debug/debug-cluster/audit/', note: 'Opened; audit levels, first-match rule order, --audit-policy-file behaviour.' },
    { title: 'AWS KMS API reference: Encrypt', url: 'https://docs.aws.amazon.com/kms/latest/APIReference/API_Encrypt.html', note: 'Opened; 4,096 byte limit for symmetric keys, encryption context behaviour and CloudTrail visibility.' },
    { title: 'AWS EC2: configure instance metadata options', url: 'https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/configuring-instance-metadata-options.html', note: 'Opened; IMDSv2 tokens, hop limit 1 to 64, account, AMI and IAM or SCP controls.' },
    { title: 'Open Policy Agent: policy language', url: 'https://www.openpolicyagent.org/docs/policy-language', note: 'Opened; Rego use cases. The v1 syntax claims come from running opa 1.23.3 locally.' },
  ],
}
