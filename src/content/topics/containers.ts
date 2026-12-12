import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'containers',
  number: 7,
  title: 'Containers & Docker',
  tier: 'Tier 2 · Infrastructure & DevOps',
  emoji: '📦',
  blurb: 'Layers, multi-stage builds, hardening, runtimes.',
  chains: [
    // ───────────────────────── A. Layers and build cache ─────────────────────────
    {
      id: 'ctr-layers-cache',
      title: 'Image layers and build cache order',
      level: 'warmup',
      setup:
        'The interviewer is a platform engineer whose CI builds of a FastAPI service take six minutes, even for a one-line change. She wants to see how you think about layers.',
      steps: [
        {
          id: 'ctr-layers-cache-1',
          kind: 'open',
          interviewer:
            'Every push rebuilds our FastAPI image from scratch, and pip install takes four of the six minutes. Explain how image layers and the build cache work, and how you would restructure the Dockerfile.',
          modelAnswer:
            "An image is a stack of read-only layers, one per filesystem-changing instruction, and the runtime mounts them with a union filesystem like overlayfs and adds a thin writable layer on top. The build cache keys each step on the instruction plus its inputs. For COPY, that means a checksum of the files being copied. The moment one step misses the cache, **every step after it is rebuilt**.\n\nSo order matters: least-changing things first, most-changing last. I would copy only `requirements.txt`, run `pip install`, and only then copy the application source. Then a code-only change reuses the dependency layer and the build drops from minutes to seconds. The install layer is rebuilt only when requirements change.\n\nI would also add a `.dockerignore` so `.git`, virtualenvs and test data don't enter the build context and don't churn the `COPY . .` checksum. Pinning dependencies in a lock file helps the cache stay honest too.\n\nTo verify, I'd run the build twice with a one-line source change and read the output: the pip step should say CACHED. In CI I'd also track build duration per pipeline, since local layer cache doesn't exist on ephemeral runners, which is a separate problem I would solve with a registry cache.",
          keyPoints: [
            'Layers are read-only, stacked with a union filesystem plus a writable top layer',
            'Cache key is the instruction plus its inputs; a miss invalidates all later steps',
            'Copy the dependency manifest first, install, then copy the source',
            'Uses .dockerignore to keep the build context stable',
            'Notes ephemeral CI runners lose the local cache',
          ],
          code: {
            lang: 'bash',
            caption: 'Dockerfile ordered from least to most frequently changing.',
            source:
              'FROM python:3.12-slim\nWORKDIR /app\nCOPY requirements.txt .\nRUN pip install --no-cache-dir -r requirements.txt\nCOPY app/ app/\nCMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]',
          },
        },
        {
          id: 'ctr-layers-cache-2',
          kind: 'mcq',
          bridge: 'Good. Let me check you can predict what the cache actually does with that layout.',
          interviewer:
            'With the reordered Dockerfile (COPY requirements.txt, RUN pip install, COPY app/), you change one line in app/main.py and rebuild on the same machine. What is rebuilt?',
          options: [
            {
              text: 'Everything from FROM onward, because the context changed',
              why: 'The cache is checked per step, not per context. Steps before the changed COPY have unchanged inputs and are reused.',
            },
            {
              text: 'The COPY app/ layer and every layer after it',
              why: 'Correct. The COPY app/ step has a new input checksum, so it and every later step is rebuilt, while the earlier pip install layer is reused.',
            },
            {
              text: 'Only the final CMD layer',
              why: 'CMD only sets metadata and rarely matters here. The changed COPY step is the first miss and the cache cannot skip it.',
            },
            {
              text: 'Nothing, because Docker caches by image tag',
              why: 'The build cache is keyed by instruction and inputs, not by tag. A changed file always changes the COPY step.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'ctr-layers-cache-3',
          kind: 'code-bug',
          bridge: 'Right. Here is the Dockerfile the original author wrote. Find the line responsible for the six-minute builds.',
          interviewer: 'Which line defeats the dependency cache?',
          code: {
            lang: 'bash',
            source:
              'FROM python:3.12-slim\nWORKDIR /app\nCOPY . .\nRUN pip install --no-cache-dir -r requirements.txt\nCMD ["uvicorn", "app.main:app", "--host", "0.0.0.0"]',
          },
          bugLines: [3],
          explanation:
            'COPY . . brings in the whole source tree before the install step, so any edited file changes the checksum of that layer and invalidates the pip install layer after it. Copy requirements.txt alone first, install, then copy the rest.',
          fixedSource:
            'FROM python:3.12-slim\nWORKDIR /app\nCOPY requirements.txt .\nRUN pip install --no-cache-dir -r requirements.txt\nCOPY . .\nCMD ["uvicorn", "app.main:app", "--host", "0.0.0.0"]',
        },
        {
          id: 'ctr-layers-cache-4',
          kind: 'open',
          bridge: 'Exactly. Now a related trap a teammate hit: the image is huge even though they clean up.',
          interviewer:
            'A teammate downloads a 500 MB tarball in one RUN, extracts it, and deletes the tarball in a later RUN. The image is still over 500 MB bigger than expected. Why, and how do you fix it? While you are at it, when would you use ADD instead of COPY?',
          modelAnswer:
            "Layers are additive. Deleting a file in a later layer doesn't remove the bytes from the earlier layer, it only adds a whiteout marker that hides the file in the merged view. The image still ships and stores both. So the tarball is carried in layer N even though layer N+1 says it's gone.\n\nThe fix is to download, extract and delete in the **same RUN**, so the layer is committed only after cleanup, or better, to use a multi-stage build and copy just the extracted result into the final stage. The same applies to `apt-get` lists: run `apt-get update`, install and remove lists in a single RUN.\n\nOn COPY versus ADD: I default to COPY because it does exactly one thing. ADD also auto-extracts local tar archives and can fetch remote URLs, which is surprising behavior and a supply-chain smell for remote fetches, since there is no checksum unless you specify one. I would use ADD only when I deliberately want local tar auto-extraction. Otherwise, I'd use `curl` with a pinned checksum in a RUN step.\n\nI would check with `docker history` or a tool like dive to see which layer holds the weight.",
          keyPoints: [
            'Later deletes only add a whiteout; earlier layers still carry the bytes',
            'Download, extract and clean in a single RUN or use a multi-stage build',
            'COPY is explicit; ADD auto-extracts local tars and can fetch URLs',
            'Prefers COPY, with a checksum-verified curl for remote files',
            'Inspects layers with docker history or dive',
          ],
          code: {
            lang: 'bash',
            caption: 'One RUN so the tarball never lands in a committed layer.',
            source:
              'RUN curl -fsSL https://example.com/tool.tar.gz -o /tmp/tool.tar.gz \\\n && echo "<sha256>  /tmp/tool.tar.gz" | sha256sum -c - \\\n && tar -xzf /tmp/tool.tar.gz -C /opt \\\n && rm /tmp/tool.tar.gz',
          },
        },
      ],
      takeaway:
        'Layers only add. Order instructions from stable to volatile, keep deletes in the same RUN that created the files, and prefer COPY over ADD.',
    },

    // ───────────────────────── B. CMD, ENTRYPOINT, signals ─────────────────────────
    {
      id: 'ctr-cmd-signals',
      title: 'CMD, ENTRYPOINT, exec form and signals',
      level: 'warmup',
      setup:
        'The interviewer has seen containers take ten seconds to stop and then die with exit code 137. She wants the story behind it.',
      steps: [
        {
          id: 'ctr-cmd-signals-1',
          kind: 'open',
          interviewer:
            'Our FastAPI container takes about ten seconds to stop on docker stop, and in Kubernetes pods hang in Terminating until they are killed. The Dockerfile ends with CMD uvicorn app.main:app --host 0.0.0.0. What is going on, and what is the difference between CMD and ENTRYPOINT?',
          modelAnswer:
            "That line is **shell form**, so Docker runs it as `/bin/sh -c 'uvicorn ...'`. The shell becomes PID 1 and uvicorn is its child. `docker stop` sends SIGTERM to PID 1, and a typical `sh` doesn't forward it, so uvicorn never starts its graceful shutdown. After the grace period, which is ten seconds by default for Docker, the runtime sends SIGKILL, and we see exit code 137. Kubernetes behaves the same way with `terminationGracePeriodSeconds`, which defaults to 30 seconds.\n\nThe fix is **exec form**, a JSON array: `CMD [\"uvicorn\", \"app.main:app\", \"--host\", \"0.0.0.0\"]`. Then uvicorn is PID 1 and gets the signal directly. If a wrapper script is needed, it must end with `exec uvicorn ...`. PID 1 also has special kernel signal semantics and must reap zombies, so for apps that spawn children I'd add `tini` or run with `--init`.\n\nENTRYPOINT is the fixed executable, and CMD is the default arguments, which `docker run` can override. A common pattern is ENTRYPOINT for the binary and CMD for default flags. I'd verify by timing `docker stop` and checking the exit code is 0, not 137.",
          keyPoints: [
            'Shell form wraps the command in sh -c, so the shell is PID 1',
            'SIGTERM is not forwarded, so the runtime escalates to SIGKILL (137)',
            'Fix with exec form or exec in a wrapper script',
            'PID 1 needs signal handling and zombie reaping; tini or --init helps',
            'ENTRYPOINT is the executable, CMD is overridable default arguments',
          ],
          code: {
            lang: 'bash',
            caption: 'Exec form makes uvicorn PID 1 so SIGTERM reaches it.',
            source:
              'FROM python:3.12-slim\nWORKDIR /app\nCOPY . .\nENTRYPOINT ["uvicorn"]\nCMD ["app.main:app", "--host", "0.0.0.0", "--port", "8000"]',
          },
        },
        {
          id: 'ctr-cmd-signals-2',
          kind: 'oneword',
          bridge: 'Yes, that matches what we saw in the logs. Quick check on the mechanics.',
          interviewer: 'Which signal does docker stop send first, before it falls back to SIGKILL?',
          accepted: ['SIGTERM', 'TERM', '15', 'signal 15'],
          explanation:
            'docker stop sends SIGTERM (by default) to PID 1 in the container, waits for the grace period, then sends SIGKILL. An app that handles SIGTERM can finish in-flight requests and exit cleanly.',
        },
        {
          id: 'ctr-cmd-signals-3',
          kind: 'code-fill',
          bridge: 'Good. Now write the safe layout where the image fixes the binary and callers can change the flags.',
          interviewer: 'Fill in the two instructions.',
          lang: 'bash',
          template:
            '___ ["uvicorn", "app.main:app"]\n___ ["--host", "0.0.0.0", "--port", "8000"]',
          blanks: [['ENTRYPOINT'], ['CMD']],
          explanation:
            'In exec form, CMD is appended to ENTRYPOINT as default arguments, and arguments after the image name in docker run replace CMD but keep ENTRYPOINT. So docker run myapi --port 9000 would run uvicorn app.main:app --port 9000 (replacing the default flags).',
        },
        {
          id: 'ctr-cmd-signals-4',
          kind: 'code-bug',
          bridge: 'Fine. Last one: the team added a startup script for migrations and the slow stop came back.',
          interviewer: 'This script is the container ENTRYPOINT. Which line brings the slow shutdown back?',
          code: {
            lang: 'bash',
            source:
              '#!/bin/sh\nset -e\nalembic upgrade head\nuvicorn app.main:app --host 0.0.0.0 --port 8000',
          },
          bugLines: [4],
          explanation:
            'Without exec, the shell stays as PID 1 and uvicorn runs as its child, so SIGTERM goes to the shell, which does not forward it. Using exec replaces the shell process with uvicorn so the signal reaches the app.',
          fixedSource:
            '#!/bin/sh\nset -e\nalembic upgrade head\nexec uvicorn app.main:app --host 0.0.0.0 --port 8000',
        },
      ],
      takeaway:
        'Use exec form so your app is PID 1 and receives SIGTERM. In wrapper scripts, finish with exec. ENTRYPOINT is the program, CMD is its default arguments.',
    },

    // ───────────────────────── C. Multi-stage and base images ─────────────────────────
    {
      id: 'ctr-multistage-base',
      title: 'Multi-stage builds and choosing a base image',
      level: 'core',
      setup:
        'The interviewer is reviewing your naive Dockerfile for the FastAPI app. The image is over a gigabyte and includes compilers.',
      steps: [
        {
          id: 'ctr-multistage-base-1',
          kind: 'open',
          interviewer:
            'Your FastAPI image is over 1 GB and contains gcc and build headers that the running service never uses. How would you restructure the build?',
          modelAnswer:
            "I'd use a **multi-stage build**. The first stage, the builder, has compilers and headers. It creates a virtualenv, or builds wheels, and installs dependencies. The final stage starts from a clean slim base and copies only the finished virtualenv and the application code with `COPY --from=builder`. Build tools never reach the shipped image, so it is smaller and has fewer packages to patch and fewer things for an attacker to use.\n\nBecause only the last stage is tagged, layers from earlier stages are not part of the image. They still sit in the build cache, which helps rebuild speed. I'd keep the dependency install in its own step above the source copy so the cache works, and I'd pin the Python minor version in both stages so the venv matches the interpreter.\n\nThe trade-offs are slightly more Dockerfile complexity and the need to keep builder and runtime base images compatible, especially libc. I'd also use named stages so I can build a `test` target in CI from the same file, using `--target`.\n\nI'd measure with `docker images` and `docker history` for size, and compare cold and warm build times.",
          keyPoints: [
            'Builder stage holds compilers; final stage is a clean runtime base',
            'COPY --from=builder moves only the venv or wheels and app code',
            'Smaller image and smaller attack surface',
            'Builder and runtime must share compatible Python and libc',
            'Named stages allow --target for test or debug builds',
          ],
          code: {
            lang: 'bash',
            caption: 'Builder installs into a venv; runtime copies only the venv and code.',
            source:
              'FROM python:3.12-slim AS builder\nRUN apt-get update && apt-get install -y --no-install-recommends build-essential \\\n && rm -rf /var/lib/apt/lists/*\nRUN python -m venv /opt/venv\nENV PATH="/opt/venv/bin:$PATH"\nCOPY requirements.txt .\nRUN pip install --no-cache-dir -r requirements.txt\n\nFROM python:3.12-slim\nCOPY --from=builder /opt/venv /opt/venv\nENV PATH="/opt/venv/bin:$PATH"\nWORKDIR /app\nCOPY app/ app/\nCMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]',
          },
        },
        {
          id: 'ctr-multistage-base-2',
          kind: 'code-fill',
          bridge: 'Good. Let me see the two keywords that make the stages work.',
          interviewer: 'Complete the stage name and the cross-stage copy.',
          lang: 'bash',
          template:
            'FROM python:3.12-slim ___ builder\nRUN python -m venv /opt/venv\nENV PATH="/opt/venv/bin:$PATH"\nCOPY requirements.txt .\nRUN pip install --no-cache-dir -r requirements.txt\n\nFROM python:3.12-slim\nCOPY ___=builder /opt/venv /opt/venv\nENV PATH="/opt/venv/bin:$PATH"',
          blanks: [['AS', 'as'], ['--from']],
          explanation:
            'FROM image AS name labels a stage, and COPY --from=name copies files out of that stage into the current one. Only the final stage becomes the image unless you choose another with --target.',
        },
        {
          id: 'ctr-multistage-base-3',
          kind: 'mcq',
          bridge: 'A colleague suggests Alpine to shrink it further. What is the main risk for a Python service?',
          interviewer: 'Which is the biggest practical pitfall of using Alpine as the base for a Python app?',
          options: [
            {
              text: 'Alpine uses musl instead of glibc, so manylinux wheels do not apply and packages without musllinux wheels compile from source',
              why: 'Correct. manylinux wheels target glibc. Many popular packages now publish musllinux wheels, but the ones that do not force a source build (slow builds, extra toolchain), and there can be subtle behavior differences, including DNS or performance quirks. Check your dependency list before committing.',
            },
            {
              text: 'Alpine has no package manager, so nothing can be installed',
              why: 'Alpine ships apk, a fast package manager. The issue is libc compatibility, not the absence of package management.',
            },
            {
              text: 'Alpine images are always larger than Debian slim images',
              why: 'Alpine base images are typically smaller. The savings can vanish once you add build tools and compile from source, but the base itself is small.',
            },
            {
              text: 'Alpine cannot run Python 3',
              why: 'Python runs on Alpine, and official python alpine images exist. The trouble is compiled dependencies and musl differences.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'ctr-multistage-base-4',
          kind: 'open',
          bridge: 'Fair. So compare the options and give me a recommendation, including how you debug the smallest one.',
          interviewer:
            'Choose between python slim, Alpine and distroless for production. What would you pick, and how do you debug a container that has no shell?',
          modelAnswer:
            "My default is **slim Debian** for most Python services: glibc, so wheels just work, a reasonable size, and security patches arrive regularly. I avoid Alpine for Python unless there are no compiled dependencies and I've measured a benefit, because musl brings build time and compatibility surprises.\n\nFor hardened production I move to **distroless**. It has no shell, no package manager and fewer packages, so there is less to scan and less for an attacker to use after a compromise. The cost is debuggability and that you can't `docker exec` into a shell. The standard answers are ephemeral debug containers in Kubernetes with `kubectl debug`, which attaches a tool-rich container sharing the target's process namespace, or building a separate debug variant of the image from the same Dockerfile target. Some distroless images publish a debug tag with busybox for exactly that reason.\n\nSo I'd recommend: slim for development and as the builder, distroless with non-root for production, and a documented debug procedure before it ships. I'd measure image size, CVE counts from Trivy, and cold build time for each choice and keep the numbers in a table.",
          keyPoints: [
            'Slim Debian is the pragmatic default: glibc and wheel compatibility',
            'Alpine only when no compiled deps and measured benefit',
            'Distroless removes shell and package manager, shrinking attack surface',
            'Debug distroless with kubectl debug ephemeral containers or a debug variant',
            'Backs the choice with size, CVE count and build time measurements',
          ],
          code: {
            lang: 'bash',
            caption: 'Attach a debug container to a shell-less pod.',
            source:
              'kubectl debug -it pod/api-7d9f8 --image=busybox:1.36 --target=api -- sh',
          },
        },
      ],
      takeaway:
        'Build in a fat stage, ship from a lean one. Default to slim for glibc compatibility, move to distroless for production, and plan how you will debug it.',
    },

    // ───────────────────────── D. Reproducibility and context ─────────────────────────
    {
      id: 'ctr-repro-context',
      title: 'Build context, secrets and reproducible builds',
      level: 'core',
      setup:
        'The interviewer is a security-minded tech lead. A previous incident involved an image pushed to a registry with a .env file inside.',
      steps: [
        {
          id: 'ctr-repro-context-1',
          kind: 'open',
          interviewer:
            'Walk me through what the build context is, why .dockerignore matters, and what you would do to make an image build reproducible.',
          modelAnswer:
            "The build context is the set of files the client sends to the builder, usually the directory you pass to `docker build`. COPY can only see files in it. Without a `.dockerignore`, `.git`, virtualenvs, `node_modules`, test artifacts and `.env` files all get sent. That slows builds, breaks cache because noise changes the `COPY . .` checksum, and in the worst case leaks secrets into a layer that anyone who can pull the image can read.\n\nFor reproducibility, I'd pin at three levels. Base images by **digest**, for example `python:3.12-slim@sha256:...`, because tags are mutable pointers. Language dependencies with a lock file and hashes where practical. OS packages are harder, since apt versions drift, so I'd pin versions only where it matters and accept that bit-for-bit reproducibility is rare, and aim for reproducible enough with an SBOM recording what shipped.\n\nThe trade-off of digest pinning is that you stop receiving base image patches automatically, so I'd pair it with Renovate or Dependabot opening PRs that bump the digest, plus a scheduled rebuild. Build secrets go through `--mount=type=secret`, never ARG or COPY.",
          keyPoints: [
            'Build context is what is sent to the builder; COPY only sees it',
            '.dockerignore excludes .git, .env, venvs and speeds builds and cache',
            'Pins base images by digest because tags are mutable',
            'Lock files for dependencies; accepts OS package drift',
            'Automated digest bump PRs so pinning does not freeze security patches',
            'Uses BuildKit secret mounts rather than ARG or COPY for secrets',
          ],
          code: {
            lang: 'text',
            caption: '.dockerignore for a FastAPI repo.',
            source:
              '.git\n.venv\n__pycache__/\n*.pyc\n.pytest_cache\n.env\n.env.*\ntests/\n*.md\nDockerfile\n.dockerignore',
          },
        },
        {
          id: 'ctr-repro-context-2',
          kind: 'mcq',
          bridge: 'Good. Here is a deployment question that shows why pinning matters.',
          interviewer:
            'Production runs myapi:latest. A bad release goes out and you need to roll back right now. What is the core problem with relying on latest?',
          options: [
            {
              text: 'latest is a mutable tag, so you cannot reliably tell which build is running or restore the previous one',
              why: 'Correct. latest is just a pointer that moves on every push. Nodes may have cached different versions, and the previous build no longer has a stable name to roll back to.',
            },
            {
              text: 'latest is slower to pull than other tags',
              why: 'Tag names do not affect pull speed. Pull time depends on layer size and what is already cached.',
            },
            {
              text: 'Docker refuses to deploy the latest tag to production',
              why: 'Docker has no such rule. The tag is accepted but it carries no information about what content it points to.',
            },
            {
              text: 'latest always refers to the oldest image in the repository',
              why: 'It is only whatever was last pushed without another tag, not the oldest. Its meaning is by convention, not enforced.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'ctr-repro-context-3',
          kind: 'oneword',
          bridge: 'Right. So what do you pin to when a tag is not trustworthy?',
          interviewer: 'What is the name for the immutable sha256 content address of an image manifest that you can pin in a FROM line or deployment?',
          accepted: ['digest', 'image digest', 'sha256 digest', 'manifest digest', 'content digest'],
          explanation:
            'A digest (sha256:...) is derived from the manifest content, so it always refers to exactly the same image, unlike a tag which can be re-pointed. Deployments pinned to a digest are reproducible and auditable.',
        },
        {
          id: 'ctr-repro-context-4',
          kind: 'code-bug',
          bridge: 'Now, the incident I mentioned. A developer thought they had removed the secret.',
          interviewer: 'This Dockerfile still leaks .env to anyone who pulls the image. Which line is the problem?',
          code: {
            lang: 'bash',
            source:
              'FROM python:3.12-slim\nWORKDIR /app\nCOPY . .\nRUN rm -f .env\nRUN pip install --no-cache-dir -r requirements.txt',
          },
          bugLines: [3, 4],
          explanation:
            'COPY . . writes .env into a committed layer, and rm in a later layer only hides it with a whiteout; the bytes remain in the earlier layer and can be extracted. Exclude .env with .dockerignore so it is never copied, and pass real secrets at runtime or with BuildKit secret mounts.',
          fixedSource:
            '# .dockerignore contains: .env\nFROM python:3.12-slim\nWORKDIR /app\nCOPY . .\nRUN pip install --no-cache-dir -r requirements.txt',
        },
      ],
      takeaway:
        'Keep secrets and junk out of the build context, pin bases by digest with automated bumps, and remember that deleting a file in a later layer does not remove it from the image.',
    },

    // ───────────────────────── E. Hardening ─────────────────────────
    {
      id: 'ctr-hardening',
      title: 'Hardening: non-root, read-only, capabilities',
      level: 'core',
      setup:
        'A security review flagged your FastAPI container: it runs as root with a writable filesystem and the full default capability set.',
      steps: [
        {
          id: 'ctr-hardening-1',
          kind: 'open',
          interviewer:
            'The security team wants the API container hardened. What would you change, and what does each change actually protect against?',
          modelAnswer:
            "I'd work through it as defense in depth, assuming an attacker already has code execution in the app.\n\n**Non-root user**: create a numeric UID in the image and set `USER 10001`. Root in a container is still root on the kernel interface, so a breakout or a bad bind mount is far worse as root. **Read-only root filesystem** with `--read-only` and a `tmpfs` for `/tmp`, so an attacker can't drop or modify binaries and malware can't persist. **Drop all capabilities** with `--cap-drop=ALL` and add back only what's needed, usually nothing for an HTTP API on a high port. **no-new-privileges** to stop setuid binaries from escalating. And never `--privileged`.\n\nAround that, a minimal distroless base, so there is no shell or package manager to use, and the default seccomp profile left on.\n\nThe trade-off is that apps that write to disk break, so I find those paths and give them a tmpfs or volume. I'd verify by running the container with those flags in CI and hitting the health endpoint, then confirm with `docker inspect` and a failing write attempt. In Kubernetes, the same settings go in `securityContext`.",
          keyPoints: [
            'Non-root numeric UID limits damage from compromise or breakout',
            'Read-only root filesystem with tmpfs for scratch paths',
            'Drop all capabilities and add back only what is needed',
            'no-new-privileges and never --privileged',
            'Minimal base and default seccomp profile',
            'Maps to Kubernetes securityContext',
          ],
          code: {
            lang: 'yaml',
            caption: 'The same hardening expressed as a Kubernetes securityContext.',
            source:
              'securityContext:\n  runAsNonRoot: true\n  runAsUser: 10001\n  readOnlyRootFilesystem: true\n  allowPrivilegeEscalation: false\n  capabilities:\n    drop: ["ALL"]\n  seccompProfile:\n    type: RuntimeDefault',
          },
        },
        {
          id: 'ctr-hardening-2',
          kind: 'code-fill',
          bridge: 'Good. Show me the docker run flags for that.',
          interviewer: 'Fill in the flags that make the root filesystem read-only and remove every capability.',
          lang: 'bash',
          template:
            'docker run -d --___ --tmpfs /tmp \\\n  --cap-drop ___ \\\n  --security-opt no-new-privileges \\\n  --user 10001:10001 -p 8000:8000 myapi:1.4.2',
          blanks: [['read-only'], ['ALL', 'all']],
          explanation:
            '--read-only mounts the container root filesystem read-only, and --tmpfs gives a writable in-memory scratch space. --cap-drop ALL removes every Linux capability from the default set, which an unprivileged HTTP service on a high port does not need.',
        },
        {
          id: 'ctr-hardening-3',
          kind: 'mcq',
          bridge: 'A CI engineer wants to build images inside a container and asks to mount /var/run/docker.sock into it.',
          interviewer: 'Why is mounting the Docker socket into a container dangerous?',
          options: [
            {
              text: 'It only exposes a read-only list of running containers',
              why: 'The socket is the full Docker API, not a read-only view. Mounting it as read-only at the filesystem level does not restrict the API calls.',
            },
            {
              text: 'Anything with the socket can ask the daemon to start a privileged container with the host filesystem mounted, which is effectively root on the host',
              why: 'Correct. The Docker daemon runs as root, so API access means you can create containers with arbitrary mounts and privileges and escape isolation.',
            },
            {
              text: 'It makes the container network slower',
              why: 'The socket is a Unix socket for API calls. It has no meaningful effect on the container data path.',
            },
            {
              text: 'It breaks image layer caching',
              why: 'Cache behavior is unrelated. The concern is privilege, not performance.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'ctr-hardening-4',
          kind: 'open',
          bridge: 'Exactly. So how do you build images in CI without that socket, and what else limits blast radius?',
          interviewer:
            'How would you build images in CI without mounting the host Docker socket, and what other layers of isolation would you add for running untrusted workloads?',
          modelAnswer:
            "For builds, I'd avoid handing a build job the host daemon. Options: **rootless BuildKit** or buildah (Kaniko too, though check its maintenance status, since the upstream project was archived), which build from a Dockerfile without a privileged daemon, or ephemeral VM-based runners where the Docker daemon is isolated and thrown away after the job. Hosted CI runners already use throwaway VMs. Docker-in-Docker needs `--privileged`, so it's only slightly better than the socket unless the host is disposable. I'd pick based on the threat model, and for untrusted pull request builds I'd prefer ephemeral VMs.\n\nFor running untrusted workloads, containers share the host kernel, so a kernel bug can break out. I'd add **user namespaces or rootless mode** so root in the container maps to an unprivileged host user, a tight seccomp profile and AppArmor or SELinux, and for really untrusted code a sandboxed runtime like gVisor or Kata Containers, or Firecracker microVMs, which put a user-space kernel or a hypervisor boundary in the path.\n\nThe cost is performance and compatibility, so I'd only use the heavier options where the threat model justifies it.",
          keyPoints: [
            'Avoid host socket and privileged DinD for untrusted builds',
            'Rootless BuildKit, Kaniko or buildah, or ephemeral VM runners',
            'User namespaces or rootless mode to map root to an unprivileged host user',
            'Seccomp and AppArmor or SELinux profiles',
            'Sandboxed runtimes (gVisor, Kata, Firecracker) for untrusted code, with a cost trade-off',
          ],
        },
      ],
      takeaway:
        'Assume compromise: non-root, read-only filesystem, no capabilities, no new privileges. Never hand out the Docker socket, because it is root on the host.',
    },

    // ───────────────────────── F. Networking ─────────────────────────
    {
      id: 'ctr-networking',
      title: 'Container networking: bridge, host, overlay',
      level: 'core',
      setup:
        'You are debugging a local docker compose stack with the API, Postgres and Redis. The API cannot reach the database.',
      steps: [
        {
          id: 'ctr-networking-1',
          kind: 'open',
          interviewer:
            'Describe the main Docker network drivers and when you would use each. Include how a published port reaches a container.',
          modelAnswer:
            "**Bridge** is the default on a single host. Each container gets its own network namespace and a virtual ethernet pair connected to a Linux bridge, with NAT for outbound traffic. **Host** removes the namespace boundary, so the container shares the host's network stack. There's no NAT overhead and no port mapping, but also no isolation and port conflicts, so I'd use it only for special cases like network tooling or very high-throughput proxies. **None** gives no networking. **Overlay** builds a VXLAN-based network across multiple hosts, which is what Swarm uses. In Kubernetes you don't choose these; a CNI plugin provides pod networking instead.\n\nFor a published port like `-p 8000:8000`, Docker sets up NAT rules on the host, DNAT in iptables or nftables, plus a userland proxy in some setups, so traffic arriving on the host port is forwarded to the container's IP. Two gotchas: these rules are inserted ahead of host firewall tools like ufw, so ufw may not block a published port, and publishing binds to all interfaces by default. I'd bind to `127.0.0.1:` when only local access is needed.\n\nFor service-to-service traffic, I use a user-defined bridge, where containers resolve each other by name through Docker's embedded DNS.",
          keyPoints: [
            'Bridge: per-container namespace, veth pair, NAT; the default on one host',
            'Host: shares host network stack, no isolation, no port mapping',
            'Overlay: multi-host VXLAN networking; Kubernetes uses CNI instead',
            'Published ports use NAT rules and bind to all interfaces by default',
            'User-defined bridges give name-based DNS between containers',
          ],
          code: {
            lang: 'bash',
            caption: 'Publish only on loopback; talk to the DB over a private network.',
            source:
              'docker network create appnet\ndocker run -d --name db --network appnet -e POSTGRES_PASSWORD=dev postgres:16\ndocker run -d --name api --network appnet -p 127.0.0.1:8000:8000 myapi:1.4.2',
          },
        },
        {
          id: 'ctr-networking-2',
          kind: 'mcq',
          bridge: 'Good. Now a subtle one that trips people up in compose files.',
          interviewer:
            'On the legacy default bridge network containers cannot reach each other by name, but on a user-defined bridge they can. Why?',
          options: [
            {
              text: 'User-defined bridges provide automatic DNS resolution of container names through Docker embedded DNS; the default bridge does not',
              why: 'Correct. Name-based discovery is a feature of user-defined networks, which is why compose creates one for each project.',
            },
            {
              text: 'The default bridge blocks all container-to-container traffic',
              why: 'Containers on the default bridge can talk by IP address. What is missing is name resolution, not connectivity.',
            },
            {
              text: 'User-defined bridges use the host network stack',
              why: 'That describes the host driver. User-defined bridges still use separate namespaces and a virtual bridge.',
            },
            {
              text: 'Names only resolve if you publish a port with -p',
              why: 'Published ports are for traffic from outside the Docker host. Container-to-container traffic on the same network does not need them.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'ctr-networking-3',
          kind: 'code-bug',
          bridge: 'Right. So here is the compose file for the broken stack.',
          interviewer: 'The API logs connection refused to the database. Which line is the bug?',
          code: {
            lang: 'yaml',
            source:
              'services:\n  api:\n    build: .\n    environment:\n      DATABASE_URL: postgresql://app:secret@localhost:5432/app\n    ports:\n      - "8000:8000"\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: secret',
          },
          bugLines: [5],
          explanation:
            'Inside the api container, localhost is the container own loopback interface, where nothing listens on 5432. Compose puts both services on a shared network, so the host name should be the service name db.',
          fixedSource:
            'services:\n  api:\n    build: .\n    environment:\n      DATABASE_URL: postgresql://app:secret@db:5432/app\n    ports:\n      - "8000:8000"\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: secret',
        },
        {
          id: 'ctr-networking-4',
          kind: 'open',
          bridge: 'That was it. One more: it fails only on startup, then works after a restart.',
          interviewer:
            'After fixing the host name, the API still crashes on the first start because Postgres is not ready yet. How do you handle that properly, and what would you not rely on?',
          modelAnswer:
            "Container start order is not readiness. `depends_on` alone only waits for the db container to be started, not for Postgres to accept connections, which takes a few seconds on first init.\n\nThere are two layers of fix. In compose, I give the db a **healthcheck**, using `pg_isready`, and make the API depend on it with `condition: service_healthy`. That controls startup order locally.\n\nBut the real fix is in the app: **retry the connection with backoff** at startup, or lazily connect with a pool that retries. In production, the database can restart, fail over or be briefly unreachable at any time, and compose ordering doesn't exist in Kubernetes anyway. An app that crashes on a missing dependency and is restarted by the orchestrator will eventually work, but it generates noise and restarts.\n\nI would not rely on `sleep 10` in an entrypoint, because it is both too slow and not guaranteed to be long enough. I'd verify by starting the stack from cold several times and checking that the API reports healthy without restarts, and by killing the database mid-run to see the app recover.",
          keyPoints: [
            'depends_on without a condition only orders container start, not readiness',
            'Healthcheck on the database plus condition: service_healthy locally',
            'App-level connection retry with backoff is the durable fix',
            'Orchestrators like Kubernetes have no compose ordering',
            'Avoids fixed sleeps',
          ],
          code: {
            lang: 'yaml',
            caption: 'Compose ordering based on health, not just start.',
            source:
              'services:\n  db:\n    image: postgres:16\n    environment:\n      POSTGRES_PASSWORD: secret\n    healthcheck:\n      test: ["CMD-SHELL", "pg_isready -U postgres"]\n      interval: 5s\n      timeout: 3s\n      retries: 10\n  api:\n    build: .\n    depends_on:\n      db:\n        condition: service_healthy',
          },
        },
      ],
      takeaway:
        'localhost inside a container is the container. Use user-defined networks and service names, publish only what you must, and treat start order as readiness only when a healthcheck says so.',
    },

    // ───────────────────────── G. Storage and healthchecks ─────────────────────────
    {
      id: 'ctr-storage-health',
      title: 'Volumes, bind mounts and health checks',
      level: 'core',
      setup:
        'A developer lost a local Postgres database when they recreated a container. The interviewer starts there.',
      steps: [
        {
          id: 'ctr-storage-health-1',
          kind: 'open',
          interviewer:
            'A teammate ran docker rm on their Postgres container and lost all the data. Explain where container data lives, and the difference between volumes, bind mounts and tmpfs. When do you use each?',
          modelAnswer:
            "A container's writable layer lives and dies with the container. `docker rm` deletes it, and writes into it are also slower than a volume because they go through the copy-on-write filesystem. Anything that needs to survive has to live outside it.\n\n**Named volumes** are managed by Docker, stored under its data directory, and independent of any container's lifecycle. They are the right default for databases and persistent state: portable across containers, work the same on any host OS, and can use volume drivers for remote storage. **Bind mounts** map a specific host path into the container. I use them for development, where I edit source on the host and want it live inside the container, and for sharing config. The costs are host path coupling, permission and UID mismatches, and the container can modify host files. **tmpfs** is memory only, never written to disk, so it fits scratch space and secrets that shouldn't persist, which also combines well with a read-only root filesystem.\n\nFor Postgres I'd use a named volume, and in production a managed database or a proper persistent volume rather than a single host. I'd also back it up: a volume is persistence, not a backup.",
          keyPoints: [
            'Writable layer is ephemeral and removed with the container',
            'Named volumes: Docker-managed, lifecycle independent, default for persistent state',
            'Bind mounts: host path coupling, good for dev and config, UID and permission issues',
            'tmpfs: memory only, good for scratch with a read-only root',
            'A volume is not a backup',
          ],
          code: {
            lang: 'bash',
            caption: 'Named volume for the database, bind mount for live dev code.',
            source:
              'docker volume create pgdata\ndocker run -d --name db -v pgdata:/var/lib/postgresql/data -e POSTGRES_PASSWORD=dev postgres:16\ndocker run --rm -v "$(pwd)/app:/app/app" -p 8000:8000 myapi:dev',
          },
        },
        {
          id: 'ctr-storage-health-2',
          kind: 'oneword',
          bridge: 'Good. Quick vocabulary check on the scratch-space option.',
          interviewer: 'Which mount type keeps data only in host memory and never writes it to disk?',
          accepted: ['tmpfs', 'tmpfs mount'],
          explanation:
            'A tmpfs mount is backed by memory, so data disappears when the container stops. It is useful for scratch space such as /tmp under a read-only root filesystem, and for sensitive temporary files.',
        },
        {
          id: 'ctr-storage-health-3',
          kind: 'code-bug',
          bridge: 'Now health checks. This image is distroless and the health check never passes.',
          interviewer: 'Which line makes the container permanently unhealthy?',
          code: {
            lang: 'bash',
            source:
              'FROM gcr.io/distroless/python3-debian12\nCOPY --from=builder /app /app\nHEALTHCHECK --interval=30s --timeout=3s CMD curl -f http://localhost:8000/healthz || exit 1\nCMD ["/app/main.py"]',
          },
          bugLines: [3],
          explanation:
            'Distroless images have no curl and no shell, so the shell-form health check command cannot even start and the container is reported unhealthy. Use exec form with a binary that exists in the image, such as the Python interpreter making an HTTP request, or implement the check in the app binary itself.',
          fixedSource:
            'FROM gcr.io/distroless/python3-debian12\nCOPY --from=builder /app /app\nHEALTHCHECK --interval=30s --timeout=3s CMD ["python3", "-c", "import urllib.request; urllib.request.urlopen(\'http://localhost:8000/healthz\', timeout=2)"]\nCMD ["/app/main.py"]',
        },
        {
          id: 'ctr-storage-health-4',
          kind: 'open',
          bridge: 'Right. So when you move to Kubernetes, does that HEALTHCHECK still matter?',
          interviewer:
            'What does a good health endpoint check, and does the Dockerfile HEALTHCHECK still matter once you run on Kubernetes?',
          modelAnswer:
            "Kubernetes **ignores** the Dockerfile `HEALTHCHECK`. It uses its own liveness, readiness and startup probes, defined on the pod. The Docker HEALTHCHECK still matters on plain Docker, compose and Swarm, where it sets the container's health status and gates `service_healthy` dependencies.\n\nFor the endpoint itself, I'd separate concerns. **Liveness** should be cheap and check only that the process is functioning, like the event loop responding, with no dependency calls. Otherwise a database blip makes the orchestrator restart every healthy pod, which turns a small outage into a large one. **Readiness** can include critical dependencies, such as whether the pool can get a connection, so traffic is withheld from a pod that cannot serve. Be careful with a shared database though: if every pod fails readiness at once, you've turned a DB blip into a full outage, so some teams check only dependencies that are local to the pod. Keep both fast, with short timeouts, and don't do heavy queries on every probe.\n\nSlow-starting apps need a startup probe or a generous initial delay, so liveness doesn't kill them while they warm up. I'd verify by deliberately breaking the database and confirming pods go unready without restarting, and watching restart counts.",
          keyPoints: [
            'Kubernetes ignores Dockerfile HEALTHCHECK and uses its own probes',
            'HEALTHCHECK is still used by Docker, compose and Swarm',
            'Liveness: cheap, no dependencies, to avoid cascading restarts',
            'Readiness: may check critical dependencies to withhold traffic',
            'Startup probe for slow starters; keep probes fast',
          ],
          code: {
            lang: 'python',
            caption: 'Separate liveness from readiness in FastAPI.',
            source:
              'from fastapi import FastAPI, Response\n\napp = FastAPI()\n\n@app.get("/livez")\nasync def livez():\n    return {"status": "ok"}\n\n@app.get("/readyz")\nasync def readyz(response: Response):\n    try:\n        async with app.state.pool.acquire() as conn:\n            await conn.execute("SELECT 1")\n    except Exception:\n        response.status_code = 503\n        return {"status": "db unavailable"}\n    return {"status": "ready"}',
          },
        },
      ],
      takeaway:
        'Use volumes for state, bind mounts for dev, tmpfs for scratch. Keep liveness cheap, put dependencies in readiness, and make sure the health check command exists in your image.',
    },

    // ───────────────────────── H. Registry, tagging, scanning ─────────────────────────
    {
      id: 'ctr-registry-scan',
      title: 'Registries, tagging strategy and image scanning',
      level: 'core',
      setup:
        'You push images to Amazon ECR from GitHub Actions. The interviewer asks how you keep tags meaningful and images trustworthy.',
      steps: [
        {
          id: 'ctr-registry-scan-1',
          kind: 'open',
          interviewer:
            'Design the tagging strategy for the FastAPI image in ECR. What gets tagged, what do deployments reference, and how do you stop the repository growing forever?',
          modelAnswer:
            "I'd tag every build with the **git commit SHA**, which is unique and traceable back to source. For releases, I'd also add a semantic version tag like `1.4.2`, and I'd never deploy `latest`. Humans like a readable version, but machines should reference something immutable.\n\nIn ECR I'd turn on **tag immutability**, so a tag can't be re-pointed to different content; pushing an existing tag fails. That removes a whole class of did-the-node-pull-the-new-one questions. For the strictest setups, the deployment manifest references the **digest**, and the GitOps config repo records it, so what's running is exactly what was tested. A promotion from staging to prod then re-uses the same image, retagged or referenced by digest, instead of rebuilding.\n\nTo control growth I'd use **lifecycle policies**, for example expire untagged images after some days and keep the last N tagged builds per branch prefix, being careful never to expire anything still deployed. I'd also enable scan on push.\n\nI'd measure repository size and storage cost, and check that rollbacks, which need older images, still work within the retention window.",
          keyPoints: [
            'Tag with git SHA for traceability and semver for releases',
            'Never deploy latest',
            'Tag immutability in ECR prevents re-pointing tags',
            'Reference digests for exact reproducibility; promote the same image',
            'Lifecycle policies to expire untagged and old images without breaking rollbacks',
          ],
          code: {
            lang: 'bash',
            caption: 'Build once, tag by commit, push to ECR.',
            source:
              'REGISTRY=123456789012.dkr.ecr.eu-west-1.amazonaws.com\nSHA=$(git rev-parse --short HEAD)\naws ecr get-login-password | docker login --username AWS --password-stdin "$REGISTRY"\ndocker build -t "$REGISTRY/myapi:$SHA" .\ndocker push "$REGISTRY/myapi:$SHA"',
          },
        },
        {
          id: 'ctr-registry-scan-2',
          kind: 'mcq',
          bridge: 'Makes sense. Check my understanding of one ECR setting you mentioned.',
          interviewer: 'What does enabling tag immutability on an ECR repository do?',
          options: [
            {
              text: 'Pushing an image with a tag that already exists in the repository is rejected',
              why: 'Correct. Once a tag points at an image, it cannot be overwritten, which makes tags stable references.',
            },
            {
              text: 'It encrypts all images at rest with a customer key',
              why: 'Encryption is a separate repository setting. Immutability concerns whether tags can be re-pointed.',
            },
            {
              text: 'It automatically scans every pushed image for vulnerabilities',
              why: 'Scanning is configured separately (scan on push or continuous scanning). Immutability does not scan anything.',
            },
            {
              text: 'It prevents anyone from deleting images',
              why: 'Immutable tags stop overwriting a tag; images can still be deleted, for example by lifecycle policies or explicit deletion.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'ctr-registry-scan-3',
          kind: 'code-fill',
          bridge: 'Good. Now the CI gate. I want the pipeline to fail on serious vulnerabilities that have a fix.',
          interviewer: 'Complete the Trivy command so it checks only high and critical findings and returns a failing exit code when it finds any.',
          lang: 'bash',
          template:
            'trivy image --severity ___ --exit-code ___ --ignore-unfixed myapi:1.4.2',
          blanks: [['HIGH,CRITICAL', 'CRITICAL,HIGH'], ['1']],
          explanation:
            '--severity filters the findings to those levels, and --exit-code 1 makes Trivy exit non-zero when anything matching is found so the CI job fails. --ignore-unfixed hides vulnerabilities with no available fix, which you cannot act on yet.',
        },
        {
          id: 'ctr-registry-scan-4',
          kind: 'open',
          bridge: 'Fine. But a clean scan today does not mean clean tomorrow.',
          interviewer:
            'An image passed the scan at build time and was deployed three months ago. A new critical CVE is published. How does your process catch it, and how do you triage so the team is not buried in noise?',
          modelAnswer:
            "A build-time scan is a snapshot. New CVEs are published against packages that were already in the image, so I need **continuous rescanning** of what's in the registry and, better, what's actually running. ECR offers continuous scanning with its enhanced option, and I can also run a scheduled Trivy job against deployed digests. Alerts then go to the owning team with the image, package and fixed version.\n\nFor triage, I don't treat raw counts as risk. I filter on: severity, **fix available**, whether the vulnerable package is actually reachable or even loaded in my runtime, and whether it's in the base image or my dependencies. Most findings in a fat base image come from OS packages the app never uses, which is another argument for slim and distroless bases. The usual fix is simply rebuilding on a patched base, which is why I want automated digest bump PRs and a scheduled weekly rebuild.\n\nI'd set an SLA by severity, for example critical with a fix in days, and use a documented exception with an expiry for the rest. I'd track time-to-remediate, not number of CVEs.",
          keyPoints: [
            'Build-time scan is a snapshot; rescan registry and running images continuously',
            'Route alerts to the owning team with fixed version info',
            'Triage by severity, fix availability and reachability, not raw counts',
            'Base image refresh through automated PRs and scheduled rebuilds',
            'Tracks time-to-remediate and uses expiring exceptions',
          ],
          code: {
            lang: 'yaml',
            caption: 'Nightly rescan of the deployed tag in GitHub Actions.',
            source:
              'on:\n  schedule:\n    - cron: "0 3 * * *"\njobs:\n  rescan:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: aquasecurity/trivy-action@<pinned-commit-sha>\n        with:\n          image-ref: 123456789012.dkr.ecr.eu-west-1.amazonaws.com/myapi:prod\n          severity: HIGH,CRITICAL\n          ignore-unfixed: true\n          exit-code: "1"',
          },
        },
      ],
      takeaway:
        'Tag by commit, enforce immutability, deploy by digest, and rescan continuously because vulnerabilities appear after you ship. Triage by fixability and reachability, not by count.',
    },

    // ───────────────────────── I. CI caching ─────────────────────────
    {
      id: 'ctr-ci-cache',
      title: 'BuildKit cache mounts and CI layer caching',
      level: 'deep',
      setup:
        'The interviewer owns the CI platform. Her runners are ephemeral, so every build starts with an empty Docker cache.',
      steps: [
        {
          id: 'ctr-ci-cache-1',
          kind: 'open',
          interviewer:
            'Our CI runners are fresh VMs for every job, so layer caching never hits and each image build takes six minutes. How would you bring that down?',
          modelAnswer:
            "On ephemeral runners the local layer cache is empty, so the cache has to be **exported and imported** through BuildKit. With buildx, I can use `--cache-to` and `--cache-from`. The options are a registry cache, where cache metadata and layers are stored as an image in the registry, the GitHub Actions cache backend, or a local directory persisted by the CI system. A registry cache is my default because it's shared across all runners and branches and lives next to the image. I'd use `mode=max` so intermediate stage layers are cached too, which matters for multi-stage builds. The trade-off is more storage and upload time, and ECR needs OCI media types enabled for this.\n\nSeparately, **cache mounts** (`RUN --mount=type=cache`) keep a package manager's download cache, like pip's, across builds. A changed requirements file would otherwise redownload everything. Cache mounts aren't part of the image and aren't shared by default across ephemeral runners, so they help most when the cache directory is persisted too.\n\nFirst I'd fix Dockerfile ordering, since that's free. I'd measure cold and warm build times in CI before and after, and look at cache hit rates in the build logs.",
          keyPoints: [
            'Ephemeral runners need exported and imported cache via BuildKit',
            'Registry cache is shared across runners; alternatives are gha or local cache',
            'mode=max caches intermediate stages of multi-stage builds',
            'Cache mounts persist package manager downloads between builds',
            'Fix Dockerfile ordering first, then measure before and after',
          ],
          code: {
            lang: 'bash',
            caption: 'Registry cache with BuildKit.',
            source:
              'REF=123456789012.dkr.ecr.eu-west-1.amazonaws.com/myapi\ndocker buildx build \\\n  --cache-from type=registry,ref=$REF:buildcache \\\n  --cache-to type=registry,ref=$REF:buildcache,mode=max,image-manifest=true,oci-mediatypes=true \\\n  -t $REF:$GITHUB_SHA --push .',
          },
        },
        {
          id: 'ctr-ci-cache-2',
          kind: 'code-fill',
          bridge: 'Good. Now the package manager cache inside the Dockerfile.',
          interviewer: 'Complete the BuildKit cache mount for pip.',
          lang: 'bash',
          template:
            '# syntax=docker/dockerfile:1\nFROM python:3.12-slim\nCOPY requirements.txt .\nRUN --mount=type=___,target=___ pip install -r requirements.txt',
          blanks: [['cache'], ['/root/.cache/pip']],
          explanation:
            'type=cache mounts a persistent directory into the RUN step only, outside the image layers. target is where the tool keeps its cache; for pip running as root that is /root/.cache/pip. Later builds reuse downloaded wheels even when requirements.txt changes.',
        },
        {
          id: 'ctr-ci-cache-3',
          kind: 'code-bug',
          bridge: 'The same team wrote this and says the cache mount does nothing. Why?',
          interviewer: 'Which line cancels out the benefit of the cache mount?',
          code: {
            lang: 'bash',
            source:
              '# syntax=docker/dockerfile:1\nFROM python:3.12-slim\nWORKDIR /app\nCOPY requirements.txt .\nRUN --mount=type=cache,target=/root/.cache/pip pip install --no-cache-dir -r requirements.txt\nCOPY . .',
          },
          bugLines: [5],
          explanation:
            '--no-cache-dir tells pip not to read or write its cache, so the mounted cache directory stays empty and every build redownloads. With a cache mount you want pip to use its cache, because the mount keeps it out of the image anyway.',
          fixedSource:
            '# syntax=docker/dockerfile:1\nFROM python:3.12-slim\nWORKDIR /app\nCOPY requirements.txt .\nRUN --mount=type=cache,target=/root/.cache/pip pip install -r requirements.txt\nCOPY . .',
        },
        {
          id: 'ctr-ci-cache-4',
          kind: 'open',
          bridge: 'OK. Two cache-related risks I worry about: stale results and secrets.',
          interviewer:
            'What can go wrong with aggressive build caching, and how do you pass a private package token to the build without baking it into the image?',
          modelAnswer:
            "The risk of caching is **staleness**. A step like `RUN apt-get update && apt-get install -y curl` stays cached until its text changes, so you can keep an old, unpatched layer for months. The fix is scheduled rebuilds with `--no-cache` or `--pull`, so security updates actually land, and keeping the base image digest bumped. Also, a cached step that downloads from a mutable URL hides upstream changes, so pin versions and checksums. Cache poisoning is a supply-chain concern too: anything that can write to a shared registry cache can influence builds, so I'd restrict push access to the cache to trusted pipelines, not pull requests from forks.\n\nFor secrets, I'd use a BuildKit **secret mount**: `RUN --mount=type=secret,id=pip_token ...`, passing it with `--secret id=pip_token,src=...` or from an environment variable. The secret is mounted as a file only during that step, and isn't stored in any layer or in the image history. Build ARGs and ENV values are the opposite: they're visible in `docker history` and in image metadata. I'd verify by running `docker history` and searching the layers for the token.",
          keyPoints: [
            'Cached RUN steps can hold stale or unpatched packages; schedule rebuilds with --no-cache or --pull',
            'Pin versions and checksums for downloads',
            'Restrict who can write to shared caches to avoid poisoning',
            'Use --mount=type=secret instead of ARG or ENV for tokens',
            'Verifies no secret in docker history or layers',
          ],
          code: {
            lang: 'bash',
            caption: 'Secret available only during the install step.',
            source:
              'RUN --mount=type=secret,id=pip_token \\\n    PIP_INDEX_URL="https://__token__:$(cat /run/secrets/pip_token)@pypi.example.com/simple" \\\n    pip install -r requirements.txt\n\n# build: docker buildx build --secret id=pip_token,env=PIP_TOKEN -t myapi .',
          },
        },
      ],
      takeaway:
        'Ephemeral CI needs exported caches, ideally in the registry with mode=max. Use cache mounts for package downloads, schedule uncached rebuilds for freshness, and keep secrets in secret mounts.',
    },

    // ───────────────────────── J. Runtime internals ─────────────────────────
    {
      id: 'ctr-runtime',
      title: 'What a container runtime actually does',
      level: 'deep',
      setup:
        'The interviewer wants to know whether you understand containers below the Docker CLI: kernel features, OCI and the runtime stack.',
      steps: [
        {
          id: 'ctr-runtime-1',
          kind: 'open',
          interviewer:
            'Say I run docker run on a FastAPI image. Walk me through what happens from the CLI to a running process, and what a container really is from the kernel point of view.',
          modelAnswer:
            "The Docker CLI calls the Docker daemon over its API. The daemon uses **containerd** to manage the lifecycle. containerd pulls the image and unpacks its layers into a snapshot, typically overlayfs, a union of the read-only layers plus a writable one. It then starts a shim process, and the shim invokes **runc**, a low-level OCI runtime. runc reads the OCI runtime spec and does the kernel work: creates **namespaces** for PID, network, mount, UTS, IPC and optionally user, sets up **cgroups** for resource limits, switches the root to the image's filesystem, drops capabilities and applies seccomp, and finally execs the entrypoint. Then runc exits and the shim stays as the parent so the container survives a daemon restart.\n\nSo a container is **an ordinary Linux process** with an isolated view of the system and limited resources. There is no guest kernel, which is why it starts in milliseconds and why isolation is weaker than a VM. The kernel is shared, so a kernel vulnerability affects every container on the host.\n\nTo see this, I'd run `docker run` and then look at the process on the host with `ps`, and inspect `/proc/<pid>/ns` and the cgroup files.",
          keyPoints: [
            'CLI to dockerd to containerd to shim to runc',
            'containerd handles images and snapshots (overlayfs); runc creates the container',
            'Namespaces provide isolation views; cgroups limit resources',
            'A container is a normal host process with no guest kernel',
            'Shared kernel means weaker isolation than a VM',
          ],
          code: {
            lang: 'bash',
            caption: 'See the container as a plain host process.',
            source:
              'docker run -d --name api --memory 256m --cpus 0.5 myapi:1.4.2\nPID=$(docker inspect -f "{{.State.Pid}}" api)\nps -o pid,ppid,cmd -p "$PID"\nls -l /proc/"$PID"/ns\ncat /sys/fs/cgroup/system.slice/docker-*/memory.max',
          },
        },
        {
          id: 'ctr-runtime-2',
          kind: 'mcq',
          bridge: 'Good. Pin down the division of labor between the components you named.',
          interviewer: 'What is the specific job of runc?',
          options: [
            {
              text: 'It creates and starts a container from an OCI runtime spec and root filesystem by setting up namespaces and cgroups, then executing the process',
              why: 'Correct. runc is the low-level runtime that talks to the kernel; it does not pull images or manage them.',
            },
            {
              text: 'It pulls images from registries and stores layers',
              why: 'That is containerd (or another higher-level runtime) work. runc receives an already prepared bundle.',
            },
            {
              text: 'It builds images from Dockerfiles',
              why: 'Building is done by BuildKit or similar tools, not by the runtime that starts containers.',
            },
            {
              text: 'It routes traffic between containers on different hosts',
              why: 'Multi-host networking is handled by network drivers or CNI plugins, not by the OCI runtime.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'ctr-runtime-3',
          kind: 'oneword',
          bridge: 'Right. And what enforces the memory limit I set with --memory?',
          interviewer: 'Which Linux kernel feature limits and accounts for a container CPU, memory and I/O?',
          accepted: ['cgroups', 'cgroup', 'control groups', 'cgroup v2', 'cgroups v2', 'cgroupv2'],
          explanation:
            'Control groups (cgroups) limit and account for resources like CPU, memory and I/O. Namespaces control what a process can see; cgroups control how much it can use. A process exceeding its memory limit is killed by the OOM killer, which shows up as exit code 137.',
        },
        {
          id: 'ctr-runtime-4',
          kind: 'open',
          bridge: 'Exactly. Last question: why does any of this matter for how you run containers in Kubernetes?',
          interviewer:
            'What is the OCI, how does it relate to Docker, and what runtime does Kubernetes use to run your containers?',
          modelAnswer:
            "The **Open Container Initiative** defines open standards so tools interoperate: the **image spec**, the **runtime spec**, and the distribution spec for registries. Docker donated its image format and runc to this effort. The practical meaning is that an image built with Docker, BuildKit or buildah runs on any OCI-compliant runtime and can be stored in any OCI-compliant registry. Docker is one product on top of these pieces, a CLI, a daemon and a build experience, not the definition of a container.\n\nKubernetes talks to runtimes through the **Container Runtime Interface**, CRI. The kubelet calls a CRI runtime, most commonly containerd or CRI-O, and those call runc or another OCI runtime underneath. Kubernetes removed its built-in Docker integration, dockershim, in version 1.24, so nodes typically don't run the Docker daemon at all. Images built with Docker still work, because they are OCI images.\n\nThe implication: pod-level concerns like `securityContext` map to runc and kernel settings, and swapping the runtime, for example to gVisor or Kata through a RuntimeClass, changes the isolation model without changing the image. For debugging nodes I'd use `crictl` instead of `docker`.",
          keyPoints: [
            'OCI defines image, runtime and distribution specs for interoperability',
            'Docker images are OCI images; Docker is one tool, not the standard',
            'Kubernetes uses CRI with containerd or CRI-O, which call runc',
            'dockershim removed in Kubernetes 1.24; images still work',
            'RuntimeClass can swap in sandboxed runtimes; crictl for node debugging',
          ],
          code: {
            lang: 'yaml',
            caption: 'Opt a pod into a sandboxed runtime, if the cluster defines it.',
            source:
              'apiVersion: v1\nkind: Pod\nmetadata:\n  name: untrusted-job\nspec:\n  runtimeClassName: gvisor\n  containers:\n    - name: job\n      image: myjob:2.0.1',
          },
        },
      ],
      takeaway:
        'A container is a namespaced, cgroup-limited process started by runc under containerd, defined by OCI specs. That is why images are portable, startup is fast, and isolation depends on the shared kernel.',
    },

    // ───────────────────────── K. Practical benchmark ─────────────────────────
    {
      id: 'ctr-fastapi-bench',
      title: 'Three Dockerfiles: naive, optimized, hardened',
      level: 'deep',
      setup:
        'This is the project story. The interviewer asks you to walk through the experiment where you built three Dockerfiles for your FastAPI app and measured them.',
      steps: [
        {
          id: 'ctr-fastapi-bench-1',
          kind: 'open',
          interviewer:
            'Tell me about the project where you built three versions of a Dockerfile for the same FastAPI app. What were the three variants, and what did you measure?',
          modelAnswer:
            "I made three Dockerfiles for the same service. **Naive**: a full Python image, `COPY . .` first, `pip install` after, running as root with a shell-form CMD. **Optimized**: a multi-stage build on slim, dependency manifest copied first, a `.dockerignore`, BuildKit cache mounts, exec form CMD. **Hardened**: the same multi-stage layout but the final stage on distroless, a numeric non-root user, run with a read-only root filesystem, a tmpfs for `/tmp`, all capabilities dropped.\n\nFor each I measured **image size**, **cold build time** with an empty cache, **warm build time** after a source-only change, and **vulnerability counts** from Trivy filtered to high and critical, with and without unfixed ones. I also checked behavior, not only numbers: stop time on SIGTERM, and that the hardened variant still passed the health check under read-only mode.\n\nThe pattern was that multi-stage plus slim cut size a lot and a good layer order made warm builds a matter of seconds, while distroless reduced the package count and findings further. I keep the results in a table in the README. The honest caveats: the cold build barely improves, since the dependencies still have to be downloaded, and scanner counts vary with the database date, so I record the Trivy version and date.",
          keyPoints: [
            'Describes the three variants and what distinguishes each',
            'Measures size, cold build, warm build and vulnerability counts',
            'Verifies behavior too: SIGTERM stop time and read-only operation',
            'Records tool versions and dates since scanner results drift',
            'Honest about what did not improve',
          ],
          code: {
            lang: 'bash',
            caption: 'Collect size and findings for each variant.',
            source:
              'for v in naive optimized hardened; do\n  docker build -f Dockerfile.$v -t api:$v .\n  docker image inspect api:$v --format "$v {{.Size}} bytes"\n  trivy image --quiet --severity HIGH,CRITICAL --format json api:$v | jq "[.Results[]?.Vulnerabilities[]?] | length"\ndone',
          },
        },
        {
          id: 'ctr-fastapi-bench-2',
          kind: 'mcq',
          bridge: 'Nice. Your cold build numbers matter to me, so tell me how you got them.',
          interviewer: 'Which approach gives the most honest cold-build measurement?',
          options: [
            {
              text: 'Run docker build twice and take the second time',
              why: 'The second run reuses every cached layer, so it measures a no-op warm build, not a cold one.',
            },
            {
              text: 'Prune the builder cache and remove the local base images, then build once',
              why: 'Correct. This removes layer cache and local base images, so the build repeats pulls and installs the way a fresh runner would.',
            },
            {
              text: 'Only add --no-cache',
              why: '--no-cache skips layer cache reuse but base images already pulled locally are still used and the measurement can still be optimistic. It is better than nothing, but not the full picture.',
            },
            {
              text: 'Build on a faster machine',
              why: 'Hardware changes the numbers but not the cache state, so it does not make the measurement cold.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'ctr-fastapi-bench-3',
          kind: 'code-bug',
          bridge: 'Here is a benchmark script someone else wrote for the warm case. It reports suspiciously tiny numbers for every variant.',
          interviewer: 'Which line makes the warm-build number meaningless?',
          code: {
            lang: 'bash',
            source:
              '#!/usr/bin/env bash\nset -euo pipefail\nfor v in naive optimized hardened; do\n  docker build --no-cache -f "Dockerfile.$v" -t "api:$v" .\n  echo "warm build for $v"\n  time docker build -f "Dockerfile.$v" -t "api:$v" .\ndone',
          },
          bugLines: [6],
          explanation:
            'Building again with no change hits the cache for every layer in about a second for all variants, so it says nothing about layer ordering. A realistic warm build follows a typical source edit, for example touching a file under app/ first, so you see which layers rerun.',
          fixedSource:
            '#!/usr/bin/env bash\nset -euo pipefail\nfor v in naive optimized hardened; do\n  docker build --no-cache -f "Dockerfile.$v" -t "api:$v" .\n  echo "warm build for $v"\n  touch app/main.py\n  time docker build -f "Dockerfile.$v" -t "api:$v" .\ndone',
        },
        {
          id: 'ctr-fastapi-bench-4',
          kind: 'open',
          bridge: 'Good catch. Now the vulnerability table, which is the part people over-read.',
          interviewer:
            'Your Trivy table shows far fewer findings for the distroless image. A manager says the hardened image is therefore many times more secure. How do you respond?',
          modelAnswer:
            "I'd agree it's better but push back on reading the count as a security score. A vulnerability count measures **how many known-CVE packages are present**, not exploitability. Distroless drops hundreds of OS packages, such as shells, coreutils and apt libraries, so fewer findings follow naturally, and that does reduce attack surface and patching effort. But the counts say nothing about reachability, whether a fix exists, or severity weighting. And the distribution can be the same bugs in my Python dependencies, which every variant carries and which are often the real exposure.\n\nCounts also move with the scanner database date, so I compare variants scanned in the same run with the same Trivy version, and I show both with and without `--ignore-unfixed`.\n\nThe security gains of hardening I'd argue from mechanisms, not counts: a non-root user, read-only filesystem, no shell, no capabilities mean a compromise has far less to work with. Those are verifiable by tests. In the interview story, I present the table, then explain what it can and cannot tell you, and what I'd track in production: time to remediate and how fast we rebuild on a patched base.",
          keyPoints: [
            'A CVE count is presence of packages, not exploitability',
            'Fewer OS packages genuinely reduces attack surface and patch effort',
            'Application dependencies are common to all variants and often the main exposure',
            'Counts drift with scanner version and date; compare in the same run',
            'Argues hardening benefits from mechanisms and tracks time to remediate',
          ],
        },
      ],
      takeaway:
        'Measure cold and warm builds honestly, record tool versions, and interpret scanner counts as a reduction in surface, not as a security score. Keep the table, and the caveats, for the interview.',
    },

    // ───────────────────────── L. Multi-arch images ─────────────────────────
    {
      id: 'ctr-multiarch',
      title: 'Multi-architecture images and exec format error',
      level: 'core',
      setup:
        'Your team is moving part of a cluster to Arm nodes while developers build on Apple Silicon laptops and CI runs on amd64.',
      steps: [
        {
          id: 'ctr-multiarch-1',
          kind: 'open',
          interviewer:
            "After adding Arm nodes, some pods crash with 'exec format error', and a teammate's laptop-built image runs locally but not in the cluster. What is happening and how do you fix it properly?",
          modelAnswer:
            "That error means the kernel was asked to run a binary built for a different CPU architecture. An image is built for one platform, and a laptop on Apple Silicon quietly produces linux/arm64 while the old nodes are amd64, or the other way round.\n\nThe proper fix is a **multi-platform image**: one tag that points at an OCI image index, a manifest list, with one image per platform. The container runtime pulls the entry matching the node, so the same tag works everywhere. I build it with `docker buildx build --platform linux/amd64,linux/arm64 --push`, because a multi-platform result can't be loaded into the local image store with the classic driver, it has to go to a registry.\n\nThe cost is build time. Emulating the other architecture with QEMU works but is often several times slower, so for anything heavy I'd use native builders for each platform, or cross-compile in the build stage using `--platform=$BUILDPLATFORM` and the `TARGETARCH` arg. Python and Node dependencies need a check too: a package with no arm64 wheel compiles from source and may fail.\n\nTo verify, I run `docker buildx imagetools inspect` on the tag and confirm both platforms exist, then smoke-test on a node of each type. Until the rollout is done I'd keep a `nodeSelector` on `kubernetes.io/arch` for anything not yet multi-arch.",
          keyPoints: [
            'exec format error means a binary for the wrong CPU architecture',
            'Fix with a multi-platform image: one tag pointing at an image index',
            'buildx --platform with --push; emulation is slow, so use native or cross-compile builders',
            'Check dependencies for arm64 wheels or builds',
            'Verify with imagetools inspect and use kubernetes.io/arch during the transition',
          ],
          code: {
            lang: 'bash',
            caption: 'Build both platforms, push one tag, confirm the index.',
            source:
              'docker buildx build --platform linux/amd64,linux/arm64 -t "$REF:$SHA" --push .\ndocker buildx imagetools inspect "$REF:$SHA"',
          },
        },
        {
          id: 'ctr-multiarch-2',
          kind: 'code-fill',
          bridge: 'Right. Write the build so a single tag serves both node types.',
          interviewer: 'Fill in the platform list and the flag that publishes a multi-platform result to the registry.',
          lang: 'bash',
          template:
            'docker buildx build --platform ___ -t "$REF:$SHA" ___ .',
          blanks: [['linux/amd64,linux/arm64', 'linux/arm64,linux/amd64'], ['--push']],
          explanation:
            '--platform takes a comma-separated list, and --push sends the manifest list and every platform image to the registry. The classic local image store cannot hold a multi-platform result, which is why --load does not work here.',
        },
        {
          id: 'ctr-multiarch-3',
          kind: 'mcq',
          bridge: 'Good. The build is slow now, so tell me what you would do about it.',
          interviewer:
            'Your arm64 build under QEMU emulation takes four times longer than amd64, mostly compiling dependencies. What is the best first move?',
          options: [
            {
              text: 'Add --no-cache so the emulated steps run cleanly.',
              why: 'Disabling the cache makes it slower. The cost is emulation, not stale layers.',
            },
            {
              text: 'Build each platform on a native runner, or cross-compile in the builder stage, then merge into one manifest list.',
              why: 'Correct. Native arm64 runners or cross-compilation with BUILDPLATFORM and TARGETARCH avoid instruction emulation, and the platform images are combined into one tag.',
            },
            {
              text: 'Ship only amd64 and let the Arm nodes emulate it at runtime.',
              why: 'Containers share the host kernel and do not emulate CPUs by default. The pod fails with exec format error instead of running.',
            },
            {
              text: 'Switch the base image to latest so it is multi-arch.',
              why: 'Most official base images are already multi-arch, and latest is a mutable tag. It does not change how your own build steps run.',
            },
          ],
          answerIndex: 1,
        },
      ],
      takeaway:
        'exec format error is an architecture mismatch: publish one tag backed by a multi-platform index, build natively or cross-compile instead of emulating, and verify with imagetools inspect.',
    },
  ],
}
