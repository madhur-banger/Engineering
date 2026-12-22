import type { Guide } from '../guide-schema'

export const guide: Guide = {
  "slug": "browser-rendering",
  "intro": "This guide teaches how a browser turns HTML, CSS and JavaScript into pixels, and how to measure and fix the delays along the way. You will learn the critical rendering path, what blocks parsing and painting, how layout, paint and compositing differ in cost, how the event loop decides whether a click feels instant, and how Core Web Vitals (LCP, INP, CLS) are defined and measured. It then covers delivery: images, fonts, bundles, rendering strategies from client-side to streamed server rendering, HTTP caching and the back/forward cache. Every idea is shown on a real headless Chromium with the output pasted, and five labs let you build pages, measure them, break them and fix them on a laptop with Node, Playwright and Lighthouse.",
  "readingMinutes": 85,
  "sources": [
    {
      "title": "web.dev: Web Vitals",
      "url": "https://web.dev/articles/vitals",
      "note": "Opened. Definitions, thresholds (LCP 2.5 s, INP 200 ms, CLS 0.1), 75th percentile rule, Stable status."
    },
    {
      "title": "web.dev: Optimize Largest Contentful Paint",
      "url": "https://web.dev/articles/optimize-lcp",
      "note": "Opened. Four LCP subparts with guideline shares; do not lazy-load the LCP image; fetchpriority guidance."
    },
    {
      "title": "web.dev: Optimize Cumulative Layout Shift",
      "url": "https://web.dev/articles/optimize-cls",
      "note": "Opened. Causes and fixes: image dimensions, reserved space, font fallbacks, transform animations."
    },
    {
      "title": "web.dev: Optimize Interaction to Next Paint",
      "url": "https://web.dev/articles/optimize-inp",
      "note": "Opened. Breaking up long tasks and yielding with setTimeout."
    },
    {
      "title": "web.dev: Back/forward cache",
      "url": "https://web.dev/articles/bfcache",
      "note": "Opened. unload deprecation, Cache-Control no-store, pageshow persisted, notRestoredReasons."
    },
    {
      "title": "MDN: Critical rendering path",
      "url": "https://developer.mozilla.org/en-US/docs/Web/Performance/Guides/Critical_rendering_path",
      "note": "Opened. DOM, CSSOM, render tree, layout and paint; CSSOM blocks rendering."
    },
    {
      "title": "Playwright documentation",
      "url": "https://playwright.dev/docs/intro",
      "note": "Tool used to drive headless Chromium and collect traces. Version 1.66.1 used for the outputs; not re-fetched, behaviour taken from running it."
    },
    {
      "title": "Lighthouse",
      "url": "https://github.com/GoogleChrome/lighthouse",
      "note": "Version 12.8.2 ran Lab 5 with its default simulated mobile throttling; behaviour taken from running it. Repository not re-fetched."
    }
  ],
  "sections": [
    {
      "id": "mental-model",
      "title": "The mental model: bytes in, pixels out, one busy main thread",
      "blocks": [
        {
          "type": "p",
          "text": "A browser turns a stream of bytes into pixels, and almost everything that makes a page feel slow is a delay somewhere along that route. The route has fixed stages: parse HTML into a **DOM** tree, parse CSS into a **CSSOM** tree, combine them into a **render tree** of visible boxes with computed styles, run **layout** to give every box a position and size, **paint** to record what each box looks like, and **composite** to stack painted layers on the GPU and show a frame. Learn the order once. Every performance bug in this guide is a stage that started late, ran too long, or ran again when it did not need to."
        },
        {
          "type": "p",
          "text": "Two facts shape everything else. First, most of that work runs on the **main thread**, the same single thread that runs your JavaScript and handles clicks. A long script does not just delay itself, it delays style, layout, paint and input handling, because they all wait in the same line. Second, the browser does not wait politely: it starts fetching what it can find as early as it can, and it holds back the first paint on purpose until it has enough to draw something that will not flash and rearrange. Knowing what it holds back, and what it lets through, is the whole craft."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "The pipeline as a picture. Network and parsing feed the render tree, then three stages that each can be skipped when nothing changed. Only the last one runs on the compositor thread, which is why transform and opacity animations stay smooth when the main thread is busy.",
          "source": "bytes --> HTML parser --> DOM ------\\\n                                     +--> render tree --> LAYOUT --> PAINT --> COMPOSITE --> pixels\nbytes --> CSS parser  --> CSSOM ----/     (visible boxes     (geometry)  (draw ops)  (GPU layers)\n                                           + computed style)\nmain thread:  parse, style, layout, paint recording, JavaScript, input handlers\ncompositor:   layer assembly, scrolling, transform/opacity animation"
        },
        {
          "type": "terms",
          "items": [
            {
              "term": "DOM",
              "meaning": "The tree of nodes the HTML parser builds. JavaScript reads and edits it. It is built incrementally while bytes arrive."
            },
            {
              "term": "CSSOM",
              "meaning": "The tree of style rules built from all stylesheets. It must be complete for the stylesheets in play before the browser can compute styles, which is why CSS blocks rendering."
            },
            {
              "term": "Render tree",
              "meaning": "DOM nodes that produce boxes (display: none and head elements are left out), each with its computed style."
            },
            {
              "term": "Layout (reflow)",
              "meaning": "Computing the position and size of every box. Changing width, font size or content can force it to run again for large parts of the tree."
            },
            {
              "term": "Paint",
              "meaning": "Recording draw operations (rectangles, text, images) for each layer. It runs after layout and does not decide geometry."
            },
            {
              "term": "Composite",
              "meaning": "Assembling painted layers into a frame on the compositor thread and GPU. Cheap compared to layout and paint."
            },
            {
              "term": "Main thread",
              "meaning": "The thread that runs JavaScript, style, layout and input handlers one task at a time."
            },
            {
              "term": "Long task",
              "meaning": "Any main-thread task longer than 50 ms. While it runs, input and rendering wait."
            },
            {
              "term": "Lab data / field data",
              "meaning": "Lab data is one synthetic run you can repeat. Field data is what real users on real devices experienced, summarised at the 75th percentile."
            }
          ]
        },
        {
          "type": "p",
          "text": "You do not have to take the pipeline on faith. Chromium can record a trace of its own work. The script below loads a trivial page under Playwright, asks Chromium for the devtools.timeline category, and prints how often each pipeline stage appeared. It is the same data the Performance panel draws."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "Save as trace-stages.mjs in the br-labs directory (setup is in Lab 1). The page is served by server.mjs. Notice the event names: ParseHTML, UpdateLayoutTree (style), Layout, PrePaint and Paint (recording draw operations).",
          "source": "import { chromium } from 'playwright'\n\nconst url = process.argv[2]\nconst browser = await chromium.launch()\nconst page = await browser.newPage()\nawait browser.startTracing(page, { categories: ['devtools.timeline'] })\nawait page.goto(url, { waitUntil: 'load' })\nawait page.waitForTimeout(500)\nconst trace = JSON.parse((await browser.stopTracing()).toString())\nawait browser.close()\n\nconst stages = ['ParseHTML', 'UpdateLayoutTree', 'Layout', 'PrePaint', 'Paint']\nfor (const name of stages) {\n  const events = trace.traceEvents.filter((e) => e.name === name && e.ph === 'X')\n  const ms = events.reduce((s, e) => s + e.dur, 0) / 1000\n  console.log(name.padEnd(24), String(events.length).padStart(3), 'events', ms.toFixed(2).padStart(7), 'ms')\n}"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output for http://localhost:8080/lab3/fixed.html. Counts and milliseconds are machine-dependent; the order and the fact that Layout and Paint ran at least once are not.",
          "source": "ParseHTML                  4 events    6.21 ms\nUpdateLayoutTree           3 events    1.56 ms\nLayout                     3 events   20.39 ms\nPrePaint                   3 events    0.75 ms\nPaint                      5 events    4.61 ms"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: where the numbers come from",
          "text": "Google defines the Core Web Vitals and publishes the thresholds on web.dev: LCP good at 2.5 s or less, INP good at 200 ms or less, CLS good at 0.1 or less, each judged at the 75th percentile of real page loads, split by mobile and desktop. The Chrome User Experience Report (CrUX) is the public field dataset behind Search Console's report; it aggregates a rolling 28-day window. Those two facts, p75 and rolling window, explain most of the arguments between a lab score and a field score."
        }
      ]
    },
    {
      "id": "parsing-and-blocking",
      "title": "Parsing, CSSOM and what blocks what",
      "blocks": [
        {
          "type": "p",
          "text": "The HTML parser reads bytes as they arrive and builds the DOM incrementally, so a page can start rendering before the last byte is downloaded. It stops only for a few things. A **classic script** (no `async`, no `defer`, not a module) is parser-blocking: the parser pauses, the script is fetched and run, and only then does parsing resume. The browser pauses because the script may call `document.write` or read the DOM built so far, so it cannot safely keep going."
        },
        {
          "type": "p",
          "text": "CSS has a different effect. A stylesheet does not stop the parser, but it blocks **rendering**: the browser will not paint until the stylesheets it has seen are parsed, because painting unstyled content and then restyling it would flash. The two combine in the way that surprises people. A classic script placed after a stylesheet must wait for that stylesheet, because the script might read computed styles. So a slow stylesheet followed by a script blocks the parser too, not just the paint."
        },
        {
          "type": "table",
          "caption": "What each resource type blocks. DOMContentLoaded (DCL) fires when the parser finishes and deferred scripts have run.",
          "head": [
            "Resource",
            "Blocks parsing",
            "Blocks first paint",
            "Runs"
          ],
          "rows": [
            [
              "Classic script in head",
              "Yes, while it downloads and runs (and waits for earlier CSS)",
              "Yes, indirectly",
              "Immediately, in order"
            ],
            [
              "script defer",
              "No",
              "Only through CSS",
              "After parsing, in document order, before DCL"
            ],
            [
              "script async",
              "Only while it executes",
              "Only through CSS",
              "As soon as downloaded, any order"
            ],
            [
              "script type=module",
              "No",
              "Only through CSS",
              "Like defer by default"
            ],
            [
              "link rel=stylesheet",
              "No (unless a script follows it)",
              "Yes",
              "n/a"
            ],
            [
              "Image",
              "No",
              "No (it is painted when it arrives)",
              "n/a"
            ]
          ]
        },
        {
          "type": "p",
          "text": "There is a second mechanism that makes this less bad than it sounds. While the main parser is blocked, a lightweight **preload scanner** reads ahead through the raw HTML and starts fetching images, scripts and stylesheets it can see. That is why an `img` tag in the HTML is discovered early even behind a blocking script, and why a resource whose URL lives inside CSS or is injected by JavaScript is discovered late: the scanner cannot see it. Much of LCP work is about moving a URL from the second category to the first."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "The page served at /s2/scanner.html. A script that takes one second sits above an image. Notice that nothing in the page asks for the image early; the preload scanner does it unprompted.",
          "source": "<!doctype html>\n<html>\n<head>\n  <meta charset=\"utf-8\">\n  <title>preload scanner</title>\n  <script src=\"/d1000/widget.js\"></script>\n</head>\n<body>\n  <h1>The parser is stuck on the script above</h1>\n  <img src=\"/d300/hero.png\" width=\"600\" height=\"300\" alt=\"\">\n  <script>\n    addEventListener('load', () => {\n      const rows = performance.getEntriesByType('resource').map((e) =>\n        e.name.split('/').pop().padEnd(10) + ' requested at ' + String(Math.round(e.requestStart)).padStart(5) + ' ms, done at ' + String(Math.round(e.responseEnd)).padStart(5) + ' ms')\n      window.__out = rows.join('\\n') + '\\nh1 parsed before widget.js ran: ' + window.__custom.h1Parsed\n    })\n  </script>\n</body>\n</html>"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output from node probe.mjs http://localhost:8080/s2/scanner.html (probe.mjs is in Lab 1 setup). The image was requested at 32 ms, the same time as the script, and finished long before the script did. The h1 was not parsed when the script ran, which is the parser block made visible.",
          "source": "widget.js  requested at    32 ms, done at  1034 ms\nhero.png   requested at    32 ms, done at   340 ms\nh1 parsed before widget.js ran: false"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: why a defer fix did nothing",
          "text": "A page has a 800 ms stylesheet and a 600 ms script in the head. Marking the script defer moves it off the parser, but first paint still waits for the stylesheet, so FCP stays near 800 ms. The paint is held by the longest render-blocking resource, not by the sum: max(800, ...) not 800 + 600. Lab 1 measures exactly this, and shows the real fix: put the CSS needed above the fold inline and load the rest without blocking."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: critical CSS",
          "text": "web.dev documents the pattern: inline the small amount of CSS needed for the first viewport in a style element and load the full stylesheet without blocking, for example with media=print switched to all on load. Build tools such as Critters and Beasties automate extraction. The trade-off is a larger HTML document that cannot be cached separately from the CSS, so keep the inlined part small."
        }
      ]
    },
    {
      "id": "layout-paint-composite",
      "title": "Layout, paint and compositing: which changes are cheap",
      "blocks": [
        {
          "type": "p",
          "text": "After style computation, **layout** assigns each box its geometry. Layout is the expensive stage because geometry is interdependent: a change to one element's width can change its children, its siblings and everything below. **Paint** then records what each box looks like, and **composite** combines layers on the GPU. The practical rule is a cost ladder. Changing `transform` or `opacity` on an element that has its own layer needs only compositing. Changing colour needs paint and composite. Changing `width`, `top`, `left`, `margin` or font size needs layout, paint and composite."
        },
        {
          "type": "table",
          "caption": "The cost ladder. CSS Triggers and web.dev list this per property; the compositor-only row is why smooth animations use transform and opacity.",
          "head": [
            "Change",
            "Layout",
            "Paint",
            "Composite"
          ],
          "rows": [
            [
              "width, height, top, left, margin, font-size",
              "Yes",
              "Yes",
              "Yes"
            ],
            [
              "color, background-color, box-shadow",
              "No",
              "Yes",
              "Yes"
            ],
            [
              "transform, opacity (own layer)",
              "No",
              "No",
              "Yes"
            ]
          ]
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Animation page, served at /s3/anim.html. Two modes move 200 boxes for 1.5 s: left changes a layout property every frame, transform changes a compositor property. Everything else is identical.",
          "source": "<!doctype html>\n<html>\n<head>\n  <meta charset=\"utf-8\">\n  <title>animate left vs transform</title>\n  <style>\n    body { margin: 0 }\n    .row { position: relative; height: 40px }\n    .box { position: absolute; width: 30px; height: 30px; background: #2563eb }\n  </style>\n</head>\n<body>\n  <div id=\"rows\"></div>\n  <script>\n    const mode = location.hash.slice(1)\n    const rows = document.getElementById('rows')\n    for (let i = 0; i < 200; i++) rows.insertAdjacentHTML('beforeend', '<div class=\"row\"><div class=\"box\"></div></div>')\n    const boxes = [...document.querySelectorAll('.box')]\n    const start = performance.now()\n    function frame(now) {\n      const x = ((now - start) / 4) % 600\n      for (const b of boxes) {\n        if (mode === 'left') b.style.left = x + 'px'\n        else b.style.transform = 'translateX(' + x + 'px)'\n      }\n      if (now - start < 1500) requestAnimationFrame(frame)\n      else window.__done = true\n    }\n    requestAnimationFrame(frame)\n  </script>\n</body>\n</html>"
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "trace-anim.mjs: records a devtools.timeline trace for each mode and counts Layout and Paint events.",
          "source": "import { chromium } from 'playwright'\n\n// Counts pipeline events while a 1.5 s animation runs, for the left and transform modes.\nconst browser = await chromium.launch()\nfor (const mode of ['left', 'transform']) {\n  const p2 = await browser.newPage()\n  await browser.startTracing(p2, { categories: ['devtools.timeline'] })\n  await p2.goto('http://localhost:8080/s3/anim.html#' + mode)\n  await p2.waitForFunction(() => window.__done)\n  const trace = JSON.parse((await browser.stopTracing()).toString())\n  const total = (name) => trace.traceEvents.filter((e) => e.name === name && e.ph === 'X')\n  const ms = (name) => (total(name).reduce((s, e) => s + e.dur, 0) / 1000).toFixed(0)\n  console.log(mode.padEnd(10), 'Layout', String(total('Layout').length).padStart(3), 'x', ms('Layout').padStart(4), 'ms |',\n    'Paint', String(total('Paint').length).padStart(3), 'x', ms('Paint').padStart(4), 'ms')\n  await p2.close()\n}\nawait browser.close()"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output, machine-dependent in absolute numbers. Animating left forced layout on nearly every frame and thousands of paint records; transform did two or three layouts, all at load.",
          "source": "left       Layout  94 x   39 ms | Paint 10713 x   85 ms\ntransform  Layout   3 x    2 ms | Paint 211 x   11 ms"
        },
        {
          "type": "p",
          "text": "The second trap is **layout thrashing**. The browser batches style and layout work and runs it once before the next paint. But if your script writes a style and then reads a layout-dependent property such as `offsetWidth`, `getBoundingClientRect()` or `scrollTop`, the browser must run layout right now to answer. Do that in a loop and you force a full layout per iteration. The fix is mechanical: do all reads first, then all writes."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "thrash.html builds 3,000 cards and resizes them two ways. The interleaved version reads offsetWidth after the previous iteration wrote a width; the batched version reads everything first.",
          "source": "<!doctype html>\n<html>\n<head>\n  <meta charset=\"utf-8\">\n  <title>layout thrashing</title>\n  <style>.col { width: 50% } .card { padding: 4px; border: 1px solid #ccc }</style>\n</head>\n<body>\n  <div class=\"col\" id=\"col\"></div>\n  <script>\n    const N = 3000\n    const make = () => {\n      const col = document.getElementById('col')\n      col.innerHTML = ''\n      for (let i = 0; i < N; i++) col.insertAdjacentHTML('beforeend', '<div class=\"card\">card ' + i + '</div>')\n      return [...col.children]\n    }\n    const time = (label, fn) => {\n      const cards = make()\n      document.body.offsetHeight\n      const t = performance.now()\n      fn(cards)\n      document.body.offsetHeight\n      return label.padEnd(28) + (performance.now() - t).toFixed(1).padStart(8) + ' ms'\n    }\n    const interleaved = (cards) => {\n      for (const c of cards) c.style.width = (c.parentElement.offsetWidth / 2) + 'px'\n    }\n    const batched = (cards) => {\n      const w = cards.map((c) => c.parentElement.offsetWidth)\n      cards.forEach((c, i) => { c.style.width = (w[i] / 2) + 'px' })\n    }\n    window.__out = [time('read-write-read-write', interleaved), time('all reads, then all writes', batched)].join('\\n')\n  </script>\n</body>\n</html>"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output of node probe.mjs http://localhost:8080/s3/thrash.html. Same DOM, same result, two orders of operations; the ratio matters more than the absolute numbers.",
          "source": "read-write-read-write         3596.5 ms\nall reads, then all writes      14.8 ms"
        },
        {
          "type": "p",
          "text": "Promoting an element to its own layer (with `will-change: transform` or a 3D transform) is what lets the compositor move it without the main thread. It is not free. Each layer costs GPU memory and adds compositing work, so layers belong on things that animate, not on everything. DevTools has a Layers panel and a paint flashing overlay to check what you actually created."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: the cost of one forced layout",
          "text": "From the run above, interleaving took about 3,600 ms for 3,000 cards, roughly 1.2 ms per iteration, because each read forced a layout of a tree of 3,000 siblings. Batched, the browser laid out once, about 15 ms total, 0.005 ms per card. The tree size multiplies the cost: at 300 cards the same bug would cost about a hundred times less per iteration, which is why it hides on small test data and shows up in production."
        }
      ]
    },
    {
      "id": "event-loop-and-threads",
      "title": "The event loop, long tasks and workers",
      "blocks": [
        {
          "type": "p",
          "text": "The main thread runs one **task** at a time, to completion. Tasks come from queues: timers, input events, network callbacks, messages. After each task, the engine drains the **microtask queue** completely (promise reactions, `queueMicrotask`), and only then may the browser take a **rendering opportunity**, typically once per display refresh, where it runs `requestAnimationFrame` callbacks, then style, layout and paint. Then the next task."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "The loop in one picture. Input handlers are tasks. The browser can only paint between tasks, so a task that runs 400 ms means no paint and no input handling for 400 ms.",
          "source": "task (script, timer, input handler)\n  -> drain ALL microtasks (promises, queueMicrotask)\n  -> rendering opportunity (if due):  rAF callbacks -> style -> layout -> paint\n  -> next task"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "order.html. Synchronous code first, then microtasks in queue order, then the timer task. requestAnimationFrame waits for a rendering opportunity.",
          "source": "<!doctype html>\n<html>\n<head><meta charset=\"utf-8\"><title>event loop order</title></head>\n<body>\n  <script>\n    const log = []\n    log.push(1)\n    setTimeout(() => log.push(2), 0)\n    Promise.resolve().then(() => log.push(3))\n    queueMicrotask(() => log.push(4))\n    requestAnimationFrame(() => log.push('raf'))\n    log.push(5)\n    setTimeout(() => { window.__out = 'order: ' + log.join(', ') }, 200)\n  </script>\n</body>\n</html>"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output of node probe.mjs http://localhost:8080/s4/order.html. The relative position of the rAF callback against the timer can vary between runs, because it depends on when the next frame is scheduled; the order 1, 5, 3, 4 is fixed by the specification.",
          "source": "order: 1, 5, 3, 4, 2, raf"
        },
        {
          "type": "p",
          "text": "A task longer than 50 ms is a **long task**. The 50 ms line is how the Long Tasks API defines it: a task that long can delay the response to an input that arrives while it runs, so tasks should stay short. Responsiveness work is therefore the practice of chopping long tasks into pieces, yielding to the main thread between them (`scheduler.yield()` where supported, otherwise `setTimeout`), and moving CPU-bound work with no DOM access into a **Web Worker**, which has its own thread and event loop. Workers cannot touch the DOM, and messages are copied with structured clone unless you transfer an `ArrayBuffer`."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "worker.html sorts two million numbers on the main thread or in a worker, while a requestAnimationFrame loop records the worst gap between frames.",
          "source": "<!doctype html>\n<html>\n<head><meta charset=\"utf-8\"><title>main thread vs worker</title></head>\n<body>\n  <script>\n    const mode = location.hash.slice(1)\n    const heavy = () => {\n      const a = Float64Array.from({ length: 2_000_000 }, () => Math.random())\n      a.sort()\n      return a[0]\n    }\n    let worstGap = 0\n    let last = performance.now()\n    const tick = () => {\n      const now = performance.now()\n      worstGap = Math.max(worstGap, now - last)\n      last = now\n      if (!finished) requestAnimationFrame(tick)\n    }\n    requestAnimationFrame(tick)\n\n    let finished = false\n    const finish = (t0) => {\n      finished = true\n      const took = Math.round(performance.now() - t0)\n      requestAnimationFrame(() => {\n        const now = performance.now()\n        worstGap = Math.max(worstGap, now - last)\n        window.__out = mode + ': work took ' + took + ' ms, worst gap between frames ' + Math.round(worstGap) + ' ms'\n      })\n    }\n    setTimeout(() => {\n      const t0 = performance.now()\n      if (mode === 'main') {\n        heavy()\n        finish(t0)\n      } else {\n        const src = '(' + heavy.toString() + ')(); postMessage(\"done\")'\n        const worker = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })))\n        worker.onmessage = () => finish(t0)\n      }\n    }, 100)\n  </script>\n</body>\n</html>"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output of node probe.mjs for #main and #worker. The work takes about the same time in both. On the main thread nothing can be painted for the whole duration; with the worker, frames keep arriving.",
          "source": "main: work took 397 ms, worst gap between frames 407 ms\nworker: work took 413 ms, worst gap between frames 22 ms"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: yielding",
          "text": "web.dev's guidance on optimizing INP is to break long tasks up and yield between chunks, with setTimeout as the portable way to start a new task; scheduler.yield() is the purpose-built call where the browser has it, which is why the Lab 4 page checks for it before falling back. React uses the same idea internally: concurrent rendering slices work and lets urgent updates such as typing interrupt a transition, which is what startTransition and useDeferredValue opt a state update into."
        }
      ]
    },
    {
      "id": "core-web-vitals",
      "title": "Core Web Vitals: what they measure and how to collect them",
      "blocks": [
        {
          "type": "p",
          "text": "Three metrics make up the Core Web Vitals as of web.dev's vitals page, all at the Stable stage. **Largest Contentful Paint (LCP)** is when the largest image or text block in the viewport finishes rendering, a proxy for when the page looks loaded. **Interaction to Next Paint (INP)** observes every click, tap and key press during the visit and reports roughly the worst one; each interaction's latency runs from the input to the next frame that shows its result. **Cumulative Layout Shift (CLS)** adds up unexpected movement of visible elements. The published targets are LCP at 2.5 s or less, INP at 200 ms or less and CLS at 0.1 or less, judged at the 75th percentile of page loads, separately for mobile and desktop."
        },
        {
          "type": "table",
          "caption": "The three metrics in one place. The LCP split is the breakdown web.dev recommends for diagnosis, with guideline shares of 40, under 10, 40 and under 10 percent.",
          "head": [
            "Metric",
            "Good at p75",
            "What it is made of",
            "First place to look"
          ],
          "rows": [
            [
              "LCP",
              "2.5 s or less",
              "TTFB + resource load delay + resource load duration + element render delay",
              "What is the LCP element, and which of the four parts is largest"
            ],
            [
              "INP",
              "200 ms or less",
              "Input delay + handler processing + presentation delay",
              "Long tasks near the interaction, handler cost, size of the DOM update"
            ],
            [
              "CLS",
              "0.1 or less",
              "Sum of layout shift scores (impact fraction times distance fraction) in the worst session window",
              "Images without dimensions, late-injected content, font swaps"
            ]
          ]
        },
        {
          "type": "p",
          "text": "Lab tools measure none of this exactly the way users experience it. A lab run is one load on a simulated device with an empty cache and no interaction. That is excellent for debugging, because it is repeatable and comes with a trace, and it is the wrong tool to decide whether you pass. Lighthouse cannot measure INP at all because nobody clicks during its run; it reports Total Blocking Time (TBT), the sum of the part of each long task beyond 50 ms, as a lab proxy. Field data comes from real users: CrUX publishes a rolling 28-day aggregate for sites with enough traffic, and your own **real user monitoring (RUM)** gives you per-route, per-release detail."
        },
        {
          "type": "p",
          "text": "Everything in the labs is measured with the browser's own PerformanceObserver API, which is what the `web-vitals` library wraps. Reading it once demystifies the numbers: LCP comes from `largest-contentful-paint` entries (the last one before input wins), layout shifts from `layout-shift` entries, interactions from `event` entries that carry an `interactionId`, and long tasks from `longtask` entries."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "measure.mjs, the harness every lab uses. It injects the observers before page scripts run, loads the URL several times and prints the median of each metric. Read the observers function first; the rest is plumbing. Save it in the br-labs directory (Lab 1 has the setup).",
          "source": "import { chromium } from 'playwright'\n\n// Usage: node measure.mjs <url> [--cpu 4] [--runs 3] [--wait 2500] [--click '#btn']\nconst args = process.argv.slice(2)\nconst url = args[0]\nfunction opt(name, fallback) {\n  const i = args.indexOf(name)\n  if (i === -1) return fallback\n  return args[i + 1]\n}\nconst cpu = Number(opt('--cpu', 1))\nconst runs = Number(opt('--runs', 3))\nconst wait = Number(opt('--wait', 2500))\nconst click = opt('--click', '')\n\n// Runs in the page before any page script. Collects the same entries the web-vitals library uses.\nfunction observers() {\n  const m = { lcp: null, cls: 0, shifts: [], longTasks: [], events: [], fcp: 0 }\n  window.__m = m\n  function watch(type, callback, extra) {\n    new PerformanceObserver((list) => list.getEntries().forEach(callback)).observe({ type, buffered: true, ...extra })\n  }\n  watch('paint', (e) => {\n    if (e.name === 'first-contentful-paint') m.fcp = e.startTime\n  })\n  watch('largest-contentful-paint', (e) => {\n    m.lcp = { t: e.startTime, tag: 'none', url: e.url }\n    if (e.element) m.lcp.tag = e.element.tagName\n  })\n  watch('layout-shift', (e) => {\n    if (e.hadRecentInput) return\n    m.cls += e.value\n    let name = 'unknown'\n    if (e.sources.length && e.sources[0].node) name = e.sources[0].node.nodeName\n    m.shifts.push(e.value.toFixed(3) + ' ' + name)\n  })\n  watch('longtask', (e) => m.longTasks.push(e.duration))\n  watch(\n    'event',\n    (e) => {\n      if (e.interactionId) m.events.push(e.duration)\n    },\n    { durationThreshold: 16 },\n  )\n}\n\nfunction summarize() {\n  const nav = performance.getEntriesByType('navigation')[0]\n  const m = window.__m\n  const r = Math.round\n  let res = null\n  if (m.lcp && m.lcp.url) res = performance.getEntriesByName(m.lcp.url)[0]\n  const out = {\n    ttfb: r(nav.responseStart),\n    fcp: r(m.fcp),\n    lcp: 0,\n    lcpEl: 'none',\n    dcl: r(nav.domContentLoadedEventEnd),\n    load: r(nav.loadEventEnd),\n    cls: Number(m.cls.toFixed(3)),\n    tbt: r(m.longTasks.reduce((s, d) => s + Math.max(0, d - 50), 0)),\n    longTasks: m.longTasks.length,\n  }\n  if (m.lcp) {\n    out.lcp = r(m.lcp.t)\n    out.lcpEl = m.lcp.tag + ' ' + (m.lcp.url || '').split('/').pop()\n  }\n  if (res) {\n    out.lcpDelay = r(res.requestStart - nav.responseStart)\n    out.lcpLoad = r(res.responseEnd - res.requestStart)\n    out.lcpRender = r(m.lcp.t - res.responseEnd)\n  }\n  if (m.shifts.length) out.shifts = m.shifts.join(' | ')\n  if (m.events.length) out.interaction = r(Math.max(...m.events))\n  if (window.__custom) out.custom = window.__custom\n  return out\n}\n\nconst browser = await chromium.launch()\nconst results = []\nfor (let i = 0; i < runs; i++) {\n  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } })\n  if (cpu > 1) {\n    const cdp = await page.context().newCDPSession(page)\n    await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu })\n  }\n  await page.addInitScript(observers)\n  await page.goto(url, { waitUntil: 'load' })\n  if (click) {\n    await page.waitForTimeout(300)\n    await page.click(click)\n  }\n  await page.waitForTimeout(wait)\n  results.push(await page.evaluate(summarize))\n  await page.close()\n}\nawait browser.close()\n\n// Median of each numeric metric across runs; text fields come from the first run.\nconst median = (xs) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)]\nconst out = {}\nfor (const key of Object.keys(results[0])) {\n  const values = results.map((r) => r[key])\n  out[key] = values[0]\n  if (typeof values[0] === 'number') out[key] = median(values)\n}\nconsole.log(url.replace('http://localhost:8080', ''), JSON.stringify(out))"
        },
        {
          "type": "p",
          "text": "In production you would not hand-roll that. The `web-vitals` library handles the edge cases (back/forward cache restores, background tabs, the session-window rule for CLS) and gives you attribution, which tells you which element and which phase. The pattern is the same everywhere: collect, send with `navigator.sendBeacon` so the report survives the page being closed, then segment."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "RUM collection with web-vitals (not run here; the library is not installed in the lab directory). The attribution build adds fields such as the LCP element and the interaction target. sendBeacon queues a small POST that the browser delivers even while the page unloads.",
          "source": "import { onCLS, onINP, onLCP } from 'web-vitals/attribution'\n\nfunction report(metric: { name: string; value: number; id: string; rating: string }) {\n  const body = JSON.stringify({\n    name: metric.name,\n    value: metric.value,\n    rating: metric.rating,\n    id: metric.id,\n    route: location.pathname,\n    release: document.documentElement.dataset.release,\n  })\n  navigator.sendBeacon('/rum', body)\n}\n\nonCLS(report)\nonINP(report)\nonLCP(report)"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: why lab 98 and field poor can both be true",
          "text": "Suppose 70 percent of visits come from fast desktop connections with LCP of 1.2 s, and 30 percent from mid-range phones on 4G with LCP of 4.0 s. Sorting visits by LCP, the 75th percentile sits at the 75th position of 100, which falls inside the slow 30 percent (positions 71 to 100), so p75 is about 3.5 to 4.0 s, poor, even though most users are fine. A Lighthouse run on the developer's laptop reproduces the fast group and scores 98. The fix is not to chase the score but to reproduce the slow segment with CPU and network throttling and fix what it shows."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: what CrUX and Search Console do",
          "text": "Search Console's Core Web Vitals report and PageSpeed Insights both draw their field numbers from CrUX, which is a Chrome-only, opted-in, 28-day rolling aggregate, so an improvement you ship today takes weeks to show fully. That delay is the reason teams add their own RUM: it shows the effect of a release within hours and can be sliced by route, which CrUX cannot do for low-traffic pages."
        }
      ]
    },
    {
      "id": "loading-resources",
      "title": "Loading resources: hints, images and fonts",
      "blocks": [
        {
          "type": "p",
          "text": "Once you know what blocks what, resource loading is mostly about three decisions: **when the browser discovers** a resource, **what priority** it gets, and **how many bytes** it costs. Discovery is the one people miss. The preload scanner finds URLs in the HTML, but not URLs inside CSS (a `background-image`, a `@font-face` source) and not URLs created by JavaScript. Those requests start only after the CSS is downloaded and parsed, or after the script runs."
        },
        {
          "type": "list",
          "items": [
            "`rel=preload` tells the browser to fetch a specific resource now. Use it for late-discovered resources that you know are critical, such as a CSS background hero or the one font used above the fold. Preloading five things makes each of them slower, because they compete for the same bandwidth.",
            "`rel=preconnect` opens the DNS, TCP and TLS connection to an origin you will need soon, such as an image CDN. Use it for one or two origins; idle connections cost resources too.",
            "`fetchpriority=high` raises a single resource's priority among its peers. web.dev's LCP guidance is to set it on the likely LCP image and on at most one or two images, otherwise it stops helping.",
            "`loading=lazy` defers an image until layout says it is near the viewport. It is right for everything below the fold and wrong for the LCP image, because the request then waits for layout, which waits for CSS."
          ]
        },
        {
          "type": "p",
          "text": "For images the levers are format, dimensions and delivery. Use AVIF or WebP with a JPEG fallback through `picture`, offer several widths through `srcset`, and tell the browser the rendered width through `sizes` so it can choose before layout. Always put `width` and `height` attributes on the `img`, because browsers turn them into an aspect ratio and reserve space before the file arrives; that single habit prevents most image-driven layout shift."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "srcset.html, served at /s6/srcset.html. With 1600, 800 and 480 pixel candidates, sizes says: 100vw below 600 px viewport width, otherwise 800 px.",
          "source": "<!doctype html>\n<html>\n<head><meta charset=\"utf-8\"><title>srcset</title></head>\n<body>\n  <img id=\"hero\" src=\"/hero-800.png\"\n       srcset=\"/hero-480.png 480w, /hero-800.png 800w, /hero-1600.png 1600w\"\n       sizes=\"(max-width: 600px) 100vw, 800px\" width=\"1600\" height=\"800\" alt=\"\">\n  <picture>\n    <source type=\"image/avif\" srcset=\"/p.avif\">\n    <img id=\"pic\" src=\"/p.jpg\" width=\"400\" height=\"200\" alt=\"\">\n  </picture>\n  <script>\n    addEventListener('load', () => {\n      const img = document.getElementById('hero')\n      window.__out = 'viewport ' + innerWidth + 'px, dpr ' + devicePixelRatio + ' -> ' + img.currentSrc.split('/').pop()\n    })\n  </script>\n</body>\n</html>"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output of node probe.mjs http://localhost:8080/s6/srcset.html --width 400 and --width 1200. The browser chose a candidate from the sizes hint before it knew the layout. (All three files in this lab are copies of one PNG, so only the choice is meaningful, not the byte sizes. The two 404 lines in the raw console output come from the picture element, which points at placeholder files.)",
          "source": "viewport 400px, dpr 1 -> hero-480.png\nviewport 1200px, dpr 1 -> hero-800.png"
        },
        {
          "type": "p",
          "text": "Fonts have their own trap. The browser will not download a web font until it finds text that needs it, and the request is discovered through CSS, so it is late by construction. Until the font arrives the browser either hides text (`font-display: block`) or shows a fallback and swaps (`swap`). The swap is what shifts layout, because the fallback and the web font have different glyph widths and line heights. The standard remedies: self-host WOFF2, subset to the characters you use, preload only the one or two files used above the fold, and use a fallback font adjusted with `size-adjust`, `ascent-override` and `descent-override` so the swap moves almost nothing. `font-display: optional` avoids the swap entirely by keeping the fallback if the font misses a very short window."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "A font setup with a metric-adjusted fallback (not run; the override percentages are examples that must be measured per font pair, tools such as Capsize or the Next.js font loader compute them).",
          "source": "@font-face {\n  font-family: 'Inter';\n  src: url('/fonts/inter-var-latin.woff2') format('woff2');\n  font-weight: 100 900;\n  font-display: swap;\n}\n@font-face {\n  font-family: 'Inter Fallback';\n  src: local('Arial');\n  size-adjust: 107%;\n  ascent-override: 90%;\n  descent-override: 22%;\n}\nbody { font-family: 'Inter', 'Inter Fallback', sans-serif; }"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: what the LCP guidance says",
          "text": "web.dev's Optimize LCP article tells you not to lazy-load the LCP image, to set fetchpriority=high on it, and to avoid hiding it from the preload scanner (for example behind a CSS background or client-side rendering). Lab 2 measures all three on one page, so you see each cost in milliseconds rather than taking it on authority."
        }
      ]
    },
    {
      "id": "rendering-strategies",
      "title": "Rendering strategies: CSR, SSR, SSG, ISR, streaming and Server Components",
      "blocks": [
        {
          "type": "p",
          "text": "Where HTML gets built is the biggest structural choice a frontend makes, and it moves LCP, INP and cost. **Client-side rendering (CSR)** ships an empty shell and a JavaScript bundle; the browser downloads the bundle, runs it, fetches data, then builds the DOM. TTFB is excellent, first paint is late, and everything waits on JavaScript. **Server-side rendering (SSR)** builds the HTML per request, so content appears with the first response, at the price of server compute, a slower TTFB, and a **hydration** step where the client framework re-runs the components to attach handlers. **Static generation (SSG)** builds HTML at build time and serves files from a CDN, the fastest and cheapest delivery for content that does not vary. **Incremental static regeneration (ISR)** keeps static pages but rebuilds them in the background after a time or on demand, so a catalogue that changes a few times a day does not need a full rebuild."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "The same three-item page built three ways. app-csr.js fetches its data in the browser; ssr.html already contains the content and only needs the script for behaviour. Both scripts are served with 300 ms of delay, and the data request takes 500 ms.",
          "source": "<!doctype html>\n<html>\n<head><meta charset=\"utf-8\"><title>csr</title><script src=\"/d300/app-csr.js\" defer></script></head>\n<body><div id=\"root\"></div></body>\n</html>\n\n// Client-side rendering: the browser needs the bundle, then the data, then it builds the page.\nfetch('/d500/data.json')\n  .then((r) => r.json())\n  .then((d) => {\n    document.getElementById('root').innerHTML = '<h1>' + d.title + '</h1><ul>' + d.items.map((i) => '<li>' + i + '</li>').join('') + '</ul>'\n  })\n\n<!doctype html>\n<html>\n<head><meta charset=\"utf-8\"><title>ssr</title><script src=\"/d300/app-ssr.js\" defer></script></head>\n<body><div id=\"root\"><h1>Pricing</h1><ul><li>Free</li><li>Team</li><li>Enterprise</li></ul><button id=\"buy\">Buy</button></div></body>\n</html>\n\n// Hydration stand-in: the HTML is already on screen, but handlers attach only after this runs.\nconst end = performance.now() + 500\nwhile (performance.now() < end);\ndocument.getElementById('buy').addEventListener('click', () => (window.__hydratedClick = true))\nwindow.__hydratedAt = Math.round(performance.now())"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output of measure.mjs for /s7/csr.html and /s7/ssr.html (median of 5). CSR waits for bundle plus data (about 840 ms to the first paint of content). SSR paints at 24 ms, but its script spends 450 ms of blocking time, the hydration-shaped cost that shows up in INP and TBT. Hydration here is a stand-in: a 500 ms busy loop, not a real framework.",
          "source": "/s7/csr.html  {\"ttfb\":3,\"fcp\":840,\"lcp\":840,\"lcpEl\":\"H1 \",\"dcl\":315,\"load\":315,\"cls\":0,\"tbt\":0,\"longTasks\":0}\n/s7/ssr.html  {\"ttfb\":3,\"fcp\":24,\"lcp\":24,\"lcpEl\":\"H1 \",\"dcl\":814,\"load\":814,\"cls\":0,\"tbt\":450,\"longTasks\":1}"
        },
        {
          "type": "p",
          "text": "The hydration gap is the failure mode of SSR. The page looks ready because the HTML is on screen, but until the bundle downloads and runs, nothing responds. The next demo makes the gap visible: a button is in the HTML, its handler is attached by a script that arrives late, and a click at 400 ms is simply lost."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "hydrate.html programmatically clicks the button at 400 ms and again at 2000 ms.",
          "source": "<!doctype html>\n<html>\n<head><meta charset=\"utf-8\"><title>hydration gap</title><script src=\"/d900/app-ssr.js\" defer></script></head>\n<body><div id=\"root\"><h1>Pricing</h1><button id=\"buy\">Buy</button></div>\n<script>\n  setTimeout(() => { document.getElementById('buy').click(); window.__early = !!window.__hydratedClick }, 400)\n  setTimeout(() => { document.getElementById('buy').click(); window.__out = 'click at 400 ms handled: ' + window.__early + ', click at 2000 ms handled: ' + !!window.__hydratedClick + ', hydrated at ' + window.__hydratedAt + ' ms' }, 2000)\n</script></body>\n</html>"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output of node probe.mjs http://localhost:8080/s7/hydrate.html. The first click found no handler. (Had the main thread been busy hydrating at the time, a real browser would queue the click and handle it late, which is the same experience seen as input delay.)",
          "source": "click at 400 ms handled: false, click at 2000 ms handled: true, hydrated at 1415 ms"
        },
        {
          "type": "p",
          "text": "**Streaming** attacks the other SSR cost: waiting for the slowest data before sending anything. The server flushes the shell immediately and sends slower parts as they resolve. HTTP/1.1 chunked transfer and HTTP/2 both support this; frameworks wrap it (React's Suspense boundaries, Next.js loading states). The demo below does it with plain Node so you see the mechanism without a framework."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "stream-server.mjs on port 8081. /blocking renders everything and then sends; /stream writes the shell at once and ends the response after the 700 ms query.",
          "source": "import http from 'node:http'\n\nconst shell = '<!doctype html><meta charset=\"utf-8\"><title>stream</title><h1>Product page</h1><p>Shell: header and title.</p>'\nconst slow = '<section><h2>Reviews</h2><p>Loaded after a 700 ms query.</p></section>'\n\nhttp\n  .createServer((req, res) => {\n    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' })\n    if (req.url === '/blocking') {\n      // Render everything, then send: nothing reaches the browser until the slow query finishes.\n      setTimeout(() => res.end(shell + slow), 700)\n    } else {\n      // Flush the shell now, stream the slow part when it resolves.\n      res.write(shell)\n      setTimeout(() => res.end(slow), 700)\n    }\n  })\n  .listen(8081, () => console.log('stream server on 8081'))"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output of measure.mjs for /blocking and /stream, TTFB and first contentful paint in ms. Blocking pays 700 ms before the first byte; streaming paints the shell at 16 ms while the slow part is still being produced.",
          "source": "/blocking  {\"ttfb\":704,\"fcp\":732,\"lcp\":732,\"lcpEl\":\"H1 \",\"dcl\":716,\"load\":716,\"cls\":0,\"tbt\":0,\"longTasks\":0}\n/stream  {\"ttfb\":2,\"fcp\":16,\"lcp\":16,\"lcpEl\":\"H1 \",\"dcl\":704,\"load\":704,\"cls\":0,\"tbt\":0,\"longTasks\":0}"
        },
        {
          "type": "p",
          "text": "**React Server Components (RSC)** change what gets hydrated at all. A server component runs only on the server, can read a database directly, and its code never ships to the browser; only components marked `use client` are bundled and hydrated. Props crossing from server to client components must be serializable, so you cannot pass an inline function. Mutations go through server actions marked `use server`. The cost is a harder mental model, caching at several layers, and server infrastructure. The sensible adoption is route by route: server components by default, client components only at interactive leaves, a Suspense boundary with a fixed-size fallback around slow data so it streams without shifting layout."
        },
        {
          "type": "code",
          "lang": "tsx",
          "caption": "A server-component page in the Next.js App Router (not run here; this lab directory has no Next.js). The revalidate export is the ISR knob in Next.js, regenerating the page at most once per hour. The onAdd prop is a server action, which is serializable; an inline closure over db would fail at the boundary.",
          "source": "import { Suspense } from 'react'\nimport { AddToCart } from './AddToCart'\nimport { db } from '@/lib/db'\n\nexport const revalidate = 3600\n\nexport default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {\n  const { id } = await params\n  const item = await db.item.findUnique({ where: { id } })\n  if (!item) return null\n\n  async function add() {\n    'use server'\n    await db.cart.add(item.id)\n  }\n\n  return (\n    <>\n      <h1>{item.name}</h1>\n      <AddToCart label=\"Add to cart\" onAdd={add} />\n      <Suspense fallback={<div style={{ height: 240 }} />}>\n        <Reviews itemId={item.id} />\n      </Suspense>\n    </>\n  )\n}"
        },
        {
          "type": "table",
          "caption": "How I would choose for a shop. The right answer is per route, not per site.",
          "head": [
            "Route",
            "Strategy",
            "Why",
            "Watch"
          ],
          "rows": [
            [
              "Marketing pages",
              "SSG on a CDN",
              "Content changes rarely; best TTFB and LCP; cheapest",
              "Stale until rebuild; no personalisation in HTML"
            ],
            [
              "Product pages",
              "ISR or SSG with on-demand revalidation",
              "Changes a few times a day; CDN speed with fresh data",
              "Invalidation correctness; price at checkout must come from a live call"
            ],
            [
              "Account area",
              "CSR behind auth, or SSR with streaming",
              "No SEO need; per-user data",
              "CSR first-render cost; SSR hydration gap"
            ]
          ]
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: why CSR LCP is the sum of three waits",
          "text": "In the CSR demo the bundle takes 300 ms, then the data request starts and takes 500 ms, so content appears at about 300 + 500 = 800 ms plus a few milliseconds of rendering, which matches the measured 840 ms. The waits are sequential because the data request cannot start until the script runs. SSR removes the second wait, and in the demo the first paint dropped to 24 ms. The price shows up elsewhere: 450 ms of main-thread blocking time while the page looks finished."
        }
      ]
    },
    {
      "id": "bundles-and-splitting",
      "title": "JavaScript bundles: measuring, splitting and tree shaking",
      "blocks": [
        {
          "type": "p",
          "text": "JavaScript costs three times: download, parse and compile, and execute. On a mid-range phone parse and execute usually cost more than the network, and all of it runs on the main thread, so a big bundle shows up in TBT and INP, not just load time. The strategy has three parts. **Measure** what is inside the bundle before touching anything, with an analyzer such as the esbuild metafile, `source-map-explorer` or the Vite and webpack visualizers. **Split** so the first load carries only what the first route needs, using dynamic `import()` for routes and for heavy components behind interaction. **Shake** unused code, which works only on ES modules that bundlers can analyse statically and on packages that declare `sideEffects: false`."
        },
        {
          "type": "p",
          "text": "Whole-library imports are the most common waste. `import _ from 'lodash'` pulls in lodash's CommonJS build, which bundlers cannot tree shake, because any property of `_` might be used. Importing the one function from its own module, or using the ES-module build `lodash-es` with a named import, lets the bundler keep only what is used. The next script proves it with a real bundler."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Setup and the three variants. Each file imports debounce a different way and logs it so the bundler cannot drop it. esbuild is the bundler here only because it is fast to install; webpack, Rollup and Vite make the same distinction.",
          "source": "mkdir bundles && cd bundles\nnpm init -y && npm pkg set type=module\nnpm i esbuild lodash lodash-es\nprintf \"import _ from 'lodash'\\nexport const search = (run) => _.debounce(run, 250)\\nconsole.log(search)\\n\" > default.js\nprintf \"import debounce from 'lodash/debounce.js'\\nexport const search = (run) => debounce(run, 250)\\nconsole.log(search)\\n\" > path.js\nprintf \"import { debounce } from 'lodash-es'\\nexport const search = (run) => debounce(run, 250)\\nconsole.log(search)\\n\" > named.js\nfor f in default path named; do\n  npx esbuild $f.js --bundle --minify --outfile=out/$f.js --log-level=error\n  printf \"%-10s %6d bytes minified\\n\" $f $(wc -c < out/$f.js)\ndone"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output (esbuild with lodash 4 and lodash-es installed from npm at the time of the run). The default import is about 25 times larger than either targeted import, for the same behaviour.",
          "source": "default     73837 bytes minified\npath         3511 bytes minified\nnamed        2921 bytes minified"
        },
        {
          "type": "p",
          "text": "Splitting is one line of code and one flag. A dynamic `import()` tells the bundler to emit a separate chunk that is fetched on demand. The trade-offs are real: too many small chunks create request waterfalls and lose compression, and lazy loading moves the cost to interaction time, where a user who clicks and waits feels it as bad INP. The usual compromise is to prefetch the chunk likely to be needed next, for example on link hover or when the browser is idle."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "A click handler that loads a chart on demand, and the esbuild splitting build. Notice the two output files: a tiny entry and a separate chunk that holds the chart code and its debounce dependency.",
          "source": "printf \"const chart = () => import('./chart.js')\\ndocument.getElementById('tab').onclick = async () => (await chart()).draw()\\n\" > split.js\nprintf \"import { debounce } from 'lodash-es'\\nexport const draw = () => debounce(() => 1, 5)\\n\" > chart.js\nnpx esbuild split.js --bundle --minify --splitting --format=esm --outdir=out-split --log-level=error\nls -l out-split | awk 'NR>1{print $5, $9}'"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. The entry is 108 bytes; the chart chunk (hash in the name changes) loads only when the tab is clicked.",
          "source": "2916 chart-4PKLDPC7.js\n108 split.js"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: budgets in CI",
          "text": "Teams that keep bundles small do it with a budget that fails the build, not with a one-off cleanup. Lighthouse CI supports performance budgets and assertions, and bundlers print size warnings. Pick a budget from the route's measured critical path, not a round number, and make growth a visible diff in the pull request."
        }
      ]
    },
    {
      "id": "http-caching-and-bfcache",
      "title": "HTTP caching, CDNs and the back/forward cache",
      "blocks": [
        {
          "type": "p",
          "text": "The fastest request is the one that never happens. Caching splits resources by how their URLs behave. A file whose name contains a content hash, such as `app.3f9a1c.js`, never changes at that URL, so it can be cached for a year with `Cache-Control: public, max-age=31536000, immutable`. A deploy produces new filenames, so there is nothing to invalidate. The HTML entry point has a stable URL and points at those hashed files, so it must be revalidated: `Cache-Control: no-cache` means store it but check with the server before using it, with an `ETag` so an unchanged page costs a 304 with no body. Marking the HTML long-lived is the classic incident: users keep an old document that references assets which a new deploy removed."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "cache-server.mjs on port 8082. It serves the HTML with no-cache and an ETag, a hashed asset as immutable, and an API route with the shared-cache directives. A 304 is returned when If-None-Match matches.",
          "source": "import http from 'node:http'\nimport { createHash } from 'node:crypto'\n\nconst html = '<!doctype html><meta charset=\"utf-8\"><title>shop</title><script src=\"/assets/app.3f9a1c.js\" defer></script><p>version 1</p>'\nconst js = 'console.log(\"app 3f9a1c\")'\nconst etag = (body) => '\"' + createHash('sha1').update(body).digest('hex').slice(0, 12) + '\"'\n\nhttp\n  .createServer((req, res) => {\n    const send = (body, type, cache) => {\n      const tag = etag(body)\n      if (req.headers['if-none-match'] === tag) {\n        res.writeHead(304, { etag: tag, 'cache-control': cache })\n        return res.end()\n      }\n      res.writeHead(200, { 'content-type': type, etag: tag, 'cache-control': cache })\n      res.end(body)\n    }\n    if (req.url === '/') send(html, 'text/html', 'no-cache')\n    else if (req.url === '/bad') send(html, 'text/html', 'public, max-age=31536000, immutable')\n    else if (req.url === '/assets/app.3f9a1c.js') send(js, 'text/javascript', 'public, max-age=31536000, immutable')\n    else if (req.url === '/api/price') send('{\"price\":42}', 'application/json', 'public, max-age=0, s-maxage=300, stale-while-revalidate=60')\n    else res.writeHead(404).end()\n  })\n  .listen(8082, () => console.log('cache server on 8082'))"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Start the server, then look at the headers and replay the ETag.",
          "source": "node cache-server.mjs &\ncurl -sI localhost:8082/\ncurl -sI localhost:8082/assets/app.3f9a1c.js\ncurl -sI -H 'If-None-Match: \"<etag from the first call>\"' localhost:8082/"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. The HTML revalidates; the asset is immutable for a year; the replayed ETag returns 304 Not Modified.",
          "source": "$ curl -sI localhost:8082/\nHTTP/1.1 200 OK\r\netag: \"f5ad87821a3d\"\r\ncache-control: no-cache\r\n\n$ curl -sI localhost:8082/assets/app.3f9a1c.js\nHTTP/1.1 200 OK\r\netag: \"72dfdc947893\"\r\ncache-control: public, max-age=31536000, immutable\r\n\n$ curl -sI -H 'If-None-Match: \"f5ad87821a3d\"' localhost:8082/\nHTTP/1.1 304 Not Modified\r\netag: \"f5ad87821a3d\"\r\ncache-control: no-cache\r"
        },
        {
          "type": "p",
          "text": "For shared data behind a CDN, `s-maxage` sets the CDN's lifetime separately from the browser's `max-age`, and `stale-while-revalidate` lets the cache serve a stale copy while it refreshes in the background, which bounds staleness without making anyone wait. Per-user responses get `private` or `no-store`, and `Vary` must name every request header that changes the response, or one user's variant is served to another. Invalidation of content that must change now is done by purging by tag (surrogate keys) rather than by path or everything, because a purge-all sends the whole traffic at the origin at once. Purges propagate in seconds, not instantly, so a value like the final price at checkout should come from an uncached call."
        },
        {
          "type": "p",
          "text": "The **back/forward cache (bfcache)** is browser-side caching of a whole page. When the user navigates away, the browser can freeze the page in memory, with its DOM, JavaScript heap and scroll position, and restore it instantly on Back or Forward, without a network request or re-render. A restored page does not fire `load` or `DOMContentLoaded` again; it fires `pageshow` with `event.persisted` set to true. Eligibility rules vary between browsers and change between versions, which is why you check with DevTools (Application, Back/forward cache, Test back/forward cache) and, where supported, `performance.getEntriesByType('navigation')[0].notRestoredReasons`, rather than guessing."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "bfcache.mjs. Playwright disables the bfcache by default, and headless Chromium needs the new headless mode (channel chromium) for it to work. The page object marker survives only if the page was restored from the cache rather than reloaded. waitUntil commit is needed because a restore never fires load.",
          "source": "import { chromium } from 'playwright'\n\n// Playwright disables the back/forward cache by default; this flag removal turns it back on.\nconst browser = await chromium.launch({ channel: 'chromium', ignoreDefaultArgs: ['--disable-back-forward-cache'] })\nconst page = await browser.newPage()\nawait page.goto('http://localhost:8080/s9/' + process.argv[2])\nawait page.evaluate(() => (window.marker = 'original page object'))\nawait page.goto('http://localhost:8080/s9/b.html')\nawait page.goBack({ waitUntil: 'commit' })\nawait page.waitForTimeout(500)\nconsole.log(process.argv[2], 'after back:', await page.evaluate(() => window.marker || 'marker gone: page was reloaded'))\nawait browser.close()"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output of node bfcache.mjs a.html and node bfcache.mjs unload.html with Chromium 161 on macOS. Both pages were restored. A page with an unload handler was also restored here, so on this desktop build an unload listener alone did not block the cache; other browsers and Chrome on Android have treated unload as a blocker, so test your target browsers rather than relying on this one result.",
          "source": "a.html after back: original page object\nunload.html after back: original page object"
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "The safe pattern for flushing data and refreshing stale state. visibilitychange fires on tab switch, navigation and mobile backgrounding, where unload often does not; pageshow with persisted is the hook to refresh anything that went stale while frozen (not run here).",
          "source": "document.addEventListener('visibilitychange', () => {\n  if (document.visibilityState === 'hidden') navigator.sendBeacon('/rum', JSON.stringify(queue))\n})\n\naddEventListener('pageshow', (event) => {\n  if (event.persisted) refreshCartBadge()\n})"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: what the bfcache guidance recommends",
          "text": "web.dev's bfcache article recommends avoiding unload handlers (Chrome has deprecated the event, and it makes pages ineligible in Firefox) in favour of pagehide, and being careful with Cache-Control: no-store on the main document, since support for restoring such pages differs between browsers and versions. It also describes the pageshow persisted flag for refreshing stale data and notRestoredReasons, a Chrome API that reports why a page was not restored."
        }
      ]
    },
    {
      "id": "lab-1-blocking",
      "title": "Lab 1: Render-blocking CSS and parser-blocking scripts",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 1 logistics",
          "text": "About 30 minutes. Needs Node 20 and a terminal. Run time of the measurements is a few seconds each. This lab also sets up the br-labs directory that Labs 2 to 5 reuse. Every command ran on macOS with Playwright 1.66.1 and Chromium 161."
        },
        {
          "type": "p",
          "text": "Goal: see with numbers that a stylesheet holds back first paint, that a classic script stops the parser and also waits for pending CSS, that defer and async change when the script runs but not when the page paints, and that inlining critical CSS is what moves first paint. You will observe first contentful paint (FCP), DOMContentLoaded and the moment the script ran."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Create the directory and install Playwright with its Chromium build. Save server.mjs, measure.mjs and probe.mjs from this guide into it. The server serves ./site and treats a /d800/ path prefix as an 800 ms delay, which stands in for a slow network.",
            "Create site/lab1.css, site/widget.js and the four pages below. widget.js records when it ran and whether the h1 had been parsed yet.",
            "Start the server in one terminal with node server.mjs.",
            "In another terminal run measure.mjs on each page. It loads each page five times and prints medians.",
            "Compare the four rows: fcp, dcl and the custom scriptRanAt and h1Parsed values."
          ]
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Setup. server.mjs is shown in the next block; measure.mjs is in the Core Web Vitals section.",
          "source": "mkdir br-labs && cd br-labs\nnpm init -y && npm pkg set type=module\nnpm i playwright\nnpx playwright install chromium\nmkdir -p site/lab1"
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "server.mjs. Delay prefix: /d600/widget.js is site/widget.js after 600 ms. Cache-Control is no-store so every run is cold.",
          "source": "import http from 'node:http'\nimport { readFile } from 'node:fs/promises'\nimport { extname, join } from 'node:path'\n\nconst root = join(process.cwd(), 'site')\nconst types = {\n  '.html': 'text/html; charset=utf-8',\n  '.css': 'text/css',\n  '.js': 'text/javascript',\n  '.json': 'application/json',\n  '.png': 'image/png',\n}\n\n// /d600/hero.png serves site/hero.png after a 600 ms delay.\n// The delay prefix lets one static folder stand in for slow networks and slow origins.\nhttp\n  .createServer(async (req, res) => {\n    let path = new URL(req.url, 'http://x').pathname\n    let delay = 0\n    const m = path.match(/^\\/d(\\d+)(\\/.*)$/)\n    if (m) {\n      delay = Number(m[1])\n      path = m[2]\n    }\n    if (path.endsWith('/')) path += 'index.html'\n    try {\n      const body = await readFile(join(root, path))\n      setTimeout(() => {\n        res.writeHead(200, { 'content-type': types[extname(path)] || 'application/octet-stream', 'cache-control': 'no-store' })\n        res.end(body)\n      }, delay)\n    } catch {\n      res.writeHead(404).end('not found')\n    }\n  })\n  .listen(8080, () => console.log('serving http://localhost:8080'))"
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "probe.mjs. Loads a page, waits, prints whatever the page stored in window.__out. Used by the concept sections and by labs 1 and 4.",
          "source": "import { chromium } from 'playwright'\n\n// Usage: node probe.mjs <url> [--wait 1500] [--width 400] [--cpu 1]\n// Loads the page, waits, then prints whatever the page left in window.__out.\nconst args = process.argv.slice(2)\nfunction opt(name, fallback) {\n  const i = args.indexOf(name)\n  if (i === -1) return fallback\n  return args[i + 1]\n}\nconst browser = await chromium.launch()\nconst page = await browser.newPage({ viewport: { width: Number(opt('--width', 1200)), height: 800 } })\nif (Number(opt('--cpu', 1)) > 1) {\n  const cdp = await page.context().newCDPSession(page)\n  await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(opt('--cpu', 1)) })\n}\npage.on('console', (m) => console.log(m.text()))\nawait page.goto(args[0], { waitUntil: 'load' })\nawait page.waitForTimeout(Number(opt('--wait', 1500)))\nconsole.log(await page.evaluate(() => window.__out || '(page set no window.__out)'))\nawait browser.close()"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "site/lab1.css and site/widget.js",
          "source": "h1 { font: 700 40px system-ui; margin: 40px }\np { font: 18px system-ui; margin: 0 40px }\np { color: rgb(120, 0, 0) }\n\n/* site/widget.js */\nwindow.__custom = { scriptRanAt: Math.round(performance.now()), h1Parsed: !!document.querySelector('h1') }"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "site/lab1/sync.html: a classic script after a stylesheet. defer.html and async.html are identical except for the attribute on the script tag.",
          "source": "<!doctype html>\n<html>\n<head>\n  <meta charset=\"utf-8\">\n  <title>lab 1 sync</title>\n  <link rel=\"stylesheet\" href=\"/d800/lab1.css\">\n  <script src=\"/d600/widget.js\"></script>\n</head>\n<body>\n  <h1>Pricing</h1>\n  <p>Plain text that needs only the stylesheet.</p>\n</body>\n</html>"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "site/lab1/critical.html: the CSS needed for the first view is inlined, the full stylesheet loads with media=print and switches to all on load, and the script is deferred.",
          "source": "<!doctype html>\n<html>\n<head>\n  <meta charset=\"utf-8\">\n  <title>lab 1 critical</title>\n  <style>h1 { font: 700 40px system-ui; margin: 40px } p { font: 18px system-ui; margin: 0 40px }</style>\n  <link rel=\"stylesheet\" href=\"/d800/lab1.css\" media=\"print\" onload=\"this.media='all'\">\n  <script src=\"/d600/widget.js\" defer></script>\n</head>\n<body>\n  <h1>Pricing</h1>\n  <p>Plain text that needs only the stylesheet.</p>\n</body>\n</html>"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Generate the two attribute variants and run all four.",
          "source": "cd site/lab1\nsed 's|widget.js\"></script>|widget.js\" defer></script>|' sync.html > defer.html\nsed 's|widget.js\"></script>|widget.js\" async></script>|' sync.html > async.html\ncd ../..\nnode server.mjs &\nfor v in sync defer async critical; do node measure.mjs http://localhost:8080/lab1/$v.html --runs 5 --wait 500; done"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output (trimmed to the fields that matter; times in ms and machine-dependent, the pattern is not). Read it row by row. sync: script ran at about FCP, h1 not yet parsed. defer: h1 parsed, ran before DCL, FCP unchanged. async: DCL at 9 ms because the parser was never held, but FCP still waits for the CSS. critical: FCP 24 ms.",
          "source": "/lab1/sync.html {\"fcp\":832,\"dcl\":824,\"custom\":{\"scriptRanAt\":835,\"h1Parsed\":false}}\n/lab1/defer.html {\"fcp\":832,\"dcl\":817,\"custom\":{\"scriptRanAt\":820,\"h1Parsed\":true}}\n/lab1/async.html {\"fcp\":828,\"dcl\":9,\"custom\":{\"scriptRanAt\":638,\"h1Parsed\":true}}\n/lab1/critical.html {\"fcp\":24,\"dcl\":617,\"custom\":{\"scriptRanAt\":632,\"h1Parsed\":true}}"
        },
        {
          "type": "p",
          "text": "What to conclude. FCP is about 830 ms in the first three rows because the 800 ms stylesheet is render-blocking, whatever you do to the script. The sync script ran at roughly the same time as the CSS arrived even though the script itself took 600 ms: it had to wait for the earlier stylesheet. In the async row the script ran at about 600 ms and DOMContentLoaded fired at 9 ms, so async moves script work out of the way of parsing, but paint is still held by CSS. Only the critical row, where nothing render-blocking remains in the head, paints at 24 ms."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: reading the max, not the sum",
          "text": "Render-blocking resources overlap. The stylesheet takes 800 ms and the script 600 ms, started together, so the page is not blocked for 800 + 600 = 1,400 ms but for max(800, 600) = 800 ms. Check it against the table: FCP 832 ms. Removing the script (the smaller number) would change nothing for paint; removing the stylesheet from the critical path, as critical.html does, moves FCP to 24 ms."
        },
        {
          "type": "p",
          "text": "**Break it on purpose.** The media=print trick has a sharp edge. In critical.html, delete the onload attribute from the link tag, as if a teammate tidied away what looked like a stray handler, and reload. The page paints fast, but the stylesheet never applies."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Create the broken page and inspect the computed style. style-check.js (site/lab1/style-check.js) reads the paragraph colour and the stylesheet media attribute 1.2 s after load; the stylesheet sets the colour to dark red. The broken page is critical.html with the onload attribute removed.",
          "source": "sed 's| onload=\"this.media=.all.\"||; s|</head>|  <script src=\"/lab1/style-check.js\"></script>\\n</head>|' site/lab1/critical.html > site/lab1/broken.html\nsed 's|</head>|  <script src=\"/lab1/style-check.js\"></script>\\n</head>|' site/lab1/critical.html > site/lab1/critical-check.html\nnode probe.mjs http://localhost:8080/lab1/critical-check.html --wait 2000\nnode probe.mjs http://localhost:8080/lab1/broken.html --wait 2000"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "style-check.js, then real output. First line: the working page switched the stylesheet to media=all and the colour applied. Second line: the broken page left media=print, so the whole stylesheet is ignored on screen.",
          "source": "addEventListener('load', () => {\n  setTimeout(() => {\n    const sheet = document.querySelector('link[rel=stylesheet]')\n    window.__out = 'paragraph colour ' + getComputedStyle(document.querySelector('p')).color + ', stylesheet media=' + sheet.media\n  }, 1200)\n})\n\n--- output ---\nparagraph colour rgb(120, 0, 0), stylesheet media=all\nparagraph colour rgb(0, 0, 0), stylesheet media=print"
        },
        {
          "type": "p",
          "text": "Symptom: fast paint, wrong styles, no error in the console. Cause: media=print makes the browser fetch the stylesheet at low priority without blocking render, and the onload handler is the only thing that flips it to all. Fix: restore the handler, and add a noscript fallback with a plain stylesheet link for users without JavaScript. The general lesson is that every performance trick that defers CSS needs a test that checks the styles actually applied, because the failure is silent."
        },
        {
          "type": "p",
          "text": "Cleanup: stop the server with kill %1 (or Ctrl-C in its terminal). Keep the br-labs directory for the next labs."
        }
      ]
    },
    {
      "id": "lab-2-lcp",
      "title": "Lab 2: Take a hero image from 932 ms to 628 ms LCP",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 2 logistics",
          "text": "About 25 minutes. Needs the br-labs directory from Lab 1 and the server running. The hero is a 2 MB random-noise PNG served with a 600 ms delay, so image load time is fixed and visible; the stylesheet has a 300 ms delay."
        },
        {
          "type": "p",
          "text": "Goal: break LCP into its four parts on five variants of the same page, and see which part each fix removes. The measure.mjs output already includes lcpDelay (request start minus first byte), lcpLoad (download) and lcpRender (done to painted)."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Generate the hero image: node make-hero.mjs (script below). Save site/lab2.css.",
            "Create the five pages: background.html (hero as CSS background), img.html (img tag), lazy.html (img with loading=lazy), preload.html (CSS background plus a preload link with fetchpriority high), img-high.html (img with fetchpriority high and a preload).",
            "Run measure.mjs for each, five runs.",
            "Write down for each variant which of lcpDelay, lcpLoad, lcpRender changed against background.html and why."
          ]
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "make-hero.mjs. Writes a valid PNG of random pixels with Node built-ins only. Pass width, height and an output path; the defaults produce site/hero.png.",
          "source": "import { writeFileSync } from 'node:fs'\nimport { deflateSync } from 'node:zlib'\nimport { randomBytes } from 'node:crypto'\n\n// An RGB PNG of random noise (default 1200x600, about 2 MB), so it cannot be compressed away.\nconst W = Number(process.argv[2] || 1200), H = Number(process.argv[3] || 600)\nconst raw = Buffer.alloc((W * 3 + 1) * H)\nfor (let y = 0; y < H; y++) randomBytes(W * 3).copy(raw, y * (W * 3 + 1) + 1)\nconst crcTable = Array.from({ length: 256 }, (_, n) => {\n  let c = n\n  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1\n  return c >>> 0\n})\nconst crc = (b) => (b.reduce((c, x) => crcTable[(c ^ x) & 255] ^ (c >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0\nconst chunk = (type, data) => {\n  const len = Buffer.alloc(4); len.writeUInt32BE(data.length)\n  const td = Buffer.concat([Buffer.from(type), data])\n  const c = Buffer.alloc(4); c.writeUInt32BE(crc(td))\n  return Buffer.concat([len, td, c])\n}\nconst ihdr = Buffer.alloc(13)\nihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2\nwriteFileSync(process.argv[4] || 'site/hero.png', Buffer.concat([\n  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),\n  chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),\n]))"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "site/lab2.css, background.html and preload.html. The other pages differ only in how the hero is expressed (see the step list).",
          "source": "body { margin: 0; font: 18px system-ui }\n.hero { width: 1200px; height: 600px; background: url(/d600/hero.png) center / cover }\nimg.hero { display: block }\n\n<!doctype html>\n<html>\n<head>\n  <meta charset=\"utf-8\">\n  <title>lab 2 background</title>\n  <link rel=\"stylesheet\" href=\"/d300/lab2.css\">\n</head>\n<body>\n  <div class=\"hero\"></div>\n</body></html>\n\n<!doctype html>\n<html>\n<head>\n  <meta charset=\"utf-8\">\n  <title>lab 2 preload</title>\n  <link rel=\"stylesheet\" href=\"/d300/lab2.css\">\n  <link rel=\"preload\" href=\"/d600/hero.png\" as=\"image\" fetchpriority=\"high\">\n</head>\n<body>\n  <div class=\"hero\"></div>\n</body></html>"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Generate the image and run the variants.",
          "source": "node make-hero.mjs\nfor v in background img lazy preload img-high; do\n  node measure.mjs http://localhost:8080/lab2/$v.html --runs 5 --wait 800\ndone"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output (median of 5; ms). Read lcpDelay first. background and lazy both show about 311 ms of load delay: that is the 300 ms CSS wait. img and preload show 7 to 11 ms. lcpLoad is 605 everywhere because the image takes 600 ms by construction.",
          "source": "/lab2/background.html  {\"lcp\":932,\"lcpEl\":\"DIV hero.png\",\"lcpDelay\":311,\"lcpLoad\":605,\"lcpRender\":10}\n/lab2/img.html  {\"lcp\":636,\"lcpEl\":\"IMG hero.png\",\"lcpDelay\":11,\"lcpLoad\":605,\"lcpRender\":12}\n/lab2/lazy.html  {\"lcp\":932,\"lcpEl\":\"IMG hero.png\",\"lcpDelay\":311,\"lcpLoad\":606,\"lcpRender\":11}\n/lab2/preload.html  {\"lcp\":628,\"lcpEl\":\"DIV hero.png\",\"lcpDelay\":7,\"lcpLoad\":605,\"lcpRender\":12}\n/lab2/img-high.html  {\"lcp\":628,\"lcpEl\":\"IMG hero.png\",\"lcpDelay\":7,\"lcpLoad\":606,\"lcpRender\":14}"
        },
        {
          "type": "table",
          "caption": "The same data as a table. LCP total is the first number in each row above; delay, load and render are its parts after TTFB (about 3 ms).",
          "head": [
            "Variant",
            "LCP ms",
            "Delay",
            "Load",
            "Render",
            "What happened"
          ],
          "rows": [
            [
              "background",
              "932",
              "311",
              "605",
              "10",
              "Image URL lives in CSS: discovered only after the 300 ms stylesheet arrived"
            ],
            [
              "img",
              "636",
              "11",
              "605",
              "12",
              "Preload scanner saw the img tag and started the fetch at once"
            ],
            [
              "lazy",
              "932",
              "311",
              "606",
              "11",
              "Lazy loading waits for layout, which waits for the CSS: the lazy attribute alone cost 296 ms"
            ],
            [
              "preload",
              "628",
              "7",
              "605",
              "12",
              "Preload moved discovery before the CSS, even though the URL is in CSS"
            ],
            [
              "img-high",
              "628",
              "7",
              "606",
              "14",
              "img plus preload plus fetchpriority: same as preload here, with a semantic img"
            ]
          ]
        },
        {
          "type": "p",
          "text": "**Debug this.** The lazy row is the one that surprises teams, because loading=lazy is recommended everywhere else in the page. Take img.html, add loading=lazy to the hero, rerun, and explain the 296 ms regression from the numbers alone. Answer path: lcpDelay rose from 11 to 311, lcpLoad did not change, so the cost is entirely before the request. The browser defers lazy images until layout shows they are near the viewport, and layout cannot run until the render-blocking stylesheet is parsed. The fix is to remove loading=lazy from anything that can be the LCP element, which is the rule web.dev gives."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: checking the budget",
          "text": "web.dev's guideline shares for the 2.5 s budget are TTFB about 40 percent, resource load delay under 10, load duration about 40 and render delay under 10. Take the background row: delay 311 ms against 10 percent of 2,500 = 250 ms, so it is over its allowance by about 60 ms. Load 605 ms is under 40 percent = 1,000 ms. The row is within 2.5 s overall (932 ms) but the delay part is the one to fix first, and that is what the img and preload variants do."
        },
        {
          "type": "p",
          "text": "Cleanup: nothing to remove here, because later labs reuse site/hero.png and the running server. Delete the br-labs directory only after Lab 5."
        }
      ]
    },
    {
      "id": "lab-3-cls",
      "title": "Lab 3: Find and remove layout shift",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 3 logistics",
          "text": "About 20 minutes. Needs the br-labs directory and the running server. The shifting page loads a 2 MB image late (400 ms) and injects a banner at 900 ms."
        },
        {
          "type": "p",
          "text": "Goal: reproduce a CLS of 0.159 from two common causes, an image without dimensions and a banner injected above existing content, read the shift entries to find the culprits, and reduce CLS to 0."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Save site/lab3/shift.html below. It has a 600 px column, an img with no width or height, seven cards below it, and a script that prepends a banner at 900 ms.",
            "Run measure.mjs on it. Read the shifts field: each entry is a score and the first element that moved.",
            "Create fixed.html with the diff shown (width and height attributes on the img, height auto in CSS, and a reserved slot for the banner). Run it again.",
            "Do the Break it on purpose step below."
          ]
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "site/lab3/shift.html",
          "source": "<!doctype html>\n<html>\n<head>\n  <meta charset=\"utf-8\">\n  <title>lab 3 shift</title>\n  <style>\n    body { margin: 0; font: 18px system-ui }\n    main { max-width: 600px; margin: 0 auto }\n    #banner { background: #fde68a; padding: 24px }\n    .card { height: 90px; margin: 12px 0; background: #e5e7eb; padding: 12px }\n    img { width: 100%; display: block }\n  </style>\n</head>\n<body>\n  <main>\n    <h1 id=\"title\">Spring catalogue</h1>\n    <img id=\"photo\" src=\"/d400/hero.png\" alt=\"Product photo\">\n    <p id=\"copy\">The copy under the photo moves when the photo arrives.</p>\n    <div class=\"card\">Card 1</div>\n    <div class=\"card\">Card 2</div>\n    <div class=\"card\">Card 3</div>\n    <div class=\"card\">Card 4</div>\n    <div class=\"card\">Card 5</div>\n    <div class=\"card\">Card 6</div>\n    <div class=\"card\">Card 7</div>\n  </main>\n  <script>\n    setTimeout(() => {\n      const b = document.createElement('div')\n      b.id = 'banner'\n      b.textContent = 'Free shipping this week'\n      document.querySelector('main').prepend(b)\n    }, 900)\n  </script>\n</body>\n</html>"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Run the page with the problem.",
          "source": "node measure.mjs http://localhost:8080/lab3/shift.html --runs 5 --wait 600"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. CLS is 0.159, above the 0.1 target. Two shifts: 0.101 when the image arrived and pushed the cards down, then 0.058 when the banner pushed the whole body down.",
          "source": "/lab3/shift.html  {\"ttfb\":3,\"fcp\":24,\"lcp\":428,\"lcpEl\":\"IMG hero.png\",\"dcl\":8,\"load\":414,\"cls\":0.159,\"tbt\":0,\"longTasks\":0,\"lcpDelay\":3,\"lcpLoad\":406,\"lcpRender\":15,\"shifts\":\"0.101 DIV | 0.058 BODY\"}"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "The diff from shift.html to fixed.html (real diff output, title line omitted). The slot reserves 72 px for the banner; the image gets its intrinsic ratio from width and height.",
          "source": ">   <title>lab 3 fixed</title>\n11c11,12\n<     img { width: 100%; display: block }\n---\n>     img { width: 100%; height: auto; display: block }\n>     #slot { min-height: 72px }\n15a17\n>     <div id=\"slot\"></div>\n17c19\n<     <img id=\"photo\" src=\"/d400/hero.png\" alt=\"Product photo\">\n---\n>     <img id=\"photo\" src=\"/d400/hero.png\" width=\"1200\" height=\"600\" alt=\"Product photo\">\n32c34\n<       document.querySelector('main').prepend(b)\n---\n>       document.querySelector('#slot').append(b)"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output of measure.mjs for fixed.html: no shifts at all.",
          "source": "/lab3/fixed.html  {\"ttfb\":3,\"fcp\":24,\"lcp\":420,\"lcpEl\":\"IMG hero.png\",\"dcl\":9,\"load\":414,\"cls\":0,\"tbt\":0,\"longTasks\":0,\"lcpDelay\":3,\"lcpLoad\":404,\"lcpRender\":8}"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: the score from first principles",
          "text": "A layout shift score is impact fraction times distance fraction. When the image loaded, the cards covered most of the 1,200 by 800 viewport and moved down by half the image height. The image renders 600 px wide at a 2:1 ratio, so 300 px tall, and the distance fraction is the move divided by the viewport's larger dimension, 300 / 1,200 = 0.25 here (width is the larger side). An impact fraction near 0.4 (the share of the viewport covered by the moved elements before and after the move) would give about 0.1, in line with the measured 0.101. That fraction is back-fitted, not measured; the browser computes the exact union of areas."
        },
        {
          "type": "p",
          "text": "**Break it on purpose.** Start from the fixed page and remove only the width and height attributes from the img, keeping the reserved banner slot. Predict whether CLS will be zero, then measure."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Remove the dimensions and measure.",
          "source": "sed 's/ width=\"1200\" height=\"600\"//' site/lab3/fixed.html > site/lab3/nodims.html\nnode measure.mjs http://localhost:8080/lab3/nodims.html --runs 5 --wait 600"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. The banner is no longer the problem (the slot absorbs it), but the image alone shifts the cards by 0.090, close to the 0.1 limit. A single missing attribute pair is enough to put a page at the edge of failing.",
          "source": "/lab3/nodims.html {\"ttfb\":3,\"fcp\":24,\"lcp\":424,\"lcpEl\":\"IMG hero.png\",\"dcl\":9,\"load\":414,\"cls\":0.09,\"tbt\":0,\"longTasks\":0,\"lcpDelay\":3,\"lcpLoad\":406,\"lcpRender\":11,\"shifts\":\"0.090 DIV\"}"
        },
        {
          "type": "p",
          "text": "Cause: without width and height the browser has no aspect ratio, so the img box is zero tall until the file arrives. Fix: always set the attributes, or aspect-ratio in CSS. For content that arrives late, reserve space (the slot) or overlay it with position fixed and animate with transform, which cannot shift anything. Cleanup: nothing to remove, the page files are reused in the troubleshooting scenarios, and the server keeps running for the next lab."
        }
      ]
    },
    {
      "id": "lab-4-inp",
      "title": "Lab 4: Long tasks, INP and the yielding helper",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 4 logistics",
          "text": "About 30 minutes. Needs the br-labs directory and the running server. The busy loops are time-based, so CPU throttling does not stretch them: the numbers below are what a slow handler looks like, not a throttled phone."
        },
        {
          "type": "p",
          "text": "Goal: turn one long task into many short ones and watch the interaction latency of a click fall from 440 ms to 64 ms, then see how a one-line bug in the yielding helper destroys the benefit."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Save site/lab4/index.html. Its button runs 400 ms of work in the handler (block mode) or ten 40 ms chunks with a yield between them (chunk mode). The mode comes from the URL hash.",
            "Run measure.mjs with --click to press the button 300 ms after load. The harness records the Event Timing entry of the click, the long tasks and the total blocking time.",
            "Compare block and chunk.",
            "Create site/lab4/yield.html (below) and run it in fixed and buggy modes."
          ]
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "site/lab4/index.html",
          "source": "<!doctype html>\n<html>\n<head>\n  <meta charset=\"utf-8\">\n  <title>lab 4 inp</title>\n  <style>body { font: 18px system-ui; margin: 40px } button { font-size: 18px; padding: 12px 20px }</style>\n</head>\n<body>\n  <button id=\"go\">Filter 5,000 rows</button>\n  <p id=\"status\">idle</p>\n  <script>\n    const mode = location.hash.slice(1)\n    const status = document.getElementById('status')\n    const spin = (ms) => { const end = performance.now() + ms; while (performance.now() < end); }\n    const yieldToMain = () =>\n      globalThis.scheduler?.yield ? scheduler.yield() : new Promise((resolve) => setTimeout(resolve))\n\n    document.getElementById('go').addEventListener('click', async () => {\n      status.textContent = 'working'\n      if (mode === 'block') {\n        spin(400)\n      } else {\n        for (let i = 0; i < 10; i++) {\n          spin(40)\n          await yieldToMain()\n        }\n      }\n      status.textContent = 'done'\n    })\n  </script>\n</body>\n</html>"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Run both modes.",
          "source": "for m in block chunk; do\n  node measure.mjs \"http://localhost:8080/lab4/#$m\" --click '#go' --runs 5 --wait 1000\ndone"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output (only the relevant fields). block: one 400 ms long task, 350 ms of blocking time, and the click took 440 ms to reach the next paint. chunk: no long task and the click showed a result after 64 ms, because the handler returns after its first 40 ms chunk and the browser can paint.",
          "source": "/lab4/#block  {\"tbt\":350,\"longTasks\":1,\"interaction\":424}\n/lab4/#chunk  {\"tbt\":0,\"longTasks\":0,\"interaction\":64}"
        },
        {
          "type": "p",
          "text": "The 64 ms is Event Timing, which rounds to 8 ms and includes input delay, handler and the wait for the next frame; it still counts as good against the 200 ms INP target, the block run does not. Note what chunking did not do: the total work is still 400 ms. The user pays it in slices instead of one freeze, and the interface stays responsive in between."
        },
        {
          "type": "p",
          "text": "Now the helper from the practice chain. A common implementation yields only when 50 ms has passed since the last yield. The page below counts yields and total time for a 400-item job of 0.5 ms each (200 ms of work)."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "site/lab4/yield.html. In fixed mode the timestamp is reset after yielding; in buggy mode it is not.",
          "source": "<!doctype html>\n<html>\n<head><meta charset=\"utf-8\"><title>lab 4 yield helper</title></head>\n<body>\n  <script>\n    const mode = location.hash.slice(1)\n    const spin = (ms) => { const end = performance.now() + ms; while (performance.now() < end); }\n    const yieldToMain = () => new Promise((resolve) => setTimeout(resolve, 0))\n    let yields = 0\n\n    async function processAll(items) {\n      let lastYield = performance.now()\n      for (const item of items) {\n        spin(0.5)\n        if (performance.now() - lastYield > 50) {\n          yields++\n          await yieldToMain()\n          if (mode === 'fixed') lastYield = performance.now()\n        }\n      }\n    }\n\n    const t0 = performance.now()\n    processAll(new Array(400).fill(0)).then(() => {\n      window.__out = mode + ': ' + yields + ' yields, finished in ' + Math.round(performance.now() - t0) + ' ms'\n    })\n  </script>\n</body>\n</html>"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Run it in both modes.",
          "source": "for m in fixed buggy; do\n  node probe.mjs \"http://localhost:8080/lab4/yield.html#$m\" --wait 4000\ndone"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output. The buggy helper yielded 301 times and took about nine times longer for the same work.",
          "source": "fixed: 4 yields, finished in 217 ms\nbuggy: 301 yields, finished in 1894 ms"
        },
        {
          "type": "p",
          "text": "**Debug this.** Find the line responsible. Symptom: the job takes 1,894 ms instead of about 220 ms and the trace shows hundreds of tiny tasks. Cause: lastYield is never updated after a yield, so once 50 ms has elapsed since the start, the condition is true on every later iteration; each iteration then pays a setTimeout hop, and browsers clamp nested timers to at least 4 ms. Fix: assign lastYield = performance.now() after the await, as the fixed mode does. A regression test can assert that the number of yields stays within a small multiple of work divided by 50 ms."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: how many yields to expect",
          "text": "200 ms of work with a 50 ms slice gives 200 / 50 = 4 yields, and the fixed run reports 4. The buggy run yields once every iteration after the first 50 ms, that is the 400 iterations at 0.5 ms each, minus the first 100 that fit in 50 ms: 400 - 100 = 300 iterations, plus the first yield = 301, which matches. At 4 ms per hop that is about 1,200 ms of pure waiting on top of the 200 ms of work, close to the measured 1,894 ms once timer and rendering overhead are added."
        },
        {
          "type": "p",
          "text": "Cleanup: nothing to remove, since Lab 5 reuses the server and the hero image. Stop the server when you finish the whole set."
        }
      ]
    },
    {
      "id": "lab-5-audit",
      "title": "Lab 5: Audit a heavy page with Lighthouse and fix it",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 5 logistics",
          "text": "About 40 minutes. Needs the br-labs directory, the running server and the Lighthouse CLI (npx fetches it, version 12.8.2 at the time of the run). Lighthouse needs a Chrome binary: Playwright's Chromium download works; its path is passed in CHROME_PATH. Scores vary by machine, so judge the direction and the metric breakdown, not the exact score."
        },
        {
          "type": "p",
          "text": "Goal: run the loop that closes the performance chapter. Baseline a deliberately bad page under Lighthouse's default mobile throttling, make one change at a time, rerun, keep what moved a number. The bad page has a 600 KB blocking script that spends 250 ms executing, a render-blocking stylesheet, and a hero that is a CSS background."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Create the three pages and the vendor script (below). heavy.html is the baseline; better.html uses an img tag, dimensions, fetchpriority and defer; best.html also uses a right-sized hero (node make-hero.mjs 600 200 site/hero-small.png) and loads the vendor script only after the first user input.",
            "Save lh-summary.mjs, which prints the score and four metrics from Lighthouse's JSON.",
            "Run Lighthouse three times per page, performance category only, and print the summaries.",
            "Fill in a table of change, metric moved, effect and trade-off, as the audit write-up would."
          ]
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "site/lab5/heavy.html (the baseline) and site/lab5.css",
          "source": "<!doctype html>\n<html lang=\"en\">\n<head>\n  <meta charset=\"utf-8\">\n  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n  <title>Heavy page</title>\n  <script src=\"/d200/vendor-big.js\"></script>\n  <link rel=\"stylesheet\" href=\"/d200/lab5.css\">\n</head>\n<body>\n  <div class=\"hero\" role=\"img\" aria-label=\"Hero\"></div>\n  <div class=\"copy\"><h1>Spring catalogue</h1><p>Everything is on sale.</p></div>\n</body>\n</html>\n\nbody { margin: 0; font: 18px system-ui }\n.hero { width: 100%; max-width: 1200px; height: 400px; background: url(/d300/hero.png) center / cover }\n.copy { padding: 24px }"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "site/lab5/best.html. The vendor script loads on first pointerdown or keydown, which moves its 250 ms of execution off the load path. The trade-off is that the first interaction pays for the download.",
          "source": "<!doctype html>\n<html lang=\"en\">\n<head>\n  <meta charset=\"utf-8\">\n  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n  <title>Best page</title>\n  <style>body { margin: 0; font: 18px system-ui } .hero { display: block; width: 100%; max-width: 1200px; height: auto } .copy { padding: 24px }</style>\n</head>\n<body>\n  <img class=\"hero\" src=\"/d300/hero-small.png\" width=\"600\" height=\"200\" fetchpriority=\"high\" alt=\"Hero\">\n  <div class=\"copy\"><h1>Spring catalogue</h1><p>Everything is on sale.</p></div>\n  <script>\n    // The 600 KB vendor bundle is only needed once the user interacts, so it stays off the load path.\n    const load = () => {\n      const s = document.createElement('script')\n      s.src = '/d200/vendor-big.js'\n      document.head.append(s)\n    }\n    addEventListener('pointerdown', load, { once: true })\n    addEventListener('keydown', load, { once: true })\n  </script>\n</body>\n</html>"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Generate the script and run Lighthouse. vendor-big.js is padding plus a 250 ms busy loop; better.html differs from heavy.html by the img tag, defer and dimensions.",
          "source": "node -e \"require('fs').writeFileSync('site/vendor-big.js', '/*' + 'x'.repeat(600000) + '*/\\nconst e = performance.now() + 250; while (performance.now() < e);\\n')\"\nnode make-hero.mjs 600 200 site/hero-small.png\nexport CHROME_PATH=\"$HOME/Library/Caches/ms-playwright/chromium-1260/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing\"\nfor v in heavy better best; do\n  for i in 1 2 3; do\n    npx lighthouse http://localhost:8080/lab5/$v.html --only-categories=performance \\\n      --chrome-flags=\"--headless=new\" --quiet --output=json --output-path=lh-$v-$i.json\n    echo -n \"$v $i: \"; node lh-summary.mjs lh-$v-$i.json\n  done\ndone"
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "lh-summary.mjs",
          "source": "import { readFileSync } from 'node:fs'\n\nconst r = JSON.parse(readFileSync(process.argv[2], 'utf8'))\nconst a = r.audits\nconst pick = ['first-contentful-paint', 'largest-contentful-paint', 'total-blocking-time', 'cumulative-layout-shift']\nconst row = pick.map((k) => k.replace(/-/g, '_') + '=' + a[k].displayValue.replace(/\\s/g, ''))\nconsole.log('score=' + Math.round(r.categories.performance.score * 100), row.join(' '))"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output (three runs each; the CHROME_PATH differs per machine and Playwright version). Lighthouse applies its default simulated mobile throttling, which is why a 2 MB image costs about 15 seconds here. TBT of about 1,000 ms is the 250 ms script times the 4x CPU slowdown.",
          "source": "heavy 1: score=39 first_contentful_paint=5.6s largest_contentful_paint=15.5s total_blocking_time=1,010ms cumulative_layout_shift=0\nheavy 2: score=39 first_contentful_paint=5.4s largest_contentful_paint=15.5s total_blocking_time=1,010ms cumulative_layout_shift=0\nheavy 3: score=39 first_contentful_paint=5.5s largest_contentful_paint=15.5s total_blocking_time=1,020ms cumulative_layout_shift=0\nbetter 1: score=53 first_contentful_paint=0.7s largest_contentful_paint=14.9s total_blocking_time=1,020ms cumulative_layout_shift=0\nbetter 2: score=53 first_contentful_paint=0.7s largest_contentful_paint=15.1s total_blocking_time=1,020ms cumulative_layout_shift=0\nbetter 3: score=53 first_contentful_paint=0.8s largest_contentful_paint=14.9s total_blocking_time=1,050ms cumulative_layout_shift=0\nbest 1: score=97 first_contentful_paint=0.6s largest_contentful_paint=2.6s total_blocking_time=0ms cumulative_layout_shift=0\nbest 2: score=97 first_contentful_paint=0.6s largest_contentful_paint=2.6s total_blocking_time=0ms cumulative_layout_shift=0\nbest 3: score=97 first_contentful_paint=0.6s largest_contentful_paint=2.6s total_blocking_time=0ms cumulative_layout_shift=0"
        },
        {
          "type": "table",
          "caption": "The audit write-up. Each row is one change, in the order I would make them.",
          "head": [
            "Change",
            "Metric that moved",
            "Effect",
            "Trade-off"
          ],
          "rows": [
            [
              "Script defer, hero as img tag with dimensions and fetchpriority high",
              "FCP",
              "5.5 s to 0.7 s; score 39 to 53",
              "LCP and TBT unchanged: the bytes and the script are still there"
            ],
            [
              "Right-size the hero (600 x 200 instead of 1200 x 600 noise PNG)",
              "LCP",
              "14.9 s to 2.6 s",
              "Needs responsive sources for large screens"
            ],
            [
              "Load the vendor script on first input",
              "TBT",
              "1,020 ms to 0 ms; score 53 to 97",
              "First interaction pays the download and 250 ms; prefetch on idle if that hurts INP"
            ]
          ]
        },
        {
          "type": "p",
          "text": "Read the table as a lesson in order. The first change fixed FCP and did nothing for LCP, which means FCP was never the real problem. The image bytes dominated LCP; no amount of markup tuning changes the time to download 2 MB on a simulated 1.6 Mbit/s link. And the 250 ms script was invisible to FCP and LCP and dominated TBT. Each metric needed its own fix, and only measuring after each change shows which fix did what."
        },
        {
          "type": "p",
          "text": "**Break it on purpose.** In best.html, add a preload hint for vendor-big.js and for lab5.css and hero.png as well, as if preloading everything were free, and rerun Lighthouse. You should see something like LCP rising again, because the preloaded bytes now compete with the hero for the same constrained bandwidth. This step was not run for the guide; run it and record your own numbers. The principle is the practice chain's: preload only what the scanner cannot find and the page truly needs first."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: why the lab and the field can still disagree",
          "text": "The best page scores 97 in Lighthouse, but Lighthouse ran a cold load on one simulated device. Field p75 will also contain returning visitors with warm caches (better), slow phones (worse than 4x), and the interactions after load, which Lighthouse never exercised, including the first-interaction cost of the vendor script. Ship it with RUM and compare p75 INP before and after."
        },
        {
          "type": "p",
          "text": "Cleanup: kill the server, delete the lh-*.json files, and remove the br-labs directory when you are done with the labs."
        }
      ]
    },
    {
      "id": "field-troubleshooting",
      "title": "Field troubleshooting: four failures and how to read them",
      "blocks": [
        {
          "type": "p",
          "text": "These are the situations that reach you as a Slack message, not as a lab. Each follows the same path: a symptom, the first three commands, what each output tells you, the root cause, the fix and how to keep it from coming back. The commands are the ones from the labs, so you can rehearse each scenario on your own laptop."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 1: users on slow mobile see a white screen for seconds",
          "text": "Symptom: support tickets and a high bounce rate on a marketing page from users on 3G or congested Wi-Fi. First command: curl -s the page and read the head, looking for script tags without defer or async and for stylesheet links. Second: node measure.mjs on the page, compared against a variant with the suspect script deferred; if FCP does not change, the stylesheet is the blocker (Lab 1: the defer row stayed at 832 ms). Third: a DevTools trace with network throttling, reading which request ends just before first paint. Root cause in the lab data: the render-blocking stylesheet, 800 ms, with a sync script queued behind it. Fix: inline the critical CSS, load the rest with media=print and onload, defer the script. Prevention: a CI step that fails when a head script lacks defer or async, and a Lighthouse budget on FCP for the page. Verify styles actually applied, because a missing onload fails silently."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 2: users keep seeing the old broken version after a fix was deployed",
          "text": "Symptom: the fix is live, the CDN shows the new file, but a share of users still see the bug for hours and a hard refresh cures it. First command: curl -sI the page URL and read cache-control. Second: curl -sI an asset URL to confirm it is hashed and immutable. Third: replay the ETag with If-None-Match to confirm a 304 path exists. The output below is what the broken route looks like. Root cause: the HTML document was served with max-age of a year and immutable, so browsers and the CDN never ask again and keep pointing at old asset names. Fix: send no-cache with an ETag for HTML, keep long immutable caching for hashed assets only, and purge the CDN's copy of the HTML by tag. Prevention: a test that asserts the HTML route's cache-control and a header lint in the deploy pipeline."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Real output of curl -sI localhost:8082/bad (the route in cache-server.mjs that serves the HTML with the wrong header). Compare with the / route in the caching section, which returns no-cache.",
          "source": "$ curl -sI localhost:8082/bad\nHTTP/1.1 200 OK\r\netag: \"f5ad87821a3d\"\r\ncache-control: public, max-age=31536000, immutable\r"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 3: typing in a search box lags and INP is red in the field",
          "text": "Symptom: p75 INP 380 ms on the dashboard, concentrated on mid-range Android. First command: reproduce with the Event Timing harness, node measure.mjs with the page and --click on the control; the interaction field is the latency. Second: read tbt and longTasks in the same output; one long task of about the same size as the interaction (Lab 4: a 400 ms task, 440 ms interaction) says the handler itself is the problem, while many shorter tasks point at rendering. Third: a Performance panel trace with CPU throttling, where the interaction track shows input delay, processing time and presentation delay separately. Root cause in the lab: 400 ms of synchronous work in one handler. Fix: do the urgent visual update first, split the work with yields (chunk mode: 64 ms), move pure computation to a worker, and in React defer the expensive list render with useDeferredValue or startTransition. Prevention: a field alert on p75 INP per route and a review rule against long synchronous handlers."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 4: the Back button reloads the product list from scratch",
          "text": "Symptom: analytics shows back navigations with the same LCP as cold loads, and scroll position is lost. First command: open DevTools, Application, Back/forward cache, and run the test; the panel lists the failing reasons per frame. Second: node bfcache.mjs for a minimal page in your own lab to prove the browser can restore a simple page; if it does, the cause is in the real page. Third: search the codebase for unload listeners, no-store headers, open WebSockets and window.opener use. Root cause examples: an unload handler used to flush analytics (a blocker in Firefox, deprecated in Chrome) or Cache-Control no-store on the document. Fix: flush on visibilitychange or pagehide, drop no-store from pages with no sensitive data, close connections on pagehide and refresh stale data on pageshow when persisted is true. Prevention: track the share of back and forward navigations that are restored, using the persisted flag, and keep a test page that fails the build when it stops being restorable."
        },
        {
          "type": "p",
          "text": "A pattern across all four: the first command is always the cheapest evidence (a header, a number from a harness), not a guess about the framework. Performance bugs are measurable, and the argument ends when you can paste two numbers, before and after."
        }
      ]
    },
    {
      "id": "scope-and-next",
      "title": "Scope, limits and where to go next",
      "blocks": [
        {
          "type": "p",
          "text": "This guide covers the browser side of rendering and the delivery decisions that most affect it. It does not cover accessibility audits (a performance win that breaks focus or semantics is not a win), service workers and offline caching, WebAssembly, HTTP/3 and QUIC internals, image formats beyond how to choose them, or running a production RUM backend. It also uses a simulated network (a delay prefix on one local server) rather than real packet loss and latency, so absolute numbers do not transfer; the shapes do."
        },
        {
          "type": "table",
          "caption": "What was and was not executed while writing this guide, so you know which claims to treat as demonstrated.",
          "head": [
            "Topic",
            "Status"
          ],
          "rows": [
            [
              "Pipeline trace, blocking, preload scanner, layout cost, event loop, worker, srcset, CSR vs SSR vs streaming, hydration gap, esbuild sizes, caching headers, bfcache restore",
              "Run on Chromium 161 (Playwright 1.66.1), Node 20, macOS; output pasted"
            ],
            [
              "Labs 1 to 4, Lighthouse runs in Lab 5",
              "Run end to end; output pasted"
            ],
            [
              "Lab 5 preload-everything break step, web-vitals RUM snippet, font fallback CSS, Next.js page with revalidate and server action",
              "Not run; shown as reference code"
            ],
            [
              "Thresholds, LCP split guidance, bfcache and CLS guidance",
              "Checked against web.dev pages named in the sources"
            ]
          ]
        },
        {
          "type": "p",
          "text": "Where to go next. Read the web.dev articles in the sources, in this order: vitals, optimize LCP, optimize INP, optimize CLS, bfcache. Then install the web-vitals library in a real project and look at one week of attribution data before changing anything. For frameworks, read your framework's rendering documentation with this guide's vocabulary in hand: hydration, streaming, and the server and client boundary stop being buzzwords once you have measured the gap yourself. Finally, make one habit permanent: every performance change gets a before and after number, from a harness you can rerun."
        }
      ]
    }
  ]
}
