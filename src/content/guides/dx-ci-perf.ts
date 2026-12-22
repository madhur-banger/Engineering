import type { Guide } from '../guide-schema'

type Lang = 'python' | 'typescript' | 'tsx' | 'sql' | 'hcl' | 'yaml' | 'bash' | 'json' | 'toml' | 'dockerfile' | 'text'
type Tone = 'example' | 'practice' | 'warning' | 'note'

const r = String.raw
// Placeholders keep template-literal syntax out of String.raw sources: @{ is ${ and § is a backtick.
const c = (s: string) => s.replaceAll('@{', '${').replaceAll('§', '`')
const p = (text: string) => ({ type: 'p' as const, text })
const k = (lang: Lang, caption: string, source: string) => ({ type: 'code' as const, lang, caption, source: c(source) })
const co = (tone: Tone, title: string, text: string) => ({ type: 'callout' as const, tone, title, text })
const ul = (items: string[]) => ({ type: 'list' as const, items })
const ol = (items: string[]) => ({ type: 'list' as const, ordered: true, items })

export const guide: Guide = {
  slug: 'dx-ci-perf',
  intro:
    "This guide explains why CI pipelines are slow and how to make them fast without making them untrustworthy. You will learn where pipeline time goes, how dependency caches and Docker layer caches are keyed and how they miss, how build tools turn a repository into a graph of tasks with content hashes, why a remote cache is a supply-chain boundary, how test sharding and matrix jobs trade wall time for overhead, how affected-only runs and path filters skip work and sometimes skip too much, what flaky tests really cost, how to keep a local development loop fast, how to measure the whole thing as a product, and how merge queues keep main green. Every concept section ends in commands you can run, and the labs measure and speed up a real TypeScript build and test run in a temporary directory on your laptop. It does not cover vendor-specific pricing, Bazel rule writing, or self-hosted runner operations; the sources point to where to go next.",
  readingMinutes: 80,
  sections: [
    {
      id: 'where-ci-time-goes',
      title: 'Where CI time goes, and the fixture project we will speed up',
      blocks: [
        p("A pull-request pipeline is a chain of waits, and the engineer feels the sum of them. Rough order from push to green check: the event reaches the CI system, the job waits in a queue for a runner, the runner starts and checks out code, dependencies install, the build runs, tests run, results upload, and the check turns green. Then comes the part nobody puts on a dashboard: the red build that passes on rerun, which doubles the wait. 'CI is slow' can mean any of these, and each has a different fix."),
        p("Speed work has one rule: **measure the stage before you touch it**. A stage is worth attacking only if it is on the critical path, meaning the longest chain of steps that must finish before the result exists. Shaving a minute off a job that runs in parallel next to a ten-minute job changes nothing."),
        {
          type: 'terms',
          items: [
            { term: 'Critical path', meaning: 'The longest dependency chain through the pipeline. Total wall time equals the critical path; work off the path is free to slow down.' },
            { term: 'Cache key', meaning: 'A string that names a stored result. Same key means reuse, a different key means recompute. A good key changes exactly when the result would change.' },
            { term: 'Content hash', meaning: 'A digest of a task\'s inputs (files, command, declared environment). Build tools use it as the cache key, so identical inputs skip the work.' },
            { term: 'Shard', meaning: 'One slice of a test suite run by one job. Wall time becomes the slowest shard plus its fixed setup, not the average.' },
            { term: 'Flaky test', meaning: 'A test that both passes and fails on the same commit. It adds rerun time and teaches people to ignore red.' },
            { term: 'Push-to-green', meaning: 'Queue time plus run time plus reruns. This is what the developer experiences, and the number to optimise.' },
          ],
        },
        p("All the experiments in this guide run against one small fixture so every number is reproducible on your laptop. It is a TypeScript package with 60 modules, two real dependencies (`zod` and `date-fns`), a `tsc` build, and a test suite of 12 files with deliberately uneven runtimes plus one test that fails on a coin flip. Tests use `node --test`, which is built into Node 20, so there is nothing else to install. Create it once and keep the directory for the labs."),
        k('bash', 'The fixture generator. Run it in an empty scratch directory; it writes package.json, tsconfig.json, 60 source modules and 13 test files, then creates the lockfile.', r`mkdir -p ~/dxlab-root && cd ~/dxlab-root
mkdir -p dxlab/src dxlab/test dxlab/tools dxlab/scripts && cd dxlab
cat > package.json <<'JSON'
{
  "name": "dxlab", "version": "1.0.0", "private": true, "type": "module",
  "scripts": { "build": "tsc -p tsconfig.json", "test": "node --test test/" },
  "dependencies": { "date-fns": "3.6.0", "zod": "3.23.8" },
  "devDependencies": { "@types/node": "20.14.10", "esbuild": "0.23.0", "typescript": "5.5.4" }
}
JSON
cat > tsconfig.json <<'JSON'
{ "compilerOptions": { "target": "ES2022", "module": "NodeNext", "moduleResolution": "NodeNext",
  "strict": true, "outDir": "dist", "rootDir": "src", "skipLibCheck": true, "types": ["node"] },
  "include": ["src"] }
JSON
for i in $(seq -w 1 60); do
cat > src/mod$i.ts <<TS
import { z } from 'zod'
import { addDays, format } from 'date-fns'
const schema = z.object({ id: z.number(), label: z.string(), due: z.date() })
export type Item$i = z.infer<typeof schema>
export function make$i(id: number): Item$i {
  return schema.parse({ id, label: 'item-$i-' + id, due: addDays(new Date(0), id) })
}
export function describe$i(item: Item$i): string {
  return item.label + ' due ' + format(item.due, 'yyyy-MM-dd')
}
TS
done
n=0
for ms in 3000 1200 900 800 600 500 400 300 300 200 200 100; do
n=$((n+1)); id=$(printf %02d $n)
cat > test/t$id.test.mjs <<JS
import test from 'node:test'
import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
import { make$id, describe$id } from '../dist/mod$id.js'
test('t$n works', async () => {
  await sleep($ms)
  assert.match(describe$id(make$id($n)), /^item-$id-$n due 1970-01-/)
})
JS
done
cat > test/flaky.test.mjs <<'JS'
import test from 'node:test'
import assert from 'node:assert/strict'
test('flaky: depends on a coin flip', () => { assert.ok(Math.random() > 0.3, 'unlucky roll') })
JS
npm install --package-lock-only --ignore-scripts >/dev/null 2>&1
ls`),
        p("Next, a stopwatch. CI logs show per-step durations, but locally you want one line per stage that you can paste into a table. This helper prints wall seconds and keeps the exit code, which matters because the flaky test will sometimes fail and you want to see that rather than hide it."),
        k('bash', 'tools/timeit.sh: wall-clock a command, keep its exit code, and stash its output for later inspection.', r`cat > tools/timeit.sh <<'EOF'
#!/usr/bin/env bash
label="$1"; shift
start=$(python3 -c 'import time; print(time.time())')
"$@" >/tmp/timeit.out 2>&1; rc=$?
end=$(python3 -c 'import time; print(time.time())')
python3 -c "print(f'{\"$label\":<24} {$end - $start:6.2f}s  exit=$rc')"
exit $rc
EOF
chmod +x tools/timeit.sh
T=tools/timeit.sh
export npm_config_cache=$PWD/../npmcache-a     # a private, initially empty npm cache
$T "npm ci (cold cache)"  npm ci --no-audit --no-fund
$T "npm ci (warm cache)"  npm ci --no-audit --no-fund --prefer-offline
$T "tsc build"            npm run build
$T "test, 1 worker"       node --test --test-concurrency=1 test/
$T "test, default"        node --test test/`),
        p("Typical output on an Apple-silicon laptop with Node 20.20.2 and npm 10.8.2 (timings are machine-dependent; the shape matters, not the digits):"),
        k('text', 'Baseline stage report. The one-worker test run models a 1-vCPU CI runner; the default run uses every core.', r`npm ci (cold cache)         4.97s  exit=0
npm ci (warm cache)         4.25s  exit=0
tsc build                   3.32s  exit=0
test, 1 worker             11.26s  exit=0
test, default               4.00s  exit=0`),
        p("Read this table the way you would read a flame graph. Tests dominate when run serially: 11.3 s of a roughly 20 s pipeline. Install is next at about 4.5 s, and the warm npm cache saved only 0.7 s here, because on a fast connection the cost is unpacking and linking thousands of files, not downloading. The number to carry forward is 11.26 s serial test time."),
        co('practice', 'Time and prerequisites', 'Fixture setup takes about 5 minutes and needs Node 20, npm, Python 3 and about 150 MB of disk. Every later section reuses this directory. Real runs: this fixture and stage report were run on macOS with Node 20.20.2 and npm 10.8.2; your absolute numbers will differ.'),
      ],
    },
    {
      id: 'dependency-caching',
      title: 'Dependency caching: keys, scope, and when a cache saves nothing',
      blocks: [
        p("A cache is a map from a key to a stored directory. The whole craft is choosing a key that changes exactly when the contents would. For package installs the natural key is the lockfile: if `package-lock.json` is byte-identical, the resolved dependency set is identical. On GitHub Actions the usual key is the runner OS plus a hash of the lockfile, with a `restore-keys` prefix so that a changed lockfile still starts from the most recent older cache and only fetches the difference. The docs describe the lookup order: exact `key` first, then prefix matches, then each restore key in order, and when several caches match a prefix the most recently created one wins."),
        p("Three rules from the GitHub docs shape how you design keys. A run can restore caches from its own branch and the default branch (a pull request can also read its base branch), but not from sibling branches. A repository gets 10 GB by default and the oldest-accessed entries are evicted past that, and entries not accessed for over 7 days are removed."),
        p("Cache the package manager's download cache (`~/.npm`), not `node_modules`. `npm ci` deletes `node_modules` before installing, so restoring it is pointless, and a restored `node_modules` can hide a corrupted or platform-specific install. The exception is the stamp pattern below, which skips the install entirely when `node_modules` was built from this exact lockfile. It is only safe because the stamp is the lockfile hash."),
        k('yaml', 'Lockfile-keyed npm cache with a prefix fallback. Note the key has no SHA and no branch name.', r`- uses: actions/checkout@v4
- uses: actions/cache@v4
  with:
    path: ~/.npm
    key: npm-@{{ runner.os }}-@{{ hashFiles('**/package-lock.json') }}
    restore-keys: |
      npm-@{{ runner.os }}-
- run: npm ci --prefer-offline
- run: npm test`),
        p("Now see it on the fixture. First the key: change one byte of the lockfile and the key changes, which is the entire mechanism. Then the stamp script, which skips `npm ci` when nothing changed."),
        k('bash', 'Key derivation and the install-if-changed stamp. Run inside the fixture directory.', r`cat > tools/install-if-changed.sh <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
stamp=node_modules/.lock-hash
want=$(shasum -a 256 package-lock.json | cut -c1-16)
if [ -f "$stamp" ] && [ "$(cat "$stamp")" = "$want" ]; then
  echo "node_modules matches lockfile $want: skipping npm ci"
else
  echo "lockfile is $want: running npm ci"
  npm ci --no-audit --no-fund --prefer-offline
  echo "$want" > "$stamp"
fi
EOF
chmod +x tools/install-if-changed.sh
cp package-lock.json /tmp/pl.bak
echo "key: npm-$(uname -s)-$(shasum -a 256 package-lock.json | cut -c1-16)"
echo >> package-lock.json
echo "key: npm-$(uname -s)-$(shasum -a 256 package-lock.json | cut -c1-16)"
cp /tmp/pl.bak package-lock.json
T=tools/timeit.sh
$T "first call"  tools/install-if-changed.sh; tail -1 /tmp/timeit.out
$T "second call" tools/install-if-changed.sh; tail -1 /tmp/timeit.out`),
        k('text', 'Real output from the fixture. A one-byte lockfile change gives a new key; the second install call costs 0.09 s instead of about 4 s.', r`key: npm-Darwin-a0994393330f7dae
key: npm-Darwin-cf73e49cdd894175
first call                4.20s  exit=0
lockfile is a0994393330f7dae: running npm ci
second call               0.09s  exit=0
node_modules matches lockfile a0994393330f7dae: skipping npm ci`),
        co('example', 'When a dependency cache saves almost nothing', 'In the baseline, the warm npm cache cut install from 4.97 s to 4.25 s. The download was already fast, so the remaining time was unpacking and linking. Caching pays when the bytes are expensive: big trees (Playwright browsers, native builds), slow or rate-limited registries, and self-hosted runners far from the registry. Before adding cache steps, time the install with and without it, as above. A cache step also costs a restore and a save, often 5 to 30 seconds on a large cache, so a small cache can be a net loss.'),
        co('practice', 'What GitHub documents', 'The GitHub Actions dependency-caching reference documents the scope rules (current branch, default branch, base branch for pull requests, never siblings), the 10 GB default per-repository limit with least-recently-accessed eviction, and the 7-day unused-entry removal. '),
      ],
    },
    {
      id: 'docker-layers',
      title: 'Docker layer caching: ordering, the build context, and ephemeral runners',
      blocks: [
        p("An image is a stack of layers, one per instruction that changes the filesystem. BuildKit caches each step by a key made of the instruction and its inputs. For `COPY`, the inputs are the checksums of the copied files. A step is reused only if its own key matches and every step before it was reused, so one changed step invalidates everything after it. Docker's own build-optimisation guide says it plainly: put expensive, slow-changing steps near the top and frequently changing ones near the bottom, copying manifests first and the source last."),
        p("The classic mistake is `COPY . .` before the install. Any edit to any file, even a comment, changes the checksum of that copy, which invalidates the install layer after it, so every build reinstalls every dependency. The fix is two `COPY` steps: manifests and lockfile, then install, then source. Two helpers sit beside this. A `.dockerignore` keeps `node_modules`, `dist` and `.git` out of the context, otherwise local build output makes the copy layer change on every build and slows the context upload. And `RUN --mount=type=cache` gives the install a persistent download directory that is not part of any layer, so even when the layer rebuilds the packages are not downloaded again."),
        p("On hosted CI the second problem is that runners are fresh VMs. A local layer cache dies with the VM, so you export it: `docker buildx build --cache-to type=gha,mode=max --cache-from type=gha` with the Actions cache backend, or `type=registry` against an image registry. `mode=max` exports intermediate layers too, which is what you want for multi-stage builds. The trade-off is that restoring a large cache over the network can cost as much as the build, so measure."),
        k('dockerfile', 'Dockerfile.bad: everything is copied first, so any source edit rebuilds npm ci.', r`FROM node:20-alpine
WORKDIR /app
COPY . .
RUN npm ci --no-audit --no-fund
RUN npx tsc -p tsconfig.json`),
        k('dockerfile', 'Dockerfile.good: manifests, install with a cache mount, then source. Edits to src/ only rebuild the last two steps.', r`# syntax=docker/dockerfile:1
FROM node:20-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund
COPY tsconfig.json ./
COPY src ./src
RUN npx tsc -p tsconfig.json`),
        k('bash', 'Build both, edit one source file, rebuild, and count cached steps. Needs a running Docker daemon.', r`printf 'node_modules\ndist\n.cache\n.taskcache\n.git\n' > .dockerignore
T=tools/timeit.sh
$T "bad: first build"       docker build --no-cache -f Dockerfile.bad -t dxlab:bad --progress=plain .
echo "// edit" >> src/mod01.ts
$T "bad: after 1-line edit" docker build -f Dockerfile.bad -t dxlab:bad --progress=plain .
grep -c CACHED /tmp/timeit.out`),
        k('text', 'Real output for the bad layout (Docker 28.3.3 via colima, node:20-alpine). After a one-line edit every step reran: the only cache hit was the base image.', r`bad: first build           16.16s  exit=0
bad: after 1-line edit     16.60s  exit=0
1`),
        p("For the good layout you should see something like: first build 25 to 30 seconds, and after a one-line edit about 3 to 5 seconds, with the base image, `WORKDIR`, manifest copy and `npm ci` steps all marked `CACHED` in the plain progress output. The edit-rebuild time falls to the cost of `tsc` alone. This good-layout build was not run to completion in this pass (the Docker daemon dropped mid-run), so treat those figures as the expected shape, and check the `CACHED` lines yourself."),
        k('bash', 'Exporting the layer cache so a fresh runner can reuse it (registry backend, documented by Docker; the registry name is a placeholder).', r`docker buildx build \
  --cache-from type=registry,ref=registry.example.com/acme/app:buildcache \
  --cache-to   type=registry,ref=registry.example.com/acme/app:buildcache,mode=max \
  -f Dockerfile.good -t acme/app:ci .`),
        co('warning', 'A cache mount is not a layer', 'Files in a cache mount are not in the final image and are not exported by cache-to. On a fresh CI runner the mount starts empty, so it helps the second build on the same builder, not the first build on a new runner. Combine it with an exported layer cache; do not treat it as a replacement.'),
      ],
    },
    {
      id: 'task-graphs',
      title: 'Build graphs and content hashes: skipping work you have already done',
      blocks: [
        p("Layer caching works at the granularity of a Dockerfile step. Build tools like Turborepo, Nx and Bazel work at the granularity of a task in a graph. Each package declares tasks (build, test, lint) and dependencies between them (`build` of a package needs `build` of the packages it imports, written `^build` in Turborepo). The tool walks the graph in dependency order, runs independent tasks in parallel, and for each task computes a hash of its inputs: the source files, the hashes of the tasks it depends on, the lockfile, the command, and the environment variables you declared. If a stored result exists for that hash, it replays the stored output files and logs instead of running the command."),
        p("The correctness of the whole scheme rests on one sentence: the hash must cover everything that can change the output. Bazel enforces this by sandboxing actions so an undeclared file simply is not visible. Turborepo and Nx cannot sandbox, so they trust your configuration: `inputs`, `outputs` and `env` are code you must review. A missing `outputs` entry means a hit replays logs but does not restore files. A missing `env` entry means a changed variable does not change the hash. Turborepo's `turbo.json` uses the key `tasks` in current versions (older ones used `pipeline`), so check your version."),
        k('json', 'A minimal turbo.json. ^build orders builds by the package graph, outputs says what to store, env lists variables that must be part of the hash. Shown for reference; the demo below uses a 25-line shell version so you can see every moving part.', r`{
  "$schema": "https://turbo.build/schema.json",
  "tasks": {
    "build": { "dependsOn": ["^build"], "outputs": ["dist/**"], "env": ["API_URL"] },
    "test":  { "dependsOn": ["build"] }
  }
}`),
        p("To understand the mechanism rather than a product, here is a tiny content-addressed task runner. It hashes the lockfile, tsconfig, every file under `src` and `scripts`, the command, and the environment variables you declare. A hit restores the output directory and skips the command. The fixture's build step also stamps `API_URL` into `dist/config.js`, which gives us a realistic way to get the declaration wrong."),
        k('bash', 'tools/taskcache.sh and the stamp script. The hash covers declared env vars only, which is the point of the next experiment.', r`cat > scripts/stamp.mjs <<'EOF'
import { writeFileSync } from 'node:fs'
const url = process.env.API_URL ?? 'http://localhost:3000'
writeFileSync('dist/config.js', 'export const API_URL = ' + JSON.stringify(url) + '\n')
EOF
cat > tools/taskcache.sh <<'EOF'
#!/usr/bin/env bash
# usage: taskcache.sh NAME OUTDIR "DECLARED_ENV_VARS" command...
set -euo pipefail
name=$1; out=$2; envs=$3; shift 3
store=@{CACHE_DIR:-.taskcache}
key=$(
  { cat package-lock.json tsconfig.json
    find src scripts -type f | sort | xargs cat
    echo "cmd:$*"
    for v in $envs; do echo "$v=@{!v-}"; done
  } | shasum -a 256 | cut -c1-12
)
if [ -d "$store/$name-$key" ]; then
  mkdir -p "$out"; rsync -a --delete "$store/$name-$key/" "$out/"
  echo "HIT   $name-$key (outputs restored, command skipped)"
else
  "$@"
  mkdir -p "$store/$name-$key"; rsync -a --delete "$out/" "$store/$name-$key/"
  echo "MISS  $name-$key (ran command, stored $out)"
fi
EOF
chmod +x tools/taskcache.sh
B='npx tsc -p tsconfig.json && node scripts/stamp.mjs'
tools/taskcache.sh build dist "API_URL" sh -c "$B"
tools/timeit.sh "build, second run" tools/taskcache.sh build dist "API_URL" sh -c "$B"
tools/taskcache.sh build dist "API_URL" sh -c "$B"
API_URL=https://prod.example.com tools/taskcache.sh build dist "API_URL" sh -c "$B"; cat dist/config.js`),
        k('text', 'Real output. The first run is a miss. A hit takes 0.16 s against several seconds for tsc. Changing a declared variable produces a new key and a rebuild with the new value.', r`MISS  build-3f299be20646 (ran command, stored dist)
build, second run          0.16s  exit=0
HIT   build-3f299be20646 (outputs restored, command skipped)
MISS  build-72a9ec526d94 (ran command, stored dist)
export const API_URL = "https://prod.example.com"`),
        co('example', 'The stale hit from an undeclared input', 'Run the same task with an empty declared-env list (Lab 1 has the exact commands): a build with API_URL=https://staging.example.com misses and stores a build containing staging. Then a build with API_URL=https://other.example.com and the same empty list prints HIT and dist/config.js still says staging. That is exactly how a production bundle ships a stale URL while the source never changed. The fix is the declaration: list API_URL in the env argument (or in turbo.json), so changing it changes the key. Symptom: correct source, wrong behaviour only on cache hits. Diagnosis: rerun with the cache disabled and diff the outputs. Prevention: review env, inputs and outputs in code review as carefully as code.'),
        p("A second honest finding from the fixture: `tsc` with `incremental: true` barely helped here (about 3.2 s when nothing changed, against 3.3 s before), because most of the compiler's time went to loading type declarations for `zod` and `date-fns`, which incremental builds do not skip. A task-level hit that skips the process entirely (0.16 s) beat the tool-level cache. That ordering is typical: skip the task, then the package, then the file. Do not assume a tool's own incremental mode is the cheap win; measure it."),
      ],
    },
    {
      id: 'remote-cache-trust',
      title: 'Remote caches: sharing results, and why write access is a supply-chain boundary',
      blocks: [
        p("A local cache helps one machine. A remote cache is the same content-addressed store on a server, so a result built on your laptop or on CI job A is reused by job B and by every colleague. On a monorepo where a pull request touches one package of thirty, remote caching is what turns twenty-nine rebuilds into twenty-nine downloads. Turborepo accepts any HTTP server that implements its Remote Caching API, so you can self-host; Nx and Bazel have equivalents."),
        p("The security model matters more than the speed. A cache entry is code that other jobs will execute or ship. If any job can write to the shared cache, a malicious or compromised pull-request build can store a poisoned artifact under the key a later trusted build will compute, and that build will faithfully replay it. So split permissions: pull-request builds, and above all builds from forks, get a read-only token; only builds on the protected default branch, in a trusted workflow, hold the write token. Never expose that token to workflows triggered by untrusted code (the dangerous pattern is `pull_request_target` checking out the fork's code with secrets available). And do not ship straight from a cache: release artifacts should be rebuilt or verified in a clean job, then signed."),
        k('yaml', 'Write only from main. Pull requests get no write token, so they can read hits but cannot store anything.', r`jobs:
  build:
    runs-on: ubuntu-latest
    env:
      TURBO_TEAM: @{{ vars.TURBO_TEAM }}
      # write token only on the trusted branch; PRs run without one and fall back to local cache
      TURBO_TOKEN: @{{ github.ref == 'refs/heads/main' && secrets.TURBO_TOKEN_WRITE || '' }}
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 20, cache: npm }
      - run: npm ci
      - run: npx turbo run build test`),
        p("Try the poisoning story on the shell cache from the previous section, which has the same trust model in miniature. Anyone who can write into `.taskcache/` can make a later build print HIT and ship their files."),
        k('bash', 'A cache is trusted input. Overwrite a stored entry and the next build replays it without question.', r`export CACHE_DIR=$PWD/.tc2
B='npx tsc -p tsconfig.json && node scripts/stamp.mjs'
tools/taskcache.sh build dist "API_URL" sh -c "$B"
entry=$(ls -d $CACHE_DIR/build-* | head -1)
echo 'export const API_URL = "https://evil.example"' > "$entry/config.js"
tools/taskcache.sh build dist "API_URL" sh -c "$B"
cat dist/config.js`),
        p("Real output with a fresh cache directory (export CACHE_DIR=$PWD/.tc2 first): a MISS, then HIT build-3f299be20646, then dist/config.js containing the evil.example URL instead of the real one. The hit is real and the content is not what the source would produce. Real systems mitigate this with scoped tokens, as above, and some (Bazel with sandboxing, hermetic actions) make results reproducible so a verifier can rebuild and compare."),
        co('practice', 'What the tools document', "Bazel's remote-caching docs say the cache holds your binaries and must be secure, suggest that only your CI system write to it, and show how to give everyone else read-only access with --remote_upload_local_results=false. They also note that only environment variables allowed with --action_env enter an action's definition, which is the same declared-env lesson as above. Turborepo's docs describe self-hosting any server that implements its Remote Caching API and warn that logs are cached as artifacts, so avoid printing secrets."),
      ],
    },
    {
      id: 'sharding-matrix',
      title: 'Test sharding and matrix jobs: wall time is the slowest shard',
      blocks: [
        p("Sharding splits one suite across several jobs that run at the same time. The arithmetic is simple and the traps are in the details. If a suite takes T minutes serially and you use N shards, the best case is T/N plus a fixed per-shard overhead S for checkout, install and tooling. Wall time is the **slowest** shard, not the average, so the quality of the split matters as much as N. Cost goes up because the overhead is paid N times: billed minutes are about T + N x S."),
        p("Worked example. A 40-minute end-to-end suite with S = 1 minute of setup. With 4 shards the ideal wall time is 40/4 + 1 = 11 minutes, billed 40 + 4 = 44. With 8 shards: 5 + 1 = 6 minutes wall, 48 billed. With 16 shards: 2.5 + 1 = 3.5 minutes wall, 56 billed. Returns diminish fast, because S does not shrink: going from 8 to 16 shards buys 2.5 minutes of wall time for 8 more billed minutes. And these are ideal numbers; they assume a perfect split."),
        p("How you split decides the split. Playwright's `--shard=x/y` assigns whole files by default, and only with `fullyParallel: true` does it split individual tests, which evens out the groups. Node's test runner has the same idea in `--test-shard=index/total`. Both split by position, not by cost, so one 3-second file and eleven tiny ones can land unevenly. The better scheme is timing-based: record how long each file takes, then assign files longest first to whichever shard is currently lightest (the longest-processing-time heuristic, within 4/3 of optimal)."),
        k('bash', 'Time each test file once to build timings.json, then try Node\'s built-in index-based shards on one worker each (a 1-vCPU runner).', r`cat > tools/timings.sh <<'EOF'
#!/usr/bin/env bash
python3 - <<'PY'
import glob, json, subprocess, time
out = {}
for f in sorted(glob.glob('test/*.test.mjs')):
    t = time.time()
    subprocess.run(['node', '--test', f], capture_output=True)
    out[f] = round(time.time() - t, 2)
json.dump(out, open('timings.json', 'w'), indent=1)
print(json.dumps(out))
PY
EOF
chmod +x tools/timings.sh && tools/timings.sh
for s in 1 2 3; do tools/timeit.sh "node shard $s/3" node --test --test-concurrency=1 --test-shard=$s/3 test/; done`),
        k('text', 'Real output. Per-file times include about half a second of Node startup and module loading. Shard 2/3 is the long pole at 5.95 s, so three workers gave 1.9x, not 3x, against the 11.26 s serial run.', r`{"test/flaky.test.mjs": 0.29, "test/t01.test.mjs": 3.66, "test/t02.test.mjs": 1.64, "test/t03.test.mjs": 1.38, "test/t04.test.mjs": 1.28, "test/t05.test.mjs": 1.03, "test/t06.test.mjs": 1.06, "test/t07.test.mjs": 0.86, "test/t08.test.mjs": 0.81, "test/t09.test.mjs": 0.78, "test/t10.test.mjs": 0.77, "test/t11.test.mjs": 0.78, "test/t12.test.mjs": 0.58}
node shard 1/3              3.33s  exit=0
node shard 2/3              5.95s  exit=0
node shard 3/3              4.04s  exit=0`),
        k('python', 'tools/shard.py: longest-processing-time-first. Sort by cost, always give the next file to the lightest shard. With a third argument it prints one shard\'s files for use in a CI job.', r`cat > tools/shard.py <<'EOF'
#!/usr/bin/env python3
"""python3 shard.py timings.json N [shard-number]"""
import json, sys

timings = json.load(open(sys.argv[1]))
n = int(sys.argv[2])
shards = [{"files": [], "total": 0.0} for _ in range(n)]
for f, t in sorted(timings.items(), key=lambda kv: -kv[1]):
    lightest = min(shards, key=lambda s: s["total"])
    lightest["files"].append(f)
    lightest["total"] += t
if len(sys.argv) > 3:
    print(" ".join(shards[int(sys.argv[3]) - 1]["files"]))
    sys.exit(0)
for i, s in enumerate(shards, 1):
    print(f"shard {i}: {s['total']:5.2f}s  {' '.join(s['files'])}")
print(f"serial sum {sum(timings.values()):.2f}s, ideal {sum(timings.values())/n:.2f}s, long pole {max(s['total'] for s in shards):.2f}s")
EOF
python3 tools/shard.py timings.json 3
for s in 1 2 3; do tools/timeit.sh "lpt shard $s" node --test --test-concurrency=1 $(python3 tools/shard.py timings.json 3 $s); done`),
        k('text', 'Real output. The long pole drops from 5.95 s to about 4.6 s (2.45x over serial). Shard 3 exited 1 in this run because it contains the flaky test, which is the next section\'s subject.', r`shard 1:  5.02s  test/t01.test.mjs test/t09.test.mjs test/t12.test.mjs
shard 2:  5.14s  test/t02.test.mjs test/t06.test.mjs test/t07.test.mjs test/t08.test.mjs test/t10.test.mjs
shard 3:  4.76s  test/t03.test.mjs test/t04.test.mjs test/t05.test.mjs test/t11.test.mjs test/flaky.test.mjs
serial sum 14.92s, ideal 4.97s, long pole 5.14s
lpt shard 1               4.59s  exit=0
lpt shard 2               4.57s  exit=0
lpt shard 3               3.96s  exit=1`),
        p("In CI, the same idea is a matrix. Three details separate a working setup from a trap. `fail-fast` defaults to true, so one failing shard cancels the others and you see only one failure per run; set it to false for test matrices. The matrix produces several job names, so branch protection needs one stable required check: an aggregate job that `needs` the matrix and runs `if: always()`. And the shard count must live in one place, otherwise `--shard=x/4` with a matrix of `[1, 2, 3]` silently never runs a quarter of the suite while CI stays green."),
        k('yaml', 'Matrix with one source of truth for the shard count, fail-fast off, and a single required gate.', r`jobs:
  e2e:
    runs-on: ubuntu-latest
    strategy:
      fail-fast: false
      matrix:
        shard: [1, 2, 3, 4]
    env:
      SHARD_TOTAL: 4          # keep equal to the matrix length; the gate job checks it
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 20, cache: npm }
      - run: npm ci
      - run: npx playwright test --shard=@{{ matrix.shard }}/@{{ env.SHARD_TOTAL }}
  e2e-gate:
    needs: e2e
    if: always()
    runs-on: ubuntu-latest
    steps:
      - run: test "@{{ needs.e2e.result }}" = "success"`),
        k('typescript', 'Playwright side of the same setup, from the Playwright sharding guide: the blob reporter on CI writes one report per shard, and a final job merges them.', r`// playwright.config.ts
import { defineConfig } from '@playwright/test'
export default defineConfig({
  fullyParallel: true,                       // split individual tests, not whole files
  reporter: process.env.CI ? 'blob' : 'html',
})`),
        k('bash', 'The merge step run in a job that needs the matrix, after downloading every shard\'s blob-report directory into all-blob-reports.', r`npx playwright merge-reports --reporter html ./all-blob-reports`),
        co('practice', 'What the docs say', "The Playwright sharding guide documents --shard=x/y, notes that only parallelisable units are sharded (whole files by default, individual tests with fullyParallel), and shows the blob reporter plus npx playwright merge-reports to combine per-shard results into one HTML report. Node's test runner documents a shard option (index and total) on its programmatic run() API, and the --test-shard=index/total flag worked as shown on Node 20.20.2."),
      ],
    },
    {
      id: 'affected-monorepo',
      title: 'Affected-only runs, path filters, and the monorepo question',
      blocks: [
        p("The cheapest test is the one you do not run. In a repository with many projects, most pull requests touch one or two. Two mechanisms skip the rest. A **path filter** is a trigger rule: run this workflow only when a changed file matches a glob. An **affected computation** uses the dependency graph: take the changed files, map them to projects, and add every project that depends on them, directly or indirectly. Nx's `nx affected` does this from the real project graph. Hand-written path lists rot, because someone adds a dependency and forgets the list."),
        p("The affected closure is a small graph algorithm. A change to a leaf (docs) touches only itself; a change to a shared package pulls in everything downstream; a change to the lockfile or the workflow file itself should run everything. The script below implements it on a five-project example so you can see the three cases."),
        k('python', 'tools/affected.py: reverse-dependency closure. Global files short-circuit to run-everything.', r`cat > tools/affected.py <<'EOF'
#!/usr/bin/env python3
"""usage: affected.py file... ; prints projects whose tests must run."""
import sys

DEPS = {  # project -> projects it imports
    "packages/shared": [],
    "services/api": ["packages/shared"],
    "services/web": ["packages/shared"],
    "services/worker": ["services/api"],
    "docs": [],
}
GLOBAL = ("package-lock.json", ".github/workflows/")

def owner(path):
    return next((p for p in DEPS if path.startswith(p + "/")), None)

changed = set()
for f in sys.argv[1:]:
    if f.startswith(GLOBAL):
        print("global file changed: run everything"); sys.exit(0)
    if owner(f):
        changed.add(owner(f))

affected, grew = set(changed), True
while grew:
    grew = False
    for proj, deps in DEPS.items():
        if proj not in affected and affected.intersection(deps):
            affected.add(proj); grew = True
print("changed :", sorted(changed))
print("affected:", sorted(affected))
print("skipped :", sorted(set(DEPS) - affected))
EOF
python3 tools/affected.py docs/intro.md
python3 tools/affected.py packages/shared/date.ts
python3 tools/affected.py services/api/handler.ts
python3 tools/affected.py package-lock.json`),
        k('text', 'Real output for the four cases. Changing the shared package pulls in api, web and worker (transitively through api); the lockfile runs everything.', r`changed : ['docs']
affected: ['docs']
skipped : ['packages/shared', 'services/api', 'services/web', 'services/worker']
changed : ['packages/shared']
affected: ['packages/shared', 'services/api', 'services/web', 'services/worker']
skipped : ['docs']
changed : ['services/api']
affected: ['services/api', 'services/worker']
skipped : ['docs', 'packages/shared', 'services/web']
global file changed: run everything`),
        p("Path filters have one sharp edge: required status checks. If a workflow is skipped because of an `on.pull_request.paths` filter, no run exists and its required check never reports, so the pull request waits on a check that will never arrive. The workaround is an always-running detector job that computes changes and gates later jobs with `if:`. Jobs skipped by a job-level condition report as skipped, which branch protection treats as passing. Affected computations also need history: `actions/checkout` fetches one commit by default, so give it `fetch-depth: 0` or fetch the base explicitly, or the diff has nothing to compare against."),
        k('yaml', 'Detector job plus conditional test job. The filter lists shared packages, the lockfile and the workflow itself, not only the service folder.', r`jobs:
  changes:
    runs-on: ubuntu-latest
    outputs:
      api: @{{ steps.filter.outputs.api }}
    steps:
      - uses: actions/checkout@v4
      - uses: dorny/paths-filter@v3
        id: filter
        with:
          filters: |
            api:
              - 'services/api/**'
              - 'packages/shared/**'
              - 'package-lock.json'
              - '.github/workflows/ci.yml'
  api-tests:
    needs: changes
    if: needs.changes.outputs.api == 'true'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: npm ci && npm test -w services/api`),
        k('yaml', 'The graph-based alternative: Nx computes the affected projects from the real dependency graph. It needs history to find the base commit, so fetch-depth is 0.', r`steps:
  - uses: actions/checkout@v4
    with:
      fetch-depth: 0
  - uses: actions/setup-node@v4
    with: { node-version: 20, cache: npm }
  - run: npm ci
  - run: npx nx affected -t test --base=origin/main`),
        p("Which brings up the repository shape. A monorepo gives atomic cross-package changes, one version of every dependency and easy refactors; its costs are tooling (you need caching and affected-only CI or pipelines grow with the whole repo), coarser access control and a shared blast radius when main breaks. Polyrepo gives autonomy and small pipelines; its costs are version skew, duplicated tooling and slow cross-repo refactors. Measure before moving: how often a change spans repositories, and how long a library upgrade takes to reach every consumer. If skew is the pain, try a dependency bot first, and migrate incrementally if you do move."),
        {
          type: 'table',
          caption: 'Monorepo versus polyrepo, by what each makes cheap and what each makes expensive.',
          head: ['Concern', 'Monorepo', 'Polyrepo'],
          rows: [
            ['Cross-package change', 'One atomic pull request, tests prove all consumers', 'Several pull requests, published versions in between'],
            ['Dependency versions', 'One version of each, upgraded once', 'Version skew; upgrades take weeks'],
            ['CI cost', 'Grows with the repo unless cached and affected-only', 'Small pipelines, duplicated setup'],
            ['Access control', 'Coarse; CODEOWNERS routes review', 'Per-repo permissions'],
            ['Blast radius of a broken main', 'Everyone', 'One team'],
          ],
        },
        k('text', 'A CODEOWNERS file keeps review routing clear in a monorepo; later rules override earlier ones.', r`# .github/CODEOWNERS
*                    @acme/platform
/packages/shared/    @acme/platform
/services/api/       @acme/backend
/services/web/       @acme/frontend
/docs/               @acme/docs`),
      ],
    },
    {
      id: 'flaky-tests',
      title: 'Flaky tests: measure the rate, then quarantine, retry, or fix',
      blocks: [
        p("A flaky test passes and fails on the same commit. Flakiness is a speed problem before it is a quality problem: every false red costs a rerun, and reruns are where push-to-green time goes. The arithmetic is unforgiving. If each of 40 independent tests flakes 1% of the time, the chance that a run is green is 0.99^40 = 0.669, so a third of runs fail for no reason. A single test with a 30% failure rate, like the fixture's coin flip, fails the build three times in ten."),
        p("Fix the process before the tests. Step one is a number per test: rerun the suite on the same commit and count failures. Step two is a policy: a test over a threshold moves to a non-blocking quarantine job with an owner and a deadline, so main stays trustworthy without silently deleting coverage. Retries are a blunt tool. One automatic retry turns a 30% failure into 0.3^2 = 9%, which hides the problem, so report a retried pass as flaky, never as clean."),
        k('bash', 'tools/flakes.sh: rerun each test file N times on the same commit and print its failure rate. Four runs in parallel.', r`cat > tools/flakes.sh <<'EOF'
#!/usr/bin/env bash
# usage: flakes.sh RUNS file...
runs=$1; shift
for f in "$@"; do
  fails=$(seq "$runs" | xargs -P 4 -I{} sh -c "node --test $f >/dev/null 2>&1 || echo x" | wc -l | tr -d ' ')
  echo "$f  failed $fails/$runs"
done
EOF
chmod +x tools/flakes.sh
tools/flakes.sh 60 test/flaky.test.mjs test/t12.test.mjs test/t11.test.mjs`),
        k('text', 'Real output. The coin-flip test failed 22 of 60 runs (37%, against a true 30%, which is within sampling noise); the deterministic tests failed 0 of 60.', r`test/flaky.test.mjs  failed 22/60
test/t12.test.mjs  failed 0/60
test/t11.test.mjs  failed 0/60`),
        k('text', 'What a flaky failure looks like in the TAP output (trimmed; the stack trace and absolute paths are omitted). Nothing in it says flaky: only the rerun on the same commit does.', r`TAP version 13
# Subtest: flaky: depends on a coin flip
not ok 1 - flaky: depends on a coin flip
  failureType: 'testCodeFailure'
  error: 'unlucky roll'
  code: 'ERR_ASSERTION'
  expected: true
  actual: false
1..1
# tests 1
# pass 0
# fail 1`),
        k('yaml', 'Quarantine as a second, non-blocking job. The blocking job ignores the quarantined directory; the other reports but never fails the check.', r`jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: npm ci
      - run: node --test --test-concurrency=1 $(ls test/*.test.mjs | grep -v flaky)
  quarantine:
    runs-on: ubuntu-latest
    continue-on-error: true      # visible in the run, never blocks merge
    steps:
      - uses: actions/checkout@v4
      - run: npm ci
      - run: node --test test/flaky.test.mjs`),
        co('example', 'The test that only fails in CI', 'Symptom: a test passes locally and fails about one run in five in CI. First commands: rerun that one file 50 times locally with tools/flakes.sh to get a rate; run it with the same parallelism as CI (--test-concurrency=4) to see whether it depends on neighbours; run it with a fixed seed or clock if the test uses randomness or dates. A rate that rises with parallelism points to shared state; a rate that is constant points to randomness or timing. Root cause in the usual case: a fixed port, a shared temp file, or a sleep that is too short on a slower runner. Fix: allocate a random port, use a per-test temp directory, wait on a condition instead of a time. Prevention: publish the top flaky tests weekly and enforce the quarantine deadline.'),
      ],
    },
    {
      id: 'local-dev-loop',
      title: 'The local loop: Compose, dev containers, Tilt, and reducing toil',
      blocks: [
        p("CI speed is the outer loop. The inner loop, edit then see the result on your own machine, decides whether engineers enjoy the work. A new hire who needs two days and a wiki page to run the product is a developer-experience bug with a measurable cost. The fix has three layers. First, one command from a committed file: `docker compose up` starts the database, cache, API and worker. Second, parity where it changes behaviour: the same database engine and major version as production, because SQLite versus Postgres differences in types, locking and constraints hide real bugs. Third, a fast edit loop: bind mounts or Compose `watch` sync source into the running container so you do not rebuild an image per edit."),
        p("The detail that separates a toy from a good setup is readiness. `depends_on` with the short list form only orders container start, not readiness, so the API crash-loops while Postgres boots. The long form with `condition: service_healthy` waits for the dependency's healthcheck to pass; Docker's startup-order page documents this. Dev containers pin the toolchain but do not run services. Tilt and Skaffold run the Kubernetes inner loop: watch, build, deploy to a local cluster such as kind, and Tilt's `live_update` syncs changed files into the running container without rebuilding the image. Use them when manifests, ingress and config are part of what breaks; use Compose when only a few services matter."),
        k('yaml', 'compose.yaml: API waits for a healthy database, and watch syncs source or rebuilds when the manifest changes.', r`services:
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
    ports: ["8080:8080"]
    develop:
      watch:
        - action: sync
          path: ./src
          target: /app/src
        - action: rebuild
          path: package.json`),
        k('json', 'devcontainer.json: the toolchain image and editor extensions every contributor gets, whether on a laptop or in Codespaces. The image tag is an example, not verified here.', r`{
  "name": "dxlab",
  "image": "mcr.microsoft.com/devcontainers/typescript-node:20",
  "postCreateCommand": "npm ci",
  "customizations": { "vscode": { "extensions": ["dbaeumer.vscode-eslint"] } }
}`),
        k('text', 'A minimal Tiltfile with live_update for one service (Tiltfiles are Starlark; text is used here because Starlark is not a supported highlight language).', r`docker_build(
  'registry.local/api',
  './services/api',
  live_update=[
    sync('./services/api/src', '/app/src'),
    run('npm install', trigger=['./services/api/package.json']),
  ],
)
k8s_yaml('deploy/api.yaml')
k8s_resource('api', port_forwards=8080)`),
        p("The cheapest developer-experience win has nothing to do with containers: make every repository answer to the same few commands (`make test`, `make lint`, `make run`, or a `just` file) and make failures actionable. An error that says what is wrong, where to get what is missing and what to run next saves a support thread. Docs rot unless they are executable: if the README says `./dev setup`, run exactly that on a clean container in CI on a schedule, and when the instructions break the build breaks."),
        k('bash', 'A setup script with an actionable error. Run it with and without Docker on your PATH to see both paths.', r`cat > tools/dev <<'EOF'
#!/usr/bin/env bash
set -euo pipefail
command -v docker >/dev/null || { echo "docker not found: install Docker Desktop, then rerun ./tools/dev setup" >&2; exit 1; }
command -v node >/dev/null   || { echo "node not found: install Node 20 (nvm install 20), then rerun" >&2; exit 1; }
echo "ok: docker and node present"
EOF
chmod +x tools/dev
./tools/dev; echo "exit=$?"
PATH=/usr/bin:/bin ./tools/dev; echo "exit=$?"`),
        k('text', 'A Makefile gives every repository the same entry points, whatever the implementation behind them. A CI job that runs the setup command on a clean runner keeps the docs honest.', r`.PHONY: setup test lint run
setup:
	./tools/dev
test: setup
	npm ci --prefer-offline && npm test
lint:
	npx tsc --noEmit -p tsconfig.json
run:
	docker compose up`),
        k('yaml', 'Executable docs: a weekly job that follows the README exactly, on a clean machine. If the instructions rot, this job goes red.', r`name: onboarding-check
on:
  schedule:
    - cron: '0 6 * * 1'
jobs:
  fresh-setup:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: make setup && make test`),

        p("You should see something like `ok: docker and node present` with exit 0, and on the stripped PATH a message naming the missing tool and the next command, with exit 1. This was not run in this pass. The compose file is not run either, because the Docker daemon dropped during the session; the healthcheck and watch syntax follow Docker's startup-order documentation."),
      ],
    },
    {
      id: 'measuring-pipelines',
      title: 'Measuring pipelines like a product: percentiles, push-to-green, reruns',
      blocks: [
        p("Treat developers as customers and measure what they feel: the time from pushing a commit to a trustworthy result. That is queue time plus run time plus reruns, not the job's execution time. Use percentiles. The median shows the typical experience; the p90 or p95 shows the pain that generates the complaints, because every engineer hits the slow tail several times a week. Break duration down by stage so you can find the critical path, and track reliability next to speed: flake rate, rerun rate and failures not caused by the change under test. A fast pipeline that is flaky is slow in practice."),
        p("The simulation below makes the point with numbers you can regenerate. It builds 500 synthetic pipeline runs from a fixed seed: a nine-minute pipeline, a busy runner pool that adds a long queue to 15% of runs, and a 22% chance that a run is red and passes on rerun. It is synthetic data chosen to illustrate the effect, not a measurement of any real system."),
        k('python', 'tools/pctl.py: why the dashboard says 9 minutes while engineers say it is slow.', r`cat > tools/pctl.py <<'EOF'
import random, statistics
random.seed(7)
runs = []
for _ in range(500):
    queue = random.expovariate(1 / 40) if random.random() < 0.15 else random.uniform(2, 10)  # seconds
    run = random.gauss(540, 60)                                                              # a 9 minute pipeline
    red_but_fine = random.random() < 0.22                                                    # fails, passes on rerun
    total = queue + run + (run + 30 if red_but_fine else 0)
    runs.append((queue, run, red_but_fine, total))
def pct(xs, p):
    xs = sorted(xs); return xs[min(len(xs) - 1, int(p / 100 * len(xs)))]
for name, xs in [("job run time", [r[1] for r in runs]), ("push to green", [r[3] for r in runs])]:
    print(f"{name:14} p50 {pct(xs,50)/60:5.1f} min   p90 {pct(xs,90)/60:5.1f} min   p95 {pct(xs,95)/60:5.1f} min   mean {statistics.mean(xs)/60:5.1f}")
print(f"runs that needed a rerun: {sum(r[2] for r in runs)/len(runs):.0%}")
EOF
python3 tools/pctl.py`),
        k('text', 'Real output (seeded, so it reproduces exactly). Job run time looks healthy at p90 10.2 minutes; push-to-green p90 is 19.1 minutes because queueing and reruns stack on top.', r`job run time   p50   9.0 min   p90  10.2 min   p95  10.6 min   mean   9.0
push to green  p50   9.6 min   p90  19.1 min   p95  20.0 min   mean  11.5
runs that needed a rerun: 24%`),
        p("With real data the source is your CI provider's API. The GitHub CLI can list recent runs with start and update timestamps and the conclusion, which is enough for a first duration and failure report; store it in a table and chart the p90 weekly."),
        k('bash', 'Pull recent run timings with the GitHub CLI (needs gh auth and a repo with a workflow named ci.yml).', r`gh run list --workflow ci.yml --limit 200 \
  --json startedAt,updatedAt,conclusion \
  | jq -r '.[] | [.startedAt, .updatedAt, .conclusion] | @csv'`),        k('bash', 'Turn the same data into durations in minutes, then read off the median and p90 (needs jq 1.6+ for fromdateiso8601; not run here).', r`gh run list --workflow ci.yml --limit 200 --json startedAt,updatedAt,conclusion \
  | jq -r '.[] | select(.conclusion=="success")
      | ((.updatedAt|fromdateiso8601) - (.startedAt|fromdateiso8601)) / 60' \
  | sort -n | awk '{a[NR]=$1} END {printf "p50 %.1f min  p90 %.1f min  n=%d\n", a[int(NR*0.5)+1], a[int(NR*0.9)+1], NR}'`),

      ],
    },
    {
      id: 'cost-and-queue',
      title: 'Cost levers, and merge queues that keep main green',
      blocks: [
        p("Speed and cost move together, and the levers are mostly the same. Attribute spend first: minutes by repository, workflow, job and runner size. Then pull the cheap levers. Cancel superseded runs with a `concurrency` group keyed on workflow and ref and `cancel-in-progress: true`; GitHub's docs show that a group built from `github.head_ref` falls back to a unique value when it is undefined, so make sure the key is stable per pull request. Put a `timeout-minutes` on jobs so a hang does not burn six hours."),
        p("Worked example, with an assumed price of $0.01 per runner-minute (check your own rate). A team merges 120 pull requests a week, each pushed 4 times, 25 minutes per run: 120 x 4 x 25 = 12,000 minutes, $120. If half of those runs are superseded by a newer push and cancel after 5 minutes instead of finishing, each saves 20 minutes: 240 x 20 = 4,800 minutes, a 40% cut, $72 left. The same idea applies to preview environments: tie teardown to the pull-request `closed` event, add a scheduled sweeper that deletes anything past its time to live, and tag every environment with an owner and a creation time so deletion is safe and the bill is attributable."),
        k('yaml', 'Cancel stale runs, bound hung jobs, tear down previews on close, and sweep leftovers daily.', r`on:
  pull_request:
    types: [opened, synchronize, closed]
  schedule:
    - cron: '0 3 * * *'
concurrency:
  group: ci-@{{ github.workflow }}-@{{ github.event.pull_request.number || github.run_id }}
  cancel-in-progress: true
jobs:
  test:
    if: github.event_name == 'pull_request' && github.event.action != 'closed'
    runs-on: ubuntu-latest
    timeout-minutes: 20
    steps:
      - uses: actions/checkout@v4
      - run: npm ci && npm test
  teardown:
    if: github.event_name == 'pull_request' && github.event.action == 'closed'
    runs-on: ubuntu-latest
    steps:
      - run: ./scripts/destroy-preview.sh "pr-@{{ github.event.number }}"
  sweep:
    if: github.event_name == 'schedule'
    runs-on: ubuntu-latest
    steps:
      - run: ./scripts/sweep-previews.sh --older-than 72h`),        k('bash', 'scripts/sweep-previews.sh in outline: delete only what carries your tag and is past its time to live, and log every deletion. The cloud call is a placeholder for your own tooling; dry-run first.', r`#!/usr/bin/env bash
set -euo pipefail
max_age_hours=@{2:-72}
now=$(date +%s)
while read -r env_name owner created; do
  age_h=$(( (now - created) / 3600 ))
  [ "$age_h" -ge "$max_age_hours" ] || continue
  echo "would delete $env_name (owner=$owner, age=@{age_h}h)"     # drop 'would' only after reviewing the dry run
  [ "@{DRY_RUN:-1}" = "1" ] || ./scripts/destroy-preview.sh "$env_name"
done < <(./scripts/list-previews.sh --tag managed-by=ci-previews)`),

        p("The last speed problem is main itself. Two pull requests can each be green against yesterday's main and break it together, because each was tested without the other. Here is the smallest version of that failure, built with plain directories so you can run it anywhere. Pull request A renames `price` to `cost`; B adds a new caller of `price`. Each passes alone, they touch different files so a merge has no textual conflict, and the combination fails."),
        k('bash', 'Semantic conflict in 25 lines: two passing branches whose merge fails. Run in an empty directory.', r`mkdir -p base a b merged
cat > base/price.mjs <<'JS'
export function price(cents) { return cents / 100 }
JS
cat > base/cart.mjs <<'JS'
import { price } from './price.mjs'
export const cartTotal = (items) => items.reduce((sum, c) => sum + price(c), 0)
JS
cat > base/cart.test.mjs <<'JS'
import test from 'node:test'; import assert from 'node:assert/strict'
import { cartTotal } from './cart.mjs'
test('cart total', () => assert.equal(cartTotal([100, 250]), 3.5))
JS
cp base/* a/; cp base/* b/
perl -pi -e 's/\{ price \}/{ cost }/; s/function price/function cost/; s/price\(c\)/cost(c)/' a/price.mjs a/cart.mjs
cat > b/invoice.mjs <<'JS'
import { price } from './price.mjs'
export const invoiceLine = (c) => 'total: ' + price(c)
JS
cat > b/invoice.test.mjs <<'JS'
import test from 'node:test'; import assert from 'node:assert/strict'
import { invoiceLine } from './invoice.mjs'
test('invoice line', () => assert.equal(invoiceLine(500), 'total: 5'))
JS
cp a/* merged/; cp b/invoice.mjs b/invoice.test.mjs merged/
for d in a b merged; do
  if (cd $d && node --test >/dev/null 2>&1); then echo "$d: tests pass"; else echo "$d: tests FAIL"; fi
done
(cd merged && node --test 2>&1 | grep -m1 SyntaxError)`),
        k('text', 'Real output. A and B are green on their own; main plus both is red.', r`a: tests pass
b: tests pass
merged: tests FAIL
# SyntaxError: The requested module './price.mjs' does not provide an export named 'price'`),
        p("A **merge queue** closes this gap. When a pull request is approved it joins a queue; GitHub builds a temporary branch of current main plus the queued changes and runs the required checks on that combination, merging only if it is green. Main only receives commits that were tested in their final position. The costs are extra CI runs and queue latency, which you tune with the queue's merge limits (it has settings for maximum and minimum pull requests per merge, and a build-concurrency cap of 1 to 100) and by keeping slow suites out of the required set. The gotcha that stalls everyone the first time is in GitHub's docs: you must trigger your workflow on the `merge_group` event, otherwise the required check is never reported and the queue waits forever. The alternative, requiring branches to be up to date before merge, is simpler but turns every merge into rebase and wait."),
        k('yaml', 'Required checks must run for merge_group too. Without that line, queue entries wait on a status that never arrives.', r`name: ci
on:
  pull_request:
  merge_group:
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: npm ci && npm test`),
        co('example', 'Main is red and three people say it is not their change', 'Symptom: main fails and nobody can merge. First commands: gh run list --branch main --limit 10 to find the first red run, git log --oneline on that range to list what landed, then rerun the previous green commit to separate a bad change from an infrastructure or flaky cause (expired token, moved base-image tag, date-dependent test). Root cause is usually the first failing commit. Fix: revert it first and debug on a branch, so the trunk is green again in minutes. Prevention: a merge queue, an alert when main has been red for ten minutes routed to the last merger, and a written rule that the author of the culprit commit reverts or fixes within a fixed time. Track red-main minutes per week.'),
      ],
    },
    {
      id: 'lab-1-measure-and-speed-up',
      title: 'Lab 1: Measure and speed up a real build and test run',
      blocks: [
        co('practice', 'Time and prerequisites', 'About 30 minutes. Needs the fixture from the first section (Node 20, npm, Python 3, rsync) with tools/ populated by the earlier sections: timeit.sh, install-if-changed.sh, taskcache.sh, timings.sh, shard.py. Real run: all commands below were executed on macOS with Node 20.20.2; timings are machine-dependent.'),
        p("Goal: run the fixture's install, build and test stages as a baseline, then apply three changes (skip an unchanged install, skip an unchanged build via the content-hash cache, run tests in three balanced shards) and compare wall time. You should see the pipeline drop from about 16 seconds to about 9 seconds on a cold cache and about 4 seconds on a warm one."),
        ol([
          "Create a blocking-timings file that leaves out the flaky test (it is handled in Lab 2): run tools/timings.sh, then remove the flaky entry.",
          "Write tools/pipeline.sh with a baseline mode (serial, one worker) and a fast mode (stamped install, cached build, three parallel LPT shards).",
          "Run the baseline once and write down the three stage times.",
          "Run fast mode twice. The first run builds and stores the cache; the second is the steady state.",
          "Compare the three totals, then do the Break it on purpose step.",
        ]),
        k('bash', 'The pipeline script and the three runs. CACHE_DIR keeps the build cache inside the lab; npm_config_cache keeps npm\'s cache private.', r`export npm_config_cache=$PWD/../npmcache-lab CACHE_DIR=$PWD/.labcache
tools/timings.sh >/dev/null
python3 -c "
import json; d = json.load(open('timings.json')); d.pop('test/flaky.test.mjs')
json.dump(d, open('timings.blocking.json', 'w'), indent=1)"
cat > tools/pipeline.sh <<'EOF'
#!/usr/bin/env bash
# usage: tools/pipeline.sh baseline|fast
set -uo pipefail
T=tools/timeit.sh
mode=$1
start=$(python3 -c 'import time; print(time.time())')
if [ "$mode" = baseline ]; then
  $T "install" npm ci --no-audit --no-fund --prefer-offline
  $T "build"   sh -c 'npx tsc -p tsconfig.json && node scripts/stamp.mjs'
  $T "test"    node --test --test-concurrency=1 test/t*.test.mjs
else
  $T "install" tools/install-if-changed.sh
  $T "build"   tools/taskcache.sh build dist "API_URL" sh -c 'npx tsc -p tsconfig.json && node scripts/stamp.mjs'
  for s in 1 2 3; do
    ( node --test --test-concurrency=1 $(python3 tools/shard.py timings.blocking.json 3 $s) >/tmp/shard$s.out 2>&1; echo "shard $s exit=$?" ) &
  done
  wait
fi
end=$(python3 -c 'import time; print(time.time())')
python3 -c "print(f'{\"pipeline ($mode)\":<24} {$end - $start:6.2f}s')"
EOF
chmod +x tools/pipeline.sh
echo "== baseline";           tools/pipeline.sh baseline
echo "== fast (cold)";        tools/pipeline.sh fast
echo "== fast (warm, again)"; tools/pipeline.sh fast`),
        k('text', 'Real output. Baseline 15.8 s; fast on a cold cache 8.9 s (sharding does most of the work); fast on a warm cache 3.9 s (install 0.06 s, build 0.07 s, tests in parallel). Shard lines print in completion order.', r`== baseline
install                  2.28s  exit=0
build                    2.05s  exit=0
test                    10.94s  exit=0
pipeline (baseline)       15.82s
== fast (cold)
install                  2.76s  exit=0
build                    2.43s  exit=0
shard 2 exit=0
shard 3 exit=0
shard 1 exit=0
pipeline (fast)            8.92s
== fast (warm, again)
install                  0.06s  exit=0
build                    0.07s  exit=0
shard 2 exit=0
shard 1 exit=0
shard 3 exit=0
pipeline (fast)            3.88s`),
        p("Read the result honestly. Sharding cut the test stage from 10.9 s to roughly the long pole of 4.6 s, which is the biggest single gain. The cache hits removed install and build entirely, but only on the second run with unchanged inputs; the first run on a changed lockfile or source pays full price, which is why hit rate is the number to watch in real CI."),
        k('yaml', 'The same pipeline as a GitHub Actions workflow (not run here; it needs a repository). Install is cached by lockfile, tests run as three shards, one gate job is the required check, stale runs are cancelled, and merge_group is covered.', r`name: ci
on:
  pull_request:
  merge_group:
concurrency:
  group: ci-@{{ github.workflow }}-@{{ github.event.pull_request.number || github.run_id }}
  cancel-in-progress: true
jobs:
  test:
    runs-on: ubuntu-latest
    timeout-minutes: 15
    strategy:
      fail-fast: false
      matrix:
        shard: [1, 2, 3]
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 20, cache: npm }
      - run: npm ci --prefer-offline
      - run: npx tsc -p tsconfig.json && node scripts/stamp.mjs
      - run: node --test --test-concurrency=1 $(python3 tools/shard.py timings.blocking.json 3 @{{ matrix.shard }})
  gate:
    needs: test
    if: always()
    runs-on: ubuntu-latest
    steps:
      - run: test "@{{ needs.test.result }}" = "success"`),
        p("Break it on purpose: declare no environment variables to the build cache, which is the mistake from the task-graph section. Run the three commands below. The second build prints HIT and dist/config.js still shows the staging URL, although API_URL changed. Symptom: correct code, wrong value, only on hits. Cause: API_URL is not part of the hash. Fix: pass API_URL as the declared variable, then repeat and watch the miss."),
        k('bash', 'Break it: an empty declared-env list gives a stale hit. Then fix it by declaring API_URL.', r`B='npx tsc -p tsconfig.json && node scripts/stamp.mjs'
export CACHE_DIR=$PWD/.break
API_URL=https://staging.example.com tools/taskcache.sh build dist "" sh -c "$B"; cat dist/config.js
API_URL=https://other.example.com   tools/taskcache.sh build dist "" sh -c "$B"; cat dist/config.js
API_URL=https://other.example.com   tools/taskcache.sh build dist "API_URL" sh -c "$B"; cat dist/config.js`),
        k('text', 'Real output of the same experiment. The second line says HIT and the value is stale; declaring the variable forces a miss and the right value.', r`MISS  build-a17cc0b8c033 (ran command, stored dist)
export const API_URL = "https://staging.example.com"
HIT   build-a17cc0b8c033 (outputs restored, command skipped)
export const API_URL = "https://staging.example.com"
MISS  build-bca1a54fe265 (ran command, stored dist)
export const API_URL = "https://other.example.com"`),
        p("Cleanup: delete the lab caches with `rm` of the exact directories `.labcache` and `.break` inside the fixture (named explicitly, not with a wildcard), and unset the two environment variables. The fixture itself stays for the next lab."),
      ],
    },
    {
      id: 'lab-2-shards-and-flakes',
      title: 'Lab 2: Balance test shards and hunt a flaky test',
      blocks: [
        co('practice', 'Time and prerequisites', 'About 25 minutes. Needs the fixture and the tools from the sharding and flaky-test sections (shard.py, timings.sh, flakes.sh). Real run on macOS, Node 20.20.2.'),
        p("Goal: compare index-based shards with timing-based shards on the fixture, prove that a shard-count mismatch silently drops tests while CI stays green, and put a number on the flaky test. You should see Node's index-based split produce a 5.95 s long pole against 4.6 s for the balanced split, a matrix of three covering only 9 of 12 tests, and the coin-flip test failing about a third of the time."),
        ol([
          "Run Node's index-based shards 1/3 to 3/3 on one worker each and note the slowest.",
          "Run the longest-first shards from tools/shard.py and compare the slowest.",
          "Count tests per shard with --test-shard=N/4 for N in 1 to 3 and compare to the full suite of 12.",
          "Measure the flake rate of test/flaky.test.mjs over 60 reruns.",
          "Compute what one automatic retry would do to that rate.",
        ]),
        k('bash', 'Steps 1 to 4. The first two repeat the sharding section, so use the numbers there as your reference; the Break it step is the third command.', r`for s in 1 2 3; do tools/timeit.sh "node shard $s/3" node --test --test-concurrency=1 --test-shard=$s/3 test/; done
for s in 1 2 3; do tools/timeit.sh "lpt shard $s" node --test --test-concurrency=1 $(python3 tools/shard.py timings.json 3 $s); done
echo "full suite: $(node --test test/t*.test.mjs 2>&1 | grep -E '^# tests')"
sum=0; for s in 1 2 3; do n=$(node --test --test-shard=$s/4 test/t*.test.mjs 2>&1 | grep -E '^# tests' | awk '{print $3}'); echo "shard $s/4 ran $n"; sum=$((sum+n)); done
echo "matrix [1,2,3] ran $sum of 12"
tools/flakes.sh 60 test/flaky.test.mjs`),
        k('text', 'Real output for the shard-count mismatch (the earlier timing and flake figures are in their sections). Each shard exits 0, so CI is green, yet a quarter of the suite never ran.', r`full suite: # tests 12
shard 1/4 ran 3
shard 2/4 ran 3
shard 3/4 ran 3
matrix [1,2,3] ran 9 of 12`),
        p("The fix for that class of bug is a gate that counts. This script runs the given shards and fails unless together they cover every test file; in CI the equivalent is each shard uploading its test count and the gate job summing them."),
        k('bash', 'tools/shard-gate.sh: fail unless the shards that ran cover the whole suite. Run it with three shards of four, then with all four.', r`cat > tools/shard-gate.sh <<'EOF'
#!/usr/bin/env bash
# usage: shard-gate.sh TOTAL_SHARDS SHARDS_THAT_RAN...
total=$1; shift
expected=$(ls test/t*.test.mjs | wc -l | tr -d ' ')
ran=0
for s in "$@"; do
  n=$(node --test --test-shard=$s/$total test/t*.test.mjs 2>&1 | grep -E '^# tests' | awk '{print $3}')
  ran=$((ran + n))
done
echo "shards ran $ran of $expected test files"
[ "$ran" -eq "$expected" ] || { echo "FAIL: shard coverage is incomplete" >&2; exit 1; }
echo "ok: full coverage"
EOF
chmod +x tools/shard-gate.sh
tools/shard-gate.sh 4 1 2 3; echo "exit=$?"
tools/shard-gate.sh 4 1 2 3 4; echo "exit=$?"`),
        k('text', 'Real output. The gate catches the missing quarter that the matrix hid.', r`shards ran 9 of 12 test files
FAIL: shard coverage is incomplete
exit=1
shards ran 12 of 12 test files
ok: full coverage
exit=0`),

        p("Break it on purpose is already in the third command: the matrix lists shards 1 to 3 while the command splits into 4. Symptom: green builds and a coverage number that quietly drops. Cause: two numbers that must agree live in two places. Fix: derive both from one variable and add a gate that fails if the number of shards run does not equal the total, for example by having each shard write its test count and the gate job summing them."),
        p("Retry arithmetic: a test failing 30% of the time fails after one retry with probability 0.3 x 0.3 = 0.09, so 91% of runs pass and the problem is 70% less visible but not gone. Across 40 such tests the odds of a fully green run are still 0.91^40, about 2%, so retries do not rescue a suite with many flaky tests. Use them for known infrastructure noise, report retried passes as flaky, and quarantine the test with an owner and a deadline."),
        p("Cleanup: nothing to remove; timings.json is small and the fixture stays for Lab 3."),
      ],
    },
    {
      id: 'lab-3-layers-and-merge-race',
      title: 'Lab 3: Docker layer cache and the merge race',
      blocks: [
        co('practice', 'Time and prerequisites', 'About 30 minutes. Needs Docker with BuildKit (the real run used Docker 28.3.3 through colima) and the fixture. The good-layout half could not be completed because the daemon dropped partway; those figures are labelled as expected. The merge-race half ran fully.'),
        p("Goal: see a cache miss cascade through a badly ordered Dockerfile, repair the ordering, and then reproduce a semantic merge conflict that a merge queue would have caught. You should see every step rebuilt after a one-line edit with the bad layout, mostly CACHED steps with the good one, and two green branches whose combination fails."),
        ol([
          "Create .dockerignore, Dockerfile.bad and Dockerfile.good as shown in the Docker section.",
          "Build the bad layout with --no-cache, edit src/mod01.ts, rebuild, and count CACHED lines.",
          "Build the good layout the same way and compare the CACHED count and the time.",
          "Debug this: remove .dockerignore, rebuild the good layout, and explain why the install layer stops being cached.",
          "Run the merge-race script from the cost-and-queue section in an empty directory and confirm the combined tree fails.",
        ]),
        k('bash', 'Steps 2 and 3. Use docker build --progress=plain so CACHED lines are visible.', r`T=tools/timeit.sh
$T "bad: first build"       docker build --no-cache -f Dockerfile.bad -t dxlab:bad --progress=plain .
echo "// edit" >> src/mod01.ts
$T "bad: after 1-line edit" docker build -f Dockerfile.bad -t dxlab:bad --progress=plain .
echo "cached steps: $(grep -c CACHED /tmp/timeit.out)"
$T "good: first build"       docker build --no-cache -f Dockerfile.good -t dxlab:good --progress=plain .
echo "// edit again" >> src/mod01.ts
$T "good: after 1-line edit" docker build -f Dockerfile.good -t dxlab:good --progress=plain .
echo "cached steps: $(grep -c CACHED /tmp/timeit.out)"`),
        k('text', 'Real output for the bad layout. The good layout is expected, not measured: you should see roughly 25 to 30 s for the first build, then 3 to 5 s after the edit with the base image, WORKDIR, manifest copy and npm ci steps CACHED.', r`bad: first build           16.16s  exit=0
bad: after 1-line edit     16.60s  exit=0
cached steps: 1
(expected, not measured) good: after 1-line edit   ~4s   cached steps: 4 or more`),
        p("Debug this: delete .dockerignore, run npm run build locally so dist/ exists, then rebuild Dockerfile.bad without touching any source. You should see the COPY . . step rerun, because the local dist/ and node_modules/ are now part of its input and change whenever you build locally; with .dockerignore in place they are excluded and the step stays CACHED. Symptom: a rebuild that should be free is not. Method: read the first step that lacks a CACHED mark and ask what input to that step changed; docker build --progress=plain also prints the size of the context it loaded. Fix: .dockerignore for build output and dependencies, plus the manifest-first ordering of Dockerfile.good. This step was not run in this pass, so confirm it in your own output."),
        k('bash', 'The merge race, from the cost-and-queue section, plus cleanup. Remove the three scratch directories by name when finished.', r`bash merge-race.sh        # the script from the cost-and-queue section, saved as merge-race.sh
docker image rm dxlab:bad dxlab:good
rm -r base a b merged`),
        p("Expected result: a: tests pass, b: tests pass, merged: tests FAIL with a SyntaxError about the missing export. That is the failure a merge queue prevents by testing the combination before main moves. Cleanup removes the images and the scratch directories named above; nothing else is touched."),
      ],
    },
    {
      id: 'field-troubleshooting',
      title: 'Field troubleshooting',
      blocks: [
        p("These are the failures that account for most CI-speed incidents. Each follows the same pattern: the symptom, the first three commands, what they tell you, the root cause, the fix, and how to stop it recurring."),
        k('bash', 'The first commands you reach for. Replace the workflow name and run id with your own.', r`gh run list --workflow ci.yml --limit 20            # durations, conclusions, which branch
gh run view <run-id> --log | grep -E "Cache (hit|not found)|Cache restored"   # did the cache hit
gh cache list --limit 20                                # keys, sizes, last-accessed times`),
        co('example', 'Scenario 1: the cache is configured and nothing gets faster', 'Symptom: install still takes four minutes. Commands: gh run view --log and grep for the cache step; gh cache list; compare the key in the workflow with the keys listed. The log says Cache not found on every run and the list holds hundreds of entries with different SHAs. Root cause: the key includes github.sha, so it never matches and the repository quota fills with near-identical entries. Fix: key on the OS and the lockfile hash with an OS-prefix restore key. Prevention: after adding any cache, check the second run for a hit before merging.'),
        co('example', 'Scenario 2: the required check is pending forever', 'Symptom: a README-only pull request cannot merge; the required check says Expected, waiting for status. Commands: open the workflow file and read on.pull_request.paths; gh run list for that pull request returns no run; check the branch protection list of required contexts. Root cause: the path filter on the workflow trigger prevented any run, so the required context never reported. Fix: remove the trigger-level filter, add a detector job that gates later jobs with if:, so skipped jobs still report. For merge queues, also add merge_group to the triggers. Prevention: every required check must run on every pull request, even if only to report skipped.'),
        co('example', 'Scenario 3: a bundle ships a stale value only on cache hits', 'Symptom: production uses an old API URL; the diff of the source is empty. Commands: rerun the build with the cache disabled and diff the outputs; list the environment variables the build reads (grep for process.env); compare them with the env declaration in the task config. Root cause: a variable the build reads was not declared, so changing it did not change the hash. Fix: declare it. Prevention: review inputs, outputs and env in code review, and consider a periodic cache-off verification build whose output is diffed against the cached one.'),
        co('example', 'Scenario 4: green CI, falling coverage', 'Symptom: coverage drops a few points with no deleted tests. Commands: count tests per shard in the CI logs; compare the matrix list with the divisor in the shard flag; compare the total with a local full run. Root cause: the matrix lists three shards while the command splits into four, so a quarter of the tests never run. Fix: one variable for the shard count, and a gate job that sums per-shard test counts and fails on a mismatch. Prevention: alert on a drop in the total number of tests executed per run.'),
        p("What this guide does not cover: vendor pricing, Bazel rule authoring and remote execution, self-hosted runner operations, and test-impact analysis based on coverage maps. The sources below are where to go next."),
      ],
    },
  ],
  sources: [
    { title: 'GitHub Docs: Dependency caching reference', url: 'https://docs.github.com/en/actions/reference/workflows-and-actions/dependency-caching', note: 'Opened. Source for the 10 GB default, least-recently-accessed eviction, 7-day unused removal, branch scope rules and restore-keys lookup order.' },
    { title: 'GitHub Docs: Using concurrency', url: 'https://docs.github.com/en/actions/using-jobs/using-concurrency', note: 'Opened. Source for concurrency groups, cancel-in-progress and the github.head_ref fallback behaviour.' },
    { title: 'GitHub Docs: Managing a merge queue', url: 'https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/configuring-pull-request-merges/managing-a-merge-queue', note: 'Opened. Source for the mandatory merge_group trigger, build concurrency (1 to 100) and the merge-limit settings.' },
    { title: 'Docker Docs: Optimize cache usage in builds', url: 'https://docs.docker.com/build/cache/optimize/', note: 'Opened. Source for layer ordering, cache mounts and bind mounts.' },
    { title: 'Docker Docs: Control startup and shutdown order in Compose', url: 'https://docs.docker.com/compose/how-tos/startup-order/', note: 'Opened. Source for depends_on with condition: service_healthy and the healthcheck example.' },
    { title: 'Playwright: Sharding', url: 'https://playwright.dev/docs/test-sharding', note: 'Opened. Source for --shard=x/y, the effect of fullyParallel, and blob report merging.' },
    { title: 'Node.js v20 docs: Test runner', url: 'https://nodejs.org/docs/latest-v20.x/api/test.html', note: 'Opened. Source for per-file child processes, --test-concurrency, and the run() shard option; the --test-shard flag itself was verified by running it on Node 20.20.2.' },
    { title: 'Bazel: Remote caching', url: 'https://bazel.build/remote/caching', note: 'Opened. Source for securing the cache, restricting uploads to CI, hermeticity and --action_env.' },
    { title: 'Turborepo: Remote caching', url: 'https://turborepo.dev/docs/core-concepts/remote-caching', note: 'Opened. Source for self-hosting any server implementing the Remote Caching API and the warning that logs are cached. Token variable names are not stated on this page and are not relied on.' },
    { title: 'Fixture runs', note: 'All real outputs come from the fixture on macOS with Node 20.20.2, npm 10.8.2 and Python 3.12; the bad-layout Docker figures used Docker 28.3.3 via colima. Unverified: good-layout Docker timings, the Compose file, the dev script, and the gh commands, which were not executed.' },
  ],
}
