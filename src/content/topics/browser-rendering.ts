import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'browser-rendering',
  number: 21,
  title: 'Browser & rendering',
  tier: 'Tier 5 · Frontend depth',
  emoji: '🖥️',
  blurb: 'Critical path, Web Vitals, SSR/CSR, delivery.',
  chains: [
    {
      id: 'br-crp',
      title: 'The critical rendering path',
      level: 'warmup',
      setup: 'A frontend-heavy interview. The interviewer opens with a blank-screen complaint on a marketing page.',
      steps: [
        {
          id: 'br-crp-1',
          kind: 'open',
          interviewer:
            'Users on slow mobile connections stare at a white screen for several seconds before anything shows up. Walk me through what the browser does between receiving HTML and putting pixels on screen, and where that can stall.',
          modelAnswer:
            "The browser parses the HTML bytes into tokens and builds the DOM incrementally. Whenever it meets a stylesheet it starts building the CSSOM. It then combines DOM and CSSOM into a render tree, which holds only visible nodes with computed styles. After that comes layout, where geometry is computed, then paint, where it records draw operations, and finally composite, where layers are assembled on the GPU.\n\nTwo things stall it. CSS is render-blocking: the browser will not paint until the CSSOM for the stylesheets it has seen is ready, because painting unstyled content would flash. A classic synchronous `<script>` is parser-blocking: parsing stops while it downloads and runs, and it also waits for any pending CSS, because the script might read computed styles.\n\nSo for a blank screen I would look at the waterfall. I would shrink and inline the critical CSS, move non-critical CSS off the path, mark scripts `defer`, and make sure the HTML itself arrives fast. I would verify with a Performance trace and watch First Contentful Paint and LCP before and after, on a throttled mobile profile.",
          keyPoints: [
            'DOM + CSSOM -> render tree -> layout -> paint -> composite',
            'CSS is render-blocking',
            'Synchronous scripts block the parser and wait on CSS',
            'Fixes: critical CSS, defer scripts, fast HTML',
            'Verifies with a throttled trace and FCP/LCP',
          ],
        },
        {
          id: 'br-crp-2',
          kind: 'mcq',
          bridge: 'Good, you have the pipeline. Now a trap I see people fall into about what actually blocks what.',
          interviewer: 'A stylesheet in the head is slow to download. Which statement is accurate?',
          options: [
            {
              text: 'The browser keeps parsing HTML and builds the DOM, but delays first paint until the CSSOM is ready.',
              why: 'Correct. CSS blocks rendering, not DOM construction, so parsing continues while the stylesheet downloads, but nothing is painted yet.',
            },
            {
              text: 'The browser stops parsing HTML until the stylesheet finishes.',
              why: 'Parsing is only blocked by CSS when a synchronous script follows it, because the script has to wait for the CSS. A stylesheet alone does not halt the parser.',
            },
            {
              text: 'The browser paints the unstyled DOM first and restyles when the CSS arrives.',
              why: 'This is the flash of unstyled content that browsers deliberately avoid by blocking first paint on CSS.',
            },
            {
              text: 'Only the elements the stylesheet targets are held back; the rest paints immediately.',
              why: 'Render blocking is page-wide for the stylesheets in play. The browser does not paint partially styled output.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'br-crp-3',
          kind: 'code-bug',
          bridge: 'Exactly. Here is a page someone shipped with that exact slow-paint complaint. Click the line that hurts most.',
          interviewer: 'Find the line that blocks both parsing and first paint unnecessarily.',
          code: {
            lang: 'text',
            source:
              '<!doctype html>\n<html>\n<head>\n  <title>Pricing</title>\n  <script src="/vendor/chat-widget.js"></script>\n  <link rel="stylesheet" href="/app.css">\n</head>\n<body>\n  <div id="root"></div>\n</body>\n</html>',
          },
          bugLines: [5],
          explanation:
            'A classic script in the head halts the parser while it downloads and executes, and it also waits for app.css to be ready. Adding defer lets the parser continue and runs the script after parsing finishes.',
          fixedSource:
            '<!doctype html>\n<html>\n<head>\n  <title>Pricing</title>\n  <script src="/vendor/chat-widget.js" defer></script>\n  <link rel="stylesheet" href="/app.css">\n</head>\n<body>\n  <div id="root"></div>\n</body>\n</html>',
        },
      ],
      takeaway:
        'CSS blocks painting, classic scripts block parsing. Shorten both paths and measure with a throttled trace.',
    },
    {
      id: 'br-scripts',
      title: 'defer, async and resource hints',
      level: 'warmup',
      setup: 'The interviewer follows up on script loading after you mentioned defer.',
      steps: [
        {
          id: 'br-scripts-1',
          kind: 'open',
          interviewer:
            'Explain the difference between a plain script tag, async, defer and type module. When would you pick each, and where do preload and preconnect fit in?',
          modelAnswer:
            "A plain script blocks the parser: fetch, execute, then continue. `async` fetches in parallel and executes as soon as it arrives, pausing the parser only for the execution. Order is not guaranteed, so I use it for independent scripts like analytics. `defer` fetches in parallel but executes after the document is parsed, in document order, before DOMContentLoaded. That is my default for application code. Module scripts behave like defer by default.\n\nPreload is different: it tells the browser to fetch a resource it will definitely need soon, such as the hero image, a font, or a late-discovered critical chunk, without executing or applying it. I use it for things the preload scanner cannot find, like a CSS background image or a font referenced inside a stylesheet. Overusing it steals bandwidth from more important requests.\n\nPreconnect warms up DNS, TCP and TLS to an origin I know I will hit, like a CDN or API host. I limit it to a couple of origins. I would check the result in the network waterfall and in the LCP resource timing breakdown.",
          keyPoints: [
            'Plain script blocks parsing',
            'async: executes ASAP, no order guarantee',
            'defer: executes after parse, in order',
            'Preload for late-discovered critical resources, preconnect for origins',
            'Warns about overusing hints',
          ],
          code: {
            lang: 'text',
            caption: 'Typical head ordering.',
            source:
              '<link rel="preconnect" href="https://cdn.example.com" crossorigin>\n<link rel="preload" href="/fonts/inter-var.woff2" as="font" type="font/woff2" crossorigin>\n<link rel="stylesheet" href="/app.css">\n<script src="/app.js" defer></script>\n<script src="https://stats.example.com/a.js" async></script>',
          },
        },
        {
          id: 'br-scripts-2',
          kind: 'code-fill',
          bridge: 'Right. Let me make you write the two attributes.',
          interviewer: 'Complete the tag so the hero image is fetched early with top priority.',
          lang: 'text',
          template: '<link rel="___" href="/img/hero.avif" as="image" fetchpriority="___">',
          blanks: [['preload'], ['high']],
          explanation:
            'rel=preload with as=image starts the fetch before the parser or preload scanner would find the image, and fetchpriority=high raises its priority relative to other images.',
        },
        {
          id: 'br-scripts-3',
          kind: 'mcq',
          bridge: 'Nice. One more on ordering, because this bites people with dependent scripts.',
          interviewer: 'Two scripts, vendor.js and app.js, where app.js needs globals from vendor.js. Both are marked async. What happens?',
          options: [
            { text: 'They run in document order because async preserves order.', why: 'async does not preserve order. It executes each script as soon as that file arrives.' },
            { text: 'app.js may run first and throw a ReferenceError, depending on download timing.', why: 'Correct. Async scripts execute in arrival order, so a smaller file can win the race. Use defer, or modules, to get ordered execution.' },
            { text: 'The browser detects the dependency and orders them.', why: 'The browser has no idea about globals used inside the file. Dependencies must be expressed with defer ordering or ES module imports.' },
          ],
          answerIndex: 1,
        },
      ],
      takeaway: 'Default to defer or modules for app code, async for independent third parties, preload only what the scanner cannot find.',
    },
    {
      id: 'br-lcp',
      title: 'Diagnosing a slow LCP',
      level: 'core',
      setup: 'The product team shows a field report: LCP at the 75th percentile is 4.1 seconds on mobile.',
      steps: [
        {
          id: 'br-lcp-1',
          kind: 'open',
          interviewer:
            'Field data says LCP p75 is 4.1 seconds, and the target is 2.5. How do you break it down and decide what to fix first?',
          modelAnswer:
            "First I find out what the LCP element is, because the fix depends on it. On most pages it is a hero image or a large heading. Then I split LCP into four phases: time to first byte, resource load delay, resource load duration and element render delay. DevTools and the web-vitals attribution build give me those numbers, so I fix the biggest phase instead of guessing.\n\nIf TTFB dominates, I look at server work, caching and CDN. If load delay dominates, the browser discovers the image late, for instance because it is injected by JavaScript or set as a CSS background. I put it in the HTML, add `fetchpriority=high`, and preload it if needed. If load duration dominates, I fix the image: modern format, correct dimensions, responsive `srcset`. If render delay dominates, something blocks paint, like render-blocking CSS, a big client-side render, or a font swap.\n\nI never lazy-load the LCP image. I check the result in lab runs, then confirm in field data, since field p75 lags by about a month in CrUX.",
          keyPoints: [
            'Identify the LCP element first',
            'Four phases: TTFB, load delay, load duration, render delay',
            'Fix the largest phase',
            'Never lazy-load the LCP image; use fetchpriority',
            'Confirm in field data, not just lab',
          ],
        },
        {
          id: 'br-lcp-2',
          kind: 'code-bug',
          bridge: 'That matches what I see. This component came out of that exact audit, and something in it is working against you.',
          interviewer: 'Which line hurts LCP the most?',
          code: {
            lang: 'tsx',
            source:
              'export function Hero({ product }: { product: Product }) {\n  return (\n    <img src={product.heroUrl} alt={product.name} loading="lazy" width={1200} height={600} />\n  )\n}',
          },
          bugLines: [3],
          explanation:
            'loading=lazy defers the request until layout shows the image is near the viewport. For the LCP element that adds a pointless delay, so it should load eagerly and with high priority.',
          fixedSource:
            'export function Hero({ product }: { product: Product }) {\n  return (\n    <img src={product.heroUrl} alt={product.name} fetchPriority="high" width={1200} height={600} />\n  )\n}',
        },
        {
          id: 'br-lcp-3',
          kind: 'mcq',
          bridge: 'Good catch. Last piece: the hero is set in a CSS rule, not an img tag.',
          interviewer: 'The hero is a CSS background-image on a div. Why is that often worse for LCP, and what is the least invasive fix?',
          options: [
            { text: 'The image cannot be hardware accelerated, so switch to canvas.', why: 'Background images are painted fine. The issue is when the request starts, not how it paints.' },
            { text: 'The preload scanner cannot see it, so the request starts only after the CSS downloads and is parsed. Add a preload link or use an img element.', why: 'Correct. The URL lives in the CSSOM, so discovery is late. A preload hint or moving it to an img in the HTML fixes discovery.' },
            { text: 'Background images are never counted as LCP candidates.', why: 'They are counted when loaded via CSS url(), so this is not the problem.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'br-lcp-4',
          kind: 'code-fill',
          bridge: 'Right. Let me see the markup you would ship.',
          interviewer: 'Complete the responsive hero so the browser picks a sensible file and knows it is critical.',
          lang: 'text',
          template:
            '<img src="/h-800.avif" ___="/h-480.avif 480w, /h-800.avif 800w, /h-1600.avif 1600w" ___="(max-width: 600px) 100vw, 800px" fetchpriority="high" width="1600" height="800" alt="Product hero">',
          blanks: [['srcset'], ['sizes']],
          explanation:
            'srcset lists candidate files with their widths and sizes tells the browser the rendered width, so it can choose the smallest sufficient file before layout.',
        },
      ],
      takeaway: 'Break LCP into phases, fix the biggest, and never lazy-load or hide the LCP resource from the preload scanner.',
    },
    {
      id: 'br-inp',
      title: 'INP and long tasks',
      level: 'core',
      setup: 'A dashboard feels laggy: typing in the search box stutters and filters take a moment to react.',
      steps: [
        {
          id: 'br-inp-1',
          kind: 'open',
          interviewer:
            'Our INP is in the red on the dashboard. What exactly does INP measure, what usually makes it bad, and how do you investigate?',
          modelAnswer:
            "INP, Interaction to Next Paint, looks at the latency of clicks, taps and key presses across the whole visit and reports roughly the worst one. For each interaction the latency is input delay, plus processing time of the handlers, plus presentation delay until the next frame is painted. Good is at or below 200 ms at p75.\n\nIt gets bad when the main thread is busy: long tasks over 50 ms, big synchronous handlers, heavy re-renders after a state change, or third-party scripts running when the user taps. Input delay grows when something else is already running; processing grows with my own handler; presentation grows with large layout or style recalculation.\n\nTo investigate I reproduce in the DevTools Performance panel with CPU throttling, perform the slow interaction, and look at the interaction track and the long tasks beneath it. The web-vitals attribution build in the field tells me which element and which phase. Then I break work up, yield to the main thread, move heavy computation to a worker, defer non-urgent updates with `startTransition`, and cut render cost. I recheck in field data.",
          keyPoints: [
            'Input delay + processing + presentation delay',
            'Good threshold is about 200 ms at p75',
            'Long tasks block the main thread',
            'Uses Performance panel and attribution data',
            'Fixes: yield, workers, transitions, less render work',
          ],
        },
        {
          id: 'br-inp-2',
          kind: 'oneword',
          bridge: 'Good. Quick vocabulary check so we are speaking the same language.',
          interviewer: 'Roughly how many milliseconds of continuous main-thread work makes a task count as a long task?',
          accepted: ['50', '50ms', '50 ms', 'fifty', 'fifty ms', 'fifty milliseconds', '50 milliseconds'],
          explanation: 'The Long Tasks API flags any task over 50 ms, since that budget keeps input response under about 100 ms once you allow for queuing.',
        },
        {
          id: 'br-inp-3',
          kind: 'code-bug',
          bridge: 'Fine. Here is a chunking helper someone wrote to break up a 50,000-item job. It still shows long tasks in the trace.',
          interviewer: 'Find the line that makes the helper yield far more often than intended.',
          code: {
            lang: 'typescript',
            source:
              "function yieldToMain(): Promise<void> {\n  return new Promise((resolve) => setTimeout(resolve, 0))\n}\n\nasync function processAll(items: Item[]) {\n  let lastYield = performance.now()\n  for (const item of items) {\n    processItem(item)\n    if (performance.now() - lastYield > 50) await yieldToMain()\n  }\n}",
          },
          bugLines: [9],
          explanation:
            'lastYield is never reset after yielding, so once 50 ms has passed since the start, every subsequent iteration yields. That adds a macrotask hop per item and makes the job far slower. Reset the timestamp after each yield.',
          fixedSource:
            "function yieldToMain(): Promise<void> {\n  return new Promise((resolve) => setTimeout(resolve, 0))\n}\n\nasync function processAll(items: Item[]) {\n  let lastYield = performance.now()\n  for (const item of items) {\n    processItem(item)\n    if (performance.now() - lastYield > 50) { await yieldToMain(); lastYield = performance.now() }\n  }\n}",
        },
        {
          id: 'br-inp-4',
          kind: 'open',
          bridge: 'Right. Now the React side, since that is where our dashboard lives.',
          interviewer:
            'Typing in the search box re-renders a table of 5,000 rows on every keystroke, and typing lags. How do you keep the input responsive without removing the live filtering?',
          modelAnswer:
            "The input needs to update immediately, and the expensive list can lag slightly behind. In React 18 and later I split the two updates: keep the input value in normal state, and derive the filter query with `useDeferredValue`, or wrap the filter state update in `startTransition`. React then renders the urgent update first and treats the heavy list render as interruptible, so keystrokes are not blocked.\n\nThat only helps if the list render itself is not absurd, so I also cut the cost. I virtualize the rows so only visible ones render, memoize the row component with stable props, and move the filtering to a worker if scoring is heavy. Debouncing is still reasonable if the filter triggers network calls, but for a local filter I prefer transitions because they adapt to device speed instead of using a fixed delay.\n\nI would measure with the React Profiler for commit time, and the Performance panel for long tasks, and then check INP for that interaction in field data after deploy.",
          keyPoints: [
            'Separates urgent input update from expensive render',
            'useDeferredValue or startTransition',
            'Virtualization and memoized rows reduce render cost',
            'Debounce for network, transitions for local work',
            'Measures with Profiler and Performance panel',
          ],
          code: {
            lang: 'tsx',
            source:
              "function Search({ rows }: { rows: Row[] }) {\n  const [query, setQuery] = useState('')\n  const deferredQuery = useDeferredValue(query)\n  const visible = useMemo(\n    () => rows.filter((r) => r.name.includes(deferredQuery)),\n    [rows, deferredQuery],\n  )\n  return (\n    <>\n      <input value={query} onChange={(e) => setQuery(e.target.value)} />\n      <VirtualTable rows={visible} />\n    </>\n  )\n}",
          },
        },
      ],
      takeaway: 'INP is about main-thread availability. Find the long task, split the work, and let urgent updates jump the queue.',
    },
    {
      id: 'br-cls',
      title: 'Layout shift and CLS',
      level: 'warmup',
      setup: 'Design complains that the page jumps when images and a cookie banner load.',
      steps: [
        {
          id: 'br-cls-1',
          kind: 'open',
          interviewer:
            'Our CLS is 0.28. List the usual causes of layout shift and how you would find and fix the ones on this page.',
          modelAnswer:
            "CLS adds up unexpected layout shifts, each scored by how much of the viewport moved and how far. Good is 0.1 or lower at p75. Shifts that happen within 500 ms of a user input do not count.\n\nThe usual suspects are images and iframes without dimensions, web fonts that swap in with different metrics, ads or embeds that resize their slot, content injected above existing content like a cookie or promo banner, and animations that move elements with layout properties instead of transforms.\n\nTo find them I use the Layout Shift regions in the DevTools Performance panel, or the web-vitals attribution build, which names the element that shifted. Fixes: set `width` and `height`, or `aspect-ratio`, so space is reserved before load; reserve fixed space for ads and banners, or overlay them with fixed positioning; use `font-display` with a metric-matched fallback via `size-adjust`; and animate `transform` and `opacity`. CLS is scored in session windows, so I check the worst window, not the page total. Then I verify the score in field data.",
          keyPoints: [
            'Score reflects impact fraction and distance',
            'Causes: missing dimensions, fonts, ads, injected content',
            'Reserve space with width/height or aspect-ratio',
            'Animate transform rather than layout properties',
            'Use attribution or the Performance panel to locate shifts',
          ],
        },
        {
          id: 'br-cls-2',
          kind: 'code-fill',
          bridge: 'Good. Make it concrete for the video embed that causes our worst shift.',
          interviewer: 'Complete the CSS so the embed reserves space before the iframe loads.',
          lang: 'text',
          template: '.embed {\n  width: 100%;\n  aspect-ratio: ___;\n  background: #111;\n}\n.embed iframe {\n  width: 100%;\n  height: ___;\n}',
          blanks: [['16 / 9', '16/9'], ['100%']],
          explanation:
            'aspect-ratio makes the container take its final height from the width before the iframe loads, and the iframe then fills it, so nothing below moves.',
        },
        {
          id: 'br-cls-3',
          kind: 'mcq',
          bridge: 'Right. Now a common bad fix, because designers love slide-in banners.',
          interviewer: 'A banner slides in by animating its top and height after load, pushing content down. Which change fixes the CLS most directly?',
          options: [
            { text: 'Switch to will-change on the banner so the browser optimizes it.', why: 'will-change promotes a layer but does not stop the banner from changing the layout of other content if it still takes space.' },
            { text: 'Reserve the banner space up front, or overlay it with position fixed and animate with transform.', why: 'Correct. Either no content moves, or the movement is compositor-only and does not affect layout.' },
            { text: 'Delay the banner by two seconds.', why: 'A delay moves the shift later, and a shift more than 500 ms after input still counts. It does not remove it.' },
          ],
          answerIndex: 1,
        },
      ],
      takeaway: 'Reserve space for anything that arrives late, and move things with transform, not layout.',
    },
    {
      id: 'br-measure',
      title: 'Lab data, field data and measuring',
      level: 'core',
      setup: 'Lighthouse gives 98 on your laptop, but the real-user numbers look worse.',
      steps: [
        {
          id: 'br-measure-1',
          kind: 'open',
          interviewer:
            'My Lighthouse score is 98 but Search Console flags the page as poor. How is that possible, and how would you set up measurement you can trust?',
          modelAnswer:
            "Lighthouse is lab data: one synthetic load on a simulated device and network, with a cold cache and no real interaction. Search Console and CrUX are field data: real users, real devices, many networks, and the 75th percentile over a rolling window. They disagree because users have slower CPUs, bad networks, different geographies, personalised content, and they actually interact, which is what INP measures. Lighthouse cannot measure INP at all. It uses Total Blocking Time as a proxy.\n\nI use both. Lab data for debugging and regression gates, because it is reproducible and I can attach a trace. Field data for the truth, since it decides whether we met the thresholds. For field data I either read CrUX for a coarse view, or collect my own with the `web-vitals` library, send it with `sendBeacon`, and segment by route, device class, connection and release.\n\nIn CI I run Lighthouse with a performance budget to catch regressions, and in production I alert on p75 per route. Then the DevTools Performance panel with throttling reproduces whatever the field shows.",
          keyPoints: [
            'Lab is synthetic and reproducible; field is real users at p75',
            'Lighthouse cannot measure INP, uses TBT',
            'Use lab for debugging and CI gates, field for truth',
            'Collect own RUM with web-vitals, segment the data',
            'Reproduce field issues with throttled traces',
          ],
        },
        {
          id: 'br-measure-2',
          kind: 'mcq',
          bridge: 'Makes sense. Let me check you know which tool answers which question.',
          interviewer: 'You need to know whether the INP regression hurt real users on low-end Android phones last week. What do you use?',
          options: [
            { text: 'A Lighthouse run in CI on the release branch.', why: 'That is synthetic, uses one device profile and does not measure INP, so it cannot tell you about real users last week.' },
            { text: 'RUM data from web-vitals segmented by device class and date, or CrUX if the traffic is high enough.', why: 'Correct. Only field data covers real interactions on real devices over time.' },
            { text: 'The Coverage tab in DevTools.', why: 'Coverage shows unused bytes of JS and CSS. It says nothing about interaction latency.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'br-measure-3',
          kind: 'code-fill',
          bridge: 'Good. Show me the reporting code you would add.',
          interviewer: 'Complete the snippet so metrics are sent reliably, even when the user is leaving the page.',
          lang: 'typescript',
          template:
            "import { onCLS, onINP, onLCP } from 'web-vitals'\n\nfunction report(metric: { name: string; value: number; id: string }) {\n  navigator.___('/rum', JSON.stringify(metric))\n}\n\nonCLS(report)\nonINP(report)\nonLCP(report)",
          blanks: [['sendBeacon']],
          explanation:
            'navigator.sendBeacon queues a small POST that the browser delivers even while the page unloads, whereas fetch or XHR may be cancelled at that point.',
        },
      ],
      takeaway: 'Use lab data to debug and field data to decide. Collect your own RUM and segment it.',
    },
    {
      id: 'br-strategies',
      title: 'CSR, SSR, SSG and ISR trade-offs',
      level: 'core',
      setup: 'You are asked to recommend a rendering strategy for a content-heavy shop.',
      steps: [
        {
          id: 'br-strategies-1',
          kind: 'open',
          interviewer:
            'We run a shop with a marketing site, product pages that change a few times a day, and an account area. Which rendering strategy would you pick for each, and what trade-offs are you weighing?',
          modelAnswer:
            "I pick per route. For the marketing site I use static generation: pages are built ahead of time and served from a CDN, so TTFB is minimal, cost is low, and SEO is trivial. The cost is stale content until rebuild.\n\nFor product pages that change a few times a day I use ISR, or static generation with on-demand revalidation when the catalog changes. I get CDN speed, and updates appear without a full rebuild. The risks are stale windows and cache invalidation correctness, so I would trigger revalidation from the catalog service.\n\nFor the account area, SEO does not matter and data is per-user, so client-side rendering behind auth is fine, or SSR if I want a faster first meaningful paint. CSR has a cheap server and a fast TTFB, but a slow first render because the browser must download, parse and run JavaScript before fetching data. SSR gives HTML early but costs server compute per request, a higher TTFB, and hydration work before the page is interactive.\n\nI would measure TTFB, LCP and INP per route, and keep personalization out of cacheable HTML by fetching it on the client.",
          keyPoints: [
            'Chooses strategy per route',
            'SSG for stable content, ISR for slowly changing content',
            'CSR fits authenticated, non-SEO areas',
            'SSR trade-off: server cost, TTFB, hydration',
            'Keeps personalization out of cached HTML',
          ],
        },
        {
          id: 'br-strategies-2',
          kind: 'oneword',
          bridge: 'Reasonable. You mentioned hydration; I want to be sure you can name it precisely.',
          interviewer: 'What is the term for attaching event handlers and client state to HTML that the server already rendered?',
          accepted: ['hydration', 'hydrate', 'hydrating', 'hydrated'],
          explanation:
            'Hydration lets the client framework adopt server-rendered DOM, rebuilding its component tree and attaching handlers. Until it finishes, the page looks ready but may not respond.',
        },
        {
          id: 'br-strategies-3',
          kind: 'mcq',
          bridge: 'Good. Let me probe the failure mode you glossed over.',
          interviewer: 'An SSR page looks fully loaded, but taps do nothing for a second or two on mid-range phones. What is happening?',
          options: [
            { text: 'The server is still streaming HTML.', why: 'If HTML were still streaming, content would be missing, not visible and unresponsive.' },
            { text: 'The JavaScript bundle has not yet downloaded, run and hydrated, so the visible HTML is not interactive.', why: 'Correct. This gap between first paint and interactivity is the cost of SSR, and it shows up in INP and TBT.' },
            { text: 'The CDN is serving a stale copy.', why: 'Staleness would show old content, not unresponsive content.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'br-strategies-4',
          kind: 'code-fill',
          bridge: 'Right. Show me how you would express the ISR choice in code.',
          interviewer: 'In a Next.js App Router page, complete the export so the page is regenerated at most once per hour.',
          lang: 'typescript',
          template: "export const ___ = 3600\n\nexport default async function ProductPage() {\n  const products = await getProducts()\n  return <ProductList products={products} />\n}",
          blanks: [['revalidate']],
          explanation:
            'The revalidate route segment config sets the seconds after which a cached page becomes stale and is regenerated on the next request while the old copy is served.',
        },
      ],
      takeaway: 'Choose rendering per route by how often data changes, whether it is personalized and whether SEO matters.',
    },
    {
      id: 'br-rsc',
      title: 'React Server Components and streaming',
      level: 'deep',
      setup: 'Your team is moving a Next.js app to the App Router and the interviewer wants to see if you understand the model.',
      steps: [
        {
          id: 'br-rsc-1',
          kind: 'open',
          interviewer:
            'Explain what React Server Components and streaming actually buy us compared to classic SSR with hydration. Where do they hurt?',
          modelAnswer:
            "With classic SSR, the server renders HTML, but the client still downloads and runs the JavaScript for every component to hydrate the page. With Server Components, components that run only on the server never ship their code to the browser. Their output is serialized into the RSC payload, and only Client Components, marked with `use client`, are bundled and hydrated. So bundles shrink, and server components can read the database directly and keep secrets and heavy dependencies out of the client.\n\nStreaming adds another win: with Suspense boundaries the server sends the shell immediately and streams slower parts as they resolve. That improves TTFB and perceived speed, because a slow query no longer blocks the whole page.\n\nThe costs are real. The mental model is harder: props crossing the server and client boundary must be serializable, so I cannot pass functions or class instances. Caching and invalidation get more complicated, since fetches and renders are cached at several layers. Interactivity still needs client components. And server rendering needs infrastructure, so it costs more than static files on a CDN.\n\nI would adopt it route by route and compare bundle size, LCP and INP before and after.",
          keyPoints: [
            'Server components ship no client JS',
            'Only client components are hydrated',
            'Streaming with Suspense improves TTFB and perceived speed',
            'Serialization boundary between server and client',
            'Costs: caching complexity and server infrastructure',
          ],
          code: {
            lang: 'tsx',
            source:
              "export default function Page() {\n  return (\n    <>\n      <Header />\n      <Suspense fallback={<ReviewsSkeleton />}>\n        <Reviews productId=\"42\" />\n      </Suspense>\n    </>\n  )\n}",
          },
        },
        {
          id: 'br-rsc-2',
          kind: 'code-bug',
          bridge: 'Good. Here is a mistake nearly everyone makes the first week.',
          interviewer: 'This server component fails at runtime. Which line is the problem?',
          code: {
            lang: 'tsx',
            source:
              "import { AddToCart } from './AddToCart'\nimport { db } from '@/lib/db'\n\nexport default async function ProductPage({ id }: { id: string }) {\n  const item = await db.item.findUnique({ where: { id } })\n  return <AddToCart label={item.name} onAdd={() => db.cart.add(item.id)} />\n}",
          },
          bugLines: [6],
          explanation:
            'AddToCart is a client component, and props crossing the boundary must be serializable. An inline function closing over db cannot be sent. Use a server action marked with use server, or make the click handler call an API route.',
          fixedSource:
            "import { AddToCart } from './AddToCart'\nimport { db } from '@/lib/db'\n\nexport default async function ProductPage({ id }: { id: string }) {\n  const item = await db.item.findUnique({ where: { id } })\n  async function add() { 'use server'; await db.cart.add(item.id) }\n  return <AddToCart label={item.name} onAdd={add} />\n}",
        },
        {
          id: 'br-rsc-3',
          kind: 'open',
          bridge: 'Exactly. Last one: a design question about where to put the boundary.',
          interviewer:
            'A product page has a static description, a live stock indicator and an interactive image gallery. How do you split server and client components, and where do you put Suspense?',
          modelAnswer:
            "I default to server components and push the client boundary down to the smallest interactive leaf. The page shell, title and description are server components, so they add no client JavaScript and are in the first HTML. The gallery needs state and gestures, so it is a client component, but I keep only the gallery client side rather than the whole page, and pass it serializable props such as image URLs.\n\nThe stock indicator is slow or fast-changing data. I fetch it in its own server component wrapped in a Suspense boundary with a skeleton of fixed size, so the shell and the LCP image stream immediately, and the stock number fills in without a layout shift. If it must be truly live, I would poll or subscribe from a small client component instead, because a streamed server render is a snapshot.\n\nTwo cautions. A client component that imports another module pulls that module into the client bundle, so I watch for accidental imports. And I avoid wrapping everything in a single Suspense, since then nothing streams usefully.\n\nI would check the bundle analyzer and the LCP and CLS numbers for the route.",
          keyPoints: [
            'Server by default, client at the smallest interactive leaves',
            'Passes serializable props across the boundary',
            'Suspense around slow data with a fixed-size fallback',
            'Truly live data needs a client subscription',
            'Watches bundle imports with an analyzer',
          ],
        },
      ],
      takeaway: 'Keep the client boundary small, stream slow data behind Suspense, and respect the serialization boundary.',
    },
    {
      id: 'br-bundle',
      title: 'Bundle splitting and tree shaking',
      level: 'core',
      setup: 'The main JavaScript bundle has grown to well over a megabyte and the team asks for a plan.',
      steps: [
        {
          id: 'br-bundle-1',
          kind: 'open',
          interviewer:
            'The initial bundle is huge and parse time is hurting us on mobile. How do you find out what is in it, and what do you do to shrink what loads up front?',
          modelAnswer:
            "I start with evidence: a bundle analyzer such as source-map-explorer or the webpack or Vite visualizer shows which modules dominate. Typically it is a charting library, a date library with locales, a rich-text editor, or a duplicated dependency.\n\nThen I apply a few levers. Route-based code splitting with dynamic `import()` so each route loads its own chunk. Component-level lazy loading for heavy things that are below the fold or behind a click, like charts, modals and editors. Tree shaking, which removes unused exports but only works with ES modules, side-effect-free packages and imports that name what they need. I replace whole-library imports, swap heavy libraries for lighter ones, and dedupe versions. I also set a performance budget in CI so growth is visible.\n\nTrade-offs: too many small chunks create request waterfalls and lose compression gains, so I preload chunks likely to be needed next, for example on link hover. Lazy loading shifts cost to interaction time, which can hurt INP if the user clicks and waits.\n\nI measure transferred size, parse and execute time in a throttled trace, and LCP and TBT.",
          keyPoints: [
            'Analyze the bundle before changing anything',
            'Route-level and component-level splitting via dynamic import',
            'Tree shaking needs ES modules and named imports',
            'Trade-off: waterfalls and lazy-load delay on interaction',
            'Budgets in CI and measurement of parse time',
          ],
        },
        {
          id: 'br-bundle-2',
          kind: 'code-bug',
          bridge: 'Good. Here is a file the analyzer pointed at. Where is the weight coming from?',
          interviewer: 'Which line pulls far more code than needed into the bundle?',
          code: {
            lang: 'typescript',
            source:
              "import _ from 'lodash'\n\nexport function createSearch(run: (q: string) => void) {\n  return _.debounce(run, 250)\n}",
          },
          bugLines: [1],
          explanation:
            'The default import of lodash pulls in the whole CommonJS build, which bundlers generally cannot tree shake. Import only debounce from lodash/debounce or use lodash-es with a named import.',
          fixedSource:
            "import debounce from 'lodash/debounce'\n\nexport function createSearch(run: (q: string) => void) {\n  return debounce(run, 250)\n}",
        },
        {
          id: 'br-bundle-3',
          kind: 'code-fill',
          bridge: 'Right. Now split off the heavy chart that lives behind a tab.',
          interviewer: 'Complete the lazy-loaded component.',
          lang: 'tsx',
          template:
            "const RevenueChart = ___(() => ___('./RevenueChart'))\n\nexport function Reports() {\n  return (\n    <Suspense fallback={<div style={{ height: 320 }} />}>\n      <RevenueChart />\n    </Suspense>\n  )\n}",
          blanks: [['lazy', 'React.lazy'], ['import']],
          explanation:
            'React.lazy takes a function returning a dynamic import(), which the bundler turns into a separate chunk. The Suspense fallback reserves height to avoid a layout shift.',
        },
        {
          id: 'br-bundle-4',
          kind: 'mcq',
          bridge: 'Good. Finally, a check on tree shaking assumptions.',
          interviewer: 'Which condition most reliably lets a bundler drop an unused export from a library?',
          options: [
            { text: 'The library is minified.', why: 'Minification shortens code but does not decide which modules are included. Dead export removal needs static analysis of ES module imports.' },
            { text: 'The library ships ES modules and declares it has no side effects, for example with sideEffects false in package.json.', why: 'Correct. Static import and export syntax lets the bundler see usage, and the side-effect flag lets it drop whole modules safely.' },
            { text: 'The library is loaded from a CDN.', why: 'A CDN affects delivery, not what the bundler includes. Externalizing a library also moves its full cost to the browser.' },
          ],
          answerIndex: 1,
        },
      ],
      takeaway: 'Measure first, split by route and interaction, and import only what you use.',
    },
    {
      id: 'br-media',
      title: 'Images and web fonts',
      level: 'core',
      setup: 'A portfolio site for an agency client is image-heavy, and the page jumps when its custom font loads.',
      steps: [
        {
          id: 'br-media-1',
          kind: 'open',
          interviewer:
            'This client site is mostly big photography and a custom typeface. How do you deliver the images and fonts so it is fast and does not jump around?',
          modelAnswer:
            "For images I serve modern formats, AVIF with WebP or JPEG fallback through `picture`, at several widths with `srcset` and `sizes`, so a phone never downloads a desktop file. Dimensions are always set to avoid layout shift. Below-the-fold images get `loading=lazy` and `decoding=async`, while the hero is eager with `fetchpriority=high`. An image CDN or build step handles resizing and quality, and I pick quality by eye and file size, not by a default.\n\nFor fonts I use WOFF2, self-host so I avoid an extra origin, and subset to the characters needed. I preload only the one or two files used above the fold. `font-display: swap` shows fallback text immediately but can shift layout when the real font arrives, so I choose a fallback with matched metrics using `size-adjust` and `ascent-override`, or use `optional` when a missing font is acceptable. Variable fonts can replace many static files.\n\nThe measurements are LCP resource timing, transferred bytes by type in the network panel, and CLS from font swaps.",
          keyPoints: [
            'Modern formats, responsive srcset and sizes',
            'Lazy-load below the fold, prioritize the hero',
            'WOFF2, self-hosted, subset, minimal preloads',
            'font-display choice and metric-matched fallbacks',
            'Measures bytes, LCP and CLS',
          ],
          code: {
            lang: 'text',
            source:
              "@font-face {\n  font-family: 'Inter';\n  src: url('/fonts/inter-var.woff2') format('woff2');\n  font-weight: 100 900;\n  font-display: swap;\n}\n@font-face {\n  font-family: 'Inter Fallback';\n  src: local('Arial');\n  size-adjust: 107%;\n  ascent-override: 90%;\n}",
          },
        },
        {
          id: 'br-media-2',
          kind: 'mcq',
          bridge: 'Good. Let me check that you know what the display values really do.',
          interviewer: 'Which statement about font-display is correct?',
          options: [
            { text: 'swap shows fallback text right away and swaps in the web font whenever it arrives.', why: 'Correct. Text is never invisible, but the late swap can shift layout if metrics differ.' },
            { text: 'block always shows fallback text first.', why: 'block does the opposite: it hides text for a short block period waiting for the font, which can hurt FCP.' },
            { text: 'optional guarantees the web font is always used after it downloads.', why: 'optional gives the font only a very short window. If it misses it, the fallback stays for that page view, which avoids shifts but may not show the web font.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'br-media-3',
          kind: 'code-fill',
          bridge: 'Right. Show me the responsive picture markup.',
          interviewer: 'Complete the picture element so AVIF-capable browsers get AVIF and others fall back.',
          lang: 'text',
          template:
            '<___>\n  <source type="image/___" srcset="/p-800.avif 800w, /p-1600.avif 1600w" sizes="100vw">\n  <img src="/p-800.jpg" width="1600" height="900" loading="lazy" alt="Gallery photo">\n</___>',
          blanks: [['picture'], ['avif'], ['picture']],
          explanation:
            'The picture element lets the browser pick the first source whose type it supports, and the nested img provides the fallback and holds the dimensions and alt text.',
        },
      ],
      takeaway: 'Right format, right size, reserved space, and a font strategy that does not hide or shift text.',
    },
    {
      id: 'br-cache',
      title: 'HTTP caching and CDN invalidation',
      level: 'core',
      setup: 'A deploy shipped a broken HTML page that users kept seeing for hours.',
      steps: [
        {
          id: 'br-cache-1',
          kind: 'open',
          interviewer:
            'Walk me through the caching headers you would set for a single-page app: the HTML, the hashed JS and CSS, and API responses. What goes wrong if you get it wrong?',
          modelAnswer:
            "I split by how the URL changes. Static assets with content hashes in their filenames never change at a given URL, so they get `Cache-Control: public, max-age=31536000, immutable`. The browser and CDN can keep them for a year, and a new deploy simply references new filenames.\n\nThe HTML entry point has a stable URL but points at those hashed files, so it must stay fresh. I serve it with `no-cache`, which means store but always revalidate, using an ETag or Last-Modified so unchanged responses cost a cheap 304. Marking HTML as long-lived is the classic mistake: users keep an old HTML that references assets that may no longer exist, so the page breaks after a deploy.\n\nFor API responses, it depends on sensitivity and freshness. Public, shared data can use `s-maxage` plus `stale-while-revalidate` so the CDN absorbs load. Per-user responses get `private` or `no-store`, and I set `Vary` correctly so the CDN does not serve one user's variant to another.\n\nI verify with curl -I, the Network panel's size and status columns, and the CDN's cache-hit ratio.",
          keyPoints: [
            'Hashed assets: long max-age with immutable',
            'HTML: no-cache with validators, not long-lived',
            's-maxage and stale-while-revalidate for shared API data',
            'private or no-store for personal data, correct Vary',
            'Verifies with headers and cache-hit ratio',
          ],
        },
        {
          id: 'br-cache-2',
          kind: 'code-bug',
          bridge: 'That is the right split. This is the server that caused our incident. Find the line.',
          interviewer: 'Which line caused users to see a stale broken page for hours after the deploy?',
          code: {
            lang: 'typescript',
            source:
              "import express from 'express'\nconst app = express()\n\napp.use('/assets', express.static('dist/assets', { maxAge: '1y', immutable: true }))\napp.get('/', (_req, res) => {\n  res.set('Cache-Control', 'public, max-age=31536000, immutable')\n  res.sendFile('dist/index.html', { root: process.cwd() })\n})\n\napp.listen(3000)",
          },
          bugLines: [6],
          explanation:
            'The HTML document is cached for a year as immutable, so browsers and the CDN keep serving the old entry point that references outdated asset names. HTML should be no-cache so each load revalidates.',
          fixedSource:
            "import express from 'express'\nconst app = express()\n\napp.use('/assets', express.static('dist/assets', { maxAge: '1y', immutable: true }))\napp.get('/', (_req, res) => {\n  res.set('Cache-Control', 'no-cache')\n  res.sendFile('dist/index.html', { root: process.cwd() })\n})\n\napp.listen(3000)",
        },
        {
          id: 'br-cache-3',
          kind: 'oneword',
          bridge: 'Right. You mentioned cheap 304 responses, so name the validator.',
          interviewer: 'Which response header carries an opaque version identifier that the browser sends back in If-None-Match?',
          accepted: ['etag', 'e-tag', 'entity tag'],
          explanation:
            'The ETag identifies a specific representation. The client sends it in If-None-Match, and the server replies 304 Not Modified with no body when it still matches.',
        },
        {
          id: 'br-cache-4',
          kind: 'open',
          bridge: 'Good. Now the hard part everyone jokes about.',
          interviewer:
            'A product price changed and the CDN keeps serving the old product page. How do you design invalidation so this is rare and fixable quickly?',
          modelAnswer:
            "I would prevent most of this by design. For pages that change, I use a short `s-maxage` with `stale-while-revalidate`, so the worst-case staleness is bounded and users still get fast responses. For assets I never invalidate, because versioned filenames make every deploy a new URL.\n\nFor content that must update right away, I use targeted purge. I tag cached responses with surrogate keys or cache tags, such as the product id, and when the catalog changes the service calls the CDN purge API for that tag. That is better than purging by path or purging everything, which causes a thundering herd on the origin. If the CDN supports it, I enable request collapsing or origin shielding to protect the origin.\n\nThe trade-offs are complexity and consistency: purge is asynchronous and propagates across edge locations in seconds, not instantly, so critical values such as the final price at checkout must come from an uncached API call. I also keep personalization out of cached pages.\n\nI would monitor cache-hit ratio, origin request rate after a purge, and add a way to see the cache status header on a response.",
          keyPoints: [
            'Bound staleness with s-maxage and stale-while-revalidate',
            'Versioned URLs avoid asset invalidation',
            'Tag-based or surrogate-key purge on change',
            'Avoids purge-all and protects origin',
            'Critical values bypass cache',
          ],
          code: {
            lang: 'text',
            source: 'Cache-Control: public, max-age=0, s-maxage=300, stale-while-revalidate=60\nSurrogate-Key: product-42 catalog\nVary: Accept-Encoding',
          },
        },
      ],
      takeaway: 'Version what never changes, revalidate what does, and purge by tag rather than all at once.',
    },
    {
      id: 'br-bfcache',
      title: 'Back/forward cache and unload handlers',
      level: 'core',
      setup: 'Analytics shows back-button navigations on the shop reload from scratch, and product wants them instant.',
      steps: [
        {
          id: 'br-bfcache-1',
          kind: 'open',
          interviewer:
            'Users hit Back from a product page and the listing reloads from scratch, losing scroll position. What is the back/forward cache, and how do you find out why our pages are not using it?',
          modelAnswer:
            "The bfcache keeps a whole page frozen in memory, DOM, JS heap and scroll position included, when the user navigates away. Back or forward then restores it instantly, with no network and no re-render. It is usually the cheapest big win for back navigations, and those are a large share of mobile traffic.\n\nPages get excluded for specific reasons. The classic ones are an `unload` handler, `Cache-Control: no-store` on the main document in some browsers and versions, an open connection such as a WebSocket or an in-flight fetch, and pages opened with a `window.opener` reference. Rules differ per browser and change over time, so I do not guess.\n\nTo debug I open DevTools, Application, Back/forward cache, and run the test. It lists the failure reasons per frame. In the field I can read `performance.getEntriesByType('navigation')[0].notRestoredReasons` where it is supported. The fixes are boring: replace `unload` with `pagehide` or `visibilitychange`, drop `no-store` where the page has no sensitive data, and close connections on `pagehide`, reopening them on `pageshow` when `event.persisted` is true.\n\nI would measure the share of back/forward navigations that were restored, and compare their LCP.",
          keyPoints: [
            'Restores a frozen full page, instant back navigation',
            'Blockers: unload handlers, no-store in some browsers, open connections, opener references',
            'Debugs with the DevTools Back/forward cache test and notRestoredReasons',
            'Uses pagehide and pageshow with persisted instead of unload',
            'Rules vary by browser, so verify rather than assume',
          ],
        },
        {
          id: 'br-bfcache-2',
          kind: 'code-bug',
          bridge: 'That is the workflow I want. This is the RUM flush code that DevTools flagged as the blocker.',
          interviewer: 'Which line makes the page ineligible for the bfcache and is also unreliable for sending data?',
          code: {
            lang: 'typescript',
            source:
              "const queue: unknown[] = []\nfunction flush() { navigator.sendBeacon('/rum', JSON.stringify(queue)) }\nwindow.addEventListener('unload', flush)",
          },
          bugLines: [3],
          explanation:
            'An unload listener blocks the bfcache in most browsers and does not fire reliably on mobile, where tabs are often just killed in the background. Flush on visibilitychange when the state becomes hidden, which fires in both cases.',
          fixedSource:
            "const queue: unknown[] = []\nfunction flush() { navigator.sendBeacon('/rum', JSON.stringify(queue)) }\ndocument.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush() })",
        },
        {
          id: 'br-bfcache-3',
          kind: 'mcq',
          bridge: 'Right. Now the other side: what breaks when a page does come back from the cache.',
          interviewer: 'After a bfcache restore, the cart badge shows a stale count, because nothing re-ran. What is the right fix?',
          options: [
            { text: 'Disable the bfcache for the whole site with no-store.', why: 'That throws away the win for every page to fix one stale widget.' },
            { text: 'Listen for pageshow and, when event.persisted is true, refresh the stale data.', why: 'Correct. A restored page does not reload or re-run scripts, but pageshow still fires with persisted set, so you refetch only what can be stale.' },
            { text: 'Listen for DOMContentLoaded again.', why: 'DOMContentLoaded does not fire on a bfcache restore, because the document was never torn down.' },
          ],
          answerIndex: 1,
        },
      ],
      takeaway: 'Make pages bfcache-eligible, flush on visibilitychange, and refresh stale state on pageshow when persisted.',
    },
    {
      id: 'br-eventloop',
      title: 'The browser event loop',
      level: 'core',
      setup: 'The interviewer turns to scheduling after the INP discussion.',
      steps: [
        {
          id: 'br-eventloop-1',
          kind: 'open',
          interviewer:
            'Explain the browser event loop. Where do promises, timers, user input and rendering fit, and why does it matter for responsiveness?',
          modelAnswer:
            "JavaScript on the main thread runs one task at a time. The event loop picks a task from a task queue, such as a timer callback, an input event or a message, and runs it to completion. After each task, and whenever the call stack empties, the browser drains the microtask queue completely: promise reactions and `queueMicrotask` callbacks. Only then can it move on to the next task, or do a rendering opportunity, where it runs `requestAnimationFrame` callbacks, style, layout and paint.\n\nThe consequences are important. Anything long, whether a task or a chain of microtasks, blocks input and rendering because nothing can interrupt it. A promise chain that keeps queuing microtasks can even starve rendering. And `setTimeout(fn, 0)` does not mean now; it means a new task later, after microtasks and possibly after a render.\n\nSo for responsiveness I keep tasks short, yield between chunks with `setTimeout`, `scheduler.yield` where available, or `requestIdleCallback` for low priority work, and move heavy computation to a worker. I confirm with long task markers in the Performance panel.",
          keyPoints: [
            'One task at a time, run to completion',
            'Microtasks drain after each task before rendering',
            'Rendering opportunity runs rAF, style, layout, paint',
            'Long tasks or microtask floods block input and paint',
            'Yield or move work off the main thread',
          ],
        },
        {
          id: 'br-eventloop-2',
          kind: 'mcq',
          bridge: 'Good. Let me see if you can apply it.',
          interviewer:
            'In a browser console, this runs: console.log(1); setTimeout(() => console.log(2), 0); Promise.resolve().then(() => console.log(3)); queueMicrotask(() => console.log(4)); console.log(5). What is the output order?',
          options: [
            { text: '1, 2, 3, 4, 5', why: 'This treats everything as ordered by source position. Synchronous code runs first and the timer is a later task.' },
            { text: '1, 5, 3, 4, 2', why: 'Correct. Synchronous logs run first, then the microtasks in the order queued, and the timer callback runs as a later task.' },
            { text: '1, 5, 2, 3, 4', why: 'This runs the timer before microtasks. Microtasks always drain before the next task, so 3 and 4 come before 2.' },
            { text: '1, 3, 4, 5, 2', why: 'Microtasks cannot run in the middle of the synchronous script; they wait until the current script task finishes.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'br-eventloop-3',
          kind: 'oneword',
          bridge: 'Right. Name the queue to finish.',
          interviewer: 'Promise reaction callbacks are run from which queue, which is drained completely after each task? One word, singular.',
          accepted: ['microtask', 'microtasks', 'microtask queue', 'micro task'],
          explanation:
            'Promise callbacks and queueMicrotask callbacks go on the microtask queue, which the engine drains completely after the current task and before rendering or the next task.',
        },
      ],
      takeaway: 'Tasks run to completion, microtasks drain before rendering, so keep both short.',
    },
    {
      id: 'br-workers',
      title: 'Web Workers, requestAnimationFrame and layout thrashing',
      level: 'deep',
      setup: 'A data-visualization page animates thousands of cards and parses a large CSV on upload.',
      steps: [
        {
          id: 'br-workers-1',
          kind: 'open',
          interviewer:
            'Users upload a 40 MB CSV and the tab freezes, and our card animation also stutters. How do you use workers and requestAnimationFrame to fix this?',
          modelAnswer:
            "The parsing is CPU-bound work with no DOM access, which is the textbook use for a Web Worker. I move the parse into a worker, send the file or its stream in, and post back results in chunks so the UI can show progress. Data is copied by structured clone, so for large buffers I use transferable objects, like an ArrayBuffer, which move ownership without copying. Workers cannot touch the DOM, and message passing has serialization cost, so I send compact results, not millions of objects. A worker also takes startup time and memory, so I only use one for work that is clearly heavy.\n\nFor animation I use `requestAnimationFrame` instead of timers. It runs right before the next paint, synced with the display, and pauses in background tabs. Inside a frame I batch DOM reads first and then writes, to avoid layout thrashing, and I animate `transform` and `opacity` so the compositor does the work without layout.\n\nI verify with the Performance panel: the main thread should show short tasks, the worker has its own track, and frame times should stay near 16 ms for 60 Hz.",
          keyPoints: [
            'CPU-bound, DOM-free work goes to a Web Worker',
            'Transferables avoid copy cost; messages are structured-cloned',
            'rAF runs before paint and syncs with the display',
            'Batch reads before writes to avoid layout thrashing',
            'Animate transform and opacity; check frame times',
          ],
          code: {
            lang: 'typescript',
            source:
              "const worker = new Worker(new URL('./parse.worker.ts', import.meta.url), { type: 'module' })\n\nexport function parseCsv(buffer: ArrayBuffer): Promise<Row[]> {\n  return new Promise((resolve, reject) => {\n    worker.onmessage = (e: MessageEvent<Row[]>) => resolve(e.data)\n    worker.onerror = reject\n    worker.postMessage(buffer, [buffer])\n  })\n}",
          },
        },
        {
          id: 'br-workers-2',
          kind: 'code-bug',
          bridge: 'Good. The card animation is where it stutters. Here is the resize code.',
          interviewer: 'Which line causes layout to be recalculated on every loop iteration?',
          code: {
            lang: 'typescript',
            source:
              "function resizeCards(cards: HTMLElement[]) {\n  for (const card of cards) {\n    const width = card.parentElement!.offsetWidth\n    card.style.width = width / 2 + 'px'\n  }\n}",
          },
          bugLines: [3],
          explanation:
            'Reading offsetWidth right after the previous iteration wrote a style forces the browser to run layout synchronously each time. Read all widths first, then write all styles.',
          fixedSource:
            "function resizeCards(cards: HTMLElement[]) {\n  const widths = cards.map((c) => c.parentElement!.offsetWidth)\n  cards.forEach((card, i) => { card.style.width = widths[i] / 2 + 'px' })\n}",
        },
        {
          id: 'br-workers-3',
          kind: 'code-fill',
          bridge: 'Right. Now the animation loop itself.',
          interviewer: 'Complete the loop so it runs once per frame and can be stopped.',
          lang: 'typescript',
          template:
            "let frameId = 0\nfunction tick(time: number) {\n  update(time)\n  frameId = ___(tick)\n}\nframeId = requestAnimationFrame(tick)\n\nfunction stop() {\n  ___(frameId)\n}",
          blanks: [['requestAnimationFrame', 'window.requestAnimationFrame'], ['cancelAnimationFrame', 'window.cancelAnimationFrame']],
          explanation:
            'Each frame must schedule the next one, and cancelAnimationFrame with the latest id stops the loop. Using a timer instead would not sync with the display refresh.',
        },
      ],
      takeaway: 'Move CPU work off the main thread, schedule visual work in rAF, and never interleave layout reads and writes.',
    },
    {
      id: 'br-lab',
      title: 'Auditing a heavy page end to end',
      level: 'deep',
      setup: 'The final question is the practical one: a deliberately heavy React page and a Lighthouse report.',
      steps: [
        {
          id: 'br-lab-1',
          kind: 'open',
          interviewer:
            'I hand you a React page with a 2 MB bundle, unoptimized images and blocking scripts, and Lighthouse reports LCP around 6 seconds. Describe how you would improve LCP and INP step by step, and how you would prove each change helped.',
          modelAnswer:
            "I treat it as a series of controlled experiments. First I set a baseline: Lighthouse on a throttled mobile profile, run several times and take the median, plus a Performance trace. I record LCP, TBT as an INP proxy, transferred bytes and the LCP element in a table.\n\nThen one change at a time. First the render-blocking pieces: `defer` the scripts and inline critical CSS. Then the LCP image: modern format, right dimensions, `fetchpriority=high`, and no lazy loading. Then the JavaScript: analyze the bundle, split by route, lazy-load heavy components and replace whole-library imports. Then caching: hashed assets with immutable, and HTML with no-cache. For INP I trace a real interaction, break long tasks, and use transitions or memoization for the slow renders.\n\nAfter each change I rerun the same setup and record the delta. If a change does not move the number, I revert it, since complexity without gain is a cost. Lab numbers prove direction, but I would also ship behind RUM collection and compare field p75 before and after.\n\nThe write-up lists the change, the metric affected, the measured effect and the trade-off, such as an extra request for a preload.",
          keyPoints: [
            'Establishes a repeatable throttled baseline with medians',
            'Changes one thing at a time and records the delta',
            'Order: blocking resources, LCP asset, JS size, caching, long tasks',
            'Reverts changes that do not help',
            'Confirms with field data after shipping',
          ],
        },
        {
          id: 'br-lab-2',
          kind: 'open',
          bridge: 'Good discipline. One more angle on that last point.',
          interviewer:
            'After your fixes, Lighthouse shows LCP at 1.9 seconds, but field data a month later shows 3.2 at p75. What would you investigate and what would you do?',
          modelAnswer:
            "A gap like that means the lab setup is not representing real users, so I look at who the real users are. I segment the RUM data by device class, connection type, country, route and browser. Often a slice of low-end phones or slow regions drags p75 up, and the lab profile never covered them.\n\nThen I use the attribution data: which element is the LCP in the field, and which phase is long. In the field the LCP element may differ from the lab one, for example a different image because of viewport size, a cookie banner, or personalized content. TTFB is also commonly worse for real users, because of cache misses, geography or an uncached HTML route. Third-party scripts, A/B testing tools and consent managers load in production but not in a clean lab run.\n\nI would reproduce the worst segment with slower CPU and network throttling and the same third parties, fix what shows up, such as TTFB from a CDN miss or an image served at the wrong size, and then watch the field p75 over the following weeks, remembering that CrUX is a rolling 28-day window, so improvement shows up gradually.",
          keyPoints: [
            'Lab and field differ because users and conditions differ',
            'Segments RUM by device, network, geography and route',
            'Checks whether the field LCP element differs',
            'Considers TTFB, third parties and cache misses',
            'Knows CrUX is a rolling window',
          ],
        },
        {
          id: 'br-lab-3',
          kind: 'mcq',
          bridge: 'That is the right instinct. Last check on a trade-off from your plan.',
          interviewer: 'You preloaded five large chunks and the hero image to speed things up, and LCP got worse. Why is that plausible?',
          options: [
            { text: 'Preload hints are ignored on mobile, so they only add markup.', why: 'Browsers do honor preload on mobile. The problem is what they do once honored.' },
            { text: 'Too many high-priority fetches compete for bandwidth with the actual LCP resource, delaying it.', why: 'Correct. Preload is not free: every preloaded byte competes with the critical path on constrained connections, so hint only what is truly critical.' },
            { text: 'Preload forces the scripts to execute before the HTML is parsed.', why: 'Preload only fetches and caches. It never executes a script or applies a stylesheet by itself.' },
          ],
          answerIndex: 1,
        },
      ],
      takeaway: 'Make performance work a measured loop, and treat field data as the final judge.',
    },
  ],
}
