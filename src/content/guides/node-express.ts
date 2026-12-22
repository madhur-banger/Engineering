import type { Guide } from '../guide-schema'

export const guide: Guide = {
  "slug": "node-express",
  "intro": "This guide teaches how Node.js and Express actually behave in production, and shows each idea running on your own machine. You will learn what the event loop does and why one slow function stalls every request, where the libuv thread pool, worker threads and cluster fit, how streams and backpressure keep memory flat, how a process should shut down when an orchestrator sends SIGTERM, and how Express middleware order, error handling, CORS, proxies and timeouts decide whether a request succeeds. Four labs build and break an Express 4 app with supertest, block the event loop and measure it, reproduce a memory leak, and watch a missing timeout pile up requests. A troubleshooting section turns the same lessons into incident playbooks. It does not cover databases and ORMs, GraphQL, WebSockets, serverless runtimes, V8 garbage-collector tuning or front-end rendering; the sources point to where to go next.",
  "readingMinutes": 85,
  "sections": [
    {
      "id": "runtime-mental-model",
      "title": "What Node is: one JavaScript thread on top of an I/O engine",
      "blocks": [
        {
          "type": "p",
          "text": "Node.js is a program that embeds two things. V8, the engine that compiles and runs your JavaScript, and libuv, a C library that runs the **event loop** and talks to the operating system for files, sockets, timers and DNS. Your code runs on one thread with one call stack. While that thread is busy running your function, nothing else in your process runs: no other request handler, no timer, no socket read. That single sentence explains most Node production incidents."
        },
        {
          "type": "p",
          "text": "The reason this design works is that servers spend most of their time waiting. A request handler that queries a database sends the query and then has nothing to do for 5 milliseconds. A thread-per-request server parks a whole thread for that wait. Node instead registers interest in the socket with the kernel (epoll on Linux, kqueue on macOS), returns to the loop, and serves another request. When the kernel reports the socket is readable, the loop runs your callback. Ten thousand idle connections cost ten thousand small objects and no threads."
        },
        {
          "type": "p",
          "text": "The price is that your own JavaScript must be short. A handler that spends 200 ms computing blocks every other request for 200 ms. So the working rule for Node is: I/O waits are free, CPU time on the main thread is expensive and shared by everybody. The rest of this guide is that rule applied to the event loop, the thread pool, streams, shutdown, Express, security and production debugging."
        },
        {
          "type": "terms",
          "items": [
            {
              "term": "V8",
              "meaning": "Google’s JavaScript engine. It compiles your code and runs it on one thread. It also owns the heap and garbage collector for JavaScript objects."
            },
            {
              "term": "libuv",
              "meaning": "The C library under Node that provides the event loop, the thread pool and portable access to sockets, files and timers."
            },
            {
              "term": "Event loop",
              "meaning": "The loop libuv runs on the main thread. It repeatedly checks for due timers, completed I/O and queued callbacks, and runs each callback to completion."
            },
            {
              "term": "Callback / task",
              "meaning": "A function the loop calls when something happened. It runs to completion; nothing interrupts it."
            },
            {
              "term": "Thread pool",
              "meaning": "A small set of worker threads (4 by default) libuv uses for work the operating system cannot do asynchronously, such as most file system calls and DNS lookups through getaddrinfo."
            },
            {
              "term": "Backpressure",
              "meaning": "The signal a slow consumer sends to a fast producer so data does not pile up in memory."
            },
            {
              "term": "Middleware",
              "meaning": "In Express, a function (req, res, next) in an ordered list. Each request walks the list top to bottom until something ends the response."
            },
            {
              "term": "Unhandled rejection",
              "meaning": "A rejected promise nobody handled. On Node 15 and newer the default turns it into an uncaught exception that kills the process."
            }
          ]
        },
        {
          "type": "p",
          "text": "Set up a throwaway directory now; every script in this guide goes into it. Versions matter, so the first command prints them. Express 4 is pinned on purpose because most services in the wild still run it, and a later section covers what changes in Express 5."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Create the lab directory and install the few packages the guide uses. express@4 resolves to the newest 4.x. Nothing here touches the rest of your machine.",
          "source": "mkdir node-express-lab && cd node-express-lab\nnpm init -y\nnpm i express@4 supertest zod jsonwebtoken pino-http semver\nnode -p \"'node ' + process.version + ' | express ' + require('express/package.json').version + ' | uv ' + process.versions.uv + ' | cpus ' + require('os').cpus().length\""
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Reference output. Your versions and CPU count will differ; nothing below depends on exact values except where a section says so.",
          "source": "node v20.20.2 | express 4.22.3 | uv 1.46.0 | cpus 8"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Practice: Node in production is a small, boring process",
          "text": "The Kubernetes pod lifecycle documentation describes how a container is stopped: SIGTERM to the main process, then SIGKILL once the grace period ends, with a default of 30 seconds. A Node service that runs as one plain `node` process per container, with no process manager inside, fits that model exactly, because the orchestrator already restarts crashes, scales replicas and collects logs. Later sections show what that process must do in the 30 seconds it is given."
        }
      ]
    },
    {
      "id": "event-loop",
      "title": "The event loop: phases, nextTick, microtasks and starvation",
      "blocks": [
        {
          "type": "p",
          "text": "Each turn of the loop walks through fixed phases. As the Node documentation lists them: **timers** (due `setTimeout` and `setInterval` callbacks), **pending callbacks** (some deferred system errors), idle and prepare (internal), **poll** (fetch new I/O events and run their callbacks, and block here when there is nothing else to do), **check** (`setImmediate` callbacks) and **close callbacks** (such as a socket’s `close` handler). Then the loop goes back to timers."
        },
        {
          "type": "p",
          "text": "Two queues sit outside the phases. After every callback finishes, Node drains the `process.nextTick` queue completely and then the promise microtask queue completely, before it moves on. So the priority in CommonJS code is: the running synchronous code, then every nextTick callback, then every promise callback, then the next phase. The Node docs add the warning that matters: recursive `nextTick` calls can starve I/O, because the loop never gets to the poll phase while the queue stays non-empty."
        },
        {
          "type": "table",
          "caption": "Where each scheduling call lands (CommonJS).",
          "head": [
            "Call",
            "Runs",
            "Use it for"
          ],
          "rows": [
            [
              "sync code",
              "Immediately, to completion",
              "Everything, as long as it is short"
            ],
            [
              "`process.nextTick(fn)`",
              "After the current operation, before promises and before the loop continues",
              "Rare: finishing setup before any I/O callback can run"
            ],
            [
              "`promise.then(fn)` / `await`",
              "Microtask queue, after nextTick",
              "Normal async control flow"
            ],
            [
              "`setTimeout(fn, 0)`",
              "Timers phase of a later loop turn",
              "Delays; never exact"
            ],
            [
              "`setImmediate(fn)`",
              "Check phase of the current loop turn, right after poll",
              "Yielding to the loop between chunks of work"
            ]
          ]
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "Save as order.js. The first four lines after start/end show queue priority. Inside the readFile callback the loop is in the poll phase, so the check phase (setImmediate) comes before the timers phase.",
          "source": "const fs = require('node:fs')\nconsole.log('start')\nsetTimeout(() => console.log('timeout'), 0)\nsetImmediate(() => console.log('immediate'))\nPromise.resolve().then(() => console.log('promise'))\nprocess.nextTick(() => console.log('tick'))\nfs.readFile(__filename, () => {\n  setTimeout(() => console.log('io: timeout'), 0)\n  setImmediate(() => console.log('io: immediate'))\n})\nconsole.log('end')"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Reference output. At the top level of a script the order of timeout and immediate depends on how fast the loop starts, and flips between runs (the docs call this non-deterministic). The two io lines are fixed: immediate always first.",
          "source": "start\nend\ntick\npromise\ntimeout\nimmediate\nio: immediate\nio: timeout"
        },
        {
          "type": "p",
          "text": "Starvation is easy to demonstrate. The script below does 200,000 tiny jobs in a chain, and a 10 ms timer is supposed to fire while the work runs. With `nextTick` chaining the timer cannot fire until all jobs are done. With `setImmediate` chaining the loop gets a turn between jobs, so the timer fires on time. The immediate version is slower overall, because every job pays for a loop turn; that cost is the price of staying responsive."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "Save as starve.js. Run it twice: node starve.js tick, then node starve.js immediate.",
          "source": "const mode = process.argv[2]\nlet jobs = 200000\nconst t0 = Date.now()\nsetTimeout(() => console.log(`timer fired after ${Date.now() - t0} ms (jobs left: ${jobs})`), 10)\nfunction drain() {\n  if (jobs-- <= 0) return console.log(`drained in ${Date.now() - t0} ms`)\n  for (let i = 0; i < 200; i++) Math.sqrt(i)\n  if (mode === 'tick') process.nextTick(drain)\n  else setImmediate(drain)\n}\ndrain()"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Reference output, tick first and immediate second. Compare when the timer fired (10 ms requested). Absolute durations are machine-dependent.",
          "source": "drained in 74 ms\ntimer fired after 78 ms (jobs left: -1)\n---\ntimer fired after 11 ms (jobs left: 199816)\ndrained in 2894 ms"
        },
        {
          "type": "callout",
          "tone": "note",
          "title": "Takeaway for handlers",
          "text": "Use `await` and promises for ordinary flow, use `setImmediate` when you deliberately split a long loop into slices, and treat `nextTick` as a library author’s tool. The Node docs themselves recommend `setImmediate` in most cases because it is easier to reason about. The practical test for any piece of code is how long it holds the thread; Lab 2 measures that with `monitorEventLoopDelay`."
        }
      ]
    },
    {
      "id": "thread-pool-workers-cluster",
      "title": "The thread pool, worker threads and cluster",
      "blocks": [
        {
          "type": "p",
          "text": "Not everything in Node is single-threaded. Sockets use the kernel’s readiness mechanism and need no threads, but the operating system has no portable asynchronous file API and no asynchronous `getaddrinfo`. libuv runs those on a **thread pool**. Its documentation gives the default as 4 threads, configurable with the `UV_THREADPOOL_SIZE` environment variable before the process starts, with a maximum of 1024 in current libuv. The pool serves all file system operations and DNS lookups via `getaddrinfo` (which is what `dns.lookup` uses). Node also schedules the asynchronous crypto key-derivation functions and zlib on it."
        },
        {
          "type": "p",
          "text": "The pool is shared and the default is small, so a burst of slow work in one feature delays unrelated features. Eight password hashes on a default pool run in two waves of four; with eight threads on an eight-core machine they run in one. Note that the pool does nothing for your own JavaScript loops, which always run on the main thread."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "Save as pool.js. Each pbkdf2 call is CPU-heavy native work scheduled on the libuv pool. Run it as node pool.js 8, then as UV_THREADPOOL_SIZE=8 node pool.js 8.",
          "source": "const crypto = require('node:crypto')\nconst n = Number(process.argv[2])\nconst t0 = Date.now()\nlet done = 0\nfor (let i = 0; i < n; i++) {\n  crypto.pbkdf2('pw', 'salt', 400000, 64, 'sha512', () => {\n    console.log(`hash ${i} done at ${Date.now() - t0} ms`)\n  })\n}"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Reference output on an 8-core machine. Default pool: two waves of four, the second wave finishing at roughly double the time. Size 8: one wave. Timings are machine-dependent; the wave shape is not.",
          "source": "default pool (4 threads)\nhash 3 done at 229 ms\nhash 0 done at 232 ms\nhash 2 done at 232 ms\nhash 1 done at 232 ms\nhash 5 done at 459 ms\nhash 4 done at 460 ms\nhash 6 done at 461 ms\nhash 7 done at 464 ms\n\nUV_THREADPOOL_SIZE=8\nhash 0 done at 313 ms\nhash 4 done at 317 ms\nhash 5 done at 317 ms\nhash 2 done at 324 ms\nhash 7 done at 328 ms\nhash 3 done at 328 ms\nhash 1 done at 333 ms\nhash 6 done at 335 ms"
        },
        {
          "type": "p",
          "text": "For your own CPU work you have two tools. **worker_threads** start extra V8 isolates inside the same process, each with its own event loop and heap, communicating by message passing or shared buffers. They suit CPU-bound jobs such as image resizing, parsing or hashing, and in a real service you reuse a pool of them (the piscina library is the usual choice) instead of spawning a worker per request. **cluster** forks whole processes that share one listening port. It scales request handling across cores and isolates crashes, but it does nothing for a single slow request, and processes do not share memory, so sessions and caches must live outside."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "Save as worker.js. Four CPU-bound jobs, run inline on the main thread or in four worker threads, while a 10 ms timer counts how many times the main loop got to run. Run node worker.js inline, then node worker.js workers.",
          "source": "const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads')\nfunction fib(n) {\n  if (n < 2) return n\n  return fib(n - 1) + fib(n - 2)\n}\nif (isMainThread) {\n  const run = (n) => new Promise((resolve, reject) => { const w = new Worker(__filename, { workerData: n }); w.once('message', resolve); w.once('error', reject) })\n  const mode = process.argv[2]\n  let ticks = 0\n  const timer = setInterval(() => ticks++, 10)\n  const t0 = Date.now()\n  const jobs = []\n  for (let i = 0; i < 4; i++) {\n    if (mode === 'inline') jobs.push(fib(38))\n    else jobs.push(run(38))\n  }\n  Promise.all(jobs).then(() => {\n    clearInterval(timer)\n    console.log(`${mode}: 4 x fib(38) in ${Date.now() - t0} ms, 10 ms timer ticks during the work: ${ticks}`)\n  })\n} else parentPort.postMessage(fib(workerData))"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Reference output. Inline: the timer never ticked, because the main thread was blocked for the whole computation. Workers: finished faster on a multi-core machine and the loop stayed alive. Durations are machine-dependent.",
          "source": "inline: 4 x fib(38) in 2338 ms, 10 ms timer ticks during the work: 0\nworkers: 4 x fib(38) in 1125 ms, 10 ms timer ticks during the work: 95"
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "Save as cl.js. The primary forks two workers, sends 20 requests and records which pid answered, kills one worker with SIGKILL, and shows the primary replacing it.",
          "source": "const cluster = require('node:cluster'), http = require('node:http'), os = require('node:os')\nif (cluster.isPrimary) {\n  for (let i = 0; i < 2; i++) cluster.fork()\n  cluster.on('exit', (w, code) => { console.log(`worker ${w.process.pid} exited (${code}); replacing`); cluster.fork() })\n  setTimeout(async () => {\n    const pids = new Set()\n    for (let i = 0; i < 20; i++) pids.add(await (await fetch('http://localhost:3700/', { headers: { connection: 'close' } })).text())\n    console.log('distinct worker pids answering:', pids.size)\n    const [pid] = pids; process.kill(Number(pid), 'SIGKILL')\n    setTimeout(() => { console.log('workers now:', Object.keys(cluster.workers).length); process.exit(0) }, 800)\n  }, 600)\n} else http.createServer((_q, r) => r.end(String(process.pid))).listen(3700)"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Reference output: two distinct pids answered, the killed worker exited with a null exit code (killed by signal), and the primary forked a replacement.",
          "source": "distinct worker pids answering: 2\nworker 17432 exited (null); replacing\nworkers now: 2"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Practice: scale out first, threads second",
          "text": "Most teams that run Node on Kubernetes do not use `cluster`; they run one process per container and let replicas and the load balancer provide the parallelism. That keeps one process per cgroup memory limit and makes crashes visible to the orchestrator. Worker threads are for the specific hot spot, and moving the work to a queue consumer is often better still because it takes CPU work out of the request path entirely."
        }
      ]
    },
    {
      "id": "modules-npm",
      "title": "Modules, package.json, semver and reproducible installs",
      "blocks": [
        {
          "type": "p",
          "text": "Node has two module systems. CommonJS uses `require()` and `module.exports`; `require` is a synchronous function call and the module wrapper hands you `__dirname` and `__filename`. ES modules use static `import` and `export`, load asynchronously, support top-level `await`, and have no `__dirname`. Node decides per file: `.mjs` is ESM, `.cjs` is CommonJS, and for plain `.js` it reads the nearest `package.json` `type` field, defaulting to CommonJS. Relative ESM imports need the full file extension. The `exports` field of a package declares its public entry points, optionally different files for `import` and `require`, and blocks deep imports that are not listed."
        },
        {
          "type": "p",
          "text": "The first error everybody meets after switching to ESM is below. The fix is to derive the directory from `import.meta.url`. Newer Node versions also expose `import.meta.dirname`; the second script checks that both agree on this runtime, which is how you should test a version-dependent feature before relying on it."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Reproduce the ESM error and the fix in a subdirectory with its own package.json.",
          "source": "mkdir esm && cd esm && echo '{\"type\":\"module\"}' > package.json\ncat > a.js <<'EOF'\nimport path from 'node:path'\nconsole.log(path.join(__dirname, 'x'))\nEOF\ncat > b.js <<'EOF'\nimport { fileURLToPath } from 'node:url'\nimport path from 'node:path'\nconsole.log(path.basename(path.dirname(fileURLToPath(import.meta.url))), import.meta.dirname === path.dirname(fileURLToPath(import.meta.url)))\nawait Promise.resolve(); console.log('top-level await ok')\nEOF\nnode a.js 2>&1 | grep ReferenceError\nnode b.js\ncd .."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Reference output on Node 20.20.2. a.js fails; b.js shows the directory name, that import.meta.dirname exists and agrees on this version, and top-level await.",
          "source": "ReferenceError: __dirname is not defined in ES module scope\nesm true\ntop-level await ok"
        },
        {
          "type": "p",
          "text": "Versions come from **semver** ranges in `package.json`. A caret range allows changes that do not modify the leftmost non-zero digit; a tilde range allows patch changes only. The surprising case is 0.x: `^0.2.3` means `>=0.2.3 <0.3.0`, because a 0.x minor release may break. Do not do this arithmetic by hand when it matters; the `semver` package is the same code npm uses."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Check ranges with the semver package you installed. Columns: range, candidate version, whether it satisfies.",
          "source": "node -e \"\nconst s = require('semver')\nfor (const [v, r] of [['0.2.9','^0.2.3'],['0.3.0','^0.2.3'],['1.9.0','^1.2.3'],['2.0.0','^1.2.3'],['1.2.9','~1.2.3'],['1.3.0','~1.2.3']])\n  console.log(r.padEnd(8), v.padEnd(6), s.satisfies(v, r))\""
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Reference output.",
          "source": "^0.2.3   0.2.9  true\n^0.2.3   0.3.0  false\n^1.2.3   1.9.0  true\n^1.2.3   2.0.0  false\n~1.2.3   1.2.9  true\n~1.2.3   1.3.0  false"
        },
        {
          "type": "p",
          "text": "A range says what is allowed; the **lockfile** (`package-lock.json`) records what was installed, including transitive packages and integrity hashes. Commit it. In CI run `npm ci`, which deletes `node_modules`, installs strictly from the lockfile and fails if `package.json` and the lockfile disagree. `npm install` may rewrite the lockfile, which is how drift enters. Pin the Node version as well, through `engines`, `.nvmrc` and the CI image, because a different Node can change behaviour as much as a dependency. In production images install with `npm ci --omit=dev`."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "The CI sequence (illustrative, not run here because the lab directory has no build script). The same commands should work on a laptop and in CI.",
          "source": "npm ci\nnpm run build --if-present\nnpm test --if-present\nnpm ci --omit=dev"
        }
      ]
    },
    {
      "id": "streams-buffers",
      "title": "Streams, backpressure and Buffers",
      "blocks": [
        {
          "type": "p",
          "text": "A **stream** moves data in chunks so a program never needs the whole payload in memory. Four kinds exist: readable, writable, duplex and transform. A readable produces chunks; a writable consumes them. If the producer is faster than the consumer, for example a disk read feeding a slow mobile client, chunks accumulate somewhere, and the only question is whether that somewhere is a bounded buffer or your process heap."
        },
        {
          "type": "p",
          "text": "**Backpressure** is the bounded-buffer mechanism. A writable has an internal buffer limited by `highWaterMark`, which the Node guide gives as 16 KiB by default (16 objects in object mode). When `write()` returns `false` the buffer is full, the chunk was still accepted and queued, and the producer should stop until the writable emits `drain`. `readable.pipe(writable)` implements that pause and resume, but it does not destroy the streams or forward errors if one fails, which leaks file descriptors. `stream.pipeline` (promise form in `node:stream/promises`) does the same backpressure and also destroys every stream and rejects when any of them errors or closes early. Use `pipeline`."
        },
        {
          "type": "p",
          "text": "The experiment compares serving a 300 MB file with `readFile` against `pipeline` to a deliberately slow client that pauses after every chunk. Peak resident memory (rss) is sampled every 20 ms."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Create a 300 MB file of zeros to serve. Delete it when finished.",
          "source": "head -c 300000000 /dev/zero > big.bin"
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "Save as stream.js. Run node stream.js readfile, then node stream.js pipeline. The client pauses 1 ms per chunk to be slow.",
          "source": "const fs = require('node:fs')\nconst http = require('node:http')\nconst { pipeline } = require('node:stream/promises')\nconst mode = process.argv[2]\nconst server = http.createServer(async (req, res) => {\n  if (mode === 'readfile') {\n    res.end(await fs.promises.readFile('big.bin'))\n  } else {\n    await pipeline(fs.createReadStream('big.bin'), res).catch(() => {})\n  }\n})\nlet peak = 0\nsetInterval(() => { peak = Math.max(peak, process.memoryUsage().rss) }, 20).unref()\nserver.listen(0, async () => {\n  const { port } = server.address()\n  // slow consumer: read 64 KiB, then pause 1 ms\n  await new Promise((resolve) => {\n    http.get({ port }, (r) => {\n      let n = 0\n      r.on('data', (c) => { n += c.length; r.pause(); setTimeout(() => r.resume(), 1) })\n      r.on('end', resolve)\n    })\n  })\n  console.log(`${mode}: peak rss ${(peak / 1048576).toFixed(0)} MiB`)\n  server.close()\n})"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Reference output. readFile holds the whole file in memory, pipeline holds a few chunks. The baseline rss depends on the machine and Node version.",
          "source": "readfile: peak rss 395 MiB\npipeline: peak rss 111 MiB"
        },
        {
          "type": "p",
          "text": "Streaming has a cost you must plan for. Once the first byte of the response is sent, the status code and headers are gone, so a failure halfway cannot become a clean 500. Validate everything you can before streaming, and in Express pass the rejection of `pipeline` to `next(err)`, where the default error handler closes the connection if headers were already sent. If the client disconnects, `pipeline` rejects with a premature-close error that you should log at low severity, since it is not your fault."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "The Express route shape (illustrative, not run). Errors are routed to next, and the stream is cleaned up whatever happens.",
          "source": "import { createReadStream } from 'node:fs'\nimport { pipeline } from 'node:stream/promises'\n\napp.get('/export.csv', async (req, res, next) => {\n  try {\n    res.type('text/csv')\n    await pipeline(createReadStream('/data/export.csv'), res)\n  } catch (err) {\n    next(err)\n  }\n})"
        },
        {
          "type": "p",
          "text": "**Buffers** are fixed-size chunks of raw bytes. Create them with `Buffer.from(string)` or `Buffer.alloc(n)`, which zero-fills. `Buffer.allocUnsafe(n)` skips the zero fill and can expose old memory if you do not overwrite all of it, and the old `new Buffer()` constructor is deprecated for the same reason. A string’s `length` counts UTF-16 code units, a Buffer’s counts bytes, so multi-byte characters make them differ. Convert with `buf.toString('base64')`, `'hex'` or `'utf8'`. In uploads, tokens and hashes you will constantly move between the two."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "A quick look at bytes versus characters (not run as part of the reference run; the counts follow from UTF-8).",
          "source": "node -e \"\nconst s = 'héllo €'\nconst b = Buffer.from(s)\nconsole.log(s.length, b.length, b.toString('hex'), b.toString('base64'))\""
        },
        {
          "type": "p",
          "text": "You should see 7 characters but 10 bytes: the accent takes two bytes and the euro sign three. The hex and base64 strings are the same bytes in two encodings."
        }
      ]
    },
    {
      "id": "emitters-signals-shutdown",
      "title": "EventEmitter, signals and graceful shutdown",
      "blocks": [
        {
          "type": "p",
          "text": "Most of Node’s core is built on `EventEmitter`: servers, sockets, streams, child processes and most database clients. `emit` is synchronous and calls listeners in registration order. `once` removes its listener after the first call. One event name is special. If `error` is emitted and nobody listens, Node throws the error, and inside an event callback there is no surrounding `try/catch`, so it becomes an uncaught exception that ends the process. A forgotten `error` handler on a file stream or an outgoing request is a classic cause of mysterious restarts. Prefer `pipeline` and promise APIs, which turn errors into rejections you can catch, and use `events.once` for one-off waits."
        },
        {
          "type": "p",
          "text": "The other emitter trap is the warning `MaxListenersExceededWarning`, printed when more than 10 listeners are added for one event on one emitter. It almost always means a listener is added per request on a long-lived emitter and never removed. That is a leak, not a limit to raise. Lab 3 reproduces it."
        },
        {
          "type": "p",
          "text": "Now the process lifecycle. When an orchestrator stops a container it sends SIGTERM, waits for the grace period (30 seconds by default in Kubernetes, per its pod lifecycle documentation), then sends SIGKILL, which cannot be caught. A good Node service uses that window: stop taking new work, finish what is in flight, release resources, exit 0. Concretely, `server.close()` stops accepting new connections and, since Node 19, also closes idle keep-alive connections (documented for `http.Server.close`); `closeIdleConnections()` exists for older versions and is harmless. A hard deadline timer, `unref`-ed so it does not itself hold the process open, exits non-zero if the drain stalls."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "Save as shutdown.js. A 3-second request is in flight when SIGTERM arrives. The handler flips readiness, stops accepting connections, and exits only when the request finishes.",
          "source": "const http = require('node:http')\nlet shuttingDown = false\nconst server = http.createServer((req, res) => {\n  if (req.url === '/readyz') return res.writeHead(shuttingDown && 503 || 200).end()\n  setTimeout(() => res.end('done\\n'), 3000)\n})\nserver.listen(3100, () => console.log('listening, pid', process.pid))\nprocess.on('SIGTERM', () => {\n  console.log('SIGTERM: draining')\n  shuttingDown = true\n  setTimeout(() => { console.log('deadline hit'); process.exit(1) }, 10_000).unref()\n  server.close(() => { console.log('all requests finished, exiting 0'); process.exit(0) })\n  server.closeIdleConnections()\n})"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Drive it: start the server, begin a slow request, send SIGTERM, then probe readiness while draining. The probe is refused because the listener is already closed.",
          "source": "node shutdown.js & SP=$!; sleep 1\ncurl -s localhost:3100/slow & sleep 0.5\nkill -TERM $SP; sleep 0.2\ncurl -s -o /dev/null -w \"readyz during drain: %{http_code}\\n\" localhost:3100/readyz || echo \"readyz: connection refused\"\nwait"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Reference output. The in-flight request completes (done) before the process exits 0. A refused connection to the readiness endpoint also takes the pod out of rotation, as a 503 would; in Kubernetes a failing readiness probe removes the pod from Service endpoints.",
          "source": "listening, pid 17533\nSIGTERM: draining\nreadyz during drain: 000\nreadyz: connection refused\ndone\nall requests finished, exiting 0"
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Why shutdown handlers silently never run",
          "text": "The handler only runs if Node receives the signal. A Dockerfile with shell-form `CMD npm start` runs Node as a child of `sh` and npm, and SIGTERM goes to the shell, not to your process; the pod then waits out the whole grace period and is SIGKILLed. Use exec form (`CMD [\"node\", \"server.js\"]`), and avoid wrapper scripts that do not `exec` Node. Also note that endpoint removal and SIGTERM race inside the cluster, so a few requests can arrive after the signal. Teams add a short delay before closing the listener, often a `preStop` sleep; test whatever you choose under load."
        },
        {
          "type": "p",
          "text": "One more core API belongs next to signals: running another program. `child_process.exec` passes a single string to a shell, so any user-controlled part of it can be interpreted as shell syntax, which is command injection. `execFile` takes the program and an argument array and starts no shell, so arguments are never parsed as syntax. `spawn` is the streaming variant for long-running or large-output processes. Default to `execFile`, and never build a command line by string concatenation."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Run git without a shell. The argument array is passed as is; a hostile value in it is just a string (illustrative commands, run in any git repository).",
          "source": "node -e \"\nconst { execFile } = require('node:child_process')\nconst { promisify } = require('node:util')\npromisify(execFile)('git', ['rev-parse', 'HEAD']).then(({ stdout }) => console.log(stdout.trim()))\""
        },
        {
          "type": "callout",
          "tone": "note",
          "title": "Process-level safety nets",
          "text": "Register `unhandledRejection` and `uncaughtException` handlers that log with context and then exit, and let the orchestrator restart you. After an uncaught exception the state of the process is unknown, so recovery by continuing is a gamble. Alert on restart count, because restarts are exactly the symptom nobody sees in request logs. Never swallow the event and keep serving."
        }
      ]
    },
    {
      "id": "express-pipeline",
      "title": "Express: the request pipeline, routers and middleware order",
      "blocks": [
        {
          "type": "p",
          "text": "An Express app is an ordered list of handlers. A request is matched against the list from top to bottom. A **middleware** is a function `(req, res, next)`: it can read or modify `req` and `res`, end the response, or call `next()` to pass control to the next matching handler. Calling `next(err)` with anything except the string `'route'` skips the remaining normal handlers and jumps to error-handling middleware, the kind with four parameters `(err, req, res, next)`. If a middleware neither ends the response nor calls `next`, the request hangs until some timeout elsewhere gives up."
        },
        {
          "type": "p",
          "text": "That is why order is the whole design. A body parser must be registered before the routes that read `req.body`. Authentication protects only the routes registered after it. CORS and security headers belong early so every response, including errors, carries them. The 404 handler goes after all routes and the error handler goes last. `app.use(path, ...)` matches by prefix; `app.get(path, ...)` matches the route and method. Static files use the same mechanism: `app.use('/assets', express.static('public'))` mounts a handler that answers matching paths and calls `next()` otherwise, so it belongs before routes that would answer the same paths. For anything bigger than a demo, split features into `express.Router()` instances and mount them with `app.use('/orders', ordersRouter)`."
        },
        {
          "type": "p",
          "text": "The script below makes the order visible with a trace, then shows two things the later sections depend on: what `req.body` is when no parser matched the content type, and what `req.ip` says behind a proxy depending on the `trust proxy` setting."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "Save as pipeline.js. Handlers A, B, C, D all match GET /ping and call next, so they run in registration order. The /echo route sits behind express.json(). The /ip route reports what Express believes about the client.",
          "source": "const express = require('express')\nconst request = require('supertest')\nconst app = express()\nconst trace = []\napp.use((req, res, next) => { trace.push('A'); next() })\napp.get('/ping', (req, res, next) => { trace.push('B'); next() })\napp.use((req, res, next) => { trace.push('C'); next() })\napp.get('/ping', (req, res) => { trace.push('D'); res.send('pong') })\napp.use(express.json())\napp.post('/echo', (req, res) => res.json({ body: String(JSON.stringify(req.body)) }))\napp.get('/ip', (req, res) => res.json({ ip: req.ip, ips: req.ips, xff: req.get('x-forwarded-for'), protocol: req.protocol }))\n;(async () => {\n  await request(app).get('/ping'); console.log('trace:', trace.join(', '))\n  const r = await request(app).post('/echo').set('content-type', 'text/plain').send('hi'); console.log('text/plain body ->', JSON.stringify(r.body))\n  for (const trust of [false, 1]) {\n    app.set('trust proxy', trust)\n    const x = await request(app).get('/ip').set('X-Forwarded-For', '6.6.6.6, 203.0.113.9')\n    console.log(`trust proxy=${trust}:`, JSON.stringify(x.body))\n  }\n})()"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Reference output on Express 4.22.3. Trace shows registration order. A text/plain body is skipped by the JSON parser and Express 4 leaves req.body as an empty object (Express 5 differs, see later). With trust proxy off the client appears to be the socket peer; with trust proxy set to 1 Express takes the right-most X-Forwarded-For entry and ignores the forged left-most one.",
          "source": "trace: A, B, C, D\ntext/plain body -> {\"body\":\"{}\"}\ntrust proxy=false: {\"ip\":\"127.0.0.1\",\"ips\":[],\"xff\":\"6.6.6.6, 203.0.113.9\",\"protocol\":\"http\"}\ntrust proxy=1: {\"ip\":\"203.0.113.9\",\"ips\":[\"203.0.113.9\"],\"xff\":\"6.6.6.6, 203.0.113.9\",\"protocol\":\"http\"}"
        },
        {
          "type": "p",
          "text": "Read the last two lines carefully, because they are a security property. The request carried `X-Forwarded-For: 6.6.6.6, 203.0.113.9`. A real proxy appends the address of the peer that connected to it on the right. With `trust proxy` set to the exact number of proxies in front of you (1), Express counts from the right and gets the address the proxy saw, ignoring whatever the client prepended. Setting it to `true` makes Express believe the left-most entry, which a client can forge unless the last proxy overwrites the header."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "Practice: what the Express docs say about trust proxy",
          "text": "The Express guide for running behind proxies says the default is false (use the socket address), a number n trusts n hops counted from the socket and then walks `X-Forwarded-For` right to left, and `true` takes the left-most entry and is only safe when the last trusted proxy removes or overwrites the forwarded headers. It also notes that a hop count is unsafe if clients can reach the app through paths with different numbers of proxies. When you deploy behind a load balancer, count the hops, write the number next to the setting, and test with a spoofed header as the next sections do."
        }
      ]
    },
    {
      "id": "lab-1-build-and-break-express",
      "title": "Lab 1: Build and break an Express 4 app with supertest",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 1 at a glance",
          "text": "Time: 25 to 35 minutes. Needs: Node 20, the lab directory from the first section with express@4 and supertest installed. No Docker. The goal is to build a small API with the structure you would keep in a real service, prove it with route tests, then reintroduce the three most common Express 4 bugs and watch each one fail in the way a real incident would. The structure is deliberate: app.js builds the app, server.js only listens, so tests can import the app without opening a port."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Create the app directory and save app/app.js, app/server.js and app/app.test.js from the listings below.",
            "Run the tests with Node’s built-in runner. All six should pass.",
            "Break it on purpose, part one: run the server with BREAK=async, which removes the asyncHandler wrapper, and request a missing user. Watch the process die.",
            "Break it on purpose, part two: run the tests with BREAK=async and a test timeout. Observe the hung request and the unhandled rejection.",
            "Break it on purpose, part three: run dsend.js, which forgets a return after an early response, and read the log line.",
            "Fix each one by reading the error back to the line that caused it, then rerun the tests.",
            "Clean up with the final command block."
          ]
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Create the files. The next three blocks are the contents.",
          "source": "mkdir -p app && cd app"
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "app/app.js. buildApp returns a configured app and never listens. Domain errors are AppError with a status; the final error handler turns them into JSON and hides everything unknown behind a generic 500.",
          "source": "const express = require('express')\n\nclass AppError extends Error {\n  constructor(status, message) { super(message); this.status = status }\n}\nconst asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next)\n// BREAK=async removes the wrapper so Express 4 never sees the rejected promise\nlet guard = asyncHandler\nif (process.env.BREAK === 'async') guard = (fn) => fn\n\nconst users = new Map([['1', { id: '1', name: 'Ada' }]])\n\nfunction buildApp() {\n  const app = express()\n  app.disable('x-powered-by')\n  app.use(express.json({ limit: '100kb' }))\n\n  app.get('/users/:id', guard(async (req, res) => {\n    const user = users.get(req.params.id)\n    if (!user) throw new AppError(404, 'not found')\n    res.json(user)\n  }))\n\n  app.post('/users', (req, res) => {\n    const { name } = req.body\n    if (typeof name !== 'string' || !name) throw new AppError(400, 'name required')\n    const user = { id: String(users.size + 1), name }\n    users.set(user.id, user)\n    res.status(201).json(user)\n  })\n\n  app.use((_req, res) => res.status(404).json({ error: 'route not found' }))\n  app.use((err, req, res, next) => {\n    if (res.headersSent) return next(err)\n    const known = err instanceof AppError || err.type === 'entity.parse.failed' || err.type === 'entity.too.large'\n    if (!known) {\n      console.error('unexpected:', err.message)\n      return res.status(500).json({ error: 'Internal Server Error' })\n    }\n    res.status(err.status || err.statusCode).json({ error: err.message })\n  })\n  return app\n}\nmodule.exports = { buildApp, AppError, asyncHandler }"
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "app/server.js. The only file that calls listen, so tests never open a port.",
          "source": "const { buildApp } = require('./app')\nconst server = buildApp().listen(process.env.PORT || 3000, () => console.log('up on', server.address().port))"
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "app/app.test.js. supertest starts the app on an ephemeral port per request. The assertions include the unhappy paths: missing user, invalid body, malformed JSON, unknown route and an oversize body.",
          "source": "const test = require('node:test')\nconst assert = require('node:assert/strict')\nconst request = require('supertest')\nconst { buildApp } = require('./app')\n\nconst app = buildApp()\n\ntest('GET existing user returns 200', async () => {\n  const res = await request(app).get('/users/1')\n  assert.equal(res.status, 200)\n  assert.deepEqual(res.body, { id: '1', name: 'Ada' })\n})\n\ntest('GET missing user returns 404 once', async () => {\n  const res = await request(app).get('/users/999')\n  assert.equal(res.status, 404)\n  assert.deepEqual(res.body, { error: 'not found' })\n})\n\ntest('POST without name returns 400', async () => {\n  const res = await request(app).post('/users').send({})\n  assert.equal(res.status, 400)\n})\n\ntest('malformed JSON returns 400 not 500', async () => {\n  const res = await request(app).post('/users').set('content-type', 'application/json').send('{\"name\":')\n  assert.equal(res.status, 400)\n})\n\ntest('unknown route returns JSON 404', async () => {\n  const res = await request(app).get('/nope')\n  assert.equal(res.status, 404)\n})\n\ntest('body over the 100kb limit returns 413', async () => {\n  const res = await request(app).post('/users').send({ name: 'x'.repeat(200_000) })\n  assert.equal(res.status, 413)\n})"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Run the tests.",
          "source": "node --test"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Reference output (trimmed): six passing tests.",
          "source": "ok 1 - GET existing user returns 200\nok 2 - GET missing user returns 404 once\nok 3 - POST without name returns 400\nok 4 - malformed JSON returns 400 not 500\nok 5 - unknown route returns JSON 404\nok 6 - body over the 100kb limit returns 413\n# tests 6\n# pass 6\n# fail 0"
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Break it on purpose: remove the async wrapper",
          "text": "The `guard` in `app.js` is Express 4’s missing feature. Express 4 never looks at the promise an `async` handler returns, so a `throw` inside it is an unhandled rejection, not a call to `next(err)`. With `BREAK=async` the wrapper is gone. The first script sends one request for a missing user and gives up after 1.5 seconds."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "app/hang.js. Starts the app, requests /users/999 with a 1.5 second client timeout, and prints what the client saw.",
          "source": "const { buildApp } = require('./app')\nconst server = buildApp().listen(3201, async () => {\n  try {\n    const res = await fetch('http://localhost:3201/users/999', { signal: AbortSignal.timeout(1500) })\n    console.log('client got', res.status, await res.text())\n  } catch (err) { console.log('client saw:', err.name) }\n  server.close()\n})"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Healthy first, then broken.",
          "source": "node hang.js\nBREAK=async node hang.js"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Reference output. Healthy: a clean 404 JSON body. Broken: the process dies with the AppError as an uncaught exception, so the client never gets a response and the server is gone. The first lines come from the healthy run, the rest from the broken run, with the stack frames trimmed.",
          "source": "client got 404 {\"error\":\"not found\"}\n--- BREAK=async ---\n./app/app.js:20\n    if (!user) throw new AppError(404, 'not found')\n                     ^\n\nAppError: not found\n  status: 404\n}"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "The same break under test. The test runner reports the symptom you would see in CI: the request never completes.",
          "source": "BREAK=async node --test --test-timeout=2000"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Reference output (trimmed). Test 2 fails with failureType unhandledRejection and the suite fails with a timeout on the hung request. The other tests pass, which is why a missing unhappy-path test hides this bug.",
          "source": "ok 1 - GET existing user returns 200\nnot ok 2 - GET missing user returns 404 once\n  failureType: 'unhandledRejection'\n  error: 'not found'\nok 3 - POST without name returns 400\nok 4 - malformed JSON returns 400 not 500\nok 5 - unknown route returns JSON 404\nok 6 - body over the 100kb limit returns 413\nnot ok 1 - ./app/app.test.js\n  failureType: 'testTimeoutFailure'\n  error: 'test timed out after 2000ms'\n# pass 5\n# fail 1"
        },
        {
          "type": "p",
          "text": "Symptom to cause to fix: the symptom is a request that never completes plus a restart; the log line names an `AppError` thrown on `app.js` line 20 that nobody caught; the cause is a rejected promise returned from a handler that Express 4 does not read; the fix is the `asyncHandler` wrapper that forwards the rejection with `.catch(next)`, or upgrading to Express 5, where Express does that itself."
        },
        {
          "type": "p",
          "text": "The last bug does not hang. It logs. `dsend.js` is an ordinary handler that responds with a 404 and then forgets `return`, so the next line sends again."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "app/dsend.js. Line 4 responds and continues; line 5 responds again.",
          "source": "const express = require('express')\nconst app = express()\napp.get('/users/:id', (req, res) => {\n  const user = req.params.id === '1' && { id: '1' }\n  if (!user) res.status(404).json({ error: 'not found' })\n  res.json(user)\n})\nconst server = app.listen(3202, async () => {\n  const r = await fetch('http://localhost:3202/users/999')\n  console.log('client got', r.status, await r.text())\n  server.close()\n})"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Run it.",
          "source": "node dsend.js 2>&1 | grep -vE \"^\\s+at \" | head -4"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Reference output. The client got a correct 404, which is why this bug survives code review and manual testing; the server logs ERR_HTTP_HEADERS_SENT with a stack that points at the second send.",
          "source": "client got 404 {\"error\":\"not found\"}\nError [ERR_HTTP_HEADERS_SENT]: Cannot set headers after they are sent to the client"
        },
        {
          "type": "p",
          "text": "Debug this by reading the top application frame in the stack, not the Express frames above it. The second send is the one that throws. The fix is `return res.status(404).json(...)`, or an `else`. A lint rule for floating promises and a habit of returning every early response remove the whole class."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Cleanup: make sure no server from this lab is still running. The files stay for the later labs.",
          "source": "pkill -f 'node server.js' || true"
        }
      ]
    },
    {
      "id": "errors-async-express5",
      "title": "Errors, async handlers and what changes in Express 5",
      "blocks": [
        {
          "type": "p",
          "text": "Express ships a default error handler at the end of the stack. It uses `err.status` or `err.statusCode` for the status, includes the stack trace outside production, and if you call `next(err)` after the response has started it closes the connection. A custom error handler is a function with four parameters registered last. Two rules from the Express error-handling guide matter: if your handler does not end the response or call `next`, the request hangs; and if `res.headersSent` is already true you must delegate with `next(err)` rather than write again."
        },
        {
          "type": "p",
          "text": "A good central handler has a small error hierarchy (an `AppError` carrying a status and a message that is safe to show), logs the full error server-side with the request id, returns a stable JSON shape, and answers unknown errors with a generic 500 and no stack. Lab 1’s handler is exactly that. On the process level, treat `unhandledRejection` and `uncaughtException` as fatal: log and exit, and let the orchestrator restart."
        },
        {
          "type": "p",
          "text": "Express 5 changes the rules about promises. Its documentation says rejected promises and thrown errors in async handlers and middleware are forwarded to the error handler as if you had called `next(err)`. That removes the wrapper and the hung requests it protects against. The migration guide lists the breaking changes you must check before upgrading: Node 18 or newer is required; wildcards must be named (`/*splat` instead of `/*`); the optional `?` on a parameter is replaced by braces; regular-expression characters in route strings are no longer supported; `req.body` is `undefined` when no parser ran; `req.query` is a read-only getter and the default query parser is now `simple`; `express.urlencoded` defaults `extended` to false; and several old signatures such as `res.json(obj, status)` are removed."
        },
        {
          "type": "p",
          "text": "Verify rather than trust. The script below runs against a separate directory with Express 5 installed and exercises each behaviour that fails quietly, plus the one that fails loudly at boot."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "From the lab directory (not app/): a nested directory with its own node_modules and Express 5, so the Express 4 lab is untouched.",
          "source": "mkdir lab5 && cd lab5 && npm init -y && npm i express@5 supertest\nnode -p \"require('express/package.json').version\""
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Reference output: the version that npm resolved for express@5 when the guide was exercised.",
          "source": "5.3.0"
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "Save as m.js in the Express 5 directory. Each line prints one of the behaviours listed in the migration guide.",
          "source": "const express = require('express')\nconst request = require('supertest')\ntry { express().get('/assets/*', () => {}) } catch (e) { console.log('wildcard:', e.message.split('\\n')[0]) }\nconst app = express()\napp.use(express.json())\napp.get('/assets/*splat', (req, res) => res.json(req.params.splat))\napp.post('/echo', (req, res) => res.json({ body: String(JSON.stringify(req.body)) }))\napp.get('/q', (req, res) => res.json(req.query))\napp.get('/users/:id', async (req, res) => { throw Object.assign(new Error('boom'), { status: 404 }) })\napp.use((err, req, res, next) => res.status(err.status || 500).json({ handled: err.message }))\n;(async () => {\n  console.log('splat:', JSON.stringify((await request(app).get('/assets/a/b.css')).body))\n  console.log('text/plain:', JSON.stringify((await request(app).post('/echo').set('content-type', 'text/plain').send('hi')).body))\n  console.log('query default:', JSON.stringify((await request(app).get('/q').query('filter[status]=open')).body))\n  app.set('query parser', 'extended')\n  console.log('query extended:', JSON.stringify((await request(app).get('/q').query('filter[status]=open')).body))\n  const r = await request(app).get('/users/9'); console.log('async throw ->', r.status, JSON.stringify(r.body))\n})()"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Reference output on Express 5. The old wildcard is rejected when the route is registered, which is the good kind of failure because it happens at startup. The named splat arrives as an array. A text/plain body leaves req.body undefined. The default query parser keeps the bracketed key flat until you set extended. An async throw reaches the error handler with no wrapper.",
          "source": "wildcard: Missing parameter name at index 9: /assets/*; visit https://git.new/pathToRegexpError for info\nsplat: [\"a\",\"b.css\"]\ntext/plain: {\"body\":\"undefined\"}\nquery default: {\"filter[status]\":\"open\"}\nquery extended: {\"filter\":{\"status\":\"open\"}}\nasync throw -> 404 {\"handled\":\"boom\"}"
        },
        {
          "type": "p",
          "text": "Compare with Express 4 on the same content type: `pipeline.js` earlier printed `{}` for `req.body`, Express 5 prints `undefined`. Code that destructures `req.body` without a parser guard works by accident on 4 and throws on 5. My recommendation when you upgrade: do it on a branch, grep for `*` and `?` in route strings, add route tests for the content types and query shapes your clients really send, and read the official migration guide for your exact version, because the list evolves."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: the upgrade checklist as tests",
          "text": "A service has `app.get('/assets/*', serve)`, a filter UI that sends `?filter[status]=open`, and a handler that does `const { name } = req.body`. After the upgrade: the first line throws at startup with the path-to-regexp error shown above (fix: `/assets/*splat`, read `req.params.splat` as an array). The second silently stops filtering because the key is now `filter[status]` (fix: set the `'query parser'` to `'extended'`, or better, flatten the parameters and validate them with a schema). The third throws for text/plain bodies (fix: validate before destructuring). Three supertest cases, one per line, catch all of it in CI before the deploy."
        }
      ]
    },
    {
      "id": "body-cors-proxy-config",
      "title": "Bodies, CORS, proxies, timeouts and configuration",
      "blocks": [
        {
          "type": "p",
          "text": "**Body parsing** is middleware. `express.json()` and `express.urlencoded()` have been built in since Express 4.16, parse only matching content types, and cap the body size with `limit` (the default is 100kb for JSON). Malformed JSON gives a 400 from the parser and an oversize body a 413, both with `err.type` set, which Lab 1’s error handler maps to client errors. If `req.body` is undefined or empty, check three things in order: is a parser mounted before the route, does the client’s `Content-Type` match, and is something else mounted ahead of the parser that already answered."
        },
        {
          "type": "p",
          "text": "**CORS** is a browser rule, enforced by the browser, relaxed by response headers from your server. A cross-origin request with a custom header such as `Authorization` triggers a **preflight**: the browser first sends `OPTIONS` with `Origin`, `Access-Control-Request-Method` and `Access-Control-Request-Headers` and only proceeds if the response carries matching `Access-Control-Allow-*` headers. The preflight carries no credentials. So if your auth middleware sits before the CORS middleware, it answers the preflight with a 401 that has no CORS headers, and the browser reports a CORS error although the real cause is middleware order. Use an explicit allowlist of origins from configuration; with cookies (`credentials: true`) the allowed origin must be a specific origin, not `*`; set `maxAge` to let browsers cache the preflight. CORS does not protect your API from non-browser callers."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "Save as cors.js. A minimal hand-written CORS middleware (the cors package does this properly) mounted before or after an auth check that requires an Authorization header. Each app answers a preflight OPTIONS request.",
          "source": "const express = require('express')\nconst request = require('supertest')\nconst mk = (corsFirst) => {\n  const app = express()\n  const auth = (req, res, next) => {\n    if (req.get('authorization')) return next()\n    res.status(401).end()\n  }\n  const cors = (req, res, next) => {\n    if (req.get('origin') === 'https://app.example.com') {\n      res.set('Access-Control-Allow-Origin', 'https://app.example.com')\n      res.set('Access-Control-Allow-Headers', 'authorization,content-type')\n      if (req.method === 'OPTIONS') return res.status(204).end()\n    }\n    next()\n  }\n  if (corsFirst) app.use(cors, auth); else app.use(auth, cors)\n  app.post('/orders', (_req, res) => res.json({ ok: true }))\n  return app\n}\n;(async () => {\n  for (const corsFirst of [false, true]) {\n    const r = await request(mk(corsFirst)).options('/orders').set('Origin', 'https://app.example.com').set('Access-Control-Request-Method', 'POST').set('Access-Control-Request-Headers', 'authorization')\n    console.log(`cors before auth=${corsFirst}: OPTIONS ->`, r.status, 'allow-origin:', r.headers['access-control-allow-origin'] || '(none)')\n  }\n})()"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Reference output. With auth first the preflight is rejected with 401 and no allow-origin header, exactly the browser symptom. With CORS first the preflight is answered with 204 and the header.",
          "source": "cors before auth=false: OPTIONS -> 401 allow-origin: (none)\ncors before auth=true: OPTIONS -> 204 allow-origin: https://app.example.com"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Replay a browser preflight from the command line against a running service, which is how you prove a CORS fix without a browser (illustrative; use your own URL).",
          "source": "curl -i -X OPTIONS http://localhost:3000/orders \\\n  -H 'Origin: https://app.example.com' \\\n  -H 'Access-Control-Request-Method: POST' \\\n  -H 'Access-Control-Request-Headers: authorization,content-type'"
        },
        {
          "type": "p",
          "text": "**Configuration** follows the twelve-factor rule: config lives in environment variables, one build runs everywhere. Locally use a `.env` file (gitignored, with a committed `.env.example`) loaded with `node --env-file=.env` on recent Node versions or the dotenv package; in production the platform injects variables and secrets come from a secret store, never from the repository, image layers or logs. Validate once at startup so a missing variable stops the deploy with a readable message instead of failing at the first query."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "Save as env.js. Zod validates and coerces process.env once. PORT arrives as a string and is converted; DATABASE_URL must be a URL.",
          "source": "const { z } = require('zod')\n\nconst Env = z.object({\n  PORT: z.coerce.number().default(3000),\n  DATABASE_URL: z.string().url(),\n})\n\nconst result = Env.safeParse(process.env)\nif (!result.success) {\n  console.error('invalid environment:', result.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '))\n  process.exit(1)\n}\nconsole.log('config ok', result.data)"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Run it without and with the variable.",
          "source": "node env.js; echo \"exit=$?\"\nDATABASE_URL=postgres://db:5432/app node env.js"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Reference output (zod error wording differs by zod version).",
          "source": "invalid environment: DATABASE_URL: Invalid input: expected string, received undefined\nexit=1\nconfig ok { PORT: 3000, DATABASE_URL: 'postgres://db:5432/app' }"
        },
        {
          "type": "p",
          "text": "Two errors you will meet in your first week come from the same place. `EADDRINUSE` means you tried to listen on a port that is taken, usually by a previous dev server; find the owner with `lsof -i :3000` or `ss -ltnp`. `ECONNREFUSED 127.0.0.1:5432` means you tried to connect and nothing is listening, and inside a container `127.0.0.1` is the container itself, so reach the database through its Compose service name."
        },
        {
          "type": "p",
          "text": "Finally the timeouts of the HTTP server itself, because they interact with load balancers. The Node documentation defines `server.keepAliveTimeout` (default 5000 ms: how long an idle keep-alive socket is kept after the last response), `server.headersTimeout` (limit for receiving complete headers; the docs give the default as the minimum of `requestTimeout` and 60000) and `server.requestTimeout` (limit for receiving the whole request; default 300000 ms since Node 18). Print them for your runtime:"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Defaults on this runtime.",
          "source": "node -p \"const s = require('node:http').createServer(); JSON.stringify({ keepAliveTimeout: s.keepAliveTimeout, headersTimeout: s.headersTimeout, requestTimeout: s.requestTimeout })\""
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Reference output on Node 20.20.2.",
          "source": "{\"keepAliveTimeout\":5000,\"headersTimeout\":60000,\"requestTimeout\":300000}"
        },
        {
          "type": "p",
          "text": "The AWS Application Load Balancer documentation gives a default idle timeout of 60 seconds and recommends configuring your application’s idle timeout to be larger than the load balancer’s. Otherwise, if the application closes the TCP connection ungracefully, the load balancer might send a request on it before it learns it was closed and then return a 502 to the client. With Node’s default of 5 seconds against a 60-second balancer, every connection that sits idle for 5 to 60 seconds is a candidate for that race. The fix is two lines, with `headersTimeout` above `keepAliveTimeout`:"
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "Set the timeouts above the load balancer idle timeout (60 s default). Illustrative; adjust to your balancer.",
          "source": "const server = app.listen(3000)\nserver.keepAliveTimeout = 65_000\nserver.headersTimeout = 66_000"
        },
        {
          "type": "p",
          "text": "The race itself is timing-sensitive and needs real network latency to reproduce reliably, so Lab 4 measures the part that is deterministic: when the server actually closes an idle socket."
        }
      ]
    },
    {
      "id": "auth-validation-security",
      "title": "Authentication, validation and Node-specific security basics",
      "blocks": [
        {
          "type": "p",
          "text": "**Sessions or tokens.** For a first-party browser app, a server session with an opaque id in a cookie is the simpler and safer default: revocation is deleting the session and the browser holds nothing worth stealing. Set the cookie flags deliberately: `HttpOnly` keeps scripts away from it, `Secure` restricts it to HTTPS, `SameSite=Lax` (or `Strict`) blocks most cross-site request forgery. A **JWT** suits mobile apps and service-to-service calls where stateless verification matters, at the price of revocation: tokens are valid until they expire, so keep lifetimes short and use refresh tokens. A JWT payload is signed, not encrypted, so never put secrets in claims. Behind a TLS-terminating proxy a `Secure` cookie only works if `trust proxy` is set so Express knows the original protocol was HTTPS."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "Save as cookie.js. The Set-Cookie header produced by res.cookie with the four flags, behind a proxy that says the original request was HTTPS.",
          "source": "const express = require('express')\nconst request = require('supertest')\nconst app = express()\napp.set('trust proxy', 1)\napp.get('/login', (_req, res) => { res.cookie('sid', 'abc123', { httpOnly: true, secure: true, sameSite: 'lax', maxAge: 3600_000 }); res.end() })\nrequest(app).get('/login').set('X-Forwarded-Proto', 'https').then((r) => console.log(r.headers['set-cookie'][0]))"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Reference output. The flags are exactly what a browser enforces. Expires is relative to the run date.",
          "source": "sid=abc123; Max-Age=3600; Path=/; Expires=Sun, 20 Dec 2026 10:44:56 GMT; HttpOnly; Secure; SameSite=Lax"
        },
        {
          "type": "p",
          "text": "The most common JWT bug is verifying nothing. `jwt.decode` only base64-decodes the payload; anyone can mint a token with any claims. `jwt.verify` checks the signature, and you should pass the allowed algorithms explicitly so a token cannot choose its own."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "Save as jwt.js. A token signed with the wrong secret is accepted by decode, rejected by verify. A token claiming alg none is rejected when the algorithm list is pinned.",
          "source": "const jwt = require('jsonwebtoken')\nconst forged = jwt.sign({ sub: 'attacker', role: 'admin' }, 'wrong-secret')\nconsole.log('decode  accepts forged token:', jwt.decode(forged))\ntry { jwt.verify(forged, 'real-secret', { algorithms: ['HS256'] }) } catch (e) { console.log('verify rejects it:', e.message) }\nconst noneToken = Buffer.from('{\"alg\":\"none\",\"typ\":\"JWT\"}').toString('base64url') + '.' + Buffer.from('{\"sub\":\"x\"}').toString('base64url') + '.'\ntry { jwt.verify(noneToken, 'real-secret', { algorithms: ['HS256'] }) } catch (e) { console.log('alg none rejected :', e.message) }"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Reference output. The iat value is the run time.",
          "source": "decode  accepts forged token: { sub: 'attacker', role: 'admin', iat: 1797759896 }\nverify rejects it: invalid signature\nalg none rejected : jwt signature is required"
        },
        {
          "type": "p",
          "text": "**Validation** belongs at the boundary. Parse body, query and params with a schema and let the rest of the code see typed, trusted data. Zod’s default behaviour strips unknown keys, which also blocks mass assignment of fields such as `isAdmin`. Use `safeParse` in handlers so invalid input becomes a 400 rather than an exception."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "Save as sec.js. Part 1: zod strips an unexpected isAdmin key and reports readable issues. Part 2: a recursive merge of untrusted JSON pollutes Object.prototype. Part 3: a regex with nested quantifiers on a crafted string.",
          "source": "const { z } = require('zod')\nconst Body = z.object({ email: z.string().email(), age: z.number().int().min(0) })\nconsole.log(JSON.stringify(Body.safeParse({ email: 'a@b.co', age: 30, isAdmin: true })))\nconst bad = Body.safeParse({ email: 'nope', age: -1 })\nconsole.log(bad.success, bad.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`))\nfunction merge(target, source) {\n  for (const key in source) {\n    if (typeof source[key] === 'object' && source[key] !== null) target[key] = merge(target[key] || {}, source[key])\n    else target[key] = source[key]\n  }\n  return target\n}\nmerge({}, JSON.parse('{\"__proto__\": {\"isAdmin\": true}}'))\nconsole.log('polluted:', ({}).isAdmin)\ndelete Object.prototype.isAdmin\nfor (const n of [20, 24, 28]) {\n  const t = performance.now(); /^(a+)+$/.test('a'.repeat(n) + '!'); console.log(`ReDoS n=${n}: ${(performance.now() - t).toFixed(0)} ms`)\n}"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Reference output. Prototype pollution: after merging JSON containing a __proto__ key, a brand-new empty object reports isAdmin true. ReDoS: matching time grows exponentially with input length; the machine-dependent numbers show the shape, and the 28-character input blocks a single-threaded server for seconds.",
          "source": "{\"success\":true,\"data\":{\"email\":\"a@b.co\",\"age\":30}}\nfalse [\n  'email: Invalid email address',\n  'age: Too small: expected number to be >=0'\n]\npolluted: true\nReDoS n=20: 57 ms\nReDoS n=24: 175 ms\nReDoS n=28: 2825 ms"
        },
        {
          "type": "p",
          "text": "Read the pollution result slowly. `JSON.parse` creates a real own property named `__proto__`. The merge function reads `target['__proto__']`, which resolves to `Object.prototype`, and writes onto it, so every plain object in the process now inherits the property. Defences: do not merge untrusted objects with hand-written recursion; reject the keys `__proto__`, `constructor` and `prototype`; build lookup tables with `Object.create(null)` or `Map`; and validate with a schema first. ReDoS is the availability twin: a regex with nested or overlapping quantifiers (like `(a+)+`) backtracks exponentially on a crafted input, and because JavaScript runs on one thread, one evaluation freezes the whole server. Limit input length before matching, avoid nested quantifiers, and prefer a schema or a linear-time engine for validation."
        },
        {
          "type": "p",
          "text": "The remaining cheap, high-value items for an Express API, none of which the guide’s lab runs. Use parameterized queries everywhere (values as parameters, identifiers from an allowlist), because string-concatenated SQL is injection. Add `helmet` for security headers and `app.disable('x-powered-by')`. Cap bodies with `express.json({ limit })`. Rate-limit login and expensive routes with a shared store such as Redis when you run several instances, keyed on a real client IP (which depends on `trust proxy` being right). Limit upload size and file count in multer or a streaming parser, never trust the filename or declared type, and generate your own storage key. Run `npm audit` in CI. Compression costs main-thread CPU and is often better done at the proxy or CDN."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "The hardening baseline as code (illustrative, not run). Option names for rate limiting differ between major versions of express-rate-limit, so check the docs of the version you install.",
          "source": "import helmet from 'helmet'\nimport express from 'express'\n\napp.disable('x-powered-by')\napp.use(helmet())\napp.use(express.json({ limit: '100kb' }))\n\n// parameterized query: the value travels separately from the SQL text\nconst { rows } = await pool.query('SELECT id, name FROM users WHERE email = $1', [email])"
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Authentication is not authorization",
          "text": "Verifying a token proves who the caller is. It does not prove they may read this order. Check ownership or role on every resource access, in the service layer, not only in a route-level middleware. Most real data leaks in APIs are a correctly authenticated user reading someone else’s record by changing an id."
        }
      ]
    },
    {
      "id": "structure-logging-testing",
      "title": "Project structure, structured logging, TypeScript and testing",
      "blocks": [
        {
          "type": "p",
          "text": "For a codebase ten people will share, organise by feature and use three layers inside each. The **controller** is the HTTP edge: it reads `req`, validates input, calls a service and shapes the response; it is the only layer that knows about Express. The **service** holds business rules and takes plain typed inputs, so it can be unit tested with no HTTP. The **repository** is the only place that writes SQL or calls the ORM, so a database change touches one layer. Dependencies point inward. The trade-off is boilerplate; for a three-endpoint service let a thin controller call the repository until real rules appear. Keep `app.js` (build the app) separate from `server.js` (listen), as in Lab 1."
        },
        {
          "type": "p",
          "text": "**Logging** should be structured JSON with a request id on every line, so one request’s logs can be found together and followed across services. `pino-http` attaches a child logger as `req.log` and logs a completion line with status and duration. Reuse an incoming `x-request-id` when present so a trace can follow the request."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "Save as logging.js. pino-http with a request id taken from the incoming header or generated. The client sends x-request-id: trace-abc-123.",
          "source": "const express = require('express')\nconst pinoHttp = require('pino-http')\nconst { randomUUID } = require('node:crypto')\nconst app = express()\napp.use(pinoHttp({\n  genReqId: (req) => req.headers['x-request-id'] || randomUUID(),\n  serializers: { req: (r) => ({ id: r.id, method: r.method, url: r.url }), res: (r) => ({ statusCode: r.statusCode }) },\n}))\napp.get('/hello', (req, res) => { req.log.info('inside handler'); res.send('hi') })\nconst server = app.listen(3800, async () => {\n  await fetch('http://localhost:3800/hello', { headers: { 'x-request-id': 'trace-abc-123' } })\n  server.close()\n})"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Reference output, truncated at 200 characters per line. Both lines carry the same request id; the second is the completion line with status code and duration. The hostname field is your machine.",
          "source": "{\"level\":30,\"time\":1797759896468,\"pid\":17648,\"hostname\":\"Madhurs-MacBook-Air.local\",\"req\":{\"id\":\"trace-abc-123\",\"method\":\"GET\",\"url\":\"/hello\"},\"msg\":\"inside handler\"}\n{\"level\":30,\"time\":1797759896471,\"pid\":17648,\"hostname\":\"Madhurs-MacBook-Air.local\",\"req\":{\"id\":\"trace-abc-123\",\"method\":\"GET\",\"url\":\"/hello\"},\"res\":{\"statusCode\":200},\"responseTime\":4,\"msg\":\"request "
        },
        {
          "type": "p",
          "text": "**TypeScript** adds one friction with Express: attaching the authenticated user to the request. The correct fix is declaration merging, once, in a file that tsconfig includes, instead of casting `(req as any)` at every use. Keep the property optional so unauthenticated routes stay honest, and keep `module` and `moduleResolution` in tsconfig consistent with your package `type`."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "Declaration merging for req.user (illustrative, not run; tsc is not part of the lab). Put it in src/types/express.d.ts.",
          "source": "import type { User } from '../domain/user'\n\ndeclare global {\n  namespace Express {\n    interface Request {\n      user?: User\n    }\n  }\n}\nexport {}"
        },
        {
          "type": "p",
          "text": "**Testing** has three levels. Unit-test services with the repository mocked: fast and numerous. Route-level tests with supertest cover middleware order, parsing, validation and the error handler, which unit tests cannot; Lab 1 is this level. A few integration tests against a real database (a disposable Postgres container) cover the SQL and migrations, and mocking the database there would only confirm your assumptions. Test unhappy paths first, because the happy path hides the bugs in this guide. A bug fix starts as a failing test."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "The layers in thirty lines (illustrative, not run). The service has no req or res, so testing it needs no HTTP.",
          "source": "// controller: HTTP only\nexport const create = async (req: Request, res: Response) => {\n  const input = CreateUser.parse(req.body)\n  const user = await userService.register(input)\n  res.status(201).json(user)\n}\n\n// service: rules, no Express\nexport const register = async (input: NewUser) => {\n  if (await userRepo.findByEmail(input.email)) throw new AppError(409, 'email taken')\n  return userRepo.insert(input)\n}"
        }
      ]
    },
    {
      "id": "lab-2-block-the-event-loop",
      "title": "Lab 2: Block the event loop, measure it, profile it, fix it",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 2 at a glance",
          "text": "Time: 20 to 30 minutes. Needs: the lab directory with express@4 installed; the command blocks start and stop the servers themselves. The goal is to turn the sentence one pinned core and every endpoint slow into numbers. You will build a tiny server whose `/hash` route blocks the loop, put load on it with a hand-written load generator, watch an unrelated `/health` endpoint suffer, find the culprit with a CPU profile, and fix it."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Save blocked.js and loadtest.js in the lab directory.",
            "Run the first command block below. It starts the server in sync mode, puts four concurrent clients on the slow route, and probes the cheap route while that runs. Compare its p50 and p99 with an idle server.",
            "Read the server’s own event-loop-delay lines printed at the end.",
            "Break it on purpose is already in effect: the sync route is the bug. Profile it with the second block (node --cpu-prof) and read which function owns the time.",
            "Run the first block again with async in place of sync and compare the numbers.",
            "Clean up with the final command block."
          ]
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "Save as blocked.js. /health does nothing. /hash does 100,000-iteration PBKDF2: in sync mode on the main thread, in async mode on the libuv pool. monitorEventLoopDelay reports the loop delay histogram in nanoseconds, converted here to milliseconds.",
          "source": "const express = require('express')\nconst crypto = require('node:crypto')\nconst { monitorEventLoopDelay } = require('node:perf_hooks')\nconst mode = process.argv[2] // sync | async\nconst app = express()\nconst delay = monitorEventLoopDelay({ resolution: 10 })\ndelay.enable()\napp.get('/health', (_req, res) => res.send('ok'))\napp.get('/hash', (_req, res) => {\n  if (mode === 'sync') {\n    crypto.pbkdf2Sync('pw', 'salt', 100000, 64, 'sha512')\n    return res.send('hashed')\n  }\n  crypto.pbkdf2('pw', 'salt', 100000, 64, 'sha512', () => res.send('hashed'))\n})\nconst server = app.listen(3300)\nsetInterval(() => {\n  console.log(`loop delay p99=${(delay.percentile(99) / 1e6).toFixed(1)}ms max=${(delay.max / 1e6).toFixed(1)}ms`)\n  delay.reset()\n}, 3000).unref()\nprocess.on('SIGINT', () => server.close(() => process.exit(0)))"
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "Save as loadtest.js. A minimal load generator: c concurrent keep-alive clients send total requests and the script prints throughput and latency percentiles. It stands in for tools like autocannon so the lab has no extra dependency.",
          "source": "// usage: node loadtest.js <url> <concurrency> <total>\nconst http = require('node:http')\nconst [url, c, total] = [process.argv[2], Number(process.argv[3]), Number(process.argv[4])]\nconst agent = new http.Agent({ keepAlive: true, maxSockets: c })\nconst lat = []\nlet sent = 0, failed = 0\nconst t0 = performance.now()\n\nfunction one() {\n  return new Promise((resolve) => {\n    const t = performance.now()\n    const req = http.get(url, { agent, timeout: 5000 }, (res) => {\n      res.resume()\n      res.on('end', () => { lat.push(performance.now() - t); resolve() })\n    })\n    req.on('timeout', () => req.destroy())\n    req.on('error', () => { failed++; resolve() })\n  })\n}\nasync function worker() { while (sent++ < total) await one() }\n\nPromise.all(Array.from({ length: c }, worker)).then(() => {\n  lat.sort((a, b) => a - b)\n  const q = (p) => lat[Math.min(lat.length - 1, Math.floor(p * lat.length))].toFixed(1)\n  const secs = (performance.now() - t0) / 1000\n  console.log(`ok=${lat.length} failed=${failed} rps=${(lat.length / secs).toFixed(0)} p50=${q(0.5)}ms p99=${q(0.99)}ms max=${lat[lat.length - 1].toFixed(1)}ms`)\n  agent.destroy()\n})"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Run the sync server with background load on /hash, and probe /health while it runs. Repeat with async. The loop-delay lines come from the server’s own log.",
          "source": "node blocked.js sync > loop-sync.log & P=$!; sleep 1\nnode loadtest.js http://localhost:3300/hash 4 200 > /dev/null & LP=$!\nsleep 0.3\nnode loadtest.js http://localhost:3300/health 1 60\nwait $LP; sleep 3.2; kill -INT $P; tail -2 loop-sync.log"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Reference output, sync then async (same commands, mode name changed). In sync mode the cheap route’s p50 is hundreds of milliseconds and the server reports loop delay of hundreds of milliseconds; in async mode both collapse to a few milliseconds. Absolute numbers depend on the machine; the order-of-magnitude gap is the lesson.",
          "source": "== sync: GET /health, 1 client, 60 requests, while 4 clients hammer /hash\nok=60 failed=0 rps=5 p50=55.5ms p99=508.3ms max=508.3ms\nloop delay p99=222.4ms max=222.4ms\nloop delay p99=12.2ms max=12.9ms\n\n== async: GET /health, 1 client, 60 requests, while 4 clients hammer /hash\nok=60 failed=0 rps=616 p50=0.9ms p99=23.5ms max=23.5ms\nloop delay p99=13.9ms max=17.2ms\nloop delay p99=18.6ms max=33.3ms"
        },
        {
          "type": "p",
          "text": "The event-loop delay metric is the one to export in production, next to request latency. It is independent of any route: a high p99 loop delay with a normal database means some JavaScript is holding the thread. Now find which JavaScript. `--cpu-prof` writes a `.cpuprofile` file when the process exits; you can open it in Chrome DevTools (Performance or Profiler tab, load profile), or summarise self time per function with a few lines of script."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "Save as profsum.js. Sums self time per function from a .cpuprofile (sample deltas are in microseconds).",
          "source": "const fs = require('node:fs')\nconst file = process.argv[2]\nconst p = JSON.parse(fs.readFileSync(file))\nconst byId = new Map(p.nodes.map((n) => [n.id, n]))\nconst self = new Map()\np.samples.forEach((id, i) => {\n  const { functionName, url } = byId.get(id).callFrame\n  const key = `${functionName || '(anonymous)'} ${url.split('/').pop()}`\n  self.set(key, (self.get(key) || 0) + p.timeDeltas[i] / 1000)\n})\nfor (const [k, ms] of [...self].sort((a, b) => b[1] - a[1]).slice(0, 4)) console.log(`${ms.toFixed(0).padStart(6)} ms  ${k}`)"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Profile the sync server under load, stop it cleanly with SIGINT so the profile is written, and summarise.",
          "source": "mkdir -p prof\nnode --cpu-prof --cpu-prof-dir=prof blocked.js sync > /dev/null & P=$!; sleep 1\nnode loadtest.js http://localhost:3300/hash 2 30 > /dev/null\nkill -INT $P; wait $P\nnode profsum.js prof/*.cpuprofile"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Reference output. Nearly all self time is in pbkdf2Sync; the idle row is the loop waiting. That is the flame-graph conclusion in four lines: the widest bar is the culprit.",
          "source": "  1682 ms  pbkdf2Sync pbkdf2\n   931 ms  (idle) \n    18 ms  readFileUtf8 \n    13 ms  internalModuleReadJSON "
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Debug this: why raising UV_THREADPOOL_SIZE would not have helped",
          "text": "The sync variant never uses the thread pool at all; `pbkdf2Sync` runs on the main thread. A common wrong first reaction to this symptom is to raise `UV_THREADPOOL_SIZE`. Try it: start `UV_THREADPOOL_SIZE=16 node blocked.js sync` and repeat the load. The /health latency does not change, because the blocked thread is the loop itself. The fix is to use the asynchronous API, which moves the work to the pool (and then the pool size does matter, as the earlier pool experiment showed), or to move CPU-heavy work to a worker thread pool or a queue consumer."
        },
        {
          "type": "p",
          "text": "Two more suspects to know by sight in a flame graph: `JSON.parse` and `JSON.stringify` of very large payloads, and regular expressions with catastrophic backtracking (the ReDoS demo in the security section). For production, attach the inspector only over a localhost tunnel, never publicly, because it grants code execution. In containers where you cannot attach, `--cpu-prof` plus a clean shutdown signal gets you the same file."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Cleanup.",
          "source": "rm -f loop-sync.log loop-async.log\nrm -r prof"
        }
      ]
    },
    {
      "id": "lab-3-find-a-memory-leak",
      "title": "Lab 3: Reproduce and fix a listener leak, with numbers",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 3 at a glance",
          "text": "Time: 15 to 25 minutes. Needs: the lab directory, the loadtest.js from Lab 2, Node started with the --expose-gc flag so the script can force a garbage collection before it measures. You will reproduce the leak behind a MaxListenersExceededWarning: a listener added per request to a long-lived emitter, which holds on to each request’s state. You will read the leak in numbers, then fix it by removing the listener when the client disconnects."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Save leak.js. In leak mode it never removes the listener; in fixed mode it removes it on the request’s close event.",
            "Run node --expose-gc leak.js leak. In another terminal read the baseline from /stats, send 5,000 requests with loadtest.js, and read /stats again.",
            "Stop the server and run it in fixed mode. Repeat the same three actions.",
            "Break it on purpose: delete the setMaxListeners line from a copy, run the leak mode again, and read the warning Node prints.",
            "Clean up with the final command block."
          ]
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "Save as leak.js. A shared EventEmitter stands in for a Redis or pub/sub client. Each request subscribes a closure that captures the response and a 20 KB buffer representing per-request state. /stats forces a GC and reports listener count and memory.",
          "source": "const express = require('express')\nconst { EventEmitter } = require('node:events')\nconst mode = process.argv[2] // leak | fixed\nconst bus = new EventEmitter()\nbus.setMaxListeners(0)\nconst app = express()\napp.get('/stream', (req, res) => {\n  res.setHeader('content-type', 'text/event-stream')\n  const payload = Buffer.alloc(20_000) // stands in for per-request state held by the closure\n  const onMessage = (m) => res.write(`data: ${m}${payload.length}\\n\\n`)\n  bus.on('message', onMessage)\n  if (mode === 'fixed') req.on('close', () => bus.off('message', onMessage))\n  res.end()\n})\napp.get('/stats', (_req, res) => {\n  global.gc()\n  const m = process.memoryUsage()\n  res.json({ listeners: bus.listenerCount('message'), heapUsedMiB: +(m.heapUsed / 1048576).toFixed(1), externalMiB: +(m.external / 1048576).toFixed(1) })\n})\napp.listen(3400)"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Leak mode, then fixed mode, same load.",
          "source": "for m in leak fixed; do\n  node --expose-gc leak.js $m & P=$!; sleep 1\n  echo \"== $m\"; curl -s localhost:3400/stats; echo\n  node loadtest.js http://localhost:3400/stream 10 5000 > /dev/null\n  curl -s localhost:3400/stats; echo\n  kill $P; wait $P 2>/dev/null\ndone"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Reference output. Leak mode: 5,000 listeners remain, heapUsed grew from about 6 MiB to about 35 MiB and external (the Buffers) from 2 to 97 MiB, all after a forced GC, so the memory is still reachable. Fixed mode: zero listeners and memory back near baseline (the external figure is the GC lagging for freed buffers). Values are machine-dependent; the direction is not.",
          "source": "== leak\n{\"listeners\":0,\"heapUsedMiB\":5.7,\"externalMiB\":1.9}\n{\"listeners\":5000,\"heapUsedMiB\":34.4,\"externalMiB\":97.3}\n\n== fixed\n{\"listeners\":0,\"heapUsedMiB\":5.7,\"externalMiB\":1.9}\n{\"listeners\":0,\"heapUsedMiB\":6.5,\"externalMiB\":9.2}"
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Break it on purpose: read the warning that setMaxListeners(0) was hiding",
          "text": "The script calls `bus.setMaxListeners(0)`, which disables the warning, the way a tired developer silences it in a pull request. Run `sed '/setMaxListeners/d' leak.js > leak-warn.js` and then `node --expose-gc leak-warn.js leak` with a little load. Node prints a MaxListenersExceededWarning after the eleventh listener. That line is the early alarm, and the fix is never to raise the limit."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Reproduce the warning.",
          "source": "sed '/setMaxListeners/d' leak.js > leak-warn.js\nnode --expose-gc leak-warn.js leak & P=$!; sleep 1\nnode loadtest.js http://localhost:3400/stream 2 30 > /dev/null\nkill $P; wait $P 2>/dev/null"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Reference output (the process id differs).",
          "source": "(node:18076) MaxListenersExceededWarning: Possible EventEmitter memory leak detected. 11 message listeners added to [EventEmitter]. MaxListeners is 10. Use emitter.setMaxListeners() to increase limit\n(Use `node --trace-warnings ...` to show where the warning was created)"
        },
        {
          "type": "p",
          "text": "In a real service you rarely have a clean reproduction; you have a pod that is OOM-killed every few hours. The method is the same as the lab, scaled up. First decide whether it is a leak: watch `process.memoryUsage()` or your dashboard. If `heapUsed` keeps climbing after garbage collections under steady load, it is a JavaScript leak. If rss climbs but `heapUsed` is flat, look at `external` and `arrayBuffers` (Buffers, native addons). Then use the **three-snapshot technique**: attach DevTools with `--inspect` and take a heap snapshot after warm-up, another after a batch of requests, and a third after the same batch again; compare them and sort by count delta. Objects that grow with every batch are the suspects, and the Retainers panel shows what holds them: a listener array, a Map, a closure. Where you cannot attach, start Node with `--heapsnapshot-signal=SIGUSR2` and send the signal. A snapshot pauses the process and needs extra memory, so take it from one instance out of rotation or you may trigger the OOM kill yourself."
        },
        {
          "type": "p",
          "text": "The second classic leak is the unbounded cache: a module-level `Map` keyed by user id grows with the number of distinct ids and serves stale data forever. Bound every cache with a maximum size and a TTL, or use an external cache. Verify any fix the way this lab did: the same load, the same measurement, a flat line, and an alert on memory trend and on listener or cache size gauges instead of waiting for the OOM kill."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Cleanup.",
          "source": "rm -f leak-warn.js"
        }
      ]
    },
    {
      "id": "lab-4-slow-upstreams-and-timeouts",
      "title": "Lab 4: A slow upstream, missing timeouts, and idle connections",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 4 at a glance",
          "text": "Time: 20 to 30 minutes. Needs: Node 20 (global fetch and AbortSignal.timeout) and the lab directory. No Docker. You will simulate a pricing service that suddenly takes 8 seconds, hit an Express endpoint that calls it with and without a deadline, and compare how many requests the service is stuck holding. Then you will measure how long Node keeps an idle keep-alive socket, which is the number you must compare to your load balancer’s idle timeout."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Save upstream.js, quote.js and burst.js.",
            "Start the slow upstream (8-second responses) and the version of quote.js that has no timeout. Fire 100 concurrent requests with burst.js and read the in-flight gauge.",
            "Stop both. Start quote.js in timeout mode, repeat, and compare the tally and the gauge.",
            "Save idle.js and run it with a 1000 ms setting and with the default.",
            "Break it on purpose: think through the retry code at the end and decide what would happen if every layer retried three times.",
            "Clean up with the final command block."
          ]
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "Save as upstream.js. A dependency that answers after DELAY_MS milliseconds.",
          "source": "require('node:http').createServer((req, res) => setTimeout(() => res.end('{\"price\":42}'), Number(process.env.DELAY_MS || 20))).listen(3500)"
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "Save as quote.js. The route calls the upstream with fetch. In timeout mode it passes AbortSignal.timeout(500) and maps a TimeoutError to a 504. A gauge counts upstream calls in flight.",
          "source": "const express = require('express')\nconst useTimeout = process.argv[2] === 'timeout'\nconst app = express()\nlet upstreamInFlight = 0\napp.get('/quote', async (req, res) => {\n  upstreamInFlight++\n  try {\n    const options = {}\n    if (useTimeout) options.signal = AbortSignal.timeout(500)\n    const up = await fetch('http://localhost:3500/', options)\n    res.json(await up.json())\n  } catch (err) {\n    const status = err.name === 'TimeoutError' && 504 || 502\n    res.status(status).json({ error: err.name })\n  } finally {\n    upstreamInFlight--\n  }\n})\napp.get('/stats', (_req, res) => res.json({ upstreamInFlight }))\napp.listen(3600)"
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "Save as burst.js. 100 concurrent client requests with a 3-second client timeout, then the server’s gauge after 1 second.",
          "source": "const n = 100\nconst tally = {}\nconst t0 = Date.now()\nconst done = Promise.all(Array.from({ length: n }, () =>\n  fetch('http://localhost:3600/quote', { signal: AbortSignal.timeout(3000) })\n    .then((r) => { tally[r.status] = (tally[r.status] || 0) + 1 })\n    .catch((e) => { tally[e.name] = (tally[e.name] || 0) + 1 })))\nsetTimeout(async () => {\n  console.log('after 1s, server says', await (await fetch('http://localhost:3600/stats')).json())\n}, 1000)\ndone.then(() => console.log('client tally', tally, `in ${Date.now() - t0} ms`))"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Run both modes against an upstream that takes 8 seconds.",
          "source": "for m in none timeout; do\n  DELAY_MS=8000 node upstream.js & U=$!; node quote.js $m & Q=$!; sleep 1\n  echo \"== quote.js $m, upstream takes 8 s\"; node burst.js\n  sleep 0.3; echo \"after the clients gave up:\"; curl -s localhost:3600/stats; echo\n  kill $U $Q; wait 2>/dev/null\ndone"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Reference output. Without a deadline all 100 client requests time out at the client, and the server still holds 100 upstream calls open after the clients have gone: it is doing work nobody will read, and each call holds a socket and memory. With a 500 ms deadline every request becomes a fast 504 and nothing is left in flight.",
          "source": "== quote.js none, upstream takes 8 s\nafter 1s, server says { upstreamInFlight: 100 }\nclient tally { TimeoutError: 100 } in 3063 ms\nafter the clients gave up:\n{\"upstreamInFlight\":100}\n\n== quote.js timeout, upstream takes 8 s\nclient tally { '504': 100 } in 637 ms\nafter 1s, server says { upstreamInFlight: 0 }\nafter the clients gave up:\n{\"upstreamInFlight\":0}"
        },
        {
          "type": "p",
          "text": "The failure signature to memorise: CPU low, event-loop delay low, in-flight requests and memory climbing together, latency of one upstream rising, no errors in the application log. It looks like nothing in the dashboards you check first. The cure has a few parts. Give every outbound call a deadline derived from the caller’s budget (a load balancer or client that waits 10 seconds leaves you less than 10 seconds, not more). Retry only idempotent calls, with a small cap, exponential backoff and jitter, in exactly one layer, because retries multiply across layers and a recovering upstream gets hit by a synchronised storm. Contain with a circuit breaker and a per-dependency concurrency limit so one slow dependency cannot take every slot. Export per-upstream in-flight, latency histogram and error rate, and alert on in-flight growth and p99, not only on 5xx."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "A retry helper with a deadline per attempt, backoff and jitter (illustrative, not run). Note the single place that retries; callers do not retry again.",
          "source": "async function callWithRetry<T>(fn: (signal: AbortSignal) => Promise<T>, attempts = 3): Promise<T> {\n  for (let i = 1; ; i++) {\n    try {\n      return await fn(AbortSignal.timeout(2000))\n    } catch (err) {\n      if (i >= attempts) throw err\n      const backoff = Math.min(2000, 100 * 2 ** i) * (0.5 + Math.random() / 2)\n      await new Promise((r) => setTimeout(r, backoff))\n    }\n  }\n}"
        },
        {
          "type": "p",
          "text": "Now the idle-connection measurement. The AWS Application Load Balancer documentation gives a default idle timeout of 60 seconds and says the application’s idle timeout should be larger, because if the application closes the connection ungracefully the balancer may send a request on it before it learns it was closed and then answers 502. The script opens a raw keep-alive connection, receives one response, then does nothing and times how long the server takes to close it."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "Save as idle.js. Sends one HTTP/1.1 keep-alive request over a raw socket and measures how long until the server closes the idle connection. Pass a keepAliveTimeout in milliseconds or nothing for the default.",
          "source": "const http = require('node:http')\nconst net = require('node:net')\nconst ka = Number(process.argv[2])\nconst server = http.createServer((_req, res) => res.end('ok'))\nif (ka) server.keepAliveTimeout = ka\nserver.listen(0, () => {\n  const sock = net.connect(server.address().port)\n  sock.write('GET / HTTP/1.1\\r\\nHost: x\\r\\nConnection: keep-alive\\r\\n\\r\\n')\n  let t0\n  sock.on('data', () => { if (!t0) t0 = Date.now() })\n  sock.on('end', () => { console.log(`keepAliveTimeout=${server.keepAliveTimeout}: server closed the idle socket after ${Date.now() - t0} ms`); server.close() })\n})"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Takes about 9 seconds in total.",
          "source": "node idle.js 1000; node idle.js"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Reference output on Node 20.20.2. The server closed the idle socket about one second after the configured keepAliveTimeout in both runs (1000 became about 2000 ms, 5000 became about 6000 ms). The Node documentation does not describe that extra second, so treat the observation as version-specific and leave margin above your balancer’s idle timeout instead of equal to it.",
          "source": "keepAliveTimeout=1000: server closed the idle socket after 2004 ms\nkeepAliveTimeout=5000: server closed the idle socket after 6003 ms"
        },
        {
          "type": "p",
          "text": "This is also why the 502 is hard to reproduce on a laptop: the race window is a few milliseconds around the moment a connection is closed, and it needs network latency between the balancer and the server. Set `keepAliveTimeout` and `headersTimeout` above the balancer’s idle timeout (the earlier section shows the two lines), document why next to them, and compare balancer access logs (a 502 with no target status) with application logs when a customer reports one."
        },
        {
          "type": "callout",
          "tone": "warning",
          "title": "Break it on purpose: stack the retries",
          "text": "Suppose the gateway retries three times, your service retries three times, and the data client retries three times. One failing user request can become 27 calls to the dependency at the moment it is least able to cope. Choose one layer to own retries and make the others fail fast. Check the arithmetic: 3 x 3 x 3 = 27."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Cleanup: stop anything still running and leave the lab directory.",
          "source": "pkill -f upstream.js || true\npkill -f quote.js || true\ncd .. && rm -r node-express-lab"
        }
      ]
    },
    {
      "id": "field-troubleshooting",
      "title": "Field troubleshooting: five incidents and the commands that settle them",
      "blocks": [
        {
          "type": "p",
          "text": "Each scenario below follows the same order: symptom, the first three commands, what each output tells you, root cause, fix, prevention. The outputs are described rather than pasted, because they depend on your environment; in each case you should see something like what is stated."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 1: one pinned core, every endpoint slow",
          "text": "Symptom: p99 jumps to seconds a few times an hour, even for `/health`, and the pod’s CPU graph shows one core at 100 percent. First commands: `kubectl top pod` to confirm CPU is the saturated resource; your event-loop-delay metric (or `monitorEventLoopDelay` logging) to confirm the loop itself is late; and a CPU profile from a staging replica with `node --cpu-prof` or `--inspect` under replayed traffic. What they tell you: high CPU plus high loop delay plus unrelated endpoints slowing together means synchronous work on the main thread. Root cause (typical): `pbkdf2Sync`, a huge `JSON.stringify`, a regex with nested quantifiers, or a big sort inside a handler; the widest bar in the flame graph names it. Fix: use the asynchronous API, move CPU work to a worker pool or queue, bound input sizes. Prevention: export loop-delay p99, alert on it, and load test new endpoints with a second cheap endpoint probed alongside."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 2: restarts every few hours with exit code 137",
          "text": "Symptom: a pod is OOMKilled on a schedule that follows traffic, and the logs include a MaxListenersExceededWarning. First commands: `kubectl describe pod` (last state OOMKilled, exit code 137), the memory graph or `process.memoryUsage()` logs split into heapUsed, external and rss, and a heap snapshot comparison from one instance taken out of rotation. What they tell you: a sawtooth that returns to baseline only on restart plus growing heapUsed means a JavaScript leak; flat heapUsed with growing rss means Buffers or native memory. Root cause (typical): a per-request listener on a shared emitter, an unbounded Map cache, or timers that capture requests. Fix: remove listeners on the close event, bound caches with size and TTL. Prevention: gauges for listener and cache sizes, an alert on memory trend, and never `setMaxListeners(0)` to quiet the warning."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 3: about 0.1 percent of requests return 502 behind a load balancer",
          "text": "Symptom: balancer access logs show 502 with no target status, mostly after quiet periods, while the app logs show no error. First commands: `curl -v` against the public URL, then against the pod directly to bypass the balancer; the balancer’s access log fields for target status and processing time; and `node -p` to print `keepAliveTimeout` and `headersTimeout` from the running code or config. What they tell you: it works directly and fails intermittently through the balancer, and the target never sent a response, which points at a reset connection, not at slow code. Root cause: Node’s default `keepAliveTimeout` of 5 seconds is shorter than the balancer’s 60-second idle timeout (the ALB documentation’s own warning), so Node closes idle sockets the balancer still believes are open. Fix: set `keepAliveTimeout` above the balancer idle timeout and `headersTimeout` above that. Prevention: write both numbers in config with a comment and keep an alert on 502 counts that have no target status."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 4: latency climbs, CPU is flat, no errors",
          "text": "Symptom: p99 rises steadily during an incident in a downstream team, your CPU and memory look healthy, and requests pile up. First commands: the in-flight request gauge (or `ss -tan state established | wc -l` on the host as a rough proxy), per-upstream latency from your metrics, and a `curl -w '%{time_total}'` against the suspected dependency from the pod. What they tell you: in-flight and heap growing together with low CPU and low loop delay means requests are waiting on something, and the upstream timing names it. Root cause: an outbound call with no deadline, so every request waits as long as the upstream does. Fix: `AbortSignal.timeout` on every outbound call, a 504 mapping, a capped retry with jitter in one layer, a circuit breaker and a concurrency limit per dependency. Prevention: alert on in-flight growth, load test with a deliberately slow dependency as Lab 4 does."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 5: the service will not start, or cannot reach its database in Compose",
          "text": "Symptom: `npm run dev` dies with `EADDRINUSE :::3000`, or the container logs `ECONNREFUSED 127.0.0.1:5432`. First commands: `lsof -i :3000` (or `ss -ltnp`), `docker compose ps` plus `docker compose logs db`, and `node -e \"console.log(process.env.DATABASE_URL)\"` inside the container. What they tell you: EADDRINUSE names another process that owns the port; ECONNREFUSED to 127.0.0.1 inside a container means nothing listens in that container, because localhost there is the container itself, not the database. Root cause: a leftover dev server in the first case, a connection string that points at localhost in the second (and sometimes a database that is up but not yet ready). Fix: stop the old process or change the port; use the Compose service name as the host and add a readiness check. Prevention: validate environment variables with a schema at startup, as in the configuration section, so the failure is a clear message at deploy time."
        }
      ]
    }
  ],
  "sources": [
    {
      "title": "Node.js: The Node.js Event Loop, Timers, and process.nextTick()",
      "url": "https://nodejs.org/en/learn/asynchronous-work/event-loop-timers-and-nexttick",
      "note": "Phase list, nextTick starvation warning, setImmediate versus setTimeout ordering inside and outside I/O callbacks. The nextTick-before-promise order was confirmed by running order.js, since the page does not discuss promises."
    },
    {
      "title": "Node.js v20 API: HTTP (server.keepAliveTimeout, headersTimeout, requestTimeout, close)",
      "url": "https://nodejs.org/docs/latest-v20.x/api/http.html",
      "note": "Defaults and semantics of the server timeouts and of close and closeIdleConnections. The page does not describe the extra second observed in the idle-socket measurement; that is a measured observation on Node 20.20.2."
    },
    {
      "title": "libuv documentation: Thread pool work scheduling",
      "url": "https://docs.libuv.org/en/v1.x/threadpool.html",
      "note": "Default of 4 threads, UV_THREADPOOL_SIZE, current maximum, and the list of work that runs on the pool."
    },
    {
      "title": "Node.js: Backpressuring in Streams",
      "url": "https://nodejs.org/en/learn/modules/backpressuring-in-streams",
      "note": "write() returning false, drain, highWaterMark defaults, and pipe versus pipeline error handling."
    },
    {
      "title": "Node.js v20 API: perf_hooks.monitorEventLoopDelay",
      "url": "https://nodejs.org/docs/latest-v20.x/api/perf_hooks.html",
      "note": "Options, nanosecond units and the percentile, max and reset members used in Lab 2."
    },
    {
      "title": "Express: Migrating to Express 5",
      "url": "https://expressjs.com/en/guide/migrating-5.html",
      "note": "Breaking changes checked in the Express 4 versus 5 section: Node 18 minimum, path syntax, req.body, req.query, urlencoded, promise handling, removed signatures."
    },
    {
      "title": "Express: Error handling",
      "url": "https://expressjs.com/en/guide/error-handling.html",
      "note": "next(err), headersSent delegation, default error handler behaviour and promise handling as documented for current Express."
    },
    {
      "title": "Express: Express behind proxies",
      "url": "https://expressjs.com/en/guide/behind-proxies.html",
      "note": "Meaning of the trust proxy values, how req.ip and req.ips are derived, and the warning about true."
    },
    {
      "title": "Kubernetes: Pod lifecycle, termination of Pods",
      "url": "https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/#pod-termination",
      "note": "SIGTERM then SIGKILL after the grace period, the 30 second default, and endpoint removal on a failed readiness probe."
    },
    {
      "title": "AWS: Edit attributes for your Application Load Balancer (connection idle timeout)",
      "url": "https://docs.aws.amazon.com/elasticloadbalancing/latest/application/edit-load-balancer-attributes.html",
      "note": "Default idle timeout of 60 seconds and the recommendation that the application idle timeout be larger, to avoid 502 responses."
    },
    {
      "title": "Provenance of the lab output",
      "note": "All reference outputs come from the scripts in this guide run on macOS with Node v20.20.2, Express 4.22.3 (and 5.3.0 for the migration checks), supertest 7.3.2, 8 CPU cores. Timings are machine-dependent. Code marked illustrative was not run: the TypeScript declaration merging, the layered controller example, helmet and rate-limit setup, the retry helper and the Express route shape for streaming."
    }
  ]
}
