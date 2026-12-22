import type { Guide } from '../guide-schema'

export const guide: Guide = {
  "slug": "system-design",
  "intro": "System design is the skill of choosing, in the right order, which numbers to compute, which box to add and which failure to plan for. This guide teaches it as engineering, not as an interview script. You will learn how to turn a vague product sentence into requirements and a back-of-envelope budget, how short keys and IDs are minted, how a cache really changes a latency curve, how rate limiters stay correct across many servers, how queues absorb bursts and where they lie to you, how feeds, chat and file sync trade write cost for read cost, how consistent hashing moves less data when a cluster grows, and how availability maths decides multi-AZ and multi-region choices. Every concept section ends in code you can run on a laptop with real output pasted, and four labs make you load-test a cached service, break a rate limiter, and watch a queue overflow. It does not cover consensus protocols, database internals, or any one cloud vendor's products; the sources point to where to go next.",
  "readingMinutes": 85,
  "sections": [
    {
      "id": "framework",
      "title": "The shape of a design: requirements, numbers, boxes, failure",
      "blocks": [
        {
          "type": "p",
          "text": "A system design is a set of decisions made under constraints, and the useful habit is to write the constraints down before you draw anything. A box on a whiteboard is cheap. A wrong box is expensive because everything you add later inherits its assumptions. So the order matters: requirements first, then numbers, then the interface and data, then the boxes, and only then the deep dive on whatever the numbers say is hardest."
        },
        {
          "type": "p",
          "text": "Requirements come in two kinds. Functional requirements are what the system does: create a paste, read it back by id, expire it. Non-functional requirements are how well it does it: read latency, availability, durability, consistency, cost. The second kind is where designs diverge. \"A paste service\" with a 99% target and a \"paste service\" with a 99.99% target and cross-region durability are different projects with the same API."
        },
        {
          "type": "p",
          "text": "Numbers come next because they pick the architecture. Fifty requests per second fits on one small server and one Postgres; fifty thousand needs a cache tier and probably sharding. A day has 86,400 seconds, so 1 million events a day is about 12 per second, and peak traffic is a small multiple of average (state your assumption, 2 to 3 is a common start, and replace it with a measurement later)."
        },
        {
          "type": "p",
          "text": "Then describe the interface and the data, because writing the API and the table forces concrete answers: what is the key, what is the access pattern, what must be unique. Only now do boxes appear: load balancer, stateless app tier, metadata store, object store, cache, perhaps a queue."
        },
        {
          "type": "p",
          "text": "Finally pick one component and go deep, chosen by the numbers and not by taste: how it works at normal load, what happens at 10x, how it fails, and what you give up. If you cannot say what you would measure in production, the design is not finished."
        },
        {
          "type": "terms",
          "items": [
            {
              "term": "Functional requirement",
              "meaning": "A behaviour the system must provide, such as creating a paste or fetching a feed. It is testable with a yes or no."
            },
            {
              "term": "Non-functional requirement",
              "meaning": "A quality target such as p99 latency, availability, durability, consistency or cost. These drive the architecture."
            },
            {
              "term": "QPS",
              "meaning": "Queries (requests) per second. Average QPS is events per day divided by 86,400; peak QPS multiplies that by a peak factor."
            },
            {
              "term": "Read:write ratio",
              "meaning": "How many reads happen per write. A 100:1 ratio says to optimise the read path with caching and replicas."
            },
            {
              "term": "SLO",
              "meaning": "Service level objective: a target for a measured indicator, for example 99.9% of requests succeed over 30 days."
            },
            {
              "term": "Percentile (p50, p99)",
              "meaning": "The latency under which that share of requests complete. p99 of 200 ms means 1 request in 100 is slower than 200 ms."
            },
            {
              "term": "Stateless tier",
              "meaning": "Servers that keep no user data between requests, so any instance can serve any request and you scale by adding instances."
            },
            {
              "term": "Trade-off",
              "meaning": "A deliberate loss on one axis (say, freshness) to win on another (say, cache hit rate). Name it in every design."
            }
          ]
        },
        {
          "type": "p",
          "text": "Here is the first pass for a pastebin as an executable estimate. The assumptions are the first lines; change them and the rest follows. This is the habit worth building: assumptions in one place, arithmetic in code, conclusion in words."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "SECONDS_PER_DAY = 86_400\nPEAK = 3  # peak-to-average ratio, an assumption to state out loud\n\ndau = 5_000_000\nwrites_per_day = 1_000_000          # new pastes\nreads_per_day = 100 * writes_per_day  # 100:1 read:write\npaste_kb = 10\n\nprint(f\"write qps avg/peak : {writes_per_day / SECONDS_PER_DAY:,.1f} / {PEAK * writes_per_day / SECONDS_PER_DAY:,.1f}\")\nprint(f\"read  qps avg/peak : {reads_per_day / SECONDS_PER_DAY:,.0f} / {PEAK * reads_per_day / SECONDS_PER_DAY:,.0f}\")\nprint(f\"storage per day    : {writes_per_day * paste_kb / 1e6:,.1f} GB\")\nprint(f\"storage per year   : {writes_per_day * paste_kb * 365 / 1e9:,.2f} TB (before replication)\")\nprint(f\"egress avg         : {reads_per_day / SECONDS_PER_DAY * paste_kb * 8 / 1000:,.0f} Mbit/s\")",
          "caption": "pastebin.py: every number derives from the assumptions at the top; PEAK is a stated guess, not a fact."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "write qps avg/peak : 11.6 / 34.7\nread  qps avg/peak : 1,157 / 3,472\nstorage per day    : 10.0 GB\nstorage per year   : 3.65 TB (before replication)\negress avg         : 93 Mbit/s",
          "caption": "Output: about 12 writes and 1,200 reads per second on average, 3.65 TB of new data a year."
        },
        {
          "type": "p",
          "text": "The conclusion the numbers force is the point. A thousand reads per second is trivial for a cache and modest for a database, 3.65 TB a year is large for one Postgres instance and cheap in object storage, and 93 Mbit/s of egress is nothing. So a pastebin is a small system: metadata in a database, bodies in object storage, a cache in front for hot pastes, and no sharding on day one. The hard parts are key generation and abuse, not scale."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: SLOs come before architecture",
          "text": "Google's SRE book (chapter 4, Service Level Objectives) treats the service level objective as the target you design and operate against, and builds alerting and error budgets on top of it. Writing \"99.9% of reads under 200 ms over 30 days\" in the requirements gives every later choice a test: does this box help meet it, and what does it cost."
        }
      ]
    },
    {
      "id": "estimation",
      "title": "Estimation: throughput, storage, bandwidth, availability, tails",
      "blocks": [
        {
          "type": "p",
          "text": "Estimation is multiplication with honest rounding. The goal is the right order of magnitude and the architectural conclusion, not the third digit. Four calculations cover most prompts."
        },
        {
          "type": "p",
          "text": "Throughput: events per day divided by 86,400, times a peak factor. Storage: events per day times bytes per event times 365, then times replicas, then times retention. Bandwidth: requests per second times bytes per response, times 8 to get bits (network links are quoted in bits, storage in bytes; mixing them costs a factor of eight). Availability: minutes per year is 525,600, and each extra nine divides the allowed downtime by ten."
        },
        {
          "type": "p",
          "text": "The photo-sharing example from the practice chain tests whether the conclusion survives the arithmetic. 100 million daily users, 2 uploads and 50 views each, a 2 MB original and a 200 KB thumbnail: 200M uploads a day is 200,000,000 / 86,400 = 2,315 per second; 5 billion views is 57,870 per second; storage is 200M x 2 MB = 400 TB a day, 146 PB a year; egress is 57,870 x 200 KB = 11.6 GB per second, or 93 Gbit/s. No origin serves 93 Gbit/s, and 146 PB is object-storage territory, so the architecture is a CDN plus object storage with the database holding only metadata."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import random, statistics\n\nS = 86_400\ndau, uploads_pu, views_pu = 100_000_000, 2, 50\norig_mb, thumb_kb = 2, 200\nprint(\"upload qps avg :\", round(dau * uploads_pu / S))\nprint(\"view qps avg   :\", round(dau * views_pu / S))\nprint(\"storage / day  :\", dau * uploads_pu * orig_mb / 1e6, \"TB\")\nprint(\"storage / year :\", round(dau * uploads_pu * orig_mb * 365 / 1e9), \"PB\")\nprint(\"egress         :\", round(dau * views_pu / S * thumb_kb / 1e6, 1), \"GB/s =\",\n      round(dau * views_pu / S * thumb_kb * 8 / 1e6), \"Gbit/s\")\n\nprint(\"\\nminutes of downtime per year\")\nfor nines in (2, 3, 4, 5):\n    print(f\"  {nines} nines  {10**-nines * 525_600:10.1f}\")\n\nprint(\"\\nP(page touches a slow backend) with 1% slow tail per backend\")\nfor n in (1, 5, 20, 100):\n    print(f\"  fan-out {n:>3}: {1 - 0.99 ** n:.3f}\")\n\nrandom.seed(7)\ndef backend():          # 99%: ~10 ms; 1%: 100-300 ms\n    return random.uniform(100, 300) if random.random() < 0.01 else random.gauss(10, 2)\ndef pct(xs, p): return sorted(xs)[int(len(xs) * p) - 1]\npages = [max(backend() for _ in range(20)) for _ in range(50_000)]\nsingle = [backend() for _ in range(50_000)]\nprint(f\"\\nsingle backend  p50={pct(single,.5):6.1f} p99={pct(single,.99):6.1f} ms\")\nprint(f\"page (20 calls) p50={pct(pages,.5):6.1f} p99={pct(pages,.99):6.1f} ms\")\ndef hedged():           # second try after 25 ms if the first has not returned\n    a = backend()\n    return a if a <= 25 else min(a, 25 + backend())\npages_h = [max(hedged() for _ in range(20)) for _ in range(50_000)]\nprint(f\"page hedged@25  p50={pct(pages_h,.5):6.1f} p99={pct(pages_h,.99):6.1f} ms\")",
          "caption": "estimate_photos.py: the arithmetic above, plus availability and a tail-latency simulation. The backend model (99% around 10 ms, 1% between 100 and 300 ms) is invented for illustration."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "upload qps avg : 2315\nview qps avg   : 57870\nstorage / day  : 400.0 TB\nstorage / year : 146 PB\negress         : 11.6 GB/s = 93 Gbit/s\n\nminutes of downtime per year\n  2 nines      5256.0\n  3 nines       525.6\n  4 nines        52.6\n  5 nines         5.3\n\nP(page touches a slow backend) with 1% slow tail per backend\n  fan-out   1: 0.010\n  fan-out   5: 0.049\n  fan-out  20: 0.182\n  fan-out 100: 0.634\n\nsingle backend  p50=  10.0 p99= 100.9 ms\npage (20 calls) p50=  14.0 p99= 289.9 ms\npage hedged@25  p50=  13.9 p99=  38.4 ms",
          "caption": "Output: the throughput and egress figures match the hand arithmetic; the page p99 is about three times the single-backend p99."
        },
        {
          "type": "p",
          "text": "The last third of that output is the one people skip. A page that calls 20 backends in parallel is slow whenever any one of them is slow. If each is slow 1% of the time, the page is slow 1 - 0.99^20 = 18% of the time, so each backend's p99 becomes roughly the page's p82; in the simulation the page p99 is 290 ms while a single backend's is 101 ms. This is tail amplification, the central argument of Dean and Barroso's \"The Tail at Scale\"."
        },
        {
          "type": "p",
          "text": "The defences are fewer calls (aggregate or cache), timeouts with partial results, and hedged requests: send the same read to a second replica if the first has not answered within a short delay. The last output line shows a 25 ms hedge cutting the simulated page p99 from 290 ms to 38 ms for about 1% extra reads. Hedge only idempotent reads, and cap the extra load."
        },
        {
          "type": "p",
          "text": "Availability deserves the same discipline. 99.9% allows 526 minutes a year, 99.99% allows 53, 99.999% allows 5. Serial dependencies multiply: five services at 99.9% each give 0.999^5 = 99.5%, about 2,600 minutes a year. Redundancy multiplies the failure probabilities instead: two independent 99% instances give 1 - 0.01 x 0.01 = 99.99%. The word independent carries the weight; two instances in the same rack, behind the same deploy, share failures. Section \"Availability, regions and recovery\" runs these numbers in code."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: calibrate constants on your own machine",
          "text": "Rules of thumb age. Instead of quoting \"Redis does 100k ops per second\", measure. The bundled redis-benchmark reports throughput and latency for a local server. A laptop result is a rough guide for a tuned server and, more importantly, shows how much pipelining changes the answer."
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "redis-server --port 6390 --save \"\" --appendonly no --daemonize yes\nredis-benchmark -p 6390 -q -t set,get -n 100000 -c 50\nredis-benchmark -p 6390 -q -t set,get -n 100000 -c 50 -P 16",
          "caption": "redis-benchmark against a throwaway local Redis (7.2 here). The first pair uses 50 clients; the second adds -P 16 pipelining."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "SET: 76687.12 requests per second, p50=0.479 msec\nGET: 67796.61 requests per second, p50=0.527 msec\nSET: 628930.81 requests per second, p50=1.087 msec\nGET: 826446.31 requests per second, p50=0.815 msec",
          "caption": "Output (machine-dependent, first pair then pipelined pair): pipelining sixteen requests per round trip is roughly ten times faster."
        },
        {
          "type": "p",
          "text": "The pipelined numbers are not a promise about production. They show that the per-request cost is mostly network round trips, which is why batching, pipelining and connection reuse are standard scaling moves long before you shard anything."
        }
      ]
    },
    {
      "id": "lab-estimation",
      "title": "Lab 1: Build an estimation workbook and break it with a unit error",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Time and prerequisites",
          "text": "About 20 minutes. You need Python 3.12 and a terminal. Nothing is installed; everything is standard library. Work in a throwaway directory such as ~/sd-lab. All commands in this lab were run to produce the output shown."
        },
        {
          "type": "p",
          "text": "The goal is a reusable script that takes assumptions as data and prints the budget, then to see how one unit slip changes the architecture you would choose. You will observe that forgetting bits versus bytes understates egress by a factor of eight."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Create the working directory and the assumptions file for a URL shortener.",
            "Save size.py, which reads the assumptions and prints QPS, storage and egress.",
            "Run it and read each line against your own mental arithmetic. If a line surprises you, find which assumption caused it.",
            "Edit the assumptions (double the read ratio, halve the cache hit) and rerun. Note which line moves.",
            "Break it on purpose: delete the \"* 8\" that converts bytes to bits and compare the egress lines.",
            "Clean up by deleting the directory."
          ]
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "mkdir -p ~/sd-lab && cd ~/sd-lab\ncat > shortener.json <<'JSON'\n{\"dau\": 50000000, \"writes_per_user\": 0.1, \"reads_per_user\": 10,\n \"object_kb\": 0.5, \"peak_factor\": 3, \"replicas\": 3, \"cache_hit\": 0.9}\nJSON",
          "caption": "Setup: a throwaway directory with the assumptions as data, so the maths stays reusable."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import json, sys\n\nA = json.load(open(sys.argv[1]))\nS = 86_400\nwrites = A[\"dau\"] * A[\"writes_per_user\"]\nreads = A[\"dau\"] * A[\"reads_per_user\"]\n\ndef row(name, value, unit):\n    print(f\"{name:<30}{value:>14,.1f}  {unit}\")\n\nrow(\"write qps (avg)\", writes / S, \"req/s\")\nrow(\"write qps (peak)\", writes / S * A[\"peak_factor\"], \"req/s\")\nrow(\"read qps (avg)\", reads / S, \"req/s\")\nrow(\"read qps (peak)\", reads / S * A[\"peak_factor\"], \"req/s\")\nrow(\"storage per day\", writes * A[\"object_kb\"] / 1e6, \"GB\")\nrow(\"storage 5y x replicas\", writes * A[\"object_kb\"] * 365 * 5 * A[\"replicas\"] / 1e9, \"TB\")\npeak_mbit = reads / S * A[\"peak_factor\"] * A[\"object_kb\"] * 8 / 1000\nrow(\"egress at peak\", peak_mbit, \"Mbit/s\")\nrow(\"origin egress after cache\", peak_mbit * (1 - A[\"cache_hit\"]), \"Mbit/s\")",
          "caption": "size.py: assumptions in, budget out. Note the 1e6 and 1000 unit conversions; every one is a place to be wrong by 1000x."
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "python3 size.py shortener.json",
          "caption": "Run the workbook."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "write qps (avg)                         57.9  req/s\nwrite qps (peak)                       173.6  req/s\nread qps (avg)                       5,787.0  req/s\nread qps (peak)                     17,361.1  req/s\nstorage per day                          2.5  GB\nstorage 5y x replicas                   13.7  TB\negress at peak                          69.4  Mbit/s\norigin egress after cache                6.9  Mbit/s",
          "caption": "Expected observation (real output): 5,787 average reads per second, 17,361 at peak, 13.7 TB over five years, and 69 Mbit/s of peak egress."
        },
        {
          "type": "p",
          "text": "Now the failure. Copy the script, remove the byte-to-bit conversion, and rerun."
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "sed 's| \\* 8 / 1000| / 1000|' size.py > size_broken.py\npython3 size_broken.py shortener.json | tail -2",
          "caption": "Break it on purpose: drop \"* 8\" from the egress line only."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "write qps (avg)                         57.9  req/s\nwrite qps (peak)                       173.6  req/s\nread qps (avg)                       5,787.0  req/s\nread qps (peak)                     17,361.1  req/s\nstorage per day                          2.5  GB\nstorage 5y x replicas                   13.7  TB\negress at peak                           8.7  Mbit/s\norigin egress after cache                0.9  Mbit/s",
          "caption": "Symptom (real output): egress falls from 69.4 to 8.7 Mbit/s, an eightfold underestimate with no error anywhere."
        },
        {
          "type": "p",
          "text": "Nothing crashed. The numbers look plausible, and an eightfold error in egress is the difference between \"one small instance's network is fine\" and \"we need a CDN and several instances\". This is why estimates print their units on every line and why you reconcile one result by hand. The cause is a unit slip, the fix is to keep conversions in one named place (a helper called `mbit_per_s(requests, kb)`) and test it against a number you can check in your head: 1,000 requests per second of 125 KB is exactly 1 Gbit/s."
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "cd ~ && rm -r ~/sd-lab",
          "caption": "Cleanup."
        }
      ]
    },
    {
      "id": "ids",
      "title": "Keys and IDs: counters, hashes, Snowflake and UUIDs",
      "blocks": [
        {
          "type": "p",
          "text": "Every design needs identifiers, and the choice has consequences for uniqueness, ordering, index performance and coordination. A URL shortener is the cleanest place to study it because the key is user-visible and must be short."
        },
        {
          "type": "p",
          "text": "A short key is a number written in a bigger base. Base62 uses digits and upper and lower case letters, so 7 characters give 62^7 = 3.5 trillion keys, enough for 100 million links a year for about 35,000 years. The question is where the number comes from. There are three options, and each fixes a different problem."
        },
        {
          "type": "p",
          "text": "A **counter** is the simplest: take the next integer from a database sequence or Redis INCR and base62-encode it. Keys are unique by construction, but sequential and guessable, and the counter is a coordination point; hand each app server a block of 1,000 numbers so the central counter is touched once per thousand creations."
        },
        {
          "type": "p",
          "text": "A **hash** of the long URL truncated to 7 characters needs no coordination, but truncation collides. The birthday bound says the chance of at least one collision among n random keys in a space of N is about 1 - e^(-n^2 / 2N); for 7 characters and a million links that is 13%. So hashing needs a uniqueness check on insert and a retry with a salt."
        },
        {
          "type": "p",
          "text": "A **time-ordered ID** such as Snowflake packs a millisecond timestamp, a machine id and a sequence into 64 bits. Twitter's archived repository documents 41 bits of time (69 years from a custom epoch), 10 bits of machine id and 12 bits of sequence (4,096 IDs per machine per millisecond). IDs are unique without a central server and roughly sortable; the costs are clock dependence (a generator must refuse to run time backwards) and machine-id assignment."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import hashlib, math, random, time\n\nALPHABET = \"0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ\"\n\ndef base62(n: int) -> str:\n    out = \"\"\n    while n:\n        n, r = divmod(n, 62)\n        out = ALPHABET[r] + out\n    return out or \"0\"\n\nprint(\"counter 125 ->\", base62(125), \"| counter 10**9 ->\", base62(10**9))\nfor length in (6, 7, 8):\n    print(f\"{length} chars: {62**length:,} keys\")\n\ndef collide(length, n, trials=200):\n    space = 62 ** length\n    hits = 0\n    for _ in range(trials):\n        seen = set()\n        for i in range(n):\n            h = int.from_bytes(hashlib.sha256(f\"{random.random()}\".encode()).digest()[:8], \"big\") % space\n            if h in seen:\n                hits += 1\n                break\n            seen.add(h)\n    return hits / trials\n\nrandom.seed(1)\nn, length = 5_000, 4\nspace = 62 ** length\nprint(f\"\\n{n} random keys in a 4-char space ({space:,}):\")\nprint(f\"  predicted P(collision) = {1 - math.exp(-n * n / (2 * space)):.2f}\")\nprint(f\"  measured               = {collide(length, n):.2f}\")\nprint(f\"7 chars, 1M keys predicted P = {1 - math.exp(-1e12 / (2 * 62**7)):.2f}\")\n\nclass Snowflake:\n    EPOCH = 1_700_000_000_000          # custom epoch (ms)\n    def __init__(self, worker: int):\n        assert 0 <= worker < 1024\n        self.worker, self.last, self.seq = worker, -1, 0\n    def next(self) -> int:\n        ms = int(time.time() * 1000)\n        if ms == self.last:\n            self.seq = (self.seq + 1) & 0xFFF\n            if self.seq == 0:\n                while ms <= self.last:\n                    ms = int(time.time() * 1000)\n        else:\n            self.seq = 0\n        self.last = ms\n        return ((ms - self.EPOCH) << 22) | (self.worker << 12) | self.seq\n\ndef decode(i: int):\n    return {\"ms_since_epoch\": i >> 22, \"worker\": (i >> 12) & 0x3FF, \"seq\": i & 0xFFF}\n\na, b = Snowflake(1), Snowflake(2)\nids = [a.next() for _ in range(3)] + [b.next()]\nprint(\"\\nsnowflake ids:\", ids)\nprint(\"sorted already:\", ids == sorted(ids))\nprint(\"decoded       :\", decode(ids[-1]))\nprint(f\"bits: 41 time + 10 worker + 12 seq; 41 bits of ms lasts {2**41/1000/86400/365.25:.1f} years\")",
          "caption": "ids.py: base62, an empirical check of the birthday bound, and a working Snowflake generator with a decoder. The generator does not guard against the clock moving backwards; production versions must."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "counter 125 -> 21 | counter 10**9 -> 15FTGg\n6 chars: 56,800,235,584 keys\n7 chars: 3,521,614,606,208 keys\n8 chars: 218,340,105,584,896 keys\n\n5000 random keys in a 4-char space (14,776,336):\n  predicted P(collision) = 0.57\n  measured               = 0.54\n7 chars, 1M keys predicted P = 0.13\n\nsnowflake ids: [409785089359089664, 409785089359089665, 409785089359089666, 409785089359093760]\nsorted already: True\ndecoded       : {'ms_since_epoch': 97700378742, 'worker': 2, 'seq': 0}\nbits: 41 time + 10 worker + 12 seq; 41 bits of ms lasts 69.7 years",
          "caption": "Output (real; the snowflake integers differ on every run): measured collision rate 0.54 against the predicted 0.57, and IDs from one worker are strictly increasing."
        },
        {
          "type": "p",
          "text": "ID order also matters to the database. A B-tree keeps keys sorted on pages: sequential keys append to the right-most page, while random keys such as UUIDv4 land on a random page each time, causing page reads and splits. RFC 9562 introduced UUIDv7, which starts with a 48-bit Unix millisecond timestamp, citing this locality. The script measures it in SQLite."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import os, sqlite3, time, uuid\n\ndef run(name, make_key, n=200_000):\n    path = f\"/tmp/ids_{name}.db\"\n    if os.path.exists(path):\n        os.remove(path)\n    db = sqlite3.connect(path)\n    db.execute(\"CREATE TABLE t (id BLOB PRIMARY KEY, v TEXT) WITHOUT ROWID\")\n    start = time.perf_counter()\n    with db:\n        for i in range(n):\n            db.execute(\"INSERT INTO t VALUES (?, 'x')\", (make_key(i),))\n    secs = time.perf_counter() - start\n    pages = db.execute(\"PRAGMA page_count\").fetchone()[0]\n    free = db.execute(\"PRAGMA freelist_count\").fetchone()[0]\n    db.close()\n    print(f\"{name:<12} insert {secs:5.2f}s  file {os.path.getsize(path)/1e6:5.1f} MB  pages {pages}\")\n    os.remove(path)\n\nrun(\"sequential\", lambda i: i.to_bytes(16, \"big\"))\nrun(\"random-uuid4\", lambda i: uuid.uuid4().bytes)",
          "caption": "btree_ids.py: 200,000 inserts into a clustered table, sequential keys against random UUIDs."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "sequential   insert  0.63s  file   5.3 MB  pages 1294\nrandom-uuid4 insert  3.49s  file   5.1 MB  pages 1253",
          "caption": "Output (real, machine-dependent timings): the file sizes are close, but random keys take several times longer to insert."
        },
        {
          "type": "p",
          "text": "The recommendation: use a database sequence or a time-ordered ID for primary keys, and a separate random token when an ID is exposed and must not be enumerable. For a shortener I would use a counter with block allocation and a scrambled encoding, because uniqueness is free."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: Snowflake and UUIDv7",
          "text": "Twitter's Snowflake repository (archived read-only since September 2021) describes the 41/10/12-bit layout and the 69-year range from a custom epoch. RFC 9562 defines UUIDv7 with a 48-bit millisecond timestamp so values sort by creation time, and recommends it over v1 and v6 for new systems that do not need legacy compatibility. Both exist because auto-increment needs a central writer and random UUIDs hurt index locality."
        }
      ]
    },
    {
      "id": "caching",
      "title": "Caching: patterns, hit ratio, invalidation and stampedes",
      "blocks": [
        {
          "type": "p",
          "text": "A cache is a faster, smaller copy of data that is expensive to fetch or compute. It exists because of the shape of real traffic: a small share of keys gets most of the requests. If every request has to reach the database, the database sets your ceiling. If 90% are answered from memory, the database sees a tenth of the load and the median request gets much faster."
        },
        {
          "type": "p",
          "text": "The arithmetic is short. Expected latency = hit ratio x cache latency + (1 - hit ratio) x database latency. At a 90% hit ratio, 1 ms from cache and 20 ms from the database, that is 0.9 x 1 + 0.1 x 20 = 2.9 ms, and database load falls 10x. Going from 90% to 99% cuts it another 10x, which is why hit ratio is the first metric on any cache dashboard."
        },
        {
          "type": "p",
          "text": "How big must the cache be? That depends on how skewed the traffic is. Web traffic is often modelled with a Zipf distribution, where the key ranked k has probability proportional to 1/k. The simulation below sends 500,000 requests over 100,000 keys with that skew through an LRU cache of various sizes."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import random\nfrom collections import OrderedDict\n\nKEYS, REQUESTS = 100_000, 500_000\nrandom.seed(42)\nweights = [1 / (rank ** 1.0) for rank in range(1, KEYS + 1)]   # Zipf, exponent 1\ntraffic = random.choices(range(KEYS), weights=weights, k=REQUESTS)\n\ndef hit_ratio(capacity):\n    cache, hits = OrderedDict(), 0\n    for k in traffic:\n        if k in cache:\n            cache.move_to_end(k)\n            hits += 1\n        else:\n            cache[k] = 1\n            if len(cache) > capacity:\n                cache.popitem(last=False)\n    return hits / REQUESTS\n\nfor pct in (0.1, 1, 5, 10, 50):\n    cap = int(KEYS * pct / 100)\n    print(f\"cache holds {pct:>4}% of keys ({cap:>6,}) -> hit ratio {hit_ratio(cap):.2f}\")",
          "caption": "zipf_cache.py: LRU hit ratio against cache size under Zipf traffic. The skew exponent of 1.0 is an assumption; measure yours from access logs."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "cache holds  0.1% of keys (   100) -> hit ratio 0.29\ncache holds    1% of keys ( 1,000) -> hit ratio 0.50\ncache holds    5% of keys ( 5,000) -> hit ratio 0.66\ncache holds   10% of keys (10,000) -> hit ratio 0.73\ncache holds   50% of keys (50,000) -> hit ratio 0.87",
          "caption": "Output (real, seeded): a cache that holds 1% of the keys already answers half the requests; the gains flatten after 10%."
        },
        {
          "type": "p",
          "text": "Read the output as a sizing tool. Going from 1% to 10% of keys (10x the memory) lifts the hit ratio from 0.50 to 0.73. Going from 10% to 50% (5x more memory) only lifts it to 0.87. Memory has diminishing returns, and the working-set curve of your own traffic decides where to stop."
        },
        {
          "type": "p",
          "text": "There are four standard placements. **Cache-aside**: the application reads the cache and on a miss reads the database and fills the cache; the default, because the cache is optional. **Read-through**: the cache loads missing entries itself. **Write-through**: writes go to cache and database together, so reads are fresh and writes slower. **Write-behind**: writes go to the cache and flush later; fast, but data is lost if the cache dies first."
        },
        {
          "type": "p",
          "text": "Invalidation has three tools. A **TTL** bounds staleness. **Explicit invalidation** deletes the key when the source changes; it is fresher, but you must find every writer, and there is a race where a reader fetches an old value, a writer updates and deletes, and the reader writes the old value back. **Versioned keys** (`item:42:v7`) avoid overwrites entirely. I would start with TTL plus delete-on-write and add versioning only when staleness is a measured problem."
        },
        {
          "type": "p",
          "text": "The failure that surprises people is the **cache stampede**: a hot key expires and for the next 20 ms every request misses and rebuilds the same value from the database. The defences are single-flight (one caller rebuilds, the rest wait or serve stale data), jittered TTLs and early refresh. Lab 2 shows it in numbers."
        },
        {
          "type": "terms",
          "items": [
            {
              "term": "Cache-aside",
              "meaning": "The app checks the cache first, falls back to the database on a miss, then fills the cache. The cache can be down without taking the system with it."
            },
            {
              "term": "Hit ratio",
              "meaning": "Hits divided by lookups. The single most important cache metric; read it per keyspace, not just globally."
            },
            {
              "term": "TTL",
              "meaning": "Time to live: a per-key expiry that bounds how stale a value can be."
            },
            {
              "term": "Eviction (LRU)",
              "meaning": "The rule for what to drop when the cache is full. Least Recently Used drops the key untouched for longest."
            },
            {
              "term": "Stampede",
              "meaning": "Many concurrent misses for one expired hot key, all rebuilding the same value from the database at once."
            },
            {
              "term": "Single-flight",
              "meaning": "Allowing one in-flight rebuild per key; other callers wait for its result instead of each querying the database."
            },
            {
              "term": "Negative caching",
              "meaning": "Caching \"not found\" results briefly so repeated lookups for missing keys do not reach the database."
            }
          ]
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: leases against stampedes and stale sets",
          "text": "The Facebook paper \"Scaling Memcache at Facebook\" (NSDI 2013) describes leases: on a miss, memcached hands one client a token allowing it to fill the key, which prevents stale sets (a delayed write of an old value after a delete) and, with rate-limited tokens, mitigates thundering herds. The lab below uses a simpler Redis lock to get the same shape."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: what a cache buys on a database with a connection pool",
          "text": "A database pool allows 10 concurrent queries at 20 ms each, so it can finish 10 / 0.020 = 500 queries per second. At 1,000 requests per second with no cache, the database is oversubscribed twofold and the queue grows without bound. With a 90% hit ratio the database sees 100 per second, 20% utilised, and the average request takes 2.9 ms instead of an unbounded queue wait. At a 76% hit ratio (what Lab 2 measures from a cold start) it sees 240 per second, 48% utilised: fine on average, but tail latency rises because bursts of misses queue behind the pool."
        }
      ]
    },
    {
      "id": "lab-cache",
      "title": "Lab 2: Load-test a cached service, then cause and fix a stampede",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Time and prerequisites",
          "text": "About 35 minutes. Needs Python 3.12 and a local Redis 7 (`redis-server --port 6390 --save \"\" --appendonly no --daemonize yes`; the Docker equivalent `docker run -d --name sd-redis -p 6390:6379 redis:7` was not run). Package versions used: fastapi 0.168.3, uvicorn 0.58.0, redis 8.2.1, aiohttp 3.14.5. Timings are from one laptop and will differ on yours; compare the ratios."
        },
        {
          "type": "p",
          "text": "The goal is to measure what a cache does to throughput, latency and database load, using a small FastAPI service with a simulated database (a 20 ms query behind a pool of 10), and then to reproduce a stampede and remove it. You will observe roughly 3.6x higher throughput with the cache, and about 1,000 database calls for one hot key collapsing to 9 with single-flight."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Create a directory and virtualenv, and install the four packages.",
            "Start Redis on port 6390 and check it with `redis-cli -p 6390 ping`.",
            "Save app.py (the service) and load.py (a Zipf-skewed load generator).",
            "Start the service with the cache off (`USE_CACHE=0`) and run the load for 10 seconds at 50 concurrent clients. Record rps, p50, p99 and db_calls.",
            "Restart with the cache on, flush Redis, run the same load, and compare. Read Redis's own hit and miss counters.",
            "Break it on purpose: set the TTL to 1 second and aim 200 clients at a single key. Count database calls.",
            "Turn on single-flight and repeat step 6.",
            "Clean up the service, Redis and the directory."
          ]
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "mkdir -p ~/sd-lab && cd ~/sd-lab\npython3 -m venv .venv && source .venv/bin/activate\npip install fastapi uvicorn redis aiohttp\nredis-server --port 6390 --save \"\" --appendonly no --daemonize yes\nredis-cli -p 6390 ping",
          "caption": "Setup: virtualenv, packages, throwaway Redis."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import asyncio, json, os\nimport redis.asyncio as redis\nfrom fastapi import FastAPI\n\napp = FastAPI()\nr = redis.Redis(port=6390, decode_responses=True, max_connections=1000)\nUSE_CACHE = os.environ.get(\"USE_CACHE\", \"1\") == \"1\"\nTTL = int(os.environ.get(\"TTL\", \"60\"))\nSINGLE_FLIGHT = os.environ.get(\"SINGLE_FLIGHT\", \"0\") == \"1\"\n\ndb_slots = asyncio.Semaphore(10)      # the \"database\" has a pool of 10 connections\nstats = {\"db_calls\": 0}\n\nasync def db_get(item_id: int) -> dict:\n    async with db_slots:\n        stats[\"db_calls\"] += 1\n        await asyncio.sleep(0.020)     # 20 ms per query\n        return {\"id\": item_id, \"name\": f\"item-{item_id}\"}\n\nasync def load(item_id: int) -> dict:\n    return await db_get(item_id)\n\n@app.get(\"/item/{item_id}\")\nasync def get_item(item_id: int):\n    if not USE_CACHE:\n        return await load(item_id)\n    key = f\"item:{item_id}\"\n    cached = await r.get(key)\n    if cached:\n        return json.loads(cached)\n    if SINGLE_FLIGHT:\n        # only one caller per key rebuilds; the others wait briefly and re-read\n        if await r.set(f\"lock:{key}\", \"1\", nx=True, px=2000):\n            value = await load(item_id)\n            await r.set(key, json.dumps(value), ex=TTL)\n            await r.delete(f\"lock:{key}\")\n            return value\n        for _ in range(50):\n            await asyncio.sleep(0.01)\n            cached = await r.get(key)\n            if cached:\n                return json.loads(cached)\n    value = await load(item_id)\n    await r.set(key, json.dumps(value), ex=TTL)\n    return value\n\n@app.get(\"/stats\")\nasync def get_stats():\n    return stats",
          "caption": "app.py: cache-aside with an optional single-flight lock. The semaphore is the database pool: it caps throughput at 10 / 0.020 = 500 queries per second. max_connections is raised because the default Redis pool was exhausted at 200 concurrent requests in the reference run (symptom: HTTP 500 with MaxConnectionsError)."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import asyncio, random, sys, time\nimport aiohttp\n\nURL = \"http://127.0.0.1:8000\"\nSECONDS = float(sys.argv[1]) if len(sys.argv) > 1 else 10\nCONCURRENCY = int(sys.argv[2]) if len(sys.argv) > 2 else 50\nKEYS = int(sys.argv[3]) if len(sys.argv) > 3 else 10_000\nrandom.seed(3)\nweights = [1 / r for r in range(1, KEYS + 1)]\nsampled = random.choices(range(KEYS), weights=weights, k=200_000)  # Zipf, drawn up front so the generator is not the bottleneck\nlat = []\n\nasync def worker(session, deadline):\n    while time.perf_counter() < deadline:\n        t = time.perf_counter()\n        async with session.get(f\"{URL}/item/{random.choice(sampled)}\") as resp:\n            await resp.read()\n            resp.raise_for_status()\n        lat.append((time.perf_counter() - t) * 1000)\n\nasync def db_calls(session):\n    async with session.get(f\"{URL}/stats\") as resp:\n        return (await resp.json())[\"db_calls\"]\n\nasync def main():\n    conn = aiohttp.TCPConnector(limit=CONCURRENCY)\n    async with aiohttp.ClientSession(connector=conn) as session:\n        before = await db_calls(session)\n        t0 = time.perf_counter()\n        await asyncio.gather(*[worker(session, t0 + SECONDS) for _ in range(CONCURRENCY)])\n        took = time.perf_counter() - t0\n        after = await db_calls(session)\n    lat.sort()\n    p = lambda q: lat[int(len(lat) * q) - 1]\n    print(f\"requests {len(lat)}  rps {len(lat)/took:,.0f}  p50 {p(.5):.1f} ms  p99 {p(.99):.1f} ms  db_calls {after-before}\")\n\nasyncio.run(main())",
          "caption": "load.py: draws 200,000 Zipf-distributed keys up front (computing weights per request would make the generator the bottleneck) and reports latency percentiles plus database calls."
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "USE_CACHE=0 uvicorn app:app --port 8000 --log-level warning &\nsleep 2; python load.py 10 50 10000; kill %1\n\nredis-cli -p 6390 flushall; redis-cli -p 6390 config resetstat\nUSE_CACHE=1 uvicorn app:app --port 8000 --log-level warning &\nsleep 2; python load.py 10 50 10000\nredis-cli -p 6390 info stats | grep -E \"keyspace_(hits|misses)\"; kill %1",
          "caption": "Run 1 (no cache) and Run 2 (cache). Each starts the service, loads it for 10 s with 50 clients over 10,000 keys, and stops it."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "requests 4571  rps 453  p50 109.8 ms  p99 134.2 ms  db_calls 4571",
          "caption": "Run 1, no cache (real output): the database pool caps the service near its 500 per second limit (453 measured), every request pays the 20 ms query plus queueing."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "requests 16448  rps 1,637  p50 11.9 ms  p99 116.0 ms  db_calls 3881",
          "caption": "Run 2, cache on (real output): throughput is 3.6x higher, median latency drops about 9x, and database calls fall from 4,571 to 3,881 over a 3.6x larger request count."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "keyspace_hits:12567\r\nkeyspace_misses:3881\r",
          "caption": "Redis counters from run 2: 12,567 hits against 3,881 misses is a 76% hit ratio, matching the zipf_cache simulation for a cache that starts empty."
        },
        {
          "type": "p",
          "text": "Three things to read in those numbers. The median improved a lot (110 ms to 12 ms) but the p99 barely moved (134 ms to 116 ms): the 24% of requests that miss still queue for a database slot and set the tail. A cache fixes the average and the load, not the slowest requests. The first seconds are cold, so measure after warm-up. And the load generator shares the laptop with the service, so the absolute rps is a floor; the ratio is what matters."
        },
        {
          "type": "p",
          "text": "Now the stampede. One hot key, a one-second TTL, 200 clients. Every second the key expires and a crowd rebuilds it."
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "redis-cli -p 6390 flushall\nUSE_CACHE=1 TTL=1 uvicorn app:app --port 8000 --log-level warning &\nsleep 2; python load.py 10 200 1; kill %1\n\nredis-cli -p 6390 flushall\nUSE_CACHE=1 TTL=1 SINGLE_FLIGHT=1 uvicorn app:app --port 8000 --log-level warning &\nsleep 2; python load.py 10 200 1; kill %1",
          "caption": "Break it on purpose: TTL of 1 second, a single key, 200 clients, with and without single-flight. Expect about 10 expiries in 10 seconds."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "requests 20531  rps 1,999  p50 78.0 ms  p99 735.4 ms  db_calls 1003",
          "caption": "Stampede, no protection (real output): about 10 expiries should cause about 10 rebuilds, but 1,003 database calls happened, roughly 100 per expiry."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "requests 14882  rps 1,479  p50 124.7 ms  p99 518.7 ms  db_calls 9",
          "caption": "With single-flight (real output): 9 database calls, one per expiry. The p99 is lower; total rps is also lower because waiters poll Redis every 10 ms."
        },
        {
          "type": "p",
          "text": "The symptom was identical database queries every TTL period: db_calls far above requests x miss ratio. The cause is that after the key vanishes, every in-flight request sees a miss before any has refilled it. The fix in app.py uses `SET key NX PX 2000`: one caller wins the lock and rebuilds, the others re-read the cache every 10 ms for up to 500 ms, then fall through to the database. The lock expires so a crashed rebuilder cannot block the key. Alternatives: serve stale while one task refreshes, and add jitter to TTLs."
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "redis-cli -p 6390 shutdown nosave\ndeactivate; cd ~ && rm -r ~/sd-lab",
          "caption": "Cleanup."
        }
      ]
    },
    {
      "id": "rate-limiting",
      "title": "Rate limiting: algorithms, atomicity and what to do when the limiter fails",
      "blocks": [
        {
          "type": "p",
          "text": "A rate limiter protects a service from being overwhelmed by one client, whether abusive or merely buggy. It also enforces fairness and, for paid APIs, plan limits. The design questions are: which algorithm, keyed by what, enforced where, with what state, and what happens when the state is unavailable."
        },
        {
          "type": "p",
          "text": "The common algorithms trade accuracy against memory:"
        },
        {
          "type": "table",
          "head": [
            "Algorithm",
            "State per key",
            "Behaviour",
            "Weakness"
          ],
          "rows": [
            [
              "Fixed window counter",
              "one counter",
              "Count requests per clock window, reject above the limit",
              "A client can send the limit at the end of one window and again at the start of the next: 2x the limit in a short span"
            ],
            [
              "Sliding window log",
              "every request timestamp",
              "Exact count over the last N seconds",
              "Memory grows with the limit; costly for big limits"
            ],
            [
              "Sliding window counter",
              "two counters",
              "Blend previous and current window by how far into the window you are",
              "Approximate, but cheap and smooths the boundary burst"
            ],
            [
              "Token bucket",
              "tokens and last-refill time",
              "Refill at a steady rate up to a burst size; each request spends a token",
              "Two parameters (rate and burst) to explain to users"
            ],
            [
              "Leaky bucket",
              "queue depth",
              "Constant outflow, excess queued or dropped",
              "Good for shaping outflow, adds latency"
            ]
          ]
        },
        {
          "type": "p",
          "text": "For an API gateway, I would start with a token bucket. It matches how clients behave (quiet, then a burst, then quiet), the burst size is a deliberate product choice, and the state is two numbers. Stripe's engineering blog describes using a token bucket, with the state in Redis, for its request-rate limiter."
        },
        {
          "type": "p",
          "text": "With 20 gateway instances, local counters multiply the limit by 20, so state must be shared, usually in Redis, and the check-and-update must be atomic. The classic bug is read-then-write: many callers read a count below the limit and all proceed. The Redis INCR documentation describes the same limiter patterns and notes this race in the naive counter version."
        },
        {
          "type": "p",
          "text": "Two atomic tools exist. `INCR` returns the new value in one step, so the caller learns its own place in line. For anything with several fields, such as a token bucket, put the read-modify-write in a Lua script, which Redis runs without interleaving other commands. Use Redis's `TIME` inside the script, since clock skew between gateways would change the refill rate."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import redis\nfrom redis.backoff import NoBackoff\nfrom redis.retry import Retry\n\n# Fail fast: a limiter sits on the request path, so a slow Redis must not make every request slow.\nr = redis.Redis(\n    port=6390, decode_responses=True,\n    socket_timeout=0.2, socket_connect_timeout=0.2,\n    retry=Retry(NoBackoff(), 0),\n)\n\ndef fixed_window_racy(key, limit, window, now):\n    \"\"\"Check-then-act: the read and the write are separate round trips.\"\"\"\n    k = f\"{key}:{int(now // window)}\"\n    count = int(r.get(k) or 0)\n    if count >= limit:\n        return False\n    r.incr(k)\n    r.expire(k, window * 2)\n    return True\n\ndef fixed_window(key, limit, window, now):\n    \"\"\"INCR is atomic: the returned value is this caller's own place in line.\"\"\"\n    k = f\"{key}:{int(now // window)}\"\n    n = r.incr(k)\n    if n == 1:\n        r.expire(k, window * 2)\n    return n <= limit\n\nTOKEN_BUCKET = r.register_script(\"\"\"\nlocal key, rate, burst = KEYS[1], tonumber(ARGV[1]), tonumber(ARGV[2])\nlocal t = redis.call('TIME')\nlocal now = tonumber(t[1]) + tonumber(t[2]) / 1e6\nlocal data = redis.call('HMGET', key, 'tokens', 'ts')\nlocal tokens = tonumber(data[1]) or burst\nlocal ts = tonumber(data[2]) or now\ntokens = math.min(burst, tokens + (now - ts) * rate)\nlocal allowed = 0\nif tokens >= 1 then tokens = tokens - 1; allowed = 1 end\nredis.call('HSET', key, 'tokens', tokens, 'ts', now)\nredis.call('EXPIRE', key, math.ceil(burst / rate) + 1)\nreturn {allowed, tostring(tokens)}\n\"\"\")\n\ndef token_bucket(key, rate, burst):\n    allowed, tokens = TOKEN_BUCKET(keys=[key], args=[rate, burst])\n    return bool(allowed), float(tokens)\n\ndef sliding_window_counter(key, limit, window, now):\n    \"\"\"Weighted blend of the previous and current fixed windows; two counters per key.\"\"\"\n    cur_id = int(now // window)\n    frac = (now % window) / window\n    prev = int(r.get(f\"{key}:{cur_id - 1}\") or 0)\n    cur = r.incr(f\"{key}:{cur_id}\")\n    if cur == 1:\n        r.expire(f\"{key}:{cur_id}\", window * 2)\n    return prev * (1 - frac) + cur <= limit",
          "caption": "limiters.py: a racy fixed window, an atomic fixed window, a Lua token bucket and a sliding window counter. The client has a 200 ms timeout and no retries so a sick Redis cannot slow every request."
        },
        {
          "type": "p",
          "text": "When a request is rejected, say so in the protocol clients understand: HTTP 429 Too Many Requests, with a `Retry-After` header giving seconds to wait. RFC 6585 defines 429 and states that the response may include Retry-After; well-behaved clients use it to back off instead of retrying immediately. Return the limit state in headers too, so clients can pace themselves."
        },
        {
          "type": "p",
          "text": "The last question is the one incidents prove: Redis is down, what does the gateway do. It is a business decision per endpoint. For most APIs, fail open, ideally to a coarse local limit. For login, SMS and payments, fail closed. Either way use a short timeout and alert when the limiter is degraded; one that fails open silently is one nobody knows is off."
        },
        {
          "type": "terms",
          "items": [
            {
              "term": "Token bucket",
              "meaning": "A counter of tokens that refills at a fixed rate up to a maximum (the burst). Each request takes one token; with none left the request is rejected."
            },
            {
              "term": "Fixed window",
              "meaning": "Counting per fixed clock interval. Simple, but allows up to twice the limit across a boundary."
            },
            {
              "term": "Atomic",
              "meaning": "Performed as one indivisible step, so no other client can observe or change state in the middle."
            },
            {
              "term": "Fail open",
              "meaning": "When a dependency is down, allow traffic through. Preserves availability, loses protection."
            },
            {
              "term": "Fail closed",
              "meaning": "When a dependency is down, reject traffic. Preserves protection, loses availability."
            },
            {
              "term": "429 / Retry-After",
              "meaning": "The HTTP status for \"too many requests\" and the header telling the client how many seconds to wait."
            }
          ]
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: Stripe's four limiters",
          "text": "Stripe's engineering post \"Scaling your API with rate limiters\" describes four distinct mechanisms: a request rate limiter (per user, per second), a concurrent requests limiter for expensive endpoints, and two load shedders (fleet usage and worker utilisation) that drop non-critical traffic with 503 when capacity runs low, with Redis holding the counters. The takeaway is that rate limiting and load shedding are different tools: one is about fairness per client, the other about protecting the whole fleet."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: sizing a token bucket",
          "text": "Requirement: 100 requests per minute per key, bursts of 20. Rate = 100 / 60 = 1.67 tokens per second, burst = 20. After 12 idle seconds a client holds 20 tokens (12 x 1.67). In any full minute it can send at most burst + rate x 60 = 20 + 100 = 120 requests, so publish both numbers. Redis state is two fields plus a TTL of burst / rate + 1 = 13 seconds, so idle keys disappear."
        }
      ]
    },
    {
      "id": "lab-ratelimit",
      "title": "Lab 3: Race a rate limiter, find the boundary burst, and lose Redis",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Time and prerequisites",
          "text": "About 30 minutes. Reuses the virtualenv and Redis from Lab 2 (redo its setup steps if you cleaned up). Every command here was run for the output shown."
        },
        {
          "type": "p",
          "text": "The goal is to watch three limiter bugs happen: the read-then-write race, the fixed-window boundary burst and a silent outage, then confirm the fixes. You will observe 111 requests admitted by a limit of 100, 200 requests admitted in 0.2 seconds across a window boundary, and a service that keeps (or stops) serving when Redis dies."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Recreate ~/sd-lab with the virtualenv, `pip install redis`, and Redis running on port 6390.",
            "Save limiters.py (above) and race.py.",
            "Run race.py. Compare the racy and atomic results for 1,000 requests from 50 threads with a limit of 100.",
            "Read the boundary burst: fixed window admits 200 in 0.2 seconds; the sliding window counter admits 100 then 0.",
            "Save failopen.py and run it. Redis is stopped part-way through.",
            "Break it on purpose: save race_low.py and rerun the racy limiter at 1, 4, 16 and 50 threads. Note how the over-admission scales with concurrency (see the debug note below).",
            "Restart Redis and clean up."
          ]
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import threading, time\nimport limiters\nfrom limiters import r\n\nLIMIT, THREADS, PER_THREAD = 100, 50, 20\n\ndef hammer(fn, name):\n    r.flushdb()\n    allowed = []\n    def work():\n        n = 0\n        for _ in range(PER_THREAD):\n            n += fn(\"api-key-1\", LIMIT, 60, 1_000_000.0)\n        allowed.append(n)\n    ts = [threading.Thread(target=work) for _ in range(THREADS)]\n    [t.start() for t in ts]; [t.join() for t in ts]\n    print(f\"{name:<22} limit {LIMIT}, sent {THREADS * PER_THREAD}, allowed {sum(allowed)}\")\n\nhammer(limiters.fixed_window_racy, \"get-then-incr (racy)\")\nhammer(limiters.fixed_window, \"atomic INCR\")\n\nr.flushdb()\nprint(\"\\nboundary burst, limit 100 per 60 s window:\")\nfirst = sum(limiters.fixed_window(\"k\", 100, 60, 59.9) for _ in range(100))\nsecond = sum(limiters.fixed_window(\"k\", 100, 60, 60.1) for _ in range(100))\nprint(f\"  100 requests at t=59.9 -> {first} allowed, 100 at t=60.1 -> {second} allowed (200 in 0.2 s)\")\n\nr.flushdb()\nprint(\"\\ntoken bucket, rate 10/s, burst 20:\")\nburst = sum(limiters.token_bucket(\"tb\", 10, 20)[0] for _ in range(30))\nprint(f\"  30 instant requests -> {burst} allowed\")\ntime.sleep(1)\nagain = sum(limiters.token_bucket(\"tb\", 10, 20)[0] for _ in range(30))\nprint(f\"  after 1 s of refill, 30 more -> {again} allowed\")\n\nr.flushdb()\nprint(\"\\nsliding window counter, same boundary burst:\")\nfirst = sum(limiters.sliding_window_counter(\"s\", 100, 60, 59.9) for _ in range(100))\nsecond = sum(limiters.sliding_window_counter(\"s\", 100, 60, 60.1) for _ in range(100))\nprint(f\"  100 at t=59.9 -> {first} allowed, 100 at t=60.1 -> {second} allowed\")",
          "caption": "race.py: 50 threads x 20 requests against a limit of 100, then the boundary burst using an injected clock, then the token bucket and the sliding window counter."
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "python race.py",
          "caption": "Run it from the lab directory with the virtualenv active."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "get-then-incr (racy)   limit 100, sent 1000, allowed 111\natomic INCR            limit 100, sent 1000, allowed 100\n\nboundary burst, limit 100 per 60 s window:\n  100 requests at t=59.9 -> 100 allowed, 100 at t=60.1 -> 100 allowed (200 in 0.2 s)\n\ntoken bucket, rate 10/s, burst 20:\n  30 instant requests -> 20 allowed\n  after 1 s of refill, 30 more -> 10 allowed\n\nsliding window counter, same boundary burst:\n  100 at t=59.9 -> 100 allowed, 100 at t=60.1 -> 0 allowed",
          "caption": "Expected observation (real output; the racy count varies per run, 108, 111 and 113 were all seen, the atomic one is always exactly 100):"
        },
        {
          "type": "p",
          "text": "Read each result. The racy limiter admitted 111 of 1,000 against a limit of 100 because several threads read the same count before any incremented it. The fixed window admitted 200 requests in 0.2 seconds because the counter reset at the boundary. The sliding window counter rejected the second burst because it still counts 99.8% of the previous window's 100 requests (the weight is 1 - 0.1/60). The token bucket let 20 through at once (the burst), then about 10 after one second (the refill)."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import threading\nimport limiters\nfrom limiters import r\n\nfor threads in (1, 4, 16, 50):\n    r.flushdb()\n    allowed = []\n    def work():\n        allowed.append(sum(limiters.fixed_window_racy(\"k\", 100, 60, 1_000_000.0) for _ in range(1000 // threads)))\n    ts = [threading.Thread(target=work) for _ in range(threads)]\n    [t.start() for t in ts]; [t.join() for t in ts]\n    print(f\"{threads:>2} threads: sent {1000 // threads * threads}, allowed {sum(allowed)} (limit 100)\")",
          "caption": "race_low.py: the same racy limiter at increasing thread counts, run twice."
        },
        {
          "type": "code",
          "lang": "text",
          "source": " 1 threads: sent 1000, allowed 100 (limit 100)\n 4 threads: sent 1000, allowed 103 (limit 100)\n16 threads: sent 992, allowed 107 (limit 100)\n50 threads: sent 1000, allowed 111 (limit 100)\n 1 threads: sent 1000, allowed 100 (limit 100)\n 4 threads: sent 1000, allowed 102 (limit 100)\n16 threads: sent 992, allowed 105 (limit 100)\n50 threads: sent 1000, allowed 111 (limit 100)",
          "caption": "Debug this (real output, two runs): one thread admits exactly 100, and the overshoot grows with concurrency, from 2 to 3 extra at 4 threads to 11 extra at 50."
        },
        {
          "type": "p",
          "text": "The bug is invisible to a single-threaded test and small at low concurrency, so it passes review and shows up under load as \"the limit is sometimes exceeded\". Ask what the gap between the GET and the INCR allows: another caller can run in it. The root cause is two round trips where one atomic operation was needed; the fix is `INCR`, or a Lua script."
        },
        {
          "type": "p",
          "text": "Now the outage. failopen.py uses the token bucket, shuts down Redis with `redis-cli shutdown nosave`, then calls the limiter 30 times through a wrapper that fails open to a per-process bucket for normal traffic and fails closed for a login endpoint."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import time\nimport redis\nimport limiters\n\nlocal = {}   # per-process fallback bucket: key -> (tokens, last_ts)\n\ndef local_bucket(key, rate, burst):\n    tokens, ts = local.get(key, (burst, time.monotonic()))\n    now = time.monotonic()\n    tokens = min(burst, tokens + (now - ts) * rate)\n    allowed = tokens >= 1\n    local[key] = (tokens - 1 if allowed else tokens, now)\n    return allowed\n\ndef allow(key, rate, burst, sensitive=False):\n    try:\n        return limiters.token_bucket(key, rate, burst)[0]\n    except redis.exceptions.RedisError:\n        if sensitive:\n            return False                       # fail closed: login, SMS, payments\n        return local_bucket(key, rate, burst)  # degrade to a per-process limit\n\nprint(\"redis up     :\", [allow(\"k\", 10, 20) for _ in range(3)])\nimport subprocess\nsubprocess.run([\"redis-cli\", \"-p\", \"6390\", \"shutdown\", \"nosave\"])\ntime.sleep(0.5)\nprint(\"redis down   :\", sum(allow(\"k\", 10, 20) for _ in range(30)), \"of 30 allowed by the local fallback\")\nprint(\"sensitive    :\", sum(allow(\"login\", 10, 20, sensitive=True) for _ in range(30)), \"of 30 allowed (fail closed)\")",
          "caption": "failopen.py: a wrapper with a fail-open default and a fail-closed option. The local bucket protects one process only, so total admitted traffic is roughly (limit x instance count) during an outage."
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "python failopen.py\nredis-server --port 6390 --save \"\" --appendonly no --daemonize yes",
          "caption": "Run the outage test. The script stops Redis itself; start it again afterwards."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "redis up     : [True, True, True]\nredis down   : 20 of 30 allowed by the local fallback\nsensitive    : 0 of 30 allowed (fail closed)",
          "caption": "Expected observation (real output): with Redis down the local fallback admits the 20-token burst and rejects the rest, and the sensitive endpoint admits nothing."
        },
        {
          "type": "p",
          "text": "Symptom to cause to fix, as it would look in production: users see the API working but abusive clients are no longer throttled (fail open) or logins fail for everyone (fail closed). The cause is a dependency outage, visible as limiter timeouts in logs. The fix is the explicit per-endpoint policy, a short timeout (200 ms here, set on the client in limiters.py), and an alert on the fallback path being used."
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "redis-cli -p 6390 shutdown nosave\ncd ~ && rm -r ~/sd-lab",
          "caption": "Cleanup: stop Redis and remove the directory."
        }
      ]
    },
    {
      "id": "async",
      "title": "Queues and asynchronous work: absorbing bursts, retries and duplicates",
      "blocks": [
        {
          "type": "p",
          "text": "A queue decouples the rate at which work arrives from the rate at which it is done. That one property explains why queues sit between an API and a slow job (sending email, resizing images, calling a payment provider): the API can answer in milliseconds, and a pool of workers drains the backlog at its own pace. A notification service is the standard example. A marketing blast creates 10 million messages in a minute; the email provider accepts a few thousand per second; the queue holds the difference."
        },
        {
          "type": "p",
          "text": "A queue does not create capacity. It converts a burst into delay, and only works if the long-run arrival rate is below the long-run service rate. **Little's law** says the average number of items in the system L equals arrival rate λ times average time W in the system. c workers taking s seconds per job serve at most c / s jobs per second; if λ is above that, the queue grows without limit, and the only choices are more workers, less work, or dropping work on purpose."
        },
        {
          "type": "p",
          "text": "The simulation below runs exactly that: 100 jobs per second arrive, 4 workers each take 50 ms, so capacity is 4 / 0.05 = 80 per second and the queue grows by 20 per second. Then it repeats with a queue bounded at 20 and rejects (sheds) the excess."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import asyncio, sys, time\n\nARRIVAL_PER_S = 100        # lambda\nWORKERS = 4\nSERVICE_S = 0.050          # 4 workers / 50 ms = 80 jobs/s capacity (mu)\nRUN_S = 6\n\nasync def run(maxsize):\n    q = asyncio.Queue(maxsize=maxsize)\n    done, shed, waits = 0, 0, []\n\n    async def worker():\n        nonlocal done\n        while True:\n            enq = await q.get()\n            waits.append(time.perf_counter() - enq)\n            await asyncio.sleep(SERVICE_S)\n            done += 1\n\n    tasks = [asyncio.create_task(worker()) for _ in range(WORKERS)]\n    start = time.perf_counter()\n    sent, next_at = 0, start\n    while time.perf_counter() - start < RUN_S:\n        try:\n            q.put_nowait(time.perf_counter())\n        except asyncio.QueueFull:\n            shed += 1\n        sent += 1\n        if sent % ARRIVAL_PER_S == 0:\n            print(f\"  t={time.perf_counter()-start:3.0f}s depth={q.qsize():4d} done={done}\")\n        next_at += 1 / ARRIVAL_PER_S          # absolute schedule, so sleep overhead does not lower the rate\n        await asyncio.sleep(max(0, next_at - time.perf_counter()))\n    waits.sort()\n    print(f\"  shed={shed} p50 wait={waits[len(waits)//2]*1000:.0f} ms  p99 wait={waits[int(len(waits)*.99)]*1000:.0f} ms\")\n    for t in tasks:\n        t.cancel()\n\nasync def main():\n    mu = WORKERS / SERVICE_S\n    print(f\"unbounded queue, lambda={ARRIVAL_PER_S}/s, capacity={mu:.0f}/s:\")\n    await run(0)\n    print(\"bounded queue (maxsize=20), same load:\")\n    await run(20)\n\nasyncio.run(main())",
          "caption": "backpressure.py: unbounded versus bounded queue under overload. put_nowait raising QueueFull is the load-shedding decision."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "unbounded queue, lambda=100/s, capacity=80/s:\n  t=  1s depth=  21 done=75\n  t=  2s depth=  42 done=154\n  t=  3s depth=  63 done=233\n  t=  4s depth=  84 done=312\n  t=  5s depth= 105 done=391\n  t=  6s depth= 126 done=470\n  shed=0 p50 wait=624 ms  p99 wait=1242 ms\nbounded queue (maxsize=20), same load:\n  t=  1s depth=  20 done=75\n  t=  2s depth=  20 done=154\n  t=  3s depth=  20 done=233\n  t=  4s depth=  20 done=312\n  t=  5s depth=  20 done=391\n  t=  6s depth=  20 done=470\n  shed=106 p50 wait=243 ms  p99 wait=252 ms",
          "caption": "Output (real): the unbounded queue grows about 21 items a second and the p99 wait passes 1.2 seconds; the bounded queue stops at 20, waits stay near 250 ms, and 106 requests were shed (exact counts vary by run)."
        },
        {
          "type": "p",
          "text": "The unbounded queue looks healthy (nothing rejected) while latency silently climbs; if work has a deadline, late work is wasted. The bounded queue turns overload into a fast, explicit \"no\" (429 or 503) and keeps latency flat for accepted work. For user-facing paths choose bounded; for back-office jobs unbounded with an age alert is fine."
        },
        {
          "type": "p",
          "text": "Delivery has three guarantees. **At-most-once**: messages can be lost, never duplicated. **At-least-once**: retry until acknowledged; never lost, possibly duplicated. **Exactly-once** over an unreliable network is not something a broker alone gives; build at-least-once plus an **idempotent consumer**, so a duplicate has no extra effect."
        },
        {
          "type": "p",
          "text": "A reliable queue needs three mechanics. The consumer moves a message to an in-flight list (Redis `LMOVE`, or a visibility timeout) instead of deleting it. It deletes only after success (the ack), so a dead worker's message reappears. And messages that keep failing go to a **dead-letter queue** after a bounded number of attempts. Retries use exponential backoff with jitter, because clients that failed together otherwise retry together."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import random, sys\nimport redis\n\nr = redis.Redis(port=6390, decode_responses=True)\nPENDING, PROCESSING, DEAD = \"q:pending\", \"q:processing\", \"q:dead\"\nMAX_ATTEMPTS = 3\nIDEMPOTENT = \"--idempotent\" in sys.argv\nrandom.seed(11)\n\nclass Crash(Exception):\n    pass\n\ndeliveries = {}                       # what the \"email provider\" actually received\n\ndef provider_send(msg_id):\n    if msg_id.endswith(\"7\"):          # permanently bad address\n        raise ValueError(\"550 mailbox does not exist\")\n    deliveries[msg_id] = deliveries.get(msg_id, 0) + 1\n\ndef handle(msg_id):\n    if IDEMPOTENT and not r.set(f\"sent:{msg_id}\", 1, nx=True):\n        return                                    # a previous attempt already got through\n    try:\n        provider_send(msg_id)\n    except Exception:\n        r.delete(f\"sent:{msg_id}\")                # the send failed, so release the claim for the retry\n        raise\n    if random.random() < 0.15:\n        raise Crash()                             # process dies after sending, before the ack\n\ndef requeue_orphans():\n    while r.lmove(PROCESSING, PENDING, \"RIGHT\", \"LEFT\"):\n        pass\n\ndef worker_loop():\n    while True:\n        msg_id = r.lmove(PENDING, PROCESSING, \"RIGHT\", \"LEFT\")\n        if msg_id is None:\n            return\n        try:\n            handle(msg_id)\n            r.lrem(PROCESSING, 1, msg_id)         # ack\n        except Crash:\n            requeue_orphans()                     # stands in for a restart plus visibility timeout\n        except Exception:\n            attempts = r.hincrby(\"attempts\", msg_id, 1)\n            r.lrem(PROCESSING, 1, msg_id)\n            if attempts >= MAX_ATTEMPTS:\n                r.lpush(DEAD, msg_id)\n            else:\n                r.lpush(PENDING, msg_id)\n\nr.flushdb()\nr.lpush(PENDING, *[f\"n{i}\" for i in range(100)])\nworker_loop()\ndupes = {k: v for k, v in deliveries.items() if v > 1}\nprint(f\"mode: {'idempotent consumer' if IDEMPOTENT else 'plain at-least-once'}\")\nprint(f\"delivered ids     : {len(deliveries)}\")\nprint(f\"duplicate sends   : {sum(v - 1 for v in dupes.values())}  e.g. {dict(list(dupes.items())[:3])}\")\nprint(f\"dead-lettered     : {r.llen(DEAD)}  {sorted(r.lrange(DEAD, 0, -1))[:5]}\")\nprint(f\"left in queue     : pending={r.llen(PENDING)} processing={r.llen(PROCESSING)}\")",
          "caption": "notify.py: a reliable queue on Redis lists. LMOVE moves a message to q:processing; LREM is the ack; a simulated crash after sending but before the ack causes redelivery; messages ending in 7 always fail and go to the dead-letter list after 3 attempts."
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "python notify.py\npython notify.py --idempotent",
          "caption": "Run it twice: plain at-least-once, then with the idempotency claim (--idempotent). Needs the Redis and virtualenv from earlier labs."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "mode: plain at-least-once\ndelivered ids     : 90\nduplicate sends   : 18  e.g. {'n11': 2, 'n13': 2, 'n16': 2}\ndead-lettered     : 10  ['n17', 'n27', 'n37', 'n47', 'n57']\nleft in queue     : pending=0 processing=0",
          "caption": "Plain at-least-once (real output): all 90 deliverable messages arrive, 18 arrive twice, and the 10 bad ones are dead-lettered after 3 tries."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "mode: idempotent consumer\ndelivered ids     : 90\nduplicate sends   : 0  e.g. {}\ndead-lettered     : 10  ['n17', 'n27', 'n37', 'n47', 'n57']\nleft in queue     : pending=0 processing=0",
          "caption": "With the idempotency claim (real output): same 90 delivered, zero duplicates, same 10 dead-lettered."
        },
        {
          "type": "p",
          "text": "The idempotent version claims the message id with `SET sent:<id> 1 NX` before calling the provider, and releases the claim if the send raises, so a retry can proceed. One gap remains and is worth knowing: a crash between the claim and the provider call leaves the claim set with nothing sent, so that message is silently skipped on redelivery. Closing it fully needs the provider to honour an idempotency key (many payment and email APIs accept one), so that \"claim\" and \"send\" are one operation on their side."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: retries multiply across layers",
          "text": "The AWS Builders' Library article \"Timeouts, retries and backoff with jitter\" gives the arithmetic: when every layer of a deep call chain retries independently, the load on the bottom service multiplies, and it quotes a 243x increase in load on the database when each layer retries independently (243 is 3^5: three attempts at each of five layers). It recommends retrying at one layer where possible, capping attempts, and adding jitter. Google's SRE book chapter on cascading failures says the same in other words: limit retries per request and consider a server-wide retry budget, for example 60 retries per minute per process."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: how many workers, and what the backlog costs",
          "text": "Blast of 3,000,000 emails; provider limit 2,000 per second; each send takes 100 ms. One worker does 10 per second, so 2,000 / 10 = 200 workers at full utilisation, or 2,000 x 0.1 / 0.7 = 286 at 70%. Drain time: 3,000,000 / 2,000 = 1,500 seconds = 25 minutes, so an average item waits about 12.5 minutes, which is why password-reset emails need their own higher-priority queue."
        }
      ]
    },
    {
      "id": "lab-queue",
      "title": "Lab 4: Overload a queue, lose a worker, and debug a lost message",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Time and prerequisites",
          "text": "About 25 minutes. Python 3.12 for the first half; the second half reuses the Redis and virtualenv from Lab 2 (`pip install redis`). All commands were run for the output shown."
        },
        {
          "type": "p",
          "text": "The goal is to see a queue absorb a burst, overflow under sustained overload, and deliver the same message twice when a worker crashes, then to fix the duplicate and debug the fix that silently loses messages."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Save backpressure.py and run it. Note how depth grows per second in the unbounded run.",
            "Change `WORKERS = 4` to `WORKERS = 6` and rerun. Predict the result first: 6 / 0.05 = 120 per second is above the 100 arriving, so the queue should stay near empty.",
            "Save notify.py and run it without flags. Count duplicates.",
            "Run it with `--idempotent` and confirm duplicates drop to zero and dead-letters are unchanged.",
            "Break it on purpose: remove the try/except that releases the claim when the send fails (notify_broken.py), and rerun with `--idempotent`.",
            "Diagnose from the symptom, restore the release, and clean up."
          ]
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "python backpressure.py\nsed 's/^WORKERS = 4/WORKERS = 6/' backpressure.py > bp6.py && python bp6.py",
          "caption": "Steps 1 and 2: the overload test, then with enough workers. Expect the second run's depth to stay near zero."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "unbounded queue, lambda=100/s, capacity=120/s:\n  t=  1s depth=   1 done=94\n  t=  2s depth=   1 done=194\n  t=  3s depth=   1 done=294\n  t=  4s depth=   1 done=394\n  t=  5s depth=   1 done=494\n  t=  6s depth=   1 done=594\n  shed=0 p50 wait=0 ms  p99 wait=0 ms\nbounded queue (maxsize=20), same load:\n  t=  1s depth=   1 done=94\n  t=  2s depth=   1 done=194\n  t=  3s depth=   1 done=294\n  t=  4s depth=   1 done=394\n  t=  5s depth=   1 done=494\n  t=  6s depth=   1 done=594\n  shed=0 p50 wait=0 ms  p99 wait=0 ms",
          "caption": "Expected observation for step 2 (real output, second half shown): with 6 workers the capacity of 120 per second is above the 100 arriving, so depth stays at 1 and nothing is shed or delayed. If you see otherwise, check that the sed matched (`grep WORKERS bp6.py`)."
        },
        {
          "type": "p",
          "text": "The point of the exercise is to predict first and measure second: Little's law said capacity above arrival means no growth, and the measurement agrees."
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "python - <<'PY'\ns = open(\"notify.py\").read()\ns = s.replace('''    try:\n        provider_send(msg_id)\n    except Exception:\n        r.delete(f\"sent:{msg_id}\")                # the send failed, so release the claim for the retry\n        raise\n''', \"    provider_send(msg_id)\\n\")\nopen(\"notify_broken.py\", \"w\").write(s)\nPY\npython notify_broken.py --idempotent",
          "caption": "Step 5: the broken variant. It is notify.py without the release-on-failure block."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "mode: idempotent consumer\ndelivered ids     : 90\nduplicate sends   : 0  e.g. {}\ndead-lettered     : 0  []\nleft in queue     : pending=0 processing=0",
          "caption": "Break it on purpose, symptom (real output): duplicates are zero, which looks like success, but dead-lettered is 0 and the output still says 90 delivered. The 10 failing messages vanished from every list."
        },
        {
          "type": "p",
          "text": "Debug this. The first check is arithmetic: 100 messages went in, 90 were delivered, 0 are dead-lettered and 0 remain, so ten are unaccounted for. Walk one failing message, n7. The claim `sent:n7` is set before the provider call; the provider raises; the handler pushes n7 back to pending; on the next attempt the claim exists, `handle` returns early as if sent, and the worker acks. The message is marked done without ever being sent. The root cause is a claim that nothing clears on failure; the fix is the release in the try/except; the prevention is a conservation check in tests: delivered + dead-lettered + remaining must equal enqueued."
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "redis-cli -p 6390 flushall; redis-cli -p 6390 shutdown nosave\ncd ~ && rm -r ~/sd-lab",
          "caption": "Cleanup."
        }
      ]
    },
    {
      "id": "feed",
      "title": "News feed: fan-out on write, fan-out on read, and the hybrid",
      "blocks": [
        {
          "type": "p",
          "text": "A feed shows a user the recent posts of the people they follow. It looks like a query (select posts from followees, order by time, limit 50), and at small scale it is exactly that. At large scale the read is the hot path: users open the feed far more often than they post, and each open touches hundreds of followees."
        },
        {
          "type": "p",
          "text": "There are two ways to organise the work. **Fan-out on read** (pull) stores each post once, in the author's own timeline. When a user opens their feed, the service fetches the latest posts of every followee and merges them. Writes are cheap; reads cost one lookup per followee, so a user following 500 accounts pays 500 lookups on every open. **Fan-out on write** (push) does the merge ahead of time: when an author posts, the service appends the post id to the precomputed feed of every follower. Reads become one lookup of a ready list; writes cost one append per follower."
        },
        {
          "type": "p",
          "text": "Neither suits every author. Push is excellent for an account with 200 followers and terrible for one with 50 million: one post means 50 million appends and a long delay for the last follower. Pull is the opposite. The standard answer is the **hybrid**: push for ordinary authors, and for authors above a follower threshold skip the push and merge their recent posts into the follower's feed at read time, which is cheap because a user follows few celebrities."
        },
        {
          "type": "p",
          "text": "The simulation uses a heavy-tailed follower distribution (a few accounts with very many followers, most with few) so you can see how much of the write cost the biggest accounts account for."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import random\n\nrandom.seed(5)\nUSERS, POSTS_PER_USER = 100_000, 2\nCELEB_THRESHOLD = 10_000\n\n# followers per author: heavy tail (Pareto), capped at the user count\nfollowers = [min(USERS, int(random.paretovariate(1.1) * 20)) for _ in range(USERS)]\ntotal_follow_edges = sum(followers)\nposts = USERS * POSTS_PER_USER\n\npush_writes = sum(f * POSTS_PER_USER for f in followers)\ncelebs = [f for f in followers if f >= CELEB_THRESHOLD]\nhybrid_writes = sum(f * POSTS_PER_USER for f in followers if f < CELEB_THRESHOLD)\n\nprint(f\"authors: {USERS:,}  posts/day: {posts:,}  follow edges: {total_follow_edges:,}\")\nprint(f\"biggest author has {max(followers):,} followers; authors over {CELEB_THRESHOLD:,}: {len(celebs)}\")\nprint(f\"push: {push_writes:,} timeline writes/day  (worst single post: {max(followers):,} writes)\")\nprint(f\"hybrid: {hybrid_writes:,} timeline writes/day  ({100*(1-hybrid_writes/push_writes):.0f}% fewer)\")\nprint(f\"celebrity posts skip {push_writes - hybrid_writes:,} writes/day and are merged in when a follower reads\")",
          "caption": "feed_sim.py: write amplification under push versus hybrid. The Pareto shape and the follower cap at the user count are modelling assumptions; real graphs differ, measure yours."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "authors: 100,000  posts/day: 200,000  follow edges: 13,624,762\nbiggest author has 100,000 followers; authors over 10,000: 103\npush: 27,249,524 timeline writes/day  (worst single post: 100,000 writes)\nhybrid: 20,471,040 timeline writes/day  (25% fewer)\ncelebrity posts skip 6,778,484 writes/day and are merged in when a follower reads",
          "caption": "Output (real, seeded): the 103 accounts over 10,000 followers account for 25% of all push writes; the biggest single post would cost 100,000 appends."
        },
        {
          "type": "p",
          "text": "The percentage depends on the assumed distribution, so treat it as a demonstration of the mechanism: a heavy tail makes a tiny set of accounts responsible for a large share of write cost. A real design also stores only post ids in the feed list, caps its length (say 800 ids), handles follow and unfollow, and skips precomputing feeds for inactive users."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: push cost for a mid-size network",
          "text": "100M users, 200M posts a day, 200 followers on average: 200M x 200 = 40 billion appends a day = 463,000 per second. Each append is an 8-byte id; 800 ids x 8 B = 6.4 KB per user, so 640 GB for 100M users (more with overhead and replicas). Reads: 10 opens a day each is 1 billion a day = 11,574 per second, one lookup each; pull with 500 followees would be 5.8 million lookups per second."
        }
      ]
    },
    {
      "id": "chat",
      "title": "Chat: ordering, delivery guarantees and connection routing",
      "blocks": [
        {
          "type": "p",
          "text": "A chat system has three problems: getting a message from sender to every recipient's device with low latency, keeping the order consistent for everyone, and surviving the many ways a mobile network drops, delays and duplicates packets."
        },
        {
          "type": "p",
          "text": "Clients hold a long-lived connection (WebSocket or similar) to a gateway. A sender posts to its gateway; the system stores the message, finds which gateways hold the recipients' connections, and pushes it there. That **connection routing** table (user and device to gateway) lives in a fast shared store such as Redis, with a TTL refreshed by heartbeats. Offline recipients get the message from durable storage on reconnect, plus a push notification."
        },
        {
          "type": "p",
          "text": "For ordering, wall-clock timestamps are not enough: clocks disagree and two messages can share a millisecond. Assign each message a **per-conversation sequence number** at one authoritative point (one INCR, or one partition owner) and display in sequence order. A client at sequence 3 that sees 5 knows 4 is missing, buffers 5 and asks for 4; seeing 3 twice means ignore the duplicate. Order is only guaranteed within a conversation, which is all users perceive, and it lets you shard by conversation id."
        },
        {
          "type": "p",
          "text": "Delivery follows the queue section: the server acks to the sender (who retries with the same client-generated id), the recipient acks to the server, and read receipts are a separate lower-priority event. A message to a 500-member group is 500 deliveries, so very large groups are better treated like feeds, with members pulling from a shared log."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import random\nimport redis\n\nr = redis.Redis(port=6390, decode_responses=True)\nr.flushdb()\nrandom.seed(9)\n\ndef send(conv, text):\n    \"\"\"The server assigns the order: one INCR per conversation.\"\"\"\n    return {\"conv\": conv, \"seq\": r.incr(f\"seq:{conv}\"), \"text\": text}\n\nsent = [send(\"c1\", f\"m{i}\") for i in range(8)]\n\n# the network reorders and duplicates; the client sees this arrival order\narrivals = sent[:]\nrandom.shuffle(arrivals)\narrivals += [random.choice(sent) for _ in range(3)]\n\nclass Client:\n    def __init__(self):\n        self.next_seq, self.buffer, self.shown = 1, {}, []\n    def receive(self, m):\n        if m[\"seq\"] < self.next_seq or m[\"seq\"] in self.buffer:\n            return                                  # duplicate\n        self.buffer[m[\"seq\"]] = m\n        while self.next_seq in self.buffer:         # release only gap-free prefixes\n            self.shown.append(self.buffer.pop(self.next_seq)[\"text\"])\n            self.next_seq += 1\n    def missing(self):\n        return sorted(set(range(self.next_seq, max(self.buffer, default=0))) - set(self.buffer))\n\nc = Client()\nprint(\"arrival order:\", [m[\"seq\"] for m in arrivals])\nfor m in arrivals:\n    c.receive(m)\nprint(\"shown        :\", c.shown)\n\nlossy = Client()\nfor m in [m for m in sent if m[\"seq\"] != 4]:\n    lossy.receive(m)\nprint(\"seq 4 lost   : shown\", lossy.shown, \"| waiting on\", lossy.missing(), \"-> client asks the server to resend\")",
          "caption": "chat_seq.py: server-assigned sequence numbers, a client that reorders, deduplicates and detects a gap. Uses Redis INCR as the per-conversation sequencer."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "arrival order: [4, 7, 1, 2, 6, 3, 5, 8, 6, 8, 2]\nshown        : ['m0', 'm1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7']\nseq 4 lost   : shown ['m0', 'm1', 'm2'] | waiting on [4] -> client asks the server to resend",
          "caption": "Output (real): a shuffled stream with duplicates still shows m0..m7 in order, and a lost sequence 4 holds back 5 to 8 and triggers a resend request."
        },
        {
          "type": "p",
          "text": "Notice the design choice in the last line: the client does not show messages 5 to 8 while 4 is missing. Showing them would be faster, but the order would be wrong, and later inserting 4 above would be confusing. The cost is head-of-line blocking on a lost message, which is bounded by the resend timeout. Most chat clients accept it."
        }
      ]
    },
    {
      "id": "storage",
      "title": "File storage and sync: chunking, deduplication and delta sync",
      "blocks": [
        {
          "type": "p",
          "text": "A Dropbox-style service stores big files that change a little and syncs them across devices. Uploading a 2 GB file again because 12 bytes changed would waste bandwidth, time and storage. The central idea is to split files into chunks, identify each chunk by a hash of its content, and treat a file as a list of chunk hashes."
        },
        {
          "type": "p",
          "text": "With content-addressed chunks, three things fall out for free. **Delta sync**: after an edit, the client computes the new chunk list, asks the server which hashes it lacks, and uploads only those. **Deduplication**: if two users upload the same chunk, the store keeps one copy and both file manifests reference it. **Integrity**: a chunk can be verified by re-hashing it, and a corrupted chunk is detectable."
        },
        {
          "type": "p",
          "text": "The detail that makes or breaks this is where chunks are cut. Fixed-size chunking (every 64 KiB) is simple, but inserting one byte near the start shifts every later boundary, so every later chunk changes. **Content-defined chunking** cuts where a rolling fingerprint matches a pattern, so boundaries follow the content and an insert changes only the chunk it lands in. The script chunks 4 MB of random data both ways, inserts 12 bytes near the start, and counts what must be uploaded."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import hashlib, random\n\nrandom.seed(2)\noriginal = random.randbytes(4_000_000)\nedited = original[:1000] + b\"INSERTED-TEN\" + original[1000:]     # 12 bytes added near the start\n\ndef fixed_chunks(data, size=65_536):\n    return [data[i:i + size] for i in range(0, len(data), size)]\n\nGEAR = [random.getrandbits(32) for _ in range(256)]\ndef cdc_chunks(data, mask=0xFFFF, min_size=16_384, max_size=262_144):\n    \"\"\"Content-defined: cut where a rolling fingerprint matches a pattern, so cuts follow the content.\"\"\"\n    chunks, start, h = [], 0, 0\n    for i, b in enumerate(data):\n        h = ((h << 1) + GEAR[b]) & 0xFFFFFFFF\n        size = i - start + 1\n        if (size >= min_size and (h & mask) == 0) or size >= max_size:\n            chunks.append(data[start:i + 1]); start, h = i + 1, 0\n    if start < len(data):\n        chunks.append(data[start:])\n    return chunks\n\ndef digest(c): return hashlib.sha256(c).hexdigest()\n\nfor name, fn in ((\"fixed 64 KiB\", fixed_chunks), (\"content-defined\", cdc_chunks)):\n    old = {digest(c) for c in fn(original)}\n    new = [digest(c) for c in fn(edited)]\n    reused = sum(1 for d in new if d in old)\n    print(f\"{name:<16} chunks={len(new):>4}  reused={reused:>4}  must upload={len(new)-reused}\")",
          "caption": "chunks.py: fixed 64 KiB chunks against a simple gear-hash content-defined chunker. Real systems use tuned variants with a larger minimum and average size."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "fixed 64 KiB     chunks=  62  reused=   0  must upload=62\ncontent-defined  chunks=  44  reused=  43  must upload=1",
          "caption": "Output (real, seeded): after a 12-byte insert near the start, fixed chunking reuses none of its 62 chunks; content-defined chunking uploads 1 of 44."
        },
        {
          "type": "p",
          "text": "The layout follows. Chunks go to object storage keyed by hash; a metadata database stores, per file version, the ordered list of chunk hashes plus name, owner, size and version; a sync service notifies other devices, which pull the manifest and fetch missing chunks. Conflicting offline edits are both kept, the second as a \"conflicted copy\", because silently picking a winner loses work. Resumable chunk uploads mean a dropped connection costs one chunk."
        }
      ]
    },
    {
      "id": "scaling",
      "title": "Scaling moves, consistent hashing, and when not to split the monolith",
      "blocks": [
        {
          "type": "p",
          "text": "Scaling is a ladder, and the skill is climbing it one rung at a time, only when a measurement says the current rung is full. Each rung buys a specific kind of headroom and costs a specific kind of complexity."
        },
        {
          "type": "table",
          "head": [
            "Move",
            "Fixes",
            "Costs",
            "Signal that you need it"
          ],
          "rows": [
            [
              "Bigger machine (vertical)",
              "CPU, memory, disk limits",
              "Single point of failure, a ceiling",
              "CPU or memory saturated on one box"
            ],
            [
              "Separate the database from the app",
              "Resource contention, independent tuning",
              "A network hop, one more thing to operate",
              "App and DB fight for memory"
            ],
            [
              "Stateless app tier behind a load balancer",
              "App CPU, deploy safety",
              "Sessions must move out of memory",
              "App CPU high, DB fine"
            ],
            [
              "Cache",
              "Read load, latency",
              "Staleness, invalidation",
              "DB read load dominates, skewed keys"
            ],
            [
              "Read replicas",
              "Read throughput",
              "Replication lag, read-your-writes bugs",
              "Reads saturate the primary, writes do not"
            ],
            [
              "CDN",
              "Static and cacheable egress, global latency",
              "Cache purge, cost",
              "Egress and distant-user latency"
            ],
            [
              "Queue and workers",
              "Slow or bursty work off the request path",
              "Eventual results, duplicates, ops",
              "Request handlers waiting on slow side effects"
            ],
            [
              "Sharding (partitioning)",
              "Write throughput, dataset size",
              "Cross-shard queries, rebalancing, hot shards",
              "A single primary cannot hold the writes or the data"
            ],
            [
              "Split into services",
              "Team autonomy, independent scaling",
              "Network failure modes, distributed data, ops cost",
              "Teams blocking each other, parts with very different scaling needs"
            ]
          ]
        },
        {
          "type": "p",
          "text": "The recommendation, and it is firm: stay on the monolith longer than fashion suggests. A well-structured monolith with a cache, replicas and a queue serves a great deal of traffic, and its failure modes are simpler (a function call fails or it does not). Split for organisational pain or a component with a different scaling profile, not because the diagram looks modern; splitting costs latency, partial failure, distributed transactions and on-call surface."
        },
        {
          "type": "p",
          "text": "Sharding is the sharpest rung. You choose a **shard key** and each row lives on the shard its key maps to. `hash(key) mod N` balances well, but changing N remaps almost everything: going from 5 to 6 shards moves 5/6 of the keys. **Consistent hashing** places nodes and keys on a ring and assigns each key to the next node clockwise, so a new node takes over only its arc, about 1/N of the keys. Dynamo adds **virtual nodes**: with one position per node, arcs are uneven, so each node gets many positions, which smooths load."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import bisect, hashlib\n\ndef h(s): return int(hashlib.md5(s.encode()).hexdigest(), 16)\n\nclass Ring:\n    def __init__(self, nodes, vnodes=100):\n        self.ring = sorted((h(f\"{n}#{v}\"), n) for n in nodes for v in range(vnodes))\n        self.points = [p for p, _ in self.ring]\n    def node(self, key):\n        i = bisect.bisect(self.points, h(key)) % len(self.ring)\n        return self.ring[i][1]\n\nkeys = [f\"user:{i}\" for i in range(100_000)]\nnodes = [f\"n{i}\" for i in range(5)]\n\nmod_before = {k: h(k) % 5 for k in keys}\nmod_after = {k: h(k) % 6 for k in keys}\nmoved_mod = sum(mod_before[k] != mod_after[k] for k in keys)\n\nbefore, after = Ring(nodes), Ring(nodes + [\"n5\"])\nmoved_ring = sum(before.node(k) != after.node(k) for k in keys)\nprint(f\"5 -> 6 nodes, modulo        : {100*moved_mod/len(keys):.0f}% of keys move\")\nprint(f\"5 -> 6 nodes, consistent    : {100*moved_ring/len(keys):.0f}% of keys move (ideal {100/6:.0f}%)\")\n\nfor v in (1, 100):\n    ring = Ring(nodes, vnodes=v)\n    load = {}\n    for k in keys:\n        load[ring.node(k)] = load.get(ring.node(k), 0) + 1\n    print(f\"vnodes={v:<3} load per node: min {min(load.values()):,} max {max(load.values()):,} (mean {len(keys)//5:,})\")",
          "caption": "hashring.py: moved keys when growing 5 to 6 nodes under modulo versus a consistent hash ring, and load balance with 1 versus 100 virtual nodes per node."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "5 -> 6 nodes, modulo        : 83% of keys move\n5 -> 6 nodes, consistent    : 17% of keys move (ideal 17%)\nvnodes=1   load per node: min 8,682 max 41,452 (mean 20,000)\nvnodes=100 load per node: min 18,475 max 21,486 (mean 20,000)",
          "caption": "Output (real): modulo moves 83% of 100,000 keys, the ring moves 17% (the ideal 1/6); a one-position ring is lopsided (8,682 to 41,452 keys per node against a mean of 20,000), 100 virtual nodes narrow that to 18,475 to 21,486."
        },
        {
          "type": "p",
          "text": "No hash function removes sharding's costs. Cross-shard queries need scatter-gather or a secondary index, cross-shard transactions need coordination, and a hot key overloads its shard however well the rest balances; fix it with key-splitting or caching. Choose the shard key by the dominant access pattern."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: virtual nodes in Dynamo",
          "text": "The Dynamo paper (SOSP 2007) states the problem directly: the basic consistent hashing algorithm gives non-uniform data and load distribution and ignores differences in node performance. Its fix assigns each node multiple positions (\"tokens\") on the ring through virtual nodes, so adding a node takes load from many existing nodes at once. The lab's 1-versus-100 comparison shows the same effect."
        }
      ]
    },
    {
      "id": "reliability",
      "title": "Availability, regions and recovery",
      "blocks": [
        {
          "type": "p",
          "text": "Availability is the fraction of time the system does its job, and the maths of Section \"Estimation\" extends to the design choices. Serial components multiply their availabilities, which only goes down; redundancy multiplies the failure probabilities, which goes up if failures are independent. The script runs the four numbers that decide most multi-AZ discussions, then a retry calculation that explains why failures spread."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "def serial(*a):\n    p = 1.0\n    for x in a: p *= x\n    return p\ndef parallel(*a):\n    p = 1.0\n    for x in a: p *= (1 - x)\n    return 1 - p\ndef downtime(a): return (1 - a) * 525_600\n\nprint(\"serial chain of 5 services, each 99.9%   :\", f\"{serial(*[0.999]*5):.5f}\", f\"-> {downtime(serial(*[0.999]*5)):.0f} min/yr\")\nprint(\"one instance 99%                          :\", f\"{downtime(0.99):.0f} min/yr\")\nprint(\"two independent instances 99% each        :\", f\"{parallel(0.99, 0.99):.4f}\", f\"-> {downtime(parallel(0.99,0.99)):.0f} min/yr\")\nprint(\"...behind a 99.99% load balancer          :\", f\"{serial(0.9999, parallel(0.99, 0.99)):.5f}\", f\"-> {downtime(serial(0.9999, parallel(0.99,0.99))):.0f} min/yr\")\n\nprint(\"\\nretry amplification: each of 3 layers makes up to 3 attempts per call\")\nfor layers in (1, 2, 3):\n    print(f\"  {layers} layer(s): up to {3**layers} requests reach the database per user request\")\n\nprint(\"\\nbackoff with full jitter, base 100 ms, cap 10 s (random draws vary):\")\nimport random\nrandom.seed(4)\nfor attempt in range(1, 7):\n    cap = min(10_000, 100 * 2 ** attempt)\n    print(f\"  attempt {attempt}: wait uniform(0, {cap}) ms -> {random.uniform(0, cap):7.0f} ms\")",
          "caption": "avail.py: serial versus parallel availability, the cost of three retrying layers, and full-jitter backoff. Jitter draws are random and vary between runs."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "serial chain of 5 services, each 99.9%   : 0.99501 -> 2623 min/yr\none instance 99%                          : 5256 min/yr\ntwo independent instances 99% each        : 0.9999 -> 53 min/yr\n...behind a 99.99% load balancer          : 0.99980 -> 105 min/yr\n\nretry amplification: each of 3 layers makes up to 3 attempts per call\n  1 layer(s): up to 3 requests reach the database per user request\n  2 layer(s): up to 9 requests reach the database per user request\n  3 layer(s): up to 27 requests reach the database per user request\n\nbackoff with full jitter, base 100 ms, cap 10 s (random draws vary):\n  attempt 1: wait uniform(0, 200) ms ->      47 ms\n  attempt 2: wait uniform(0, 400) ms ->      41 ms\n  attempt 3: wait uniform(0, 800) ms ->     317 ms\n  attempt 4: wait uniform(0, 1600) ms ->     248 ms\n  attempt 5: wait uniform(0, 3200) ms ->     213 ms\n  attempt 6: wait uniform(0, 6400) ms ->    2570 ms",
          "caption": "Output (real): five 99.9% services in series give 99.5% (2,623 minutes a year); two independent 99% instances give 99.99% (53 minutes) and 99.98% behind a 99.99% load balancer."
        },
        {
          "type": "p",
          "text": "Three conclusions follow. First, the critical path should be short: every serial dependency lowers the ceiling, so ask which calls can fail without failing the request (a recommendations panel can be omitted). Second, redundancy helps only when failures are independent, so spread instances across availability zones (separate buildings with separate power and network) and not only across hosts. Third, the load balancer, the DNS and the shared database are series components that cap the whole system. Redundancy in the app tier does nothing for a single-AZ database."
        },
        {
          "type": "p",
          "text": "**Multi-AZ** is the default: run the app tier across at least two zones with a synchronous standby database in another, and make deployments zone-aware. **Multi-region** protects against losing a region and helps global latency, but costs far more: you choose between synchronous replication (slow writes, no loss) and asynchronous (fast writes, a window of lost writes on failover). Most products should be multi-AZ with a tested restore path to a second region, not active-active."
        },
        {
          "type": "p",
          "text": "Recovery has two numbers. **RPO** (recovery point objective) is how much data you can lose, in time; **RTO** (recovery time objective) is how long you can be down. They set the strategy: backup and restore (cheap, hours), a warm standby with asynchronous replication (RPO seconds to minutes, RTO minutes), or active-active (near zero, highest cost). A DR plan never exercised is a hypothesis; run a game day and time the restore."
        },
        {
          "type": "p",
          "text": "With N replicas, reading from R and writing to W, R + W > N guarantees every read overlaps the latest write; the Dynamo paper describes this. N = 3, W = 2, R = 2 tolerates one replica down; W = 1 and R = 1 is faster with weaker guarantees."
        },
        {
          "type": "p",
          "text": "Failure also spreads through retries: three layers each making up to three attempts turn one user request into 27 at the bottom when everything is failing. Retry in one layer, use exponential backoff with full jitter, cap retries with a budget, and let overloaded servers say so with a status that tells clients not to retry."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: retry budgets and jitter",
          "text": "The Google SRE book's cascading-failures chapter recommends randomized exponential backoff, a limit on retries per request, and a server-wide retry budget (its example: 60 retries per minute per process), and observes that retries on an overloaded server add load and waste work whose deadline already passed. The AWS Builders' Library recommends adding jitter to backoff so that clients that failed together do not retry together."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: choosing a DR strategy from RPO and RTO",
          "text": "Requirement: lose at most 1 minute of orders, recover within 30 minutes if a region is lost. Hourly backups miss the RPO by 59 minutes. A warm standby with asynchronous replication (seconds of lag, alert at 30 seconds) meets it. RTO budget: 5 minutes to detect and decide, 10 to promote and scale, 5 to shift traffic, leaving 10 minutes of slack that a timed game day validates. Active-active is not needed."
        }
      ]
    },
    {
      "id": "troubleshooting",
      "title": "Field troubleshooting: five failures and how to read them",
      "blocks": [
        {
          "type": "p",
          "text": "The scenarios below are representative of failures these designs produce. The command sequences are runnable against the components built in the labs (Redis on port 6390); the outputs shown are representative sketches of what the commands report, not captured from a live incident."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 1: p99 doubled after a deploy and the database CPU is at 90%",
          "text": "Symptom: median fine, p99 doubled, database CPU saturated, app CPU normal. First commands: hit ratio, key count, a sample key. What the outputs tell you: misses far above hits with a tiny key count means the cache was emptied or the key format changed, so every request misses. Root cause: the deploy changed the key prefix (or a restart flushed a non-persistent cache) and traffic hit the database cold. Fix: warm the cache or ramp traffic, and cap rebuilds with single-flight. Prevention: version keys deliberately, ship key changes with a warm-up step, alert on hit ratio."
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "redis-cli -p 6390 info stats | grep -E \"keyspace_(hits|misses)\"\nredis-cli -p 6390 dbsize\nredis-cli -p 6390 --scan --pattern 'item:*' | head -3",
          "caption": "Scenario 1 commands: hit ratio, key count, and a sample key."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "keyspace_hits:1203\nkeyspace_misses:1790442\n(integer) 212\nitem:v2:88123\nitem:v2:17\nitem:v2:5520",
          "caption": "Representative output (not captured): misses far above hits, a tiny key count, and the scan shows keys only with the new prefix."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 2: the queue depth rises while workers sit idle",
          "text": "Symptom: backlog grows, workers show low CPU, nothing errors. First commands: the three list lengths, then the head of the in-flight list. What the outputs tell you: pending growing, processing stuck, dead empty means workers claim messages and never finish them. Root cause: a message that hangs a worker (an outbound call with no timeout), or an in-flight timeout longer than the work. Fix: a timeout on every outbound call, requeue stale in-flight messages, dead-letter after bounded attempts. Prevention: alert on the age of the oldest message, not just depth, and test with a message that hangs."
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "redis-cli -p 6390 llen q:pending\nredis-cli -p 6390 llen q:processing\nredis-cli -p 6390 llen q:dead\nredis-cli -p 6390 lrange q:processing 0 2",
          "caption": "Scenario 2 commands: the three lists and the head of the in-flight list."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "(integer) 48211\n(integer) 8\n(integer) 0\n1) \"n20481\"\n2) \"n20482\"\n3) \"n20483\"",
          "caption": "Representative output (not captured): pending in the thousands, processing stuck at the worker count, dead at 0, and the same ids in processing on every check."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 3: legitimate users get 429 right after a Redis failover",
          "text": "Symptom: a wave of 429s from an API whose clients were within limits, starting when the Redis primary was replaced. First commands: read one affected key's state and TTL, check the gateway's limiter timeout and error counts for the same minute, and compare the server clock with the gateways. What the outputs tell you: limiter timeouts in the gateway logs at the same moment mean the 429s come from the failure policy, not from real over-limit traffic; a bucket at 0 tokens with no TTL means a key was written without an expiry and never cleans itself up. Root cause: the fallback was fail closed for every endpoint during the failover window, and some state was written without an expiry. Fix: set the TTL inside the same atomic script as the update, and set the failure policy per endpoint. Prevention: a failover test that asserts the limiter still admits normal traffic."
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "redis-cli -p 6390 hgetall tb\nredis-cli -p 6390 ttl tb\nredis-cli -p 6390 time",
          "caption": "Scenario 3 commands: inspect one key, its TTL and the server clock."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "1) \"tokens\"\n2) \"0\"\n3) \"ts\"\n4) \"1770000000.123\"\n(integer) -1\n1) \"1770004000\"\n2) \"512345\"",
          "caption": "Representative output (not captured): tokens 0, a timestamp far in the past, and TTL -1 on a key that should expire."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 4: one shard is at 100% CPU, the other nine are idle",
          "text": "Symptom: write latency spikes for some tenants while the fleet average looks healthy. First commands, per shard: key count, ops per second, command mix. What the outputs tell you: similar key counts but very different op rates mean a hot key or tenant, not a data imbalance. Root cause: one key (a trending item, a global counter) carries a large share of traffic and hashing cannot split a single key. Fix: cache the hot reads, split the counter into N sub-counters summed on read, or give the tenant its own shard. Prevention: track per-key and per-tenant rates."
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "redis-cli -p 6390 dbsize\nredis-cli -p 6390 info stats | grep instantaneous_ops_per_sec\nredis-cli -p 6390 info commandstats | head -5",
          "caption": "Scenario 4 commands, run against each shard: key count, ops per second, command mix."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "(integer) 1204311\ninstantaneous_ops_per_sec:38210\ncmdstat_incr:calls=88123451,usec=91234567,usec_per_call=1.04,rejected_calls=0,failed_calls=0",
          "caption": "Representative output (not captured): dbsize about equal on every shard, ops per second 20 to 40 times higher on the hot shard."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 5: a one-minute dependency blip becomes a 30-minute outage",
          "text": "Symptom: a downstream service fails for 60 seconds; after it recovers the system stays overloaded for half an hour. First commands: request counts per layer, connection and pool pressure. What the outputs tell you: the bottom service sees a multiple of the user request rate (9x with two retrying layers) that does not fall after recovery. Root cause: synchronized retry amplification plus work for clients that already gave up. Fix: shed load at the bottom with a clear overload status, remove inner retries, add jitter, drop requests past their deadline. Prevention: a per-process retry budget and a load test with a failing dependency."
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "curl -s localhost:8000/stats\nredis-cli -p 6390 info clients | grep -E \"connected_clients|blocked_clients\"\nredis-cli -p 6390 info stats | grep -E \"total_commands_processed|rejected_connections\"",
          "caption": "Scenario 5 commands: compare request counts per layer from your metrics, and the pool pressure on the app."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "{\"db_calls\":912331}\nconnected_clients:1000\nblocked_clients:0\ntotal_commands_processed:48123412\nrejected_connections:3127",
          "caption": "Representative output (not captured): connected clients near the configured maximum, rejected_connections above 0, and db_calls many times the number of user requests."
        }
      ]
    }
  ],
  "sources": [
    {
      "title": "Dean and Barroso, The Tail at Scale (CACM 2013)",
      "url": "https://research.google/pubs/the-tail-at-scale/",
      "note": "Abstract opened: rare high-latency episodes dominate at scale and tail-tolerant techniques address them. The hedged-request simulation in this guide is the guide's own model, not a result from the paper."
    },
    {
      "title": "Nishtala et al., Scaling Memcache at Facebook (NSDI 2013)",
      "url": "https://www.usenix.org/system/files/conference/nsdi13/nsdi13-final170_update.pdf",
      "note": "Paper text read for the leases section: leases address stale sets and thundering herds."
    },
    {
      "title": "AWS Builders' Library, Timeouts, retries and backoff with jitter",
      "url": "https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/",
      "note": "Opened for retry amplification across layers (243x), exponential backoff and jitter."
    },
    {
      "title": "Google SRE book, Addressing Cascading Failures",
      "url": "https://sre.google/sre-book/addressing-cascading-failures/",
      "note": "Opened for retry limits, retry budgets (60 per minute example) and randomized exponential backoff."
    },
    {
      "title": "Google SRE book, Service Level Objectives",
      "url": "https://sre.google/sre-book/service-level-objectives/",
      "note": "Opened to confirm the chapter title; used as the reference for SLO-first design."
    },
    {
      "title": "Redis documentation, INCR (rate limiter pattern)",
      "url": "https://redis.io/docs/latest/commands/incr/",
      "note": "Opened: describes the INCR-based limiter patterns, the race in the naive version and the Lua fix."
    },
    {
      "title": "Stripe, Scaling your API with rate limiters",
      "url": "https://stripe.com/blog/rate-limiters",
      "note": "Opened: four limiter types, token bucket and Redis."
    },
    {
      "title": "Twitter archive, Snowflake",
      "url": "https://github.com/twitter-archive/snowflake/tree/snowflake-2010",
      "note": "Opened: 41-bit time, 10-bit machine id, 12-bit sequence; repository archived September 2021."
    },
    {
      "title": "RFC 9562, Universally Unique IDentifiers (UUIDs)",
      "url": "https://www.rfc-editor.org/rfc/rfc9562.html",
      "note": "Opened: UUIDv7 layout (48-bit millisecond timestamp) and the database locality motivation."
    },
    {
      "title": "RFC 6585, Additional HTTP Status Codes",
      "url": "https://www.rfc-editor.org/rfc/rfc6585.html",
      "note": "Opened: section 4 on 429 and the optional Retry-After header."
    },
    {
      "title": "DeCandia et al., Dynamo: Amazon's Highly Available Key-value Store (SOSP 2007)",
      "url": "https://www.allthingsdistributed.com/files/amazon-dynamo-sosp2007.pdf",
      "note": "Paper text read for consistent hashing, virtual nodes and quorums."
    }
  ]
}
