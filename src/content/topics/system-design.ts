import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'system-design',
  number: 5,
  title: 'System design',
  tier: 'Tier 1 · Foundations',
  emoji: '📐',
  blurb: 'Estimation, building blocks, scaling moves, classic problems.',
  chains: [
    {
      id: 'sd-framework',
      title: 'A repeatable framework for any design question',
      level: 'warmup',
      setup: 'The interviewer opens with a one-line prompt and a blank whiteboard. How you spend the first five minutes tells them more than the boxes you draw later.',
      steps: [
        {
          id: 'sd-framework-1',
          kind: 'open',
          interviewer: 'Design a pastebin. Walk me through how you would approach this before you draw anything.',
          modelAnswer:
            "I do not start drawing. I run the same loop every time.\n\nFirst, requirements. Functional: create a paste, read it by id, optional expiry. Non-functional: read latency, availability target, durability, and whether pastes can be edited. Then scale: daily active users and the read to write ratio, because that decides everything downstream.\n\nSecond, estimate. From DAU I derive average and peak QPS, storage per year, and egress bandwidth. Third, the API and the data model, because they force me to be concrete. Fourth, a high-level picture: clients, load balancer, stateless app tier, metadata store, object store for the bodies, cache and CDN for reads.\n\nOnly then do I deep-dive into whatever the numbers say is the bottleneck, plus failure modes and trade-offs. For pastebin that is probably key generation and read-heavy caching. I would say my assumptions out loud and ask for correction, since the interviewer can redirect me cheaply at minute three and expensively at minute thirty.",
          keyPoints: [
            'Clarify functional and non-functional requirements and scale first',
            'Estimate QPS, storage and bandwidth from stated assumptions',
            'Define API and data model before architecture',
            'Draw a simple high-level design, then deep-dive on the numbers-driven bottleneck',
            'State assumptions out loud and invite correction',
          ],
          code: {
            lang: 'text',
            source:
              'Functional:     create paste, read by id, optional TTL\nNon-functional: read p99 < 200 ms, 99.9% available, durable\nScale:          5M DAU, 100:1 read:write, 10 KB average paste\nOut of scope:   editing, accounts, abuse detection (revisit later)',
            caption: 'A requirements block you can write in the first two minutes.',
          },
        },
        {
          id: 'sd-framework-2',
          kind: 'mcq',
          bridge: 'Good, that is the shape I want. Let me test the first move specifically.',
          interviewer: 'I say "design Instagram". What is the best thing to do in your first minute?',
          options: [
            { text: 'Draw the load balancer, app servers and database right away to show momentum.', why: 'Drawing before scoping locks you into an architecture for an unknown problem and signals you skip requirements.' },
            { text: 'Ask which features are in scope and what scale and latency we are targeting, then state assumptions.', why: 'Correct. "Instagram" could mean uploads, feed, stories, DMs or search; scope and scale decide the design.' },
            { text: 'Announce the database, for example sharded Cassandra, so the interviewer knows you have experience.', why: 'Picking technology before requirements is a classic anti-pattern; the right store depends on access patterns you have not established.' },
            { text: 'Start with sharding strategy because scale is the hard part of any large system.', why: 'Sharding is a late scaling move and may not be needed at all; you cannot justify it without numbers.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'sd-framework-3',
          kind: 'oneword',
          bridge: 'Right. You said a latency target, so let me check how you phrase it.',
          interviewer: 'Which latency statistic exposes the slow tail that an average hides, for example "99% of requests finish within 200 ms"?',
          accepted: ['p99', 'the p99', '99th percentile', 'percentile', 'p99 latency', 'tail latency'],
          explanation: 'Averages hide outliers. p99 (99th percentile) is the usual SLO statistic because the slowest 1% are often your most active users and a fan-out request hits the tail often.',
        },
        {
          id: 'sd-framework-4',
          kind: 'open',
          bridge: 'Fine. Now suppose you have drawn the boxes and there are twenty minutes left.',
          interviewer: 'How do you pick what to deep-dive on, and what do you cover once you pick it?',
          modelAnswer:
            "I let the numbers choose. I go back to my estimates and find the component under the most strain: the highest QPS path, the largest dataset, or the tightest latency budget. In pastebin that is the read path and unique id generation.\n\nOn the chosen component I cover four things. How it works at normal load. How it scales if traffic goes 10x, meaning which scaling move comes first. How it fails: what happens when this node, zone or dependency dies, and does the user see an error, stale data or nothing. And the trade-offs I accepted, such as eventual consistency on reads in exchange for cache hit rate.\n\nI also say what I would measure in production, for example cache hit ratio, p99 read latency and queue depth, because a design you cannot observe is not finished. Then I offer to go deeper somewhere else. The recommendation is to show judgement: one thing in real depth beats five things named.",
          keyPoints: [
            'Choose the deep-dive from the estimates, not from favourite technology',
            'Cover normal operation, 10x scaling, failure behaviour and trade-offs',
            'Name the metrics you would watch in production',
            'Depth on one component beats shallow coverage of many',
          ],
        },
      ],
      takeaway: 'Requirements, estimate, API, data, boxes, then deep-dive where the numbers hurt. State assumptions out loud; the process is what is being graded.',
    },
    {
      id: 'sd-estimation',
      title: 'Back-of-envelope estimation and availability maths',
      level: 'warmup',
      setup: 'You are asked to size a photo-sharing service on the spot. No calculator, but the interviewer expects clean arithmetic and sensible rounding.',
      steps: [
        {
          id: 'sd-estimation-1',
          kind: 'open',
          interviewer: 'A photo app has 100 million daily active users. Each uploads two photos a day and views fifty. Estimate QPS, storage per year and egress bandwidth.',
          modelAnswer:
            "I will say my assumptions first: 2 MB per original, 200 KB per thumbnail served on views, and 86,400 seconds a day.\n\nWrites: 100M users times 2 uploads is 200M uploads a day. Divide by 86,400 and I get about 2,300 uploads per second on average. Peak is typically 2 to 3x the average, so call it 7,000.\n\nStorage: 200M times 2 MB is 400 TB a day, which is roughly 146 PB a year before replication or thumbnails. That tells me object storage with lifecycle tiers, not a database.\n\nReads: 100M times 50 views is 5 billion a day, so about 58,000 per second average. At 200 KB each that is roughly 11.6 GB per second, or about 93 Gbps of egress.\n\nThe conclusion matters more than the digits: reads dominate about 25 to 1, and the egress number is impossible to serve from origin, so a CDN is mandatory and the origin only sees cache misses.",
          keyPoints: [
            'State assumptions (sizes, 86,400 s/day) before computing',
            'Average QPS = daily events / 86,400, then multiply for peak',
            'Storage = events per day x size x 365; note replication multiplier',
            'Derive reads versus writes ratio and conclude CDN and object storage',
            'Round aggressively and say "roughly"',
          ],
          code: {
            lang: 'python',
            source:
              'DAU = 100_000_000\nSECONDS = 86_400\nuploads = DAU * 2\nviews = DAU * 50\nprint("write qps", uploads / SECONDS)          # ~2,300\nprint("read qps", views / SECONDS)              # ~57,900\nprint("storage/day TB", uploads * 2 / 1_000_000) # 2 MB each -> 400 TB\nprint("egress GB/s", views / SECONDS * 0.2 / 1000)  # 200 KB each -> ~11.6',
            caption: 'Same arithmetic as a sanity-check script.',
          },
        },
        {
          id: 'sd-estimation-2',
          kind: 'mcq',
          bridge: 'Good numbers. Now the interviewer in me asks about the SLA you would promise for this thing.',
          interviewer: 'Product wants "four nines" availability for the upload API. Roughly how much downtime per year is that?',
          options: [
            { text: 'About 8.8 hours per year', why: 'That is three nines: 0.1% of 525,600 minutes is about 526 minutes, roughly 8.8 hours.' },
            { text: 'About 53 minutes per year', why: 'Correct. 0.01% of 525,600 minutes is about 52.6 minutes per year, or roughly 4.3 minutes in a 30-day month.' },
            { text: 'About 5 minutes per year', why: 'That is five nines: 0.001% of 525,600 minutes is about 5.3 minutes.' },
            { text: 'About 3.7 days per year', why: 'That is two nines: 1% of 525,600 minutes is about 5,256 minutes, roughly 3.65 days.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'sd-estimation-3',
          kind: 'oneword',
          bridge: 'Yes. Now a quick calibration on the cache you will put in front of the metadata store.',
          interviewer: 'Order of magnitude: how many simple operations per second can a single Redis node handle? Give me the rough range.',
          accepted: ['hundreds of thousands', '100k', '100,000', '100000', '100k+', 'hundred thousand', '100k ops/sec', '100k per second'],
          explanation: 'A single Redis instance typically handles on the order of 100k+ simple operations per second (often more with pipelining), versus a single Postgres at thousands of QPS for typical queries.',
        },
        {
          id: 'sd-estimation-4',
          kind: 'open',
          bridge: 'Good. Last twist: someone on the team says p99 is 100 ms per backend so we are fine.',
          interviewer: 'The photo page calls 20 backend services in parallel, each with p99 of 100 ms. What does the page latency look like, and why do averages mislead here?',
          modelAnswer:
            "That reasoning ignores tail amplification. If each backend is slow only 1% of the time, the page is slow whenever at least one of the 20 is slow.\n\nProbability all 20 are fast is 0.99 to the 20th, which is about 0.82. So roughly 18% of page loads hit at least one backend in its slow tail. The page p99 is therefore not 100 ms; it is closer to the individual p99.9 or worse of the slowest dependency. Averages are even less useful because the mean might be 10 ms while one in five users has a bad experience.\n\nMitigations: reduce fan-out by aggregating or caching, set timeouts and render partial results, hedge requests to a second replica after the p95 latency, and set SLOs on percentiles per dependency. I would measure per-dependency p99 and p99.9, and the page-level percentile, not the mean.",
          keyPoints: [
            'Tail amplification: P(at least one slow) = 1 - 0.99^N, about 18% for N=20',
            'Averages hide the tail; use percentiles',
            'Mitigate with fewer calls, caching, timeouts with partial results, hedged requests',
            'Set SLOs on percentiles per dependency and end to end',
          ],
          code: {
            lang: 'python',
            source:
              'n = 20\nslow_fraction = 1 - 0.99 ** n\nprint(round(slow_fraction, 3))  # 0.182',
            caption: 'Chance a fan-out request touches at least one slow backend.',
          },
        },
      ],
      takeaway: 'State assumptions, use 86,400 s/day, and always end with the architectural conclusion the numbers force. Think in percentiles: tails multiply across fan-out.',
    },
    {
      id: 'sd-url-shortener',
      title: 'URL shortener and key generation',
      level: 'core',
      setup: 'The classic warm-up that hides a real question: how do you mint short, unique keys at scale without a hot spot?',
      steps: [
        {
          id: 'sd-url-shortener-1',
          kind: 'open',
          interviewer: 'Design a URL shortener that handles 100 million new URLs a month. Give me requirements, rough numbers and the API.',
          modelAnswer:
            "Functional: create a short link, redirect to the long URL, optional custom alias and expiry. Non-functional: redirects are low latency and highly available; creation can tolerate slightly more latency.\n\nNumbers: 100M a month over about 2.6M seconds is roughly 40 writes per second. Assuming 100:1 read to write, that is about 4,000 redirects per second average and maybe 12,000 at peak. Storage: 100M times 12 months times 10 years is 12 billion links; at about 500 bytes each that is around 6 TB. That fits comfortably in one partitioned store, so this is a read-heavy, small-data problem, not a big-data one.\n\nAPI: a POST to create, a GET on the short code that returns a redirect. The key decision is how to generate codes, which I would deep-dive next. I would put a cache in front of reads since popular links follow a heavy-tailed distribution, and a CDN is possible if redirects are cacheable.",
          keyPoints: [
            'Write QPS about 40, read QPS about 4k (100:1), peak 3x',
            'Storage about 6 TB over 10 years: small dataset, read-heavy',
            'API: POST create, GET code returns redirect',
            'Cache hot links; key generation is the real design question',
          ],
          code: {
            lang: 'typescript',
            source:
              '// POST /v1/links\n// body: { url: string, alias?: string, expiresAt?: string }\n// 201 -> { code: "aZ3x9Q", shortUrl: "https://sho.rt/aZ3x9Q" }\n// 409 -> alias already taken\n// 400 -> invalid or disallowed URL\n\n// GET /:code\n// 302 -> Location: <long url>\n// 404 -> unknown or expired code',
            caption: 'API surface.',
          },
        },
        {
          id: 'sd-url-shortener-2',
          kind: 'mcq',
          bridge: 'OK, 12 billion links over ten years is what I had too. Now the key length.',
          interviewer: 'Using base62 (a-z, A-Z, 0-9), what is the minimum code length that covers 12 billion links?',
          options: [
            { text: '4 characters', why: '62^4 is about 14.8 million, far short of 12 billion.' },
            { text: '5 characters', why: '62^5 is about 916 million, still roughly 13 times too small.' },
            { text: '6 characters', why: 'Correct. 62^6 is about 56.8 billion, which covers 12 billion with around 4.7x headroom. 7 characters (3.5 trillion) is more than needed.' },
            { text: '7 characters', why: '62^7 is about 3.5 trillion; it works, but it is longer than the minimum and the question asks for the minimum.' },
          ],
          answerIndex: 2,
        },
        {
          id: 'sd-url-shortener-3',
          kind: 'code-fill',
          bridge: 'Right. So you take a unique integer and turn it into a code. Show me the encoder.',
          interviewer: 'Complete this base62 encoder so it converts a numeric id into a short code.',
          lang: 'python',
          template:
            'ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"\n\ndef encode(n: int) -> str:\n    if n == 0:\n        return ALPHABET[0]\n    out = []\n    while n > 0:\n        n, r = divmod(n, ___)\n        out.append(ALPHABET[r])\n    return "".join(reversed(out))',
          blanks: [['62', 'len(ALPHABET)', 'len(ALPHABET)']],
          explanation: 'Base62 means dividing by 62 (the alphabet size) repeatedly; each remainder indexes the alphabet. Reversing at the end puts the most significant digit first.',
        },
        {
          id: 'sd-url-shortener-4',
          kind: 'open',
          bridge: 'Fine, but where does the integer come from when you have twenty app servers?',
          interviewer: 'How do you generate unique ids across many servers without a bottleneck, and should the redirect be a 301 or a 302?',
          modelAnswer:
            "Three options for ids. Hashing the long URL and truncating is simple but collides, so you need a check-and-retry against the database. A single auto-increment counter is unique but becomes a bottleneck and single point of failure. My recommendation is range allocation: each app server leases a block of, say, 1,000 ids from a coordinator such as a database sequence or ZooKeeper, then hands them out locally. The coordinator is hit once per thousand writes, and if a server dies I just waste its unused block, which is harmless.\n\nSequential ids are guessable, so if enumeration matters I run the integer through a reversible scramble, such as a Feistel permutation, before base62.\n\nFor the redirect I would use 302 if I need analytics or want to change or expire the link, because a 301 is cached by browsers and I lose visibility. I would use 301 only for permanent, uncounted links. I would measure cache hit ratio and redirect p99.",
          keyPoints: [
            'Hash-and-truncate needs collision handling; single counter is a bottleneck',
            'Range or block allocation from a coordinator scales; wasted ids are fine',
            'Scramble ids if enumeration is a concern',
            '302 keeps analytics and mutability; 301 gets cached by browsers',
          ],
          code: {
            lang: 'typescript',
            source:
              'app.get("/:code", async (req, res) => {\n  const url = (await cache.get(req.params.code)) ?? (await db.findUrl(req.params.code));\n  if (!url) return res.sendStatus(404);\n  res.redirect(302, url);\n});',
            caption: 'Redirect handler: cache first, database on miss.',
          },
        },
      ],
      takeaway: 'Small data, read-heavy. The interesting part is collision-free key generation: allocate id ranges per server and base62-encode, rather than hashing or a single counter.',
    },
    {
      id: 'sd-rate-limiter',
      title: 'Distributed rate limiter',
      level: 'core',
      setup: 'Your API gateway needs per-key limits, enforced consistently across many instances. The interviewer wants algorithm, atomicity and failure behaviour.',
      steps: [
        {
          id: 'sd-rate-limiter-1',
          kind: 'open',
          interviewer: 'Design a rate limiter that allows 100 requests per minute per API key across 20 gateway instances. Which algorithm, and where does the state live?',
          modelAnswer:
            "For algorithm I would pick a token bucket: it allows short bursts up to the bucket size and refills at a steady rate, which matches how real clients behave. A fixed window counter is simplest but allows double the limit at a window boundary. A sliding window log is accurate but costs memory per request. A sliding window counter is a decent approximation.\n\nWith 20 instances, in-memory counters would allow up to 20x the limit, so the state must be shared. I would keep it in Redis, keyed by API key, with the check and update done atomically in one round trip, using a Lua script or a single INCR. Redis handles hundreds of thousands of operations per second, so one cluster is enough for this load.\n\nThe response on rejection is 429 with a Retry-After header. I would add a short local allowance so each gateway does not call Redis for every single request on very hot keys. I would measure limiter latency added per request, rejection rate, and Redis CPU.",
          keyPoints: [
            'Token bucket allows bursts with steady refill; fixed window has boundary double-burst',
            'Local counters multiply the limit by instance count; use shared state such as Redis',
            'Check and update must be atomic (Lua or INCR)',
            'Return 429 with Retry-After',
          ],
          code: {
            lang: 'python',
            source:
              'import time\n\nclass TokenBucket:\n    def __init__(self, rate, burst):\n        self.rate = rate          # tokens per second\n        self.burst = burst\n        self.tokens = burst\n        self.updated = time.monotonic()\n\n    def allow(self):\n        now = time.monotonic()\n        self.tokens = min(self.burst, self.tokens + (now - self.updated) * self.rate)\n        self.updated = now\n        if self.tokens >= 1:\n            self.tokens -= 1\n            return True\n        return False',
            caption: 'Single-process token bucket; the shared version moves this logic into one atomic Redis script.',
          },
        },
        {
          id: 'sd-rate-limiter-2',
          kind: 'code-bug',
          bridge: 'Good. A teammate wrote the Redis version like this and it lets too many requests through.',
          interviewer: 'Find the bug in this fixed-window limiter. Why does it exceed the limit under concurrency?',
          code: {
            lang: 'python',
            source:
              'def allow(r, key, limit, window):\n    count = int(r.get(key) or 0)\n    if count >= limit:\n        return False\n    r.incr(key)\n    if count == 0:\n        r.expire(key, window)\n    return True',
          },
          bugLines: [2, 5],
          explanation:
            'The read on line 2 and the increment on line 5 are separate commands, so many concurrent requests all read the same count below the limit and all proceed (check-then-act race). The expiry decision also uses the stale count, so the first requests can race and the key may never get a TTL. Increment first and decide from the returned value.',
          fixedSource:
            'def allow(r, key, limit, window):\n    n = r.incr(key)\n    if n == 1:\n        r.expire(key, window)\n    return n <= limit',
        },
        {
          id: 'sd-rate-limiter-3',
          kind: 'code-fill',
          bridge: 'Better. Now what does the client see when it is rejected?',
          interviewer: 'Fill in the rejection response so well-behaved clients know when to retry.',
          lang: 'typescript',
          template:
            'if (!allowed) {\n  return res\n    .status(___)\n    .set("___", String(retryAfterSeconds))\n    .json({ error: "rate_limited" });\n}',
          blanks: [['429'], ['Retry-After', 'retry-after']],
          explanation: '429 Too Many Requests is the standard status, and the Retry-After header tells clients how many seconds to wait, which lets them back off instead of hammering you.',
        },
        {
          id: 'sd-rate-limiter-4',
          kind: 'open',
          bridge: 'Now the failure case I care about: that Redis is in the hot path of every request.',
          interviewer: 'Redis becomes unreachable. What does your gateway do, and how do you keep it from becoming a single point of failure?',
          modelAnswer:
            "This is a fail-open versus fail-closed decision, and my default is fail open for most APIs: a limiter outage should degrade protection, not take down the product. For sensitive endpoints, such as login or SMS sending, I fail closed or fall back to a stricter local limit.\n\nConcretely, each gateway keeps a small in-memory bucket per key as a fallback. If Redis calls time out after a few milliseconds, tracked by a circuit breaker, the gateway uses the local limit, which is approximate: up to 20 instances times the local share, so I set each instance to about a twentieth of the global limit.\n\nFor availability I run Redis with replicas and automatic failover, accepting that a failover may lose a few counts, which is fine for rate limiting. For scale I shard keys across the cluster; a very hot key can use local pre-aggregation.\n\nI would alert on limiter timeout rate, fallback activation, and the gap between global and observed request rates.",
          keyPoints: [
            'Decide fail-open versus fail-closed per endpoint sensitivity',
            'Short timeout plus circuit breaker, then local approximate limits',
            'Approximate counts are acceptable; do not require strong consistency',
            'Replicas and sharding for Redis; monitor fallback usage',
          ],
        },
      ],
      takeaway: 'Token bucket on shared state, with the check and update in a single atomic operation. Decide fail-open versus fail-closed deliberately and give each gateway a local fallback.',
    },
    {
      id: 'sd-news-feed',
      title: 'News feed: fan-out on write versus read',
      level: 'deep',
      setup: 'A social app wants a home timeline that loads fast for everyone, including users who follow thousands of accounts and accounts that have tens of millions of followers.',
      steps: [
        {
          id: 'sd-news-feed-1',
          kind: 'open',
          interviewer: 'Design the home timeline for a social network. Contrast fan-out on write with fan-out on read.',
          modelAnswer:
            "With fan-out on read, I store posts by author and when you open the app I fetch the latest posts from everyone you follow and merge them. Writes are cheap but reads are expensive: hundreds of queries merged per request, which hurts p99.\n\nWith fan-out on write, when someone posts, a background worker pushes the post id into each follower's precomputed timeline, for example a Redis sorted set capped at a few hundred entries. Reads become a single cheap lookup, which suits a feed that is read far more than written. The cost is write amplification and storage, plus staleness when someone deletes a post.\n\nI would use fan-out on write as the default, done asynchronously via a queue so the post request returns immediately. The timeline stores ids only; the app hydrates post bodies from a cache. I would measure feed p99, fan-out lag from post to appearance, and queue depth.",
          keyPoints: [
            'Fan-out on read: cheap writes, expensive merged reads',
            'Fan-out on write: precomputed timelines, cheap reads, write amplification',
            'Fan-out happens asynchronously through a queue, not in the request path',
            'Store ids in the timeline and hydrate from cache',
          ],
          code: {
            lang: 'sql',
            source:
              'CREATE TABLE posts (\n  id BIGINT PRIMARY KEY,\n  author_id BIGINT NOT NULL,\n  body TEXT NOT NULL,\n  created_at TIMESTAMPTZ NOT NULL\n);\n\nCREATE TABLE follows (\n  follower_id BIGINT NOT NULL,\n  followee_id BIGINT NOT NULL,\n  PRIMARY KEY (follower_id, followee_id)\n);\n-- timelines live outside this DB: key = user id, value = sorted ids by time',
            caption: 'Source-of-truth tables; the precomputed timeline is a separate cache or store.',
          },
        },
        {
          id: 'sd-news-feed-2',
          kind: 'mcq',
          bridge: 'Makes sense for most users. Now a celebrity with 50 million followers posts.',
          interviewer: 'What goes wrong with pure fan-out on write, and what is the usual fix?',
          options: [
            { text: 'Nothing; queues absorb any load, so 50 million inserts are fine.', why: 'Queues smooth bursts but do not remove work; 50M writes per post still floods workers and storage and delays every other fan-out behind it.' },
            { text: 'Timelines become inconsistent, so switch the whole system to strong consistency with distributed transactions.', why: 'The issue is volume, not consistency; transactions across 50M timelines would be far worse.' },
            { text: 'The celebrity post triggers 50 million timeline writes and long lag; use a hybrid where celebrity posts are pulled and merged at read time.', why: 'Correct. Hybrid: fan out on write for normal accounts, skip it for very high follower counts and merge their recent posts into the timeline at read time.' },
            { text: 'Memory usage drops because timelines are shared, so no action is needed.', why: 'Per-user timelines are not shared; each follower gets their own entry, so memory and writes increase.' },
          ],
          answerIndex: 2,
        },
        {
          id: 'sd-news-feed-3',
          kind: 'code-bug',
          bridge: 'Good. Here is the endpoint that serves the timeline; users complain about duplicates and skipped posts.',
          interviewer: 'Why do users see duplicates and missing posts while scrolling, and which lines are responsible?',
          code: {
            lang: 'typescript',
            source:
              'app.get("/feed", async (req, res) => {\n  const page = Number(req.query.page ?? 0);\n  const rows = await db.query(\n    "SELECT * FROM feed_items WHERE user_id = $1 ORDER BY created_at DESC LIMIT 20 OFFSET $2",\n    [req.user.id, page * 20]\n  );\n  res.json(rows);\n});',
          },
          bugLines: [4, 5],
          explanation:
            'Offset pagination on a live feed is unstable: new items arrive at the top, shifting every later row, so the next page repeats items or skips them. OFFSET also makes the database scan and discard all earlier rows, getting slower on deep pages. Use keyset (cursor) pagination on a stable, unique ordering such as (created_at, id).',
          fixedSource:
            'app.get("/feed", async (req, res) => {\n  const { ts, id } = decodeCursor(req.query.cursor);\n  const rows = await db.query(\n    "SELECT * FROM feed_items WHERE user_id = $1 AND (created_at, id) < ($2, $3) ORDER BY created_at DESC, id DESC LIMIT 20",\n    [req.user.id, ts, id]\n  );\n  res.json({ items: rows, nextCursor: encodeCursor(rows.at(-1)) });\n});',
        },
        {
          id: 'sd-news-feed-4',
          kind: 'open',
          bridge: 'Right, cursors. Now show me the client side of that contract.',
          interviewer: 'Sketch the React hook for infinite scroll against that cursor API. What bugs should it avoid?',
          modelAnswer:
            "The hook keeps the items, the current cursor and a done flag. loadMore sends the cursor with the request, appends the results and stores the next cursor. The server returns the cursor, and the client treats it as opaque, so I can change the encoding later.\n\nThe bugs I guard against: double fetches, because a scroll observer can fire twice, so I use a ref as an in-flight lock; duplicates, since a new post can shift items between pages even with cursors in edge cases, so I dedupe by id; and stuck loading state, so I release the lock in a finally block. I also stop when the server returns no next cursor.\n\nFor a better experience I would prefetch the next page before the user hits the bottom, and show new posts behind a pill that says new posts available, rather than inserting at the top and shifting what the user is reading.",
          keyPoints: [
            'Opaque cursor from server; hook stores items, cursor, done',
            'In-flight lock to prevent double fetches; release in finally',
            'Dedupe by id when appending',
            'Stop when no next cursor; show new posts behind a pill instead of shifting the list',
          ],
          code: {
            lang: 'tsx',
            source:
              'export function useFeed() {\n  const [items, setItems] = useState<Item[]>([]);\n  const [cursor, setCursor] = useState<string | null>(null);\n  const [done, setDone] = useState(false);\n  const loading = useRef(false);\n\n  const loadMore = useCallback(async () => {\n    if (loading.current || done) return;\n    loading.current = true;\n    try {\n      const url = "/feed?limit=20" + (cursor ? "&cursor=" + encodeURIComponent(cursor) : "");\n      const body = await (await fetch(url)).json();\n      setItems((prev) => {\n        const seen = new Set(prev.map((p) => p.id));\n        return [...prev, ...body.items.filter((i: Item) => !seen.has(i.id))];\n      });\n      setCursor(body.nextCursor);\n      if (!body.nextCursor) setDone(true);\n    } finally {\n      loading.current = false;\n    }\n  }, [cursor, done]);\n\n  return { items, loadMore, done };\n}',
            caption: 'Infinite-scroll hook with an in-flight lock and id dedupe.',
          },
        },
      ],
      takeaway: 'Fan-out on write for ordinary accounts, pull-and-merge for celebrities, always asynchronous. Paginate feeds with cursors, never offsets.',
    },
    {
      id: 'sd-chat',
      title: 'Chat system: delivery, ordering and routing',
      level: 'deep',
      setup: 'A messaging product needs one-to-one and group chat with real-time delivery, offline support and sane ordering.',
      steps: [
        {
          id: 'sd-chat-1',
          kind: 'open',
          interviewer: 'Design a chat system for 50 million daily users. How do clients receive messages in real time and what do the servers look like?',
          modelAnswer:
            "Clients hold a persistent WebSocket connection to a gateway tier. WebSockets suit this because the server can push, and one connection carries both directions. Long polling is a fallback behind restrictive proxies.\n\nGateways are stateful in that they own connections, but they hold little else. When a client sends a message, the gateway authenticates it, appends it to a durable store with a per-conversation sequence number, acknowledges to the sender, then routes it to recipients. A separate stateless service handles history, groups and uploads over plain HTTP.\n\nCapacity: a single gateway can hold on the order of hundreds of thousands of idle connections with tuned file descriptors, so 50M users with perhaps 20M concurrent needs on the order of a hundred gateways plus headroom. I would store messages in a store partitioned by conversation id, because history is always read per conversation. I would measure connected sockets per node, send-to-deliver latency, and reconnect storms.",
          keyPoints: [
            'Persistent WebSocket connections to a gateway tier; HTTP for history and uploads',
            'Persist with a per-conversation sequence before routing; ack the sender',
            'Gateways hold connections, so capacity is planned in connections per node',
            'Partition message storage by conversation id',
          ],
          code: {
            lang: 'typescript',
            source:
              'type ClientMsg = { id: string; conversationId: string; body: string };\n\nwss.on("connection", (ws, req) => {\n  const userId = authenticate(req);\n  registry.set(userId, GATEWAY_ID); // Redis, TTL refreshed by heartbeats\n  ws.on("message", async (raw) => {\n    const msg: ClientMsg = JSON.parse(raw.toString());\n    const seq = await store.append(msg);\n    ws.send(JSON.stringify({ ack: msg.id, seq }));\n    await router.deliver(msg.conversationId, seq);\n  });\n});',
            caption: 'Gateway sketch: persist, ack, then route.',
          },
        },
        {
          id: 'sd-chat-2',
          kind: 'mcq',
          bridge: 'Good. Alice is connected to gateway 3 and Bob to gateway 41.',
          interviewer: 'How does a message from Alice reach Bob?',
          options: [
            { text: 'Look up Bob\'s gateway in a shared session registry and forward the message there, for example via pub/sub or a direct call.', why: 'Correct. A registry (such as Redis with TTLs refreshed by heartbeats) maps user to gateway so only the relevant gateway receives the message.' },
            { text: 'Broadcast every message to all gateways and let each one check if it has the recipient.', why: 'Works at tiny scale, but traffic multiplies by the number of gateways and wastes CPU and network.' },
            { text: 'Force everyone in a conversation to connect to the same gateway.', why: 'Breaks load balancing: large groups and popular users overload one node, and conversations cannot be rebalanced.' },
            { text: 'Have Bob poll the database every second for new rows.', why: 'Defeats real-time delivery and multiplies read load by every connected user.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'sd-chat-3',
          kind: 'open',
          bridge: 'Fine. Bob is on a train with no signal, and the group has 5,000 members.',
          interviewer: 'How do you guarantee delivery to offline users, keep messages ordered, and handle a 5,000 member group?',
          modelAnswer:
            "Every message is persisted before it is routed, so offline users lose nothing. On reconnect the client says the highest sequence number it has per conversation and the server sends everything after it. Push notifications wake the app but are only a hint, not the source of truth.\n\nOrdering: I assign a per-conversation monotonically increasing sequence number at write time, from the partition that owns the conversation. Clients order by that, not by device clocks. A global order across conversations is not needed.\n\nDelivery is at least once: if the client does not ack, the server resends, so the client dedupes by message id and the write path is idempotent on a unique client-generated id.\n\nFor a 5,000 member group I do not write 5,000 copies of the message. I store it once in the conversation log and keep a per-member read cursor. Online members are sent a small notification pointing to the sequence, and they fetch. I would measure delivery lag, resend rate and reconnect catch-up time.",
          keyPoints: [
            'Persist before routing; reconnect catches up by last-seen sequence',
            'Per-conversation sequence number, not client clocks',
            'At-least-once delivery with dedupe by client-generated id',
            'Groups: store once, per-member cursor, notify instead of copying',
          ],
          code: {
            lang: 'sql',
            source:
              'CREATE TABLE messages (\n  conversation_id BIGINT NOT NULL,\n  seq BIGINT NOT NULL,\n  message_id UUID NOT NULL,\n  sender_id BIGINT NOT NULL,\n  body TEXT NOT NULL,\n  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),\n  PRIMARY KEY (conversation_id, seq),\n  UNIQUE (conversation_id, message_id)\n);\n-- shard by conversation_id; history = range scan on seq',
            caption: 'Messages keyed by (conversation, seq); the unique message id makes retries safe.',
          },
        },
        {
          id: 'sd-chat-4',
          kind: 'oneword',
          bridge: 'You said clients retry and the server dedupes.',
          interviewer: 'What property must the send operation have so that retrying the same message several times has the same effect as sending it once?',
          accepted: ['idempotent', 'idempotency', 'idempotent operation', 'idempotence'],
          explanation: 'An idempotent operation can be applied repeatedly with the same result. Combined with at-least-once delivery and a client-generated unique id, it gives effectively-once behaviour.',
        },
      ],
      takeaway: 'Persist first, assign per-conversation sequence numbers, deliver at least once and dedupe by id. Route through a session registry, never by broadcast.',
    },
    {
      id: 'sd-notification',
      title: 'Notification service at scale',
      level: 'core',
      setup: 'Marketing can fire a campaign at ten million users while transactional alerts such as password resets must still arrive in seconds.',
      steps: [
        {
          id: 'sd-notification-1',
          kind: 'open',
          interviewer: 'Design a notification service for email, push and SMS. A campaign may target 10 million users, but password resets must not wait behind it.',
          modelAnswer:
            "I separate intake from delivery with queues. Producers call an API that validates the request, applies user preferences and quiet hours, renders the template, and enqueues one message per user and channel. The API returns 202 right away with an id.\n\nPriority isolation is the core requirement. I use separate queues, and separate worker pools, for transactional and bulk traffic, so a 10 million user campaign cannot starve password resets. Per channel there are dedicated workers because providers differ in rate limits and failure modes.\n\nWorkers call the provider, record status, and retry with backoff. Because delivery is at least once, I attach an idempotency key per user, event and channel, and dedupe so a retry does not text someone twice.\n\nBulk campaigns are throttled to a provider's rate limit and spread over time; 10 million emails at 1,000 per second is about 2.8 hours. I would measure queue age per priority, provider error rate, and delivery latency for transactional messages.",
          keyPoints: [
            'Asynchronous intake: validate, apply preferences, enqueue, return 202',
            'Separate queues and workers for transactional versus bulk',
            'Per-channel workers because providers have different limits',
            'Idempotency key to prevent duplicate sends on retry',
            'Throttle bulk campaigns to provider rate limits',
          ],
          code: {
            lang: 'text',
            source:
              'POST /v1/notifications\n{\n  "idempotencyKey": "order-123-shipped",\n  "userId": "u_42",\n  "template": "order_shipped",\n  "channels": ["push", "email"],\n  "priority": "transactional"\n}\n-> 202 { "id": "n_9f2" }',
            caption: 'Intake API; priority selects the queue.',
          },
        },
        {
          id: 'sd-notification-2',
          kind: 'code-bug',
          bridge: 'Good. The first version of the campaign endpoint was written like this, and it times out in production.',
          interviewer: 'What is wrong with this campaign sender?',
          code: {
            lang: 'typescript',
            source:
              'app.post("/campaigns/:id/send", async (req, res) => {\n  const users = await db.users.findAll({ campaign: req.params.id });\n  for (const u of users) {\n    await emailProvider.send({ to: u.email, template: "promo" });\n  }\n  res.json({ sent: users.length });\n});',
          },
          bugLines: [3, 4],
          explanation:
            'Fan-out is done synchronously inside the request: millions of sequential provider calls will exceed any HTTP timeout, hold the connection, and lose all progress if the process dies, with no way to resume without double-sending. Enqueue one job per recipient with an idempotency key, return 202, and let workers send at a controlled rate.',
          fixedSource:
            'app.post("/campaigns/:id/send", async (req, res) => {\n  const users = await db.users.findAll({ campaign: req.params.id });\n  await queue.sendBatch(users.map((u) => ({\n    key: "campaign-" + req.params.id + "-" + u.id,\n    to: u.email,\n    template: "promo",\n  })));\n  res.status(202).json({ queued: users.length });\n});',
        },
        {
          id: 'sd-notification-3',
          kind: 'mcq',
          bridge: 'Better. Now the email provider starts returning 429 and occasional 503s.',
          interviewer: 'What retry policy do you want in the workers?',
          options: [
            { text: 'Retry immediately in a tight loop up to 10 times.', why: 'Immediate retries amplify load on an already struggling provider and make rate limiting worse.' },
            { text: 'Retry forever every second until it succeeds.', why: 'Fixed-interval infinite retries synchronise workers, never give up on poison messages, and block the queue.' },
            { text: 'Exponential backoff with jitter, a bounded number of attempts, then a dead-letter queue.', why: 'Correct. Backoff reduces pressure, jitter avoids synchronised retry waves, bounded attempts stop poison messages, and the DLQ preserves them for inspection and replay.' },
            { text: 'Drop the message on the first failure and log it.', why: 'Loses notifications on transient errors; unacceptable for password resets and order updates.' },
          ],
          answerIndex: 2,
        },
        {
          id: 'sd-notification-4',
          kind: 'code-fill',
          bridge: 'Yes. And at-least-once retries mean you need dedupe at the worker.',
          interviewer: 'Complete the Redis command that claims a send slot atomically, only if it was not already taken, expiring after a day.',
          lang: 'bash',
          template: 'redis-cli SET notif:order-123-shipped:u_42:email 1 ___ ___ 86400',
          blanks: [['NX'], ['EX']],
          explanation: 'SET with NX only sets the key if it does not exist, so exactly one worker wins the claim; EX 86400 expires it after 24 hours so the keyspace does not grow forever. NX and EX in one command is atomic.',
        },
      ],
      takeaway: 'Accept fast and deliver asynchronously. Isolate transactional from bulk traffic with separate queues, retry with jittered backoff and dedupe with idempotency keys.',
    },
    {
      id: 'sd-file-storage',
      title: 'Dropbox-style file storage and sync',
      level: 'deep',
      setup: 'Users keep large files in sync across laptops and phones. The interviewer wants upload path, dedupe, and conflict handling.',
      steps: [
        {
          id: 'sd-file-storage-1',
          kind: 'open',
          interviewer: 'Design a file sync service like Dropbox. How do you store files so that editing a 2 GB file does not re-upload 2 GB?',
          modelAnswer:
            "I split storage into two layers: metadata in a relational database, and file bytes in object storage. Files are broken into chunks, typically a few megabytes each, and each chunk is addressed by its content hash.\n\nThe client computes the hash of each chunk and asks the server which hashes it already has. It uploads only the missing chunks. So changing a few bytes in a 2 GB file re-uploads one or two chunks. Identical chunks across files or users are stored once, which gives deduplication, though cross-user dedupe has privacy implications that I would flag, since it can reveal whether someone else has a file.\n\nA file version is just an ordered list of chunk hashes, so versions are cheap and rollback is a metadata change. The metadata database holds files, versions and a reference count per chunk for garbage collection. Fixed-size chunks are simple; content-defined chunking survives insertions better. I would measure bytes uploaded versus file size, dedupe ratio and chunk lookup latency.",
          keyPoints: [
            'Metadata in a database; bytes in object storage',
            'Chunk files and address chunks by content hash',
            'Upload only chunks the server does not have',
            'Versions are lists of chunk hashes; reference count for garbage collection',
            'Note cross-user dedupe privacy trade-off',
          ],
          code: {
            lang: 'sql',
            source:
              'CREATE TABLE file_versions (\n  file_id BIGINT NOT NULL,\n  version INT NOT NULL,\n  size BIGINT NOT NULL,\n  chunk_hashes TEXT[] NOT NULL,\n  PRIMARY KEY (file_id, version)\n);\n\nCREATE TABLE chunks (\n  hash CHAR(64) PRIMARY KEY,\n  size INT NOT NULL,\n  refcount BIGINT NOT NULL DEFAULT 0\n);',
            caption: 'A version is an ordered list of chunk hashes.',
          },
        },
        {
          id: 'sd-file-storage-2',
          kind: 'mcq',
          bridge: 'Good. Now how do the bytes get from the client to storage?',
          interviewer: 'A user uploads a 5 GB file over a flaky connection. Which upload path is best?',
          options: [
            { text: 'POST the whole file as a base64 JSON body to the API server.', why: 'Base64 inflates size by about a third and forces the app server to buffer enormous bodies in memory.' },
            { text: 'Stream the file through the API server, which writes it to the database as a BLOB.', why: 'Ties up app servers on slow uploads, bloats the database, and cannot resume cleanly.' },
            { text: 'Have the client send the file to a single dedicated upload server that stores it locally on disk.', why: 'Local disk is a single point of failure and not durable or scalable; you would rebuild object storage badly.' },
            { text: 'The API issues presigned URLs and the client uploads chunks directly to object storage in parallel, retrying individual chunks.', why: 'Correct. Bytes bypass your servers, chunks can be retried or resumed independently, and the API only handles small metadata calls.' },
          ],
          answerIndex: 3,
        },
        {
          id: 'sd-file-storage-3',
          kind: 'open',
          bridge: 'Right. Two laptops now edit the same document while one is offline.',
          interviewer: 'How do other devices learn about changes, and what happens when two devices edit the same file concurrently?',
          modelAnswer:
            "For change notification, each user has a monotonically increasing change cursor. A device keeps its last cursor and long-polls an endpoint that returns entries after it, or receives a push over a persistent connection that simply says changes available. The device then fetches the delta by cursor, so a device that was offline for a week catches up with the same call.\n\nFor conflicts, uploads carry the base version the edit was made against. The server accepts an update only if the base equals the current head, using a compare-and-set on the version. If not, the client has been working on stale data. For opaque binary files I would not try to merge: I keep both, saving the loser as a conflicted copy and letting the user decide. Text and structured documents can use three-way merge or operational transforms, but that is a separate system.\n\nI would measure sync latency from edit to other device, conflict rate, and long-poll connection count.",
          keyPoints: [
            'Per-user change cursor; devices long-poll or get a push hint and fetch deltas',
            'Updates carry base version and use compare-and-set on the head',
            'Binary conflicts: keep both as a conflicted copy',
            'Merging text needs a dedicated mechanism',
          ],
          code: {
            lang: 'text',
            source:
              'GET /v1/changes?cursor=8812&timeout=30\n-> { "cursor": 8840,\n     "entries": [ { "fileId": 17, "version": 5, "op": "update" } ] }\n\nPUT /v1/files/17  (If-Match: "version-4")\n-> 200 new version 5\n-> 412 Precondition Failed -> client creates conflicted copy',
            caption: 'Cursor-based sync and optimistic concurrency with If-Match.',
          },
        },
        {
          id: 'sd-file-storage-4',
          kind: 'code-fill',
          bridge: 'Last thing: users delete files by mistake and want them back.',
          interviewer: 'Turn on object versioning for the bucket so overwritten or deleted objects can be recovered.',
          lang: 'hcl',
          template:
            'resource "aws_s3_bucket_versioning" "files" {\n  bucket = aws_s3_bucket.files.id\n  versioning_configuration {\n    status = "___"\n  }\n}',
          blanks: [['Enabled']],
          explanation: 'Setting versioning status to Enabled keeps prior versions when objects are overwritten or deleted. Pair it with a lifecycle rule to expire old noncurrent versions so storage cost stays bounded.',
        },
      ],
      takeaway: 'Metadata in a database, content-addressed chunks in object storage, direct-to-storage uploads, and cursor-based sync with optimistic concurrency.',
    },
    {
      id: 'sd-caching',
      title: 'Caching strategy and invalidation',
      level: 'core',
      setup: 'Reads are overwhelming the database. You reach for a cache, and the interviewer starts asking what can go wrong.',
      steps: [
        {
          id: 'sd-caching-1',
          kind: 'open',
          interviewer: 'Your product page is read-heavy and the database CPU is climbing. Where do you add caching and which pattern do you use?',
          modelAnswer:
            "I would cache in layers, closest to the user first. Static assets and cacheable pages go behind a CDN with proper Cache-Control headers. Then an application cache such as Redis for hot rows and computed results. The database buffer pool is the last layer and I do not tune it first.\n\nFor the application cache I default to cache-aside: on read, check the cache, on a miss load from the database and populate with a TTL. It is simple, the cache is optional so an outage degrades performance rather than correctness, and only requested data is stored. Write-through keeps the cache fresh by writing to both, at the cost of write latency and caching data nobody reads. Write-back is fast but risks data loss, so I avoid it for primary data.\n\nEvery entry gets a TTL, which bounds staleness and memory. I would measure hit ratio, database QPS before and after, and p99 on both hit and miss paths.",
          keyPoints: [
            'Layered caching: CDN, application cache, database',
            'Cache-aside as default; cache failure should not break correctness',
            'Write-through and write-back trade latency or durability for freshness',
            'Always set a TTL; track hit ratio',
          ],
          code: {
            lang: 'python',
            source:
              'def get_user(uid):\n    key = "user:" + str(uid)\n    cached = redis.get(key)\n    if cached:\n        return json.loads(cached)\n    user = db.fetch_user(uid)\n    redis.set(key, json.dumps(user), ex=300)\n    return user',
            caption: 'Cache-aside with a five minute TTL.',
          },
        },
        {
          id: 'sd-caching-2',
          kind: 'code-bug',
          bridge: 'OK. Another team copied your pattern for the product catalogue and had an outage.',
          interviewer: 'This version caused a database meltdown when a popular product changed. What is wrong?',
          code: {
            lang: 'python',
            source:
              'def get_product(pid):\n    cached = redis.get("product:" + pid)\n    if cached:\n        return json.loads(cached)\n    row = db.fetch_product(pid)\n    redis.set("product:" + pid, json.dumps(row))\n    return row',
          },
          bugLines: [5, 6],
          explanation:
            'There is no TTL on line 6, so entries are never refreshed and stale data lives forever and memory grows unbounded. Line 5 is unprotected: when a hot key is missing or evicted, every concurrent request misses together and hits the database at once (cache stampede). Add a TTL with jitter, and coalesce misses with a lock or single-flight.',
          fixedSource:
            'def get_product(pid):\n    key = "product:" + pid\n    cached = redis.get(key)\n    if cached:\n        return json.loads(cached)\n    with single_flight(key):\n        row = db.fetch_product(pid)\n        redis.set(key, json.dumps(row), ex=300 + random.randint(0, 60))\n    return row',
        },
        {
          id: 'sd-caching-3',
          kind: 'code-fill',
          bridge: 'Good. The same idea applies at the CDN for assets with hashed filenames like app.3f9c2.js.',
          interviewer: 'Fill in the header so browsers and the CDN cache a fingerprinted asset for a year without revalidating.',
          lang: 'text',
          template: 'Cache-Control: public, max-age=___, ___',
          blanks: [['31536000'], ['immutable']],
          explanation: 'One year is 31,536,000 seconds. The immutable directive tells browsers not to revalidate during that lifetime. This is safe because a content change produces a new filename, so you never need to purge.',
        },
        {
          id: 'sd-caching-4',
          kind: 'open',
          bridge: 'Now the hard part everyone jokes about: invalidation when the data changes.',
          interviewer: 'A user updates their profile. How do you keep the cache consistent with the database, and what race can still bite you?',
          modelAnswer:
            "My default is to write the database first and then delete the cache key, rather than updating it. Deleting is simpler: the next read repopulates from the source of truth, and I do not have to compute the cached representation in the write path.\n\nThe race: a reader misses the cache, reads the old row from the database, then the writer commits and deletes the key, and finally the slow reader writes the old value into the cache. Now the cache is stale until the TTL expires. That window is small but real. Deleting the cache before the write is worse, because readers repopulate with old data immediately.\n\nMy mitigations are a TTL as a safety net, so staleness is bounded to minutes. For stricter cases I use versioned keys or store a version number and refuse to overwrite with an older one, or do a delayed second delete. For cross-service invalidation I publish change events, for example via an outbox, and consumers purge. I accept eventual consistency and measure staleness complaints and invalidation lag.",
          keyPoints: [
            'Write DB then delete key; avoid delete-before-write',
            'Race: slow reader repopulates the old value after the delete',
            'TTL bounds staleness; versioned keys or delayed delete tighten it',
            'Use change events for cross-service invalidation; accept eventual consistency',
          ],
        },
      ],
      takeaway: 'Cache-aside with a TTL on every key, protection against stampedes, and invalidation by deleting after the database write. Accept bounded staleness explicitly.',
    },
    {
      id: 'sd-monolith',
      title: 'Scaling moves and when not to split the monolith',
      level: 'core',
      setup: 'A growing startup is hitting its first performance wall, and someone has proposed rewriting everything as microservices.',
      steps: [
        {
          id: 'sd-monolith-1',
          kind: 'open',
          interviewer: 'We are eight engineers with one Rails or Django monolith on a single Postgres. Latency is rising and the CTO wants microservices. What is your take?',
          modelAnswer:
            "I would push back and ask what problem we are solving. Microservices solve organisational scaling and independent deployment or scaling needs. They do not fix a slow query, and they add network failures, distributed transactions, versioned contracts and operational overhead that eight engineers will feel every day.\n\nI would first find the bottleneck with data: slow query logs, APM traces, CPU and connection metrics. Then use the cheapest moves in order. Vertical scaling buys time quickly. Fix indexes and N+1 queries. Add caching for hot reads. Add read replicas for read-heavy load. Scale the stateless app tier horizontally behind a load balancer. Move slow work such as emails and report generation to a queue. Only after that consider partitioning the data, and only then extracting a service.\n\nMy recommendation: stay a monolith, but make it modular with enforced boundaries so a later split is cheap. I would revisit when team size or deploy contention, not request volume, becomes the pain.",
          keyPoints: [
            'Ask what problem microservices would solve; they add operational cost',
            'Measure first: slow queries, traces, saturation',
            'Order: vertical, indexes, cache, read replicas, horizontal app, async, partitioning, services',
            'Recommend a modular monolith until team or deploy pain justifies a split',
          ],
        },
        {
          id: 'sd-monolith-2',
          kind: 'mcq',
          bridge: 'Fair. Make it concrete: the data tells you Postgres is the bottleneck.',
          interviewer: 'The primary Postgres sits at 85% CPU, 95% of queries are reads of the same popular rows, and indexes are already good. What is the best next move?',
          options: [
            { text: 'Cache hot reads and add a read replica for the remaining read traffic.', why: 'Correct. A cache absorbs repeated reads of popular rows and a replica adds read capacity; both are cheap and reversible compared with restructuring.' },
            { text: 'Split the application into microservices, each with its own database.', why: 'Does not reduce the read load on the hot rows and adds distributed complexity; it is a late move.' },
            { text: 'Shard the database by user id immediately.', why: 'Sharding is expensive, hard to undo, and unnecessary when caching and replicas have not been tried.' },
            { text: 'Rewrite the app on a NoSQL database.', why: 'A rewrite is high risk and slow, and the workload (hot reads) is solved by caching, not by a different data model.' },
          ],
          answerIndex: 0,
        },
        {
          id: 'sd-monolith-3',
          kind: 'oneword',
          bridge: 'Agreed. You mentioned keeping boundaries inside the monolith.',
          interviewer: 'What do we call a single deployable application whose code is organised into well-separated modules with enforced boundaries?',
          accepted: ['modular monolith', 'a modular monolith', 'modulith'],
          explanation: 'A modular monolith keeps one deployment unit but enforces module boundaries and clear interfaces, getting most of the clarity of services without network and operational cost, and making a later extraction cheaper.',
        },
        {
          id: 'sd-monolith-4',
          kind: 'open',
          bridge: 'Good. A year later we are 60 engineers. When is splitting the right call?',
          interviewer: 'Now we are 60 engineers and deploys keep blocking each other. When and how do you extract services?',
          modelAnswer:
            "At that size the pain is different, and it justifies splitting. Signals I look for: teams blocked by a shared release train, one component with a very different scaling profile, such as video transcoding versus CRUD, different compliance or availability needs, or a module whose failures should not take everything down.\n\nI would extract along business seams, not technical layers, and pick the one with the clearest boundary and its own data. I use the strangler pattern: route traffic for that capability to the new service gradually, keeping the monolith as fallback, and migrate data with dual writes or change data capture, then cut over.\n\nI avoid sharing a database between services, because that is a distributed monolith. I accept the costs knowingly: service-to-service timeouts and retries, idempotency, tracing, contract tests, and eventual consistency instead of transactions.\n\nOne service at a time, with a measurable goal such as independent deploy frequency, rather than a big-bang rewrite. I would track deploy lead time and cross-team incidents.",
          keyPoints: [
            'Split for team and deploy contention, differing scaling or compliance needs',
            'Extract along business seams with their own data',
            'Strangler pattern with gradual traffic shift; avoid big-bang rewrites',
            'Do not share a database; plan for retries, idempotency, tracing and eventual consistency',
          ],
        },
      ],
      takeaway: 'Scale in order of cost: tune, cache, replicate, scale out, go async, partition, and only then split services. Stay a modular monolith until team and deploy friction, not traffic, says otherwise.',
    },    {
      id: 'sd-reliability-dr',
      title: 'Multi-AZ, multi-region and disaster recovery',
      level: 'core',
      setup: 'The interviewer has the design on the board and now asks what happens when a zone, or a whole region, goes away.',
      steps: [
        {
          id: 'sd-reliability-dr-1',
          kind: 'open',
          interviewer: 'The business says the checkout service must recover from a regional outage within 15 minutes with at most a minute of data loss. How do you design for that, and what would you push back on?',
          modelAnswer:
            "I start from the two numbers: RTO, how long we can be down, and RPO, how much data we can lose. They decide the architecture and the bill, so I make the business confirm them with the price attached.\n\nWithin a region I run across at least two or three availability zones by default: stateless tiers behind a load balancer in every zone, and the database with a synchronous standby in another zone, so a zone loss is a failover of a minute or two and loses nothing.\n\nFor a regional failure the options go up in cost: restore from cross-region backups, which has an RTO of hours; pilot light, where the data is replicated and the compute is off; warm standby with a scaled-down copy running; and active-active. A 15 minute RTO realistically means warm standby or better. The hard part is always data. Cross-region replication is asynchronous, so an RPO of one minute means monitoring replication lag against that budget, and true active-active means handling write conflicts.\n\nI'd push back on assuming it works without being exercised, and on hidden shared dependencies like DNS, certificates, secrets or the container registry living in the failed region. I'd run a game day and measure the real recovery time.",
          keyPoints: [
            'Starts from RTO and RPO and attaches cost',
            'Multi-AZ by default with a standby database in another zone',
            'Names the cross-region ladder: backup and restore, pilot light, warm standby, active-active',
            'Data replication lag is the real constraint on RPO',
            'Checks hidden regional dependencies and rehearses',
          ],
        },
        {
          id: 'sd-reliability-dr-2',
          kind: 'mcq',
          bridge: 'Fair. Now a different system, an internal reporting tool, where the owners say they can live with a day of data loss and several hours of downtime.',
          interviewer: 'Which regional DR strategy fits best?',
          options: [
            {
              text: 'Active-active across two regions with conflict resolution',
              why: 'It meets the requirement and far exceeds it, at several times the cost and complexity. Wrong tool for a tolerance of hours.',
            },
            {
              text: 'Warm standby with a scaled-down copy always running',
              why: 'Faster than needed, and you pay for idle infrastructure around the clock to save time nobody asked for.',
            },
            {
              text: 'Cross-region backup copies plus infrastructure as code, restored on demand',
              why: 'Correct. With an RPO and RTO measured in hours to a day, copied backups and a rehearsed rebuild are the cheapest option that meets the stated tolerance.',
            },
            {
              text: 'No plan; the cloud provider handles regional failures for you',
              why: 'Providers run their infrastructure, not your data recovery. A regional outage is your problem to design for.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'sd-reliability-dr-3',
          kind: 'oneword',
          bridge: 'Good. Quick vocabulary before we move on.',
          interviewer: 'Which acronym names the maximum time a service can be down before the business is unacceptably harmed?',
          accepted: ['rto', 'recovery time objective'],
          explanation: 'RTO, the recovery time objective, is the allowed downtime. RPO, the recovery point objective, is the allowed data loss. A design is judged against both, and each rung up the DR ladder buys a smaller number for a higher cost.',
        },
        {
          id: 'sd-reliability-dr-4',
          kind: 'open',
          bridge: 'Right. And the plan you described has never been run.',
          interviewer: 'How do you test a DR plan without risking production, and what usually turns out to be broken?',
          modelAnswer:
            "I'd test it in layers, cheapest first. Restores come first: a scheduled job restores the latest backup into a scratch environment and checks it, with row counts, a checksum on key tables and an application smoke test, and it records how long the restore took. That gives me a measured RTO instead of a guess.\n\nNext, failover drills in staging that mirror production topology, then a game day in production in a low-traffic window, with a rollback plan, a named incident commander and the business told in advance. I'd rehearse the zone loss first, because it is common and cheap to simulate by draining one zone, and the region failover later.\n\nWhat usually breaks is not the database. It's the surroundings: DNS TTLs that are longer than the RTO, certificates or secrets that exist only in the primary region, a CI or container registry in the failed region so you can't deploy, quotas in the standby region that are too low to scale up, and runbooks that depend on a person who is on holiday. I'd turn each finding into a fix and re-run until the measured numbers meet the targets.",
          keyPoints: [
            'Automated restore tests with verification and measured time',
            'Staging drills, then a scheduled production game day with rollback',
            'Starts with zone loss before full region failover',
            'Lists usual culprits: DNS TTL, secrets and certs, registry, quotas',
            'Fixes findings and repeats until RTO and RPO are met',
          ],
        },
      ],
      takeaway: 'Start from RTO and RPO, pick the cheapest rung of the DR ladder that meets them, and prove it with restores and game days, since the broken part is usually a dependency nobody listed.',
    },
    {
      id: 'sd-id-generation',
      title: 'Choosing IDs: UUIDs, time-ordered IDs and Snowflake',
      level: 'core',
      setup: 'A new orders service needs primary keys that work across several services and shards. The interviewer pushes on index behaviour and what the ID leaks.',
      steps: [
        {
          id: 'sd-id-generation-1',
          kind: 'open',
          interviewer: 'You need globally unique IDs for orders, generated by many app servers without a central counter. Compare random UUIDs, time-ordered IDs like UUIDv7 or ULID, and Snowflake-style IDs. What do you pick?',
          modelAnswer:
            "A random UUIDv4 needs no coordination and can't collide in practice, but it hurts the primary key index. Inserts land at random places in the B-tree, so you get page splits, poorer cache locality and bigger indexes, and 16 bytes is double a bigint. It is fine at small scale and painful on a large write-heavy table.\n\nTime-ordered IDs, UUIDv7 or ULID, keep the no-coordination property but put a millisecond timestamp in the high bits, so new rows append near the end of the index like a sequence would. The trade-off is that they leak creation time and give weaker ordering inside the same millisecond.\n\nSnowflake-style IDs pack a timestamp, a worker id and a per-millisecond sequence into 64 bits. They are compact and sortable, but you must assign unique worker ids, and you must handle the clock stepping backwards, or you produce duplicates.\n\nMy default for a new service is UUIDv7 or ULID. I'd use Snowflake only when 64-bit keys really matter. Whatever I choose, I send IDs to JavaScript clients as strings, not numbers.",
          keyPoints: [
            'UUIDv4: no coordination, but random inserts fragment the index',
            'UUIDv7 or ULID: time-ordered, append-friendly, leaks creation time',
            'Snowflake: 64-bit packed timestamp, worker id, sequence; needs worker assignment and clock care',
            'Gives a default and a reason',
            'Sends large IDs to JS as strings',
          ],
        },
        {
          id: 'sd-id-generation-2',
          kind: 'mcq',
          bridge: 'Good point on JavaScript. Let me make it concrete.',
          interviewer: 'The orders API returns {"id": 1789001234567890123} and a browser client shows a slightly different number, so lookups by that id fail. Why?',
          options: [
            {
              text: 'JSON does not allow integers longer than 16 digits',
              why: 'The JSON grammar has no such limit. The loss happens in the parser that turns the number into a JavaScript value.',
            },
            {
              text: 'JavaScript numbers are 64-bit floats and only represent integers exactly up to 2^53 minus 1 (about 9 quadrillion), so a larger value is rounded when parsed',
              why: 'Correct. Snowflake and many database bigint IDs exceed that range. Serialize them as strings, or use BigInt with a custom parser.',
            },
            {
              text: 'The database stores the id in big-endian byte order',
              why: 'Byte order is internal to the storage layer and is not visible once the value is serialized as text.',
            },
            {
              text: 'The API gateway truncates response bodies',
              why: 'Truncation would break the whole JSON document, not subtly change one number.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'sd-id-generation-3',
          kind: 'code-bug',
          bridge: 'Right. Now a Snowflake generator someone wrote. It produced duplicate ids after a deploy, when the host clock was corrected by NTP.',
          interviewer: 'Which lines let it produce duplicates?',
          code: {
            lang: 'python',
            source: `class Snowflake:
    def __init__(self, worker_id: int) -> None:
        self.worker_id = worker_id
        self.last_ms = 0
        self.seq = 0

    def next_id(self) -> int:
        now = int(time.time() * 1000)
        if now == self.last_ms:
            self.seq = (self.seq + 1) & 0xFFF
        else:
            self.seq = 0
        self.last_ms = now
        return ((now - EPOCH_MS) << 22) | (self.worker_id << 12) | self.seq`,
          },
          bugLines: [8, 10],
          explanation:
            'Line 8 reads the wall clock, which can step backwards after an NTP correction; the code then reuses a timestamp it already issued, restarting the sequence at zero and producing duplicates. Line 10 lets the 12-bit sequence wrap to zero when more than 4096 ids are requested in one millisecond, which also repeats ids. Track the last timestamp, refuse or wait when the clock goes backwards, and spin to the next millisecond when the sequence overflows.',
          fixedSource: `class Snowflake:
    def __init__(self, worker_id: int) -> None:
        self.worker_id = worker_id
        self.last_ms = 0
        self.seq = 0

    def next_id(self) -> int:
        now = time.time_ns() // 1_000_000
        if now < self.last_ms:
            raise RuntimeError("clock moved backwards")
        if now == self.last_ms:
            self.seq = (self.seq + 1) & 0xFFF
            if self.seq == 0:
                while now <= self.last_ms:
                    now = time.time_ns() // 1_000_000
        else:
            self.seq = 0
        self.last_ms = now
        return ((now - EPOCH_MS) << 22) | (self.worker_id << 12) | self.seq`,
        },
      ],
      takeaway: 'Random UUIDs fragment indexes, so prefer time-ordered IDs. If you roll Snowflake, guard against backwards clocks and sequence overflow, and ship 64-bit IDs to JavaScript as strings.',
    },

  ],
}
