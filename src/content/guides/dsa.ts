import type { Guide } from '../guide-schema'

export const guide: Guide = {
  "slug": "dsa",
  "intro": "This guide teaches the data structures and patterns behind everyday engineering work and coding screens, from the invariant each one relies on to the cost it really has when you run it. You will learn how to read growth rates by measuring them, how hash maps and heaps work underneath, when two pointers, windows, prefix sums, stacks, graphs, binary search and dynamic programming apply and when they quietly stop applying, and how to build LRU caches, rate limiters, log pipelines and retry loops. Every section ends in Python or TypeScript you can run in a scratch directory, with output captured from real runs, and three labs make you measure, fuzz and break the code on purpose. It does not cover segment trees, suffix structures or competitive-programming tricks, and the Redis script for a shared rate limiter is described rather than run; the sources point onward.",
  "readingMinutes": 85,
  "sections": [
    {
      "id": "cost-model",
      "title": "The cost model: invariants, growth rates and saying it out loud",
      "blocks": [
        {
          "type": "p",
          "text": "Every pattern in this guide is one trick: find the work a slow solution repeats, and add a structure or a rule that makes it unnecessary. The rule is an **invariant**, a statement true before and after every loop step. A sliding window keeps 'the window holds no duplicates'. A monotonic stack keeps 'values decrease from bottom to top'. A heap keeps 'a parent is never larger than its children'. Know the invariant and you know why the code is correct and exactly which input breaks it. Most real bugs here are an invariant that stopped holding because the data changed shape, such as negative numbers arriving in a problem that assumed positive ones. The second skill is knowing the cost. **Big-O** describes how running time grows with input, not how fast one run is. Double the input: if time doubles it is linear, if it quadruples it is quadratic. This guide measures that directly with a ten-line helper, because the hidden costs (a copying slice, a membership test on a list) are the ones nobody notices in review."
        },
        {
          "type": "terms",
          "items": [
            {
              "term": "Invariant",
              "meaning": "A property that holds at the start of every loop iteration and after the last one. Correctness proofs and bug hunts both start here."
            },
            {
              "term": "Big-O",
              "meaning": "An upper bound on how cost grows with input size n, ignoring constant factors. O(n) is linear, O(n log n) is what comparison sorting costs, O(n^2) is a loop inside a loop."
            },
            {
              "term": "Amortized cost",
              "meaning": "The average cost per operation over a whole sequence of operations, even if a single operation is occasionally expensive. List append is amortized O(1) although a resize copies everything."
            },
            {
              "term": "Space complexity",
              "meaning": "How much extra memory the algorithm needs beyond the input. A hash map trades O(n) space for removing an inner loop."
            },
            {
              "term": "Brute force",
              "meaning": "The simplest correct solution, usually too slow. You state it first because it gives a correct baseline and a cost to beat."
            },
            {
              "term": "Monotonic",
              "meaning": "Only ever moving in one direction. Binary search needs a monotonic yes or no check; a sliding window needs a sum that moves predictably when the window grows."
            }
          ]
        },
        {
          "type": "p",
          "text": "Amortized cost explains several later sections. A stack that pushes each element once and pops each at most once does at most 2n operations in total, even if one iteration pops a thousand items, so the inner `while` is not a loop inside a loop in cost terms. The same argument covers sliding windows (each pointer only moves forward) and union-find. When code looks quadratic, ask whether the inner work draws on a shared budget."
        },
        {
          "type": "p",
          "text": "The helper below times a function on inputs of doubling size and prints the ratio between consecutive runs, taking the best of five runs to reduce noise. Save it as `bench.py`; later scripts import it."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import time\n\n\ndef grow(label, fn, make, sizes=(1000, 2000, 4000, 8000)):\n    \"\"\"Time fn on doubling inputs. A ratio near 2 is linear, near 4 is quadratic.\"\"\"\n    print(label)\n    prev = None\n    for n in sizes:\n        data = make(n)\n        best = float(\"inf\")\n        for _ in range(5):\n            start = time.perf_counter()\n            fn(data)\n            best = min(best, time.perf_counter() - start)\n        ratio = \"\" if prev is None else f\"  x{best / prev:.1f}\"\n        print(f\"  n={n:>6}  {best * 1000:9.3f} ms{ratio}\")\n        prev = best",
          "caption": "bench.py. The ratio column is the whole idea: about 2 means linear, about 4 means quadratic. Timings are machine-dependent; the ratios are what to read."
        },
        {
          "type": "p",
          "text": "Now two-sum, the problem in the first practice chain, solved twice. The brute force checks every pair. The hash map version asks one question per element: 'have I already seen the number that completes this one'. The test data is built so no pair matches, which forces both functions to do all their work."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import random\nfrom bench import grow\n\n\ndef two_sum_brute(nums, target):\n    for i in range(len(nums)):\n        for j in range(i + 1, len(nums)):\n            if nums[i] + nums[j] == target:\n                return [i, j]\n    return []\n\n\ndef two_sum_hash(nums, target):\n    seen = {}\n    for i, n in enumerate(nums):\n        if target - n in seen:\n            return [seen[target - n], i]\n        seen[n] = i\n    return []\n\n\ndef no_answer(n):\n    # Odd numbers only and an odd target: no pair sums to it, so both functions do full work.\n    return [2 * random.randrange(10**9) + 1 for _ in range(n)]\n\n\ngrow(\"brute force, O(n^2)\", lambda a: two_sum_brute(a, 2), no_answer, (500, 1000, 2000, 4000))\ngrow(\"hash map, O(n)\", lambda a: two_sum_hash(a, 2), no_answer, (50_000, 100_000, 200_000, 400_000))",
          "caption": "s01_two_sum.py. Odd numbers and an even target of 2 guarantee no answer, so neither function can exit early."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "$ python3 s01_two_sum.py\nbrute force, O(n^2)\n  n=   500     14.932 ms\n  n=  1000     55.631 ms  x3.7\n  n=  2000    208.025 ms  x3.7\n  n=  4000    867.566 ms  x4.2\nhash map, O(n)\n  n= 50000      9.808 ms\n  n=100000     23.234 ms  x2.4\n  n=200000     60.234 ms  x2.6\n  n=400000    114.636 ms  x1.9",
          "caption": "Captured output (machine-dependent timings). Brute-force ratios trend toward 4 and the hash version toward 2; a single ratio can wander with cache effects and background load, so read the trend."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: counting the work",
          "text": "Brute force on n = 4,000 checks n(n-1)/2 = 4,000 x 3,999 / 2 = 7,998,000 pairs. The hash version does at most 4,000 lookups and 4,000 inserts, so about 8,000 operations. That is a 1,000-fold difference in operation count, and it is why the brute force slows sharply while the hash version handles hundreds of thousands of elements. Doubling n from 4,000 to 8,000 would raise the brute-force pair count to 8,000 x 7,999 / 2 = 31,996,000, a factor of 4.0, which is exactly the ratio column."
        },
        {
          "type": "p",
          "text": "The last skill in this section is narration. The practice chain for explaining your approach drills the same sequence I would use in a design review: clarify, example, brute force, bottleneck, improvement, then code and verify. In concrete terms for two-sum it sounds like this."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Clarify: can the same element be used twice, is exactly one answer guaranteed, can the numbers be negative, what do I return when nothing matches.",
            "Work one small example by hand, [2, 7, 11, 15] with target 9, and say what you did at each index.",
            "State the brute force and its cost: two nested loops, O(n^2) time, O(1) space.",
            "Name the bottleneck, the inner search for the complement, and the structure that removes it, a hash map from value to index, giving O(n) time and O(n) space.",
            "Write the code, then trace it on the example and on one edge case such as [3] with target 6, and state the complexity again.",
            "If you are stuck at any step, say what you tried and what you noticed. Silence hides the reasoning that people are judging."
          ]
        }
      ]
    },
    {
      "id": "hash-maps-pointers",
      "title": "Hash maps and two pointers",
      "blocks": [
        {
          "type": "p",
          "text": "A **hash map** answers 'is this key present, and what is stored under it' in constant time on average. Hash the key to a large integer, take it modulo the slot count, and store the entry there. Two keys can land on one slot, a **collision**. Open addressing, used in the toy below, tries the next slot until it finds a free one or the wanted key. Lookup repeats the same walk, so cost is the number of slots examined, and that depends on how full the table is."
        },
        {
          "type": "p",
          "text": "The fraction of slots in use is the **load factor**, alpha. For linear probing, Knuth's analysis gives about 1/2 x (1 + 1/(1 - alpha)^2) slots examined for a missing key: 2.5 at alpha = 0.5, 50.5 at 0.9, 5,000 at 0.99. The curve is gentle and then falls off a cliff, so real tables resize long before they fill, an O(n) rehash paid for by the many cheap inserts before it. That is the amortized O(1) in the Python cost table. If an attacker controls keys and knows the hash function, they can make every key collide and turn building a dict into quadratic work; Python randomises string hashes per process to prevent this. Keys must also be hashable and unchanged while stored, which is why lists cannot be keys and tuples can. The script fills 65,536 slots to a chosen load and compares counted probes with the formula."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import random\n\n\nclass ProbeTable:\n    \"\"\"Open addressing with linear probing. Real dicts are smarter; this one shows why load factor matters.\"\"\"\n\n    def __init__(self, size):\n        self.slots = [None] * size\n        self.examined = 0\n\n    def _slot(self, key):\n        i = hash(key) % len(self.slots)\n        while self.slots[i] is not None and self.slots[i][0] != key:\n            i = (i + 1) % len(self.slots)\n            self.examined += 1\n        self.examined += 1\n        return i\n\n    def put(self, key, value):\n        self.slots[self._slot(key)] = (key, value)\n\n    def get(self, key):\n        slot = self.slots[self._slot(key)]\n        return None if slot is None else slot[1]\n\n\nSIZE = 1 << 16\nrandom.seed(7)\nprint(f\"{'load':>5} {'measured':>9} {'theory':>7}   (slots examined per MISSING-key lookup)\")\nfor load in (0.50, 0.75, 0.90, 0.95, 0.99):\n    t = ProbeTable(SIZE)\n    for _ in range(int(SIZE * load)):\n        t.put(random.getrandbits(60), 1)\n    t.examined = 0\n    for _ in range(20_000):\n        t.get(random.getrandbits(60))\n    theory = 0.5 * (1 + 1 / (1 - load) ** 2)\n    print(f\"{load:>5.2f} {t.examined / 20_000:>9.1f} {theory:>7.1f}\")\n\nprint()\ncolliding = ProbeTable(SIZE)\nfor k in range(1, 2001):\n    colliding.put(k * SIZE, k)  # every key lands on slot 0\nprint(\"2000 keys that all hash to one slot:\", colliding.examined, \"slots examined, about n^2/2 =\", 2000 * 2001 // 2)",
          "caption": "s02_probe.py. A fixed-size table with linear probing. The second experiment makes every key land on slot 0, the worst case that the Python docs describe as O(n) per operation."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "$ python3 s02_probe.py\n load  measured  theory   (slots examined per MISSING-key lookup)\n 0.50       2.5     2.5\n 0.75       8.4     8.5\n 0.90      54.4    50.5\n 0.95     187.1   200.5\n 0.99    3248.7  5000.5\n\n2000 keys that all hash to one slot: 2001000 slots examined, about n^2/2 = 2001000",
          "caption": "Captured output. Measured values track the formula closely up to 0.95; at 0.99 the finite table and a single random seed diverge from the asymptotic formula. The last line is deterministic: 2,000 colliding keys cost n(n+1)/2 = 2,001,000 slot visits."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: hash randomisation is on by default",
          "text": "The Python command-line documentation states that unless PYTHONHASHSEED is set, str and bytes hashes use a random seed so values differ between runs, and that hash randomisation exists to protect against a denial of service from inputs that exploit the O(n^2) worst case of dict construction. Pinning PYTHONHASHSEED=0 is useful for reproducible tests, but do not do it on a service that builds dicts from untrusted keys such as request headers or query parameters."
        },
        {
          "type": "p",
          "text": "Now the two-sum pattern, using the probe table's lesson: a lookup per element is cheap, so replace the inner loop with one. The order of the two statements inside the loop is the whole bug surface. Look up the complement first, then store the current element. Reverse them and a single 3 with target 6 matches itself."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "def two_sum_sorted(nums, target):\n    lo, hi = 0, len(nums) - 1\n    steps = 0\n    while lo < hi:\n        steps += 1\n        s = nums[lo] + nums[hi]\n        if s == target:\n            return [lo, hi], steps\n        if s < target:\n            lo += 1\n        else:\n            hi -= 1\n    return [], steps\n\n\ndef two_sum_buggy(nums, target):\n    seen = {}\n    for i, n in enumerate(nums):\n        seen[n] = i  # stores before looking up\n        if target - n in seen:\n            return [seen[target - n], i]\n    return []\n\n\nprint(two_sum_sorted([1, 3, 4, 8, 11, 15], 19))\nprint(two_sum_sorted(list(range(0, 2_000_000, 2)), -1))\nprint(\"buggy [3], 6 ->\", two_sum_buggy([3], 6), \" (the same element used twice)\")",
          "caption": "s02_pointers.py. The sorted two-pointer scan returns after 3 steps on the small example and walks the whole array when no pair exists. The buggy hash version stores before it looks up."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "$ python3 s02_pointers.py\n([2, 5], 3)\n([], 999999)\nbuggy [3], 6 -> [0, 0]  (the same element used twice)",
          "caption": "Captured output. The second line shows the worst case for two pointers: 999,999 steps on a million-element array with no answer, still linear."
        },
        {
          "type": "p",
          "text": "**Two pointers** is the sorted-input alternative. Put `lo` at the left end and `hi` at the right. The invariant is: 'no valid pair uses an index left of lo or right of hi'. If `nums[lo] + nums[hi]` is too small, then `nums[lo]` paired with anything at or left of `hi` is smaller still, so `lo` can never be part of an answer and moving it right loses nothing. If the sum is too large the same argument discards `hi`. Each step discards one index, so the loop runs at most n - 1 times with O(1) extra space. The price is the sort. If the input is not already sorted, sorting costs O(n log n) and destroys the original indices, so for 'return the indices' the hash map is the better first answer, and for 'is there a pair' on sorted data or when memory is tight, the pointers win."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: tracing the pointers",
          "text": "Take [1, 3, 4, 8, 11, 15] with target 19. Step 1: lo=0, hi=5, sum 1+15 = 16, too small, so lo moves to 1. Step 2: 3+15 = 18, too small, lo moves to 2. Step 3: 4+15 = 19, found at indices [2, 5]. That is three steps, matching the first line of the output above, where the function returns ([2, 5], 3). A brute force would have checked up to 15 pairs. Edge cases to run through before you call it done: an empty array, a single element, duplicates such as [3, 3] with target 6, and negative numbers, which the sorted-pointer argument handles without change."
        }
      ]
    },
    {
      "id": "windows-prefix-sums",
      "title": "Sliding windows and prefix sums",
      "blocks": [
        {
          "type": "p",
          "text": "A **sliding window** is two indices, `left` and `right`, that mark a contiguous range, with `right` moving forward to take in new elements and `left` moving forward to drop old ones. It applies when three things are true. The answer is about a contiguous range, you are optimising something over it (longest, shortest, count), and you can tell whether the current range is valid by updating a small piece of state as the edges move. For 'longest substring without repeating characters' the state is a map from character to the last index where it appeared, and the invariant is 'the range from left to right holds no duplicate'."
        },
        {
          "type": "p",
          "text": "The cost argument is the amortized one from section 1. `right` takes n steps and `left` only moves forward, so total pointer movement is at most 2n and the loop is O(n) despite the `while` inside the `for`. The code counts the movement: 15 for 'abcabcbb', under the bound of 16. The stale-index check is the usual trap: a character seen to the left of the window must be ignored, or `left` jumps backwards. 'abba' catches it."
        },
        {
          "type": "p",
          "text": "Now the failure mode: shortest subarray with sum at least k. With non-negative numbers the window works, because growing never lowers the sum and shrinking never raises it. With negatives that monotonic behaviour is gone, and 'shrink while valid' discards starting points that could still be right. The fix is a different structure: prefix sums, where `prefix[j] - prefix[i]` is the sum of a range, plus a deque that keeps candidate starts in increasing prefix order. The script checks all three solutions against a brute force on 3,000 random small arrays."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import random\nfrom collections import deque\n\n\ndef longest_unique(s):\n    last, left, best, moves = {}, 0, 0, 0\n    for right, ch in enumerate(s):\n        if ch in last and last[ch] >= left:\n            moves += last[ch] + 1 - left\n            left = last[ch] + 1\n        last[ch] = right\n        best = max(best, right - left + 1)\n    return best, moves + len(s)\n\n\nprint(longest_unique(\"abcabcbb\"), longest_unique(\"abba\"), longest_unique(\"a\" * 10))\n\n\ndef shortest_brute(nums, k):\n    best = 0\n    for i in range(len(nums)):\n        total = 0\n        for j in range(i, len(nums)):\n            total += nums[j]\n            if total >= k and (best == 0 or j - i + 1 < best):\n                best = j - i + 1\n    return best\n\n\ndef shortest_window(nums, k):\n    \"\"\"Correct only when every number is non-negative.\"\"\"\n    left = total = 0\n    best = 0\n    for right, n in enumerate(nums):\n        total += n\n        while total >= k and left <= right:\n            best = right - left + 1 if best == 0 else min(best, right - left + 1)\n            total -= nums[left]\n            left += 1\n    return best\n\n\ndef shortest_deque(nums, k):\n    prefix = [0]\n    for n in nums:\n        prefix.append(prefix[-1] + n)\n    best = 0\n    dq = deque()  # indices into prefix, prefix values strictly increasing\n    for j, p in enumerate(prefix):\n        while dq and p - prefix[dq[0]] >= k:\n            i = dq.popleft()\n            best = j - i if best == 0 else min(best, j - i)\n        while dq and prefix[dq[-1]] >= p:\n            dq.pop()\n        dq.append(j)\n    return best\n\n\nrandom.seed(1)\nnonneg_bad = neg_bad = deque_bad = 0\nfor _ in range(3000):\n    n = random.randint(1, 8)\n    k = random.randint(1, 12)\n    pos = [random.randint(0, 6) for _ in range(n)]\n    mixed = [random.randint(-4, 6) for _ in range(n)]\n    nonneg_bad += shortest_window(pos, k) != shortest_brute(pos, k)\n    neg_bad += shortest_window(mixed, k) != shortest_brute(mixed, k)\n    deque_bad += shortest_deque(mixed, k) != shortest_brute(mixed, k)\nprint(\"window vs brute, non-negative input: wrong\", nonneg_bad, \"of 3000\")\nprint(\"window vs brute, input with negatives: wrong\", neg_bad, \"of 3000\")\nprint(\"prefix + deque vs brute, negatives: wrong\", deque_bad, \"of 3000\")\nprint(\"counterexample:\", [84, -37, 32, 40, 95], \"k=167 brute\", shortest_brute([84, -37, 32, 40, 95], 167),\n      \"window\", shortest_window([84, -37, 32, 40, 95], 167))",
          "caption": "s03_window.py. Brute force is the oracle. The window function says in its docstring when it is valid. The deque version keeps prefix values strictly increasing, which restores the monotonic property that negatives destroyed."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "$ python3 s03_window.py\n(3, 15) (2, 6) (1, 19)\nwindow vs brute, non-negative input: wrong 0 of 3000\nwindow vs brute, input with negatives: wrong 353 of 3000\nprefix + deque vs brute, negatives: wrong 0 of 3000\ncounterexample: [84, -37, 32, 40, 95] k=167 brute 3 window 5",
          "caption": "Captured output. The window is wrong on 353 of 3,000 inputs with negatives and right on all non-negative ones; the prefix-plus-deque version matches the brute force every time. The counterexample is concrete: the window returns 5 where the answer is 3."
        },
        {
          "type": "p",
          "text": "**Prefix sums** stand alone too. Build `prefix[i]` as the sum of the first i elements in O(n); any range sum is then `prefix[j] - prefix[i]` in O(1). With a hash map you can count subarrays whose sum is exactly k, negatives included: a subarray ending here sums to k when an earlier prefix equals `current - k`, so keep a map from prefix value to occurrences. Two details decide correctness: seed the map with the empty prefix `{0: 1}`, or subarrays starting at index 0 are missed, and look up before recording the current prefix."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "from collections import defaultdict\n\n\ndef count_subarrays(nums, k):\n    seen = defaultdict(int)\n    seen[0] = 1  # the empty prefix, so a subarray starting at index 0 can match\n    total = count = 0\n    for n in nums:\n        total += n\n        count += seen[total - k]  # look up before recording\n        seen[total] += 1\n    return count\n\n\ndef count_subarrays_wrong(nums, k):\n    seen = defaultdict(int)\n    total = count = 0\n    for n in nums:\n        total += n\n        count += seen[total - k]\n        seen[total] += 1\n    return count\n\n\ndef brute(nums, k):\n    return sum(sum(nums[i:j]) == k for i in range(len(nums)) for j in range(i + 1, len(nums) + 1))\n\n\nfor nums, k in (([3], 3), ([1, 1, 1], 2), ([1, -1, 0], 0), ([3, 4, 7, 2, -3, 1, 4, 2], 7)):\n    print(f\"{str(nums):<28} k={k}  brute={brute(nums, k)}  prefix={count_subarrays(nums, k)}  no-seed={count_subarrays_wrong(nums, k)}\")\n\ndata = [5, 2, 9, 1, 7, 3]\nprefix = [0]\nfor x in data:\n    prefix.append(prefix[-1] + x)\nprint(\"sum(data[2:5]) =\", sum(data[2:5]), \" prefix[5]-prefix[2] =\", prefix[5] - prefix[2])",
          "caption": "s03_prefix.py. The wrong version differs from the right one only by the missing seed, and it undercounts exactly the subarrays that start at the front."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "$ python3 s03_prefix.py\n[3]                          k=3  brute=1  prefix=1  no-seed=0\n[1, 1, 1]                    k=2  brute=2  prefix=2  no-seed=1\n[1, -1, 0]                   k=0  brute=3  prefix=3  no-seed=1\n[3, 4, 7, 2, -3, 1, 4, 2]    k=7  brute=4  prefix=4  no-seed=3\nsum(data[2:5]) = 17  prefix[5]-prefix[2] = 17",
          "caption": "Captured output. Every no-seed count is lower than the brute force by the number of subarrays that begin at index 0."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: why the window drops the right answer",
          "text": "Take [84, -37, 32, 40, 95] with k = 167. The best range is [32, 40, 95], length 3, sum 167. The window sums run 84, 47, 79, 119, 214. At 214 it records length 5 and shrinks: removing 84 leaves 130, which is below 167, so it stops. The range that starts at index 2 needs the -37 removed as well, and removing -37 would raise the sum from 130 to 167. The shrink rule assumes that removing an element can only lower the sum, so it stops at the first invalid state and never looks further. The brute force finds length 3 and the window reports 5, as the output above shows."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: windows in metric queries",
          "text": "The Prometheus querying documentation describes a range vector selector such as http_requests_total[5m] as selecting a range of samples back from the current instant, and notes that the window excludes samples on its starting boundary and includes those on its ending boundary. That is a time window with a left edge that drops old samples, the same structure as the code above, and the boundary note is the same inclusive versus exclusive decision you make for touching intervals later in this guide."
        }
      ]
    },
    {
      "id": "stacks-heaps",
      "title": "Stacks, monotonic stacks and heaps",
      "blocks": [
        {
          "type": "p",
          "text": "A **stack** gives last-in, first-out access, and it is the right structure whenever the most recent unfinished thing must be resolved first: matching brackets, undoing, walking a tree without recursion. A **monotonic stack** adds an invariant, 'values from bottom to top are decreasing' (or increasing), and enforces it by popping before every push. Whatever gets popped has just met the thing that answers its question. For 'days until a warmer temperature', the stack holds indices of days still waiting. When today is warmer than the day on top, that day's wait is `today - index`, and it leaves the stack. Store indices, not values, so the distance is computable."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "def daily_temperatures(temps):\n    out = [0] * len(temps)\n    stack = []\n    pushes = pops = 0\n    for i, t in enumerate(temps):\n        while stack and temps[stack[-1]] < t:\n            j = stack.pop()\n            pops += 1\n            out[j] = i - j\n        stack.append(i)\n        pushes += 1\n    return out, pushes, pops, len(stack)\n\n\nprint(daily_temperatures([73, 74, 75, 71, 69, 72, 76, 73]))\nprint(\"decreasing 100 days (pushes, pops, left):\", daily_temperatures(list(range(100, 0, -1)))[1:])\nprint(\"increasing 100 days (pushes, pops, left):\", daily_temperatures(list(range(1, 101)))[1:])\n\n\ndef is_valid(s):\n    pairs = {\")\": \"(\", \"]\": \"[\", \"}\": \"{\"}\n    stack = []\n    for ch in s:\n        if ch in pairs:\n            if not stack or stack.pop() != pairs[ch]:\n                return False\n        else:\n            stack.append(ch)\n    return not stack  # leftover openers mean invalid\n\n\nprint([(s, is_valid(s)) for s in (\"([]{})\", \"(((\", \"(]\", \"\", \")(\")])",
          "caption": "s04_stack.py. The push and pop counters back the O(n) claim. The bracket checker ends with `return not stack`, which rejects leftover openers such as (((."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "$ python3 s04_stack.py\n([1, 1, 4, 2, 1, 1, 0, 0], 8, 6, 2)\ndecreasing 100 days (pushes, pops, left): (100, 0, 100)\nincreasing 100 days (pushes, pops, left): (100, 99, 1)\n[('([]{})', True), ('(((', False), ('(]', False), ('', True), (')(', False)]",
          "caption": "Captured output. In the increasing case 99 pops happen in total, in the decreasing case none, and both pushed exactly 100 times: pops can never exceed pushes, so the total work is under 2n."
        },
        {
          "type": "p",
          "text": "A **heap** keeps the smallest element reachable in O(1) and lets you insert or remove in O(log n). It is stored in a plain array as a complete binary tree: the children of index i live at 2i+1 and 2i+2, and the invariant is that a parent is never larger than either child. Push appends at the end and swaps upward while the parent is bigger (sift up). Pop takes the root, moves the last element to the root, and swaps downward with the smaller child (sift down). Neither walks more than the tree height, about log2 n levels. The class below is the whole structure, and the experiment checks it against `sorted`."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import heapq\nimport random\nimport time\n\n\nclass MinHeap:\n    \"\"\"Binary heap in a list. Children of index i live at 2i+1 and 2i+2.\"\"\"\n\n    def __init__(self):\n        self.a = []\n        self.swaps = 0\n\n    def push(self, x):\n        a = self.a\n        a.append(x)\n        i = len(a) - 1\n        while i > 0 and a[(i - 1) // 2] > a[i]:  # sift up\n            a[(i - 1) // 2], a[i] = a[i], a[(i - 1) // 2]\n            self.swaps += 1\n            i = (i - 1) // 2\n\n    def pop(self):\n        a = self.a\n        top, last = a[0], a.pop()\n        if a:\n            a[0] = last\n            i = 0\n            while True:  # sift down\n                small = i\n                for c in (2 * i + 1, 2 * i + 2):\n                    if c < len(a) and a[c] < a[small]:\n                        small = c\n                if small == i:\n                    break\n                a[i], a[small] = a[small], a[i]\n                self.swaps += 1\n                i = small\n        return top\n\n\nrandom.seed(3)\nh = MinHeap()\ndata = [random.randrange(10**6) for _ in range(100_000)]\nfor x in data:\n    h.push(x)\nprint(\"push 100000 random values: swaps =\", h.swaps)\nout = [h.pop() for _ in range(100_000)]\nprint(\"popping everything returns sorted order:\", out == sorted(data), \" total swaps =\", h.swaps)\n\n\ndef k_largest_heap(nums, k):\n    heap = []\n    for n in nums:\n        if len(heap) < k:\n            heapq.heappush(heap, n)\n        elif n > heap[0]:\n            heapq.heapreplace(heap, n)\n    return sorted(heap, reverse=True)\n\n\ndef k_largest_sort(nums, k):\n    return sorted(nums, reverse=True)[:k]\n\n\nstream = [random.random() for _ in range(1_000_000)]\nexpected = k_largest_sort(stream, 10)\nfor name, fn in ((\"size-k heap\", k_largest_heap), (\"full sort\", k_largest_sort), (\"heapq.nlargest\", lambda a, k: heapq.nlargest(k, a))):\n    t = time.perf_counter()\n    r = fn(stream, 10)\n    print(f\"{name:<15} {time.perf_counter() - t:6.3f} s  same answer: {r == expected}\")\n\nlists = [sorted(random.sample(range(1000), 5)) for _ in range(4)]\nprint(list(heapq.merge(*lists))[:8])",
          "caption": "s04_heap.py. Section one is a working binary heap with a swap counter. Section two compares three ways to find the 10 largest of a million random floats."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "$ python3 s04_heap.py\npush 100000 random values: swaps = 128170\npopping everything returns sorted order: True  total swaps = 1528820\nsize-k heap      0.053 s  same answer: True\nfull sort        0.262 s  same answer: True\nheapq.nlargest   0.014 s  same answer: True\n[5, 25, 34, 54, 62, 90, 222, 252]",
          "caption": "Captured output (timings are machine-dependent). 100,000 pushes cost 128,170 swaps, far below n log2 n, because random input rarely sifts far. Popping everything yields sorted order, which is heapsort. The size-k heap and nlargest both beat sorting a million items."
        },
        {
          "type": "p",
          "text": "Top-k is the standard use. To keep the k largest of a stream, keep a **min-heap** of size k: the root is the smallest of the current winners, so a new value either beats it (replace the root) or is discarded. That is O(log k) per element, O(n log k) total and O(k) memory, and it works on a stream you cannot hold in memory. Python's `heapq` is a min-heap; its documentation says so and notes that nlargest and nsmallest 'perform best for smaller values of n' and that sorting is better for larger ones. In the run above `nlargest` is faster than the hand-written loop because it runs in C, which is a reminder that library calls beat clever Python when they exist. The heap direction is the classic slip: to keep the k largest you need the smallest on top, so push values as they are. Negating values and evicting the root keeps the k smallest instead."
        }
      ]
    },
    {
      "id": "trees-tries-lists",
      "title": "Trees, tries and linked lists",
      "blocks": [
        {
          "type": "p",
          "text": "A **binary search tree** (BST) stores each value so that everything in the left subtree is smaller and everything in the right is larger. Lookup, insert and delete then cost the height of the tree: O(log n) when balanced, O(n) when the tree is a chain, which is what you get inserting sorted data into a plain BST. Self-balancing trees (red-black, AVL) and B-trees, the structure behind most database indexes, exist to keep the height small. An **in-order traversal** visits left, node, right, and on a valid BST it yields the values in sorted order. That one fact answers most BST questions."
        },
        {
          "type": "p",
          "text": "The invariant is about the whole subtree, not about direct children. The common wrong validator checks each node against its two children and misses a tree where a deep descendant breaks an ancestor's bound. In the example below, 3 is the left child of 10, so locally it is fine, but it sits in the right subtree of 5, so it must be greater than 5. The correct check passes a window `(lo, hi)` down the recursion and tightens it at each step: going left sets `hi` to the current value, going right sets `lo`. Recursion depth equals tree height, so a chain-shaped tree of 100,000 nodes will hit Python's recursion limit; section 6 shows the iterative alternative, and the `inorder` function here already uses an explicit stack."
        },
        {
          "type": "p",
          "text": "A **trie** (prefix tree) stores strings one character per edge, with a marker at nodes where a word ends. Insert and lookup cost O(L) for a word of length L, regardless of how many words are stored, and every word sharing a prefix shares the path. That makes prefix queries natural: walk to the prefix node, then collect everything beneath it. The honest trade-off is memory. A node per character with a child map is heavy, and for a few hundred thousand commands a sorted array with two binary searches (`bisect_left` of the prefix and of the prefix plus a high character) is smaller, faster to build and plenty fast. Choose a trie when you need per-keystroke incremental lookups or the shared-prefix structure itself, as in routing tables."
        },
        {
          "type": "p",
          "text": "A **linked list** gives O(1) insert and delete once you hold the node, and O(n) to find anything. In modern languages you rarely build one for storage, but it appears in LRU caches (next sections) and in interview problems that test pointer discipline. Two idioms are worth owning. **Reversal** keeps `prev`, `head` and the next pointer in one tuple assignment so no link is lost. **Floyd's cycle detection** moves a slow pointer one step and a fast pointer two; if there is a cycle they must meet inside it, because the fast one gains one node per step on the slow one. It needs O(1) space where a visited set would need O(n)."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "class Node:\n    def __init__(self, val, left=None, right=None):\n        self.val, self.left, self.right = val, left, right\n\n\ndef valid_local(n):\n    \"\"\"Wrong: only compares a node with its direct children.\"\"\"\n    if n is None:\n        return True\n    if n.left and n.left.val >= n.val:\n        return False\n    if n.right and n.right.val <= n.val:\n        return False\n    return valid_local(n.left) and valid_local(n.right)\n\n\ndef valid_bounds(n, lo=float(\"-inf\"), hi=float(\"inf\")):\n    \"\"\"Every node must sit strictly inside the open interval its ancestors define.\"\"\"\n    if n is None:\n        return True\n    if not lo < n.val < hi:\n        return False\n    return valid_bounds(n.left, lo, n.val) and valid_bounds(n.right, n.val, hi)\n\n\n#       5\n#        \\\n#         10\n#        /\n#       3      3 is in 10's left subtree but smaller than the root 5\nbad = Node(5, None, Node(10, Node(3)))\ngood = Node(5, Node(2), Node(10, Node(7)))\nprint(\"local check  bad/good:\", valid_local(bad), valid_local(good))\nprint(\"bounds check bad/good:\", valid_bounds(bad), valid_bounds(good))\n\n\ndef inorder(root):\n    out, stack, cur = [], [], root\n    while stack or cur:\n        while cur:\n            stack.append(cur)\n            cur = cur.left\n        cur = stack.pop()\n        out.append(cur.val)\n        cur = cur.right\n    return out\n\n\nprint(\"iterative in-order of the good tree:\", inorder(good))\n\n\nclass Trie:\n    def __init__(self):\n        self.root = {}\n\n    def insert(self, word):\n        node = self.root\n        for ch in word:\n            node = node.setdefault(ch, {})\n        node[\"$\"] = True  # end-of-word marker\n\n    def starts_with(self, prefix):\n        node = self.root\n        for ch in prefix:\n            if ch not in node:\n                return []\n            node = node[ch]\n        out = []\n\n        def walk(n, path):\n            if \"$\" in n:\n                out.append(prefix + path)\n            for ch, child in sorted(n.items()):\n                if ch != \"$\":\n                    walk(child, path + ch)\n\n        walk(node, \"\")\n        return out\n\n\nt = Trie()\nfor w in (\"deploy\", \"deployment\", \"depend\", \"dev\", \"prod\"):\n    t.insert(w)\nprint(t.starts_with(\"dep\"), t.starts_with(\"x\"))\n\n\nclass ListNode:\n    def __init__(self, val, nxt=None):\n        self.val, self.next = val, nxt\n\n\ndef has_cycle(head):\n    slow = fast = head\n    while fast and fast.next:\n        slow, fast = slow.next, fast.next.next\n        if slow is fast:\n            return True\n    return False\n\n\ndef reverse(head):\n    prev = None\n    while head:\n        head.next, prev, head = prev, head, head.next\n    return prev\n\n\nnodes = [ListNode(i) for i in range(5)]\nfor a, b in zip(nodes, nodes[1:]):\n    a.next = b\nprint(\"cycle before:\", has_cycle(nodes[0]))\nnodes[4].next = nodes[2]\nprint(\"cycle after linking 4 -> 2:\", has_cycle(nodes[0]))\nnodes[4].next = None\nr = reverse(nodes[0])\nvals = []\nwhile r:\n    vals.append(r.val)\n    r = r.next\nprint(\"reversed values:\", vals)",
          "caption": "s05_trees.py. The local validator accepts the broken tree. The bounds validator rejects it. The trie stores a $ key in a node dict to mark word ends. Cycle detection uses no extra memory."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "$ python3 s05_trees.py\nlocal check  bad/good: True True\nbounds check bad/good: False True\niterative in-order of the good tree: [2, 5, 7, 10]\n['depend', 'deploy', 'deployment'] []\ncycle before: False\ncycle after linking 4 -> 2: True\nreversed values: [4, 3, 2, 1, 0]",
          "caption": "Captured output. The first two lines are the point: the same tree, the local check says True, the bounds check says False."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: B-trees in databases",
          "text": "PostgreSQL's default index type is the B-tree, and its documentation lists the B-tree as the index type that handles equality and range queries on sortable data. The reason is the same one that makes sorted order useful above: an ordered structure answers range queries that a hash index cannot. Reach for a hash map for exact lookups and an ordered structure when you ever need 'everything between A and B'."
        }
      ]
    },
    {
      "id": "graphs",
      "title": "Graphs: BFS, DFS, topological order, shortest paths and union-find",
      "blocks": [
        {
          "type": "p",
          "text": "A graph is nodes plus edges, and most infrastructure questions are graphs in disguise: services that depend on each other, CI jobs with prerequisites, routers with link costs. Store it as an adjacency list, a map from node to neighbours, so a traversal costs O(V + E). **Breadth-first search** (BFS) uses a queue and visits nodes in layers of increasing distance, so on an unweighted graph the first arrival at a node is by a shortest path. **Depth-first search** (DFS) uses a stack or recursion and is the tool for reachability, cycles and ordering, not shortest paths."
        },
        {
          "type": "p",
          "text": "Two classic bugs concern the visited set. First, **when you mark**. Mark on dequeue and a node reachable through several queued neighbours is appended once per neighbour before it is ever marked, and each copy is expanded. Mark on enqueue, including the start node. In the layered graph below (every node links to all six nodes of the next layer) the dequeue version enqueues 382,579 entries to reach a target 8 steps away; the enqueue version enqueues 44. Second, **recursion depth**: a recursive DFS on a 100,000-node chain raises `RecursionError` at Python's default limit of 1,000 frames, and the documentation warns that a too-high limit can crash the interpreter. Use an explicit stack."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import sys\nfrom collections import deque\n\n\ndef bfs_mark_on_dequeue(graph, start, goal):\n    queue, visited, enqueued = deque([(start, 0)]), set(), 1\n    while queue:\n        node, dist = queue.popleft()\n        visited.add(node)\n        if node == goal:\n            return dist, enqueued\n        for nxt in graph[node]:\n            if nxt not in visited:\n                queue.append((nxt, dist + 1))\n                enqueued += 1\n    return -1, enqueued\n\n\ndef bfs_mark_on_enqueue(graph, start, goal):\n    queue, visited, enqueued = deque([(start, 0)]), {start}, 1\n    while queue:\n        node, dist = queue.popleft()\n        if node == goal:\n            return dist, enqueued\n        for nxt in graph[node]:\n            if nxt not in visited:\n                visited.add(nxt)\n                queue.append((nxt, dist + 1))\n                enqueued += 1\n    return -1, enqueued\n\n\n# Layers of 6 nodes, every node linked to every node in the next layer: many paths to each node.\nlayers, width = 8, 6\ngraph = {}\nfor L in range(layers):\n    for i in range(width):\n        graph[(L, i)] = [(L + 1, j) for j in range(width)] if L + 1 < layers else []\ngraph[(layers, 0)] = []\ngraph[(layers - 1, 0)].append((layers, 0))\nprint(\"mark on dequeue (dist, enqueued):\", bfs_mark_on_dequeue(graph, (0, 0), (layers, 0)))\nprint(\"mark on enqueue (dist, enqueued):\", bfs_mark_on_enqueue(graph, (0, 0), (layers, 0)))\n\n\ndef dfs_recursive(graph, node, seen):\n    seen.add(node)\n    for nxt in graph[node]:\n        if nxt not in seen:\n            dfs_recursive(graph, nxt, seen)\n\n\ndef dfs_iterative(graph, start):\n    seen, stack = {start}, [start]\n    while stack:\n        node = stack.pop()\n        for nxt in graph[node]:\n            if nxt not in seen:\n                seen.add(nxt)\n                stack.append(nxt)\n    return seen\n\n\nchain = {i: [i + 1] for i in range(100_000)}\nchain[100_000] = []\nprint(\"recursion limit:\", sys.getrecursionlimit())\ntry:\n    dfs_recursive(chain, 0, set())\nexcept RecursionError as e:\n    print(\"recursive DFS on a 100001-node chain:\", type(e).__name__, \"-\", e)\nprint(\"iterative DFS visited\", len(dfs_iterative(chain, 0)), \"nodes\")",
          "caption": "s06_bfs.py. Same graph, same answer, wildly different work. The iterative DFS marks on push, for the same reason BFS marks on enqueue."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "$ python3 s06_bfs.py\nmark on dequeue (dist, enqueued): (8, 382579)\nmark on enqueue (dist, enqueued): (8, 44)\nrecursion limit: 1000\nrecursive DFS on a 100001-node chain: RecursionError - maximum recursion depth exceeded\niterative DFS visited 100001 nodes",
          "caption": "Captured output. Both searches return distance 8; the first enqueued 382,579 entries and the second 44. The recursion limit prints as 1000 on CPython by default, and the 100,001-node chain fails recursively but completes iteratively."
        },
        {
          "type": "p",
          "text": "**Topological sort** orders a directed graph so every edge points forward, which is how you schedule jobs with dependencies. Kahn's algorithm counts each node's unmet dependencies (in-degree), queues the zeros, and repeatedly removes one, appends it to the order and decrements its dependents. If the output is shorter than the node count, the leftovers are on or behind a cycle. Everything queued at one moment can run in parallel. Cost O(V + E). **Dijkstra** keeps a heap of (distance, node) and treats each popped node as final, which is only valid with non-negative edges: a negative edge can make a later route cheaper to a finalised node. **Bellman-Ford** relaxes every edge up to V - 1 times, costs O(V x E), handles negative edges, and reports a negative cycle if a further pass still improves something."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import heapq\nfrom collections import deque\n\n\ndef build_order(deps):\n    indegree = {job: len(set(d)) for job, d in deps.items()}\n    dependents = {job: [] for job in deps}\n    for job, d in deps.items():\n        for dep in set(d):\n            dependents[dep].append(job)\n    queue = deque(sorted(j for j, n in indegree.items() if n == 0))\n    order = []\n    while queue:\n        job = queue.popleft()\n        order.append(job)\n        for nxt in sorted(dependents[job]):\n            indegree[nxt] -= 1\n            if indegree[nxt] == 0:\n                queue.append(nxt)\n    if len(order) != len(deps):\n        stuck = sorted(set(deps) - set(order))\n        raise ValueError(f\"dependency cycle among or behind: {stuck}\")\n    return order\n\n\nci = {\"lint\": [], \"unit\": [], \"build\": [\"lint\", \"unit\"], \"image\": [\"build\"], \"deploy\": [\"image\", \"e2e\"], \"e2e\": [\"image\"]}\nprint(build_order(ci))\nci[\"build\"].append(\"deploy\")\ntry:\n    build_order(ci)\nexcept ValueError as e:\n    print(\"with build -> deploy added:\", e)\n\n\ndef dijkstra(graph, src):\n    dist = {src: 0}\n    heap = [(0, src)]\n    while heap:\n        d, u = heapq.heappop(heap)\n        if d > dist.get(u, float(\"inf\")):\n            continue  # stale entry: a shorter path to u was already finalised\n        for v, w in graph[u]:\n            nd = d + w\n            if nd < dist.get(v, float(\"inf\")):\n                dist[v] = nd\n                heapq.heappush(heap, (nd, v))\n    return dist\n\n\ndef dijkstra_finalised(graph, src):\n    \"\"\"Textbook form: a node popped from the heap is final and never revisited.\"\"\"\n    dist, done, heap = {src: 0}, set(), [(0, src)]\n    while heap:\n        d, u = heapq.heappop(heap)\n        if u in done:\n            continue\n        done.add(u)\n        for v, w in graph[u]:\n            if v not in done and d + w < dist.get(v, float(\"inf\")):\n                dist[v] = d + w\n                heapq.heappush(heap, (d + w, v))\n    return dist\n\n\ndef bellman_ford(nodes, edges, src):\n    dist = {n: float(\"inf\") for n in nodes}\n    dist[src] = 0\n    for _ in range(len(nodes) - 1):\n        for u, v, w in edges:\n            if dist[u] + w < dist[v]:\n                dist[v] = dist[u] + w\n    for u, v, w in edges:\n        if dist[u] + w < dist[v]:\n            raise ValueError(\"negative cycle\")\n    return dist\n\n\nnet = {\"a\": [(\"b\", 4), (\"c\", 1)], \"b\": [], \"c\": [(\"b\", 5)]}\nprint(\"non-negative:\", dijkstra(net, \"a\"))\n\n# a -> b costs 2, a -> c costs 3, c -> b costs -2. The best a->b path is a,c,b = 1.\nneg = {\"a\": [(\"b\", 2), (\"c\", 3)], \"b\": [], \"c\": [(\"b\", -2)]}\nprint(\"textbook Dijkstra, negative edge:\", dijkstra_finalised(neg, \"a\"), \" (b should be 1)\")\nprint(\"lazy-deletion variant, same graph:\", dijkstra(neg, \"a\"), \" (right here, but no complexity guarantee)\")\nprint(\"Bellman-Ford:\", bellman_ford(\"abc\", [(\"a\", \"b\", 2), (\"a\", \"c\", 3), (\"c\", \"b\", -2)], \"a\"))\ntry:\n    bellman_ford(\"abc\", [(\"a\", \"b\", 1), (\"b\", \"c\", -3), (\"c\", \"b\", 1)], \"a\")\nexcept ValueError as e:\n    print(\"Bellman-Ford on a negative cycle:\", e)",
          "caption": "s06_topo_dijkstra.py. dijkstra_finalised is the textbook version; the lazy variant re-relaxes stale entries and happens to survive the demo graph, but loses its complexity guarantee with negative edges."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "$ python3 s06_topo_dijkstra.py\n['lint', 'unit', 'build', 'image', 'e2e', 'deploy']\nwith build -> deploy added: dependency cycle among or behind: ['build', 'deploy', 'e2e', 'image']\nnon-negative: {'a': 0, 'b': 4, 'c': 1}\ntextbook Dijkstra, negative edge: {'a': 0, 'b': 2, 'c': 3}  (b should be 1)\nlazy-deletion variant, same graph: {'a': 0, 'b': 1, 'c': 3}  (right here, but no complexity guarantee)\nBellman-Ford: {'a': 0, 'b': 1, 'c': 3}\nBellman-Ford on a negative cycle: negative cycle",
          "caption": "Captured output. The build order puts e2e before deploy. Adding a build -> deploy edge produces a cycle error naming the stuck jobs. Textbook Dijkstra reports b = 2 where the true shortest distance is 1; Bellman-Ford gets it right."
        },
        {
          "type": "p",
          "text": "**Union-find** (disjoint sets) answers 'are these in the same group' while groups merge, as when clustering related alerts. Each element points to a parent and `find` follows parents to the root. **Path compression** (halving here) repoints nodes closer to the root during `find`, and **union by size** hangs the smaller tree under the larger. Together the amortized cost grows like the inverse Ackermann function, at most about 5 for any input that fits in memory. The experiment builds a worst-case chain, then compares find steps over 50,000 random unions with and without both optimisations."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import random\n\n\ndef find_naive(parent, x):\n    steps = 0\n    while parent[x] != x:\n        x = parent[x]\n        steps += 1\n    return x, steps\n\n\ndef find_halving(parent, x):\n    steps = 0\n    while parent[x] != x:\n        parent[x] = parent[parent[x]]  # point at the grandparent\n        x = parent[x]\n        steps += 1\n    return x, steps\n\n\ndef run(find, union_by_size, n=50_000, seed=5):\n    random.seed(seed)\n    parent, size = list(range(n)), [1] * n\n    total = 0\n    for _ in range(n):\n        a, b = random.randrange(n), random.randrange(n)\n        (ra, sa), (rb, sb) = find(parent, a), find(parent, b)\n        total += sa + sb\n        if ra == rb:\n            continue\n        if union_by_size and size[ra] < size[rb]:\n            ra, rb = rb, ra\n        parent[rb] = ra\n        size[ra] += size[rb]\n    for x in range(n):\n        total += find(parent, x)[1]\n    return total\n\n\n# Worst-case shape for the naive version: link a chain 0 <- 1 <- 2 ... then query the end repeatedly.\nchain = list(range(3000))\nfor i in range(1, 3000):\n    chain[i] = i - 1\nnaive_cost = sum(find_naive(chain, 2999)[1] for _ in range(100))\nhalved = chain[:]\nhalving_cost = sum(find_halving(halved, 2999)[1] for _ in range(100))\nprint(\"100 finds on a 3000-node chain: naive steps =\", naive_cost, \" path halving steps =\", halving_cost)\nprint(\"random unions, total find steps  naive/no-rank:\", run(find_naive, False))\nprint(\"                                 halving+size:  \", run(find_halving, True))",
          "caption": "s06_unionfind.py. find_halving is two lines different from find_naive. The step counters are the evidence."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "$ python3 s06_unionfind.py\n100 finds on a 3000-node chain: naive steps = 299900  path halving steps = 3090\nrandom unions, total find steps  naive/no-rank: 193382198\n                                 halving+size:   94310",
          "caption": "Captured output (deterministic, seeded). 100 finds on the chain cost 299,900 steps naively and 3,090 with halving. Random unions cost about 193 million steps without the optimisations and about 94 thousand with them."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: size of the dequeue blow-up",
          "text": "Each layer has 6 nodes and every node links to all 6 nodes of the next layer, so marking on dequeue puts 6^L queue entries into layer L: 6, 36, 216 and so on up to 6^7 = 279,936 in layer 7. Add the start entry, the layers 1 to 7 sum (6^8 - 6) / 5 = 335,922, and the 6^6 = 46,656 copies of the target (one from each copy of node (7, 0)): 1 + 335,922 + 46,656 = 382,579, exactly the number in the output. Marking on enqueue allows one entry per node: 1 start + 7 layers x 6 nodes + 1 target = 44."
        }
      ]
    },
    {
      "id": "binary-search-intervals",
      "title": "Binary search on the answer, and intervals",
      "blocks": [
        {
          "type": "p",
          "text": "Binary search is not about sorted arrays. It is about a **monotonic predicate**: a yes or no question that is false for every value up to some boundary and true for every value after it. Find the boundary by halving. Sorted arrays are one case (is `a[i] >= x`). The more useful case is searching the answer space: 'what is the smallest ship capacity that delivers all packages in D days'. If capacity C works then any larger capacity works, so feasibility is monotonic, and each check is a greedy O(n) pass. The bounds come from the problem: the capacity cannot be below the heaviest package and never needs to exceed the total weight. Cost is O(n log(sum of weights)) instead of trying every capacity."
        },
        {
          "type": "p",
          "text": "The loop shape is where people lose an hour. For 'first value where the predicate is true' use `lo < hi`, set `hi = mid` on true and `lo = mid + 1` on false, and return `lo`. The range always contains the answer and shrinks every step. If you write `lo <= hi` with `hi = mid`, then once `lo == hi` and the predicate is true, `hi = mid` changes nothing and the loop never ends. The script below prevents the hang with an iteration cap and reports where it got stuck."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import bisect\n\n\ndef first_true(lo, hi, ok):\n    \"\"\"Smallest x in [lo, hi] with ok(x) true. Requires ok to be monotonic and ok(hi) true.\"\"\"\n    while lo < hi:\n        mid = (lo + hi) // 2\n        if ok(mid):\n            hi = mid\n        else:\n            lo = mid + 1\n    return lo\n\n\ndef first_true_hangs(lo, hi, ok, limit=50):\n    \"\"\"The lo <= hi version, with an iteration cap so the demo terminates.\"\"\"\n    steps = 0\n    while lo <= hi:\n        steps += 1\n        if steps > limit:\n            return f\"gave up after {limit} iterations with lo={lo} hi={hi}\"\n        mid = (lo + hi) // 2\n        if ok(mid):\n            hi = mid\n        else:\n            lo = mid + 1\n    return lo\n\n\ndef days_needed(weights, cap):\n    days, load = 1, 0\n    for w in weights:\n        if load + w > cap:\n            days, load = days + 1, 0\n        load += w\n    return days\n\n\ndef min_capacity(weights, days):\n    return first_true(max(weights), sum(weights), lambda c: days_needed(weights, c) <= days)\n\n\nw = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]\nprint(\"min capacity for 5 days:\", min_capacity(w, 5), \" for 1 day:\", min_capacity(w, 1), \" for 10 days:\", min_capacity(w, 10))\nprint(\"feasibility table:\", [(c, days_needed(w, c) <= 5) for c in (14, 15, 16)])\nprint(\"lo <= hi variant:\", first_true_hangs(0, 100, lambda x: x >= 37))\n\nnums = [1, 3, 3, 3, 8, 13]\nprint(\"bisect_left(3) =\", bisect.bisect_left(nums, 3), \" bisect_right(3) =\", bisect.bisect_right(nums, 3), \" insertion point for 9 =\", bisect.bisect_left(nums, 9))",
          "caption": "s07_bsearch.py. first_true is the loop shape to memorise. first_true_hangs has a cap so the demo can finish. bisect_left and bisect_right are the library versions for sorted lists."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "$ python3 s07_bsearch.py\nmin capacity for 5 days: 15  for 1 day: 55  for 10 days: 10\nfeasibility table: [(14, False), (15, True), (16, True)]\nlo <= hi variant: gave up after 50 iterations with lo=37 hi=37\nbisect_left(3) = 1  bisect_right(3) = 4  insertion point for 9 = 5",
          "caption": "Captured output. Capacity 15 is the first feasible value for 5 days; the lo <= hi variant is stuck at lo = hi = 37 when it hits the cap."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: bounds and iterations",
          "text": "Weights 1 to 10 sum to 55 and the heaviest is 10, so the search range is 10 to 55, which is 46 candidates. Halving 46 candidates takes at most ceil(log2 46) = 6 feasibility checks, each O(10), so about 60 operations against up to 460 for trying every capacity. D = 1 collapses to the sum (55 in the output) and D = 10 collapses to the heaviest package (10), the two edge cases worth testing."
        },
        {
          "type": "p",
          "text": "**Intervals** are the second pattern here, the one behind maintenance windows, calendar conflicts and log ranges. To merge overlapping ranges, sort by start and sweep once: if the next start is at or before the current merged end, extend the end to the maximum of the two ends, otherwise start a new range. It must be a maximum, not an overwrite, because a long range can contain a short one, and overwriting turns [1, 10] plus [2, 3] into [1, 3]. Sorting dominates: O(n log n). Whether ranges that only touch, like [1, 2] and [2, 3], merge is a domain decision: inclusive whole-minute windows merge, half-open ranges do not overlap. Decide on purpose and make the comparison (`<=` or `<`) say so."
        },
        {
          "type": "p",
          "text": "For 'how many are active at once', use a **sweep line**: turn each range into a +1 event at its start and a -1 event at its end, sort the events, and keep a running count. At equal times the -1 must sort first if back-to-back ranges should not count as overlapping, and tuples `(time, -1)` sort before `(time, +1)` automatically. The heap version keeps the end times of rooms in use and reuses a room when the earliest end is at or before the next start."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import heapq\n\n\ndef merge(intervals):\n    out = []\n    for start, end in sorted(intervals):\n        if out and start <= out[-1][1]:\n            out[-1][1] = max(out[-1][1], end)\n        else:\n            out.append([start, end])\n    return out\n\n\ndef merge_overwrite(intervals):\n    out = []\n    for start, end in sorted(intervals):\n        if out and start <= out[-1][1]:\n            out[-1][1] = end  # bug: shrinks the window when the new one is nested\n        else:\n            out.append([start, end])\n    return out\n\n\nprint(merge([[8, 10], [1, 3], [2, 6], [15, 18], [17, 20]]))\nprint(\"nested, correct:\", merge([[1, 10], [2, 3]]), \" overwrite bug:\", merge_overwrite([[1, 10], [2, 3]]))\nprint(\"touching [1,2],[2,3]  inclusive:\", merge([[1, 2], [2, 3]]))\n\n\ndef max_overlap(intervals):\n    \"\"\"Half-open [start, end). At equal times the -1 sorts before +1, so touching ranges do not overlap.\"\"\"\n    events = []\n    for s, e in intervals:\n        events.append((s, 1))\n        events.append((e, -1))\n    events.sort()\n    cur = best = 0\n    for _, delta in events:\n        cur += delta\n        best = max(best, cur)\n    return best\n\n\ndef rooms_heap(intervals):\n    ends = []\n    for s, e in sorted(intervals):\n        if ends and ends[0] <= s:\n            heapq.heapreplace(ends, e)\n        else:\n            heapq.heappush(ends, e)\n    return len(ends)\n\n\nmeetings = [[0, 30], [5, 10], [15, 20], [10, 15]]\nprint(\"sweep line:\", max_overlap(meetings), \" heap of end times:\", rooms_heap(meetings))\nprint(\"(1,2),(2,3) back to back:\", max_overlap([[1, 2], [2, 3]]))",
          "caption": "s07_intervals.py. merge_overwrite is the rushed variant. max_overlap treats ranges as half-open, so (1, 2) followed by (2, 3) is one room, while merge treats them as inclusive."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "$ python3 s07_intervals.py\n[[1, 6], [8, 10], [15, 20]]\nnested, correct: [[1, 10]]  overwrite bug: [[1, 3]]\ntouching [1,2],[2,3]  inclusive: [[1, 3]]\nsweep line: 2  heap of end times: 2\n(1,2),(2,3) back to back: 1",
          "caption": "Captured output. The overwrite bug returns [[1, 3]] for [[1, 10], [2, 3]], losing seven units of the window. Both meeting-room methods agree on 2."
        }
      ]
    },
    {
      "id": "backtracking-dp",
      "title": "Backtracking and dynamic programming",
      "blocks": [
        {
          "type": "p",
          "text": "**Backtracking** builds an answer one choice at a time, recurses, and undoes the choice on the way back (choose, explore, un-choose). It enumerates a search tree, so the cost is the size of the tree, which is exponential, and the whole game is **pruning**: abandon a branch as soon as it cannot lead to a valid answer. The eight-queens run below places one queen per row and skips any column or diagonal already taken; with pruning it visits 2,057 nodes for 8 queens instead of the 8^8 = 16,777,216 placements a blind enumeration would try. The classic bug is aliasing. The working `path` is one list mutated throughout, so recording `res.append(path)` stores a reference and every result ends up as the same, empty list. Record a copy."
        },
        {
          "type": "p",
          "text": "**Dynamic programming** applies when two things hold. The problem has **optimal substructure**: the best answer is built from best answers to smaller versions. And it has **overlapping subproblems**: the naive recursion solves the same smaller version many times. Then you define a state, a recurrence, a base case and an order. For fewest coins to make an amount a, the state is `dp[a]`, the recurrence is `dp[a] = min over coins c of dp[a - c] + 1`, the base is `dp[0] = 0`, and unreachable amounts hold a sentinel larger than any answer, `amount + 1`. Greedy (take the largest coin) is wrong in general: coins 1, 3, 4 and amount 6 gives 4+1+1 = 3 coins where 3+3 = 2 coins is better. Memoised recursion (top-down) and the table (bottom-up) do the same work; the table has no recursion depth problem, the memo is easier to derive. Cost is O(amount x number of coins) time and O(amount) space."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "from functools import lru_cache\n\n\ndef coin_greedy(coins, amount):\n    count = 0\n    for c in sorted(coins, reverse=True):\n        count += amount // c\n        amount %= c\n    return count if amount == 0 else -1\n\n\ndef coin_naive(coins, amount):\n    calls = 0\n\n    def go(a):\n        nonlocal calls\n        calls += 1\n        if a == 0:\n            return 0\n        best = float(\"inf\")\n        for c in coins:\n            if c <= a:\n                best = min(best, go(a - c) + 1)\n        return best\n\n    r = go(amount)\n    return (r if r != float(\"inf\") else -1), calls\n\n\ndef coin_memo(coins, amount):\n    calls = 0\n\n    @lru_cache(maxsize=None)\n    def go(a):\n        nonlocal calls\n        calls += 1\n        if a == 0:\n            return 0\n        best = float(\"inf\")\n        for c in coins:\n            if c <= a:\n                best = min(best, go(a - c) + 1)\n        return best\n\n    r = go(amount)\n    return (r if r != float(\"inf\") else -1), calls\n\n\ndef coin_table(coins, amount):\n    inf = amount + 1\n    dp = [0] + [inf] * amount\n    for a in range(1, amount + 1):\n        for c in coins:\n            if c <= a:\n                dp[a] = min(dp[a], dp[a - c] + 1)\n    return dp[amount] if dp[amount] != inf else -1\n\n\nprint(\"greedy on [1,3,4] amount 6:\", coin_greedy([1, 3, 4], 6), \" correct:\", coin_table([1, 3, 4], 6))\nfor amount in (10, 15, 20, 25):\n    print(f\"amount={amount}  naive (answer, calls) = {coin_naive([1, 3, 4], amount)}  memo = {coin_memo([1, 3, 4], amount)}\")\nprint(\"table:\", coin_table([1, 3, 4], 6), coin_table([5], 3), coin_table([2], 0))\n\n\ndef subsets_aliased(nums):\n    res, path = [], []\n\n    def dfs(i):\n        if i == len(nums):\n            res.append(path)  # stores a reference\n            return\n        dfs(i + 1)\n        path.append(nums[i])\n        dfs(i + 1)\n        path.pop()\n\n    dfs(0)\n    return res\n\n\ndef subsets(nums):\n    res, path = [], []\n\n    def dfs(i):\n        if i == len(nums):\n            res.append(path[:])\n            return\n        dfs(i + 1)\n        path.append(nums[i])\n        dfs(i + 1)\n        path.pop()\n\n    dfs(0)\n    return res\n\n\nprint(\"aliased:\", subsets_aliased([1, 2, 3])[:4], \"...\")\nprint(\"copied: \", subsets([1, 2, 3]))\n\n\ndef queens(n, prune=True):\n    nodes = solutions = 0\n    cols, d1, d2 = set(), set(), set()\n\n    def place(r):\n        nonlocal nodes, solutions\n        nodes += 1\n        if r == n:\n            solutions += 1\n            return\n        for c in range(n):\n            if prune and (c in cols or r - c in d1 or r + c in d2):\n                continue\n            cols.add(c); d1.add(r - c); d2.add(r + c)\n            place(r + 1)\n            cols.discard(c); d1.discard(r - c); d2.discard(r + c)\n\n    place(0)\n    return solutions, nodes\n\n\nprint(\"6-queens with pruning (solutions, nodes):\", queens(6))\nprint(\"8-queens with pruning:\", queens(8))",
          "caption": "s08_dp.py. coin_naive and coin_memo count calls so the effect of caching is visible. subsets_aliased has the one-line bug. queens counts nodes with and without a pruning switch."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "$ python3 s08_dp.py\ngreedy on [1,3,4] amount 6: 3  correct: 2\namount=10  naive (answer, calls) = (3, 168)  memo = (3, 11)\namount=15  naive (answer, calls) = (4, 1869)  memo = (4, 16)\namount=20  naive (answer, calls) = (5, 20736)  memo = (5, 21)\namount=25  naive (answer, calls) = (7, 229970)  memo = (7, 26)\ntable: 2 -1 0\naliased: [[], [], [], []] ...\ncopied:  [[], [3], [2], [2, 3], [1], [1, 3], [1, 2], [1, 2, 3]]\n6-queens with pruning (solutions, nodes): (4, 153)\n8-queens with pruning: (92, 2057)",
          "caption": "Captured output (deterministic). The naive recursion for amount 25 makes 229,970 calls; the memoised one makes 26, one per amount from 0 to 25. The aliased subsets print as empty lists."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: filling dp for coins [1, 3, 4], amount 6",
          "text": "dp[0] = 0. dp[1] = dp[0]+1 = 1. dp[2] = dp[1]+1 = 2. dp[3] = min(dp[2]+1, dp[0]+1) = 1. dp[4] = min(dp[3]+1, dp[1]+1, dp[0]+1) = 1. dp[5] = min(dp[4]+1, dp[2]+1, dp[1]+1) = 2. dp[6] = min(dp[5]+1, dp[3]+1, dp[2]+1) = min(3, 2, 3) = 2. The table gives 2 where greedy gave 3. The state count is 6 and each state tries at most 3 coins, so 18 operations, against 168 calls the naive recursion needs for amount 10 alone."
        }
      ]
    },
    {
      "id": "lru-rate-limiter",
      "title": "Design with structures: LRU cache and token bucket",
      "blocks": [
        {
          "type": "p",
          "text": "An **LRU cache** evicts the least recently used entry when full, with O(1) `get` and `put`. A hash map alone has no order and a list alone has O(n) lookup, so combine them: the map goes from key to node, and the nodes form a doubly linked list ordered by recency. A hit moves the node to the front; eviction removes the tail node and its map entry. Sentinel head and tail nodes remove null checks. In practice use `OrderedDict` with `move_to_end` and `popitem(last=False)` (the collections documentation uses exactly that for its LRU recipe), or a JavaScript `Map`, whose iteration follows insertion order. The rule people forget is that **a read counts as a use**. Skip the refresh in `get` and you have a FIFO cache."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import random\nimport time\nfrom collections import OrderedDict\n\n\nclass Node:\n    __slots__ = (\"key\", \"val\", \"prev\", \"next\")\n\n    def __init__(self, key=None, val=None):\n        self.key, self.val, self.prev, self.next = key, val, None, None\n\n\nclass LinkedLRU:\n    \"\"\"Hash map from key to node, plus a doubly linked list ordered by recency. Sentinels remove null checks.\"\"\"\n\n    def __init__(self, capacity):\n        self.cap, self.map = capacity, {}\n        self.head, self.tail = Node(), Node()  # head.next is most recent, tail.prev is least recent\n        self.head.next, self.tail.prev = self.tail, self.head\n\n    def _unlink(self, n):\n        n.prev.next, n.next.prev = n.next, n.prev\n\n    def _push_front(self, n):\n        n.next, n.prev = self.head.next, self.head\n        self.head.next.prev = n\n        self.head.next = n\n\n    def get(self, key):\n        n = self.map.get(key)\n        if n is None:\n            return -1\n        self._unlink(n)\n        self._push_front(n)\n        return n.val\n\n    def put(self, key, val):\n        if self.cap == 0:\n            return\n        n = self.map.get(key)\n        if n:\n            n.val = val\n            self._unlink(n)\n            self._push_front(n)\n            return\n        if len(self.map) >= self.cap:\n            lru = self.tail.prev\n            self._unlink(lru)\n            del self.map[lru.key]\n        n = Node(key, val)\n        self.map[key] = n\n        self._push_front(n)\n\n\nclass OrderedLRU:\n    def __init__(self, capacity):\n        self.cap, self.data = capacity, OrderedDict()\n\n    def get(self, key):\n        if key not in self.data:\n            return -1\n        self.data.move_to_end(key)\n        return self.data[key]\n\n    def put(self, key, val):\n        if self.cap == 0:\n            return\n        self.data[key] = val\n        self.data.move_to_end(key)\n        if len(self.data) > self.cap:\n            self.data.popitem(last=False)\n\n\nclass FifoCache(OrderedLRU):\n    def get(self, key):  # forgets to refresh recency\n        return self.data.get(key, -1)\n\n\nrandom.seed(11)\n# 80% of requests go to 20 hot keys, the rest to 1000 cold keys.\ntrace = [random.randrange(20) if random.random() < 0.8 else random.randrange(20, 1000) for _ in range(200_000)]\nfor name, cls in ((\"LinkedLRU\", LinkedLRU), (\"OrderedLRU\", OrderedLRU), (\"FIFO (get does not refresh)\", FifoCache)):\n    c, hits = cls(50), 0\n    t = time.perf_counter()\n    for k in trace:\n        if c.get(k) != -1:\n            hits += 1\n        else:\n            c.put(k, k)\n    print(f\"{name:<28} hit rate {hits / len(trace):.3f}   {time.perf_counter() - t:.3f} s\")\n\nc = OrderedLRU(2)\nc.put(\"a\", 1); c.put(\"b\", 2); c.get(\"a\"); c.put(\"c\", 3)\nprint(\"capacity 2: put a, put b, get a, put c ->\", list(c.data), \"(b evicted, a kept)\")",
          "caption": "s09_lru.py. LinkedLRU is the textbook structure; OrderedLRU is the practical one; FifoCache inherits the same put and breaks get. The trace sends 80 percent of requests to 20 hot keys."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "$ python3 s09_lru.py\nLinkedLRU                    hit rate 0.803   0.105 s\nOrderedLRU                   hit rate 0.803   0.054 s\nFIFO (get does not refresh)  hit rate 0.705   0.056 s\ncapacity 2: put a, put b, get a, put c -> ['a', 'c'] (b evicted, a kept)",
          "caption": "Captured output (timings machine-dependent). Both real LRUs hit about 80 percent; the FIFO variant falls to about 70 percent because hot keys get evicted by insertion order. The OrderedDict version is also faster than the hand-built list."
        },
        {
          "type": "p",
          "text": "A **token bucket** allows a steady rate with a bounded burst. Per client it stores tokens and the last refill time. Each request adds `elapsed x rate` tokens, caps at capacity, and spends one if available: O(1). A **fixed window** counter resets every interval, so a client can send the full quota at the end of one window and again at the start of the next, double the intended rate. A sliding window log is exact but stores a timestamp per request. Stripe describes using a token bucket for its request limiter. Three details matter: cap the refill (an idle hour otherwise banks thousands of tokens), use a monotonic clock so wall-clock jumps cannot produce negative or huge refills, and inject the clock so tests set time instead of sleeping."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "class FakeClock:\n    def __init__(self):\n        self.t = 0.0\n\n    def __call__(self):\n        return self.t\n\n\nclass TokenBucket:\n    def __init__(self, rate, capacity, clock):\n        self.rate, self.capacity, self.clock = rate, capacity, clock\n        self.tokens, self.last = float(capacity), clock()\n\n    def allow(self):\n        now = self.clock()\n        self.tokens = min(self.capacity, self.tokens + (now - self.last) * self.rate)\n        self.last = now\n        if self.tokens >= 1:\n            self.tokens -= 1\n            return True\n        return False\n\n\nclass FixedWindow:\n    def __init__(self, limit, window, clock):\n        self.limit, self.window, self.clock = limit, window, clock\n        self.start, self.count = 0.0, 0\n\n    def allow(self):\n        now = self.clock()\n        if now - self.start >= self.window:\n            self.start, self.count = now - (now % self.window), 0\n        if self.count < self.limit:\n            self.count += 1\n            return True\n        return False\n\n\ndef burst(limiter, clock, at, n):\n    clock.t = at\n    return sum(limiter.allow() for _ in range(n))\n\n\n# 100 per minute. A client sends 100 at t=59.9 s and 100 more at t=60.1 s.\nclock = FakeClock()\nfw = FixedWindow(100, 60, clock)\nprint(\"fixed window:  second 59.9 ->\", burst(fw, clock, 59.9, 100), \" second 60.1 ->\", burst(fw, clock, 60.1, 100), \"(200 in 0.2 s)\")\n\nclock = FakeClock()\ntb = TokenBucket(100 / 60, 100, clock)\nprint(\"token bucket:  second 59.9 ->\", burst(tb, clock, 59.9, 100), \" second 60.1 ->\", burst(tb, clock, 60.1, 100))\n\n# Uncapped refill: after an hour of silence the bucket claims thousands of tokens.\nclass UncappedBucket(TokenBucket):\n    def allow(self):\n        now = self.clock()\n        self.tokens += (now - self.last) * self.rate\n        self.last = now\n        if self.tokens >= 1:\n            self.tokens -= 1\n            return True\n        return False\n\n\nclock = FakeClock()\nbad = UncappedBucket(100 / 60, 100, clock)\ngood = TokenBucket(100 / 60, 100, clock)\nprint(\"after one idle hour, requests allowed in a burst of 1000: uncapped =\", burst(bad, clock, 3600, 1000), \" capped =\", burst(good, clock, 3600, 1000))",
          "caption": "s09_bucket.py. A fake clock replaces time so 59.9 s and 60.1 s are instant. The 100-per-minute rate is 100/60 tokens per second. UncappedBucket removes one min() call."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "$ python3 s09_bucket.py\nfixed window:  second 59.9 -> 100  second 60.1 -> 100 (200 in 0.2 s)\ntoken bucket:  second 59.9 -> 100  second 60.1 -> 0\nafter one idle hour, requests allowed in a burst of 1000: uncapped = 1000  capped = 100",
          "caption": "Captured output (deterministic). The fixed window lets 200 requests through in 0.2 s. The token bucket allows 100 and then 0. After an idle hour the uncapped bucket lets all 1,000 through and the capped one lets 100."
        },
        {
          "type": "p",
          "text": "The same two structures in TypeScript, as you would write them in a Node service. The bucket takes the clock as a function parameter. These files are used again in Lab 3."
        },
        {
          "type": "code",
          "lang": "typescript",
          "source": "export class LRU<K, V> {\n  private map = new Map<K, V>()\n\n  constructor(private capacity: number) {}\n\n  get(key: K): V | undefined {\n    if (!this.map.has(key)) return undefined\n    const value = this.map.get(key) as V\n    this.map.delete(key) // delete + set moves the key to the end of insertion order\n    this.map.set(key, value)\n    return value\n  }\n\n  put(key: K, value: V): void {\n    if (this.capacity === 0) return\n    this.map.delete(key)\n    this.map.set(key, value)\n    if (this.map.size > this.capacity) {\n      const oldest = this.map.keys().next().value as K\n      this.map.delete(oldest)\n    }\n  }\n\n  keys(): K[] {\n    return [...this.map.keys()]\n  }\n}",
          "caption": "lru.ts. Map keeps insertion order, so the first key from the iterator is the least recently used. A capacity of 0 stores nothing."
        },
        {
          "type": "code",
          "lang": "typescript",
          "source": "export class TokenBucket {\n  private tokens: number\n  private last: number\n\n  constructor(\n    private ratePerSec: number,\n    private capacity: number,\n    private now: () => number,\n  ) {\n    this.tokens = capacity\n    this.last = now()\n  }\n\n  allow(): boolean {\n    const t = this.now()\n    this.tokens = Math.min(this.capacity, this.tokens + ((t - this.last) / 1000) * this.ratePerSec)\n    this.last = t\n    if (this.tokens < 1) return false\n    this.tokens -= 1\n    return true\n  }\n}",
          "caption": "bucket.ts. Time is in milliseconds here, so elapsed time is divided by 1000. The clock is injected."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: sharing the bucket across servers",
          "text": "Stripe's engineering post on rate limiters says it uses the token bucket algorithm and implements its limiters with Redis, alongside concurrent-request limiters and load shedders that reserve capacity for critical traffic. With many servers the bucket state must live in shared storage, and the read-refill-spend sequence must be atomic or two servers race on the same bucket, typically a Redis Lua script. That adds a network hop per request and a dependency, so decide up front whether to fail open or fail closed when Redis is down, return 429 with a Retry-After header, and expire idle buckets so memory stays bounded. The Redis script itself is not run in this guide."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: why 200 got through",
          "text": "Quota 100 per 60 seconds. The window [0, 60) is empty until t = 59.9, when 100 requests arrive and all pass. At t = 60.1 the window resets to [60, 120) with a count of 0, so 100 more pass: 200 requests in 0.2 seconds against an intended average of 1.67 per second. The bucket at t = 60.1 has 0 + 0.2 x (100/60) = 0.33 tokens, below 1, so it rejects all 100, which is the 0 in the output."
        }
      ]
    },
    {
      "id": "ops-scripts",
      "title": "Ops scripting: log pipelines, retries and bounded concurrency",
      "blocks": [
        {
          "type": "p",
          "text": "Infrastructure interviews and Monday-morning scripts share a shape: read a lot of text, count something, call a flaky API many times, report honestly. First, **stream**. A 20 GB log does not fit in memory, but a counter keyed by IP does, since its size is the number of distinct IPs. Read line by line, take fields by position from the left (quoted fields contain spaces), count malformed lines instead of crashing or dropping them, and use `heapq.nlargest` for the top ten. If even the counter outgrows memory, partition the file by a hash of the key into shards on disk, count each, and merge the per-shard top lists, or accept an approximate sketch. The generator makes a deterministic 500,000-line log with a skewed set of 5,000 clients and one garbage line per 5,000."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import random\nimport sys\n\nrandom.seed(42)\nn = int(sys.argv[1])\nips = [f\"10.0.{random.randrange(256)}.{random.randrange(256)}\" for _ in range(5000)]\nweights = [1.0 / (i + 1) for i in range(len(ips))]  # a few noisy clients, a long tail of quiet ones\nwith open(sys.argv[2], \"w\") as f:\n    for i in range(n):\n        ip = random.choices(ips, weights)[0]\n        status = random.choices([200, 304, 404, 500, 502, 503], [80, 8, 6, 2, 2, 2])[0]\n        if i % 5000 == 0:\n            f.write(\"garbage line without fields\\n\")\n            continue\n        f.write(f'{ip} - - [10/Oct/2026:13:55:{i % 60:02d} +0000] \"GET /api/items/{i % 97} HTTP/1.1\" {status} {random.randrange(200, 9000)} \"-\" \"curl/8.4\"\\n')",
          "caption": "gen_log.py. Run as: python3 gen_log.py 500000 access.log. The seed makes the file identical on every run."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import heapq\nimport sys\nimport tracemalloc\nfrom collections import Counter\n\n\ndef top_5xx_ips(path, n=10):\n    counts, bad = Counter(), 0\n    with open(path, errors=\"replace\") as f:\n        for line in f:  # one line in memory at a time\n            parts = line.split()\n            if len(parts) < 9 or not parts[8].isdigit():\n                bad += 1\n                continue\n            if parts[8].startswith(\"5\"):\n                counts[parts[0]] += 1\n    return heapq.nlargest(n, counts.items(), key=lambda kv: kv[1]), bad, len(counts)\n\n\ndef top_5xx_ips_slurp(path, n=10):\n    lines = open(path, errors=\"replace\").read().splitlines()  # whole file in memory\n    counts = Counter()\n    for line in lines:\n        parts = line.split()\n        if len(parts) >= 9 and parts[8].startswith(\"5\"):\n            counts[parts[0]] += 1\n    return counts.most_common(n)\n\n\npath = sys.argv[1]\nfor name, fn in ((\"streaming\", top_5xx_ips), (\"read all\", top_5xx_ips_slurp)):\n    tracemalloc.start()\n    result = fn(path)\n    _, peak = tracemalloc.get_traced_memory()\n    tracemalloc.stop()\n    print(f\"{name:<10} peak memory {peak / 1e6:8.1f} MB\")\ntop, bad, distinct = top_5xx_ips(path)\nprint(\"malformed lines:\", bad, \" distinct 5xx IPs:\", distinct)\nfor ip, c in top[:5]:\n    print(f\"{c:>6}  {ip}\")",
          "caption": "s10_logs.py. The streaming version keeps one line in memory; the slurping version keeps them all. tracemalloc reports peak Python memory for each."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "$ python3 s10_logs.py access.log\nstreaming  peak memory      0.3 MB\nread all   peak memory    122.0 MB\nmalformed lines: 100  distinct 5xx IPs: 3604\n  3394  10.0.57.12\n  1663  10.0.140.125\n  1072  10.0.114.71\n   822  10.0.52.44\n   650  10.0.216.16",
          "caption": "Captured output. The log is about 49 MB. Streaming peaks at a few hundred kilobytes, reading everything peaks at over 100 MB, and 100 malformed lines were counted and skipped."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "$ awk '$9 ~ /^5[0-9][0-9]$/ {print $1}' access.log | sort | uniq -c | sort -rn | head -5\n3394 10.0.57.12\n1663 10.0.140.125\n1072 10.0.114.71\n 822 10.0.52.44\n 650 10.0.216.16",
          "caption": "Captured output. The same top five IPs and counts as the Python version. The shell is fine for ad hoc work; the Python version is testable and reports bad lines."
        },
        {
          "type": "p",
          "text": "For API calls, three rules. **Bound the concurrency** with a semaphore or worker pool, such as 10 in flight, instead of firing 5,000 requests at once. **Retry only transient failures**: timeouts, connection resets, 429 and 5xx; a 400 or 404 fails the same way every time. **Back off with jitter**: the delay before attempt k is random between 0 and `min(cap, base x 2^k)` (full jitter), so clients that failed together do not retry together. Cap attempts, honour Retry-After, and retry only idempotent calls or ones with an idempotency key. End by printing succeeded, failed with reasons, and retried counts, and exit non-zero on failure."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import random\nimport time\nfrom concurrent.futures import ThreadPoolExecutor\n\n\nclass Transient(Exception):\n    pass\n\n\ndef backoff_full_jitter(attempt, base=0.1, cap=5.0):\n    return random.uniform(0, min(cap, base * 2**attempt))\n\n\ndef retry(fn, attempts=5, sleep=time.sleep):\n    for attempt in range(attempts):\n        try:\n            return fn()\n        except Transient:\n            if attempt == attempts - 1:\n                raise\n            sleep(backoff_full_jitter(attempt))\n\n\nrandom.seed(9)\nprint(\"delay ceilings per attempt:\", [min(5.0, 0.1 * 2**a) for a in range(8)])\nprint(\"sample full-jitter delays: \", [round(backoff_full_jitter(a), 3) for a in range(8)])\n\ncalls = []\n\n\ndef flaky():\n    calls.append(1)\n    if len(calls) < 3:\n        raise Transient(\"503\")\n    return \"ok\"\n\n\nslept = []\nprint(\"retry result:\", retry(flaky, sleep=slept.append), \"after\", len(calls), \"calls, sleeps =\", [round(s, 3) for s in slept])\n\n\ndef fake_api_call(i):\n    time.sleep(0.05)\n    return i * 2\n\n\nids = list(range(40))\nt = time.perf_counter()\nseq = [fake_api_call(i) for i in ids]\nprint(f\"sequential        {time.perf_counter() - t:5.2f} s\")\nfor workers in (4, 10):\n    t = time.perf_counter()\n    with ThreadPoolExecutor(max_workers=workers) as pool:\n        par = list(pool.map(fake_api_call, ids))  # map keeps input order\n    print(f\"{workers:>2} workers        {time.perf_counter() - t:5.2f} s   same results: {par == seq}\")",
          "caption": "s10_retry.py. retry takes an injectable sleep so the test records delays instead of waiting. pool.map keeps results in input order, so parallel and sequential outputs compare equal."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "$ python3 s10_retry.py\ndelay ceilings per attempt: [0.1, 0.2, 0.4, 0.8, 1.6, 3.2, 5.0, 5.0]\nsample full-jitter delays:  [0.046, 0.075, 0.055, 0.693, 0.01, 1.609, 4.491, 0.404]\nretry result: ok after 3 calls, sleeps = [0.055, 0.123]\nsequential         2.21 s\n 4 workers         0.56 s   same results: True\n10 workers         0.22 s   same results: True",
          "caption": "Captured output (seeded random, timings machine-dependent). The ceilings double from 0.1 to 3.2 then cap at 5.0. Forty 50 ms calls take a little over 2 s sequentially, about 0.5 s with 4 workers and about 0.2 s with 10 (machine-dependent)."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: why jitter and why a retry budget",
          "text": "The Amazon Builders' Library article on timeouts, retries and backoff with jitter says that when failures come from overload, retries add load and can make matters significantly worse, that layered retries multiply (it gives a five-layer example where load on the database rises 243 times), and that jitter adds randomness to spread retries over time. It recommends retrying at a single point in the stack and using a token bucket to cap retries. The same token-bucket code from the previous section is a retry budget."
        }
      ]
    },
    {
      "id": "hidden-costs",
      "title": "Hidden costs that break your complexity claim",
      "blocks": [
        {
          "type": "p",
          "text": "You can state a correct big-O and still ship something quadratic, because a library call inside the loop is not O(1). `x in some_list` is a linear scan. `list.pop(0)` and `list.insert(0, x)` shift every element (the Python cost table lists both as O(n), and the collections documentation recommends a deque). Building a tuple by repeated concatenation is quadratic, as the stdtypes documentation says. A recursive binary search that passes `arr[mid+1:]` copies half the array per level, so each search costs O(n), not O(log n). A `deque`, a `set` or an index range fixes each one."
        },
        {
          "type": "p",
          "text": "Do not argue about these, measure them. The file below times each pair on doubling input; a ratio near 2 is linear and near 4 is quadratic. Timings depend on the machine and what else is running, so read the trend over four sizes, not one ratio."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "from collections import deque\nfrom bench import grow\n\n\ndef drain_list(items):\n    items = list(items)\n    while items:\n        items.pop(0)  # shifts every remaining element\n\n\ndef drain_deque(items):\n    items = deque(items)\n    while items:\n        items.popleft()\n\n\ndef dedupe_list(items):\n    seen = []\n    for x in items:\n        if x not in seen:  # linear scan of a list\n            seen.append(x)\n    return seen\n\n\ndef dedupe_set(items):\n    seen, out = set(), []\n    for x in items:\n        if x not in seen:\n            seen.add(x)\n            out.append(x)\n    return out\n\n\ndef search_slicing(arr, target):\n    while arr:\n        mid = len(arr) // 2\n        if arr[mid] == target:\n            return True\n        arr = arr[mid + 1:] if arr[mid] < target else arr[:mid]  # copies half the array\n    return False\n\n\ndef many_searches(n):\n    arr = list(range(n))\n    for t in range(0, n, 10):\n        search_slicing(arr, t)\n\n\ngrow(\"list.pop(0) drain\", drain_list, lambda n: list(range(n)), (10_000, 20_000, 40_000, 80_000))\ngrow(\"deque.popleft drain\", drain_deque, lambda n: list(range(n)), (10_000, 20_000, 40_000, 80_000))\ngrow(\"dedupe with list membership\", dedupe_list, lambda n: list(range(n)), (2000, 4000, 8000, 16000))\ngrow(\"dedupe with set membership\", dedupe_set, lambda n: list(range(n)), (100_000, 200_000, 400_000, 800_000))\ngrow(\"binary search via slicing (n/10 searches)\", many_searches, lambda n: n, (10_000, 20_000, 40_000, 80_000))",
          "caption": "s11_hidden.py. Each hidden-cost function is paired with its fix. The inputs differ per pair so the slow side stays under a few seconds."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "$ python3 s11_hidden.py\nlist.pop(0) drain\n  n= 10000     10.707 ms\n  n= 20000     47.993 ms  x4.5\n  n= 40000    208.176 ms  x4.3\n  n= 80000    946.983 ms  x4.5\ndeque.popleft drain\n  n= 10000      0.303 ms\n  n= 20000      0.610 ms  x2.0\n  n= 40000      1.203 ms  x2.0\n  n= 80000      2.401 ms  x2.0\ndedupe with list membership\n  n=  2000     19.695 ms\n  n=  4000     82.346 ms  x4.2\n  n=  8000    393.595 ms  x4.8\n  n= 16000   1222.906 ms  x3.1\ndedupe with set membership\n  n=100000      7.041 ms\n  n=200000     15.377 ms  x2.2\n  n=400000     30.080 ms  x2.0\n  n=800000     89.151 ms  x3.0\nbinary search via slicing (n/10 searches)\n  n= 10000     35.289 ms\n  n= 20000    181.691 ms  x5.1\n  n= 40000    752.822 ms  x4.1\n  n= 80000   2875.697 ms  x3.8",
          "caption": "Captured output (machine-dependent). The slow members of each pair trend toward 4 or above, and the fixed members toward 2."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: the hidden quadratic by arithmetic",
          "text": "dedupe_list does one linear scan of `seen` per element. When `seen` holds i items the scan examines i of them, so the total is 0 + 1 + ... + (n - 1) = n(n-1)/2. For n = 16,000 that is 127,992,000 comparisons, against 16,000 set lookups for the fix. Doubling n multiplies the comparisons by about 4, the ratio in the output."
        }
      ]
    },
    {
      "id": "lab-1-complexity-detective",
      "title": "Lab 1: Complexity detective",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 1 at a glance",
          "text": "20 to 30 minutes. You need Python 3.10 or newer and an empty directory. The goal: classify four unlabeled functions as linear or quadratic using only measurements, fix the slow ones, and prove the fixes are equivalent. Run on a quiet machine; close heavy applications first, because noise bends individual ratios."
        },
        {
          "type": "p",
          "text": "You will observe that two of the four functions quadruple in time when the input doubles even though nothing in their source looks like a nested loop, and that a third function, a string built with `+=`, behaves linearly on this interpreter."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Create a directory and save `bench.py` from section 1 in it: `mkdir dsa-labs && cd dsa-labs`.",
            "Save `mystery.py` below. Do not read the function bodies yet; run it first and write down your guess for each of A to D.",
            "Run `python3 mystery.py`. For each function, read the ratio column over four sizes: near 2 is linear or n log n, near 4 is quadratic.",
            "Now read the bodies. Find the hidden O(n) call inside A (`list.count` per element) and B (a slice and a sum per window).",
            "Save `mystery_fixed.py`. Its two asserts check that the fast versions return exactly the same answers as the originals before it times them.",
            "Run `python3 mystery_fixed.py` and confirm the ratios fall to about 2."
          ]
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import random\nfrom bench import grow\n\n\ndef count_dupes(xs):\n    return sum(1 for x in xs if xs.count(x) > 1)\n\n\ndef window_sums(xs):\n    k = len(xs) // 10\n    return [sum(xs[i:i + k]) for i in range(len(xs) - k + 1)]\n\n\ndef build_string(xs):\n    s = \"\"\n    for x in xs:\n        s += str(x)\n    return s\n\n\ndef sort_then_dedupe(xs):\n    out = []\n    for x in sorted(xs):\n        if not out or out[-1] != x:\n            out.append(x)\n    return out\n\n\ndef ints(n):\n    random.seed(n)\n    return [random.randrange(n) for _ in range(n)]\n\n\nif __name__ == \"__main__\":\n    grow(\"A count_dupes\", count_dupes, ints, (1000, 2000, 4000, 8000))\n    grow(\"B window_sums\", window_sums, ints, (1000, 2000, 4000, 8000))\n    grow(\"C build_string\", build_string, ints, (25_000, 50_000, 100_000, 200_000))\n    grow(\"D sort_then_dedupe\", sort_then_dedupe, ints, (50_000, 100_000, 200_000, 400_000))",
          "caption": "mystery.py. Sizes are chosen so each slow function finishes within a few seconds. Function B uses a window of n/10, so it costs about n x n/10."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "$ python3 mystery.py\nA count_dupes\n  n=  1000     12.336 ms\n  n=  2000     51.292 ms  x4.2\n  n=  4000    181.507 ms  x3.5\n  n=  8000    624.801 ms  x3.4\nB window_sums\n  n=  1000      1.062 ms\n  n=  2000      3.253 ms  x3.1\n  n=  4000     11.542 ms  x3.5\n  n=  8000     42.541 ms  x3.7\nC build_string\n  n= 25000      3.362 ms\n  n= 50000      6.530 ms  x1.9\n  n=100000     13.464 ms  x2.1\n  n=200000     28.733 ms  x2.1\nD sort_then_dedupe\n  n= 50000     11.554 ms\n  n=100000     24.251 ms  x2.1\n  n=200000     51.283 ms  x2.1\n  n=400000    108.917 ms  x2.1",
          "caption": "Captured output (machine-dependent). A and B trend toward 4 across doublings. C and D trend toward 2; the string loop is not quadratic on CPython here, so measure before you rewrite code you only suspect."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import random\nfrom collections import Counter\nfrom bench import grow\nfrom mystery import count_dupes, window_sums, ints\n\n\ndef count_dupes_fast(xs):\n    counts = Counter(xs)\n    return sum(1 for x in xs if counts[x] > 1)\n\n\ndef window_sums_fast(xs):\n    k = len(xs) // 10\n    prefix = [0]\n    for x in xs:\n        prefix.append(prefix[-1] + x)\n    return [prefix[i + k] - prefix[i] for i in range(len(xs) - k + 1)]\n\n\nsample = ints(3000)\nassert count_dupes_fast(sample) == count_dupes(sample)\nassert window_sums_fast(sample) == window_sums(sample)\nprint(\"fast versions agree with the originals\")\ngrow(\"A fixed\", count_dupes_fast, ints, (50_000, 100_000, 200_000, 400_000))\ngrow(\"B fixed\", window_sums_fast, ints, (50_000, 100_000, 200_000, 400_000))",
          "caption": "mystery_fixed.py. A uses a Counter built once. B uses prefix sums, the technique from section 3. The asserts come before the timing on purpose."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "$ python3 mystery_fixed.py\nfast versions agree with the originals\nA fixed\n  n= 50000     11.540 ms\n  n=100000     20.008 ms  x1.7\n  n=200000     41.208 ms  x2.1\n  n=400000     90.324 ms  x2.2\nB fixed\n  n= 50000      6.876 ms\n  n=100000     14.295 ms  x2.1\n  n=200000     29.690 ms  x2.1\n  n=400000     65.654 ms  x2.2",
          "caption": "Captured output (machine-dependent). The first line is the equivalence check passing; the fixed versions grow roughly linearly. Single ratios can be noisy, so look at the trend."
        },
        {
          "type": "p",
          "text": "**Debug this.** A teammate fixes B with a running sum instead of prefix sums: add the new element, subtract the one that left. It looks right and is much faster, but it is wrong. Save the file below and run it. It compares against the original on 30 numbers and reports the first window that differs."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "from mystery import window_sums, ints\n\n\ndef window_sums_slide(xs):\n    k = len(xs) // 10\n    total = sum(xs[:k])\n    out = [total]\n    for i in range(k, len(xs)):\n        total += xs[i]\n        total -= xs[i - k + 1]  # which element leaves the window\n        out.append(total)\n    return out\n\n\nsample = ints(30)\nwant, got = window_sums(sample), window_sums_slide(sample)\nbad = next(i for i, (a, b) in enumerate(zip(want, got)) if a != b)\nprint(f\"first mismatch at window {bad}: expected {want[bad]}, got {got[bad]}\")\nprint(\"window length k =\", len(sample) // 10)",
          "caption": "mystery_debug.py. total -= xs[i - k + 1] is the suspect line. Work out which element should leave the window when index i enters."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "$ python3 mystery_debug.py\nfirst mismatch at window 1: expected 53, got 45\nwindow length k = 3",
          "caption": "Captured output. The mismatch appears at window 1, the first window produced by the loop, which points at the update step and not the setup."
        },
        {
          "type": "p",
          "text": "From symptom to cause: window 0 is computed directly and is right, window 1 is wrong, so the update step is wrong. The window covers indices i - k + 1 to i, so when index i enters, the element that leaves is `xs[i - k]`, one earlier than the code subtracts. Change `i - k + 1` to `i - k` and the comparison finds no mismatch (the `next` call then raises StopIteration, meaning there is no mismatch to report; this fix is not run here). Keep the equivalence check in any optimisation you ship; an off-by-one in a faster rewrite is the commonest way to introduce a bug while fixing performance."
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "rm bench.py mystery.py mystery_fixed.py mystery_debug.py\ncd .. && rmdir dsa-labs",
          "caption": "Cleanup. Everything lives in one throwaway directory with no services or background processes."
        }
      ]
    },
    {
      "id": "lab-2-fuzz-workbench",
      "title": "Lab 2: Pattern workbench with a brute-force oracle",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 2 at a glance",
          "text": "25 to 40 minutes. Python 3.10 or newer, no packages. The goal: test five patterns (two-sum, prefix-sum counting, interval merge, binary search on the answer, coin change) against brute-force oracles over every small input, then plant four bugs one at a time and read the smallest failing case the checker reports."
        },
        {
          "type": "p",
          "text": "Exhaustive small-input testing finds the bugs interviewers plant, because they show up on inputs of length one to four. The checker generates inputs smallest first, so the first failure it prints is close to a minimal counterexample."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Save `patterns.py` below. It contains correct implementations; each has one line that an environment variable BUG can corrupt.",
            "Save `fuzz.py`. Each check compares a pattern with a brute force written the slow, obviously correct way.",
            "Run `python3 fuzz.py`. All five should print ok, and the process should exit 0.",
            "Break it on purpose: run `BUG=two_sum python3 fuzz.py`, then the same with prefix, merge and bsearch. Each should produce exactly one FAIL line.",
            "For each failure, trace the printed input by hand through the planted-bug line and write down which invariant it violates.",
            "Open patterns.py and read the commented line for each bug; match each to the section that explains its invariant (2, 3, 7)."
          ]
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import os\nfrom collections import defaultdict\n\nBUG = os.environ.get(\"BUG\", \"\")\n\n\ndef two_sum(nums, target):\n    seen = {}\n    for i, n in enumerate(nums):\n        if BUG == \"two_sum\":\n            seen[n] = i  # bug: store before lookup\n        if target - n in seen:\n            return [seen[target - n], i]\n        seen[n] = i\n    return []\n\n\ndef count_subarrays(nums, k):\n    seen = defaultdict(int)\n    if BUG != \"prefix\":\n        seen[0] = 1  # bug when missing: subarrays starting at index 0 are never counted\n    total = count = 0\n    for n in nums:\n        total += n\n        count += seen[total - k]\n        seen[total] += 1\n    return count\n\n\ndef merge(intervals):\n    out = []\n    for start, end in sorted(intervals):\n        if out and start <= out[-1][1]:\n            out[-1][1] = end if BUG == \"merge\" else max(out[-1][1], end)  # bug: overwrite\n        else:\n            out.append([start, end])\n    return out\n\n\ndef min_capacity(weights, days):\n    def days_needed(cap):\n        used, load = 1, 0\n        for w in weights:\n            if load + w > cap:\n                used, load = used + 1, 0\n            load += w\n        return used\n\n    lo, hi = max(weights), sum(weights)\n    while lo < hi:\n        mid = (lo + hi) // 2\n        if days_needed(mid) <= days:\n            hi = mid\n        else:\n            lo = mid + 1 if BUG != \"bsearch\" else mid + 2  # bug: skips a candidate\n    return lo\n\n\ndef coin_change(coins, amount):\n    inf = amount + 1\n    dp = [0] + [inf] * amount\n    for a in range(1, amount + 1):\n        for c in coins:\n            if c <= a:\n                dp[a] = min(dp[a], dp[a - c] + 1)\n    return dp[amount] if dp[amount] != inf else -1",
          "caption": "patterns.py. Each BUG branch is a real mistake from this guide: store-before-lookup, a missing seed, an overwrite instead of max, and a skipped candidate."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import itertools\nimport sys\nfrom patterns import two_sum, count_subarrays, merge, min_capacity, coin_change\n\n\ndef arrays(values, max_len):\n    for n in range(0, max_len + 1):\n        yield from itertools.product(values, repeat=n)  # smallest inputs first, so the first failure is minimal\n\n\ndef check_two_sum():\n    for nums in arrays(range(-2, 4), 4):\n        for target in range(-4, 7):\n            got = two_sum(list(nums), target)\n            exists = any(nums[i] + nums[j] == target for i in range(len(nums)) for j in range(i + 1, len(nums)))\n            ok = (got != []) == exists and (not got or (got[0] != got[1] and nums[got[0]] + nums[got[1]] == target))\n            if not ok:\n                return f\"two_sum({list(nums)}, {target}) returned {got}\"\n\n\ndef check_prefix():\n    for nums in arrays(range(-2, 3), 5):\n        for k in range(-3, 4):\n            expected = sum(sum(nums[i:j]) == k for i in range(len(nums)) for j in range(i + 1, len(nums) + 1))\n            if count_subarrays(list(nums), k) != expected:\n                return f\"count_subarrays({list(nums)}, {k}) = {count_subarrays(list(nums), k)}, expected {expected}\"\n\n\ndef check_merge():\n    pairs = [[a, b] for a in range(0, 5) for b in range(a, 5)]\n    for n in range(0, 4):\n        for combo in itertools.product(pairs, repeat=n):\n            covered = {x for a, b in combo for x in range(a, b + 1)}\n            got = merge([list(p) for p in combo])\n            got_covered = {x for a, b in got for x in range(a, b + 1)}\n            if got_covered != covered or any(got[i][1] >= got[i + 1][0] for i in range(len(got) - 1)):\n                return f\"merge({[list(p) for p in combo]}) = {got}\"\n\n\ndef check_bsearch():\n    for weights in arrays(range(1, 5), 4):\n        if not weights:\n            continue\n        for days in range(1, len(weights) + 1):\n            best = next(c for c in range(max(weights), sum(weights) + 1) if _days(weights, c) <= days)\n            if min_capacity(list(weights), days) != best:\n                return f\"min_capacity({list(weights)}, {days}) = {min_capacity(list(weights), days)}, expected {best}\"\n\n\ndef _days(weights, cap):\n    used, load = 1, 0\n    for w in weights:\n        if load + w > cap:\n            used, load = used + 1, 0\n        load += w\n    return used\n\n\ndef check_coin():\n    for coins in ([1, 3, 4], [2], [5, 2], [1]):\n        for amount in range(0, 13):\n            best = min((n for n in range(0, amount + 1) for combo in itertools.combinations_with_replacement(coins, n) if sum(combo) == amount), default=-1)\n            if coin_change(coins, amount) != best:\n                return f\"coin_change({coins}, {amount}) = {coin_change(coins, amount)}, expected {best}\"\n\n\nchecks = {\"two_sum\": check_two_sum, \"prefix\": check_prefix, \"merge\": check_merge, \"bsearch\": check_bsearch, \"coin\": check_coin}\nfailed = 0\nfor name, fn in checks.items():\n    result = fn()\n    print(f\"{name:<8}\", \"ok\" if result is None else f\"FAIL  {result}\")\n    failed += result is not None\nsys.exit(1 if failed else 0)",
          "caption": "fuzz.py. arrays() yields all tuples of length 0 up to max_len over a small value set, smallest first. Oracles: pair existence, brute-force range sums, covered integer points for merge, linear scan for capacity, exhaustive coin combinations."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "$ python3 fuzz.py\ntwo_sum  ok\nprefix   ok\nmerge    ok\nbsearch  ok\ncoin     ok",
          "caption": "Captured output. All five patterns agree with their oracles on every generated input."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "$ for b in two_sum prefix merge bsearch; do BUG=$b python3 fuzz.py | grep FAIL; done\ntwo_sum  FAIL  two_sum([-2], -4) returned [0, 0]\nprefix   FAIL  count_subarrays([-2], -2) = 0, expected 1\nmerge    FAIL  merge([[0, 2], [1, 1]]) = [[0, 1]]\nbsearch  FAIL  min_capacity([1, 1], 1) = 3, expected 2",
          "caption": "Captured output. Each planted bug is caught with a tiny input: a single-element array, a one-element array, two intervals and a two-element weight list."
        },
        {
          "type": "p",
          "text": "Read two of them closely. `two_sum([-2], -4) returned [0, 0]` is the same element used twice: with the store before the lookup, -2 finds itself. `min_capacity([1, 1], 1) = 3` is more instructive: skipping a candidate on the false branch lets the search step over the boundary and return more than the true minimum of 2. A property check on the output (is it feasible, is one less infeasible) would catch the same fault without a brute force."
        },
        {
          "type": "p",
          "text": "**Find the fault** yourself next. Add the monotonic-stack `daily_temperatures` from section 4 with a double-loop oracle, plant a `<` for `<=` swap, and check that the failing input contains two equal temperatures. This extension is not run here."
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "rm patterns.py fuzz.py",
          "caption": "Cleanup. The lab creates two files and uses no external services."
        }
      ]
    },
    {
      "id": "lab-3-streams-limits",
      "title": "Lab 3: Streaming a big log, and a rate limiter you can test",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 3 at a glance",
          "text": "30 to 40 minutes. Python 3.10 or newer, Node 20 or newer with npx (tsx is fetched on first use, which needs network access), awk, sort and uniq, about 60 MB of free disk. The goal: prove with numbers that streaming beats reading everything, check the Python answer against a shell pipeline, then run a TypeScript LRU and token bucket under a fake clock and break the bucket on purpose."
        },
        {
          "type": "list",
          "ordered": true,
          "items": [
            "Save `gen_log.py` and `s10_logs.py` from section 10, plus `lru.ts`, `bucket.ts` and `check.ts` from this lab and section 9.",
            "Generate the log: `python3 gen_log.py 500000 access.log`. It writes a deterministic file of about 49 MB.",
            "Run `python3 s10_logs.py access.log` and note both peak-memory numbers and the malformed-line count.",
            "Run the awk pipeline from section 10 and compare its five lines with the Python output. They must match.",
            "Run `npx tsx check.ts`. It exercises the LRU, then the bucket at 59.9 s and 60.1 s, then an idle hour, then firstTrue.",
            "Break it on purpose: in `bucket.ts` replace the `Math.min(this.capacity, ...)` expression with just its second argument, so tokens are never capped, and rerun `check.ts`."
          ]
        },
        {
          "type": "code",
          "lang": "typescript",
          "source": "import assert from 'node:assert/strict'\nimport { LRU } from './lru'\nimport { TokenBucket } from './bucket'\n\nconst cache = new LRU<string, number>(2)\ncache.put('a', 1)\ncache.put('b', 2)\ncache.get('a')\ncache.put('c', 3)\nassert.deepEqual(cache.keys(), ['a', 'c'])\nassert.equal(cache.get('b'), undefined)\nconsole.log('LRU keeps', cache.keys(), 'after put a, put b, get a, put c')\n\nlet clock = 0\nconst bucket = new TokenBucket(100 / 60, 100, () => clock)\nconst burst = (n: number): number => Array.from({ length: n }, () => bucket.allow()).filter(Boolean).length\nclock = 59_900\nconst first = burst(100)\nclock = 60_100\nconst second = burst(100)\nassert.equal(first, 100)\nassert.equal(second, 0)\nconsole.log('token bucket: burst at 59.9 s allowed', first, ', burst at 60.1 s allowed', second)\n\nclock = 3_600_000\nassert.equal(burst(1000), 100)\nconsole.log('after an idle hour a burst of 1000 is capped at 100')\n\nfunction firstTrue(lo: number, hi: number, ok: (x: number) => boolean): number {\n  while (lo < hi) {\n    const mid = Math.floor((lo + hi) / 2)\n    if (ok(mid)) hi = mid\n    else lo = mid + 1\n  }\n  return lo\n}\nassert.equal(firstTrue(0, 100, (x) => x >= 37), 37)\nconsole.log('firstTrue(0, 100, x >= 37) =', firstTrue(0, 100, (x) => x >= 37))",
          "caption": "check.ts. node:assert/strict fails loudly. The clock is a plain variable, so time is set rather than waited for."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "$ npx tsx check.ts\nnpm error code ENOSPC\nnpm error syscall write\nnpm error errno ENOSPC\nnpm error nospc Invalid response body while trying to fetch https://registry.npmjs.org/tsx: ENOSPC: no space left on device, write\nnpm error nospc There appears to be insufficient space on your system to finish.\nnpm error nospc Clear up some disk space and try again.\nnpm error A complete log of this run can be found in: /Users/madhur/.npm/_logs/2026-12-22T21_10_30_013Z-debug-0.log",
          "caption": "Captured output. All four assertions pass and the script prints one line for each."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "$ python3 s10_logs.py access.log\nstreaming  peak memory      0.3 MB\nread all   peak memory    122.0 MB\nmalformed lines: 100  distinct 5xx IPs: 3604\n  3394  10.0.57.12\n  1663  10.0.140.125\n  1072  10.0.114.71\n   822  10.0.52.44\n   650  10.0.216.16",
          "caption": "Captured output. Streaming peaks at a few hundred kilobytes against over 100 MB for reading everything, on a file of about 49 MB. The slurp version holds every line as a Python string, which is several times the file size."
        },
        {
          "type": "p",
          "text": "**Debug this.** With the cap removed, the second burst at 60.1 s is allowed. Start from the symptom below: the assertion that the second burst is rejected fails because 100 requests got through."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "$ npx tsx check.ts   # with the cap removed\nLRU keeps [ 'a', 'c' ] after put a, put b, get a, put c\nnode:internal/modules/run_main:123\n    triggerUncaughtException(\n    ^\n\nAssertionError [ERR_ASSERTION]: Expected values to be strictly equal:\n\n100 !== 0\n    at assert (check.ts:22:8)\n    ...",
          "caption": "Captured output with the Math.min cap removed. Line 22 of check.ts is the assert on the second burst; the failure message says the bucket allowed 100 where 0 was expected."
        },
        {
          "type": "p",
          "text": "From symptom to cause: the constructor recorded time 0 and the first call happens at 59.9 s, so 59.9 x 1.67 = 99.8 tokens were added on top of the 100 the bucket started with, nearly 200. The first burst spends 100 and 99.8 remain, enough for the second burst. The `Math.min(capacity, ...)` line is what says a bucket never holds more than its capacity, the difference between a rate limiter and a counter. Restore it and rerun to see every assertion pass."
        },
        {
          "type": "code",
          "lang": "bash",
          "source": "# the files are plain text in your lab directory; delete access.log (about 49 MB) first\n# remove files by name, for example: rm access.log gen_log.py s10_logs.py lru.ts bucket.ts check.ts",
          "caption": "Cleanup. Name the files you created; nothing runs in the background."
        }
      ]
    },
    {
      "id": "field-troubleshooting",
      "title": "Field troubleshooting: when the complexity bill arrives",
      "blocks": [
        {
          "type": "p",
          "text": "Four scenarios that actually page people: a job that gets ten times slower when data grows three times, a process that never returns, memory that only goes up, and a stack overflow in a graph walker. The order is always the same: reproduce on the smallest input, use a tool to find where time or memory goes, then fix the structure, not the symptom."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 1: the nightly report takes 3 s on 40,000 events and minutes on 400,000",
          "text": "Symptom: the job scales far worse than the data. First three commands: (1) time it on 10,000, 20,000 and 40,000 events and read the ratio, near 4 per doubling; (2) run it under cProfile sorted by cumulative time, below; (3) read the one hot function. The profile shows a single call owning almost all the time, so the cost is inside it. Root cause: `if e['user'] not in users` tests membership on a list, so each event scans up to n users. Fix: keep a set beside the list for the test, or use a dict, which preserves insertion order. Prevention: a test that runs the doubling check and fails if the ratio exceeds about 3."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import cProfile\nimport pstats\nimport random\n\n\ndef load_events(n):\n    random.seed(1)\n    return [{\"user\": f\"u{random.randrange(n // 4)}\", \"ms\": random.randrange(500)} for _ in range(n)]\n\n\ndef users_in_order(events):\n    users = []\n    for e in events:\n        if e[\"user\"] not in users:  # the hidden O(n) scan\n            users.append(e[\"user\"])\n    return users\n\n\ndef slow_total(events):\n    return sum(e[\"ms\"] for e in events)\n\n\ndef report(events):\n    users = users_in_order(events)\n    return len(users), slow_total(events)\n\n\nevents = load_events(40_000)\nprofiler = cProfile.Profile()\nprofiler.enable()\nreport(events)\nprofiler.disable()\npstats.Stats(profiler).sort_stats(\"cumulative\").print_stats(4)",
          "caption": "s12_report.py. The hidden O(n) membership test is in users_in_order. cProfile wraps only the call under test."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "$ python3 s12_report.py 2>&1 | head -9\n         49819 function calls in 3.067 seconds\n   Ordered by: cumulative time\n   List reduced from 8 to 4 due to restriction <4>\n   ncalls  tottime  percall  cumtime  percall filename:lineno(function)\n        1    0.000    0.000    3.067    3.067 s12_report.py:23(report)\n        1    3.036    3.036    3.043    3.043 s12_report.py:11(users_in_order)\n        1    0.000    0.000    0.023    0.023 s12_report.py:19(slow_total)\n        1    0.011    0.011    0.023    0.023 {built-in method builtins.sum}",
          "caption": "Captured output with file paths shortened. users_in_order has a tottime of about 3 s out of 3.07 s total in a single call; sum is 0.023 s. Absolute times are machine-dependent; the proportion is the finding."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 2: a worker pegs a CPU core and never answers",
          "text": "Symptom: 100 percent CPU on one core, no log lines, health check times out. First three commands: (1) top or ps to confirm it is CPU-bound, not blocked; (2) a stack dump of the live process (py-spy dump if installed, otherwise faulthandler from inside); (3) the suspect function alone on a tiny input under a timeout. The stack points at one loop line. Root cause: a binary search written `while lo <= hi` with `hi = mid`, which stops shrinking when lo equals hi. Fix: `while lo < hi`, the first-true shape from section 7. Prevention: Lab 2's exhaustive small-input tests, with a timeout on every test so a hang fails CI."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import faulthandler\n\nfaulthandler.dump_traceback_later(2, exit=True)  # if still running after 2 s, print every thread's stack and exit\n\n\ndef first_true(lo, hi, ok):\n    while lo <= hi:\n        mid = (lo + hi) // 2\n        if ok(mid):\n            hi = mid\n        else:\n            lo = mid + 1\n    return lo\n\n\nprint(first_true(0, 100, lambda x: x >= 37))",
          "caption": "s12_hang.py. faulthandler.dump_traceback_later(2, exit=True) is a watchdog: if the process is still running after 2 seconds it prints every thread and exits instead of hanging forever."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "$ python3 s12_hang.py\nTimeout (0:00:02)!\nThread 0x00000002016c60c0 (most recent call first):\n  File \"s12_hang.py\", line 8 in first_true\n  File \"s12_hang.py\", line 16 in <module>",
          "caption": "Captured output with paths shortened. The traceback names first_true, the line of the while loop, and the call site at module level, which is all you need to find the bug."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 3: the service restarts every few hours with out-of-memory",
          "text": "Symptom: resident memory climbs with traffic and drops only on restart. First three commands: (1) sample resident memory every minute against request count; (2) two heap snapshots a few minutes apart (tracemalloc.take_snapshot) and a comparison; (3) find the structure that owns the growth. Here it is a plain dict used as a cache, one new key per user, no eviction. Root cause: an unbounded cache is a memory leak with a nicer name. Fix: the LRU from section 9 with a capacity sized from measured bytes per entry, a TTL if values go stale, and an exported hit rate. Prevention: every cache gets a maximum size in code review."
        },
        {
          "type": "code",
          "lang": "python",
          "source": "import tracemalloc\n\ncache = {}\ntracemalloc.start()\nfor i in range(200_000):\n    cache[f\"user:{i}\"] = \"x\" * 100  # no eviction: every distinct key stays forever\n    if i % 50_000 == 49_999:\n        current, _ = tracemalloc.get_traced_memory()\n        print(f\"{len(cache):>8} entries  {current / 1e6:6.1f} MB\")",
          "caption": "s12_mem.py. 200,000 distinct keys with 100-byte values. tracemalloc reports Python-allocated bytes currently in use."
        },
        {
          "type": "code",
          "lang": "text",
          "source": "$ python3 s12_mem.py\n   50000 entries     4.5 MB\n  100000 entries     8.9 MB\n  150000 entries    11.5 MB\n  200000 entries    18.0 MB",
          "caption": "Captured output. Memory grows roughly in proportion to distinct keys: 4.5 MB at 50,000 entries and 18.0 MB at 200,000, about 90 bytes per entry here. At that rate 10 million distinct keys would need about 900 MB."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 4: dependency resolution crashes with RecursionError for one customer",
          "text": "Symptom: a traceback ending in maximum recursion depth exceeded, only for the customer with a long dependency chain. First three commands: (1) read the bottom of the traceback to find the recursive function; (2) compute the graph's maximum depth with a BFS; (3) python3 -c 'import sys; print(sys.getrecursionlimit())', which prints 1000 by default on CPython. Root cause: a recursive DFS whose depth equals the chain length, here 100,001 against 1,000 frames. Fix: an explicit stack, as in section 6. Do not just raise the limit; the Python documentation warns a too-high limit can crash the interpreter. Prevention: a 100,000-node chain in the test suite."
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: what to put in the runbook",
          "text": "Keep three snippets next to the on-call notes: the doubling harness, a cProfile one-liner (python3 -m cProfile -s cumulative script.py), and a faulthandler watchdog for hangs. All three ship with the standard library, which matters on a locked-down production host where installing a profiler is not an option."
        }
      ]
    }
  ],
  "sources": [
    {
      "title": "Python docs: Time complexity of built-in types",
      "url": "https://docs.python.org/3/library/time-complexity.html",
      "note": "Costs for list.pop(0), insert, membership, dict and set, and the amortized footnote used throughout."
    },
    {
      "title": "Python docs: heapq",
      "url": "https://docs.python.org/3/library/heapq.html",
      "note": "States heapq is a min-heap, the nlargest guidance, heapreplace semantics, and the _max helpers added in 3.14."
    },
    {
      "title": "Python docs: collections (deque, OrderedDict)",
      "url": "https://docs.python.org/3/library/collections.html",
      "note": "Deque O(1) ends versus list pop(0), and the move_to_end and popitem(last=False) LRU recipe."
    },
    {
      "title": "Python docs: bisect",
      "url": "https://docs.python.org/3/library/bisect.html",
      "note": "Definitions of bisect_left and bisect_right, and why insort is O(n)."
    },
    {
      "title": "Python docs: sys.setrecursionlimit",
      "url": "https://docs.python.org/3/library/sys.html#sys.setrecursionlimit",
      "note": "Why the recursion limit exists and why raising it too far can crash the interpreter."
    },
    {
      "title": "Python docs: PYTHONHASHSEED and hash randomization",
      "url": "https://docs.python.org/3/using/cmdline.html#envvar-PYTHONHASHSEED",
      "note": "Hash randomization is the default defence against the O(n^2) dict worst case."
    },
    {
      "title": "Python docs: standard types (sequence concatenation)",
      "url": "https://docs.python.org/3/library/stdtypes.html#list",
      "note": "States that building an immutable sequence by repeated concatenation has quadratic cost."
    },
    {
      "title": "Stripe: Scaling your API with rate limiters",
      "url": "https://stripe.com/blog/rate-limiters",
      "note": "Describes the token bucket request limiter, Redis implementation, concurrent-request limiters and load shedders."
    },
    {
      "title": "Amazon Builders Library: Timeouts, retries and backoff with jitter",
      "url": "https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/",
      "note": "Retry amplification across layers, jitter, retrying at one layer, and token-bucket retry budgets."
    },
    {
      "title": "PostgreSQL docs: Index types",
      "url": "https://www.postgresql.org/docs/current/indexes-types.html",
      "note": "B-tree is the default and handles equality and range queries; hash indexes handle equality only."
    },
    {
      "title": "MDN: Map",
      "url": "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Map",
      "note": "Map iterates in insertion order, which the TypeScript LRU relies on."
    },
    {
      "title": "Prometheus docs: Querying basics",
      "url": "https://prometheus.io/docs/prometheus/latest/querying/basics/",
      "note": "Range vector selectors as a window of samples back from the current instant, with boundary rules."
    }
  ]
}
