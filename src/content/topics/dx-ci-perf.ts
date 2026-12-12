import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'dx-ci-perf',
  number: 20,
  title: 'Developer experience & CI speed',
  tier: 'Tier 4 · Platform engineering',
  emoji: '⚡',
  blurb: 'Caching, sharding, monorepos, local dev.',
  chains: [
    // ───────────────────────── 1. Dependency caching ─────────────────────────
    {
      id: 'dx-cache-deps',
      title: 'Dependency caching in CI',
      level: 'warmup',
      setup:
        "You've joined a team whose pull-request pipeline takes 14 minutes. The interviewer wants to see how you attack it, starting with the cheapest win.",
      steps: [
        {
          id: 'dx-cache-deps-1',
          kind: 'open',
          interviewer:
            'Every run of our GitHub Actions pipeline reinstalls all npm dependencies from scratch and then runs the tests serially. Install alone takes about four minutes. What do you change first, and how do you decide the cache key?',
          modelAnswer:
            "First I would measure, because I want the step timings from a recent run to confirm that install really is the biggest slice. Then I would cache the package manager's download cache, not node_modules. For npm that is `~/.npm`, and I run `npm ci` on top of it, because `npm ci` deletes node_modules anyway and gives a reproducible install from the lockfile.\n\nThe key should be derived from the lockfile: the OS plus `hashFiles('**/package-lock.json')`. When the lockfile changes the key changes and we get a fresh cache. When it doesn't, we hit. I add a `restore-keys` prefix so a lockfile change still starts from a mostly warm cache and only downloads the delta.\n\nTrade-offs: caches are scoped by branch, with PRs able to read the default branch's cache, and the total size per repository is capped at roughly 10 GB with eviction of old entries, so I keep keys coarse and don't cache build outputs there. A cache can also hide a poisoned or stale install, so the lockfile hash is the source of truth. The simplest route is `setup-node` with `cache: npm`, which does all of this. I'd then compare p50 and p90 duration before and after.",
          keyPoints: [
            'Measures step timings before optimising',
            'Caches the package-manager cache and keeps npm ci for reproducibility',
            'Key derived from lockfile hash, with restore-keys fallback',
            'Knows cache scoping and size limits',
            'Compares durations before and after',
          ],
          code: {
            lang: 'yaml',
            caption: 'Lockfile-keyed cache with a prefix fallback.',
            source: `- uses: actions/checkout@v4
- uses: actions/cache@v4
  with:
    path: ~/.npm
    key: npm-\${{ runner.os }}-\${{ hashFiles('**/package-lock.json') }}
    restore-keys: |
      npm-\${{ runner.os }}-
- run: npm ci
- run: npm test`,
          },
        },
        {
          id: 'dx-cache-deps-2',
          kind: 'mcq',
          bridge: "Fair, the lockfile hash is the standard answer. Let me check you understand why the other keys fail.",
          interviewer: 'Which cache key gives the best hit rate without ever serving a stale dependency set?',
          options: [
            {
              text: 'A fixed string such as npm-cache',
              why: 'A constant key is saved once and never updated for that key, so the cache goes stale as dependencies change and install work creeps back.',
            },
            {
              text: 'The OS plus a hash of the lockfile',
              why: 'The key changes exactly when resolved dependencies change, so you hit when nothing changed and miss when something did. This is the standard choice.',
            },
            {
              text: 'The commit SHA',
              why: 'Every commit has a unique SHA, so the exact key never hits. You would only benefit from restore-keys fallbacks, and you would fill the cache quota with near-identical entries.',
            },
            {
              text: 'The branch name',
              why: 'A branch key stays the same across pushes while dependencies change, so it serves stale caches, and every new branch starts cold.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'dx-cache-deps-3',
          kind: 'code-bug',
          bridge: 'Right. Here is a PR where the cache is configured but the build is still slow. Find the line.',
          interviewer: 'Someone added caching and says it made no difference. What is wrong?',
          code: {
            lang: 'yaml',
            source: `name: ci
on: pull_request
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/cache@v4
        with:
          path: ~/.npm
          key: npm-\${{ github.sha }}
      - run: npm ci
      - run: npm test`,
          },
          bugLines: [11],
          explanation:
            'The key contains the commit SHA, which is unique on every push, so the exact key never matches and each run misses. Key on the lockfile hash and add a restore-keys prefix for partial reuse.',
          fixedSource: `          key: npm-\${{ runner.os }}-\${{ hashFiles('**/package-lock.json') }}
          restore-keys: |
            npm-\${{ runner.os }}-`,
        },
        {
          id: 'dx-cache-deps-4',
          kind: 'code-fill',
          bridge: 'Good. Last, the shortcut that does the same thing with less YAML.',
          interviewer: 'Fill in the blanks to use the built-in caching of setup-node and keep installs reproducible.',
          lang: 'yaml',
          template: `- uses: actions/setup-node@v4
  with:
    node-version: 22
    cache: ___
- run: ___`,
          blanks: [['npm'], ['npm ci']],
          explanation:
            'setup-node can cache the package manager download cache keyed on the lockfile. npm ci installs strictly from the lockfile and fails on drift, which is what CI should do.',
        },
      ],
      takeaway:
        'Cache the package manager download cache, key it on the lockfile hash with a prefix fallback, and measure before and after.',
    },

    // ───────────────────────── 2. Docker layer caching ─────────────────────────
    {
      id: 'dx-docker-layers',
      title: 'Docker layer caching in CI',
      level: 'core',
      setup:
        "The image build is the slowest step in your pipeline. The interviewer asks about layers, ordering and what survives on ephemeral runners.",
      steps: [
        {
          id: 'dx-docker-layers-1',
          kind: 'open',
          interviewer:
            'Our Docker image build takes eight minutes on every push, even for a one-line code change. Walk me through why, and how you would fix it.',
          modelAnswer:
            "Docker caches each instruction as a layer, and a layer is reused only if its instruction and everything before it are unchanged. If the Dockerfile copies the whole source tree and then installs dependencies, any code change invalidates the copy layer and every layer after it, so dependencies reinstall every time.\n\nThe fix is ordering. Copy only the manifest and lockfile first, install dependencies, then copy the source. A code edit then only rebuilds the final layers. I also add a `.dockerignore` so node_modules, .git and build output don't enter the build context and bust the cache or slow the upload.\n\nThere is a second problem in CI: runners are ephemeral, so the local layer cache is gone on the next run. I use BuildKit with an external cache, such as `cache-from` and `cache-to` with the GitHub Actions cache backend or a registry cache, and `mode=max` so intermediate layers are exported too. For package installs I use `RUN --mount=type=cache` so downloads persist across builds even when the layer is invalidated.\n\nI'd verify by looking at the build log for CACHED steps and by comparing wall time on a no-change rebuild and a one-file change.",
          keyPoints: [
            'Layer invalidation cascades to every later layer',
            'Copy manifests first, install, then copy source',
            'Uses .dockerignore to keep the context small',
            'Ephemeral runners need an external cache backend',
            'Cache mounts for package-manager downloads',
          ],
          code: {
            lang: 'text',
            caption: 'Dependencies in their own layer, source last.',
            source: `# syntax=docker/dockerfile:1
FROM node:22-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci
COPY . .
RUN npm run build
CMD ["node", "dist/server.js"]`,
          },
        },
        {
          id: 'dx-docker-layers-2',
          kind: 'code-bug',
          bridge: 'Makes sense. Here is the Dockerfile that a teammate wrote. Where does the cache break?',
          interviewer: 'Click the line that makes every code change reinstall dependencies.',
          code: {
            lang: 'text',
            source: `FROM node:22-slim
WORKDIR /app
COPY . .
RUN npm ci
RUN npm run build
CMD ["node", "dist/server.js"]`,
          },
          bugLines: [3],
          explanation:
            'COPY . . brings the whole tree in before npm ci, so any source change invalidates that layer and the install layer after it. Copy package.json and the lockfile first, run the install, then copy the rest.',
          fixedSource: `COPY package.json package-lock.json ./
RUN npm ci
COPY . .`,
        },
        {
          id: 'dx-docker-layers-3',
          kind: 'mcq',
          bridge: 'Good. Now the CI-specific wrinkle.',
          interviewer:
            "You fixed the ordering, but the build is still cold on every CI run. Hosted runners are fresh VMs. What actually solves it?",
          options: [
            {
              text: 'Run docker system prune before each build to keep the cache clean',
              why: 'Pruning deletes cache. On a fresh VM there is nothing to prune, and this does not bring anything back.',
            },
            {
              text: 'Export and import the BuildKit cache through a remote backend such as the Actions cache or a registry',
              why: 'An external cache survives the runner. cache-to writes layers out and cache-from restores them on the next run.',
            },
            {
              text: 'Add more RUN instructions so each step is smaller',
              why: 'Smaller layers do not help if the cache itself is gone. The problem is persistence, not granularity.',
            },
            {
              text: 'Use the latest tag for the base image so it always resolves quickly',
              why: 'A floating tag makes builds less reproducible and can invalidate the base layer when it moves. It does nothing for cache persistence.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'dx-docker-layers-4',
          kind: 'oneword',
          bridge: 'Last one, a BuildKit feature for package downloads.',
          interviewer:
            "In a Dockerfile, RUN --mount=type=___,target=/root/.npm npm ci keeps the package manager's downloads between builds. What is the mount type?",
          accepted: ['cache'],
          explanation:
            'A cache mount gives the instruction a persistent directory that is not part of the image layer. Even when the layer is invalidated, downloads are reused, which speeds up the reinstall.',
        },
      ],
      takeaway:
        'Order layers from least to most volatile, keep the context small, and give ephemeral runners an external BuildKit cache.',
    },

    // ───────────────────────── 3. Remote build caching ─────────────────────────
    {
      id: 'dx-remote-cache',
      title: 'Remote caching with Turborepo, Nx and Bazel',
      level: 'core',
      setup:
        "The company has a TypeScript monorepo and the interviewer wants to know how you would stop rebuilding things nobody touched.",
      steps: [
        {
          id: 'dx-remote-cache-1',
          kind: 'open',
          interviewer:
            'We run build and test for all 30 packages on every PR, even when a PR touches one of them. Explain how remote caching in tools like Turborepo, Nx or Bazel works, and what makes it safe to trust.',
          modelAnswer:
            "These tools model the repository as a task graph. For each task they compute a hash from its inputs: the source files, the dependencies' hashes, the lockfile, the command, and declared environment variables. If a result for that hash exists, they skip the work and replay the stored outputs and logs. A remote cache stores those results on a shared server, so a result built on one laptop or CI job is reused by every other.\n\nTrust comes from the hash being complete. If an input isn't declared, the task can read it without the hash changing and you get a stale hit. Bazel enforces this with sandboxing and hermetic actions. Turborepo and Nx rely on you declaring inputs, outputs and env, so I treat that config as code to review. Bazel gives the strongest guarantees but needs the most investment.\n\nOn security, I give PRs from forks read-only access and only let trusted branch builds write, since a poisoned artifact would spread to everyone. I measure hit rate, time saved per run, and cache transfer time, because a huge output over a slow network can cost more than a rebuild.",
          keyPoints: [
            'Task graph with a content hash of inputs',
            'Hit replays outputs and logs, skipping work',
            'Correctness depends on declaring all inputs, outputs and env',
            'Bazel is hermetic, Turborepo and Nx rely on declared config',
            'Restricts who can write to the shared cache',
          ],
          code: {
            lang: 'yaml',
            caption: 'Remote cache credentials supplied as secrets, not committed.',
            source: `jobs:
  build:
    runs-on: ubuntu-latest
    env:
      TURBO_TOKEN: \${{ secrets.TURBO_TOKEN }}
      TURBO_TEAM: \${{ vars.TURBO_TEAM }}
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npx turbo run build test`,
          },
        },
        {
          id: 'dx-remote-cache-2',
          kind: 'mcq',
          bridge: 'Good. Now a failure mode you will see in real life.',
          interviewer:
            'Production behaves differently from a cached build: the bundle contains a stale API URL. The source did not change, but the URL comes from an environment variable at build time. What is the most likely cause?',
          options: [
            {
              text: 'The cache server is corrupt and returned a random artifact',
              why: 'Content-addressed caches rarely return random artifacts. A deterministic stale hit points to a configuration gap rather than corruption.',
            },
            {
              text: 'The environment variable was not declared as a task input, so changing it did not change the hash',
              why: 'If the hash does not include the variable, the task looks unchanged and the old output is replayed. Declaring the variable as an input fixes it. Newer Turborepo versions filter undeclared env vars out of the task by default, so the same gap can instead show up as a missing value, which is why the env list in the task config matters.',
            },
            {
              text: 'Remote caching only works for tests, not for builds',
              why: 'Build tasks are among the most common cached tasks, as long as their outputs are declared.',
            },
            {
              text: 'The lockfile was ignored because hashes only cover source files',
              why: 'These tools include dependency information in the hash. The missing piece here is the env var, not the lockfile.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'dx-remote-cache-3',
          kind: 'open',
          bridge: 'Exactly, undeclared inputs are the classic trap. Let me raise the security side.',
          interviewer:
            "A security engineer asks: if anyone's CI job can write to the shared cache, what stops a malicious PR from poisoning it? What do you do?",
          modelAnswer:
            "The risk is real: a cache entry is trusted code that other jobs execute or ship, so write access is effectively a supply-chain boundary. The mitigation is to separate read from write.\n\nPR builds, especially from forks, get read-only credentials, so they benefit from hits but can't store anything. Only builds on the protected main branch, running in a trusted workflow, hold the write token. That way a result is stored only after code review and merge. I keep the token in secrets and scope it to the cache service, never exposing it to untrusted workflows such as ones triggered by fork PRs with `pull_request_target`.\n\nThe second layer is not shipping straight from a cache. Release artifacts are rebuilt or at least verified in a clean job, and I sign and attest them there, so a bad cache entry can't reach production unnoticed. With Bazel, hermetic actions and content addressing make it easier to reason about, but the permission split is the same.\n\nThe trade-off is that PR builds can't seed the cache, so the first PR after a change pays full cost. I accept that for the safety, and watch hit rate on main.",
          keyPoints: [
            'Cache write access is a supply-chain boundary',
            'PRs and forks read-only, trusted main builds write',
            'Token scoped and kept away from untrusted workflows',
            'Release artifacts rebuilt or verified outside the cache',
            'Acknowledges the cold-start cost of the split',
          ],
        },
        {
          id: 'dx-remote-cache-4',
          kind: 'code-fill',
          bridge: 'Fine. Show me the config that makes a task cacheable.',
          interviewer:
            'Fill in the task definition so that build depends on its dependencies being built first and its output directory is stored in the cache.',
          lang: 'text',
          template: `{
  "tasks": {
    "build": {
      "dependsOn": ["___"],
      "___": ["dist/**"],
      "env": ["API_URL"]
    }
  }
}`,
          blanks: [['^build'], ['outputs']],
          explanation:
            'The caret means the same task in dependency packages must finish first. outputs tells the tool which files to store and restore on a hit; without it, a hit would replay logs but not produce the files. In older Turborepo versions the top-level key was named pipeline rather than tasks, so check your version.',
        },
      ],
      takeaway:
        'Remote caching is only as correct as the declared inputs, and only as safe as its write permissions.',
    },

    // ───────────────────────── 4. Matrix and sharding ─────────────────────────
    {
      id: 'dx-shard-matrix',
      title: 'Parallel matrix jobs and test sharding',
      level: 'core',
      setup:
        "The end-to-end suite runs for 40 minutes on one runner. The interviewer wants you to cut wall time without making the pipeline flaky.",
      steps: [
        {
          id: 'dx-shard-matrix-1',
          kind: 'open',
          interviewer:
            'Our Playwright suite takes 40 minutes on a single job. How would you bring it down using GitHub Actions, and what could go wrong?',
          modelAnswer:
            "I would shard the suite across parallel jobs with a matrix. Playwright supports `--shard=N/M`, which splits the test files into M groups and runs group N. A matrix of four shards turns a 40 minute job into roughly ten, plus a fixed setup cost per shard for checkout, install and browser download. Because that overhead repeats, there is a point of diminishing returns, so I choose the shard count from measured numbers rather than guessing.\n\nWhat goes wrong: uneven shards if the split is by file count and a few files are slow, so one shard becomes the long pole. Tests that share state, a database or a fixed port will collide when run in parallel and need isolation. And `fail-fast` defaults to true in a matrix, so one failing shard cancels the others and hides the rest of the failures. For tests I set it to false.\n\nFor branch protection, a matrix produces several job names, so I add one aggregate job that `needs` the matrix and make that the required check. I upload per-shard reports and merge them. I would then watch the duration of the slowest shard, not the average.",
          keyPoints: [
            'Uses a matrix with the runner shard option',
            'Accounts for per-shard setup overhead',
            'Uneven shards and shared state as failure modes',
            'Sets fail-fast to false for test matrices',
            'Aggregate job for required status checks',
          ],
          code: {
            lang: 'yaml',
            caption: 'Four shards plus a single required gate job.',
            source: `jobs:
  e2e:
    runs-on: ubuntu-latest
    strategy:
      fail-fast: false
      matrix:
        shard: [1, 2, 3, 4]
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npx playwright install --with-deps chromium
      - run: npx playwright test --shard=\${{ matrix.shard }}/4
  e2e-gate:
    needs: e2e
    if: always()
    runs-on: ubuntu-latest
    steps:
      - run: test "\${{ needs.e2e.result }}" = "success"`,
          },
        },
        {
          id: 'dx-shard-matrix-2',
          kind: 'mcq',
          bridge: 'You mentioned uneven shards. How would you fix that properly?',
          interviewer:
            'Shard 3 always finishes in 18 minutes while the others take 8. What is the best long-term fix?',
          options: [
            {
              text: 'Increase the number of shards until the slow one gets smaller by chance',
              why: 'More shards add overhead and do not target the cause. A single huge file stays one unit no matter how many shards exist.',
            },
            {
              text: 'Balance by historical test duration and split very large files into smaller ones',
              why: 'Timing-based splitting assigns work by cost rather than count, and splitting oversized files removes indivisible long units.',
            },
            {
              text: 'Rerun the slow shard automatically until it passes faster',
              why: 'Retries do not change the amount of work in that shard and would hide real failures.',
            },
            {
              text: 'Move the slow tests to a nightly job and stop running them on PRs',
              why: 'This might be a legitimate tactic for a few tests, but as a blanket fix it removes coverage from the path where regressions should be caught.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'dx-shard-matrix-3',
          kind: 'code-bug',
          bridge: 'Right. This pipeline looks parallel, but coverage quietly dropped. Find it.',
          interviewer: 'The suite is 4 shards, yet a quarter of the tests never run in CI. Click the line responsible.',
          code: {
            lang: 'yaml',
            source: `strategy:
  fail-fast: false
  matrix:
    shard: [1, 2, 3]
steps:
  - run: npx playwright test --shard=\${{ matrix.shard }}/4`,
          },
          bugLines: [4],
          explanation:
            'The command splits the suite into four groups, but the matrix only runs shards 1 to 3, so group 4 never executes and CI stays green. Derive both numbers from one source, or add shard 4 to the matrix.',
          fixedSource: `    shard: [1, 2, 3, 4]`,
        },
        {
          id: 'dx-shard-matrix-4',
          kind: 'oneword',
          bridge: 'Last one: the aggregate gate.',
          interviewer:
            'In a workflow, which job keyword makes the gate job wait for every matrix job to finish before it runs?',
          accepted: ['needs'],
          explanation:
            'The needs keyword declares job dependencies. A gate job with needs and if: always() can inspect the matrix result and give branch protection a single stable check name.',
        },
      ],
      takeaway:
        'Shard by measured time, keep shards isolated, disable fail-fast for test matrices, and gate on one aggregate job.',
    },

    // ───────────────────────── 5. Path filters and affected ─────────────────────────
    {
      id: 'dx-path-filters',
      title: 'Path filters and affected-only runs',
      level: 'deep',
      setup:
        "The monorepo runs every pipeline on every PR. The interviewer probes how you skip work safely and what that does to required checks.",
      steps: [
        {
          id: 'dx-path-filters-1',
          kind: 'open',
          interviewer:
            'A docs-only PR triggers the full backend and frontend pipelines. How would you avoid that, and what are the traps of doing it with path filters?',
          modelAnswer:
            "The first tool is the `paths` filter on the workflow trigger, which runs the workflow only when a changed file matches. For a monorepo I give each service its own workflow or job with its own paths. That is simple and visible in the YAML.\n\nThe traps are real. First, filters must include everything the service depends on: shared packages, lockfiles, the workflow file itself, base images. A filter that lists only the service folder lets a change in a shared library ship without its dependents being tested. Second, required status checks: if a whole workflow is skipped because of paths, its checks never report, and in GitHub a required check can stay pending and block the merge. The usual workaround is a lightweight always-running job that detects changes, using a path-filter action or git diff, and then conditionally runs jobs. Skipped jobs inside a running workflow are reported as successful for required checks.\n\nThe third trap is that hand-written path lists rot. For a dependency graph I would use an affected command from Nx or Turborepo, which computes impacted projects from the actual graph. The cost is that it needs a deep enough git history and a correct base commit.",
          keyPoints: [
            'Uses paths filters per service or job',
            'Includes shared packages, lockfiles and workflow file',
            'Skipped workflows can leave required checks pending',
            'Change-detection job gating later jobs as the workaround',
            'Graph-based affected commands instead of hand-written lists',
          ],
          code: {
            lang: 'yaml',
            caption: 'An always-running detector so required checks always report.',
            source: `jobs:
  changes:
    runs-on: ubuntu-latest
    outputs:
      api: \${{ steps.filter.outputs.api }}
    steps:
      - uses: actions/checkout@v4
      - uses: dorny/paths-filter@v3
        id: filter
        with:
          filters: |
            api:
              - 'services/api/**'
              - 'packages/shared/**'
              - '.github/workflows/ci.yml'
  api-tests:
    needs: changes
    if: needs.changes.outputs.api == 'true'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: npm ci && npm test -w services/api`,
          },
        },
        {
          id: 'dx-path-filters-2',
          kind: 'mcq',
          bridge: 'You mentioned required checks. Let me make that concrete.',
          interviewer:
            "A workflow has on.pull_request.paths set to the backend folder, and its job is a required check. A PR changes only the README. What happens?",
          options: [
            {
              text: 'The check passes automatically because nothing relevant changed',
              why: 'GitHub does not auto-pass a check that never started because of a path filter on the workflow trigger.',
            },
            {
              text: 'The workflow is skipped and the required check stays pending, so the PR cannot merge until an admin overrides it',
              why: 'With the filter at the workflow trigger, no run is created and the required context is never reported, which blocks merging. Job-level conditions behave differently.',
            },
            {
              text: 'The workflow runs anyway because required checks ignore path filters',
              why: 'Path filters are applied at trigger time, even for required workflows. They do not get bypassed.',
            },
            {
              text: 'GitHub fails the check with a configuration error',
              why: 'Skipping because of paths is not an error. The workflow simply is not triggered.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'dx-path-filters-3',
          kind: 'code-bug',
          bridge: 'Exactly. Here is a filter someone wrote for the API service. What is missing?',
          interviewer: 'The API depends on packages/shared. A PR changed only the shared package and nothing tested the API. Click the line.',
          code: {
            lang: 'yaml',
            source: `on:
  pull_request:
    paths:
      - 'services/api/**'
jobs:
  api:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: npm ci && npm test -w services/api`,
          },
          bugLines: [4],
          explanation:
            "The filter lists only the service directory. Changes to packages/shared, the lockfile and the workflow file itself never trigger the API tests. Add those paths, or use an affected command that follows the dependency graph.",
          fixedSource: `      - 'services/api/**'
      - 'packages/shared/**'
      - 'package-lock.json'
      - '.github/workflows/api.yml'`,
        },
        {
          id: 'dx-path-filters-4',
          kind: 'code-fill',
          bridge: 'Good. Now the graph-based alternative.',
          interviewer: 'Fill in the blanks so Nx runs tests only for projects affected relative to main.',
          lang: 'yaml',
          template: `- uses: actions/checkout@v4
  with:
    fetch-depth: ___
- run: npx nx ___ -t test --base=origin/main`,
          blanks: [['0'], ['affected']],
          explanation:
            'A shallow clone has no history to diff against, so affected cannot find the base commit. fetch-depth 0 fetches full history. nx affected then runs the target only on projects impacted by the change, following the dependency graph.',
        },
      ],
      takeaway:
        'Filters save minutes but can silently skip coverage or block merges; include dependencies, and prefer a gating job or graph-based affected runs.',
    },

    // ───────────────────────── 6. Monorepo vs polyrepo ─────────────────────────
    {
      id: 'dx-monorepo-polyrepo',
      title: 'Monorepo versus polyrepo',
      level: 'core',
      setup:
        "You are asked to advise a company with about 40 repositories and a shared internal library that has drifted into five incompatible versions.",
      steps: [
        {
          id: 'dx-monorepo-polyrepo-1',
          kind: 'open',
          interviewer:
            'Give me the real trade-offs between a monorepo and many repositories. When would you push back on a monorepo?',
          modelAnswer:
            "A monorepo's strengths are atomic changes across packages, one version of every dependency, easy code sharing and refactoring, and uniform tooling. When a shared library changes, the PR can update every consumer and the tests prove it. Discovery is easy because everything is searchable.\n\nThe costs are tooling and CI. Without caching and affected-only builds, CI time and cost grow with the whole repo, so you need a build tool like Nx, Turborepo or Bazel. You also need explicit ownership through a CODEOWNERS file, and permissions are coarser, since access control is usually per repo. Git itself can slow down at very large scale, and a broken main affects everyone.\n\nPolyrepo gives autonomy: independent release cycles, per-repo permissions and small, fast pipelines. The price is version skew, duplicated tooling, hard cross-repo refactors, and dependency upgrades that take weeks.\n\nI'd push back on a monorepo when teams have truly independent lifecycles, different tech stacks, or strict access boundaries, or when there is no appetite to invest in the build tooling. My default for a related set of services built by one organisation is a monorepo with cached, affected-only CI. I would measure CI minutes per PR and time to land a cross-cutting change.",
          keyPoints: [
            'Atomic cross-package changes and a single dependency version',
            'CI cost growth needs caching and affected-only builds',
            'Ownership via CODEOWNERS, coarser access control',
            'Polyrepo autonomy versus version skew and hard refactors',
            'Gives a recommendation and metrics to judge it',
          ],
        },
        {
          id: 'dx-monorepo-polyrepo-2',
          kind: 'mcq',
          bridge: 'Reasonable. Which cost tends to hurt first after the move?',
          interviewer: 'Six months after consolidating into one repository with no new tooling, what is most likely to be the main complaint?',
          options: [
            {
              text: 'Developers cannot find code any more',
              why: 'Search across one repository is usually easier, so discovery generally improves.',
            },
            {
              text: 'Every PR runs everything, so CI is slow and expensive',
              why: 'Without affected-only runs and caching, pipelines scale with the whole codebase. This is the most common first pain.',
            },
            {
              text: 'Library upgrades take longer because versions must be published',
              why: 'In a monorepo internal packages are consumed from source, so this is a polyrepo problem, not a monorepo one.',
            },
            {
              text: 'Teams can no longer deploy independently under any circumstance',
              why: 'Independent deploys are still possible with per-service pipelines. The repository layout does not force a single release.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'dx-monorepo-polyrepo-3',
          kind: 'oneword',
          bridge: 'Yes. And ownership?',
          interviewer:
            'Which file in a GitHub repository maps paths to the people or teams that must review changes to them?',
          accepted: ['CODEOWNERS', 'CODEOWNERS file'],
          explanation:
            'CODEOWNERS lets you require review from the owning team for each directory. In a monorepo it is the main mechanism that keeps shared ownership clear and reviews routed correctly.',
        },
        {
          id: 'dx-monorepo-polyrepo-4',
          kind: 'open',
          bridge: 'Now apply it to the company I described.',
          interviewer:
            'So: 40 repositories, a shared library at five versions, no appetite for a big-bang migration. What do you recommend?',
          modelAnswer:
            "I would not do a big-bang merge. The real pain here is version skew on the shared library, so I'd attack that first and keep the repository question open.\n\nStep one is to establish who owns the library and publish a single supported version with a deprecation policy, then automate upgrades with a dependency bot so consumers move in small PRs. If that fixes the skew, we may not need a monorepo at all.\n\nIf the skew keeps coming back because changes need to be coordinated, I'd migrate incrementally. Start with the shared library and the three or four services that change with it most often. Preserve git history with a subtree or filter-repo import, add the build tool, remote cache and CODEOWNERS, and run affected-only CI from day one. I'd leave the long-tail repositories where they are until there is a reason to move them.\n\nThe decision rule is evidence: how often do changes span repositories, and how long does a library upgrade take across all consumers? I'd record those before and after, together with CI minutes per PR, so the team can see whether the move paid off, and stop if it didn't.",
          keyPoints: [
            'Rejects a big-bang migration',
            'Treats version skew as the actual problem first',
            'Migrates incrementally, starting with tightly coupled repositories',
            'Brings caching, affected builds and CODEOWNERS along',
            'Defines measurable success criteria',
          ],
        },
      ],
      takeaway:
        'A monorepo trades repository sprawl for tooling investment; migrate incrementally and judge it with data on cross-repo change cost and CI cost.',
    },

    // ───────────────────────── 7. Docker Compose local dev ─────────────────────────
    {
      id: 'dx-local-compose',
      title: 'Local development with Docker Compose',
      level: 'warmup',
      setup:
        "New hires currently need two days and a long wiki page to run the product locally. The interviewer asks how you would shrink that.",
      steps: [
        {
          id: 'dx-local-compose-1',
          kind: 'open',
          interviewer:
            'A new engineer needs Postgres, Redis, an API and a worker running locally. How do you make it a single command, and how do you keep it close to production?',
          modelAnswer:
            "I would define the stack in a `compose.yaml` checked into the repo, so `docker compose up` starts the database, cache, API and worker. The dependencies use the same major versions and engines as production, such as Postgres 16 instead of SQLite, because differences in SQL behaviour and extensions are exactly the bugs you want to catch early.\n\nTwo details separate a toy setup from a good one. First, readiness: `depends_on` only orders container start. I add a healthcheck on the database and use `condition: service_healthy`, so the API doesn't crash-loop while Postgres boots. Second, the inner loop: bind mounts or Compose watch sync the source into the container, so edits show up without a rebuild, and a rebuild is triggered only when the manifest changes.\n\nParity has limits. Compose can't reproduce managed cloud services, network policies or scale, so I fake those with local equivalents, such as MinIO for S3, and document the gaps. Configuration comes from env files with safe defaults, and secrets are never committed. I'd measure time from clone to a working request and have a new joiner try it quarterly.",
          keyPoints: [
            'One command from a committed compose file',
            'Same engines and major versions as production',
            'Healthcheck with service_healthy, not just depends_on ordering',
            'Fast inner loop through bind mounts or watch',
            'Names the limits of parity and measures time to first request',
          ],
          code: {
            lang: 'yaml',
            caption: 'API waits for a healthy database.',
            source: `services:
  db:
    image: postgres:16
    environment:
      POSTGRES_PASSWORD: dev
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres"]
      interval: 5s
      retries: 10
  api:
    build: .
    depends_on:
      db:
        condition: service_healthy
    ports:
      - "8080:8080"`,
          },
        },
        {
          id: 'dx-local-compose-2',
          kind: 'code-bug',
          bridge: 'Good. Here is a version a teammate wrote. The API crashes on a fresh start about half the time.',
          interviewer: 'Click the line that causes the race.',
          code: {
            lang: 'yaml',
            source: `services:
  db:
    image: postgres:16
    environment:
      POSTGRES_PASSWORD: dev
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres"]
      interval: 5s
      retries: 10
  api:
    build: .
    depends_on:
      - db
    ports:
      - "8080:8080"`,
          },
          bugLines: [13],
          explanation:
            'The short depends_on form only waits for the db container to start, not for Postgres to accept connections, even though a healthcheck is defined. Use the long form with condition: service_healthy.',
          fixedSource: `    depends_on:
      db:
        condition: service_healthy`,
        },
        {
          id: 'dx-local-compose-3',
          kind: 'code-fill',
          bridge: 'Next, the edit-and-see loop.',
          interviewer: 'Fill in the Compose watch actions: sync source changes into the running container, and rebuild when the dependency manifest changes.',
          lang: 'yaml',
          template: `services:
  api:
    build: .
    develop:
      watch:
        - action: ___
          path: ./src
          target: /app/src
        - action: ___
          path: package.json`,
          blanks: [['sync'], ['rebuild']],
          explanation:
            'sync copies changed files into the container so the dev server can hot reload, while rebuild recreates the image when something like package.json changes. Watch requires a recent Docker Compose version, so check what your team has installed.',
        },
        {
          id: 'dx-local-compose-4',
          kind: 'mcq',
          bridge: 'Last, parity. Which shortcut bites the most?',
          interviewer: 'Which local-versus-production difference is most likely to hide a real bug until release?',
          options: [
            {
              text: 'Using SQLite locally while production runs Postgres',
              why: 'Different engines differ in types, locking, constraints and SQL dialect, so queries and migrations can pass locally and fail or behave differently in production.',
            },
            {
              text: 'Running one replica locally instead of three',
              why: 'This can hide concurrency bugs, but it is usually a smaller and better-understood gap than a different database engine.',
            },
            {
              text: 'Using a smaller dataset locally',
              why: 'Dataset size affects performance, not correctness, in most cases, and everyone expects that difference.',
            },
            {
              text: 'Using a different editor than your teammates',
              why: 'Editors have no effect on runtime behaviour.',
            },
          ],
          answerIndex: 0,
        },
      ],
      takeaway:
        'One command, production-like dependencies, real readiness checks and a fast edit loop get a new hire to a first request quickly.',
    },

    // ───────────────────────── 8. Dev containers, Tilt, Skaffold ─────────────────────────
    {
      id: 'dx-devcontainer-tilt',
      title: 'Dev containers, Tilt and Skaffold',
      level: 'deep',
      setup:
        "The team now runs twelve microservices on Kubernetes, and Compose is no longer enough. The interviewer asks about the options.",
      steps: [
        {
          id: 'dx-devcontainer-tilt-1',
          kind: 'open',
          interviewer:
            'Our local setup uses Compose, but production is Kubernetes with twelve services and everyone sees different tool versions on their laptops. When would you reach for dev containers, and when for Tilt or Skaffold?',
          modelAnswer:
            "They solve different problems. A dev container fixes the toolchain: a `devcontainer.json` points to an image with the exact compiler, linters and CLIs, so every laptop and every Codespace has the same versions. It removes it works on my machine for tools, and it onboards fast. It doesn't run your services by itself.\n\nTilt and Skaffold fix the inner loop against Kubernetes. They watch the source, build images and deploy to a cluster, such as kind or a shared dev cluster. Tilt shines with `live_update`, which syncs changed files into the running container and avoids a full image rebuild. Skaffold's `skaffold dev` gives a similar rebuild-and-redeploy loop and also reuses the same configuration for CI and deploy.\n\nMy choice depends on the gap. If production is Kubernetes and the manifests, ingress and config are part of what breaks, I run the same Helm charts or Kustomize overlays locally through Tilt or Skaffold, which catches deployment bugs early. If only a few services matter, Compose is lighter. The trade-off is resources: twelve services on a laptop is heavy, so I'd support running only the one under change plus shared dev dependencies. I'd measure the edit-to-running time.",
          keyPoints: [
            'Dev containers standardise the toolchain, not the services',
            'Tilt and Skaffold handle the Kubernetes inner loop',
            'Live update avoids full image rebuilds',
            'Reuses real manifests or charts to catch deployment bugs',
            'Notes laptop resource limits and partial-stack options',
          ],
          code: {
            lang: 'text',
            caption: 'A minimal Tiltfile with live update for one service.',
            source: `docker_build(
  'registry.local/api',
  './services/api',
  live_update=[
    sync('./services/api/src', '/app/src'),
    run('npm install', trigger=['./services/api/package.json']),
  ],
)
k8s_yaml('deploy/api.yaml')
k8s_resource('api', port_forwards=8080)`,
          },
        },
        {
          id: 'dx-devcontainer-tilt-2',
          kind: 'mcq',
          bridge: 'Good distinction. Check me on what live update does.',
          interviewer: 'What does Tilt live_update buy you compared with a plain rebuild-and-redeploy?',
          options: [
            {
              text: 'It copies changed files into the running container and restarts only the process, skipping an image build and pod replacement',
              why: 'That is the point: a sync plus optional run step updates the container in place, which turns minutes into seconds for typical edits.',
            },
            {
              text: 'It removes the need for container images in production',
              why: 'Live update is a local development optimisation. Production still deploys immutable images.',
            },
            {
              text: 'It makes the local cluster identical to production',
              why: 'Faster syncing says nothing about parity; you still have to align versions, config and manifests yourself.',
            },
            {
              text: 'It runs tests in parallel automatically',
              why: 'Test parallelism is unrelated to the Tilt sync mechanism.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'dx-devcontainer-tilt-3',
          kind: 'oneword',
          bridge: 'Right. And the Skaffold command for that loop?',
          interviewer: 'Which Skaffold subcommand starts the continuous build-and-deploy development loop?',
          accepted: ['skaffold dev', 'dev'],
          explanation:
            'skaffold dev watches your sources, rebuilds and redeploys on change, and tears resources down when you exit. skaffold run does a one-off build and deploy, which suits CI.',
        },
        {
          id: 'dx-devcontainer-tilt-4',
          kind: 'open',
          bridge: 'Parity is the recurring word. Let me press on it.',
          interviewer:
            "How close is close enough? What must match production in local development, and what is fine to fake?",
          modelAnswer:
            "I split it into things that change behaviour and things that only change scale. The first group must match: database engine and major version, message broker, runtime and language versions, the container base image, the schema and migrations, and how configuration is injected. If any of those differ, you will ship bugs that local runs can't reveal.\n\nThe second group can be faked or shrunk: dataset size, replica counts, autoscaling, managed services replaced with compatible emulators like MinIO or LocalStack, and external SaaS replaced with a stub or a sandbox account. I accept that, but I label it clearly so nobody assumes it is tested locally.\n\nThe cheapest way to keep parity honest is to run the same artifacts. The same Dockerfile builds both local and production images, and the same migrations run through the same tool. Integration tests in CI use Testcontainers or the same Compose file, so drift shows up as a failing build.\n\nThe limits are network policy, IAM, ingress behaviour and real traffic, which only a shared staging environment can cover. So local dev catches the early class of problems, and staging catches the rest. I'd measure how many production incidents trace to environment differences and tighten the gap where it recurs.",
          keyPoints: [
            'Separates behaviour-changing differences from scale differences',
            'Engine, versions, images, migrations and config must match',
            'Emulators for managed services, clearly labelled',
            'Same artifacts and Compose or Testcontainers in CI',
            'Staging still needed for IAM, network and traffic',
          ],
        },
      ],
      takeaway:
        'Dev containers fix the toolchain, Tilt and Skaffold fix the Kubernetes inner loop, and parity means matching what changes behaviour, not scale.',
    },

    // ───────────────────────── 9. Pipeline metrics ─────────────────────────
    {
      id: 'dx-pipeline-metrics',
      title: 'Measuring pipeline duration as a product metric',
      level: 'core',
      setup:
        "Engineers keep complaining that CI is slow, but the median run time on the dashboard looks fine. The interviewer wants to see how you reason about it.",
      steps: [
        {
          id: 'dx-pipeline-metrics-1',
          kind: 'open',
          interviewer:
            'How would you treat pipeline duration as a product metric for your internal developers? What would you measure and why?',
          modelAnswer:
            "I'd treat developers as customers and measure what they feel: the time from pushing a commit to a trustworthy result. That is queue time plus run time plus retries, not just the job's execution time.\n\nI would track percentiles, not averages. The p50 shows the typical experience, the p90 or p95 shows the pain that generates complaints. I break duration down by stage so I can see the critical path, since speeding up a job that isn't on it gains nothing. Alongside speed I track reliability, because a fast pipeline that is flaky is slow in practice: the flake rate, the rerun rate, and the failure rate that isn't caused by the change under test. I also track cost per run and cache hit rate, so optimisation doesn't just move spend around.\n\nThe data comes from the CI provider's API or webhooks into a dashboard, with a target such as p90 under ten minutes agreed with the teams. I review it regularly and add a regression alert when p90 jumps. And I'd confirm with a short developer survey, since the numbers can miss things like a slow local loop.",
          keyPoints: [
            'Measures push-to-result including queue time and retries',
            'Uses p50 and p90 rather than averages',
            'Breaks down by stage and finds the critical path',
            'Tracks flakiness and reruns alongside speed',
            'Sets a target and alerts on regressions',
          ],
          code: {
            lang: 'bash',
            caption: 'Quick pull of recent run timings with the GitHub CLI.',
            source: `gh run list --workflow ci.yml --limit 200 \\
  --json startedAt,updatedAt,conclusion \\
  | jq -r '.[] | [.startedAt, .updatedAt, .conclusion] | @csv'`,
          },
        },
        {
          id: 'dx-pipeline-metrics-2',
          kind: 'mcq',
          bridge: 'That matches our dashboard problem. Which number explains it?',
          interviewer: 'The median pipeline takes 9 minutes, yet developers say it is painfully slow. Which is the most likely explanation?',
          options: [
            {
              text: 'The median is the best measure, so developers are exaggerating',
              why: 'The median hides the tail. A meaningful share of runs can be very slow and still leave the median healthy.',
            },
            {
              text: 'The tail latency and queue time are high, so many developers regularly wait much longer than the median',
              why: 'The p90 or p95 and runner queueing capture the worst experiences, and these drive perception far more than the middle of the distribution.',
            },
            {
              text: 'Developers only look at the first job of the pipeline',
              why: 'Developers wait for the whole result. Per-job duration is not what they experience.',
            },
            {
              text: 'The cache hit rate must be exactly 100 percent',
              why: 'A perfect hit rate is not realistic, and it says nothing about queue time or tail runs.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'dx-pipeline-metrics-3',
          kind: 'open',
          bridge: 'Agreed. Flakiness came up. What do you actually do about it?',
          interviewer:
            "A quarter of red builds pass on rerun. The team's habit is to just hit rerun. How do you deal with that without slowing everyone down?",
          modelAnswer:
            "Rerun culture is expensive because it burns minutes, delays merges and, worse, teaches people to ignore red. I'd first measure it: for each test, how often does it fail and then pass on the same commit. That identifies the worst offenders, and usually a small number account for most of the noise.\n\nThen I use a quarantine policy. A test that crosses a flake threshold is moved to a non-blocking job with an owner and a ticket, so it stops blocking everyone but isn't silently deleted. There's a deadline to fix or remove it. This keeps main trustworthy while the work gets done.\n\nAutomatic retries are a tool I use carefully. A single retry for known infrastructure noise can be acceptable, but I report retried passes as flaky in the results, not as clean passes, otherwise retries hide the problem and inflate duration. The root causes are usually shared state, timing assumptions, network calls to real services and test order dependencies, so I fix by isolating data, replacing sleeps with explicit waits and mocking external calls.\n\nI'd track the flake rate and rerun rate as first-class metrics, and publish the top flaky tests per team each week.",
          keyPoints: [
            'Measures per-test flake rate on the same commit',
            'Quarantines with owner and deadline rather than deleting',
            'Retries reported as flaky, not as clean passes',
            'Root causes: shared state, timing, external calls',
            'Tracks flake and rerun rate as metrics',
          ],
        },
        {
          id: 'dx-pipeline-metrics-4',
          kind: 'code-fill',
          bridge: 'Finally, a quick script to see the failure count.',
          interviewer: 'Fill in the blanks to fetch start times and count failed runs from the last 200 CI runs.',
          lang: 'bash',
          template: `gh run list --workflow ci.yml --limit 200 --json ___,updatedAt,conclusion \\
  | jq '[.[] | select(.conclusion == "___")] | length'`,
          blanks: [['startedAt'], ['failure']],
          explanation:
            'gh run list can emit JSON fields such as startedAt, updatedAt and conclusion, and jq filters them. Subtracting the two timestamps gives duration, and the conclusion value for a failed run is failure.',
        },
      ],
      takeaway:
        'Measure the developer-felt wait at p90, including queues and flakiness, and set a target the way you would for a product.',
    },

    // ───────────────────────── 10. CI cost ─────────────────────────
    {
      id: 'dx-cost',
      title: 'CI minutes, runner sizing and idle environments',
      level: 'core',
      setup:
        "Finance has noticed that the CI and preview-environment bill doubled in a quarter. The interviewer asks how you would respond.",
      steps: [
        {
          id: 'dx-cost-1',
          kind: 'open',
          interviewer:
            'Our CI bill doubled in a quarter. Where do you look, and what levers do you pull without hurting developer speed?',
          modelAnswer:
            "I'd start by attributing spend: minutes by repository, workflow, job and runner size, and by trigger. Most of the cost usually sits in a few workflows, and the Pareto view shows where to focus.\n\nThe cheapest levers first. Cancel superseded runs with `concurrency` and `cancel-in-progress`, so a new push on a PR cancels the old run. Add path filters or affected-only runs so docs changes don't trigger the full suite. Add dependency and build caching, which saves both minutes and time. Set timeouts on jobs so a hung job doesn't burn six hours. And look at scheduled workflows and duplicate triggers, such as both push and pull_request running the same work on the same branch.\n\nThen runner sizing. A bigger runner costs more per minute, but if a job is parallel and finishes proportionally faster, the cost can be nearly the same and developers wait less. If the job is single-threaded, a bigger runner is waste. So I measure CPU use and pick per job. Self-hosted runners with autoscaling can lower unit cost at high volume, but add operational burden and security concerns.\n\nI'd report minutes and cost per PR, keeping speed and cost on the same dashboard so optimisation of one doesn't quietly damage the other.",
          keyPoints: [
            'Attributes spend by workflow, job, runner and trigger',
            'Cancels superseded runs with concurrency',
            'Avoids duplicate triggers, adds timeouts and filters',
            'Sizes runners by measured parallelism',
            'Tracks cost per PR alongside speed',
          ],
          code: {
            lang: 'yaml',
            caption: 'Cancel stale runs and bound hung jobs.',
            source: `on:
  pull_request:
concurrency:
  group: ci-\${{ github.workflow }}-\${{ github.ref }}
  cancel-in-progress: true
jobs:
  test:
    runs-on: ubuntu-latest
    timeout-minutes: 20
    steps:
      - uses: actions/checkout@v4
      - run: npm ci && npm test`,
          },
        },
        {
          id: 'dx-cost-2',
          kind: 'code-bug',
          bridge: 'Good. This config was meant to cancel old runs, but the bill says otherwise.',
          interviewer: 'Click the line that stops the cancellation from ever working.',
          code: {
            lang: 'yaml',
            source: `on: pull_request
concurrency:
  group: ci-\${{ github.sha }}
  cancel-in-progress: true
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - run: npm test`,
          },
          bugLines: [3],
          explanation:
            'Each push has a new commit SHA, so every run lands in its own concurrency group and nothing is ever cancelled. Group by workflow and ref (the PR branch) so a newer push cancels the older run.',
          fixedSource: `  group: ci-\${{ github.workflow }}-\${{ github.ref }}`,
        },
        {
          id: 'dx-cost-3',
          kind: 'mcq',
          bridge: 'Right. On runner sizing, which statement is correct?',
          interviewer: 'A 20 minute test job runs on a 2-core runner. Someone proposes an 8-core runner that costs more per minute. What should you check first?',
          options: [
            {
              text: 'Nothing; more cores always make the job faster and cheaper',
              why: 'Speedups depend on how parallel the work is. A single-threaded or I/O-bound job gains little and just costs more per minute.',
            },
            {
              text: 'Whether the job actually uses the extra cores, by measuring CPU usage and the duration at the larger size',
              why: 'If the job parallelises, a shorter run can offset the higher per-minute price. If it does not, you pay more for the same time. Measure to decide.',
            },
            {
              text: 'Whether the repository uses tabs or spaces',
              why: 'Formatting has no influence on runner economics.',
            },
            {
              text: 'Only the price per minute, since duration is fixed',
              why: 'Duration is not fixed and changes with the number of cores for parallel workloads, so price alone is misleading.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'dx-cost-4',
          kind: 'open',
          bridge: 'Good. The other half of the bill was preview environments.',
          interviewer:
            'We create a preview environment per pull request, and many are left running for weeks. How do you stop paying for idle environments?',
          modelAnswer:
            "I'd make cleanup a default behaviour, not a habit. The primary mechanism is tying the environment's lifetime to the pull request: a workflow on the `closed` event of a PR, merged or not, tears the environment down. It's cheap and handles the common case.\n\nThat isn't enough, because workflows fail, PRs are abandoned and a teardown can silently break. So I add a backstop: every environment is tagged with an owner, the PR number and an expiry or creation time, and a scheduled sweeper deletes anything past its time to live, say a few days of inactivity, after checking the PR state. Tags matter for attribution too, so the bill can be broken down by team.\n\nFor cost reduction while it is alive, I scale preview environments down: small instance sizes, shared databases with per-environment schemas where safe, and scheduled shutdown outside working hours. A warning comment on the PR before deletion avoids surprises, and a label can extend the life when needed.\n\nThe caveat is deleting things automatically needs care: only act on resources with the right tags and in the right account, and log every deletion. I'd track the count and cost of idle environments as a metric and alert when it grows.",
          keyPoints: [
            'Teardown tied to the PR closed event',
            'Scheduled sweeper with TTL as a backstop',
            'Tags for owner, PR and creation time',
            'Scale-down and shared resources to cut cost',
            'Safeguards on automated deletion and metrics on idle cost',
          ],
          code: {
            lang: 'yaml',
            caption: 'Teardown on close, plus a daily backstop sweeper.',
            source: `on:
  pull_request:
    types: [closed]
  schedule:
    - cron: '0 3 * * *'
jobs:
  teardown:
    if: github.event_name == 'pull_request'
    runs-on: ubuntu-latest
    steps:
      - run: ./scripts/destroy-preview.sh "pr-\${{ github.event.number }}"
  sweep:
    if: github.event_name == 'schedule'
    runs-on: ubuntu-latest
    steps:
      - run: ./scripts/sweep-previews.sh --older-than 72h`,
          },
        },
      ],
      takeaway:
        'Cancel superseded runs, size runners by measurement, and give every environment an owner and an expiry.',
    },

    // ───────────────────────── 11. Toil and cognitive load ─────────────────────────
    {
      id: 'dx-toil',
      title: 'Reducing toil and cognitive load',
      level: 'warmup',
      setup:
        "The final round of the platform interview is about the unglamorous side of developer experience: defaults, errors and documentation.",
      steps: [
        {
          id: 'dx-toil-1',
          kind: 'open',
          interviewer:
            'Engineers on three teams each have their own scripts and conventions for building, testing and running services. How do you reduce cognitive load without forcing a heavy framework on them?',
          modelAnswer:
            "I'd give every repository the same small set of entry points, such as `make test`, `make lint`, `make run` or a `just` file, so nobody has to learn how each project works. What the commands do internally can differ, but the interface is consistent. That is cheap and doesn't require a framework.\n\nThen I'd lean on sensible defaults: a project template or generator with CI, linting, formatting, a Dockerfile and a README already set up, plus pre-commit hooks and a shared CI workflow that repositories call. Defaults should be overridable, because a golden path that can't flex gets abandoned.\n\nError messages are part of the experience. A failing script should say what went wrong, why it likely happened and the exact command to fix it. Failing fast with a clear message at setup time beats a cryptic stack trace ten minutes into a build.\n\nI'd measure adoption and friction: the share of repositories using the template, time for a new joiner to ship a first change, the number of recurring questions in the support channel, and a short periodic survey. The trade-off is standardisation versus autonomy, so I'd start with the pain points teams already feel and let the paved road win by being easier, not by mandate.",
          keyPoints: [
            'Consistent entry points across repositories',
            'Templates and shared workflows with overridable defaults',
            'Actionable error messages that name the fix',
            'Measures adoption, onboarding time and support load',
            'Standardise by being easier, not by mandate',
          ],
        },
        {
          id: 'dx-toil-2',
          kind: 'mcq',
          bridge: 'You said errors matter. Pick the one you would want to see.',
          interviewer: 'Docker is not running when someone executes the setup script. Which error message is best?',
          options: [
            {
              text: 'Error: command failed with exit code 1',
              why: 'It tells the engineer nothing about the cause or the fix, so they have to dig through the script.',
            },
            {
              text: 'docker: not found. Install Docker Desktop (link) and rerun ./dev setup',
              why: 'It states what is wrong, where to get what is needed and what to run next, which is the shape of an actionable error.',
            },
            {
              text: 'Something went wrong, please contact the platform team',
              why: 'It creates a support ticket for a problem the script could have explained itself.',
            },
            {
              text: 'Unhandled exception at line 212 of setup.sh',
              why: 'Internal line numbers describe the implementation, not the problem or the remedy.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'dx-toil-3',
          kind: 'code-fill',
          bridge: 'Show me that in a script.',
          interviewer: 'Fill in the blanks so the setup script stops on any error and exits with a non-zero status after printing a helpful message.',
          lang: 'bash',
          template: `#!/usr/bin/env bash
___
command -v docker >/dev/null || { echo "docker not found: install Docker Desktop, then rerun ./dev setup" >&2; exit ___; }`,
          blanks: [['set -euo pipefail', 'set -eu', 'set -e'], ['1']],
          explanation:
            'set -euo pipefail makes the script stop on errors, unset variables and failed pipeline stages. The message goes to stderr and exit 1 signals failure to callers and CI.',
        },
        {
          id: 'dx-toil-4',
          kind: 'open',
          bridge: 'Last piece: documentation that rots.',
          interviewer:
            'Our setup wiki is always out of date. How do you make documentation stay current?',
          modelAnswer:
            "Docs rot when they are far from the code and nobody is accountable. So I move them closer and make staleness visible.\n\nFirst, docs live in the repository next to the code, reviewed in the same pull request, with a PR template item asking whether docs need updating. Ownership follows CODEOWNERS, so the team that changes the behaviour reviews the docs.\n\nSecond, I make them executable wherever possible. The best setup doc is a script: the README says to run `./dev setup`, and CI runs that same command on a clean machine or container regularly. If the instructions break, the build breaks. The same applies to code samples, which I extract and test, and to generated reference docs like API specs, which come from the source and can't drift.\n\nThird, add cheap hygiene: link checking in CI, a last-reviewed date on runbooks with a scheduled reminder issue, and a feedback link on each page. New joiners are the best detectors, so I ask them to fix whatever they hit during onboarding, and count that as a contribution.\n\nI'd track onboarding time and the number of docs-related questions in the support channel, and prune pages nobody reads rather than maintaining everything.",
          keyPoints: [
            'Docs in the repo, reviewed with the code',
            'Executable docs verified by CI',
            'Generated reference material that cannot drift',
            'Link checks and review reminders with owners',
            'Uses new joiners as detectors and prunes unused pages',
          ],
        },
      ],
      takeaway:
        'Consistent commands, actionable errors and docs verified by CI cut toil more than another framework would.',
    },

    // ───────────────────────── 12. Merge queue ─────────────────────────
    {
      id: 'dx-merge-queue',
      title: 'Merge queues and keeping main green',
      level: 'core',
      setup:
        "Two PRs were each green on their own, and main went red as soon as both merged. The interviewer asks how you stop that.",
      steps: [
        {
          id: 'dx-merge-queue-1',
          kind: 'open',
          interviewer:
            "Main breaks about twice a week because two PRs that each passed CI conflict semantically once both land. How do you fix that, and what does it cost?",
          modelAnswer:
            "Each PR was tested against the main of an hour ago, not against main plus the PRs merged since. A **merge queue** fixes exactly that: when a PR is approved, it joins a queue, the queue builds a temporary branch of current main plus that PR (and the PRs ahead of it), runs CI on that combination, and only merges if it's green. Main only ever receives commits that were tested in their final position.\n\nThe costs are real. CI runs again on every queued change, so CI spend and queue latency go up. To contain that I'd tune the queue: batch several PRs per build with a group size, so one run validates a few changes, and run only the required checks in the queue, with the slow suites kept on a nightly. The other cost is bisecting when a batch fails: the queue ejects the offender and retests the rest.\n\nThe gotcha that stalls everyone the first time: required workflows must also trigger on the `merge_group` event, otherwise the queue entry waits forever for statuses that never get reported. And path filters interact badly with it, so the required check names must report in both contexts.\n\nI'd weigh it against the alternative of requiring branches to be up to date before merging. That is simpler but serializes everyone into rebase-and-wait loops, which is worse beyond a handful of contributors. I'd measure red-main minutes per week and median time from approval to merge.",
          keyPoints: [
            'PRs tested against stale main cause semantic conflicts',
            'Queue builds main plus the PR, merges only if green',
            'Costs: extra CI runs and queue latency, mitigated by batching and a trimmed required set',
            'Workflows must trigger on merge_group',
            'Compares against require-up-to-date branches and measures red-main time',
          ],
          code: {
            lang: 'yaml',
            source:
              "on:\n  pull_request:\n  merge_group:\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n      - run: npm ci && npm test",
          },
        },
        {
          id: 'dx-merge-queue-2',
          kind: 'code-bug',
          bridge: "Right. Here is a team that enabled the queue and now every PR sits in it forever.",
          interviewer: 'Click the line that makes queue entries wait forever for the required check.',
          code: {
            lang: 'yaml',
            source:
              "name: ci\non:\n  pull_request:\n  push:\n    branches: [main]\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - run: npm test",
          },
          bugLines: [3],
          explanation:
            'The merge queue runs checks on a temporary merge_group branch, and this workflow has no merge_group trigger, so the required test check is never reported and the queue entry times out. Add merge_group to the on: block.',
          fixedSource:
            "  pull_request:\n  merge_group:",
        },
        {
          id: 'dx-merge-queue-3',
          kind: 'open',
          bridge: "Good. Different angle: it is Monday and main has been red for an hour with people queuing behind it.",
          interviewer:
            "Main is red right now, nobody can merge, and three people say it is not their change. What do you do, and what policy do you put in place so it is shorter next time?",
          modelAnswer:
            "First, restore green, then find who owns it. I look at the first failing commit on main, not the latest, and if the cause is a recent merge, I **revert it** right away rather than debugging on a red trunk. A revert PR is quick to review and gets everyone unblocked. If the failure doesn't line up with a commit, I suspect infrastructure or a flake: an expired token, a registry outage, a moved base image tag, or a test that depends on the date. I'd rerun on the previous green commit to tell the two apart.\n\nWhile that's going, I announce it in the team channel so nobody keeps merging into red, and pause the queue or require a green main if that's configurable.\n\nFor the policy: a written rule that a broken main is top priority, with the author of the culprit commit responsible for revert or fix within a fixed time, say thirty minutes. Revert first is the default. I'd also make it hard to get here: merge queue, required checks that really cover the build, and alerts when main is red for more than ten minutes, routed to whoever merged last.\n\nThe measures are minutes of red main per week and time to revert. The goal is that a red main is rare and short, and that nobody needs a hero to fix it.",
          keyPoints: [
            'Finds the first failing commit and reverts first',
            'Distinguishes a bad change from infrastructure or flaky causes by rerunning a known-good commit',
            'Tells the team and pauses merges into a red trunk',
            'Written policy with owner and time limit for fixing main',
            'Prevention with a merge queue, alerts, and metrics on red-main time',
          ],
        },
      ],
      takeaway:
        'Test the merge result, not the branch: a merge queue with merge_group triggers keeps main green, and a revert-first policy keeps red spells short.',
    },
  ],
}
