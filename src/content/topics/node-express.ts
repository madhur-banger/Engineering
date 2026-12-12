import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'node-express',
  number: 34,
  title: 'Node.js & Express',
  tier: 'Tier 7 · Language & framework fundamentals',
  emoji: '🟢',
  blurb: 'Middleware, error handling, streams, the event loop, and production bugs.',
  chains: [
    // ───────────────────────── 1. Event loop ─────────────────────────
    {
      id: 'nx-event-loop',
      title: 'Event loop phases, nextTick, microtasks and setImmediate',
      level: 'core',
      setup:
        'A screening round for a Node backend role. The interviewer starts with the runtime itself, because every production bug later in the interview traces back to how the event loop schedules work.',
      steps: [
        {
          id: 'nx-event-loop-1',
          kind: 'open',
          interviewer:
            'Explain the Node event loop to me like I am a new hire. What are the phases, and where do process.nextTick, promise callbacks and setImmediate fit in?',
          modelAnswer:
            "Node runs your JavaScript on one thread, and libuv drives a loop around it. Each turn of the loop goes through phases: **timers** (setTimeout and setInterval callbacks that are due), **pending callbacks**, **poll** (wait for and run I/O callbacks), **check** (setImmediate callbacks), and **close callbacks**.\n\nBetween every callback, Node drains two queues before moving on. First the **process.nextTick queue**, then the **promise microtask queue**. That means nextTick always beats a resolved promise in CommonJS code, and both run before the loop continues to the next phase or timer.\n\nSo the rough priority is: current synchronous code, then nextTick, then promise microtasks, then the next loop phase. setImmediate means run in the check phase right after poll, so inside an I/O callback it always fires before a 0ms timer.\n\nThe practical consequence is that a loop that recursively schedules nextTick or microtasks starves I/O, because the queues must be empty before the loop advances. And any long synchronous function blocks every other request, which is why I treat CPU work on the main thread as a bug by default.",
          keyPoints: [
            'Names the phases: timers, poll, check (setImmediate), close',
            'nextTick queue drains before promise microtasks, both between callbacks',
            'setImmediate runs in the check phase after poll',
            'Recursive nextTick or microtasks can starve I/O',
            'Single JS thread: synchronous work blocks everything',
          ],
        },
        {
          id: 'nx-event-loop-2',
          kind: 'mcq',
          bridge: 'Good. Let me check that you can predict the order rather than just recite it. Assume this is a plain CommonJS script.',
          interviewer: 'What does this script print, in order?',
          code: {
            lang: 'typescript',
            source: `console.log('start')
setTimeout(() => console.log('timeout'), 0)
Promise.resolve().then(() => console.log('promise'))
process.nextTick(() => console.log('tick'))
console.log('end')`,
          },
          options: [
            {
              text: 'start, end, promise, tick, timeout',
              why: 'The classic wrong guess. The nextTick queue is drained before the promise microtask queue in CommonJS, so tick comes before promise.',
            },
            {
              text: 'start, end, tick, promise, timeout',
              why: 'Correct. Synchronous logs run first, then the nextTick queue, then promise microtasks, and only then the loop reaches the timers phase.',
            },
            {
              text: 'start, tick, promise, end, timeout',
              why: 'nextTick and promise callbacks never interrupt running synchronous code. They run after the current script finishes, so end is logged before them.',
            },
            {
              text: 'start, timeout, end, tick, promise',
              why: 'A 0ms timer is still a macrotask. It cannot run before the rest of the script or before the microtask queues are drained.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'nx-event-loop-3',
          kind: 'mcq',
          bridge: 'Right. Now the one that interviewers love because the top-level version is non-deterministic, but this version is not.',
          interviewer: 'Inside an I/O callback, which log comes first?',
          code: {
            lang: 'typescript',
            source: `const fs = require('node:fs')
fs.readFile(__filename, () => {
  setTimeout(() => console.log('timeout'), 0)
  setImmediate(() => console.log('immediate'))
})`,
          },
          options: [
            {
              text: 'timeout, then immediate',
              why: 'This is the order people expect from the 0ms delay, but the loop is currently in the poll phase and the next phase is check, not timers.',
            },
            {
              text: 'immediate, then timeout',
              why: 'Correct. After the poll phase the loop proceeds to the check phase where setImmediate runs, and only wraps around to timers on the next iteration.',
            },
            {
              text: 'It depends on machine load, like at the top level of a script',
              why: 'That is true for the main module, where loop startup time races the 1ms minimum timer. Inside an I/O callback the order is fixed.',
            },
            {
              text: 'Only immediate runs; the timer is dropped',
              why: 'Timers are never dropped. The timeout callback runs on the following loop iteration.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'nx-event-loop-4',
          kind: 'code-bug',
          bridge: 'Exactly. Last one on this: a teammate used nextTick to be nice to the event loop. Find the problem.',
          interviewer: 'This drains a large in-memory queue and the team thought it would stay responsive. Which line breaks that promise?',
          code: {
            lang: 'typescript',
            source: `function drain(queue: Job[]): void {
  if (queue.length === 0) return
  handle(queue.shift()!)
  process.nextTick(() => drain(queue))
}`,
          },
          bugLines: [4],
          explanation:
            'nextTick callbacks run before the loop moves on, so this recursion keeps the nextTick queue non-empty until the whole queue is drained. Timers, I/O callbacks and incoming requests never get a turn. setImmediate yields to the loop between jobs because it runs in the check phase of the next iteration.',
          fixedSource: `function drain(queue: Job[]): void {
  if (queue.length === 0) return
  handle(queue.shift()!)
  setImmediate(() => drain(queue))
}`,
        },
      ],
      takeaway:
        'Sync code, then nextTick, then promise microtasks, then loop phases. Use setImmediate to yield; never recurse on nextTick.',
    },

    // ───────────────────────── 2. Threads and scaling ─────────────────────────
    {
      id: 'nx-threads-scaling',
      title: 'libuv thread pool, worker_threads and cluster',
      level: 'core',
      setup:
        'The interviewer is probing whether you understand what is actually single-threaded in Node, and which tool you reach for when one core is not enough.',
      steps: [
        {
          id: 'nx-threads-scaling-1',
          kind: 'open',
          interviewer:
            'People say Node is single-threaded, yet it reads files and hashes passwords concurrently. What is V8 doing, what is libuv doing, and where does the thread pool come in?',
          modelAnswer:
            "V8 is the JavaScript engine: it compiles and runs my code, and that part is one thread, with one call stack. libuv is the C library underneath that provides the event loop and the platform abstraction for I/O.\n\nFor network sockets libuv uses the operating system's readiness mechanism, epoll on Linux or kqueue on macOS, so thousands of connections need no extra threads. For things the OS cannot do asynchronously, libuv hands the work to a **thread pool**, which has 4 threads by default and is tuned with `UV_THREADPOOL_SIZE`. That pool serves most `fs` calls, `dns.lookup`, and CPU-heavy built-ins like `crypto.pbkdf2`, `crypto.scrypt` and `zlib`.\n\nThe gotcha is that this pool is shared. If I fire off many slow pbkdf2 calls, they queue behind each other and also delay `fs` reads and DNS lookups, so unrelated requests get slow. The pool size is a tuning knob, but it does nothing for my own JavaScript, which still blocks the main thread.\n\nSo: sockets are event-driven, a few built-ins use the pool, and my own CPU work needs worker threads.",
          keyPoints: [
            'V8 runs JS on one thread; libuv provides the loop and I/O',
            'Sockets use epoll/kqueue, not threads',
            'Thread pool default 4, set via UV_THREADPOOL_SIZE',
            'Pool serves fs, dns.lookup, crypto and zlib; it is shared and can queue',
            'Pool size does not help your own JavaScript CPU work',
          ],
          code: {
            lang: 'bash',
            caption: 'Raising the pool size is a process-level setting, set before startup.',
            source: `UV_THREADPOOL_SIZE=8 node server.js`,
          },
        },
        {
          id: 'nx-threads-scaling-2',
          kind: 'mcq',
          bridge: 'Good. Now a quick discriminator.',
          interviewer: 'Which of these does NOT use the libuv thread pool by default?',
          options: [
            {
              text: 'fs.readFile on a large file',
              why: 'File system operations are the textbook thread pool users, because most platforms lack truly async file I/O.',
            },
            {
              text: 'crypto.pbkdf2 with a callback',
              why: 'The asynchronous crypto key-derivation functions run on the pool so they do not block the loop. The Sync variants block the main thread instead.',
            },
            {
              text: 'dns.lookup for a hostname',
              why: 'dns.lookup calls getaddrinfo, which is blocking, so libuv runs it on the pool. dns.resolve uses the network and does not.',
            },
            {
              text: 'Reading bytes from an incoming TCP socket in an HTTP server',
              why: 'Correct. Socket I/O is handled by the OS readiness notifications (epoll, kqueue, IOCP), so no pool thread is occupied while waiting.',
            },
          ],
          answerIndex: 3,
        },
        {
          id: 'nx-threads-scaling-3',
          kind: 'open',
          bridge: 'Right. So the pool is not the answer for my own code. Here is a real scenario.',
          interviewer:
            'Your API has an endpoint that does about 300ms of CPU work per request, and a single instance saturates one core. Compare worker_threads, cluster and child_process, and tell me what you would pick.',
          modelAnswer:
            "I would first ask whether the CPU work belongs in the request path at all. If it can be a queue job, I would move it to a separate worker process or service and keep the API thin.\n\nIf it must be inline, the three options differ in what they share. **worker_threads** run extra V8 isolates in the same process. They can transfer or share memory, startup is cheap, and they are the right tool for CPU-bound work like image resizing or parsing. I would use a pool such as piscina rather than spawn a worker per request.\n\n**cluster** forks whole processes that share a listening port, so it scales *request handling* across cores. It does not help one slow request, but it does stop one blocked process from taking all traffic down. Today I would usually get the same effect by running one container per core and letting the orchestrator and load balancer do it.\n\n**child_process** is for running another program, a binary or a script, with isolation and no shared memory.\n\nMy recommendation: worker pool for the CPU hotspot, plus horizontal scaling of the stateless API. I would measure event loop delay and p99 before and after, not just throughput.",
          keyPoints: [
            'Considers moving the work out of the request path',
            'worker_threads: same process, separate isolates, good for CPU-bound work, use a pool',
            'cluster: multiple processes sharing a port, scales request handling not single slow requests',
            'child_process: run external programs with isolation',
            'Mentions measuring event loop delay and p99',
          ],
          code: {
            lang: 'typescript',
            caption: 'One-off worker for illustration; a real service would pool workers.',
            source: `import { Worker } from 'node:worker_threads'

export function runJob(n: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./job-worker.js', import.meta.url), { workerData: n })
    worker.once('message', resolve)
    worker.once('error', reject)
  })
}`,
          },
        },
        {
          id: 'nx-threads-scaling-4',
          kind: 'code-fill',
          bridge: 'Fine. If you did choose cluster, how would the primary look?',
          interviewer: 'Complete the cluster bootstrap so each core runs a worker and a crashed worker is replaced.',
          lang: 'typescript',
          template: `import cluster from 'node:cluster'
import { availableParallelism } from 'node:os'

if (cluster.___) {
  for (let i = 0; i < availableParallelism(); i++) cluster.fork()
  cluster.on('exit', () => cluster.___())
} else {
  startServer()
}`,
          blanks: [['isPrimary', 'isMaster'], ['fork']],
          explanation:
            'cluster.isPrimary is true in the parent process (isMaster is the older deprecated alias). The primary forks one worker per core and forks a replacement on exit. Workers all share the server port, with connections distributed by the primary. This gives crash isolation and multi-core request handling, but not shared in-memory state, so sessions and caches must live outside the process.',
        },
      ],
      takeaway:
        'Sockets are event-driven, a small shared pool serves fs and crypto, and your own CPU work needs worker threads or more processes.',
    },

    // ───────────────────────── 3. Modules and npm ─────────────────────────
    {
      id: 'nx-modules-npm',
      title: 'ESM vs CommonJS, package.json and semver',
      level: 'warmup',
      setup: 'An onboarding-style round. The interviewer wants to see that you can read a package.json and have survived at least one module system error.',
      steps: [
        {
          id: 'nx-modules-npm-1',
          kind: 'open',
          interviewer:
            'What is the difference between CommonJS and ES modules in Node, and how does Node decide which one a file is?',
          modelAnswer:
            "CommonJS is the original system: `require()` is a synchronous function call, `module.exports` is the export, and you get `__dirname` and `__filename` for free. ES modules use `import` and `export`, which are static syntax, loading is asynchronous, and top-level `await` works.\n\nNode picks per file. A `.mjs` file is ESM, a `.cjs` file is CommonJS, and for plain `.js` it looks at the nearest `package.json`: `\"type\": \"module\"` means ESM, and the default without it is CommonJS.\n\nDifferences that bite in practice: in ESM there is no `__dirname`, you derive it from `import.meta.url`; relative imports need the full file extension; and `require()` of an ES module only works on newer lines (Node 22.12 and 20.19 onward, and only for modules without top-level await), so check your minimum Node version before depending on it, while importing CommonJS from ESM always works and gives you `module.exports` as the default export.\n\nThe `exports` field in package.json is how libraries declare their public entry points and can ship different files for `import` and `require`. It also blocks deep imports that are not listed, which is a feature, not a bug. For new services I default to ESM with `type: module`, and I keep TypeScript's `module` setting consistent with it.",
          keyPoints: [
            'require is synchronous, import is static and async, top-level await in ESM',
            'File type comes from .mjs/.cjs or package.json "type"',
            'No __dirname in ESM; use import.meta.url',
            'ESM relative imports need file extensions',
            'package.json exports defines entry points and blocks deep imports',
          ],
          code: {
            lang: 'text',
            caption: 'package.json fragment: type and conditional exports.',
            source: `{
  "type": "module",
  "exports": {
    ".": {
      "import": "./dist/index.js",
      "require": "./dist/index.cjs"
    }
  }
}`,
          },
        },
        {
          id: 'nx-modules-npm-2',
          kind: 'mcq',
          bridge: 'Good. Now versions, because it determines what actually lands in production.',
          interviewer: 'Your package.json says "left-pad-ish": "^0.2.3". Which version can npm install under that range?',
          options: [
            {
              text: '0.3.0',
              why: 'For 0.x versions the caret locks the minor number, because a 0.x minor bump is allowed to break. ^0.2.3 means at least 0.2.3 and below 0.3.0.',
            },
            {
              text: '0.2.9',
              why: 'Correct. ^0.2.3 is the range >=0.2.3 <0.3.0, so patch releases are allowed.',
            },
            {
              text: '1.0.0',
              why: 'That would be a major bump. Even for a normal ^1.2.3 range, majors are excluded.',
            },
            {
              text: '0.1.9',
              why: 'It is lower than the minimum 0.2.3, so it is outside the range.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'nx-modules-npm-3',
          kind: 'code-bug',
          bridge: 'Right. You said you default to ESM. Here is the first error everyone hits after switching.',
          interviewer: 'The project has "type": "module". The server crashes on startup with a ReferenceError. Which line?',
          code: {
            lang: 'typescript',
            source: `import path from 'node:path'
import { readFileSync } from 'node:fs'

const file = path.join(__dirname, 'schema.sql')
export const schema = readFileSync(file, 'utf8')`,
          },
          bugLines: [4],
          explanation:
            '__dirname does not exist in ES modules: Node throws "ReferenceError: __dirname is not defined in ES module scope". Derive the path from import.meta.url using fileURLToPath (newer Node versions also expose import.meta.dirname, but check your LTS version before relying on it).',
          fixedSource: `import path from 'node:path'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const file = path.join(path.dirname(fileURLToPath(import.meta.url)), 'schema.sql')
export const schema = readFileSync(file, 'utf8')`,
        },
        {
          id: 'nx-modules-npm-4',
          kind: 'open',
          bridge: 'Good. Last one, and it is about reproducibility.',
          interviewer:
            'A build passed locally but CI installed a different minor version of a dependency and the tests broke. How do lockfiles and npm scripts prevent that, and what do you run in CI?',
          modelAnswer:
            "The range in package.json says what is allowed, but the **lockfile** records exactly what was installed, including transitive dependencies and integrity hashes. If the lockfile is committed and respected, local, CI and production all resolve the same tree.\n\nIn CI I run `npm ci`, not `npm install`. `npm ci` deletes node_modules, installs strictly from the lockfile, and fails if package.json and the lockfile disagree. `npm install` can quietly rewrite the lockfile, which is exactly how drift sneaks in.\n\nThe things I check when something differs: is the lockfile committed, did someone use a different package manager, and is the Node version pinned through `engines` or `.nvmrc` and the CI image. A different Node version can change behaviour as much as a dependency.\n\nFor scripts, I keep the standard set in package.json: `build`, `test`, `lint`, `start`, so CI and humans run the same commands. In production images I install with `npm ci --omit=dev`. I also run `npm audit` and an update bot, so upgrades are deliberate pull requests with a diff of the lockfile, not accidental.",
          keyPoints: [
            'Lockfile pins the full resolved tree with integrity hashes',
            'npm ci installs strictly from lockfile and fails on mismatch',
            'npm install may rewrite the lockfile',
            'Pin the Node version too (engines, .nvmrc, CI image)',
            'Standard scripts and reviewed dependency upgrades',
          ],
          code: {
            lang: 'bash',
            source: `npm ci
npm run build
npm test
npm ci --omit=dev`,
          },
        },
      ],
      takeaway: 'Node picks ESM or CJS from the file extension and package.json type; commit the lockfile and use npm ci in CI.',
    },

    // ───────────────────────── 4. Streams and Buffers ─────────────────────────
    {
      id: 'nx-streams-buffers',
      title: 'Streams, backpressure and Buffers',
      level: 'deep',
      setup: 'The interviewer is moving from the runtime into core APIs, with a focus on memory behaviour when files and responses get large.',
      steps: [
        {
          id: 'nx-streams-buffers-1',
          kind: 'open',
          interviewer:
            'You need to serve a 2 GB CSV export from an Express route. How do you do it without exhausting memory, and what is backpressure?',
          modelAnswer:
            "I stream it. Instead of loading the file into memory, I create a read stream and pipe it into the response, so only a small buffer of chunks is in memory at once.\n\n**Backpressure** is the mechanism that stops a fast producer from overwhelming a slow consumer. A writable stream has an internal buffer with a `highWaterMark`. When `write()` returns `false`, the buffer is full, and the producer should pause until the stream emits `drain`. If the client is on a slow connection and I ignore that signal, the unsent data piles up in my process memory.\n\nI do not hand-roll that. `stream.pipeline`, in its promise form from `node:stream/promises`, wires up backpressure, and it also destroys all the streams and rejects if any of them errors. That matters because plain `.pipe()` does not clean up on error, which leaks file descriptors.\n\nTwo practical details: if the client disconnects, the pipeline rejects with a premature close error that I should log at a low level and not treat as a server fault. And once I have sent headers, I cannot turn a failure into a clean 500, so I want to validate everything I can before streaming the first byte.",
          keyPoints: [
            'Stream the file instead of buffering it fully',
            'write() returning false means pause until drain',
            'Use pipeline, which handles backpressure and cleanup',
            'Plain pipe() does not destroy streams on error',
            'Client aborts and headers-already-sent limits on error responses',
          ],
          code: {
            lang: 'typescript',
            source: `import { createReadStream } from 'node:fs'
import { pipeline } from 'node:stream/promises'

app.get('/export.csv', async (req, res, next) => {
  try {
    res.type('text/csv')
    await pipeline(createReadStream('/data/export.csv'), res)
  } catch (err) {
    next(err)
  }
})`,
          },
        },
        {
          id: 'nx-streams-buffers-2',
          kind: 'code-bug',
          bridge: 'Good. Here is the version a teammate wrote before you joined.',
          interviewer: 'It works in dev with a 5 MB file, and the container is OOM-killed in production under a few parallel downloads. Which line?',
          code: {
            lang: 'typescript',
            source: `app.get('/download', async (req, res) => {
  const data = await fs.promises.readFile('/data/huge.bin')
  res.send(data)
})`,
          },
          bugLines: [2],
          explanation:
            'readFile loads the entire file into one Buffer before sending, so memory use is file size times concurrent downloads. Streaming with createReadStream and pipeline keeps memory flat. fs promises are fine for small files, but they are the wrong tool for large payloads.',
          fixedSource: `app.get('/download', async (req, res, next) => {
  try {
    await pipeline(fs.createReadStream('/data/huge.bin'), res)
  } catch (err) {
    next(err)
  }
})`,
        },
        {
          id: 'nx-streams-buffers-3',
          kind: 'mcq',
          bridge: 'Right. Now the manual version, because interviewers like to see that you know what pipeline is doing.',
          interviewer: 'What is the purpose of the if line in this loop?',
          code: {
            lang: 'typescript',
            source: `import { once } from 'node:events'

for (const row of rows) {
  const ok = out.write(row)
  if (!ok) await once(out, 'drain')
}
out.end()`,
          },
          options: [
            {
              text: 'It retries the write because the previous one failed and the data was lost',
              why: 'A false return does not mean the data was dropped. The chunk was accepted and queued, the false only signals the buffer is above the high-water mark.',
            },
            {
              text: 'It pauses the producer until the writable has flushed its buffer, which applies backpressure',
              why: 'Correct. write() returning false means the internal buffer exceeded highWaterMark, so the loop waits for drain before producing more.',
            },
            {
              text: 'It checks for errors on the stream and aborts the loop',
              why: 'Errors surface through the error event or a rejected promise. The return value of write is about buffering, not failure.',
            },
            {
              text: 'It flushes the data to disk so it survives a crash',
              why: 'Stream drain has nothing to do with fsync or durability. It only means the buffered data has been handed on to the underlying resource.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'nx-streams-buffers-4',
          kind: 'code-fill',
          bridge: 'Good. Finally, Buffers, which come up when you handle uploads and tokens.',
          interviewer: 'Create a Buffer from a string and print its base64 form, using the modern API.',
          lang: 'typescript',
          template: `const buf = Buffer.___('hello')
console.log(buf.___('base64'))`,
          blanks: [['from'], ['toString']],
          explanation:
            'Buffer.from creates a Buffer from a string, array or another buffer, and toString with an encoding such as base64, hex or utf8 decodes it. The old new Buffer(...) constructor is deprecated because it was unsafe. Buffer.alloc zero-fills, while Buffer.allocUnsafe does not and can expose old memory if you fail to overwrite it. Remember that a string length counts characters, but a Buffer length counts bytes.',
        },
      ],
      takeaway: 'Stream large payloads with pipeline; respect write() returning false; never readFile what you can pipe.',
    },

    // ───────────────────────── 5. Emitter, signals, shutdown ─────────────────────────
    {
      id: 'nx-emitter-shutdown',
      title: 'EventEmitter, signals and graceful shutdown',
      level: 'core',
      setup: 'The interviewer is moving to process lifecycle: how a Node service behaves when the orchestrator rolls out a new version.',
      steps: [
        {
          id: 'nx-emitter-shutdown-1',
          kind: 'mcq',
          interviewer: 'What does this print?',
          code: {
            lang: 'typescript',
            source: `const { EventEmitter } = require('node:events')
const e = new EventEmitter()
e.on('x', () => console.log('a'))
e.once('x', () => console.log('b'))
e.emit('x')
e.emit('x')
console.log(e.listenerCount('x'))`,
          },
          options: [
            {
              text: 'a, b, a, b, 2',
              why: 'once removes its listener after the first call, so b is not printed twice and the final count is not 2.',
            },
            {
              text: 'a, b, a, 1',
              why: 'Correct. Listeners run synchronously in registration order. The once listener is removed after the first emit, leaving only the on listener.',
            },
            {
              text: 'a, b, b, a, 1',
              why: 'Emit is synchronous and calls each listener once per emit, in registration order, so b never runs a second time.',
            },
            {
              text: 'a, b, a, 2',
              why: 'The printed sequence is right but the count is wrong: once registers a listener that is removed after its first invocation.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'nx-emitter-shutdown-2',
          kind: 'open',
          bridge: 'Good, emit is synchronous. Now there is one event name that behaves specially.',
          interviewer:
            'What happens when something emits "error" on an EventEmitter that has no error listener, and why does that matter for streams and sockets?',
          modelAnswer:
            "The `error` event is special. If it is emitted and nobody is listening, Node does not ignore it. It throws the error. If the emission happens inside an event callback or a socket handler, there is no surrounding try/catch, so it becomes an **uncaught exception** and the process exits.\n\nThat matters because streams, sockets, HTTP clients, child processes and database clients are all EventEmitters. A forgotten error handler on a file stream or an outgoing request can take down a whole server when the disk fails or the peer resets the connection.\n\nSo my habit is: every long-lived emitter I create gets an `error` listener that logs and either recovers or tears down. I prefer `stream.pipeline` and promise-based APIs because they route errors into a rejection I can catch, and for one-off waits I use `events.once`, which rejects if `error` fires first.\n\nIt also ties to a related problem: `MaxListenersExceededWarning`. If I add listeners per request on a shared emitter and never remove them, that is a leak, not a limit to raise.",
          keyPoints: [
            'Unhandled "error" events throw',
            'Often becomes an uncaught exception and crashes the process',
            'Streams, sockets, clients and child processes are emitters',
            'Always attach error listeners or use pipeline and promise APIs',
            'MaxListeners warning usually signals a leak',
          ],
          code: {
            lang: 'typescript',
            source: `const stream = createReadStream('/data/in.csv')
stream.on('error', (err) => logger.error({ err }, 'read failed'))`,
          },
        },
        {
          id: 'nx-emitter-shutdown-3',
          kind: 'open',
          bridge: 'Good. Now the production use of signals.',
          interviewer:
            'Kubernetes sends SIGTERM during a rollout. What does your Node service do between that signal and exiting, and does it need PM2 inside the container?',
          modelAnswer:
            "On SIGTERM I want to stop taking new work, finish in-flight requests, release resources, and exit before the platform sends SIGKILL, which is usually after a grace period of about 30 seconds.\n\nConcretely: flip a flag so the **readiness** endpoint returns 503, which gets me out of the load balancer rotation. Call `server.close()`, which stops accepting new connections and lets active requests complete, and call `closeIdleConnections()` so idle keep-alive sockets do not hold the process open. Then close the database pool and queue consumers, and exit with code 0. I also set a **hard deadline** timer, unref'd, that exits non-zero if shutdown stalls.\n\nOn PM2: in a container I do not need it. The orchestrator already restarts crashed containers, scales replicas and collects logs. PM2 adds a second supervisor and can hide crashes. I use it on a plain VM, but in Kubernetes I run one `node` process per container.\n\nOne trap: start the app with `CMD [\"node\", \"server.js\"]`. A shell-form `CMD` or a wrapper such as `sh -c` can leave Node unsignalled, so the shutdown handler never runs and the pod gets SIGKILLed after the grace period. I also add a short `preStop` sleep or delay, because endpoint removal and SIGTERM race, and a few requests can still arrive after the signal.\n\nI also separate **liveness** (is the process stuck) from **readiness** (should it receive traffic).",
          keyPoints: [
            'Readiness fails first so traffic drains',
            'server.close plus closing idle keep-alive connections',
            'Close DB pool and consumers, then exit 0',
            'Hard deadline timer to avoid SIGKILL surprises',
            'No PM2 in containers; run node directly so signals arrive; liveness vs readiness',
          ],
          code: {
            lang: 'typescript',
            source: `let shuttingDown = false
app.get('/readyz', (_req, res) => res.status(shuttingDown ? 503 : 200).end())

process.on('SIGTERM', () => {
  shuttingDown = true
  setTimeout(() => process.exit(1), 10_000).unref()
  server.close(async () => {
    await pool.end()
    process.exit(0)
  })
  server.closeIdleConnections()
})`,
          },
        },
        {
          id: 'nx-emitter-shutdown-4',
          kind: 'code-fill',
          bridge: 'Good. One more core API: running another program safely.',
          interviewer: 'Run git rev-parse HEAD from Node without going through a shell, so user input could never be interpreted as shell syntax.',
          lang: 'typescript',
          template: `import { ___ } from 'node:child_process'
import { promisify } from 'node:util'

const run = promisify(___)
const { stdout } = await run('git', ['rev-parse', 'HEAD'])`,
          blanks: [['execFile'], ['execFile']],
          explanation:
            'execFile takes the program and an argument array and does not spawn a shell, so arguments are never parsed as shell syntax. exec passes a single string to a shell, which is where command injection comes from when any part is user-controlled. spawn is the streaming variant for long-running or large-output processes.',
        },
      ],
      takeaway: 'Attach error listeners, fail readiness first on SIGTERM, drain, then exit; run node directly as PID 1 in containers.',
    },

    // ───────────────────────── 6. Express basics ─────────────────────────
    {
      id: 'nx-express-basics',
      title: 'Express routing, middleware order and routers',
      level: 'warmup',
      setup: 'A first-round Express screen. The interviewer wants the mental model of the request pipeline before any debugging starts.',
      steps: [
        {
          id: 'nx-express-basics-1',
          kind: 'open',
          interviewer:
            'Explain how a request travels through an Express app. What is middleware, what does next() do, and why does the order of app.use calls matter?',
          modelAnswer:
            "An Express app is an ordered list of handlers. Each request is matched against that list from top to bottom. A **middleware** is just a function `(req, res, next)`. It can read or change `req` and `res`, end the response, or call `next()` to pass control to the next matching handler.\n\nThat is why order matters. A body parser must be registered before the routes that read `req.body`. An auth middleware only protects routes registered after it. CORS and security headers should come early so every response, including errors, carries them. And the 404 handler goes after all routes, with the error handler last of all.\n\nThree rules I keep in mind. If a middleware neither ends the response nor calls `next()`, the request hangs. If it calls `next(err)`, Express skips straight to the error-handling middleware, which is the one with four parameters. And `app.use(path, ...)` matches by prefix, while `app.get(path, ...)` matches the exact route and method.\n\nI split large apps into `express.Router()` instances per feature and mount them with `app.use('/orders', ordersRouter)`, so each router can have its own middleware.",
          keyPoints: [
            'Ordered pipeline matched top to bottom',
            'Middleware is (req, res, next); either end the response or call next',
            'Parsers, CORS, auth must come before the routes they affect',
            'next(err) jumps to the 4-argument error handler',
            'Routers mounted by prefix keep features separate',
          ],
          code: {
            lang: 'typescript',
            source: `app.use(helmet())
app.use(cors({ origin: allowedOrigins }))
app.use(express.json({ limit: '100kb' }))
app.use('/orders', requireAuth, ordersRouter)
app.use((_req, res) => res.status(404).json({ error: 'not found' }))
app.use(errorHandler)`,
          },
        },
        {
          id: 'nx-express-basics-2',
          kind: 'mcq',
          bridge: 'Good. Let me test the order rule with a trace.',
          interviewer: 'A client sends GET /ping. What gets logged, in order?',
          code: {
            lang: 'typescript',
            source: `app.use((req, res, next) => { console.log('A'); next() })
app.get('/ping', (req, res, next) => { console.log('B'); next() })
app.use((req, res, next) => { console.log('C'); next() })
app.get('/ping', (req, res) => { console.log('D'); res.send('pong') })`,
          },
          options: [
            {
              text: 'A, B, D',
              why: 'This skips the middle app.use. Middleware registered with app.use matches every path, and it sits between the two routes, so it runs when B calls next.',
            },
            {
              text: 'A, B, C, D',
              why: 'Correct. Each handler matches GET /ping and calls next, so they run in registration order. D ends the response with pong.',
            },
            {
              text: 'A, D',
              why: 'B calls next, which moves to the next matching handler in the list. Express does not jump to the last matching route.',
            },
            {
              text: 'B, D, A, C',
              why: 'Handlers are not sorted by type. Express walks the stack in the order they were registered, so A runs first.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'nx-express-basics-3',
          kind: 'oneword',
          bridge: 'Right. A quick vocabulary check on the request object.',
          interviewer: 'For a route defined as /users/:id, which property of req holds the id value?',
          accepted: ['req.params', 'params'],
          explanation:
            'Route parameters land in req.params, as strings. req.query holds the parsed query string (?page=2), and req.body holds the parsed body once a parser middleware has run. Remember that every param is a string, so convert and validate before using it as a number.',
        },
        {
          id: 'nx-express-basics-4',
          kind: 'code-fill',
          bridge: 'Good. Now organize it with routers and serve some static assets.',
          interviewer: 'Create a router for users and mount it under /users.',
          lang: 'typescript',
          template: `const router = express.___()
router.get('/:id', getUser)
app.___('/users', router)`,
          blanks: [['Router'], ['use']],
          explanation:
            'express.Router() creates a mini app with its own routes and middleware, and app.use mounts it under a path prefix, so GET /users/42 reaches router.get("/:id"). express.static is mounted the same way, for example app.use("/assets", express.static("public")), and it should sit before routes that would otherwise answer the same paths.',
        },
      ],
      takeaway: 'Express is an ordered pipeline: parse and protect first, routes next, 404 and error handler last.',
    },

    // ───────────────────────── 7. Debug: headers sent / hangs ─────────────────────────
    {
      id: 'nx-debug-headers-hang',
      title: 'Debug: "Cannot set headers after they are sent" and requests that hang',
      level: 'core',
      setup:
        'A ticket arrives: some requests to the users service log an error, and some orders requests never complete. The interviewer hands you the evidence one piece at a time.',
      steps: [
        {
          id: 'nx-debug-headers-hang-1',
          kind: 'mcq',
          interviewer:
            'The logs show the error below, and users still get a normal 404 response. What does it tell you, and what is your first move?',
          code: {
            lang: 'text',
            source: `Error [ERR_HTTP_HEADERS_SENT]: Cannot set headers after they are sent to the client
    at ServerResponse.setHeader (node:_http_outgoing:699:11)
    at ServerResponse.json (/app/node_modules/express/lib/response.js:278:15)
    at /app/src/routes/users.js:14:9`,
          },
          options: [
            {
              text: 'The client closed the connection early, so check the load balancer timeout',
              why: 'An aborted client produces different errors such as premature close or ECONNRESET. This error is thrown by the server code itself when it tries to write headers a second time.',
            },
            {
              text: 'Some code path already sent a response and the handler tried to respond again, so open the frame at users.js:14 and look for a path that responds twice',
              why: 'Correct. The stack points at the second send. The user still saw a clean response because the first one was already on the wire.',
            },
            {
              text: 'The response headers exceed the limit, so raise --max-http-header-size',
              why: 'That flag affects incoming header size limits and gives a different error. This error is about state: headers were already flushed.',
            },
            {
              text: 'CORS is misconfigured, so add the cors middleware',
              why: 'Missing CORS headers show up in the browser, not as a server-side ERR_HTTP_HEADERS_SENT error with a stack trace.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'nx-debug-headers-hang-2',
          kind: 'code-bug',
          bridge: 'Agreed. You open users.js. Find the double response.',
          interviewer: 'Which line is the root cause?',
          code: {
            lang: 'typescript',
            source: `app.get('/users/:id', async (req, res) => {
  const user = await db.users.findById(req.params.id)
  if (!user) res.status(404).json({ error: 'not found' })
  res.json(user)
})`,
          },
          bugLines: [3],
          explanation:
            'res.json does not stop the function. When the user is missing, the 404 is sent and execution continues to line 4, which tries to send again and throws ERR_HTTP_HEADERS_SENT. The root cause is a missing return (or else) after the early response. Always return when you respond early.',
          fixedSource: `app.get('/users/:id', async (req, res) => {
  const user = await db.users.findById(req.params.id)
  if (!user) return res.status(404).json({ error: 'not found' })
  res.json(user)
})`,
        },
        {
          id: 'nx-debug-headers-hang-3',
          kind: 'code-bug',
          bridge: 'Fixed. Now the second ticket. Running curl --max-time 5 -v against /orders shows the request sent, then "Operation timed out after 5001 milliseconds with 0 bytes received". The server logs nothing after the auth step.',
          interviewer: 'Which line makes the request hang?',
          code: {
            lang: 'typescript',
            source: `app.use((req, res, next) => {
  const token = req.get('authorization')
  if (!token) return res.status(401).json({ error: 'missing token' })
  verify(token).then((user) => { req.user = user })
})`,
          },
          bugLines: [4],
          explanation:
            'After verification succeeds nothing calls next(), so the request sits in the pipeline until a client or proxy timeout. The same line also has no catch, so a rejected verify becomes an unhandled rejection. The fix is to call next() after setting req.user and to pass failures to next(err) or respond 401.',
          fixedSource: `app.use((req, res, next) => {
  const token = req.get('authorization')
  if (!token) return res.status(401).json({ error: 'missing token' })
  verify(token)
    .then((user) => { req.user = user; next() })
    .catch(() => res.status(401).json({ error: 'invalid token' }))
})`,
        },
        {
          id: 'nx-debug-headers-hang-4',
          kind: 'open',
          bridge: 'Good. Both are fixed. Now stop it coming back.',
          interviewer: 'What regression tests, lint rules or logs would you add so these two bugs get caught earlier next time?',
          modelAnswer:
            "For the double send I would write a **supertest** test for the unhappy path, because the happy path hides it: request a missing user and assert status 404 and the exact body. In Express 4 that async handler would also produce an unhandled rejection, so I would run tests with unhandled rejections failing the run. That makes the test go red instead of passing by luck.\n\nFor the hang I write the same kind of test with an explicit timeout, for example a request with a valid token and a request with an invalid token, and each must finish within a second. A request that never completes fails the test with a timeout, which is exactly the symptom.\n\nFor tooling: the typescript-eslint `no-floating-promises` rule catches the `.then` chain that was dropped without a catch, and a lint rule or code review habit of `return res...` for early responses removes the whole class of double sends.\n\nIn production I would log the request id, status and duration at the end of every request, and alert on a rising count of requests with no completion, or on p99 latency. A request that never ends is invisible in error logs, so I need a metric on in-flight requests or timeouts at the proxy to notice it.",
          keyPoints: [
            'Test the unhappy path with supertest and assert status and body',
            'Hangs are caught with per-request test timeouts',
            'no-floating-promises and a return-on-early-response habit',
            'Log request id, status and duration for every request',
            'Alert on timeouts or in-flight requests, since hangs produce no error log',
          ],
          code: {
            lang: 'typescript',
            source: `it('returns 404 once for a missing user', async () => {
  const res = await request(app).get('/users/does-not-exist')
  expect(res.status).toBe(404)
  expect(res.body).toEqual({ error: 'not found' })
}, 2000)`,
          },
        },
      ],
      takeaway: 'Return after every early response, and make sure every middleware path ends the response or calls next.',
    },

    // ───────────────────────── 8. Debug: async errors ─────────────────────────
    {
      id: 'nx-debug-async-errors',
      title: 'Debug: async errors that never reach the error handler',
      level: 'core',
      setup:
        'A service on Express 4 restarts a few times a day. Each restart follows a database timeout. The team already wrote an error-handling middleware and is confused that it never fires.',
      steps: [
        {
          id: 'nx-debug-async-errors-1',
          kind: 'mcq',
          interviewer:
            'On Express 4 with Node 20, findById rejects because the database timed out. What happens to this request and to the process?',
          code: {
            lang: 'typescript',
            source: `app.get('/users/:id', async (req, res) => {
  const user = await db.users.findById(req.params.id)
  res.json(user)
})

app.use((err, req, res, next) => {
  res.status(500).json({ error: err.message })
})`,
          },
          options: [
            {
              text: 'The error handler catches it and the client gets a 500 JSON body',
              why: 'Express 4 does not look at the promise an async handler returns. Only synchronous throws and next(err) calls reach the error handler.',
            },
            {
              text: 'The error handler is skipped, the client request hangs, and the rejection is unhandled, which crashes the process on Node 15 and newer',
              why: 'Correct. Nothing handles the rejected promise. With the default unhandled-rejections mode of throw, Node turns it into an uncaught exception and exits, which explains the restarts.',
            },
            {
              text: 'Express wraps every handler in a domain, so the error is caught anyway',
              why: 'Express does not use domains for this. Domains are deprecated and not part of Express routing.',
            },
            {
              text: 'The request returns 404 because the route promise rejected',
              why: 'A rejection does not change routing. Express 404s only when no handler matched.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'nx-debug-async-errors-2',
          kind: 'oneword',
          bridge: 'Right. So the handler needs to hand the error over explicitly in Express 4.',
          interviewer: 'Which function must an Express 4 async handler call, with the error as the argument, to reach the error-handling middleware?',
          accepted: ['next', 'next(err)', 'next(error)'],
          explanation:
            'Calling next(err) tells Express to skip the remaining normal handlers and jump to error-handling middleware. In an async handler on Express 4 you must wrap the awaited code in try/catch and call next(err), or use a wrapper. Express 5 does this for you when a handler returns a rejected promise.',
        },
        {
          id: 'nx-debug-async-errors-3',
          kind: 'code-fill',
          bridge: 'Good. Teams usually do not want try/catch in every handler. How would you write the wrapper?',
          interviewer: 'Complete the helper that forwards async errors to next.',
          lang: 'typescript',
          template: `const asyncHandler = (fn: RequestHandler): RequestHandler => (req, res, next) =>
  Promise.___(fn(req, res, next)).___(next)`,
          blanks: [['resolve'], ['catch']],
          explanation:
            'Promise.resolve wraps whatever the handler returns, even a non-promise, and catch(next) passes any rejection to next(err), which triggers the error-handling middleware. With Express 5 this wrapper becomes unnecessary for promise rejections, though it is harmless.',
        },
        {
          id: 'nx-debug-async-errors-4',
          kind: 'open',
          bridge: 'Good. Now design the safety net so the next surprise does not take the process down silently.',
          interviewer:
            'How would you design the central error handling for this service: the handler itself, error classes, what the client sees, and what happens to the process on an unhandled rejection?',
          modelAnswer:
            "I use one error-handling middleware, registered last, with four parameters, and a small error hierarchy. An `AppError` carries an HTTP status and a safe message; anything that is not an `AppError` is treated as an unexpected 500.\n\nThe handler does three things. It **logs** the full error with the request id and stack, server-side. It returns a **stable JSON shape** to the client, and for 500s it returns a generic message, never the stack or database details. And if `res.headersSent` is already true, it delegates to `next(err)` so the default handler closes the connection instead of trying to write a second response.\n\nOn async: in Express 5 a rejected handler promise goes to the error handler automatically. In Express 4 I use a wrapper or a library that patches this, and a lint rule for floating promises.\n\nFor the process, I add `process.on('unhandledRejection')` and `uncaughtException` handlers that **log and then exit**, not swallow. After an uncaught exception the process state is unknown, so the safest recovery is a clean restart by the orchestrator, after a graceful drain if possible. I would alert on restart count, because the restarts were the symptom nobody could see.",
          keyPoints: [
            'Single 4-argument error handler registered last',
            'AppError with status; unknown errors become generic 500',
            'Log server-side with request id; no stack traces to clients',
            'Check res.headersSent and delegate to next(err)',
            'Express 5 forwards rejected promises; Express 4 needs a wrapper',
            'Log and exit on unhandledRejection or uncaughtException, let orchestrator restart',
          ],
          code: {
            lang: 'typescript',
            source: `export class AppError extends Error {
  constructor(readonly status: number, message: string) {
    super(message)
  }
}

export const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  if (res.headersSent) return next(err)
  req.log.error({ err }, 'request failed')
  const known = err instanceof AppError
  res.status(known ? err.status : 500).json({ error: known ? err.message : 'Internal Server Error' })
}`,
          },
        },
      ],
      takeaway: 'Express 4 ignores rejected promises from handlers; forward errors with next(err) or a wrapper, and let the process restart on truly unhandled ones.',
    },

    // ───────────────────────── 9. Debug: body and CORS ─────────────────────────
    {
      id: 'nx-debug-body-cors',
      title: 'Debug: req.body undefined and CORS preflight failures',
      level: 'core',
      setup:
        'A new frontend is calling a new POST endpoint. The API crashes on the first request, and after that is fixed the browser blocks the call with a CORS error.',
      steps: [
        {
          id: 'nx-debug-body-cors-1',
          kind: 'mcq',
          interviewer: 'This is the error in the API log for POST /signup. What is the most likely cause?',
          code: {
            lang: 'text',
            source: `TypeError: Cannot destructure property 'email' of 'req.body' as it is undefined.
    at /app/src/routes/signup.js:6:11`,
          },
          options: [
            {
              text: 'Body parsing is built into Express with no setup, so the client sent invalid JSON',
              why: 'Express does not parse bodies unless a parser is mounted, and invalid JSON with a parser mounted gives a 400 error, not an undefined body.',
            },
            {
              text: 'No body parser such as express.json() ran before this route, or it is mounted after the route, so req.body was never set',
              why: 'Correct. Parsing is middleware, and req.body only exists after a matching parser has run. Also check the client sent a matching Content-Type header, such as application/json.',
            },
            {
              text: 'Express removed body parsing in v4, so you must install the body-parser package',
              why: 'express.json() and express.urlencoded() have been built into Express since 4.16. body-parser is only needed for older versions or special cases.',
            },
            {
              text: 'The route must be registered with app.all instead of app.post',
              why: 'The HTTP method used to register the route has no effect on whether the body is parsed.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'nx-debug-body-cors-2',
          kind: 'code-bug',
          bridge: 'Agreed. The team says they did add express.json(). Here is the setup file.',
          interviewer: 'Which line explains why req.body is still undefined and CORS headers are also missing on these routes?',
          code: {
            lang: 'typescript',
            source: `const app = express()
app.use('/api', apiRouter)
app.use(express.json())
app.use(cors({ origin: 'https://app.example.com' }))`,
          },
          bugLines: [2],
          explanation:
            'Middleware runs in registration order. The router is mounted before the JSON parser and CORS middleware, so requests under /api reach their handlers before req.body is parsed and before CORS headers are added. The fix is to register parsers and CORS first and mount the routers after them.',
          fixedSource: `const app = express()
app.use(cors({ origin: 'https://app.example.com' }))
app.use(express.json())
app.use('/api', apiRouter)`,
        },
        {
          id: 'nx-debug-body-cors-3',
          kind: 'mcq',
          bridge: 'Fixed the order. The frontend dev now sends an Authorization header and sees this in the browser console, plus this line in the server log.',
          interviewer: 'What is your first move?',
          code: {
            lang: 'text',
            source: `Access to fetch at 'https://api.example.com/orders' from origin 'https://app.example.com'
has been blocked by CORS policy: Response to preflight request doesn't pass access
control check: No 'Access-Control-Allow-Origin' header is present on the requested resource.

server log:  OPTIONS /orders 401 2ms`,
          },
          options: [
            {
              text: 'Switch the fetch call to mode: "no-cors" so the browser stops complaining',
              why: 'no-cors makes the response opaque, so your code cannot read it, and it does not allow custom headers like Authorization. It hides the problem rather than fixing it.',
            },
            {
              text: 'Open the Network tab, select the OPTIONS request, and check why it returns 401 without CORS headers, since the auth middleware probably runs before cors',
              why: 'Correct. The preflight is a separate OPTIONS request without credentials. If auth rejects it before the cors middleware answers, the browser sees no CORS headers.',
            },
            {
              text: 'Add Access-Control-Allow-Origin: * to the frontend request headers',
              why: 'Allow-Origin is a response header set by the server. Sending it from the client does nothing.',
            },
            {
              text: 'Disable web security in the browser to keep working',
              why: 'That hides the issue only on your own machine, and real users would still hit it.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'nx-debug-body-cors-4',
          kind: 'open',
          bridge: 'Right, auth runs first. Last piece: show me the fix and how you would prove it works without a browser.',
          interviewer: 'How would you configure CORS correctly, including credentials, and how do you test a preflight from the command line?',
          modelAnswer:
            "The fix is ordering plus configuration. I mount `cors()` before auth and before the routes, so preflight OPTIONS requests are answered by the CORS middleware and never reach the auth check.\n\nFor configuration I use an **explicit allowlist** of origins from environment config, and I list the methods and headers my clients really use. If the frontend sends cookies, I need `credentials: true` on the server and `credentials: 'include'` on the client, and then the allowed origin cannot be the wildcard `*`: browsers reject a wildcard together with credentials, so the server must echo a specific origin. I also set `maxAge` so browsers cache the preflight result and stop sending an OPTIONS before every call.\n\nTo test without a browser I replay the preflight with curl: an OPTIONS request carrying `Origin`, `Access-Control-Request-Method` and `Access-Control-Request-Headers`. I expect a 204 and `Access-Control-Allow-*` headers in the response. Then I run the real request with the Origin header and check the headers on it.\n\nOne reminder: CORS is a browser rule, not security for the API. Server-to-server callers ignore it, so authentication still has to be enforced.",
          keyPoints: [
            'Mount cors before auth so preflight is answered first',
            'Explicit origin allowlist from config',
            'credentials: true requires a specific origin, not *',
            'maxAge caches preflight responses',
            'Test OPTIONS with curl including Origin and Access-Control-Request-* headers',
            'CORS is not an access control mechanism',
          ],
          code: {
            lang: 'bash',
            caption: 'Replaying a browser preflight.',
            source: `curl -i -X OPTIONS https://api.example.com/orders \\
  -H 'Origin: https://app.example.com' \\
  -H 'Access-Control-Request-Method: POST' \\
  -H 'Access-Control-Request-Headers: authorization,content-type'`,
          },
        },
      ],
      takeaway: 'Order is the usual culprit: cors and parsers before auth and routes; test the preflight with curl.',
    },

    // ───────────────────────── 10. Debug: startup and env ─────────────────────────
    {
      id: 'nx-debug-startup-env',
      title: 'Debug: EADDRINUSE, ECONNREFUSED and undefined env vars',
      level: 'warmup',
      setup: 'Your first week on a team: the service will not start on your laptop, then it will not reach the database in Docker Compose.',
      steps: [
        {
          id: 'nx-debug-startup-env-1',
          kind: 'mcq',
          interviewer: 'You run npm run dev and it dies with this error. What is your first move?',
          code: {
            lang: 'text',
            source: `Error: listen EADDRINUSE: address already in use :::3000
    at Server.setupListenHandle [as _listen2] (node:net:1740:16)`,
          },
          options: [
            {
              text: 'Run npm install again to repair the dependencies',
              why: 'The error comes from the operating system saying the port is taken. Reinstalling packages changes nothing about that.',
            },
            {
              text: 'Find the process that owns port 3000, for example with lsof -i :3000, then stop it or choose another port',
              why: 'Correct. Usually it is a previous dev server that did not exit, or another service. lsof or ss shows the PID to stop.',
            },
            {
              text: 'Increase the file descriptor limit with ulimit',
              why: 'Running out of descriptors gives EMFILE, a different error.',
            },
            {
              text: 'Wrap app.listen in try/catch to ignore the error',
              why: 'The error is emitted asynchronously on the server and a synchronous try/catch would not catch it. Ignoring it also leaves you with no server.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'nx-debug-startup-env-2',
          kind: 'mcq',
          bridge: 'Sorted. Now the API runs in a container under Docker Compose and the Postgres container is up next to it.',
          interviewer: 'The API container logs the error below. Which explanation fits best?',
          code: {
            lang: 'text',
            source: `Error: connect ECONNREFUSED 127.0.0.1:5432
    at TCPConnectWrap.afterConnect [as oncomplete] (node:net:1555:16)`,
          },
          options: [
            {
              text: 'Postgres rejected the username and password',
              why: 'A credentials failure comes back as an authentication error from the server. ECONNREFUSED means no connection was ever established.',
            },
            {
              text: 'Nothing is listening on 127.0.0.1:5432 inside the API container, because localhost there is the container itself; use the Compose service name as the host',
              why: 'Correct. ECONNREFUSED means the connection was actively refused. Inside a container, 127.0.0.1 is that container, so the database must be reached by its service name on the Compose network (and may also need to be ready first).',
            },
            {
              text: 'The port is already used by another process, so change the port',
              why: 'That is EADDRINUSE and applies when you listen, not when you connect.',
            },
            {
              text: 'DNS cannot resolve the database hostname',
              why: 'A DNS failure shows as ENOTFOUND or EAI_AGAIN. Here the address was an IP and the connection was refused.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'nx-debug-startup-env-3',
          kind: 'code-fill',
          bridge: 'Fixed with DATABASE_URL pointing at the service name. A teammate then hit a similar failure with a missing DATABASE_URL and a confusing stack deep inside the pool.',
          interviewer: 'Make the app fail fast at startup with a clear message when environment variables are missing or malformed.',
          lang: 'typescript',
          template: `import { z } from 'zod'

const Env = z.object({
  PORT: z.coerce.number().default(3000),
  DATABASE_URL: z.string().url(),
})

export const env = Env.___(process.env)`,
          blanks: [['parse']],
          explanation:
            'parse throws a ZodError listing exactly which variables are missing or invalid, at startup, rather than an obscure failure on the first query. Environment variables are always strings, so z.coerce.number converts PORT. Exporting one validated env object also removes scattered process.env reads with their own defaults.',
        },
        {
          id: 'nx-debug-startup-env-4',
          kind: 'open',
          bridge: 'Good. Let me widen it to how you manage config properly.',
          interviewer: 'How do you manage configuration and secrets for a Node service across local, CI and production, and what do you check when a variable is "undefined"?',
          modelAnswer:
            "I follow the twelve-factor rule: config lives in the **environment**, not in code, so the same build runs everywhere with different values. Locally I use a `.env` file loaded by dotenv, or Node's built-in `--env-file` flag on recent LTS versions. The `.env` file is in `.gitignore`, and I commit a `.env.example` with names and no values.\n\nIn CI and production the platform injects variables, and **secrets** come from a secret store such as the cloud provider's secrets manager or Kubernetes secrets, never from the repo, image layers, or logs.\n\nWhen a variable is undefined, I check in this order. Is it set in the shell that actually launched the process? `node -e \"console.log(process.env.FOO)\"` shows it. Was dotenv loaded before the module that reads it? In ESM, imports are evaluated in order, so a config module that reads `process.env` at import time can run before `dotenv.config()`. Is there a typo or a case difference? In a container, was it passed to the right service or only to the build step?\n\nAnd I validate once at startup with a schema, so a missing variable stops the deploy immediately with a readable error, instead of a failure on the first request.",
          keyPoints: [
            'Config in environment variables, same build for every environment',
            '.env is gitignored; commit .env.example',
            'Secrets from a secret store, not from the repo or logs',
            'Check shell, dotenv load order (ESM import order), typos, container wiring',
            'Validate with a schema at startup and fail fast',
          ],
          code: {
            lang: 'bash',
            source: `node --env-file=.env server.js
node -e "console.log(process.env.DATABASE_URL)"`,
          },
        },
      ],
      takeaway: 'EADDRINUSE is about listening, ECONNREFUSED about connecting; validate environment variables at startup.',
    },

    // ───────────────────────── 11. Debug: blocked loop ─────────────────────────
    {
      id: 'nx-debug-blocked-loop',
      title: 'Debug: latency spikes from a blocked event loop',
      level: 'deep',
      setup: 'Production alert: p99 latency jumps to seconds a few times per hour, even for the trivial health endpoint. CPU on the pod shows one core pinned.',
      steps: [
        {
          id: 'nx-debug-blocked-loop-1',
          kind: 'mcq',
          interviewer:
            'While one slow report request is running, GET /health on the same instance also takes about 2 seconds, and the process uses 100% of one core. What does that suggest?',
          options: [
            {
              text: 'The database is slow, so the connection pool is exhausted',
              why: 'A slow database makes the affected requests wait, but /health does not touch it and CPU would be idle while waiting. Pinned CPU points at JavaScript execution.',
            },
            {
              text: 'Synchronous CPU-bound work is running on the main thread and blocking the event loop for every request',
              why: 'Correct. One core pinned plus unrelated endpoints stalling at the same time is the signature of a blocked loop: no other callback can run until the synchronous work yields.',
            },
            {
              text: 'The libuv thread pool is too small, so raise UV_THREADPOOL_SIZE',
              why: 'The pool serves fs, dns and crypto work. It has no effect on JavaScript code that runs on the main thread, and a health check would not queue on it.',
            },
            {
              text: 'The load balancer is rate-limiting the health check',
              why: 'A rate limiter would return 429 quickly. Here the requests are accepted and simply slow.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'nx-debug-blocked-loop-2',
          kind: 'open',
          bridge: 'Right. Now prove it and find the culprit without guessing.',
          interviewer:
            'Walk me through how you would confirm the loop is blocked and then find which function is responsible, in staging or production.',
          modelAnswer:
            "First I confirm and quantify. Node exposes **event loop delay** through `perf_hooks.monitorEventLoopDelay`. I log the p99 and max every few seconds, and export it as a metric. If it spikes to hundreds of milliseconds when latency spikes, the loop is blocked, and it also gives me a before and after number for the fix.\n\nThen I find the code with a **CPU profile**. Locally or in staging I start with `node --inspect server.js`, open `chrome://inspect`, attach DevTools, go to the Profiler or Performance tab, start recording, replay the slow request, and read the flame chart for the widest bar. In an environment where I cannot attach, `node --cpu-prof` writes a `.cpuprofile` file I can load into DevTools. Tools like **clinic doctor**, **clinic flame** and **0x** produce flame graphs from a load test and are good at showing me a single hot function.\n\nCommon culprits I expect to see: `JSON.parse` or `JSON.stringify` of huge payloads, synchronous crypto or `fs` calls, a regex with catastrophic backtracking, and big array sorts or loops in a request handler.\n\nI would not expose `--inspect` publicly in production. If I must, I bind it to localhost and reach it through an authenticated tunnel, because it gives full code execution.",
          keyPoints: [
            'Measure loop delay with monitorEventLoopDelay and export it',
            'Attach DevTools with --inspect via chrome://inspect and record a CPU profile',
            'Use --cpu-prof, clinic or 0x where attaching is not possible',
            'Read the flame chart for the widest function',
            'Never expose the inspector publicly; use a localhost tunnel',
          ],
          code: {
            lang: 'typescript',
            source: `import { monitorEventLoopDelay } from 'node:perf_hooks'

const delay = monitorEventLoopDelay({ resolution: 20 })
delay.enable()

setInterval(() => {
  console.log({ p99Ms: delay.percentile(99) / 1e6, maxMs: delay.max / 1e6 })
  delay.reset()
}, 10_000).unref()`,
          },
        },
        {
          id: 'nx-debug-blocked-loop-3',
          kind: 'code-bug',
          bridge: 'The flame chart shows nearly all the time inside pbkdf2Sync. Here is the handler.',
          interviewer: 'Which line is the root cause?',
          code: {
            lang: 'typescript',
            source: `app.post('/hash', async (req, res) => {
  const salt = crypto.randomBytes(16)
  const hash = crypto.pbkdf2Sync(req.body.password, salt, 600000, 64, 'sha512')
  res.json({ hash: hash.toString('hex') })
})`,
          },
          bugLines: [3],
          explanation:
            'pbkdf2Sync runs the whole key derivation on the main thread, so while one request hashes, every other request waits. The asynchronous crypto.pbkdf2 (or promisify of it) runs on the libuv thread pool and lets the loop keep serving. Remember that the pool is small, so many concurrent hashes will queue there instead.',
          fixedSource: `const pbkdf2 = promisify(crypto.pbkdf2)

app.post('/hash', async (req, res) => {
  const salt = crypto.randomBytes(16)
  const hash = await pbkdf2(req.body.password, salt, 600000, 64, 'sha512')
  res.json({ hash: hash.toString('hex') })
})`,
        },
        {
          id: 'nx-debug-blocked-loop-4',
          kind: 'mcq',
          bridge: 'Good. Another endpoint has unavoidable CPU work, a pure JavaScript parser for a big file. A teammate suggests a quick fix.',
          interviewer: 'Which fix actually keeps the loop responsive?',
          options: [
            {
              text: 'Mark the parsing function async',
              why: 'async only changes the return type. The function body still runs synchronously on the main thread until it returns or awaits something.',
            },
            {
              text: 'Wrap the call in setTimeout(fn, 0)',
              why: 'This delays the start, but once the callback runs the entire parse still blocks the loop for its full duration.',
            },
            {
              text: 'Run it in a worker thread, ideally from a pool, and await the result',
              why: 'Correct. The CPU work moves to another thread with its own event loop, so the main loop keeps accepting and answering requests.',
            },
            {
              text: 'Increase UV_THREADPOOL_SIZE to 64',
              why: 'The thread pool is used by specific native operations. Your JavaScript parser does not run there, so it will not help.',
            },
          ],
          answerIndex: 2,
        },
      ],
      takeaway: 'One pinned core and unrelated requests stalling means a blocked loop; measure loop delay, profile with --inspect, offload CPU work.',
    },

    // ───────────────────────── 12. Debug: memory leak ─────────────────────────
    {
      id: 'nx-debug-memory-leak',
      title: 'Debug: memory growth from listeners, closures and caches',
      level: 'deep',
      setup: 'A pod is OOM-killed every few hours. Memory climbs steadily with traffic and drops only on restart. The logs also contain a suspicious warning.',
      steps: [
        {
          id: 'nx-debug-memory-leak-1',
          kind: 'mcq',
          interviewer: 'What is your first move given this evidence?',
          code: {
            lang: 'text',
            source: `(node:1) MaxListenersExceededWarning: Possible EventEmitter memory leak detected.
11 message listeners added to [RedisClient]. MaxListeners is 10.
Use emitter.setMaxListeners() to increase limit

Last state: OOMKilled, exit code 137`,
          },
          options: [
            {
              text: 'Call emitter.setMaxListeners(0) to silence the warning',
              why: 'The warning is a symptom. Disabling it hides the leak and the process will still run out of memory.',
            },
            {
              text: 'Raise --max-old-space-size and the container memory limit',
              why: 'This delays the next OOM kill but does not fix growth that is proportional to traffic.',
            },
            {
              text: 'Find where listeners are added per request, and compare heap snapshots taken before and after load to see what is retained',
              why: 'Correct. The warning points to listeners added repeatedly, and a heap snapshot diff shows which objects accumulate and what retains them.',
            },
            {
              text: 'Call global.gc() on a timer',
              why: 'Garbage collection cannot free objects that are still reachable. A leak means they are still referenced, so forcing GC does not help.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'nx-debug-memory-leak-2',
          kind: 'code-bug',
          bridge: 'Agreed. Searching for where the warning originates leads to this handler.',
          interviewer: 'Which line leaks?',
          code: {
            lang: 'typescript',
            source: `app.get('/stream', (req, res) => {
  res.set('Content-Type', 'text/event-stream')
  redis.on('message', (msg) => res.write('data: ' + msg + '\\n\\n'))
})`,
          },
          bugLines: [3],
          explanation:
            'Each request adds a new listener to the long-lived redis client, and the closure keeps that request res alive. The listener is never removed, so listeners and responses accumulate for the life of the process. Remove the listener when the client disconnects, with req.on("close", ...).',
          fixedSource: `app.get('/stream', (req, res) => {
  res.set('Content-Type', 'text/event-stream')
  const onMessage = (msg) => res.write('data: ' + msg + '\\n\\n')
  redis.on('message', onMessage)
  req.on('close', () => redis.off('message', onMessage))
})`,
        },
        {
          id: 'nx-debug-memory-leak-3',
          kind: 'mcq',
          bridge: 'Fixed. There is a second suspect: a helper somebody added to speed up lookups.',
          interviewer: 'What is the production problem with this helper?',
          code: {
            lang: 'typescript',
            source: `const cache = new Map<string, User>()

async function getUser(id: string): Promise<User> {
  if (!cache.has(id)) cache.set(id, await db.users.find(id))
  return cache.get(id)!
}`,
          },
          options: [
            {
              text: 'Map entries are weakly held, so the garbage collector removes them and the cache never works',
              why: 'A Map holds its keys and values strongly. Only WeakMap holds keys weakly, and it requires object keys.',
            },
            {
              text: 'The cache has no size limit or expiry, so memory grows with the number of distinct ids and stale users are served forever',
              why: 'Correct. An unbounded module-level Map is a leak and a staleness bug. Use an LRU with a max size and TTL, or an external cache like Redis.',
            },
            {
              text: 'has and get can disagree because of the await in between',
              why: 'Both calls are plain synchronous Map lookups on the same object, so they cannot disagree here. A different issue is that concurrent misses fetch the same user twice.',
            },
            {
              text: 'Maps cannot be used with string keys in async functions',
              why: 'There is no such restriction. Maps accept any key type in any function.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'nx-debug-memory-leak-4',
          kind: 'open',
          bridge: 'Good. Finally, tell me how you would prove a leak is gone, and what evidence you would collect next time.',
          interviewer: 'Describe the heap snapshot workflow, and how you distinguish a leak from normal memory use.',
          modelAnswer:
            "First I confirm it is a leak and not just a big working set. I watch `process.memoryUsage()` or the metrics dashboard. If `heapUsed` keeps climbing after garbage collections and never returns to a baseline under steady load, that is a leak. If **rss** grows but `heapUsed` is flat, the growth is outside the JavaScript heap, such as Buffers, native addons, or fragmentation, and I look at `external` and `arrayBuffers`.\n\nThen the **three snapshot technique**. I start the app with `--inspect`, attach Chrome DevTools, open the Memory tab and take a snapshot after warm-up. I run a batch of requests and take a second one, run the same batch again and take a third. I use the Comparison view between the snapshots and sort by object count or size delta. Objects that grow with each batch are the suspects, and the **Retainers** panel shows what keeps them alive: a listener array, a Map, a closure.\n\nWhere I cannot attach interactively, I start Node with `--heapsnapshot-signal=SIGUSR2` and send the signal to write a snapshot file, then open it locally.\n\nA heap snapshot pauses the process and can need roughly as much extra memory as the heap itself, so on a pod near its limit I take it from one instance that is out of rotation, or the snapshot itself triggers the OOM kill.\n\nTo verify the fix I rerun the same load test and check that heapUsed stays flat. I also add a gauge for listener counts and cache size, and an alert on memory trend rather than only on the OOM kill.",
          keyPoints: [
            'Distinguish heap growth from rss or external growth',
            'Leak: heapUsed keeps rising after GC under steady load',
            'Three-snapshot technique with the Comparison view',
            'Retainers panel shows what holds the objects',
            '--heapsnapshot-signal for headless capture',
            'Verify with the same load test and alert on trends',
          ],
          code: {
            lang: 'bash',
            source: `node --inspect server.js
node --heapsnapshot-signal=SIGUSR2 server.js
kill -USR2 <pid>`,
          },
        },
      ],
      takeaway: 'A leak is memory still reachable: diff heap snapshots, read retainers, and bound every listener, closure and cache.',
    },

    // ───────────────────────── 13. Debug: proxy and 502 ─────────────────────────
    {
      id: 'nx-debug-proxy-502',
      title: 'Debug: wrong client IP behind a load balancer and 502s',
      level: 'deep',
      setup: 'The API now runs behind an AWS ALB. Two problems appear in the same week: rate limiting treats all users as one, and a small fraction of requests return 502.',
      steps: [
        {
          id: 'nx-debug-proxy-502-1',
          kind: 'mcq',
          interviewer:
            'Every request in the access log shows the same client IP, 10.0.3.7, which is the load balancer, so the per-IP rate limiter blocks everyone after 100 requests. What is the right fix?',
          options: [
            {
              text: 'Set app.set("trust proxy", true) so any X-Forwarded-For header is believed',
              why: 'It makes req.ip use the header, but trusting every hop lets a client who can reach the app send a forged X-Forwarded-For and evade rate limiting.',
            },
            {
              text: 'Set trust proxy to the exact number of proxies in front of the app, for example app.set("trust proxy", 1), so req.ip comes from X-Forwarded-For',
              why: 'Correct. Express then takes the client address from the right number of hops, ignores values a client prepended, and req.ip, req.protocol and secure cookies behave correctly behind TLS termination.',
            },
            {
              text: 'Read req.socket.remoteAddress instead of req.ip',
              why: 'The socket address is the address of the directly connected peer, which is the load balancer, so the problem remains.',
            },
            {
              text: 'Trust the X-Real-IP header from the client request',
              why: 'Any client can set that header, so it is trivial to forge unless a trusted proxy overwrites it.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'nx-debug-proxy-502-2',
          kind: 'mcq',
          bridge: 'Fixed. Now the 502s: about 0.1% of requests, more during bursts after quiet periods, ALB access logs show elb_status_code 502 with no target status.',
          interviewer: 'What is the most likely root cause with a default Node HTTP server?',
          options: [
            {
              text: 'Node keepAliveTimeout defaults to about 5 seconds, shorter than the ALB idle timeout of 60 seconds, so Node closes an idle connection just as the ALB reuses it',
              why: 'Correct. The load balancer sends a request on a connection it believes is open while Node is closing it, producing a reset and a 502 with no target response. The server timeout must exceed the load balancer idle timeout.',
            },
            {
              text: 'The request body exceeded express.json limit',
              why: 'An oversize body returns 413 from Express, which would show as a target response, not a 502 without target status.',
            },
            {
              text: 'The Node process ran out of memory',
              why: 'An OOM kill would cause a burst of errors and a restart, not a steady fraction of failures linked to idle periods.',
            },
            {
              text: 'The thread pool is saturated',
              why: 'Thread pool saturation slows fs and crypto work, but connections would still be answered, not reset.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'nx-debug-proxy-502-3',
          kind: 'code-fill',
          bridge: 'Right. Apply the fix.',
          interviewer: 'Set the server timeouts so Node outlasts a 60-second ALB idle timeout.',
          lang: 'typescript',
          template: `const server = app.listen(3000)
server.___ = 65_000
server.headersTimeout = 66_000`,
          blanks: [['keepAliveTimeout']],
          explanation:
            'keepAliveTimeout controls how long Node keeps an idle keep-alive socket open. Setting it above the ALB idle timeout means the load balancer is always the side that closes first. headersTimeout should be larger than keepAliveTimeout, otherwise a connection can be dropped while Node is waiting for the next request headers.',
        },
        {
          id: 'nx-debug-proxy-502-4',
          kind: 'open',
          bridge: 'Good. Tell me how you would investigate this kind of problem from scratch next time, with the tools you have.',
          interviewer: 'How do you debug a proxy-related issue like these with curl and logs, and how do you check that trust proxy is safe?',
          modelAnswer:
            "I start by separating the layers. With `curl -v` against the public URL I look at the response status, the `Server` and `Via` headers, and which side closed the connection. Then I curl the container or pod directly, bypassing the load balancer. If it works directly and fails through the proxy, the issue is in the proxy configuration or the timeout interaction.\n\nFor the client IP problem I add a tiny debug route, or a structured log line, that prints `req.ip`, `req.ips`, the raw `X-Forwarded-For` header and `req.protocol`. Then I send a spoofed header: `curl -H 'X-Forwarded-For: 6.6.6.6' https://api.example.com/ip`. With the right hop count, `req.ip` must be my real address, not 6.6.6.6, because the load balancer appends the real client address on the right and Express counts from there. If it echoes the fake address, trust proxy is too permissive.\n\nFor intermittent 502s I compare the load balancer access log fields with the app log. A 502 with no target status means the target never sent a response, which points at a connection reset. I reproduce it with a script that makes a request, waits slightly longer than the server keep-alive timeout, and reuses the connection.\n\nI also pin down both timeouts in code and in the infrastructure config, and document why next to them.",
          keyPoints: [
            'Separate layers: curl through the proxy vs directly to the target',
            'Log req.ip, req.ips, X-Forwarded-For and protocol',
            'Send a spoofed X-Forwarded-For to test trust proxy safety',
            'Compare load balancer logs (target status) with app logs',
            'Reproduce the keep-alive race by reusing a connection after the idle timeout',
            'Document and set both timeouts deliberately',
          ],
          code: {
            lang: 'bash',
            source: `curl -v https://api.example.com/ip -H 'X-Forwarded-For: 6.6.6.6'
curl -v http://10.0.3.21:3000/ip`,
          },
        },
      ],
      takeaway: 'Behind a proxy, set trust proxy to the exact hop count and keep Node keepAliveTimeout above the load balancer idle timeout.',
    },

    // ───────────────────────── 14. Auth, validation, uploads ─────────────────────────
    {
      id: 'nx-auth-validation',
      title: 'Cookies, JWT, Zod validation, uploads and rate limiting',
      level: 'core',
      setup: 'The interviewer moves to the building blocks of a real API: identifying users, validating input, and protecting expensive endpoints.',
      steps: [
        {
          id: 'nx-auth-validation-1',
          kind: 'open',
          interviewer:
            'You are adding login to an Express API used by a first-party web app. Cookies with server sessions, or JWT in a header? Walk me through your choice and the cookie flags you would set.',
          modelAnswer:
            "For a first-party browser app I lean toward a **session cookie**. The server keeps session state in Redis, and the browser holds only an opaque id. Revocation is easy: delete the session. There is no token for JavaScript to steal, because the cookie is `HttpOnly`.\n\nThe cookie flags matter. `HttpOnly` keeps it away from scripts, `Secure` restricts it to HTTPS, and `SameSite=Lax` or `Strict` blocks most cross-site request forgery. I would still add CSRF protection for state-changing routes if cross-site requests are possible. I set a sensible `maxAge` and rotate the id on login.\n\n**JWT** makes sense when the API is called by mobile apps or other services, or when I want stateless verification across services. The trade-offs: tokens cannot be revoked before expiry without a deny list, so I use short lifetimes plus refresh tokens, and the payload is only signed, not encrypted, so no secrets in claims. I always verify the signature and pin the allowed algorithm, and I do not store long-lived tokens in localStorage where XSS can read them.\n\nMy recommendation: sessions for the web app, JWT only where stateless verification across services is a real requirement. Behind a proxy, the `Secure` cookie needs `trust proxy` set correctly.",
          keyPoints: [
            'Session cookie: opaque id, server-side state, easy revocation',
            'HttpOnly, Secure, SameSite flags and what each prevents',
            'JWT trade-offs: revocation, signed not encrypted, short lifetimes',
            'Verify signature and pin algorithms',
            'Avoid long-lived tokens in localStorage',
          ],
          code: {
            lang: 'typescript',
            source: `res.cookie('sid', sessionId, {
  httpOnly: true,
  secure: true,
  sameSite: 'lax',
  maxAge: 60 * 60 * 1000,
})`,
          },
        },
        {
          id: 'nx-auth-validation-2',
          kind: 'code-bug',
          bridge: 'Reasonable. A teammate implemented the JWT middleware. Review it.',
          interviewer: 'Which line makes this middleware accept forged tokens?',
          code: {
            lang: 'typescript',
            source: `function auth(req: Request, res: Response, next: NextFunction) {
  const token = req.get('authorization')?.replace('Bearer ', '')
  const payload = token && jwt.decode(token)
  if (!payload) return res.status(401).end()
  req.user = payload
  next()
}`,
          },
          bugLines: [3],
          explanation:
            'jwt.decode only base64-decodes the payload and never checks the signature, so anyone can craft a token with any claims. Use jwt.verify with the secret or public key and a pinned algorithms list, and handle the thrown error as a 401.',
          fixedSource: `function auth(req: Request, res: Response, next: NextFunction) {
  const token = req.get('authorization')?.replace('Bearer ', '')
  try {
    req.user = jwt.verify(token ?? '', process.env.JWT_SECRET!, { algorithms: ['HS256'] })
    next()
  } catch {
    res.status(401).end()
  }
}`,
        },
        {
          id: 'nx-auth-validation-3',
          kind: 'code-fill',
          bridge: 'Fixed. Now validation, which is where most input bugs get stopped.',
          interviewer: 'Validate the body with Zod without throwing, and return the validated data.',
          lang: 'typescript',
          template: `const Body = z.object({ email: z.string().email(), age: z.number().int().min(0) })

app.post('/users', (req, res) => {
  const parsed = Body.___(req.body)
  if (!parsed.success) return res.status(400).json({ errors: parsed.error.issues })
  res.status(201).json(parsed.___)
})`,
          blanks: [['safeParse'], ['data']],
          explanation:
            'safeParse returns a result object with success true plus data, or success false plus an error, instead of throwing. Using parsed.data (not the raw req.body) matters because Zod strips unknown keys by default, which also blocks mass assignment of fields like isAdmin. Validate at the boundary and the rest of the code works with typed, trusted data.',
        },
        {
          id: 'nx-auth-validation-4',
          kind: 'open',
          bridge: 'Good. Last, the endpoints that can hurt you at scale.',
          interviewer:
            'How do you handle file uploads, rate limiting and compression safely in an Express API that runs on several instances?',
          modelAnswer:
            "For **uploads** I use multer or a streaming parser, with hard limits on file size and file count so one request cannot fill memory or disk. Memory storage is fine for small files, but for anything large I stream to disk or directly to object storage. I never trust the filename or the declared mime type: I generate my own storage key, and I check the real content type from the file's magic bytes. Uploaded files are served from a separate bucket or domain, never from a path that executes.\n\nFor **rate limiting** I use express-rate-limit or a gateway rule, keyed on user id when authenticated and IP otherwise. With several instances an in-memory counter is wrong because each instance counts separately, so I use a shared store such as Redis. Behind a load balancer it only works with a correct `trust proxy` setting, otherwise everyone shares one IP. Login and password reset get a stricter limit. The option names differ between major versions, so I check the docs of the version I run.\n\n**Compression** with the compression middleware helps JSON and text, but it costs CPU on the main thread and gains nothing on images or zip files. Often it is better done at the reverse proxy or CDN, so Node stays focused on application work. For static files I let the CDN or nginx serve them with cache headers, and use `express.static` for small setups.",
          keyPoints: [
            'Limit file size and count; stream large uploads',
            'Never trust filenames or mime type; check magic bytes',
            'Shared store (Redis) for rate limits across instances',
            'Rate limiting depends on trust proxy to see real IPs',
            'Compression costs CPU and is often better at the proxy or CDN',
          ],
          code: {
            lang: 'typescript',
            source: `const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
})

app.post('/avatar', upload.single('avatar'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'file required' })
  await storage.put(crypto.randomUUID(), req.file.buffer)
  res.status(201).end()
})`,
          },
        },
      ],
      takeaway: 'Verify tokens, validate input at the boundary with a schema, limit uploads, and keep rate limits in a shared store.',
    },

    // ───────────────────────── 15. Security basics ─────────────────────────
    {
      id: 'nx-security-basics',
      title: 'Injection, prototype pollution, ReDoS and helmet',
      level: 'core',
      setup: 'The interviewer wants the security basics a Node developer should handle without being reminded.',
      steps: [
        {
          id: 'nx-security-basics-1',
          kind: 'open',
          interviewer:
            'You inherit a small Express API with no hardening. What are the first five things you check or add, and why?',
          modelAnswer:
            "I go for the cheap, high-value items first.\n\n**One, input validation** at the boundary with a schema such as Zod, for body, query and params, so the rest of the code sees typed data and unknown fields are dropped.\n\n**Two, parameterized queries** everywhere. Values go as parameters, never concatenated into SQL. That alone closes the classic injection class, and I check any dynamic identifiers such as sort columns against an allowlist.\n\n**Three, `helmet`** for security headers such as `X-Content-Type-Options` and a basic CSP, and I disable `X-Powered-By`.\n\n**Four, limits**: `express.json({ limit })` to cap body size, rate limiting on login and expensive endpoints, and request timeouts, so one client cannot exhaust the server.\n\n**Five, dependency and config hygiene**: lockfile, `npm audit` in CI, no secrets in code, an explicit CORS allowlist, and error responses that never leak stack traces.\n\nThen I look for Node-specific traps: **prototype pollution** from unsafe object merges, and **ReDoS** from regexes with nested quantifiers run on user input. I would also add authorization checks per resource, because authentication alone does not stop one user reading another's data.",
          keyPoints: [
            'Schema validation at the boundary',
            'Parameterized queries and allowlisted identifiers',
            'helmet and disabling X-Powered-By',
            'Body size limits, rate limits, timeouts',
            'Dependency audit, no secrets in code, no stack traces to clients',
            'Prototype pollution and ReDoS as Node-specific traps',
          ],
          code: {
            lang: 'typescript',
            source: `app.disable('x-powered-by')
app.use(helmet())
app.use(express.json({ limit: '100kb' }))`,
          },
        },
        {
          id: 'nx-security-basics-2',
          kind: 'code-bug',
          bridge: 'Good list. Now find the first one in code.',
          interviewer: 'Which line is the vulnerability?',
          code: {
            lang: 'typescript',
            source: `app.get('/users', async (req, res) => {
  const sql = "SELECT id, name FROM users WHERE email = '" + req.query.email + "'"
  const { rows } = await pool.query(sql)
  res.json(rows)
})`,
          },
          bugLines: [2],
          explanation:
            'User input is concatenated into the SQL text, so a value like x or 1=1 changes the query: SQL injection. Pass the value as a parameter and the driver sends it separately from the SQL. Note that req.query values can also be arrays or objects, so validate the type first.',
          fixedSource: `app.get('/users', async (req, res) => {
  const email = z.string().email().parse(req.query.email)
  const { rows } = await pool.query('SELECT id, name FROM users WHERE email = $1', [email])
  res.json(rows)
})`,
        },
        {
          id: 'nx-security-basics-3',
          kind: 'mcq',
          bridge: 'Right. Now the Node-specific one. Predict the output carefully.',
          interviewer: 'What does the last line print?',
          code: {
            lang: 'typescript',
            source: `function merge(target: any, src: any) {
  for (const key in src) {
    if (typeof src[key] === 'object' && src[key] !== null) {
      target[key] = merge(target[key] ?? {}, src[key])
    } else target[key] = src[key]
  }
  return target
}

merge({}, JSON.parse('{"__proto__": {"isAdmin": true}}'))
console.log(({} as any).isAdmin)`,
          },
          options: [
            {
              text: 'undefined',
              why: 'This would be right if the merge only touched the target object. Here the key __proto__ resolves to Object.prototype, so the recursive merge writes onto the shared prototype.',
            },
            {
              text: 'true',
              why: 'Correct. JSON.parse creates a real own property named __proto__. The merge reads target.__proto__, which is Object.prototype, and sets isAdmin on it, so every plain object now inherits isAdmin: true.',
            },
            {
              text: 'false',
              why: 'Nothing sets isAdmin to false. The property is either inherited as true or absent.',
            },
            {
              text: 'It throws a TypeError for the __proto__ key',
              why: 'Nothing throws. Accessing __proto__ is allowed, and that permissiveness is what makes the attack work.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'nx-security-basics-4',
          kind: 'oneword',
          bridge: 'Exactly. Last one: availability rather than data.',
          interviewer: 'A regex like /(a+)+$/ takes seconds on a crafted 30-character input and freezes the server. What is this attack called?',
          accepted: ['ReDoS', 'regex denial of service', 'regular expression denial of service'],
          explanation:
            'ReDoS exploits catastrophic backtracking from nested or overlapping quantifiers. Since JavaScript runs on one thread, a single bad regex evaluation blocks the whole event loop. Mitigate by avoiding nested quantifiers, limiting input length before matching, using a safe regex engine such as RE2 where appropriate, and validating with a schema rather than hand-written patterns.',
        },
      ],
      takeaway: 'Validate input, parameterize queries, never merge untrusted objects blindly, and treat regexes on user input as a CPU attack surface.',
    },

    // ───────────────────────── 16. Structure, logging, testing, TS ─────────────────────────
    {
      id: 'nx-structure-testing-ts',
      title: 'Project structure, logging, TypeScript and testing',
      level: 'core',
      setup: 'The interviewer closes with how you organise a codebase so other people can work in it, observe it, and change it safely.',
      steps: [
        {
          id: 'nx-structure-testing-ts-1',
          kind: 'open',
          interviewer:
            'How do you structure an Express codebase that will have ten people working in it, and what goes into the controller, service and repository layers?',
          modelAnswer:
            "I organise by feature, with three layers inside each. The **controller** is the HTTP edge: it reads `req`, validates input, calls a service, and shapes the response and status code. It is the only layer that knows about Express.\n\nThe **service** holds the business rules: uniqueness checks, workflows, calling several repositories in a transaction. It takes plain typed inputs and returns plain values or throws a domain error. Because it has no `req` or `res`, I can unit test it without HTTP.\n\nThe **repository** is the only place that writes SQL or calls the ORM, so changing the database touches one layer. Dependencies point inward: controllers know services, services know repositories, never the reverse.\n\nThe trade-off is boilerplate. For a three-endpoint CRUD service, three layers are overhead, so I let a thin controller call the repository until real business logic appears. I would not start with ceremony, but I would keep `app.ts`, which builds and exports the app, separate from `server.ts`, which calls `listen`. That separation makes the app importable in tests.\n\nConfig is validated once in a module and injected, and cross-cutting concerns such as auth, logging and error handling live in shared middleware.",
          keyPoints: [
            'Feature folders with controller, service, repository layers',
            'Controller handles HTTP only; service holds business rules; repository holds data access',
            'Service has no req/res, so it is easy to unit test',
            'Dependencies point inward',
            'Split app.ts from server.ts; avoid over-layering tiny services',
          ],
          code: {
            lang: 'typescript',
            source: `export const create = async (req: Request, res: Response) => {
  const input = CreateUser.parse(req.body)
  const user = await userService.register(input)
  res.status(201).json(user)
}

export const register = async (input: NewUser) => {
  if (await userRepo.findByEmail(input.email)) throw new AppError(409, 'email taken')
  return userRepo.insert(input)
}`,
          },
        },
        {
          id: 'nx-structure-testing-ts-2',
          kind: 'code-fill',
          bridge: 'Good. Now observability: when something goes wrong in production, how do you correlate logs?',
          interviewer: 'Set up pino-http so every request has an id that is reused from the incoming header when present.',
          lang: 'typescript',
          template: `import pinoHttp from 'pino-http'
import { randomUUID } from 'node:crypto'

app.use(pinoHttp({
  genReqId: (req) => (req.headers['x-request-id'] as string | undefined) ?? ___(),
}))`,
          blanks: [['randomUUID', 'crypto.randomUUID']],
          explanation:
            'pino-http attaches a child logger to each request as req.log, with the request id on every line, so all logs for one request can be found together. Reusing an incoming x-request-id lets a trace follow the request across services. pino writes structured JSON, which is cheap to produce and easy to search, so I log fields rather than interpolated strings.',
        },
        {
          id: 'nx-structure-testing-ts-3',
          kind: 'mcq',
          bridge: 'Good. TypeScript with Express has one error everyone meets when attaching the logged-in user to the request.',
          interviewer: 'tsc reports the error below in your auth middleware. What is the proper fix?',
          code: {
            lang: 'text',
            source: `src/middleware/auth.ts:9:9 - error TS2339: Property 'user' does not exist on type 'Request<ParamsDictionary, any, any, ParsedQs, Record<string, any>>'.

9     req.user = payload
          ~~~~`,
          },
          options: [
            {
              text: 'Cast every use with (req as any).user',
              why: 'It compiles, but you lose type safety everywhere the user is read, and any typo goes unnoticed.',
            },
            {
              text: 'Augment the Express Request interface once with declare global, namespace Express, interface Request { user?: User }, in a .d.ts or module included by tsconfig',
              why: 'Correct. Declaration merging adds the property to the shared type, so req.user is typed in all handlers, and it is optional so unauthenticated routes stay honest.',
            },
            {
              text: 'Edit the types inside node_modules/@types/express',
              why: 'Changes in node_modules are lost on the next install and are not shared with CI or teammates.',
            },
            {
              text: 'Turn off strict mode in tsconfig',
              why: 'Strict mode does not control whether a property exists on a type. This error would persist, and you would lose real checks.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'nx-structure-testing-ts-4',
          kind: 'open',
          bridge: 'Right. Finally, how do you prove it all works?',
          interviewer: 'How do you test an Express API: what is the test pyramid for a service like this, and how do you test a route with supertest?',
          modelAnswer:
            "I test at three levels. Most of the logic sits in **services**, so I unit test those with Vitest or Jest, mocking the repository, with no HTTP and no database. These are fast and numerous.\n\nThen **route-level tests** with supertest. Because `app.ts` exports the app without calling `listen`, supertest starts it on an ephemeral port per request, so tests do not clash on ports. I check status, body and headers, including the unhappy paths: validation failure, unauthenticated, not found, duplicates. These tests exercise middleware order, parsing, and the error handler, which unit tests cannot.\n\nAt the top, a few **integration tests** against a real database, using a disposable Postgres container, to cover the repository SQL and migrations. I avoid mocking the database layer for those, because a mock would only confirm my assumptions.\n\nI reset state between tests, fake time and external HTTP calls, and run everything in CI with `npm ci`. I treat a bug fix as a failing test first, then the fix. For coverage I look at critical paths rather than a vanity percentage.",
          keyPoints: [
            'Unit test services with mocked repositories',
            'supertest for route behaviour, including error paths',
            'Export app separately from listen so tests control startup',
            'Integration tests with a real database for repository code',
            'Isolate state, mock external calls, run in CI',
          ],
          code: {
            lang: 'typescript',
            source: `import request from 'supertest'
import { describe, it, expect } from 'vitest'
import { app } from './app'

describe('POST /users', () => {
  it('rejects an invalid email with 400', async () => {
    const res = await request(app).post('/users').send({ email: 'nope', age: 30 })
    expect(res.status).toBe(400)
  })
})`,
          },
        },
      ],
      takeaway: 'Layer by responsibility, log structured JSON with request ids, type req augmentations once, and test routes through supertest.',
    },
    // ───────────────────────── 17. Express 4 to 5 ─────────────────────────
    {
      id: 'nx-express5-migration',
      title: 'Express 4 versus 5: what changes when you upgrade',
      level: 'core',
      setup:
        'Your team is moving a service from Express 4 to Express 5, which is what npm installs by default now. The interviewer wants to know whether you have actually read the migration guide or just bumped the version and hoped.',
      steps: [
        {
          id: 'nx-express5-migration-1',
          kind: 'open',
          interviewer:
            'You are upgrading an Express 4 API to Express 5. Which behaviour changes would you check before merging, and which ones get better for free?',
          modelAnswer:
            "The best change is async handling. In Express 5 a rejected promise from an async handler or middleware is forwarded to the error handler, so the try/catch-and-next(err) boilerplate and the asyncHandler wrapper stop being necessary. That removes the whole class of hung requests and unhandled rejections from Express 4.\n\nThe breaking changes I would grep for come from the router moving to a newer path-to-regexp. A bare wildcard like `/files/*` must now be named, `/files/*splat`. The optional `?` after a parameter is gone, so `/:file.:ext?` becomes `/:file{.:ext}`. Regex characters inside route strings are no longer supported, so those routes need rewriting.\n\nThen request details. `req.body` is `undefined` when no parser ran, where Express 4 gave you `{}` once a parser was mounted. `req.query` is now a read-only getter, and the default query parser is `simple`, so nested `?filter[status]=open` stops being parsed unless I set `app.set('query parser', 'extended')`. `express.urlencoded` also defaults `extended` to false. Some old signatures are removed, for example `res.json(obj, status)` becomes `res.status(status).json(obj)`.\n\nI also check the minimum Node version, and any middleware that reached into Express internals. I upgrade on a branch, run the full test suite, and add route tests for the wildcard and query-string cases, because those fail at startup or silently change behaviour. The exact list is in the official migration guide, so I read it against my version rather than trusting memory.",
          keyPoints: [
            'Rejected promises in async handlers now reach the error handler',
            'Wildcards must be named (/*splat); optional params use braces; regex route strings are gone',
            'req.body is undefined without a parser; req.query is read-only and the default parser is simple',
            'express.urlencoded extended defaults to false; removed signatures like res.json(obj, status)',
            'Check the minimum Node version, run tests, and read the migration guide for your exact version',
          ],
          code: {
            lang: 'typescript',
            source: `// Express 4                         // Express 5
app.get('/files/*', serve)           // app.get('/files/*splat', serve)
app.get('/:file.:ext?', serve)       // app.get('/:file{.:ext}', serve)
res.json({ ok: true }, 201)          // res.status(201).json({ ok: true })`,
          },
        },
        {
          id: 'nx-express5-migration-2',
          kind: 'mcq',
          bridge: 'Good list. Let me check the request side, because that is where it fails quietly instead of crashing at startup.',
          interviewer:
            'A client POSTs a plain-text body with Content-Type text/plain to a route that sits behind app.use(express.json()). What does the handler see in req.body on Express 5, compared with Express 4?',
          code: {
            lang: 'typescript',
            source: `app.use(express.json())

app.post('/echo', (req, res) => {
  res.json({ body: req.body ?? 'no body parsed' })
})`,
          },
          options: [
            {
              text: 'Both versions give an empty object, because express.json always initialises req.body',
              why: 'That was the Express 4 behaviour. In Express 5 req.body is no longer defaulted to an empty object when no parser handled the request.',
            },
            {
              text: 'Express 5 gives undefined, so the handler answers "no body parsed"; Express 4 gave an empty object',
              why: 'Correct. express.json only parses application/json by default, so a text/plain request is skipped. Express 5 leaves req.body undefined in that case, which is why code that destructures it can now throw.',
            },
            {
              text: 'Express 5 rejects the request with 415 Unsupported Media Type',
              why: 'The JSON parser does not reject other content types, it just skips them. A 415 would come from your own check or a different parser.',
            },
            {
              text: 'Both give the raw text as a string',
              why: 'Raw text needs express.text() or express.raw() mounted for that content type. express.json never produces a string body from text/plain.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'nx-express5-migration-3',
          kind: 'code-bug',
          bridge: 'Right. Now the one that takes the service down on boot. The upgrade branch starts and immediately exits with a path parsing error.',
          interviewer: 'Which line fails on Express 5 and what is the fix?',
          code: {
            lang: 'typescript',
            source: `const app = express()
app.use(express.json())

app.get('/assets/*', serveAsset)
app.get('/healthz', (_req, res) => res.send('ok'))

app.listen(3000)`,
          },
          bugLines: [4],
          explanation:
            'Express 5 uses a newer path-to-regexp, where a bare * is no longer valid. A wildcard must be named, so the route becomes /assets/*splat and the matched remainder is available as req.params.splat (an array of path segments). Because the router parses route strings when they are registered, this shows up at startup instead of at request time, which is the good kind of failure. Grep for routes containing * or regex characters before upgrading.',
          fixedSource: `const app = express()
app.use(express.json())

app.get('/assets/*splat', serveAsset)
app.get('/healthz', (_req, res) => res.send('ok'))

app.listen(3000)`,
        },
        {
          id: 'nx-express5-migration-4',
          kind: 'code-fill',
          bridge: 'Last one. The frontend sends filters like ?filter[status]=open and after the upgrade the server only sees a flat string key.',
          interviewer: 'Restore nested query-string parsing explicitly instead of relying on the old default.',
          lang: 'typescript',
          template: `const app = express()
app.set('query parser', ___)`,
          blanks: [["'extended'", '"extended"']],
          explanation:
            "Express 5 changed the default query parser to simple, which uses Node's querystring and does not build nested objects from brackets. Setting 'extended' brings back the qs-based parsing. I would still prefer flat parameters or validating req.query with a schema, because nested query strings are an old source of surprising array and object shapes. Note that req.query is a getter now, so middleware that assigned to it needs to store the parsed result elsewhere.",
        },
      ],
      takeaway:
        'Express 5 forwards async rejections for free; the upgrade work is named wildcards, brace optionals, undefined req.body, the simple query parser and removed signatures.',
    },
    // ───────────────────────── 18. Outbound timeouts ─────────────────────────
    {
      id: 'nx-debug-outbound-timeouts',
      title: 'Debug: p99 climbs because an upstream is slow and nothing times out',
      level: 'core',
      setup:
        'It is the incident your pager shows as latency, not errors. The service is healthy by every CPU and memory graph, yet requests pile up. The interviewer wants the diagnosis path and the design that stops it recurring.',
      steps: [
        {
          id: 'nx-debug-outbound-timeouts-1',
          kind: 'mcq',
          interviewer:
            'Latency alarms fire. This is what you see on one pod. What does it suggest, and what is your first move?',
          code: {
            lang: 'text',
            source: `cpu:                 9%
event loop delay p99: 4 ms
in-flight requests:  27 -> 140 -> 612 (climbing)
heap used:           grows with in-flight requests
pricing-service p50: 80 ms -> 30 s
app log:             no errors, a few 502s from the load balancer`,
          },
          options: [
            {
              text: 'The event loop is blocked by synchronous work, so take a CPU profile',
              why: 'Low CPU and a 4 ms event loop delay rule that out. A blocked loop pins a core and delays every callback, which is not what these numbers show.',
            },
            {
              text: 'Requests are waiting on a slow upstream with no effective timeout, so they accumulate; confirm which outbound call they are stuck on and add timeouts',
              why: 'Correct. In-flight count and memory rise together while CPU and loop delay stay flat: the work is waiting, not computing. Each stuck request holds a socket and its context until the upstream answers or something times out.',
            },
            {
              text: 'The libuv thread pool is exhausted, so raise UV_THREADPOOL_SIZE',
              why: 'The pool serves fs, dns.lookup and crypto. A slow HTTP upstream does not occupy pool threads, and raising the size would not shorten any wait.',
            },
            {
              text: 'A memory leak, so take heap snapshots',
              why: 'Heap grows here only because in-flight requests are retained. It will fall back once the upstream recovers, which a real leak would not do.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'nx-debug-outbound-timeouts-2',
          kind: 'code-bug',
          bridge: 'Agreed. The handler below is the one on the hot path. Where does the pile-up come from?',
          interviewer: 'Which line lets one slow dependency hold every request open?',
          code: {
            lang: 'typescript',
            source: `app.get('/quote', async (req, res) => {
  const upstream = await fetch(PRICING_URL + encodeURIComponent(String(req.query.sku)))
  res.json(await upstream.json())
})`,
          },
          bugLines: [2],
          explanation:
            'The outbound call has no deadline of its own. Node fetch (undici) does have internal defaults, but they are measured in minutes, far longer than any caller or load balancer will wait, so every request sits there until the load balancer gives up. Pass a signal, for example signal: AbortSignal.timeout(2000), and size it from the caller budget, not from the upstream average. The same applies to axios, got and database clients: look up the timeout options of whatever you use. A separate smaller bug is that line 3 never checks upstream.ok.',
          fixedSource: `app.get('/quote', async (req, res) => {
  const upstream = await fetch(PRICING_URL + encodeURIComponent(String(req.query.sku)), {
    signal: AbortSignal.timeout(2000),
  })
  res.json(await upstream.json())
})`,
        },
        {
          id: 'nx-debug-outbound-timeouts-3',
          kind: 'code-fill',
          bridge: 'Good. Now make the failure a clean 504 rather than a generic 500 so the dashboards can tell the two apart.',
          interviewer: 'Fill in the timeout signal and the error name to check for.',
          lang: 'typescript',
          template: `try {
  const upstream = await fetch(url, { signal: AbortSignal.___(2000) })
  return await upstream.json()
} catch (err) {
  if (err instanceof Error && err.name === '___') throw new AppError(504, 'pricing timed out')
  throw err
}`,
          blanks: [['timeout'], ['TimeoutError']],
          explanation:
            'AbortSignal.timeout(ms) aborts after the delay, and fetch rejects with a DOMException named TimeoutError. A manual abort through an AbortController rejects with AbortError instead, so the two are distinguishable. Mapping the timeout to a 504 keeps upstream slowness visible as its own series, separate from bugs in your own code.',
        },
        {
          id: 'nx-debug-outbound-timeouts-4',
          kind: 'open',
          bridge: 'Fine, one call is fixed. What stops the next slow dependency from doing the same thing across the whole fleet?',
          interviewer:
            'Design the defences against a slow dependency for this service, including retries, and say what you would alert on.',
          modelAnswer:
            "I think in terms of a time budget. The caller or load balancer gives me, say, 10 seconds, so every outbound call gets a deadline smaller than what remains of that budget, and I pass it down with an abort signal. No call without a timeout, including database queries and queue publishes.\n\nRetries are where people make it worse. I retry only idempotent calls, with a small cap, exponential backoff and jitter, and only on errors that can succeed later: timeouts, connection resets, 503. Without jitter and a cap, a recovering upstream gets hit by a synchronised retry storm and falls over again. Retrying inside every layer multiplies the load, so I retry in one place.\n\nThen containment. A circuit breaker, a library such as opossum, stops calling a dependency that is failing and returns a fallback or a fast error. A concurrency limit per dependency, a bulkhead, means the pricing service can eat at most N of my slots and not all of them. I also set `server.requestTimeout` so a stalled client cannot hold a connection forever.\n\nFor visibility I export an in-flight gauge, a latency histogram and an error-rate series per upstream, and alert on in-flight growth and p99, not just 5xx. At 3am the first question is: which upstream, and is the in-flight number rising.",
          keyPoints: [
            'Every outbound call has a deadline derived from the caller budget',
            'Retry only idempotent calls, capped, with backoff and jitter, in one layer',
            'Circuit breaker and per-dependency concurrency limit contain a slow dependency',
            'Metrics per upstream: in-flight gauge, latency histogram, error rate',
            'Alert on in-flight growth and p99, since slowness produces no error logs',
          ],
          code: {
            lang: 'typescript',
            source: `async function callWithRetry<T>(fn: (signal: AbortSignal) => Promise<T>, attempts = 3): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await fn(AbortSignal.timeout(2000))
    } catch (err) {
      if (i >= attempts) throw err
      const backoff = Math.min(2000, 100 * 2 ** i) * (0.5 + Math.random() / 2)
      await new Promise((r) => setTimeout(r, backoff))
    }
  }
}`,
          },
        },
      ],
      takeaway:
        'Latency with flat CPU means waiting, not computing: give every outbound call a deadline, retry sparingly with jitter, and contain slow dependencies with breakers and limits.',
    },
  ],
}
