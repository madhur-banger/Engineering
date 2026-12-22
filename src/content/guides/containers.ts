import type { Guide } from '../guide-schema'

const r = String.raw

export const guide: Guide = {
  slug: 'containers',
  intro:
    "This guide explains what a container really is and how to build, run and ship one properly, and it pairs every idea with a command you can run on a laptop with Docker. You will learn how image layers and whiteouts work, how the build cache decides what to rebuild, how multi-stage builds and base images trade size against compatibility, why a container takes ten seconds to stop and exits 137, how to keep secrets out of images, how to run as non-root with a read-only filesystem and no capabilities, what containerd and runc do between docker run and your process, how networking, volumes and health checks behave, and how registries, tags, digests, scanners, CI caches and multi-architecture images fit together. Four labs make you inspect layers, shrink an image, harden a runtime, hit a memory limit and publish to your own registry, and a troubleshooting section walks through five real failure patterns. It does not cover Kubernetes orchestration, Windows containers, or image signing; the last section says where to go next.",
  readingMinutes: 90,
  sections: [
  {
    id: 'what-a-container-is',
    title: 'What a container is: a process with a private view',
    blocks: [
      { type: 'p', text: "A container is not a small virtual machine. There is no second kernel, no hypervisor and no boot sequence. A container is an ordinary Linux process (or a tree of them) that the kernel has been told to treat specially in two ways. **Namespaces** change what the process can see: its own process-id numbering, its own network interfaces, its own mount table, its own hostname. **Control groups (cgroups)** change how much it can use: memory, CPU time, number of processes. Add a restricted set of capabilities and a syscall filter (seccomp), and you have what Docker, containerd and Kubernetes call a container." },
      { type: 'p', text: "That definition removes most of the mystery. A container starts in milliseconds because starting a process is cheap. It shares the host kernel, so a kernel bug is everyone's bug, which is the whole story of container security trade-offs. Its files come from an **image**, a stack of read-only tarballs that the runtime assembles into a root filesystem. When the process exits, the container is over; whatever it wrote to its own writable layer disappears with it unless you mounted a volume." },
      { type: 'p', text: "On macOS and Windows, Docker Desktop runs a small Linux virtual machine and the containers are processes inside that VM. So `uname -r` in a container prints the VM's kernel, not your laptop's. Everything in this guide that touches the kernel (cgroups, namespaces, capabilities) is the VM's Linux kernel, and every lab runs in it. If you are on a Linux host, the same commands work natively." },
      {
        type: 'terms',
        items: [
          { term: 'Image', meaning: 'An immutable, content-addressed bundle: a manifest, a config (entrypoint, env, user) and an ordered list of filesystem layers. Built from a Dockerfile, stored in a registry.' },
          { term: 'Container', meaning: 'A running (or stopped) instance of an image: the image layers plus a thin writable layer, plus the namespaces and cgroup the runtime set up.' },
          { term: 'Layer', meaning: 'One filesystem diff, stored as a tar archive. A layer adds, changes or hides files relative to the layers beneath it.' },
          { term: 'Digest', meaning: 'The sha256 hash of a manifest or blob, written sha256:abc.... Unlike a tag, it cannot be re-pointed at different content.' },
          { term: 'Tag', meaning: 'A human-readable, mutable name for a manifest in a registry, for example python:3.12-slim. The registry can move it at any time.' },
          { term: 'OCI', meaning: 'The Open Container Initiative: the specifications for the image format, the runtime configuration and registry distribution, so that tools from different vendors interoperate.' },
          { term: 'runc', meaning: 'The reference low-level OCI runtime. It reads a config.json, creates the namespaces and cgroup, switches root and executes the process.' },
          { term: 'containerd', meaning: 'The daemon that pulls images, manages snapshots and supervises container lifecycles on behalf of Docker or the Kubernetes kubelet.' },
        ],
      },
      { type: 'p', text: "Here is the evidence, from a container's point of view. Run it and read the three outputs: the process tree it sees, the namespaces it belongs to, and the cgroup it was placed in." },
      { type: 'code', lang: 'bash', caption: "A throwaway Alpine container reporting its own view. Look at pid 1 (the sh we started), the list of namespace symlinks, and the cgroup path. Nothing here is stored; the kernel formats it on demand.", source: r`docker run --rm alpine:3.20 sh -c '
echo "--- processes"; ps -o pid,ppid,comm
echo "--- namespaces"; ls /proc/self/ns | tr "\n" " "; echo
echo "--- cgroup"; cat /proc/self/cgroup
echo "--- kernel"; uname -sr'` },
      { type: 'code', lang: 'text', caption: "Expected shape (not run; version numbers and inode ids will differ on your machine). The container sees only its own two processes, and the kernel line is the Docker Desktop VM's kernel, not your laptop's.", source: r`--- processes
PID   PPID  COMMAND
    1     0 sh
    7     1 ps
--- namespaces
cgroup ipc mnt net pid pid_for_children time time_for_children user uts
--- cgroup
0::/
--- kernel
Linux <VM kernel version>` },
      { type: 'callout', tone: 'practice', title: 'In practice: Kubernetes sees containers the same way', text: "The Kubernetes documentation on resource management says a container's CPU limit is enforced as a cgroup quota (throttling) and its memory limit as a cgroup limit that triggers an out-of-memory kill. Nothing Kubernetes-specific happens in the kernel: the kubelet asks the container runtime to create the same namespaces and cgroups you just looked at, so every kernel-level debugging skill you learn on one container transfers to a pod." },
    ],
  },
  {
    id: 'images-and-layers',
    title: 'Images and layers: content-addressed tarballs',
    blocks: [
      { type: 'p', text: "An image is three things: a **manifest** (a JSON list of pointers), a **config** (JSON describing entrypoint, environment, user and the layer hashes) and the **layers** themselves. Each layer is a tar archive, usually gzip- or zstd-compressed. The OCI image spec defines the layer media types: `application/vnd.oci.image.layer.v1.tar`, and its `+gzip` and `+zstd` variants. Everything is addressed by its sha256, so two images that share a base share the base's bytes on disk and on the wire. That sharing is why pulling the tenth service built on the same base image is fast." },
      { type: 'p', text: "Layers only add. A layer is a diff against the stack below it, and the diff language has no concept of removal except a marker. When a later instruction deletes a file that an earlier layer created, the OCI layer spec says the deletion is recorded as a **whiteout**: an empty regular file named `.wh.` plus the deleted file's name (and `.wh..wh..opq` hides a whole directory). Whiteouts apply only to lower layers. The original bytes remain in the earlier layer, still shipped, still pullable, still extractable by anyone with the image. This single fact explains three common problems: images that stay huge after you `rm` a download, secrets that leak even though a later step deleted them, and the advice to clean up in the same `RUN` that made the mess." },
      { type: 'p', text: "At run time the runtime does not unpack each layer into its own directory and copy files around. It mounts them with a union filesystem, overlayfs on Linux. The read-only layers become the lower directories, a fresh empty directory becomes the upper (writable) directory, and the kernel presents a merged view. Reading a file falls through to the lowest layer that has it. Writing a file that lives in a lower layer first copies the whole file up into the upper directory (copy-on-write), which is why modifying a big file in a container is slow once and fast after. Deleting a lower file creates a whiteout in the upper directory. When the container is removed, the upper directory is deleted." },
      { type: 'code', lang: 'text', caption: "How a container's filesystem is assembled. Lower layers are shared by every container from the image; only the upper directory is private. A delete in the upper layer is a whiteout, not an erase.", source: r`   container view (merged)      /app/main.py   /data/big.bin (hidden)
                                       ^               ^
   upper (writable, per container)  [edits]      .wh.big.bin   <- whiteout
   ----------------------------------------------------------------
   layer 3  COPY app/        (read-only, shared)  /app/main.py
   layer 2  RUN make big     (read-only, shared)  /data/big.bin  <- bytes still here
   layer 1  base distro      (read-only, shared)` },
      { type: 'p', text: "You can prove the whiteout claim in two minutes. Build an image that creates a 20 MB file in one step and deletes it in the next. The final filesystem has no such file, yet the image is at least 20 MB larger than its base, and `docker history` shows the cost sitting in the first of the two steps." },
      { type: 'code', lang: 'dockerfile', caption: "Dockerfile.whiteout: the file is created in one RUN and removed in the next. The second layer is tiny, but the first still carries 20 MB.", source: r`FROM alpine:3.20
RUN head -c 20000000 /dev/zero > /big.bin
RUN rm /big.bin` },
      { type: 'code', lang: 'bash', caption: "Build it, list the layers with their sizes, then compare with the same work done in a single RUN. Read the SIZE column: the rm step is near zero, and the file-creating step is about 20 MB.", source: r`docker build -f Dockerfile.whiteout -t whiteout .
docker history whiteout
printf 'FROM alpine:3.20\nRUN head -c 20000000 /dev/zero > /big.bin && rm /big.bin\n' > Dockerfile.oneshot
docker build -f Dockerfile.oneshot -t oneshot .
docker images --format '{{.Repository}} {{.Size}}' | grep -E 'whiteout|oneshot|alpine'` },
      { type: 'code', lang: 'text', caption: "Expected shape (not run; sizes are rounded and the exact figures depend on the Alpine build). whiteout is about 20 MB bigger than oneshot, and oneshot is roughly the size of alpine itself.", source: r`IMAGE          CREATED BY                              SIZE
<id>           RUN /bin/sh -c rm /big.bin              ~0B
<id>           RUN /bin/sh -c head -c 20000000 ...     ~20MB
<id>           (alpine base layers)                    a few MB

whiteout  ~25MB     oneshot  ~8MB     alpine  ~8MB` },
      { type: 'p', text: "To look inside, `docker save whiteout -o whiteout.tar` writes the image as a tar and `tar -tf whiteout.tar` lists it. Depending on the image store your Docker uses (the containerd image store is the default in Docker Desktop and in Docker Engine 29.0 and later, per the Docker multi-platform docs) you will see either a `manifest.json` plus layer tars, or an OCI layout with `index.json` and `blobs/sha256/`. Either way, extract the layer that holds the file and the 20 MB of zeros is right there." },
      { type: 'callout', tone: 'example', title: 'Worked example: what the whiteout costs', text: "A team downloads a 500 MB archive in one RUN, unpacks 450 MB in the next and deletes the archive in a third. Layer sizes: 500 + 450 + near zero = about 950 MB in the registry and on every node that pulls it, even though the running filesystem holds only 450 MB. Doing download, unpack and delete in one RUN stores 450 MB. A multi-stage build that copies only the unpacked result stores 450 MB too, and also keeps the download tooling out. The saving is 500 MB per node pull. With 40 nodes pulling on every deploy that is 20 GB of network transfer avoided per rollout (500 MB times 40)." },
    ],
  },
  {
    id: 'build-cache',
    title: 'The build cache: order instructions by how often they change',
    blocks: [
      { type: 'p', text: "BuildKit, the builder behind `docker build`, runs the Dockerfile top to bottom and, for each instruction, asks whether it already has a result for the same instruction applied to the same parent. For `RUN` the key is the command text and the parent layer. For `COPY` and `ADD` the key also includes a checksum of the files being copied. If the key matches, it prints `CACHED` and skips the work. The moment one step misses, every step after it must be rebuilt, because their parent changed. So the rule is simple and absolute: put what changes rarely first, what changes often last." },
      { type: 'p', text: "The classic mistake is `COPY . .` followed by `pip install`. Any edited file anywhere in the repo changes the checksum of the copy, which invalidates the install layer after it, so a one-line fix redownloads every dependency. The fix is to copy only the dependency manifest, install, then copy the source. A code-only change then reuses the expensive install layer and the build takes seconds." },
      { type: 'p', text: "Two cache hazards run the other way. A cached `RUN apt-get update && apt-get install -y curl` stays cached until its text changes, so it can hold unpatched packages for months; the Docker best-practices guide warns that a standalone `apt-get update` in its own layer leaves a stale cache. Combine update and install in one RUN, and schedule a rebuild with `docker build --pull --no-cache` so security fixes land. Second, a step that downloads from a mutable URL is cached by its command text, not by what the URL returns today. Pin versions and verify a checksum." },
      { type: 'code', lang: 'dockerfile', caption: "The slow ordering. Anything edited under the build context re-runs pip install.", source: r`FROM python:3.12-slim
WORKDIR /app
COPY . .
RUN pip install -r requirements.txt
CMD ["python", "-m", "http.server", "8000"]` },
      { type: 'code', lang: 'dockerfile', caption: "The fast ordering. requirements.txt changes rarely, the source changes constantly, so the install layer is reused on most builds.", source: r`FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt
COPY . .
CMD ["python", "-m", "http.server", "8000"]` },
      { type: 'code', lang: 'bash', caption: "Measure it instead of believing it. Build, touch a source file, build again with plain progress output, and read which steps say CACHED. Try it with each Dockerfile (save them as Dockerfile.slow and Dockerfile.fast).", source: r`mkdir -p ~/ctrlab/cache && cd ~/ctrlab/cache
echo "requests" > requirements.txt && echo "print('v1')" > app.py
docker build -f Dockerfile.fast -t cache-fast . > /dev/null
echo "print('v2')" > app.py
docker build --progress=plain -f Dockerfile.fast -t cache-fast . 2>&1 | grep -E "CACHED|^#[0-9]+ \[|DONE"` },
      { type: 'code', lang: 'text', caption: "Expected shape (not run). With Dockerfile.fast the pip install step reports CACHED and only COPY . . reruns. With Dockerfile.slow, the same edit makes the pip install step run again and print its download lines.", source: r`#5 [2/5] WORKDIR /app                       CACHED
#6 [3/5] COPY requirements.txt .             CACHED
#7 [4/5] RUN pip install -r requirements.txt CACHED
#8 [5/5] COPY . .                            DONE 0.1s` },
      { type: 'callout', tone: 'practice', title: 'In practice: what the Docker docs recommend', text: "The Docker build best-practices guide recommends multi-stage builds, combining apt-get update and install in one RUN, and a .dockerignore file to keep the context small. It does not publish cache-invalidation rules itself; the exact rules for COPY checksums live in the build cache documentation. Treat the cache as an optimisation you verify with --progress=plain, never as something you assume." },
    ],
  },
  {
    id: 'multi-stage-and-base-images',
    title: 'Multi-stage builds and choosing a base image',
    blocks: [
      { type: 'p', text: "A multi-stage Dockerfile has several `FROM` lines. Each starts a new stage with its own filesystem. You name a stage with `AS builder`, and a later stage pulls selected files out of it with `COPY --from=builder`. Only the final stage becomes the image, so compilers, headers, package caches and test tools in earlier stages never ship. The Docker multi-stage docs add two useful details: `--target <name>` stops the build at a named stage, and BuildKit skips stages the target does not depend on, whereas the legacy builder processes every stage up to the target." },
      { type: 'p', text: "The pattern for Python is a builder that installs into a virtual environment, and a runtime stage that copies the venv. For this to work the interpreter in both stages must be the same version and the same libc, because the venv holds compiled extensions and a symlink to the interpreter. Use the same base tag in both. Named stages also give you a free `test` target: `docker build --target test .` runs your tests from the same file CI and developers share." },
      { type: 'code', lang: 'dockerfile', caption: "Dockerfile.multi: builder with a venv, runtime with only the venv and the app. Notice the PATH trick that makes the venv's python the default, and that no apt or pip cache reaches the final stage.", source: r`# syntax=docker/dockerfile:1
FROM python:3.12-slim AS builder
RUN python -m venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

FROM python:3.12-slim AS runtime
COPY --from=builder /opt/venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"
WORKDIR /app
COPY app/ app/
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]` },
      { type: 'p', text: "Base image choice is a three-way trade-off between size, compatibility and debuggability. **Debian slim** (`python:3.12-slim`) uses glibc, so the manylinux wheels on PyPI install without compiling. It is my default for Python services: small enough, patched regularly, and nothing surprising. **Alpine** is smaller but uses musl instead of glibc. manylinux wheels do not apply, and while many popular packages now publish musllinux wheels, any that do not fall back to compiling from source, which means a toolchain, slow builds and sometimes subtle runtime differences. The size win often disappears once you add the compiler. **Distroless** images contain the language runtime and its libraries but no shell and no package manager, which shrinks the attack surface and the scanner output. The cost is debuggability: there is no `docker exec ... sh`. In Kubernetes you answer that with an ephemeral debug container (`kubectl debug`), or a `:debug` variant of the image that includes busybox." },
      { type: 'table', head: ['Base', 'libc', 'Shell', 'Wheels just work', 'Debug story', 'Pick it when'], rows: [
        ['python:3.12 (full)', 'glibc', 'yes', 'yes', 'easy', 'a builder stage that needs compilers'],
        ['python:3.12-slim', 'glibc', 'yes', 'yes', 'easy', 'the default runtime for most services'],
        ['python:3.12-alpine', 'musl', 'yes (busybox)', 'only with musllinux wheels', 'easy', 'no compiled dependencies and a measured need'],
        ['distroless python3', 'glibc', 'no', 'yes (copy a venv)', 'ephemeral debug container', 'hardened production with a documented debug path'],
      ] },
      { type: 'code', lang: 'bash', caption: "Compare the stages yourself: build the multi-stage Dockerfile, build the builder stage alone with --target, and list sizes. The builder stage will be much larger because it holds pip's work and any compilers you add.", source: r`cd ~/ctrlab && mkdir -p multi && cd multi
printf 'fastapi\nuvicorn\n' > requirements.txt
mkdir app && printf 'from fastapi import FastAPI\napp = FastAPI()\n@app.get("/healthz")\ndef health():\n    return {"ok": True}\n' > app/main.py
docker build -f Dockerfile.multi -t api:multi .
docker build -f Dockerfile.multi --target builder -t api:builder .
docker images api --format '{{.Tag}} {{.Size}}'` },
      { type: 'callout', tone: 'example', title: 'Worked example: the arithmetic of a base image decision', text: "Suppose a service ships in 30 pods across 10 nodes and a deploy replaces every pod. Compare a 1.1 GB single-stage image against a 180 MB multi-stage slim image (illustrative figures: measure your own with docker images). Each node pulls the image once per release if the layers are new: 10 nodes times 1.1 GB is 11 GB of registry egress, against 10 times 0.18 GB, which is 1.8 GB. The slim image moves 9.2 GB less per deploy. At ten deploys a day that is 92 GB a day saved, plus faster node start-up and fewer packages for the scanner to flag. If switching to Alpine saves a further 60 MB but forces compiling two dependencies and adds four minutes to every cold build, the saving is 10 nodes times 60 MB, only 0.6 GB per deploy, and rarely worth it." },
    ],
  },
  {
    id: 'cmd-entrypoint-signals',
    title: 'CMD, ENTRYPOINT, exec form and why containers take 10 seconds to stop',
    blocks: [
      { type: 'p', text: "`ENTRYPOINT` is the executable the container runs; `CMD` is the default arguments to it (or the whole command, if there is no entrypoint). Arguments after the image name in `docker run` replace `CMD` and leave `ENTRYPOINT` alone. That is the whole difference, and it makes a clean split: the image fixes the program, callers tune the flags." },
      { type: 'p', text: "Each can be written in two forms. **Exec form** is a JSON array, `CMD [\"uvicorn\", \"app.main:app\"]`, and the runtime executes that program directly. **Shell form** is a bare string, `CMD uvicorn app.main:app`, and the runtime runs it as `/bin/sh -c \"uvicorn app.main:app\"`. In shell form the shell is pid 1 and your server is its child. The Docker best-practices guide recommends exec form for service images, and the reason is signals." },
      { type: 'p', text: "`docker stop` sends SIGTERM to pid 1, waits for a grace period (10 seconds by default), then sends SIGKILL. Kubernetes does the same with `terminationGracePeriodSeconds`, 30 seconds by default. Two things go wrong. First, if pid 1 is a shell that does not forward the signal, your server never hears it, so it never drains in-flight requests, and 10 seconds later it is killed and the exit code is 137 (128 plus signal 9). Second, pid 1 is special in the kernel: per the pid_namespaces(7) man page, a signal that pid 1 has not installed a handler for is ignored when sent from inside the namespace, so a program that is pid 1 but never registered a SIGTERM handler also ignores it. Servers such as uvicorn register handlers, so exec form is enough for them. A bare `python script.py` loop is not." },
      { type: 'p', text: "A wrapper script that runs migrations before the server is a third trap. If the last line is `uvicorn ...` rather than `exec uvicorn ...`, the shell stays as pid 1 and uvicorn is its child. `exec` replaces the shell process with the server, so the server becomes pid 1 and receives the signal. And if your app spawns children, pid 1 also has to reap them (wait on exited children), or zombies accumulate. For that case run a tiny init: `docker run --init` injects one, and in Kubernetes you bake `tini` into the image as the entrypoint." },
      { type: 'code', lang: 'dockerfile', caption: "Three variants of the same app: shell form, exec form, and exec form behind a wrapper script that ends in exec. Only the first one hides the server behind a shell.", source: r`# Dockerfile.shellform
FROM python:3.12-slim
COPY serve.py /serve.py
CMD python /serve.py

# Dockerfile.execform
FROM python:3.12-slim
COPY serve.py /serve.py
CMD ["python", "/serve.py"]

# Dockerfile.wrapper  (entry.sh ends with: exec python /serve.py)
FROM python:3.12-slim
COPY serve.py entry.sh /
ENTRYPOINT ["sh", "/entry.sh"]` },
      { type: 'code', lang: 'python', caption: "serve.py: a minimal server that handles SIGTERM, prints that it did, and exits 0. It is what a well-behaved service looks like to the container runtime.", source: r`import signal, sys, time, os

def on_term(signum, frame):
    print("SIGTERM received, draining", flush=True)
    sys.exit(0)

signal.signal(signal.SIGTERM, on_term)
print("serving as pid", os.getpid(), flush=True)
while True:
    time.sleep(1)` },
      { type: 'code', lang: 'bash', caption: "Run each image, look at pid 1 from outside, then stop it with a 5 second grace period and read the exit code. Machine-dependent: timings.", source: r`for v in shellform execform; do
  docker build -q -f Dockerfile.$v -t sig:$v . > /dev/null
  docker run -d --name t-$v sig:$v > /dev/null; sleep 1
  echo "== $v"; docker exec t-$v ps -o pid,args
  time docker stop -t 5 t-$v > /dev/null
  docker inspect t-$v --format 'exit={{.State.ExitCode}}'
  docker logs t-$v 2>&1 | tail -1; docker rm t-$v > /dev/null
done` },
      { type: 'code', lang: 'text', caption: "Expected shape (not run). The shell-form container has /bin/sh -c as pid 1 and python as pid 7 or so, takes the whole 5 seconds to stop and exits 137. The exec-form container has python as pid 1, stops in about a second, exits 0 and logs the draining line.", source: r`== shellform
PID  ARGS
  1  /bin/sh -c python /serve.py
  7  python /serve.py
real  ~5s       exit=137
== execform
PID  ARGS
  1  python /serve.py
real  ~1s       exit=0
SIGTERM received, draining` },
      { type: 'callout', tone: 'practice', title: 'In practice: the Kubernetes termination sequence', text: "The Kubernetes pod lifecycle documentation says that on deletion the kubelet asks the runtime to send TERM to the main process of each container, waits out the grace period (30 seconds by default), then sends KILL. A rollout that is always about 30 seconds slower than it should be is almost always being SIGKILLed because pid 1 ignored TERM. Fix the Dockerfile or the handler. Shortening the grace period only converts a slow shutdown into dropped requests." },
    ],
  },
  {
    id: 'context-secrets-reproducibility',
    title: 'Build context, secrets and reproducible builds',
    blocks: [
      { type: 'p', text: "The **build context** is the set of files the client sends to the builder, normally the directory you pass to `docker build`. `COPY` can see only what is in it. Without a `.dockerignore` file, everything goes: `.git`, virtual environments, `node_modules`, test fixtures and your `.env` file. That is slow, it breaks caching because noise changes the checksum of `COPY . .`, and it is how secrets end up inside a layer that anyone who can pull the image can read. A `.dockerignore` uses patterns like `.gitignore` and excludes paths from the context before the build starts." },
      { type: 'p', text: "Deleting a secret in a later step does not help, for the reason in the layers section: the earlier layer still has the bytes. The correct tools are BuildKit **secret mounts** (`RUN --mount=type=secret,id=...`), which expose a secret as a file under `/run/secrets/` for the duration of one step and never write it to a layer, and, for runtime secrets, injecting them from the environment or a secret store when the container starts. Never use `ARG` or `ENV` for secrets: both are recorded in the image metadata and show in `docker history`." },
      { type: 'p', text: "Reproducibility works at three levels. Pin the base image by **digest**, `python:3.12-slim@sha256:...`, because a tag is a mutable pointer and the same Dockerfile can build different images next week. Pin language dependencies with a lock file (with hashes if you can). OS packages drift with the distribution, so full bit-for-bit reproducibility is rare; aim for reproducible enough plus an SBOM that records what shipped. The Docker docs note the catch: a digest pin also stops automatic security updates, so pair it with Dependabot or Renovate opening pull requests that bump the digest." },
      { type: 'code', lang: 'text', caption: ".dockerignore for a Python service. The .env lines are the security-critical ones; the rest keep the context and the COPY checksum small and stable.", source: r`.git
.venv
__pycache__/
*.pyc
.pytest_cache
.env
.env.*
tests/
*.md
Dockerfile*
.dockerignore` },
      { type: 'code', lang: 'dockerfile', caption: "A secret mount. The token exists as /run/secrets/pip_token only while this RUN executes. The build command in the comment passes it from an environment variable.", source: r`# syntax=docker/dockerfile:1
FROM python:3.12-slim
COPY requirements.txt .
RUN --mount=type=secret,id=pip_token \
    sh -c 'echo "token length: $(wc -c < /run/secrets/pip_token)"' \
 && pip install -r requirements.txt

# build with:
#   PIP_TOKEN=s3cret-value docker buildx build --secret id=pip_token,env=PIP_TOKEN -t secretdemo .` },
      { type: 'code', lang: 'bash', caption: "Prove the secret is not in the image. Search the history and the filesystem for the value. Both searches should find nothing. Then see how the leaky alternative looks.", source: r`docker history --no-trunc secretdemo | grep -c 's3cret-value' || true
docker run --rm secretdemo sh -c 'grep -r s3cret-value / 2>/dev/null | head -1; echo done'

# the leaky version, for contrast
printf 'FROM alpine:3.20\nARG TOKEN\nRUN echo "$TOKEN" > /tmp/t && rm /tmp/t\n' > Dockerfile.leaky
docker build --build-arg TOKEN=s3cret-value -f Dockerfile.leaky -t leaky .
docker history --no-trunc leaky | grep -c 's3cret-value'` },
      { type: 'code', lang: 'text', caption: "Expected shape (not run). The secret-mount image shows 0 matches and 'done'. The leaky image shows at least one match in docker history, because the ARG value is part of the recorded RUN command, despite the rm in the same step.", source: r`0
done
...
1` },
      { type: 'code', lang: 'bash', caption: "Pinning by digest. Resolve the digest behind a tag, then write it into the FROM line. Anyone rebuilding gets exactly that base until a pull request moves the digest.", source: r`docker buildx imagetools inspect python:3.12-slim | head -5
# Name:      docker.io/library/python:3.12-slim
# MediaType: application/vnd.oci.image.index.v1+json
# Digest:    sha256:<64 hex characters>
# in the Dockerfile:
# FROM python:3.12-slim@sha256:<64 hex characters>` },
      { type: 'callout', tone: 'warning', title: 'Never rely on latest', text: "A deployment that references myapi:latest cannot tell you which build is running, and a rollback has nothing stable to roll back to, because latest moves on every push and different nodes may have cached different builds. Deploy by git SHA tag or by digest, and keep latest, if you keep it at all, as a convenience for humans." },
    ],
  },
  {
    id: 'hardening',
    title: 'Hardening: non-root, read-only filesystem, capabilities',
    blocks: [
      { type: 'p', text: "Hardening starts from an assumption: an attacker already has code execution inside your application, perhaps through a dependency bug. The question is how much damage that gives them. Each control below removes one thing they would reach for. None is perfect alone; together they turn many bugs from catastrophes into error messages. This guide covers defence only, applied to your own containers." },
      { type: 'list', items: [
        "**Non-root user.** Without a user namespace, uid 0 inside a container is uid 0 on the host kernel's view. A container escape, a writable bind mount or a leaked socket then means host root. Create a numeric uid in the image (`USER 10001`). A numeric id matters in Kubernetes, where `runAsNonRoot` can verify it; a user name that the kubelet cannot resolve to a number fails the check.",
        "**Read-only root filesystem.** `--read-only` mounts the image filesystem read-only so an attacker cannot drop or modify binaries. Give the app a `--tmpfs /tmp` (memory-backed scratch space) or a volume for anything it must write.",
        "**Drop all capabilities.** Capabilities split root's powers (bind low ports, change file owners, load modules). Docker starts containers with a limited default set. `--cap-drop ALL` removes everything; add back only what the process proves it needs. An HTTP API on port 8000 needs none.",
        "**no-new-privileges.** Stops execve from granting extra privileges through setuid binaries or file capabilities. In Kubernetes the equivalent field is `allowPrivilegeEscalation: false`.",
        "**Never `--privileged`, never mount the Docker socket.** The OCI runtime spec has fields for all of the above (a read-only `root`, `process.user`, `process.capabilities`, `process.noNewPrivileges`), which is how every runtime enforces them. The Docker socket is the full API of a root daemon: anything holding it can start a container with the host filesystem mounted.",
      ] },
      { type: 'p', text: "Ports below 1024 are privileged by default, which is the usual complaint after dropping root. Do not fix that by adding `CAP_NET_BIND_SERVICE`. Listen on 8080 inside the container and map port 80 at the Service or load balancer. Then the process needs no capability at all." },
      { type: 'code', lang: 'dockerfile', caption: "The runtime stage of a hardened image: a numeric non-root user created explicitly, files owned by that user, no shell tricks. The USER line is last so earlier steps that need root still work.", source: r`FROM python:3.12-slim AS runtime
RUN groupadd --gid 10001 app && useradd --uid 10001 --gid 10001 --no-create-home --shell /usr/sbin/nologin app
COPY --from=builder /opt/venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"
WORKDIR /app
COPY --chown=10001:10001 app/ app/
USER 10001:10001
EXPOSE 8000
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]` },
      { type: 'code', lang: 'bash', caption: "The same controls at run time. Then prove each one works: id shows the user, a write to / is refused, a write to /tmp succeeds, and CapEff is all zeros.", source: r`docker run -d --name hard \
  --read-only --tmpfs /tmp \
  --cap-drop ALL --security-opt no-new-privileges \
  --user 10001:10001 --memory 256m --pids-limit 100 \
  -p 127.0.0.1:8000:8000 api:hardened
docker exec hard sh -c 'id; touch /x 2>&1; touch /tmp/ok && echo tmp-writable; grep -E "CapEff|NoNewPrivs" /proc/self/status'` },
      { type: 'code', lang: 'text', caption: "Expected shape (not run; the image has a shell here because it is slim, which is what lets the test commands run). The refused write says Read-only file system, CapEff is zero and NoNewPrivs is 1.", source: r`uid=10001 gid=10001 groups=10001
touch: /x: Read-only file system
tmp-writable
CapEff:	0000000000000000
NoNewPrivs:	1` },
      { type: 'code', lang: 'yaml', caption: "The same hardening as a Kubernetes container securityContext. readOnlyRootFilesystem and drop: ALL are the settings most teams skip; the seccomp RuntimeDefault profile is cheap and rarely breaks anything.", source: r`securityContext:
  runAsNonRoot: true
  runAsUser: 10001
  readOnlyRootFilesystem: true
  allowPrivilegeEscalation: false
  capabilities:
    drop: ["ALL"]
  seccompProfile:
    type: RuntimeDefault` },
      { type: 'callout', tone: 'practice', title: 'In practice: containers are not a VM boundary', text: "The Docker security documentation says namespaces keep a container from seeing other containers' processes and cgroups limit its resources, but it also warns that only trusted users should control the daemon, since a bind mount can expose the host filesystem, and that adding capabilities weakens isolation. Because every container shares the host kernel, teams running untrusted customer code add a stronger boundary: user namespaces or rootless mode, a sandbox kernel such as gVisor, or microVMs such as Firecracker or Kata Containers. Choose by threat model; the heavier options cost performance and compatibility." },
    ],
  },
  {
    id: 'runtimes',
    title: 'What a container runtime actually does',
    blocks: [
      { type: 'p', text: "When you type `docker run`, the CLI calls the Docker daemon (dockerd) over its API. The daemon delegates to **containerd**, which pulls the image, unpacks the layers into a snapshot (an overlayfs mount in the usual setup) and starts a small **shim** process. The shim invokes **runc**, the low-level OCI runtime. runc reads a `config.json` that describes the container, creates the namespaces and cgroup, switches the root filesystem, drops capabilities, applies the seccomp filter and finally `execve`s your entrypoint. Then runc exits. The shim stays as the container's parent, which is why containers survive a restart of the daemon." },
      { type: 'code', lang: 'text', caption: "The chain from the CLI to the kernel. Kubernetes enters at the CRI box instead of dockerd, and everything from containerd downward is the same.", source: r`docker CLI --> dockerd --+
                         |--> containerd --> shim --> runc --> your process
kubelet --CRI----------->+                    (stays)  (exits)   pid 1 in its
                                                                   namespaces + cgroup` },
      { type: 'p', text: "The **OCI runtime spec** is what makes the layers swappable. Its `config.json` has a `root` (path and a `readonly` flag), a `process` (user, args, capabilities, `noNewPrivileges`), `mounts`, and a `linux` section with the namespaces, the cgroup path, resource limits and the seccomp rules. Kubernetes does not call Docker at all on modern nodes. The kubelet speaks the **Container Runtime Interface (CRI)** to containerd or CRI-O, and they call an OCI runtime underneath. The built-in Docker integration (dockershim) was removed in Kubernetes 1.24, but images built with Docker still run, because they are standard OCI images." },
      { type: 'p', text: "Because runc is just one implementation of the spec, you can swap it. **gVisor** (runsc) interposes a user-space kernel that handles the container's syscalls, so a kernel bug is harder to reach. **Kata Containers** and **Firecracker** run each container or pod inside a lightweight VM. The trade is startup time, memory overhead and some syscall or device incompatibility in exchange for a stronger boundary. runc stays the default because for trusted code the cheap isolation is enough." },
      { type: 'code', lang: 'json', caption: "A trimmed config.json in the shape the OCI runtime spec defines, for a hardened container. This is illustrative, not captured output; the field names are from the spec. Notice how each hardening flag from the previous section is one field here.", source: r`{
  "ociVersion": "1.0.2",
  "root": { "path": "rootfs", "readonly": true },
  "process": {
    "user": { "uid": 10001, "gid": 10001 },
    "args": ["uvicorn", "app.main:app", "--host", "0.0.0.0"],
    "noNewPrivileges": true,
    "capabilities": { "bounding": [], "effective": [], "permitted": [] }
  },
  "mounts": [{ "destination": "/tmp", "type": "tmpfs", "source": "tmpfs" }],
  "linux": {
    "namespaces": [{ "type": "pid" }, { "type": "network" }, { "type": "mount" }, { "type": "uts" }, { "type": "ipc" }],
    "cgroupsPath": "/docker/<container id>",
    "resources": { "memory": { "limit": 268435456 }, "pids": { "limit": 100 } }
  }
}` },
      { type: 'code', lang: 'bash', caption: "See the runtime parts on your own Docker. The first command lists the runtimes the daemon knows and the default; the next two show what a container's HostConfig recorded and which pid the host sees for it; the last shows that the container's init is your process.", source: r`docker info --format 'default={{.DefaultRuntime}} runtimes={{json .Runtimes}}'
docker run -d --name rt --memory 128m --pids-limit 50 alpine:3.20 sleep 600
docker inspect rt --format 'runtime={{.HostConfig.Runtime}} mem={{.HostConfig.Memory}} pids={{.HostConfig.PidsLimit}} pid={{.State.Pid}}'
docker top rt
docker rm -f rt` },
      { type: 'code', lang: 'text', caption: "Expected shape (not run). The default runtime is runc. 128 MiB is 134217728 bytes (128 x 1024 x 1024), which is the number you should see for the memory limit. The pid is the host-side pid inside the Docker Desktop VM, not a pid on your Mac.", source: r`default=runc runtimes={"runc":{...}, ...}
runtime=runc mem=134217728 pids=50 pid=<host pid>
UID   PID    PPID   C  STIME  TTY  TIME  CMD
root  <pid>  <pid>  0  ...    ?    0:00  sleep 600` },
      { type: 'callout', tone: 'example', title: 'Worked example: translating a limit into the kernel', text: "You run a container with --memory 128m --cpus 0.5. The runtime writes 134217728 into the cgroup's memory.max (128 x 1024 x 1024 = 134,217,728 bytes). For CPU it writes a quota and period: 0.5 CPU is 50000 microseconds of CPU time per 100000-microsecond period, so cpu.max reads 50000 100000. A process that wants 2 CPU-seconds of work therefore needs 2 / 0.5 = 4 seconds of wall clock, and spends the rest of each period throttled. If the same service has 8 busy threads, it exhausts its 50 ms of quota in about 50 / 8 = 6 ms of wall time and sits frozen for the other 94 ms. That is why p99 latency spikes while average CPU looks low." },
    ],
  },
  {
    id: 'networking-storage-health',
    title: 'Networking, volumes and health checks',
    blocks: [
      { type: 'p', text: "**Networking.** On one host the default driver is **bridge**: each container gets its own network namespace and one end of a virtual ethernet pair, the other end plugs into a Linux bridge, and outbound traffic is NATed. **host** removes the namespace boundary, so the container shares the host's network stack: no NAT overhead and no isolation, and port clashes with anything on the host. **none** gives only loopback. **overlay** stretches a VXLAN network across hosts and is a Swarm concept; Kubernetes uses a CNI plugin instead. For your own multi-container apps always create a **user-defined bridge**: containers on it resolve each other by name through Docker's embedded DNS. On the legacy default bridge they can only reach each other by IP address." },
      { type: 'p', text: "Inside a container, `localhost` is the container itself. A compose file with `DATABASE_URL=postgresql://...@localhost:5432` fails with connection refused because nothing in the API container listens on 5432; the host name must be the service name, `db`. Published ports (`-p 8000:8000`) are NAT rules on the host and bind to all interfaces by default. Publish to loopback (`-p 127.0.0.1:8000:8000`) when only local access is intended. The Docker daemon inserts its firewall rules ahead of tools like ufw, so ufw may not block a published port; check with an external scan rather than assuming." },
      { type: 'p', text: "**Storage.** A container's writable layer lives and dies with the container, and writes into it go through copy-on-write, which is slower than a volume. Three mount types cover everything. A **named volume** is managed by Docker, independent of any container's lifecycle, and is the right default for database state. A **bind mount** maps a host path into the container; it is right for live-editing source in development and for config, at the cost of host-path coupling and uid mismatches (a container uid 10001 cannot write a directory owned by your host user). **tmpfs** lives in memory only, never touches disk, and pairs with a read-only root filesystem. A volume is persistence, not a backup." },
      { type: 'p', text: "**Health.** A Dockerfile `HEALTHCHECK` sets the container's status to starting, healthy or unhealthy, and compose can gate startup on it with `condition: service_healthy`. Kubernetes ignores it and uses its own probes. Keep liveness cheap (is the process responsive; never call the database, or a database blip makes the orchestrator restart every healthy pod), and put critical dependencies in readiness (should this pod receive traffic). A health command must exist in the image: on a distroless image there is no curl and no shell, so use the language runtime itself in exec form. Container start order is also not readiness: `depends_on` alone waits for the container to start, not for Postgres to accept connections, so give the database a `pg_isready` healthcheck and make the app retry with backoff anyway." },
      { type: 'code', lang: 'bash', caption: "Name resolution on a user-defined bridge versus the default bridge. The first lookup works because of embedded DNS; the second fails because the default bridge has none. Machine-dependent: addresses.", source: r`docker network create appnet
docker run -d --name web --network appnet nginx:alpine
docker run --rm --network appnet alpine:3.20 getent hosts web
docker run -d --name web2 nginx:alpine
docker run --rm alpine:3.20 getent hosts web2 || echo "no DNS on the default bridge"
docker rm -f web web2; docker network rm appnet` },
      { type: 'code', lang: 'text', caption: "Expected shape (not run). The user-defined network returns an address for web; the default bridge prints nothing from getent and your fallback message.", source: r`172.x.x.x   web
no DNS on the default bridge` },
      { type: 'code', lang: 'bash', caption: "A volume survives docker rm; the writable layer does not. Write a file to each, remove the container, and look again from a new container.", source: r`docker volume create pgdata
docker run --name c1 -v pgdata:/data alpine:3.20 sh -c 'echo kept > /data/f; echo lost > /layer-file'
docker rm c1
docker run --rm -v pgdata:/data alpine:3.20 sh -c 'cat /data/f; cat /layer-file 2>&1'
docker volume rm pgdata` },
      { type: 'code', lang: 'yaml', caption: "Compose ordering by health, not by start. The api waits until pg_isready succeeds, but the app should still retry connections because the database can restart at any time in production.", source: r`services:
  db:
    image: postgres:16
    environment:
      POSTGRES_PASSWORD: secret
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres"]
      interval: 5s
      timeout: 3s
      retries: 10
    volumes:
      - pgdata:/var/lib/postgresql/data
  api:
    build: .
    environment:
      DATABASE_URL: postgresql://postgres:secret@db:5432/postgres
    depends_on:
      db:
        condition: service_healthy
volumes:
  pgdata:` },
      { type: 'code', lang: 'python', caption: "Liveness and readiness separated in FastAPI. livez never touches a dependency; readyz returns 503 until the dependency answers. Both are cheap enough to call every few seconds.", source: r`from fastapi import FastAPI, Response

app = FastAPI()

@app.get("/livez")
async def livez():
    return {"status": "ok"}

@app.get("/readyz")
async def readyz(response: Response):
    try:
        async with app.state.pool.acquire() as conn:
            await conn.execute("SELECT 1")
    except Exception:
        response.status_code = 503
        return {"status": "db unavailable"}
    return {"status": "ready"}` },
      { type: 'callout', tone: 'warning', title: 'A readiness check that can empty the whole fleet', text: "If every pod's readiness depends on one shared database and the database blips, every pod goes unready at once and the service has no endpoints at all, turning a brief database hiccup into a full outage. Check only dependencies the pod truly cannot serve without, keep the timeout short, and test the failure by stopping the database on purpose and watching restart counts: pods should go unready without restarting." },
    ],
  },
  {
    id: 'registries-tagging-scanning',
    title: 'Registries, tagging and vulnerability scanning',
    blocks: [
      { type: 'p', text: "A registry is an HTTP server that stores manifests and blobs addressed by digest. A tag is a mutable pointer to a manifest. Because tags move, the tagging strategy is what makes a deployment auditable. A scheme that works: tag every build with the git commit SHA (unique, traceable to source), add a semantic version tag on releases, never deploy `latest`, and let the deployment config reference the digest so what runs is exactly what was tested. Promotion from staging to production then reuses the same image instead of rebuilding it." },
      { type: 'p', text: "Hosted registries add controls on top. Amazon ECR, for instance, offers tag immutability (a push to an existing tag is rejected), scan on push and lifecycle policies that expire untagged images and old builds. Lifecycle policies need care: never expire an image that is still deployed, and keep enough history for rollbacks. The same ideas apply on every registry; the labs use the open-source `registry:2` image so you can see the protocol without an account." },
      { type: 'p', text: "Scanning compares the packages in an image against a vulnerability database. Three realities shape how you use it. A scan is a snapshot: new CVEs are published against packages already in your image, so rescan what is in the registry and what is running, on a schedule. Counts are not risk: a distroless image has fewer findings mostly because it ships fewer packages, which is real attack-surface reduction, but findings say nothing about reachability, exploitability or whether a fix exists. And the same Python dependencies appear in every variant, so they are often the real exposure. Triage by severity, fix availability and reachability, gate CI on HIGH and CRITICAL findings with a fix (`trivy image --severity HIGH,CRITICAL --exit-code 1 --ignore-unfixed`), and track time to remediate rather than the raw count. Compare variants scanned in the same run with the same scanner version, since the database moves daily." },
      { type: 'code', lang: 'bash', caption: "Run a local registry, push an image under two tags, then ask the registry what it has. The curl calls hit the standard registry HTTP API; the Docker-Content-Digest header is the digest you would pin.", source: r`docker run -d --name reg -p 127.0.0.1:5000:5000 registry:2
docker tag api:multi localhost:5000/api:1.0.0
docker tag api:multi localhost:5000/api:abc1234
docker push localhost:5000/api:1.0.0
docker push localhost:5000/api:abc1234
curl -s localhost:5000/v2/_catalog
curl -s localhost:5000/v2/api/tags/list
curl -sI -H 'Accept: application/vnd.oci.image.manifest.v1+json, application/vnd.docker.distribution.manifest.v2+json' \
  localhost:5000/v2/api/manifests/1.0.0 | grep -i docker-content-digest` },
      { type: 'code', lang: 'text', caption: "Expected shape (not run). Both tags list under the same repository; because they came from one image, the manifest digest is the same whichever tag you ask for.", source: r`{"repositories":["api"]}
{"name":"api","tags":["1.0.0","abc1234"]}
Docker-Content-Digest: sha256:<64 hex characters>` },
      { type: 'code', lang: 'bash', caption: "Scan an image without handing a scanner the Docker socket: export the image to a tarball and scan the file. Requires trivy installed locally (see the Trivy docs). The second command is the CI gate.", source: r`docker save api:multi -o api.tar
trivy image --input api.tar --severity HIGH,CRITICAL --ignore-unfixed
trivy image --input api.tar --severity HIGH,CRITICAL --ignore-unfixed --exit-code 1; echo "gate exit code: $?"` },
      { type: 'code', lang: 'yaml', caption: "A nightly rescan of what is deployed, as a GitHub Actions workflow. Pin the action to a commit SHA in real use, since a mutable action tag is a supply-chain risk of the same kind as a mutable image tag.", source: r`on:
  schedule:
    - cron: "0 3 * * *"
jobs:
  rescan:
    runs-on: ubuntu-latest
    steps:
      - uses: aquasecurity/trivy-action@<pinned-commit-sha>
        with:
          image-ref: registry.example.com/myapi:prod
          severity: HIGH,CRITICAL
          ignore-unfixed: true
          exit-code: "1"` },
      { type: 'callout', tone: 'example', title: 'Worked example: retention arithmetic', text: "A repository receives 40 builds a day at an average of 90 MB of unique layers per build (shared base layers are stored once). Keeping every build for a year stores about 40 x 365 x 90 MB = 1,314,000 MB, roughly 1.3 TB. A lifecycle rule that keeps the last 50 builds plus anything tagged with a release version stores 50 x 90 MB = 4.5 GB for the builds, plus releases at, say, 2 per week for a year: 104 x 90 MB = 9.4 GB. Total about 14 GB instead of 1.3 TB. Check that 50 builds at 40 a day is only 30 hours of rollback history, which may be too short; keep 400 builds (10 days, 36 GB) if your rollback window is a week." },
    ],
  },
  {
    id: 'ci-cache-and-multiarch',
    title: 'CI caching, BuildKit cache mounts and multi-architecture images',
    blocks: [
      { type: 'p', text: "CI runners are usually fresh VMs, so the local layer cache is empty on every job and the carefully ordered Dockerfile does nothing. The cache has to be **exported and imported**. With `docker buildx build`, `--cache-to` writes the cache somewhere and `--cache-from` reads it back. Options include a registry cache (an image holding cache metadata and layers, shared by all runners and branches), the GitHub Actions cache backend, or a local directory your CI persists. I start with a registry cache because it lives next to the images and every runner can reach it. Use `mode=max` so layers of intermediate stages are exported too; the default only exports the final image's layers, which for a multi-stage build is the least interesting part. These exporters need a `docker-container` builder rather than the default driver." },
      { type: 'p', text: "Separately, **cache mounts** speed up the step inside the build: `RUN --mount=type=cache,target=/root/.cache/pip pip install -r requirements.txt` keeps pip's download cache between builds without putting it in a layer, so a changed requirements file downloads only the new wheels. Do not pass `--no-cache-dir` to pip in that step; it tells pip to ignore the very cache you mounted. Cache mounts are not part of the image and are local to the builder, so on ephemeral runners they help only if the builder's state is persisted." },
      { type: 'p', text: "**Multi-architecture.** An image is built for one platform. A laptop on Apple Silicon quietly builds `linux/arm64`; push that to a cluster of amd64 nodes and the pod crashes with `exec format error`, the kernel's way of saying the binary is for a different CPU. The fix is a multi-platform image: one tag that points to an OCI image index with one image per platform, so each node pulls its own. The Docker multi-platform docs list three ways to build it: QEMU emulation (simple, no Dockerfile changes, but much slower for compilation), native builder nodes per architecture (fast, more to run), or cross-compilation in a multi-stage build using `$BUILDPLATFORM` and `$TARGETPLATFORM`. The classic image store cannot hold a multi-platform result, so you push it to a registry; the containerd image store, the default in Docker Desktop and Engine 29.0 and later, supports it directly." },
      { type: 'code', lang: 'bash', caption: "Export a build cache to a local directory and import it in a second build with a different builder state. Look in the second build's output for CACHED on the install step, even after docker builder prune has emptied the local cache.", source: r`docker buildx create --name lab --driver docker-container --use
cd ~/ctrlab/cache
docker buildx build -f Dockerfile.fast --cache-to type=local,dest=/tmp/bkcache,mode=max -t cache-ci --load .
docker builder prune -af > /dev/null
docker buildx build --progress=plain -f Dockerfile.fast --cache-from type=local,src=/tmp/bkcache -t cache-ci --load . 2>&1 | grep -E "CACHED|importing cache"` },
      { type: 'code', lang: 'dockerfile', caption: "A cache mount for pip. With the mount, pip's wheel cache lives outside the image and survives between builds on the same builder. No --no-cache-dir here, on purpose.", source: r`# syntax=docker/dockerfile:1
FROM python:3.12-slim
WORKDIR /app
COPY requirements.txt .
RUN --mount=type=cache,target=/root/.cache/pip pip install -r requirements.txt
COPY . .` },
      { type: 'code', lang: 'bash', caption: "Build and push a two-platform image to the local registry, then read the index. imagetools inspect lists one manifest per platform. The last line runs the arm64 variant; on an amd64 host it works only if QEMU emulation is installed.", source: r`docker run -d --name reg2 -p 127.0.0.1:5001:5000 registry:2
docker buildx build --platform linux/amd64,linux/arm64 -t localhost:5001/hello:1 --push - <<'EOF'
FROM alpine:3.20
RUN uname -m > /arch
CMD ["cat", "/arch"]
EOF
docker buildx imagetools inspect localhost:5001/hello:1 | grep -E "Platform|Name"
docker run --rm --platform linux/arm64 localhost:5001/hello:1` },
      { type: 'code', lang: 'text', caption: "Expected shape (not run). Two manifests under one tag, and the arm64 container prints aarch64 whichever machine runs it, because QEMU or the native CPU executes it.", source: r`Name:      localhost:5001/hello:1
  Platform:  linux/amd64
  Platform:  linux/arm64
aarch64` },
      { type: 'callout', tone: 'practice', title: 'In practice: cache trade-offs the docs spell out', text: "The Docker multi-platform documentation recommends cross-compilation inside a multi-stage build when the language supports it well, because it avoids QEMU's slowdown, and native nodes when it does not. For caches, remember staleness: an exported cache can keep serving an old apt layer. Schedule a periodic full rebuild with --pull and --no-cache, and restrict who can write to the shared cache, since a poisoned cache is poisoned for everyone who imports it." },
    ],
  },
  {
    id: 'lab-1-layers-shrink',
    title: 'Lab 1: Inspect layers, break the cache, shrink an image',
    blocks: [
      { type: 'callout', tone: 'practice', title: 'Lab 1 setup: 30 minutes', text: "Prerequisites: Docker running, internet access to pull python images and install FastAPI from PyPI. Work in a throwaway directory, ~/ctrlab/app. This lab was not run when the guide was written; outputs are labelled as the shape to expect, and you should trust your own terminal over the numbers here." },
      { type: 'p', text: "Goal: build the same FastAPI service three ways, read its layers with docker history, see the build cache skip work, then break the cache on purpose and watch the install step rerun. You will observe a large naive image, a much smaller multi-stage image, CACHED lines on a source-only rebuild, and no CACHED on the deliberately broken Dockerfile." },
      { type: 'list', ordered: true, items: [
        "Create the app directory with a small FastAPI service, a requirements file, and a .dockerignore.",
        "Write Dockerfile.naive (full Python image, COPY . . first, shell-form CMD) and build it. Read docker history.",
        "Write Dockerfile.opt (multi-stage, slim, requirements copied first, exec-form CMD) and build it. Compare sizes with docker images.",
        "Edit app/main.py and rebuild with --progress=plain. Confirm the pip step says CACHED.",
        "Break it on purpose: move COPY . . above the install in a copy of the Dockerfile, edit main.py again, and rebuild.",
        "Look for the leftover bytes: add a RUN that creates and deletes a large file and compare docker history with the one-RUN version.",
      ] },
      { type: 'code', lang: 'bash', caption: "Step 1. The app, its dependencies (unpinned here on purpose so the lab claims no versions; pin real ones with pip freeze in your project) and a .dockerignore.", source: r`mkdir -p ~/ctrlab/app/app && cd ~/ctrlab/app
printf 'fastapi\nuvicorn\n' > requirements.txt
cat > app/main.py <<'EOF'
from fastapi import FastAPI

app = FastAPI()

@app.get("/healthz")
def healthz():
    return {"ok": True}

@app.post("/write")
def write():
    with open("/app/out.txt", "w") as f:
        f.write("hello")
    return {"wrote": "/app/out.txt"}

@app.post("/scratch")
def scratch():
    with open("/tmp/out.txt", "w") as f:
        f.write("hello")
    return {"wrote": "/tmp/out.txt"}
EOF
printf '.git\n.venv\n__pycache__/\n*.pyc\n.env\n.env.*\nDockerfile*\n' > .dockerignore` },
      { type: 'code', lang: 'bash', caption: "Steps 2 and 3. The naive image carries the full Debian-based Python image, the pip cache and root privileges; the optimised one is two stages on slim with the manifest copied first.", source: r`cat > Dockerfile.naive <<'EOF'
FROM python:3.12
WORKDIR /app
COPY . .
RUN pip install -r requirements.txt
CMD uvicorn app.main:app --host 0.0.0.0 --port 8000
EOF
cat > Dockerfile.opt <<'EOF'
# syntax=docker/dockerfile:1
FROM python:3.12-slim AS builder
RUN python -m venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"
COPY requirements.txt .
RUN --mount=type=cache,target=/root/.cache/pip pip install -r requirements.txt

FROM python:3.12-slim
COPY --from=builder /opt/venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"
WORKDIR /app
COPY app/ app/
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
EOF
docker build -f Dockerfile.naive -t lab-api:naive .
docker build -f Dockerfile.opt -t lab-api:opt .
docker images lab-api --format '{{.Tag}} {{.Size}}'
docker history lab-api:naive` },
      { type: 'code', lang: 'text', caption: "Expected shape (not run; sizes depend on the image versions you pull). The naive image is far larger than the optimised one. In docker history the biggest rows are the base image layers and the pip install layer.", source: r`opt     <small: slim base + venv>
naive   <much larger: full python base + venv + pip cache>

IMAGE   CREATED BY                          SIZE
<id>    CMD ["/bin/sh" "-c" "uvicorn ..."]  0B
<id>    RUN pip install -r requirements.txt  <tens of MB>
<id>    COPY . .                             <small>
...     (python:3.12 base layers)            <hundreds of MB>` },
      { type: 'code', lang: 'bash', caption: "Step 4. Edit the source and rebuild the optimised image with plain progress. Grep for CACHED: the builder stage, including pip install, should be reused.", source: r`echo "# touched" >> app/main.py
docker build --progress=plain -f Dockerfile.opt -t lab-api:opt . 2>&1 | grep -E "CACHED|RUN pip|COPY app"` },
      { type: 'code', lang: 'text', caption: "Expected shape (not run). The builder-stage steps are CACHED because requirements.txt did not change; only COPY app/ reruns because main.py did.", source: r`#7 [builder 4/5] COPY requirements.txt .          CACHED
#8 [builder 5/5] RUN --mount=type=cache ... pip   CACHED
#10 [stage-1 4/4] COPY app/ app/                  DONE 0.1s` },
      { type: 'code', lang: 'bash', caption: "Step 5, Break it on purpose. Copy the optimised Dockerfile but put the whole source in before the install, then edit the source and rebuild. Compare which steps run.", source: r`cat > Dockerfile.broken <<'EOF'
FROM python:3.12-slim
WORKDIR /app
COPY . .
RUN pip install -r requirements.txt
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
EOF
docker build -q -f Dockerfile.broken -t lab-api:broken . > /dev/null
echo "# second edit" >> app/main.py
docker build --progress=plain -f Dockerfile.broken -t lab-api:broken . 2>&1 | grep -E "CACHED|RUN pip|Downloading|Collecting"` },
      { type: 'callout', tone: 'warning', title: 'Break it on purpose: what the symptom tells you', text: "Symptom: a one-line edit makes the build print Collecting and Downloading lines for every dependency, and no CACHED next to the pip step. Cause: COPY . . comes before the install, so its checksum changes with every edited file and every step after it misses the cache. Fix: copy requirements.txt alone, install, then copy the source, as in Dockerfile.opt. Verify by repeating the edit and seeing CACHED on the install step." },
      { type: 'code', lang: 'bash', caption: "Step 6 and cleanup. The one-RUN version should be roughly the base size; the two-RUN version carries the 20 MB file in its history. Cleanup removes every image and file this lab made.", source: r`cd ~/ctrlab
docker build -f Dockerfile.whiteout -t whiteout . && docker build -f Dockerfile.oneshot -t oneshot .
docker images --format '{{.Repository}} {{.Size}}' | grep -E 'whiteout|oneshot'
docker rmi lab-api:naive lab-api:opt lab-api:broken whiteout oneshot 2>/dev/null` },
    ],
  },
  {
    id: 'lab-2-hardened-runtime',
    title: 'Lab 2: Run it non-root and read-only, and make it stop cleanly',
    blocks: [
      { type: 'callout', tone: 'practice', title: 'Lab 2 setup: 30 minutes', text: "Prerequisites: the app directory from Lab 1 (recreate it if you cleaned up). Docker running. Not run when the guide was written; outputs below are the shape you should see, with the machine-dependent parts marked." },
      { type: 'p', text: "Goal: build a hardened image, run it with a read-only root filesystem, no capabilities and a non-root user, and prove each restriction by trying to violate it. Then confirm that SIGTERM shuts it down in about a second. You will observe a refused write with Read-only file system, a successful write to tmpfs, a zero capability mask, and exit code 0 on docker stop." },
      { type: 'list', ordered: true, items: [
        "Write Dockerfile.hard: multi-stage, a numeric non-root user, a Python-based HEALTHCHECK, exec-form CMD. Build it.",
        "Run it with --read-only, --tmpfs /tmp, --cap-drop ALL, --security-opt no-new-privileges, a memory limit and a pids limit.",
        "Check the health status becomes healthy, then call /healthz.",
        "Call POST /write (writes inside /app) and POST /scratch (writes to /tmp) and compare the responses.",
        "Debug this: read the container logs for the failed write and trace the symptom to its cause.",
        "Time docker stop and read the exit code. Then rebuild with the shell-form CMD and compare.",
        "Clean up the containers and images this lab created.",
      ] },
      { type: 'code', lang: 'bash', caption: "Step 1. The hardened Dockerfile. HEALTHCHECK uses exec form with the interpreter that exists in the image, so it also works if you later move to distroless.", source: r`cd ~/ctrlab/app
cat > Dockerfile.hard <<'EOF'
# syntax=docker/dockerfile:1
FROM python:3.12-slim AS builder
RUN python -m venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"
COPY requirements.txt .
RUN pip install -r requirements.txt

FROM python:3.12-slim
RUN groupadd --gid 10001 app && useradd --uid 10001 --gid 10001 --no-create-home --shell /usr/sbin/nologin app
COPY --from=builder /opt/venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"
WORKDIR /app
COPY --chown=10001:10001 app/ app/
USER 10001:10001
HEALTHCHECK --interval=5s --timeout=3s --start-period=5s CMD ["python", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/healthz', timeout=2)"]
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
EOF
docker build -f Dockerfile.hard -t lab-api:hard .` },
      { type: 'code', lang: 'bash', caption: "Steps 2 to 4. Run hardened, wait for the health status, then exercise the two write endpoints. curl -i shows the status line so a 500 is obvious.", source: r`docker run -d --name hard \
  --read-only --tmpfs /tmp \
  --cap-drop ALL --security-opt no-new-privileges \
  --memory 256m --pids-limit 100 \
  -p 127.0.0.1:8000:8000 lab-api:hard
sleep 8
docker inspect hard --format 'health={{.State.Health.Status}}'
curl -s localhost:8000/healthz; echo
curl -si -X POST localhost:8000/write | head -1
curl -si -X POST localhost:8000/scratch | head -1
docker exec hard sh -c 'id; grep -E "CapEff|NoNewPrivs" /proc/self/status'` },
      { type: 'code', lang: 'text', caption: "Expected shape (not run). /healthz answers, /scratch succeeds because /tmp is tmpfs, /write returns 500 because /app is on the read-only root, the user is 10001 and CapEff is all zeros.", source: r`health=healthy
{"ok":true}
HTTP/1.1 500 Internal Server Error
HTTP/1.1 200 OK
uid=10001 gid=10001 groups=10001
CapEff:	0000000000000000
NoNewPrivs:	1` },
      { type: 'code', lang: 'bash', caption: "Step 5, Debug this. The 500 gives no reason; the container log has the stack trace. The last line names the errno.", source: r`docker logs hard 2>&1 | tail -4` },
      { type: 'callout', tone: 'warning', title: 'Debug this: 500 on /write after hardening', text: "Symptom: POST /write returns 500, /scratch returns 200, and the log ends with OSError: [Errno 30] Read-only file system: '/app/out.txt'. Cause: the root filesystem is read-only, and /app is part of it. Errno 30 is EROFS. Fix: write to a path that is writable on purpose (a tmpfs such as /tmp, or a named volume mounted where the app writes), not by dropping --read-only. Prevention: find the write paths of the app before hardening, for example by running it in CI with --read-only and hitting every endpoint." },
      { type: 'code', lang: 'bash', caption: "Step 6. Stop the hardened container (exec form, uvicorn handles SIGTERM) and read how long it took and the exit code. Then rebuild the same image with a shell-form CMD and repeat. Machine-dependent: timings.", source: r`time docker stop -t 10 hard
docker inspect hard --format 'exit={{.State.ExitCode}}'
docker rm hard

sed 's|^CMD \[.*|CMD uvicorn app.main:app --host 0.0.0.0 --port 8000|' Dockerfile.hard > Dockerfile.hard-shell
docker build -q -f Dockerfile.hard-shell -t lab-api:hard-shell . > /dev/null
docker run -d --name hs lab-api:hard-shell > /dev/null; sleep 3
docker exec hs ps -o pid,args
time docker stop -t 10 hs
docker inspect hs --format 'exit={{.State.ExitCode}}'
docker rm hs` },
      { type: 'code', lang: 'text', caption: "Expected shape (not run). The exec-form container stops in about a second with exit 0. The shell-form one shows /bin/sh -c as pid 1, uses the full 10 second grace period and exits 137. If ps is not in the image (slim has no procps), use docker top hs instead.", source: r`real  ~1s    exit=0
  1  /bin/sh -c uvicorn app.main:app --host 0.0.0.0 --port 8000
  7  /opt/venv/bin/python /opt/venv/bin/uvicorn ...
real  ~10s   exit=137` },
      { type: 'code', lang: 'bash', caption: "Cleanup.", source: r`docker rm -f hard hs 2>/dev/null
docker rmi lab-api:hard lab-api:hard-shell 2>/dev/null` },
    ],
  },
  {
    id: 'lab-3-limits-kernel-view',
    title: 'Lab 3: See the limits and the runtime from the kernel',
    blocks: [
      { type: 'callout', tone: 'practice', title: 'Lab 3 setup: 20 minutes', text: "Prerequisites: Docker running, python:3.12-slim and alpine:3.20 images (pulled on first use). No privileged containers are needed. Not run when the guide was written; the OOM kill and the throttling counters are the observations to look for." },
      { type: 'p', text: "Goal: confirm that a container limit is a cgroup file, cause an out-of-memory kill on purpose, and read the evidence three ways. You will observe memory.max equal to your --memory value, OOMKilled=true with exit code 137, and a CPU quota that stretches wall time." },
      { type: 'list', ordered: true, items: [
        "Run a container with --memory 64m and --cpus 0.5 and read the cgroup files inside it.",
        "Write a script that allocates and touches memory until the limit is hit, and run it under a 100 MiB cap with swap disabled.",
        "Break it on purpose: raise the cap and see that the same script now needs a larger allocation to die, then read docker inspect for OOMKilled and the exit code.",
        "Run a CPU-bound loop under a 0.5 CPU quota and compare CPU seconds with wall seconds.",
        "Confirm that the container's pid 1 is the process you started and that it shares the VM kernel.",
        "Clean up the containers and images this lab created.",
      ] },
      { type: 'code', lang: 'bash', caption: "Step 1. The runtime wrote your flags into cgroup v2 files. 64 MiB is 67108864 bytes; 0.5 CPU is a quota of 50000 per 100000 microseconds. Run it in a cgroup v2 environment (Docker Desktop is).", source: r`docker run --rm --memory 64m --cpus 0.5 alpine:3.20 sh -c '
echo "memory.max = $(cat /sys/fs/cgroup/memory.max)"
echo "cpu.max    = $(cat /sys/fs/cgroup/cpu.max)"
echo "pids.max   = $(cat /sys/fs/cgroup/pids.max)"'` },
      { type: 'code', lang: 'text', caption: "Expected output (not run, but the first two values follow from the arithmetic: 64 x 1024 x 1024 = 67,108,864, and 0.5 CPU = 50000 of a 100000 period). pids.max prints max when you set no limit.", source: r`memory.max = 67108864
cpu.max    = 50000 100000
pids.max   = max` },
      { type: 'code', lang: 'bash', caption: "Steps 2 and 3. leak.py allocates 10 MiB at a time and touches every page so the memory is really resident. The container is capped at 100 MiB with swap equal to memory (so no swap).", source: r`mkdir -p ~/ctrlab/oom && cd ~/ctrlab/oom
cat > leak.py <<'EOF'
import time
hog = []
while True:
    hog.append(bytearray(10 * 1024 * 1024))
    for i in range(0, len(hog[-1]), 4096):
        hog[-1][i] = 1
    print("held", len(hog) * 10, "MiB", flush=True)
    time.sleep(0.1)
EOF
docker run -d --name leaky --memory=100m --memory-swap=100m -v $PWD:/lab python:3.12-slim python /lab/leak.py
sleep 5
docker logs leaky 2>&1 | tail -2
docker inspect leaky --format 'OOMKilled={{.State.OOMKilled}} exit={{.State.ExitCode}}'` },
      { type: 'code', lang: 'text', caption: "Expected shape (not run). The last printed line is some multiple of 10 below 100, the next allocation crossed the limit once the interpreter's own memory is counted, and the kernel killed the process.", source: r`held 80 MiB
held 90 MiB
OOMKilled=true exit=137` },
      { type: 'callout', tone: 'warning', title: 'Break it on purpose: raise the limit, then read what 137 means', text: "Rerun with --memory=300m --memory-swap=300m: the script now survives about three times longer before the same OOMKilled=true, exit 137. Symptom: exit code 137 alone is ambiguous, because it is 128 plus signal 9 and a stop-timeout SIGKILL produces the same number. Cause here: the cgroup hit memory.max and the kernel killed the process. Evidence beyond the exit code: docker inspect State.OOMKilled, and the memory.events file in the container's cgroup, where oom_kill counts the kills. Fix for a leak: bound the data structure; do not just keep raising the limit." },
      { type: 'code', lang: 'bash', caption: "Step 4. Burn 2 CPU-seconds in a container limited to half a CPU. A quota of 0.5 predicts 2 / 0.5 = 4 seconds of wall time. The cpu.stat file shows how often the group was throttled.", source: r`docker run --rm --cpus 0.5 python:3.12-slim python -c "
import time
t = time.process_time(); w = time.time()
while time.process_time() - t < 2: pass
print('cpu-seconds 2.0, wall', round(time.time() - w, 1))
print(open('/sys/fs/cgroup/cpu.stat').read())"` },
      { type: 'code', lang: 'text', caption: "Expected shape (not run; machine-dependent). Wall time near 4.0, nr_throttled a large share of nr_periods, and throttled_usec on the order of seconds.", source: r`cpu-seconds 2.0, wall ~4.0
usage_usec ...
nr_periods ...
nr_throttled ...      (close to nr_periods)
throttled_usec ...    (seconds, in microseconds)` },
      { type: 'code', lang: 'bash', caption: "Step 5 and cleanup. The container's own pid 1 is the command you gave; the host side (inside the Docker VM) sees it as a process with an ordinary pid, visible with docker top.", source: r`docker run -d --name view alpine:3.20 sleep 300
docker exec view ps -o pid,args
docker top view
docker rm -f view leaky
rm -rf ~/ctrlab/oom` },
    ],
  },
  {
    id: 'lab-4-registry-pin-scan',
    title: 'Lab 4: Push to a registry, pin by digest, scan, build for two platforms',
    blocks: [
      { type: 'callout', tone: 'practice', title: 'Lab 4 setup: 35 minutes', text: "Prerequisites: Docker with buildx, trivy installed on the host (optional; skip the scan steps without it), network access to pull the registry:2 image. The registries run on loopback only. Not run when the guide was written; outputs are shapes." },
      { type: 'p', text: "Goal: run your own registry, push one image under two tags, read the digest, deploy by digest, scan the image from a tarball, and publish a two-platform image. You will observe two tags resolving to one digest, a docker run by digest, scan findings with a pass or fail exit code, and two platforms under one tag." },
      { type: 'list', ordered: true, items: [
        "Start registry:2 on 127.0.0.1:5000 and push an image under a commit-SHA tag and a version tag.",
        "List the repository with the registry API and read the manifest digest.",
        "Pull and run by digest. Then re-point a tag to different content and show the digest-pinned reference is unaffected.",
        "Save the image to a tarball, scan it with trivy, and check the exit code with the CI gate options.",
        "Create a docker-container builder, build for linux/amd64 and linux/arm64, push, and inspect the index.",
        "Clean up registries, builder and images.",
      ] },
      { type: 'code', lang: 'bash', caption: "Steps 1 and 2. A throwaway image, two tags, one push each, and the registry's own view.", source: r`mkdir -p ~/ctrlab/reg && cd ~/ctrlab/reg
printf 'FROM alpine:3.20\nRUN echo v1 > /version\nCMD ["cat", "/version"]\n' > Dockerfile
docker run -d --name reg -p 127.0.0.1:5000:5000 registry:2
docker build -t localhost:5000/demo:abc1234 -t localhost:5000/demo:1.0.0 .
docker push localhost:5000/demo:abc1234
docker push localhost:5000/demo:1.0.0
curl -s localhost:5000/v2/demo/tags/list
docker image inspect localhost:5000/demo:1.0.0 --format '{{index .RepoDigests 0}}'` },
      { type: 'code', lang: 'bash', caption: "Step 3, Break it on purpose. Rebuild with different content and push it over the same version tag (the local registry allows it). The tag now moves; a digest reference does not. Replace <digest> with the value printed above.", source: r`DIGEST=<digest>
printf 'FROM alpine:3.20\nRUN echo v2 > /version\nCMD ["cat", "/version"]\n' > Dockerfile
docker build -t localhost:5000/demo:1.0.0 . && docker push localhost:5000/demo:1.0.0
docker rmi localhost:5000/demo:1.0.0 localhost:5000/demo:abc1234
docker run --rm localhost:5000/demo:1.0.0
docker run --rm localhost:5000/demo@$DIGEST` },
      { type: 'code', lang: 'text', caption: "Expected shape (not run). The tag now serves the new content (v2); the digest reference still serves exactly what you first pushed (v1). This is why deployments pin digests and why immutable tags exist.", source: r`v2
v1` },
      { type: 'callout', tone: 'warning', title: 'Break it on purpose: the mutable tag', text: "Symptom: two docker run commands, one tag and one digest, print different versions, although both came from the same repository. Cause: a tag is a mutable pointer and the registry let it move; a digest is the hash of the content. Fix: on a hosted registry turn on tag immutability so the push over 1.0.0 is rejected, and deploy by digest. Prevention: tag by commit SHA and never reuse a tag." },
      { type: 'code', lang: 'bash', caption: "Step 4. Scan from a tarball so the scanner never touches the Docker socket. The second command uses the gate flags; read the exit code it echoes (0 means no HIGH or CRITICAL findings with a fix).", source: r`docker save localhost:5000/demo:1.0.0 -o demo.tar
trivy image --input demo.tar --severity HIGH,CRITICAL --ignore-unfixed
trivy image --input demo.tar --severity HIGH,CRITICAL --ignore-unfixed --exit-code 1 > /dev/null; echo "gate exit code: $?"` },
      { type: 'code', lang: 'bash', caption: "Step 5. Two platforms to a second local registry, then read the index and run the arm64 variant (needs QEMU emulation on an amd64 host; Docker Desktop includes it).", source: r`docker buildx create --name lab4 --driver docker-container --driver-opt network=host --use
docker run -d --name reg2 -p 127.0.0.1:5001:5000 registry:2
docker buildx build --platform linux/amd64,linux/arm64 -t localhost:5001/demo:multi --push .
docker buildx imagetools inspect localhost:5001/demo:multi | grep -E "Platform"
docker run --rm --platform linux/arm64 localhost:5001/demo:multi uname -m` },
      { type: 'code', lang: 'text', caption: "Expected shape (not run). Two Platform lines for one tag, and aarch64 from the arm64 run.", source: r`  Platform:  linux/amd64
  Platform:  linux/arm64
aarch64` },
      { type: 'code', lang: 'bash', caption: "Cleanup. Removes both registries, the builder and the temporary files.", source: r`docker rm -f reg reg2
docker buildx rm lab4
docker rmi localhost:5000/demo:1.0.0 localhost:5001/demo:multi 2>/dev/null
rm -rf ~/ctrlab/reg` },
    ],
  },
  {
    id: 'field-troubleshooting',
    title: 'Field troubleshooting: five container failures',
    blocks: [
      { type: 'p', text: "Each scenario follows the same loop: read the symptom, run three cheap commands, let each output rule something out, name the root cause, fix it, and add the prevention that stops the page from recurring. The commands are read-only." },
      { type: 'callout', tone: 'example', title: 'Incident 1: rollouts always take exactly 30 seconds per pod', text: "Symptom: deploys are slow and pods sit in Terminating, then disappear. First commands: (1) inspect the previous container's exit code; 137 means it was SIGKILLed after the grace period. (2) look at the process tree inside a running replica; if pid 1 is /bin/sh -c, the shell is swallowing SIGTERM. (3) grep SigCgt in /proc/1/status; if the SIGTERM bit (0x4000) is missing, pid 1 never installed a handler. Root cause: shell-form CMD or a wrapper script without exec, or a program that is pid 1 with no SIGTERM handler. Fix: exec-form CMD, end wrappers with exec, or run a tiny init such as tini. Prevention: a CI test that starts the container, sends docker stop with a short timeout and asserts exit code 0." },
      { type: 'code', lang: 'bash', caption: "First three commands for incident 1. Replace the pod and container names. No mutating calls.", source: r`kubectl get pod web-1 -o jsonpath='{.status.containerStatuses[0].lastState.terminated.exitCode}{"\n"}'
kubectl exec web-1 -- ps -o pid,args
kubectl exec web-1 -- grep SigCgt /proc/1/status` },
      { type: 'callout', tone: 'example', title: 'Incident 2: exec format error right after adding Arm nodes', text: "Symptom: pods scheduled to the new nodes crash with exec format error while old nodes are fine. First commands: (1) describe the pod to see the node and the exact error. (2) inspect the image index to see which platforms exist. (3) check the node architecture label. Root cause: the image was built for one platform (a laptop on Apple Silicon builds arm64) and run on another CPU. Fix: publish a multi-platform image with buildx --platform linux/amd64,linux/arm64 --push, using native builders or cross-compilation if QEMU is too slow. Prevention: CI builds and pushes the index, and a smoke test pulls it on each architecture." },
      { type: 'code', lang: 'bash', caption: "First three commands for incident 2.", source: r`kubectl describe pod web-2 | grep -E "Node:|Error|exec format"
docker buildx imagetools inspect registry.example.com/web:1.4.2 | grep Platform
kubectl get node <node-name> -L kubernetes.io/arch` },
      { type: 'callout', tone: 'example', title: 'Incident 3: container restarts every few hours, exit 137', text: "Symptom: restart count climbs, no error in the app log. First commands: (1) describe the pod: Last State Terminated, Reason OOMKilled, Exit Code 137 proves a memory kill. (2) read memory.events and memory.peak from the container's cgroup: oom_kill above zero and a peak near the limit confirm it. (3) look at the memory graph over a week. Root cause: a steady climb is a leak (unbounded cache, per-request state kept in a module-level dict); a step tracking traffic is a bigger working set. Fix: bound the cache or raise the limit with measured headroom. Prevention: alert at about 80 percent of the limit and soak-test for RSS growth." },
      { type: 'code', lang: 'bash', caption: "First three commands for incident 3. The cgroup files are read from inside the container.", source: r`kubectl describe pod web-3 | grep -A4 "Last State"
kubectl exec web-3 -- sh -c 'cat /sys/fs/cgroup/memory.events /sys/fs/cgroup/memory.peak /sys/fs/cgroup/memory.max'
kubectl top pod web-3 --containers` },
      { type: 'callout', tone: 'example', title: 'Incident 4: a secret was found in the registry image', text: "Symptom: a scanner or a colleague reports an API key readable from the image, although the Dockerfile deletes .env. First commands: (1) docker history --no-trunc shows the COPY and any ARG values. (2) save the image and list its layers to find the layer that holds the file. (3) search that layer's tar for the value. Root cause: COPY . . put .env into a committed layer, and the later rm only added a whiteout; or the key was passed as ARG and recorded in history. Fix: rotate the key now (assume it is public), add .env to .dockerignore, use a BuildKit secret mount, and republish clean images. Prevention: a secrets scan in CI over the built image and a .dockerignore review." },
      { type: 'code', lang: 'bash', caption: "First three commands for incident 4. Run them on a copy of the image, in a scratch directory.", source: r`docker history --no-trunc web:1.4.2 | grep -E "COPY|ARG|ENV"
mkdir -p /tmp/inspect && docker save web:1.4.2 | tar -x -C /tmp/inspect && ls /tmp/inspect
grep -rl "AKIA" /tmp/inspect 2>/dev/null | head` },
      { type: 'callout', tone: 'example', title: 'Incident 5: API cannot reach the database, but only on first start', text: "Symptom: the api container crashes with connection refused, restarts, and then works. First commands: (1) read the api logs for the host name in the error. If it says localhost, the URL is wrong (localhost is the container itself). (2) check the database container's health status and when it became ready. (3) resolve the service name from inside the api container. Root cause: either the URL uses localhost instead of the service name, or start order was treated as readiness. Fix: use db as the host, add a pg_isready healthcheck with depends_on condition service_healthy, and make the app retry with backoff. Prevention: a cold-start test in CI that stops the database mid-run and expects recovery." },
      { type: 'code', lang: 'bash', caption: "First three commands for incident 5, using compose service names.", source: r`docker compose logs api | grep -i -E "refused|could not connect" | head -3
docker compose ps db --format '{{.Service}} {{.Health}}'
docker compose exec api getent hosts db` },
    ],
  },
  {
    id: 'scope-and-next-steps',
    title: 'What this guide leaves out, and where to go next',
    blocks: [
      { type: 'p', text: "This guide covers the single-host container: how images are built and stored, how to build fast and small, how to run a process safely, and what the runtime does. It deliberately stops before orchestration. Kubernetes scheduling, networking (CNI, Services, Ingress), storage classes and admission control are separate subjects, and a Kubernetes chapter should be read with the cgroup and signal facts here in mind. It also does not cover Windows containers, image signing and provenance (cosign, SLSA attestations), rootless Docker setup in detail, or building your own OCI images without a Dockerfile." },
      { type: 'list', items: [
        "Read the OCI image spec and runtime spec end to end once; they are short and answer most questions about what an image or container is.",
        "Try rootless mode and a sandbox runtime (gVisor) on a spare machine and measure what breaks, to feel the isolation trade-offs first-hand.",
        "Sign and verify one image with cosign, and add an SBOM to a build, before deciding what your supply-chain policy should be.",
        "Move one of your lab services into a local Kubernetes cluster (kind) and set the same securityContext shown here, then check the pod behaves under read-only root.",
      ] },
    ],
  },
  ],
  sources: [
    { title: 'Docker: Building best practices', url: 'https://docs.docker.com/build/building/best-practices/', note: 'Opened. Source for multi-stage advice, apt-get update with install in one RUN, digest pinning with Dependabot, exec-form CMD, .dockerignore and USER guidance.' },
    { title: 'Docker: Multi-stage builds', url: 'https://docs.docker.com/build/building/multi-stage/', note: 'Opened. Source for named stages, COPY --from, --target, and BuildKit skipping unused stages.' },
    { title: 'Docker: Multi-platform builds', url: 'https://docs.docker.com/build/building/multi-platform/', note: 'Opened. Source for manifest lists, the three build strategies, and the containerd image store being the default in Docker Desktop and Engine 29.0 and later.' },
    { title: 'Docker Engine security', url: 'https://docs.docker.com/engine/security/', note: 'Opened. Source for namespaces, cgroups, default capabilities, rootless mode and the daemon attack surface.' },
    { title: 'OCI image spec: layers', url: 'https://github.com/opencontainers/image-spec/blob/main/layer.md', note: 'Opened. Source for layer media types and whiteout files (.wh. prefix, .wh..wh..opq).' },
    { title: 'OCI runtime spec: config.json', url: 'https://github.com/opencontainers/runtime-spec/blob/main/config.md', note: 'Opened. Source for the root, process, mounts and linux fields shown in the config.json excerpt.' },
    { title: 'pid_namespaces(7)', url: 'https://man7.org/linux/man-pages/man7/pid_namespaces.7.html', note: 'Opened. Source for signal handling of init in a pid namespace and orphan reparenting.' },
    { title: 'Kubernetes: Pod lifecycle', url: 'https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/', note: 'Opened. Source for SIGTERM on deletion, the 30 second default grace period and SIGKILL afterwards.' },
    { title: 'Kubernetes: Resource management for pods and containers', url: 'https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/', note: 'Opened. Source for CPU limits enforced by throttling and memory limits enforced reactively by OOM kills.' },
  ],
}
