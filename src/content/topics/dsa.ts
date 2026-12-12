import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'dsa',
  number: 25,
  title: 'DSA (maintenance)',
  tier: 'Tier 6 · Interview craft',
  emoji: '🧩',
  blurb: 'Patterns, explaining out loud, ops scripting.',
  chains: [
    // ───────────────────────── Hash maps and two pointers ─────────────────────────
    {
      id: 'dsa-hash-pointers',
      title: 'Hash maps and two pointers',
      level: 'warmup',
      setup:
        'A phone screen at an infrastructure company. The interviewer opens with a classic to see how you structure your answer before you type anything.',
      steps: [
        {
          id: 'dsa-hash-pointers-1',
          kind: 'open',
          interviewer:
            'Given an array of integers and a target, return the indices of two numbers that add up to the target. Talk me through your approach, the complexity, which edge cases you would check, and how the answer changes if the array is already sorted.',
          modelAnswer:
            "I would state the brute force first, which is two nested loops at O(n squared), then improve it. With a hash map from value to index I make one pass: for each number I look up `target - n` and, if it is there, I am done; otherwise I store the current number. That is O(n) time and O(n) space.\n\nThe ordering inside the loop is the edge case: I must check the map before inserting the current element, otherwise a single 3 with target 6 matches itself. Duplicates like [3, 3] still work because the second 3 finds the first one stored. I would also ask whether exactly one answer is guaranteed and what to return if there is none.\n\nIf the array is already sorted and I want O(1) extra space, I switch to two pointers: one at each end, move left up when the sum is too small and right down when it is too big. That is O(n) time, O(1) space, but it returns positions in the sorted array, so it only fits if I do not need original indices. My recommendation depends on those constraints, and I would say that out loud.",
          keyPoints: [
            'States brute force first, then the O(n) hash map version',
            'Checks the map before inserting to avoid reusing one element',
            'Handles duplicates and the no-answer case explicitly',
            'Offers two pointers for sorted input with O(1) space',
            'Notes the trade-off: original indices versus space',
          ],
          code: {
            lang: 'python',
            caption: 'Hash map for unsorted input, two pointers for sorted input.',
            source:
              'def two_sum(nums, target):\n    seen = {}\n    for i, n in enumerate(nums):\n        if target - n in seen:\n            return [seen[target - n], i]\n        seen[n] = i\n    return []\n\n\ndef two_sum_sorted(nums, target):\n    lo, hi = 0, len(nums) - 1\n    while lo < hi:\n        s = nums[lo] + nums[hi]\n        if s == target:\n            return [lo, hi]\n        if s < target:\n            lo += 1\n        else:\n            hi -= 1\n    return []',
          },
        },
        {
          id: 'dsa-hash-pointers-2',
          kind: 'code-bug',
          bridge: 'Good, you called out the ordering. Here is a version a teammate wrote. Find the line that breaks it.',
          interviewer: 'This two-sum returns wrong answers for some inputs, for example nums = [3] with target 6. Click the buggy line.',
          code: {
            lang: 'python',
            source:
              'def two_sum(nums, target):\n    seen = {}\n    for i, n in enumerate(nums):\n        seen[n] = i\n        if target - n in seen:\n            return [seen[target - n], i]\n    return []',
          },
          bugLines: [4],
          explanation:
            'The current element is stored before the lookup, so it can match itself: nums = [3] with target 6 returns [0, 0]. Look up first, then insert.',
          fixedSource:
            'def two_sum(nums, target):\n    seen = {}\n    for i, n in enumerate(nums):\n        if target - n in seen:\n            return [seen[target - n], i]\n        seen[n] = i\n    return []',
        },
        {
          id: 'dsa-hash-pointers-3',
          kind: 'mcq',
          bridge: 'Fine. Now suppose the input is sorted and the memory budget is tight.',
          interviewer: 'A sorted array, find a pair summing to the target, and you may use only O(1) extra space. Which approach fits best?',
          options: [
            {
              text: 'Hash set of values seen so far',
              why: 'It is O(n) time but needs O(n) extra space, which breaks the stated budget.',
            },
            {
              text: 'Two pointers from both ends',
              why: 'Correct. Sortedness lets you decide which pointer to move from the sum, giving O(n) time and O(1) space.',
            },
            {
              text: 'Binary search for the complement of each element',
              why: 'It uses O(1) space but costs O(n log n), so it is slower than two pointers and does not exploit the ordering as well.',
            },
            {
              text: 'Sort a copy first, then scan',
              why: 'The input is already sorted, and copying costs O(n) space, so this is both redundant and over budget.',
            },
          ],
          answerIndex: 1,
        },
      ],
      takeaway:
        'Say the brute force, name the structure that removes the inner loop, and state the ordering and duplicate edge cases before the interviewer asks.',
    },

    // ───────────────────────── Sliding window ─────────────────────────
    {
      id: 'dsa-sliding-window',
      title: 'Sliding window',
      level: 'core',
      setup:
        'You are in a coding round. The interviewer wants to see whether you recognise a window problem and can say why it is linear.',
      steps: [
        {
          id: 'dsa-sliding-window-1',
          kind: 'open',
          interviewer:
            'Find the length of the longest substring without repeating characters. How do you recognise this as a window problem, and why is it O(n) even though there is a loop inside a loop in many implementations?',
          modelAnswer:
            "The signals are a contiguous range, an optimisation over it (longest), and a validity condition that I can maintain incrementally as the right edge moves. That points to a variable-size sliding window.\n\nI keep a map from character to its last seen index. I advance `right`; if the current character was last seen at or after `left`, I jump `left` to one past that index. Then I update the best length as `right - left + 1`. Jumping straight to the right spot avoids shrinking one step at a time.\n\nComplexity is O(n) time because each pointer only moves forward and never back, so even with a while-style shrink the total pointer movement is at most 2n. Space is O(min(n, alphabet size)).\n\nEdge cases I would call out: the empty string, a single character, all identical characters, and the trap where the stale index of a character is before `left` and must be ignored. I would also ask whether the alphabet is ASCII or full Unicode, since that changes the map size and what a character even means.",
          keyPoints: [
            'Recognises contiguous range plus an incrementally maintained condition',
            'Uses last-seen index map and moves left forward only',
            'Explains O(n) via amortised pointer movement, at most 2n steps',
            'Calls out the stale-index edge case',
            'Mentions alphabet and Unicode assumptions',
          ],
          code: {
            lang: 'python',
            source:
              'def longest_unique(s):\n    last = {}\n    left = best = 0\n    for right, ch in enumerate(s):\n        if ch in last and last[ch] >= left:\n            left = last[ch] + 1\n        last[ch] = right\n        best = max(best, right - left + 1)\n    return best',
          },
        },
        {
          id: 'dsa-sliding-window-2',
          kind: 'code-fill',
          bridge: 'Right. Let me see the same idea in TypeScript with the key conditions blanked out.',
          interviewer: 'Fill in the two blanks so the window only shrinks when the previous occurrence is inside it.',
          lang: 'typescript',
          template:
            'function longestUnique(s: string): number {\n  const last = new Map<string, number>()\n  let left = 0\n  let best = 0\n  for (let right = 0; right < s.length; right++) {\n    const prev = last.get(s[right])\n    if (prev !== undefined && prev >= ___) left = prev + 1\n    last.set(s[right], ___)\n    best = Math.max(best, right - left + 1)\n  }\n  return best\n}',
          blanks: [['left'], ['right']],
          explanation:
            'A previous index only matters if it is at or after left, otherwise it lies outside the window. The map then records the latest index of the character, which is right.',
        },
        {
          id: 'dsa-sliding-window-3',
          kind: 'mcq',
          bridge: 'Good. A common follow-up is to change the data and see if the pattern survives.',
          interviewer: 'Find the shortest subarray whose sum is at least k, but the array can contain negative numbers. Why does the standard shrink-while-valid sliding window stop working?',
          options: [
            {
              text: 'It works unchanged because the window sum is still monotonic',
              why: 'With negatives, adding an element can lower the sum, so the sum is not monotonic in the window size. That is exactly what breaks the pattern.',
            },
            {
              text: 'Extending or shrinking the window no longer moves the sum in a predictable direction, so you cannot decide when to move left safely',
              why: 'Correct. Window logic relies on monotonic behaviour. The usual fix is prefix sums plus a monotonic deque, which is O(n).',
            },
            {
              text: 'The window needs O(n squared) memory for negative values',
              why: 'Memory is not the issue. The algorithm is incorrect, not too large.',
            },
            {
              text: 'Sliding windows only work on strings, not integer arrays',
              why: 'Windows work on any sequence. The failure here is the non-monotonic sum, not the element type.',
            },
          ],
          answerIndex: 1,
        },
      ],
      takeaway:
        'A window needs a condition that responds monotonically to growing and shrinking. When negatives break that, reach for prefix sums and a monotonic deque.',
    },

    // ───────────────────────── Stacks and monotonic stacks ─────────────────────────
    {
      id: 'dsa-stack-monotonic',
      title: 'Stacks and monotonic stacks',
      level: 'warmup',
      setup:
        'The interviewer is working through stack problems with you, moving from a classic to its harder cousin.',
      steps: [
        {
          id: 'dsa-stack-monotonic-1',
          kind: 'open',
          interviewer:
            'Given a list of daily temperatures, return for each day how many days you wait for a warmer one. Which structure do you use, and why is the nested-looking loop still linear?',
          modelAnswer:
            "The brute force scans forward from each day, O(n squared) in the worst case, like a strictly decreasing list. The better approach is a monotonic stack of indices whose temperatures are decreasing, representing days still waiting for something warmer.\n\nI walk the days once. While the stack is not empty and today's temperature is greater than the temperature at the index on top, I pop that index and its answer is `today - popped`. Then I push today. Whatever is left at the end has no warmer day and keeps the default of 0.\n\nIt is O(n) amortised because each index is pushed once and popped at most once, so the inner while loop does at most n pops across the whole run. Space is O(n) for the stack and the result.\n\nI would check equal temperatures, which must not count as warmer, so the comparison is strict. I would also check a single element, an empty list, and a fully decreasing list where nothing is ever popped until the end. Storing indices rather than values is the detail that makes the distance computation possible.",
          keyPoints: [
            'Monotonic stack of indices with decreasing temperatures',
            'Pop while the current value is strictly greater',
            'O(n) amortised: each index pushed and popped once',
            'Strict comparison for equal temperatures',
            'Stores indices to compute distances',
          ],
          code: {
            lang: 'python',
            source:
              'def daily_temperatures(temps):\n    out = [0] * len(temps)\n    stack = []\n    for i, t in enumerate(temps):\n        while stack and temps[stack[-1]] < t:\n            j = stack.pop()\n            out[j] = i - j\n        stack.append(i)\n    return out',
          },
        },
        {
          id: 'dsa-stack-monotonic-2',
          kind: 'code-bug',
          bridge: 'Good. Now the classic that people rush, valid brackets. This version passes the obvious tests.',
          interviewer: 'This bracket checker accepts the input "(((" . Click the line that causes it.',
          code: {
            lang: 'python',
            source:
              'def is_valid(s):\n    pairs = {")": "(", "]": "[", "}": "{"}\n    stack = []\n    for ch in s:\n        if ch in pairs:\n            if not stack or stack.pop() != pairs[ch]:\n                return False\n        else:\n            stack.append(ch)\n    return True',
          },
          bugLines: [10],
          explanation:
            'After the loop the stack may still hold unmatched opening brackets. Returning True ignores them, so "(((" is accepted. The result must be whether the stack is empty.',
          fixedSource:
            'def is_valid(s):\n    pairs = {")": "(", "]": "[", "}": "{"}\n    stack = []\n    for ch in s:\n        if ch in pairs:\n            if not stack or stack.pop() != pairs[ch]:\n                return False\n        else:\n            stack.append(ch)\n    return not stack',
        },
        {
          id: 'dsa-stack-monotonic-3',
          kind: 'mcq',
          bridge: 'Right. Last one on this, because people often misstate it.',
          interviewer: 'What is the time complexity of the monotonic stack solution and why?',
          options: [
            {
              text: 'O(n squared), because of the while loop inside the for loop',
              why: 'This counts the inner loop per outer iteration instead of in total. Pops are bounded by pushes, so the total is not quadratic.',
            },
            {
              text: 'O(n log n), because the stack is kept sorted',
              why: 'The stack stays ordered as a side effect of popping, with no sorting or comparisons beyond constant work per step.',
            },
            {
              text: 'O(n) amortised, because each element is pushed once and popped at most once',
              why: 'Correct. Total pushes are n and total pops are at most n, so the combined work is linear.',
            },
            {
              text: 'O(n) only if the input is already sorted',
              why: 'The bound holds for any input. A decreasing list simply never pops until the end.',
            },
          ],
          answerIndex: 2,
        },
      ],
      takeaway:
        'Monotonic stack means store indices, pop while the new value breaks the order, and justify O(n) with the push and pop count. Always check the leftover stack at the end.',
    },

    // ───────────────────────── Heaps ─────────────────────────
    {
      id: 'dsa-heap-topk',
      title: 'Heaps and top-k',
      level: 'core',
      setup:
        'An observability team asks about picking the slowest endpoints from a stream of latency samples, which is a top-k problem in disguise.',
      steps: [
        {
          id: 'dsa-heap-topk-1',
          kind: 'open',
          interviewer:
            'You receive a stream of numbers and must report the k largest at any time, with k small and the stream huge. What structure do you use, what is the complexity, and how does it compare with sorting or quickselect?',
          modelAnswer:
            "I keep a min-heap of size k. For each new number, if the heap has fewer than k items I push; otherwise I compare with the root, which is the smallest of the current top k, and replace it only if the new number is larger. The root is always the k-th largest so far.\n\nThat costs O(log k) per element, so O(n log k) overall and O(k) memory. Sorting everything is O(n log n) and needs all data in memory, which is impossible for a stream. Quickselect is O(n) average, but it needs the whole array in memory and mutates it, so it suits a batch, not a stream.\n\nThe trap is the heap direction. To keep the k largest I need the smallest on top so I can evict it cheaply, which is a min-heap. Python's `heapq` is a min-heap, so for the k largest I push the values as they are. For the k smallest I would negate them.\n\nEdge cases: fewer than k items, duplicates, k of zero, and whether the output must be sorted, which costs another O(k log k).",
          keyPoints: [
            'Min-heap of size k for the k largest',
            'O(n log k) time and O(k) space',
            'Compares with sorting and quickselect, mentions streaming',
            'Explains why the heap direction is the opposite of intuition',
            'Notes edge cases: fewer than k items, duplicates, k = 0',
          ],
          code: {
            lang: 'python',
            source:
              'import heapq\n\n\ndef k_largest(nums, k):\n    heap = []\n    for n in nums:\n        if len(heap) < k:\n            heapq.heappush(heap, n)\n        elif n > heap[0]:\n            heapq.heapreplace(heap, n)\n    return sorted(heap, reverse=True)',
          },
        },
        {
          id: 'dsa-heap-topk-2',
          kind: 'oneword',
          bridge: 'Good. Quick check on the library you would reach for in Python.',
          interviewer: "What kind of heap is Python's heapq module: min-heap or max-heap?",
          accepted: ['min', 'min-heap', 'min heap', 'minheap'],
          explanation:
            'heapq implements a min-heap, so the smallest item is at index 0. For a max-heap you push negated values or wrap items in a comparison-reversing key.',
        },
        {
          id: 'dsa-heap-topk-3',
          kind: 'code-bug',
          bridge: 'So here is a version where someone assumed otherwise.',
          interviewer: 'This function should return the k largest numbers but returns garbage. Click the buggy line.',
          code: {
            lang: 'python',
            source:
              'import heapq\n\n\ndef k_largest(nums, k):\n    heap = []\n    for n in nums:\n        heapq.heappush(heap, -n)\n        if len(heap) > k:\n            heapq.heappop(heap)\n    return sorted(heap, reverse=True)',
          },
          bugLines: [7],
          explanation:
            'Pushing negated values makes the root the most negative, which is the largest original number, so each pop evicts the largest. The heap ends up keeping the k smallest, negated. Push n directly so the root is the smallest of the kept values.',
          fixedSource:
            'import heapq\n\n\ndef k_largest(nums, k):\n    heap = []\n    for n in nums:\n        heapq.heappush(heap, n)\n        if len(heap) > k:\n            heapq.heappop(heap)\n    return sorted(heap, reverse=True)',
        },
        {
          id: 'dsa-heap-topk-4',
          kind: 'code-fill',
          bridge: 'Good catch. One more heap pattern that shows up in log merging.',
          interviewer: 'Merge k sorted lists into one sorted list. Fill in the heap calls and the next index.',
          lang: 'python',
          template:
            'import heapq\n\n\ndef merge_sorted(lists):\n    heap = [(lst[0], i, 0) for i, lst in enumerate(lists) if lst]\n    heapq.___(heap)\n    out = []\n    while heap:\n        val, i, j = heapq.___(heap)\n        out.append(val)\n        if j + 1 < len(lists[i]):\n            heapq.heappush(heap, (lists[i][j + 1], i, ___))\n    return out',
          blanks: [['heapify'], ['heappop'], ['j + 1', 'j+1']],
          explanation:
            'heapify turns the initial list into a heap in O(k). heappop returns the smallest head, and after emitting it we push the next element from the same list, whose position is j + 1. Total cost is O(n log k).',
        },
      ],
      takeaway:
        'For the k largest, keep a min-heap of size k. Know the direction of your library heap, and use heap merging for k sorted streams.',
    },

    // ───────────────────────── Graph traversal ─────────────────────────
    {
      id: 'dsa-graph-traversal',
      title: 'BFS, DFS and visited sets',
      level: 'core',
      setup:
        'The interviewer gives you a grid and a service dependency graph, and wants to see you pick the right traversal and avoid the classic traps.',
      steps: [
        {
          id: 'dsa-graph-traversal-1',
          kind: 'open',
          interviewer:
            'Given a grid with walls, find the shortest path length from the top-left to the bottom-right. Which traversal, why, and where exactly do you mark cells as visited?',
          modelAnswer:
            "With unweighted edges, shortest path means BFS. It explores in layers, so the first time I reach the target I have the minimum number of steps. DFS finds a path but not necessarily the shortest one.\n\nI use a queue of cell and distance, or process the queue level by level. The key detail is marking a cell visited when I enqueue it, not when I dequeue it. If I wait until dequeue, the same cell can be enqueued several times by different neighbours, which inflates the queue and repeats work.\n\nComplexity is O(R times C) time and space, since each cell is enqueued once and has four neighbours.\n\nEdge cases: the start or end is a wall, start equals end so the answer is 0, a one-cell grid, no path so return -1, and bounds checks before indexing. If the grid is huge and the path is short, bidirectional BFS can cut the explored area. If edges had different weights I would move to Dijkstra with a heap.",
          keyPoints: [
            'BFS for shortest path on unweighted graphs',
            'Marks visited on enqueue, and explains why',
            'States O(R times C) time and space',
            'Covers blocked start or end, start equals end, no path',
            'Mentions Dijkstra for weighted edges',
          ],
          code: {
            lang: 'typescript',
            source:
              'function shortestPath(grid: number[][]): number {\n  const rows = grid.length\n  const cols = grid[0].length\n  if (grid[0][0] === 1 || grid[rows - 1][cols - 1] === 1) return -1\n  const seen = new Set<number>([0])\n  let queue: number[][] = [[0, 0]]\n  let steps = 0\n  while (queue.length > 0) {\n    const next: number[][] = []\n    for (const [r, c] of queue) {\n      if (r === rows - 1 && c === cols - 1) return steps\n      for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {\n        const nr = r + dr\n        const nc = c + dc\n        if (nr < 0 || nc < 0 || nr >= rows || nc >= cols) continue\n        if (grid[nr][nc] === 1 || seen.has(nr * cols + nc)) continue\n        seen.add(nr * cols + nc)\n        next.push([nr, nc])\n      }\n    }\n    queue = next\n    steps++\n  }\n  return -1\n}',
          },
        },
        {
          id: 'dsa-graph-traversal-2',
          kind: 'code-bug',
          bridge: 'You named the trap, so find it. This one gives correct answers but is far too slow on dense graphs.',
          interviewer: 'Click the line that causes the same node to be queued many times.',
          code: {
            lang: 'python',
            source:
              'from collections import deque\n\n\ndef shortest_path(graph, start, goal):\n    queue = deque([(start, 0)])\n    visited = set()\n    while queue:\n        node, dist = queue.popleft()\n        visited.add(node)\n        if node == goal:\n            return dist\n        for nxt in graph[node]:\n            if nxt not in visited:\n                queue.append((nxt, dist + 1))\n    return -1',
          },
          bugLines: [9],
          explanation:
            'Visited is recorded on dequeue, so a node reachable from several already-queued neighbours is appended repeatedly before it is ever marked, and each copy is expanded again. Mark visited when you enqueue, including the start node.',
          fixedSource:
            'from collections import deque\n\n\ndef shortest_path(graph, start, goal):\n    queue = deque([(start, 0)])\n    visited = {start}\n    while queue:\n        node, dist = queue.popleft()\n        if node == goal:\n            return dist\n        for nxt in graph[node]:\n            if nxt not in visited:\n                visited.add(nxt)\n                queue.append((nxt, dist + 1))\n    return -1',
        },
        {
          id: 'dsa-graph-traversal-3',
          kind: 'mcq',
          bridge: 'Good. Now a production-shaped twist on DFS.',
          interviewer: 'You write a recursive DFS in Python over a dependency graph that can be a chain of 100,000 nodes. What happens and what is the fix?',
          options: [
            {
              text: 'It works, because Python optimises tail recursion',
              why: 'CPython does not do tail call optimisation, so every call adds a stack frame.',
            },
            {
              text: 'It raises RecursionError near the default limit of roughly 1000 frames; use an explicit stack or iterate',
              why: 'Correct. Raising the recursion limit risks a real stack overflow, so an explicit stack is the robust fix.',
            },
            {
              text: 'It is only slower, by a constant factor',
              why: 'The problem is not speed. The interpreter stops the call chain with an exception once the depth limit is hit.',
            },
            {
              text: 'It silently returns a partial result',
              why: 'Python raises an exception rather than truncating the traversal, so the failure is loud.',
            },
          ],
          answerIndex: 1,
        },
      ],
      takeaway:
        'BFS for fewest hops, mark visited on enqueue, and prefer an explicit stack when depth can be large.',
    },

    // ───────────────────────── Topological sort, Dijkstra, union-find ─────────────────────────
    {
      id: 'dsa-graph-algos',
      title: 'Topological sort, Dijkstra and union-find',
      level: 'deep',
      setup:
        'The interviewer frames graph problems as infra scenarios: build pipelines, network routing and clustering of related alerts.',
      steps: [
        {
          id: 'dsa-graph-algos-1',
          kind: 'open',
          interviewer:
            'A CI system has jobs with dependencies. Produce an execution order, and detect when the config has a circular dependency. Walk me through the algorithm and complexity.',
          modelAnswer:
            "This is a topological sort on a directed graph. I would use Kahn's algorithm: compute the in-degree of every job, start a queue with the jobs that have in-degree zero, then repeatedly pop a job, append it to the order, and decrement the in-degree of its dependents, queuing any that reach zero.\n\nCycle detection comes for free. If the final order has fewer jobs than the graph has nodes, the leftover nodes are on or behind a cycle, so I report an error. Complexity is O(V plus E) time and space.\n\nI like Kahn here because the queue also gives me the natural parallel schedule: everything with in-degree zero at one moment can run concurrently. The alternative is DFS with three colours, white, grey and black, where meeting a grey node means a cycle; it is just as fast but harder to explain out loud.\n\nEdge cases I would raise: jobs that reference an undefined dependency, duplicate edges which would skew in-degrees if I do not dedupe, self-dependencies, and a deterministic tie-break order so builds are reproducible.",
          keyPoints: [
            "Uses Kahn's algorithm with in-degrees",
            'Detects cycles when the output is shorter than the node count',
            'States O(V + E)',
            'Notes the parallel levels and the DFS three-colour alternative',
            'Covers undefined deps, duplicate edges, self-dependency',
          ],
          code: {
            lang: 'python',
            source:
              'from collections import deque\n\n\ndef build_order(deps):\n    # deps maps job -> list of jobs it depends on\n    indegree = {job: len(set(d)) for job, d in deps.items()}\n    dependents = {job: [] for job in deps}\n    for job, d in deps.items():\n        for dep in set(d):\n            dependents[dep].append(job)\n    queue = deque(j for j, n in indegree.items() if n == 0)\n    order = []\n    while queue:\n        job = queue.popleft()\n        order.append(job)\n        for nxt in dependents[job]:\n            indegree[nxt] -= 1\n            if indegree[nxt] == 0:\n                queue.append(nxt)\n    if len(order) != len(deps):\n        raise ValueError("dependency cycle")\n    return order',
          },
        },
        {
          id: 'dsa-graph-algos-2',
          kind: 'mcq',
          bridge: 'Good. Different graph, different question: routing.',
          interviewer: 'You need shortest paths in a network where edge weights are latencies, and some links can have negative adjustments such as credits. Which algorithm is correct?',
          options: [
            {
              text: 'Dijkstra with a min-heap, always',
              why: 'Dijkstra assumes non-negative weights. A negative edge can make an already finalised node reachable more cheaply, so the greedy choice becomes wrong.',
            },
            {
              text: 'BFS, because it finds shortest paths',
              why: 'BFS is only correct when all edges have equal weight, so it does not handle varying latencies.',
            },
            {
              text: 'Bellman-Ford, which relaxes all edges up to V - 1 times and can detect negative cycles',
              why: 'Correct. It handles negative edges at O(V times E), and an extra pass that still relaxes signals a negative cycle.',
            },
            {
              text: 'Topological sort, because it orders nodes by distance',
              why: 'Topological order is about dependencies and only applies to DAGs, and it does not order nodes by distance.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'dsa-graph-algos-3',
          kind: 'code-fill',
          bridge: 'Right. Now clustering related alerts into groups, which is union-find territory.',
          interviewer: 'Complete the find operation with path halving.',
          lang: 'python',
          template:
            'def find(parent, x):\n    while parent[x] != x:\n        parent[x] = parent[___]\n        x = ___\n    return x',
          blanks: [['parent[x]'], ['parent[x]']],
          explanation:
            'Path halving points x at its grandparent, parent[parent[x]], then moves x to its new parent. This flattens trees as you search, which is what gives near-constant amortised cost.',
        },
        {
          id: 'dsa-graph-algos-4',
          kind: 'oneword',
          bridge: 'Good. Finally, can you name the cost?',
          interviewer: 'With path compression and union by rank, the amortised cost per operation grows like which very slowly growing function?',
          accepted: ['inverse ackermann', 'inverse ackermann function', 'alpha', 'ackermann', 'alpha n'],
          explanation:
            'It is the inverse Ackermann function, which is at most 4 or 5 for any input size you can store, so it is treated as effectively constant.',
        },
      ],
      takeaway:
        'Kahn for ordering and cycles, Dijkstra only for non-negative weights, and union-find for connectivity, with the amortised near-constant cost to back it up.',
    },

    // ───────────────────────── Binary search on the answer ─────────────────────────
    {
      id: 'dsa-binary-search-answer',
      title: 'Binary search on the answer',
      level: 'core',
      setup:
        'The interviewer gives you a capacity-planning problem that does not look like a search at first.',
      steps: [
        {
          id: 'dsa-binary-search-answer-1',
          kind: 'open',
          interviewer:
            'You have packages with weights that must ship in order within D days, and a ship with a fixed capacity per day. Find the minimum capacity that works. How do you recognise this as binary search and what are your bounds?',
          modelAnswer:
            "The signal is a question that asks for the minimum value satisfying a condition, plus a feasibility check that is monotonic: if capacity C works then any larger capacity also works. That lets me binary search over the answer space instead of over an array.\n\nBounds: the lower bound is the heaviest single package, since smaller can never ship it, and the upper bound is the sum of all weights, which ships everything in one day. The feasibility check walks the packages greedily, adding to the current day until the next one would exceed C, then starts a new day, and returns whether the days used is at most D. That is O(n).\n\nTotal cost is O(n log(sum)), which beats trying every capacity.\n\nThe implementation detail that bites people is the loop shape. For finding the first true I use `lo < hi`, set `hi = mid` when feasible and `lo = mid + 1` otherwise, and return `lo`. Mixing `lo <= hi` with `hi = mid` loops forever. I would also test D equal to 1, D equal to the number of packages, and a single package.",
          keyPoints: [
            'Monotonic feasibility is the signal',
            'Bounds: max weight to total weight',
            'Greedy O(n) check, O(n log(sum)) overall',
            'States the first-true loop shape and avoids the infinite loop',
            'Tests D = 1, D = n and a single package',
          ],
          code: {
            lang: 'typescript',
            source:
              'function canShip(weights: number[], days: number, cap: number): boolean {\n  let used = 1\n  let load = 0\n  for (const w of weights) {\n    if (load + w > cap) {\n      used++\n      load = 0\n    }\n    load += w\n  }\n  return used <= days\n}\n\nfunction minCapacity(weights: number[], days: number): number {\n  let lo = Math.max(...weights)\n  let hi = weights.reduce((a, b) => a + b, 0)\n  while (lo < hi) {\n    const mid = Math.floor((lo + hi) / 2)\n    if (canShip(weights, days, mid)) hi = mid\n    else lo = mid + 1\n  }\n  return lo\n}',
          },
        },
        {
          id: 'dsa-binary-search-answer-2',
          kind: 'code-bug',
          bridge: 'You mentioned the loop shape. Here it is wrong.',
          interviewer: 'This helper hangs on some inputs. Click the line responsible.',
          code: {
            lang: 'typescript',
            source:
              'function firstTrue(lo: number, hi: number, ok: (x: number) => boolean): number {\n  while (lo <= hi) {\n    const mid = Math.floor((lo + hi) / 2)\n    if (ok(mid)) hi = mid\n    else lo = mid + 1\n  }\n  return lo\n}',
          },
          bugLines: [2],
          explanation:
            'With hi = mid on success, once lo equals hi and ok is true the range never shrinks, so lo <= hi stays true forever. Use lo < hi, which stops at a single candidate, or use hi = mid - 1 with the inclusive form.',
          fixedSource:
            'function firstTrue(lo: number, hi: number, ok: (x: number) => boolean): number {\n  while (lo < hi) {\n    const mid = Math.floor((lo + hi) / 2)\n    if (ok(mid)) hi = mid\n    else lo = mid + 1\n  }\n  return lo\n}',
        },
        {
          id: 'dsa-binary-search-answer-3',
          kind: 'mcq',
          bridge: 'Good. What makes the technique valid in the first place?',
          interviewer: 'What property of the feasibility check must hold for binary search on the answer to be correct?',
          options: [
            {
              text: 'The input array must be sorted',
              why: 'You are searching the answer space, not the input, so the input order is irrelevant here.',
            },
            {
              text: 'The check must run in O(1)',
              why: 'A faster check helps, but correctness does not depend on it. The example check above is O(n).',
            },
            {
              text: 'The check must be monotonic: once it is true for a value it stays true for all larger values, or the reverse',
              why: 'Correct. A single boundary between infeasible and feasible values is what lets you discard half the range each step.',
            },
            {
              text: 'The answers must be integers',
              why: 'Real-valued answers also work with a fixed number of iterations or a tolerance, so integers are not required.',
            },
          ],
          answerIndex: 2,
        },
      ],
      takeaway:
        'Minimum value with a monotonic yes or no check means binary search on the answer. Fix the loop shape and the bounds before coding.',
    },

    // ───────────────────────── Backtracking and DP ─────────────────────────
    {
      id: 'dsa-backtracking-dp',
      title: 'Backtracking and dynamic programming',
      level: 'deep',
      setup:
        'The interviewer moves to problems where brute force is exponential and wants to hear how you spot the structure.',
      steps: [
        {
          id: 'dsa-backtracking-dp-1',
          kind: 'open',
          interviewer:
            'Given coin denominations and an amount, find the fewest coins that make the amount, or -1 if impossible. How do you recognise dynamic programming here, and how do you build it?',
          modelAnswer:
            "Two signals: optimal substructure, because the best way to make amount a uses the best way to make a minus some coin, and overlapping subproblems, because the naive recursion recomputes the same amounts exponentially many times. Greedy fails in general, for example coins 1, 3, 4 and amount 6.\n\nI define `dp[a]` as the fewest coins to make amount a, with `dp[0] = 0` and everything else initialised to a sentinel larger than any real answer, such as amount plus one. For each a I try every coin c with c at most a and take `dp[a - c] + 1`. The answer is `dp[amount]` unless it still equals the sentinel, then -1.\n\nTime is O(amount times number of coins) and space is O(amount). Top-down with memoisation is equivalent and easier to derive, but bottom-up avoids recursion depth issues.\n\nEdge cases: amount 0 returns 0, no coins, a coin larger than the amount, and using infinity incorrectly with arithmetic. I always state the recurrence and base case out loud before writing code, since that is what the interviewer is grading.",
          keyPoints: [
            'Identifies optimal substructure and overlapping subproblems',
            'Gives a counterexample showing greedy fails',
            'States state, recurrence and base case',
            'O(amount times coins) time, O(amount) space',
            'Covers amount 0, unreachable amounts and sentinel handling',
          ],
          code: {
            lang: 'python',
            source:
              'def coin_change(coins, amount):\n    inf = amount + 1\n    dp = [0] + [inf] * amount\n    for a in range(1, amount + 1):\n        for c in coins:\n            if c <= a:\n                dp[a] = min(dp[a], dp[a - c] + 1)\n    return dp[amount] if dp[amount] != inf else -1',
          },
        },
        {
          id: 'dsa-backtracking-dp-2',
          kind: 'code-fill',
          bridge: 'Good. Fill in the same table so I can see you hold the recurrence.',
          interviewer: 'Complete the recurrence and the unreachable check.',
          lang: 'python',
          template:
            'def coin_change(coins, amount):\n    inf = amount + 1\n    dp = [0] + [inf] * amount\n    for a in range(1, amount + 1):\n        for c in coins:\n            if c <= a:\n                dp[a] = min(dp[a], dp[a - ___] + ___)\n    return dp[amount] if dp[amount] != ___ else -1',
          blanks: [['c'], ['1'], ['inf', 'amount + 1', 'amount+1']],
          explanation:
            'Using coin c leaves a - c to make, plus one coin. If dp[amount] is still the sentinel, no combination reached it, so return -1.',
        },
        {
          id: 'dsa-backtracking-dp-3',
          kind: 'code-bug',
          bridge: 'Now backtracking, where the classic bug is aliasing.',
          interviewer: 'This subsets function returns a list of identical empty lists. Click the line.',
          code: {
            lang: 'python',
            source:
              'def subsets(nums):\n    res = []\n    path = []\n\n    def dfs(i):\n        if i == len(nums):\n            res.append(path)\n            return\n        dfs(i + 1)\n        path.append(nums[i])\n        dfs(i + 1)\n        path.pop()\n\n    dfs(0)\n    return res',
          },
          bugLines: [7],
          explanation:
            'path is one mutable list that is reused and mutated through the whole search. Appending it stores a reference, so by the end every entry is the same, now empty, list. Append a copy such as path[:] or list(path).',
          fixedSource:
            'def subsets(nums):\n    res = []\n    path = []\n\n    def dfs(i):\n        if i == len(nums):\n            res.append(path[:])\n            return\n        dfs(i + 1)\n        path.append(nums[i])\n        dfs(i + 1)\n        path.pop()\n\n    dfs(0)\n    return res',
        },
        {
          id: 'dsa-backtracking-dp-4',
          kind: 'mcq',
          bridge: 'Good. To finish, give me the size of the work.',
          interviewer: 'What is the time complexity of the bottom-up coin change with n coins and a target amount A?',
          options: [
            {
              text: 'O(2^A)',
              why: 'That is the naive recursion without memoisation. The table collapses it to polynomial work.',
            },
            {
              text: 'O(A times n)',
              why: 'Correct. There are A subproblems, each tries up to n coins in constant time.',
            },
            {
              text: 'O(A log n)',
              why: 'Nothing in the table fill halves the work. Every coin is tried for each amount.',
            },
            {
              text: 'O(n) because greedy picks the largest coin',
              why: 'Greedy is not correct for arbitrary coin sets, and the DP does not use it.',
            },
          ],
          answerIndex: 1,
        },
      ],
      takeaway:
        'State the DP state, recurrence and base case aloud. For backtracking, snapshot the path when recording a result.',
    },

    // ───────────────────────── Intervals ─────────────────────────
    {
      id: 'dsa-intervals',
      title: 'Intervals and sweep line',
      level: 'warmup',
      setup:
        'The interviewer uses scheduling scenarios such as maintenance windows and meeting rooms.',
      steps: [
        {
          id: 'dsa-intervals-1',
          kind: 'open',
          interviewer:
            'You have a list of maintenance windows as start and end times, some overlapping. Merge them into the smallest set of non-overlapping windows. What is your approach, and what do you do with windows that merely touch?',
          modelAnswer:
            "I sort by start time, then sweep once, keeping an output list. For each interval, if it starts at or before the end of the last merged one, they overlap, so I extend the last end to the larger of the two ends. Otherwise I append a new interval. Sorting dominates, so it is O(n log n) time and O(n) space for the output.\n\nThe subtle line is the extension. I must take the maximum of the ends, not just overwrite, because a long window can fully contain a shorter one: merging [1, 10] with [2, 3] must stay [1, 10].\n\nTouching windows like [1, 2] and [2, 3] depend on the domain. If endpoints are inclusive, as with whole-minute maintenance windows, they merge; with half-open ranges they do not overlap. I would ask and state my choice by using `<=` or `<` deliberately.\n\nOther edge cases: an empty list, a single interval, unsorted input, and mutating the caller's data. For counting how many windows overlap at once, such as meeting rooms, I switch to a sweep line over start and end events or a min-heap of end times.",
          keyPoints: [
            'Sort by start, then a single sweep',
            'Extends with the max of ends, not overwrite',
            'States the O(n log n) cost from sorting',
            'Asks whether touching intervals merge, and picks the comparison deliberately',
            'Mentions sweep line or heap for concurrent overlaps',
          ],
          code: {
            lang: 'python',
            source:
              'def merge(intervals):\n    out = []\n    for start, end in sorted(intervals):\n        if out and start <= out[-1][1]:\n            out[-1][1] = max(out[-1][1], end)\n        else:\n            out.append([start, end])\n    return out',
          },
        },
        {
          id: 'dsa-intervals-2',
          kind: 'code-bug',
          bridge: 'Good. Here is the variant people write when rushing.',
          interviewer: 'This returns [[1, 3]] for [[1, 10], [2, 3]]. Click the line.',
          code: {
            lang: 'python',
            source:
              'def merge(intervals):\n    out = []\n    for start, end in sorted(intervals):\n        if out and start <= out[-1][1]:\n            out[-1][1] = end\n        else:\n            out.append([start, end])\n    return out',
          },
          bugLines: [5],
          explanation:
            'Overwriting the end shrinks the merged interval when the new one is contained in it. The end must be the maximum of the two.',
          fixedSource:
            'def merge(intervals):\n    out = []\n    for start, end in sorted(intervals):\n        if out and start <= out[-1][1]:\n            out[-1][1] = max(out[-1][1], end)\n        else:\n            out.append([start, end])\n    return out',
        },
        {
          id: 'dsa-intervals-3',
          kind: 'oneword',
          bridge: 'Good. Now the question about how many overlap at the same time.',
          interviewer: 'To find the maximum number of simultaneous meetings, you turn each interval into a +1 event at start and a -1 event at end, sort them, and scan with a running counter. What is this technique called?',
          accepted: ['sweep line', 'sweepline', 'line sweep', 'sweep'],
          explanation:
            'It is a sweep line. Sort events by time, process ends before starts at equal times if touching should not count as overlap, and track the maximum running count.',
        },
      ],
      takeaway:
        'Sort by start, extend with max, and decide about touching endpoints on purpose. Use a sweep line for concurrency counts.',
    },

    // ───────────────────────── LRU cache ─────────────────────────
    {
      id: 'dsa-lru-cache',
      title: 'LRU cache',
      level: 'core',
      setup:
        'A classic design-with-code question. The interviewer cares about O(1) operations and whether you know the library shortcut.',
      steps: [
        {
          id: 'dsa-lru-cache-1',
          kind: 'open',
          interviewer:
            'Implement an LRU cache with get and put, both O(1). How do you build it, and what would change if several threads use it?',
          modelAnswer:
            "I need O(1) lookup and O(1) reordering by recency. A hash map alone gives lookup but not ordering, and a list alone gives ordering but O(n) lookup. So the textbook answer is a hash map from key to node, plus a doubly linked list ordered by recency. Get moves the node to the front, put inserts at the front and, if over capacity, removes the tail node and its map entry. Sentinel head and tail nodes remove the null-edge cases.\n\nIn practice I would use the language's ordered map. In Python that is `OrderedDict` with `move_to_end` and `popitem(last=False)`; in JavaScript a `Map` keeps insertion order, so delete and re-set moves a key to the end. I would say that out loud, then offer to write the linked list version if they want to see it.\n\nWith threads, get also mutates the order, so even reads need a lock. A single mutex is simplest; if contention shows up I would shard the cache by key hash. Edge cases: capacity of zero, updating an existing key must not grow the size, and a get on a missing key must not change anything. For production I would add a TTL and hit-rate metrics.",
          keyPoints: [
            'Hash map plus doubly linked list gives O(1)',
            'Get also updates recency, put evicts the least recent',
            'Knows OrderedDict or Map as the practical shortcut',
            'Notes that reads mutate, so thread safety needs a lock or sharding',
            'Covers capacity 0, updating an existing key, and TTL',
          ],
          code: {
            lang: 'python',
            source:
              'from collections import OrderedDict\nfrom threading import Lock\n\n\nclass LRUCache:\n    def __init__(self, capacity):\n        self.capacity = capacity\n        self.data = OrderedDict()\n        self.lock = Lock()\n\n    def get(self, key):\n        with self.lock:\n            if key not in self.data:\n                return -1\n            self.data.move_to_end(key)\n            return self.data[key]\n\n    def put(self, key, value):\n        with self.lock:\n            self.data[key] = value\n            self.data.move_to_end(key)\n            if len(self.data) > self.capacity:\n                self.data.popitem(last=False)',
          },
        },
        {
          id: 'dsa-lru-cache-2',
          kind: 'code-bug',
          bridge: 'Good. Here is a version that passes the happy-path tests but is not really LRU.',
          interviewer: 'Click the line that makes this behave like FIFO instead of LRU.',
          code: {
            lang: 'python',
            source:
              'from collections import OrderedDict\n\n\nclass LRUCache:\n    def __init__(self, capacity):\n        self.capacity = capacity\n        self.data = OrderedDict()\n\n    def get(self, key):\n        if key not in self.data:\n            return -1\n        return self.data[key]\n\n    def put(self, key, value):\n        self.data[key] = value\n        self.data.move_to_end(key)\n        if len(self.data) > self.capacity:\n            self.data.popitem(last=False)',
          },
          bugLines: [12],
          explanation:
            'A read does not refresh recency, so frequently read keys still get evicted by insertion order. get must call move_to_end(key) before returning.',
          fixedSource:
            'from collections import OrderedDict\n\n\nclass LRUCache:\n    def __init__(self, capacity):\n        self.capacity = capacity\n        self.data = OrderedDict()\n\n    def get(self, key):\n        if key not in self.data:\n            return -1\n        self.data.move_to_end(key)\n        return self.data[key]\n\n    def put(self, key, value):\n        self.data[key] = value\n        self.data.move_to_end(key)\n        if len(self.data) > self.capacity:\n            self.data.popitem(last=False)',
        },
        {
          id: 'dsa-lru-cache-3',
          kind: 'code-fill',
          bridge: 'Right. Same idea in TypeScript, relying on Map insertion order.',
          interviewer: 'Fill in the two blanks.',
          lang: 'typescript',
          template:
            'class LRU<K, V> {\n  private map = new Map<K, V>()\n  constructor(private capacity: number) {}\n\n  get(key: K): V | undefined {\n    if (!this.map.has(key)) return undefined\n    const value = this.map.get(key) as V\n    this.map.___(key)\n    this.map.set(key, value)\n    return value\n  }\n\n  put(key: K, value: V): void {\n    this.map.delete(key)\n    this.map.set(key, value)\n    if (this.map.size > this.capacity) {\n      const oldest = this.map.keys().next().___ as K\n      this.map.delete(oldest)\n    }\n  }\n}',
          blanks: [['delete'], ['value']],
          explanation:
            'Deleting and re-setting a key moves it to the end of the Map insertion order, which marks it most recently used. The first key from the iterator is the oldest, so its value property is the eviction candidate.',
        },
      ],
      takeaway:
        'Hash map plus recency order, with reads counting as use. Name the library shortcut and the thread-safety cost.',
    },

    // ───────────────────────── Rate limiter ─────────────────────────
    {
      id: 'dsa-rate-limiter',
      title: 'Rate limiter',
      level: 'core',
      setup:
        'You are asked to implement a per-client rate limiter for an internal API, first in memory and then discuss scaling it.',
      steps: [
        {
          id: 'dsa-rate-limiter-1',
          kind: 'open',
          interviewer:
            'Design a per-client rate limiter allowing 100 requests per minute with some burst tolerance. Compare the algorithms, pick one, and tell me how it works across many servers.',
          modelAnswer:
            "There are three common choices. A fixed window counter is simplest, but a client can send 100 requests at the end of one window and 100 at the start of the next, so double the intended rate across the boundary. A sliding window log is exact but stores a timestamp per request, which costs memory. A token bucket stores just a token count and a last-refill time per client, allows bursts up to the bucket capacity, and enforces the average rate. I would pick the token bucket.\n\nOn each request I compute elapsed time, add `elapsed * rate` tokens capped at capacity, update the timestamp, and allow the request if at least one token is available. Per client that is O(1) time and memory. I would use a monotonic clock and inject it so tests do not sleep.\n\nAcross servers, the state must be shared. I would keep it in Redis and run the refill-and-take logic in a Lua script so it is atomic; otherwise two servers race on the same bucket. The cost is a network hop per request and Redis becoming a dependency, so I would decide whether to fail open or closed if it is down.\n\nI would return 429 with a Retry-After header, and expire idle buckets to bound memory.",
          keyPoints: [
            'Compares fixed window, sliding log and token bucket',
            'Calls out the boundary burst in fixed windows',
            'Token bucket refill cap, monotonic clock, injectable clock',
            'Shared state in Redis with an atomic script',
            'Decides fail-open versus fail-closed, 429 with Retry-After',
          ],
          code: {
            lang: 'typescript',
            source:
              'class TokenBucket {\n  private tokens: number\n  private last: number\n\n  constructor(\n    private ratePerSec: number,\n    private capacity: number,\n    private now: () => number,\n  ) {\n    this.tokens = capacity\n    this.last = now()\n  }\n\n  allow(): boolean {\n    const t = this.now()\n    const elapsedSec = (t - this.last) / 1000\n    this.tokens = Math.min(this.capacity, this.tokens + elapsedSec * this.ratePerSec)\n    this.last = t\n    if (this.tokens < 1) return false\n    this.tokens -= 1\n    return true\n  }\n}',
          },
        },
        {
          id: 'dsa-rate-limiter-2',
          kind: 'oneword',
          bridge: 'Good. A detail on time itself.',
          interviewer: 'In Python, which kind of clock, via time.monotonic(), should you use for measuring elapsed time in a limiter so that system clock adjustments cannot break it?',
          accepted: ['monotonic', 'monotonic clock', 'time.monotonic'],
          explanation:
            'A monotonic clock never goes backwards and is unaffected by NTP or manual wall-clock changes, so elapsed-time maths stays valid. Wall-clock time can jump and produce negative or huge refills.',
        },
        {
          id: 'dsa-rate-limiter-3',
          kind: 'code-bug',
          bridge: 'Now a Python version a colleague wrote. It occasionally lets a huge burst through after a quiet period.',
          interviewer: 'Click the buggy line.',
          code: {
            lang: 'python',
            source:
              'import time\n\n\nclass TokenBucket:\n    def __init__(self, rate, capacity):\n        self.rate = rate\n        self.capacity = capacity\n        self.tokens = capacity\n        self.last = time.monotonic()\n\n    def allow(self):\n        now = time.monotonic()\n        self.tokens += (now - self.last) * self.rate\n        self.last = now\n        if self.tokens >= 1:\n            self.tokens -= 1\n            return True\n        return False',
          },
          bugLines: [13],
          explanation:
            'Tokens accumulate without a cap, so after a long idle period the bucket holds far more than capacity and permits an unbounded burst. Cap the refill with min(self.capacity, ...).',
          fixedSource:
            'import time\n\n\nclass TokenBucket:\n    def __init__(self, rate, capacity):\n        self.rate = rate\n        self.capacity = capacity\n        self.tokens = capacity\n        self.last = time.monotonic()\n\n    def allow(self):\n        now = time.monotonic()\n        self.tokens = min(self.capacity, self.tokens + (now - self.last) * self.rate)\n        self.last = now\n        if self.tokens >= 1:\n            self.tokens -= 1\n            return True\n        return False',
        },
      ],
      takeaway:
        'Token bucket gives burst plus average rate in O(1) per client. Cap the refill, use a monotonic clock, and make shared state atomic.',
    },

    // ───────────────────────── Log parsing ─────────────────────────
    {
      id: 'dsa-log-parsing',
      title: 'Log parsing and text processing',
      level: 'warmup',
      setup:
        'The infra interview replaces pure LeetCode with a scripting exercise on a web access log.',
      steps: [
        {
          id: 'dsa-log-parsing-1',
          kind: 'open',
          interviewer:
            'Here is a 20 GB access log in combined format. Find the ten client IPs with the most 5xx responses. How do you do it, what goes wrong with real logs, and what would you do in plain shell?',
          modelAnswer:
            "First I clarify the format and the scale. 20 GB does not fit comfortably in memory, so I stream the file line by line with a generator and keep only a counter keyed by IP, which is bounded by the number of distinct IPs, not the file size.\n\nFor each line I split on whitespace and read the status field. Splitting is faster and simpler than a regex for a fixed format, but quoted fields such as the request line and user agent contain spaces, so I would pick fields by position from the left only. Real logs have malformed lines, truncated writes and IPv6 addresses, so I wrap parsing defensively, count the bad lines, and report that number rather than crash or silently drop them.\n\nFinally `heapq.nlargest(10, counter.items(), key=...)` gives the top ten in O(m log 10) for m distinct IPs, instead of sorting everything.\n\nIn the shell I would use `awk` to filter status 500 to 599, then `sort | uniq -c | sort -rn | head`. It is fine for ad hoc work, but the Python version is testable and handles bad lines explicitly. If the log were rotating or compressed I would read with `gzip.open` in text mode.",
          keyPoints: [
            'Streams line by line, memory bounded by distinct keys',
            'Handles malformed lines and counts them',
            'Uses heapq.nlargest instead of a full sort',
            'Knows the shell pipeline equivalent',
            'Mentions compressed or rotated logs',
          ],
          code: {
            lang: 'python',
            source:
              'import heapq\nfrom collections import Counter\n\n\ndef top_5xx_ips(path, n=10):\n    counts = Counter()\n    bad = 0\n    with open(path, errors="replace") as f:\n        for line in f:\n            parts = line.split()\n            if len(parts) < 9 or not parts[8].isdigit():\n                bad += 1\n                continue\n            if parts[8].startswith("5"):\n                counts[parts[0]] += 1\n    return heapq.nlargest(n, counts.items(), key=lambda kv: kv[1]), bad',
          },
        },
        {
          id: 'dsa-log-parsing-2',
          kind: 'mcq',
          bridge: 'Good. Let me push on the scale assumption.',
          interviewer: 'The log has hundreds of millions of distinct client IPs, and the Counter itself no longer fits in memory. What is the most sensible next step?',
          options: [
            {
              text: 'Load the whole file with read() and sort the lines',
              why: 'This needs the entire file in memory, which is the exact constraint you are already violating.',
            },
            {
              text: 'Partition by hash of the IP into several files, count each partition separately, then merge the top results',
              why: 'Correct. Hash partitioning guarantees each IP lands in exactly one partition, so partitions can be counted independently within memory and their top-k merged. An external sort and count is the other classic route.',
            },
            {
              text: 'Keep only the first million IPs seen',
              why: 'Truncating the key space produces wrong counts, since an IP seen later could be the top offender.',
            },
            {
              text: 'Use a bigger recursion limit',
              why: 'Recursion plays no part in counting, so this does not change memory use.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'dsa-log-parsing-3',
          kind: 'code-bug',
          bridge: 'Good. Here is a helper from a teammate that mysteriously reports old errors on later calls.',
          interviewer: 'Click the buggy line.',
          code: {
            lang: 'python',
            source:
              'def parse_line(line, errors=[]):\n    parts = line.split()\n    if len(parts) < 9 or not parts[8].isdigit():\n        errors.append(line)\n        return None\n    return parts[0], int(parts[8])',
          },
          bugLines: [1],
          explanation:
            'A default argument is evaluated once at definition time, so the same list is shared across every call that omits it and errors accumulate across unrelated runs. Default to None and create a new list inside.',
          fixedSource:
            'def parse_line(line, errors=None):\n    if errors is None:\n        errors = []\n    parts = line.split()\n    if len(parts) < 9 or not parts[8].isdigit():\n        errors.append(line)\n        return None\n    return parts[0], int(parts[8])',
        },
        {
          id: 'dsa-log-parsing-4',
          kind: 'oneword',
          bridge: 'Right. Back to the shell for a moment.',
          interviewer: 'In the pipeline sort | ___ -c | sort -rn | head, which command counts consecutive duplicate lines?',
          accepted: ['uniq'],
          explanation:
            'uniq -c prefixes each run of identical adjacent lines with its count. It only collapses adjacent duplicates, which is why the input must be sorted first.',
        },
      ],
      takeaway:
        'Stream, count with a bounded structure, report malformed input, and never use mutable defaults. Know the shell one-liner for quick checks.',
    },

    // ───────────────────────── Retries and concurrency ─────────────────────────
    {
      id: 'dsa-retries-concurrency',
      title: 'Retries, backoff and bounded concurrency',
      level: 'deep',
      setup:
        'The scripting exercise continues: bulk-call a flaky API from a script without overloading it.',
      steps: [
        {
          id: 'dsa-retries-concurrency-1',
          kind: 'open',
          interviewer:
            'You must call an API for 5,000 resources. It rate-limits you and fails occasionally. Write the script in outline: how do you handle concurrency, retries and failures, and what do you report at the end?',
          modelAnswer:
            "I would bound concurrency with a semaphore, say 10 in flight, rather than firing 5,000 requests at once. Async I/O suits this because the work is network-bound, and a thread pool is a fine alternative if the client library is blocking.\n\nFor retries I would retry only transient failures: timeouts, connection resets, 429 and 5xx responses. I would not retry other 4xx errors such as 400 or 404, since they will fail the same way. I use exponential backoff with full jitter, a random delay between zero and a doubling cap, so clients that failed together do not retry together. If the server sends a Retry-After header, I honour it. I also cap the attempts, because unbounded retries turn a brief outage into a retry storm.\n\nOne safety point is idempotency. Retrying a GET is safe; retrying a POST that may have succeeded can duplicate work, so I would use an idempotency key or only retry calls I know are safe.\n\nAt the end I report succeeded, failed after retries with reasons, and the count of retried calls, return a non-zero exit code on failures, and make the script resumable by skipping resources already done.",
          keyPoints: [
            'Bounded concurrency with a semaphore or pool',
            'Retries only transient errors, honours Retry-After',
            'Exponential backoff with jitter and an attempt cap',
            'Idempotency concerns for non-GET calls',
            'Reports results, exit code, and resumability',
          ],
          code: {
            lang: 'python',
            source:
              'import asyncio\nimport random\n\nTRANSIENT = {429, 500, 502, 503, 504}\n\n\nasync def call_with_retry(do_call, attempts=5, base=0.2):\n    for attempt in range(attempts):\n        status, body = await do_call()\n        if status < 400:\n            return body\n        if status not in TRANSIENT or attempt == attempts - 1:\n            raise RuntimeError(f"failed with {status}")\n        await asyncio.sleep(random.uniform(0, base * 2**attempt))\n\n\nasync def run_all(items, do_call_for, limit=10):\n    sem = asyncio.Semaphore(limit)\n\n    async def one(item):\n        async with sem:\n            return await call_with_retry(lambda: do_call_for(item))\n\n    return await asyncio.gather(*(one(i) for i in items), return_exceptions=True)',
          },
        },
        {
          id: 'dsa-retries-concurrency-2',
          kind: 'code-fill',
          bridge: 'Good. Show me the backoff in TypeScript with the jitter.',
          interviewer: 'Fill in the full-jitter delay calculation.',
          lang: 'typescript',
          template:
            'async function withRetry<T>(fn: () => Promise<T>, attempts = 5, baseMs = 200): Promise<T> {\n  for (let attempt = 0; ; attempt++) {\n    try {\n      return await fn()\n    } catch (err) {\n      if (attempt >= attempts - 1) throw err\n      const cap = baseMs * 2 ** attempt\n      const delay = Math.random() * ___\n      await new Promise((resolve) => setTimeout(resolve, ___))\n    }\n  }\n}',
          blanks: [['cap'], ['delay']],
          explanation:
            'Full jitter picks a random delay between zero and the exponentially growing cap, which spreads retries and avoids synchronised bursts. The computed delay is what we wait on.',
        },
        {
          id: 'dsa-retries-concurrency-3',
          kind: 'code-bug',
          bridge: 'Now a version where the concurrency limit has no effect.',
          interviewer: 'This script takes as long as running every call one by one. Click the line.',
          code: {
            lang: 'python',
            source:
              'import asyncio\n\n\nasync def fetch_all(urls, fetch, limit=10):\n    sem = asyncio.Semaphore(limit)\n\n    async def one(url):\n        async with sem:\n            return await fetch(url)\n\n    return [await one(u) for u in urls]',
          },
          bugLines: [11],
          explanation:
            'Awaiting each call inside the comprehension runs them strictly in sequence, so the semaphore never has more than one holder. Create all the coroutines and use asyncio.gather so up to limit run concurrently.',
          fixedSource:
            'import asyncio\n\n\nasync def fetch_all(urls, fetch, limit=10):\n    sem = asyncio.Semaphore(limit)\n\n    async def one(url):\n        async with sem:\n            return await fetch(url)\n\n    return await asyncio.gather(*(one(u) for u in urls))',
        },
        {
          id: 'dsa-retries-concurrency-4',
          kind: 'mcq',
          bridge: 'Good. Which failures would you actually retry?',
          interviewer: 'Which of these is the best candidate for an automatic retry in a bulk script?',
          options: [
            {
              text: 'A 404 response for a resource id you generated',
              why: 'The resource is missing, and asking again will return the same answer. It needs a decision, not a retry.',
            },
            {
              text: 'A 400 caused by a malformed payload',
              why: 'The request itself is invalid, so every retry will fail identically and waste quota.',
            },
            {
              text: 'A 429 with a Retry-After header',
              why: 'Correct. The server says to try again later and tells you when, so wait that long, with a cap on attempts.',
            },
            {
              text: 'A 401 because the API key is wrong',
              why: 'Bad credentials will not fix themselves, so retrying only produces repeated failures.',
            },
          ],
          answerIndex: 2,
        },
      ],
      takeaway:
        'Bound concurrency, retry only transient errors with jittered backoff and an attempt cap, respect idempotency, and report outcomes.',
    },

    // ───────────────────────── Trees, tries and linked lists ─────────────────────────
    {
      id: 'dsa-trees-tries-lists',
      title: 'Tries, trees and linked lists',
      level: 'core',
      setup:
        'A grab bag of structure questions that tends to appear when the interviewer wants breadth after the main problem.',
      steps: [
        {
          id: 'dsa-trees-tries-lists-1',
          kind: 'open',
          interviewer:
            'You are building command autocomplete for an internal CLI with a few hundred thousand known commands. Would you use a trie, and how does it compare with a sorted list or a hash set?',
          modelAnswer:
            "A trie stores strings by shared prefixes, with one node per character and an end-of-word marker. Inserting or looking up a word costs O(L) in the word length, independent of how many words are stored, and listing everything under a prefix means walking to that prefix node and then traversing its subtree.\n\nA hash set gives O(L) exact lookup but cannot answer prefix queries without scanning everything. A sorted list can answer prefix queries with two binary searches, O(L log n) comparisons, and it is far more compact and cache-friendly. Honestly, for a few hundred thousand commands, a sorted array with binary search is the pragmatic choice: simple, small and fast.\n\nI would pick a trie when I need incremental per-keystroke lookups, shared-prefix structure such as routing tables, or frequent insertions, because each keystroke just advances one node. The cost is memory: a node per character with a child map, so a compact radix tree helps.\n\nEdge cases: the empty prefix, a word that is a prefix of another, case sensitivity, and Unicode. I would also cap the number of suggestions returned so a short prefix does not walk the whole subtree.",
          keyPoints: [
            'Explains the trie shape and O(L) operations',
            'Compares with hash set and sorted list honestly',
            'Gives a pragmatic recommendation for the given scale',
            'Notes memory cost and radix tree compression',
            'Edge cases: empty prefix, word as prefix of another, result cap',
          ],
          code: {
            lang: 'python',
            source:
              'class TrieNode:\n    def __init__(self):\n        self.children = {}\n        self.is_word = False\n\n\nclass Trie:\n    def __init__(self):\n        self.root = TrieNode()\n\n    def insert(self, word):\n        node = self.root\n        for ch in word:\n            node = node.children.setdefault(ch, TrieNode())\n        node.is_word = True\n\n    def with_prefix(self, prefix, limit=10):\n        node = self.root\n        for ch in prefix:\n            if ch not in node.children:\n                return []\n            node = node.children[ch]\n        out = []\n        stack = [(node, prefix)]\n        while stack and len(out) < limit:\n            cur, text = stack.pop()\n            if cur.is_word:\n                out.append(text)\n            for ch, child in cur.children.items():\n                stack.append((child, text + ch))\n        return out',
          },
        },
        {
          id: 'dsa-trees-tries-lists-2',
          kind: 'oneword',
          bridge: 'Fair. Moving to binary search trees.',
          interviewer: 'Which traversal order of a binary search tree visits the values in sorted order?',
          accepted: ['in-order', 'inorder', 'in order'],
          explanation:
            'In-order visits left subtree, node, then right subtree. In a valid BST every left value is smaller and every right value is larger, so the visit order is ascending.',
        },
        {
          id: 'dsa-trees-tries-lists-3',
          kind: 'code-bug',
          bridge: 'So a validator should be simple. This one passes small tests.',
          interviewer: 'It wrongly accepts a tree with root 5, right child 10 and 10 having a left child 3. Click the line.',
          code: {
            lang: 'python',
            source:
              'def is_bst(node, lo=float("-inf"), hi=float("inf")):\n    if node is None:\n        return True\n    if not (lo < node.val < hi):\n        return False\n    return is_bst(node.left, lo, node.val) and is_bst(node.right, lo, hi)',
          },
          bugLines: [6],
          explanation:
            'The right subtree call forgets to raise the lower bound to node.val, so a value like 3 under the right child is only compared with its parent. Each subtree must inherit the tightened bound: is_bst(node.right, node.val, hi).',
          fixedSource:
            'def is_bst(node, lo=float("-inf"), hi=float("inf")):\n    if node is None:\n        return True\n    if not (lo < node.val < hi):\n        return False\n    return is_bst(node.left, lo, node.val) and is_bst(node.right, node.val, hi)',
        },
        {
          id: 'dsa-trees-tries-lists-4',
          kind: 'code-fill',
          bridge: 'Good. Finally linked lists and the O(1) space trick.',
          interviewer: 'Complete Floyd cycle detection.',
          lang: 'python',
          template:
            'def has_cycle(head):\n    slow = fast = head\n    while fast and fast.___:\n        slow = slow.next\n        fast = fast.next.___\n        if slow is ___:\n            return True\n    return False',
          blanks: [['next'], ['next'], ['fast']],
          explanation:
            'Fast advances two nodes per step and slow one, so the loop guard needs both fast and fast.next to be non-null. If there is a cycle the two pointers eventually meet, so the identity check compares slow with fast. Space is O(1).',
        },
      ],
      takeaway:
        'Choose structures by the access pattern and scale, pass bounds down a BST, and use two pointers for O(1) space on lists.',
    },

    // ───────────────────────── Explaining out loud ─────────────────────────
    {
      id: 'dsa-explain-out-loud',
      title: 'Explaining your approach out loud',
      level: 'warmup',
      setup:
        'The interviewer says up front that communication is graded as much as correctness, and gives you a problem you have not seen before.',
      steps: [
        {
          id: 'dsa-explain-out-loud-1',
          kind: 'open',
          interviewer:
            'You get a problem you have never seen and your mind goes blank for a moment. Walk me through exactly what you do and say in the first five minutes and in the last five.',
          modelAnswer:
            "In the first minutes I do not code. I restate the problem in my own words, ask about input size, value ranges, duplicates, empty input, sorted or not, and what to return when there is no answer. Then I work a small example by hand, out loud, because patterns usually appear when I trace one.\n\nNext I state the brute force and its complexity, even if it is poor. That gives a correct baseline and something to improve, and it shows the interviewer I can reason about cost. Then I name the bottleneck and the technique that removes it, such as a hash map, two pointers or sorting, and give the target complexity before I write a line.\n\nIf I am stuck, I say so and narrate what I have tried, which invites a hint and shows how I think.\n\nIn the last five minutes I do not just stop typing. I trace my code on the example and on one edge case, state time and space complexity, name what I would test, and mention a trade-off, for example more memory for speed. If time is short I say what I would do next instead of silently leaving a gap.",
          keyPoints: [
            'Clarifies constraints and edge cases before coding',
            'Works a small example aloud',
            'States brute force first, then the bottleneck and the improvement',
            'Narrates when stuck instead of going silent',
            'Closes by tracing, stating complexity, and naming tests and trade-offs',
          ],
        },
        {
          id: 'dsa-explain-out-loud-2',
          kind: 'mcq',
          bridge: 'Good. Now a specific moment: you realise your approach has a flaw halfway through coding.',
          interviewer: 'What is the strongest way to handle that?',
          options: [
            {
              text: 'Keep going silently and hope the tests pass',
              why: 'Silence hides your reasoning and leaves a known flaw in place. Interviewers mostly assess how you respond to a problem.',
            },
            {
              text: 'Stop, say what you noticed and which case breaks, propose the fix, and continue',
              why: 'Correct. Catching your own bug and narrating the repair shows debugging skill, honesty and control.',
            },
            {
              text: 'Delete everything and restart without comment',
              why: 'Restarting may be right, but doing it silently wastes time and loses the interviewer, so explain your reasoning first.',
            },
            {
              text: 'Ask the interviewer to give the answer',
              why: 'Hints are fine after you have shown your attempt, but asking first skips the part where you demonstrate problem solving.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'dsa-explain-out-loud-3',
          kind: 'oneword',
          bridge: 'Agreed. Last, a vocabulary check.',
          interviewer: 'What do you call the simple, usually slow first solution that you state before optimising?',
          accepted: ['brute force', 'brute-force', 'bruteforce', 'naive', 'naive solution'],
          explanation:
            'The brute force solution gives a correct baseline and a complexity to beat. Stating it early earns credit even before you find the optimal approach.',
        },
      ],
      takeaway:
        'Clarify, example, brute force, optimise, then code and verify aloud. Narration is part of the answer.',
    },
    {
      id: 'dsa-prefix-sums',
      title: 'Prefix sums and hash maps',
      level: 'core',
      setup:
        'The interviewer follows the window problem with a variant where negative numbers are allowed, which is the usual trap.',
      steps: [
        {
          id: 'dsa-prefix-sums-1',
          kind: 'open',
          interviewer:
            'Count the contiguous subarrays of an integer array that sum to k, where values can be negative. Why does a sliding window fail here, and what do you use instead?',
          modelAnswer:
            "A sliding window needs the sum to move in a known direction when I grow or shrink it. With negatives, growing the window can lower the sum, so I cannot tell when to move the left edge. That rules it out.\n\nThe tool is prefix sums. If `prefix[j] - prefix[i] == k`, then the subarray between i and j sums to k. So while scanning I keep a running total and a hash map of how many times each prefix value has occurred. At each position I add `counts[total - k]` to the answer, then record the current total. One pass, O(n) time, O(n) space. Brute force is O(n squared), or O(n cubed) if you re-sum.\n\nThe detail that fails most candidates is seeding the map with `{0: 1}`, which represents the empty prefix. Without it, subarrays that start at index zero are missed. I also record the total after looking up, not before, so I never pair an element with itself when k is zero.\n\nI would test: a single element equal to k, k equal to zero, all zeros, which gives many overlaps, and negatives that bring the sum back to a previous value. The same trick, with a map of first-seen index, solves the longest subarray with sum k.",
          keyPoints: [
            'Sliding window needs a monotonic sum, which negatives break',
            'Prefix sum difference equals k, counted with a hash map',
            'Seeds the map with {0: 1}',
            'Looks up before recording the current total',
            'O(n) time and space, with edge cases for k = 0 and all zeros',
          ],
          code: {
            lang: 'python',
            source:
              'def subarray_sum(nums, k):\n    counts = {0: 1}\n    total = ans = 0\n    for n in nums:\n        total += n\n        ans += counts.get(total - k, 0)\n        counts[total] = counts.get(total, 0) + 1\n    return ans',
          },
        },
        {
          id: 'dsa-prefix-sums-2',
          kind: 'code-bug',
          bridge: 'Good, you named the seed. Here is the version that skips it.',
          interviewer: 'subarray_sum([3], 3) should be 1 but returns 0. Click the line.',
          code: {
            lang: 'python',
            source:
              'def subarray_sum(nums, k):\n    counts = {}\n    total = ans = 0\n    for n in nums:\n        total += n\n        ans += counts.get(total - k, 0)\n        counts[total] = counts.get(total, 0) + 1\n    return ans',
          },
          bugLines: [2],
          explanation:
            'The empty prefix with sum 0 is missing from the map, so any subarray that starts at index 0 has no earlier prefix to pair with. Seed it with {0: 1}.',
          fixedSource:
            'def subarray_sum(nums, k):\n    counts = {0: 1}\n    total = ans = 0\n    for n in nums:\n        total += n\n        ans += counts.get(total - k, 0)\n        counts[total] = counts.get(total, 0) + 1\n    return ans',
        },
        {
          id: 'dsa-prefix-sums-3',
          kind: 'code-fill',
          bridge: 'Right. Now the lookup itself.',
          interviewer: 'Fill in the key to look up and the line that records the prefix.',
          lang: 'python',
          template:
            'for n in nums:\n    total += n\n    ans += counts.get(___, 0)\n    counts[___] = counts.get(total, 0) + 1',
          blanks: [['total - k', 'total-k'], ['total']],
          explanation:
            'If an earlier prefix equals total - k, the elements between it and here sum to k. The current total is recorded only after the lookup so an element is never paired with itself.',
        },
      ],
      takeaway: 'Negatives break windows. Use prefix sums with a count map, seed the empty prefix, and look up before you record.',
    },

    {
      id: 'dsa-hidden-costs',
      title: 'Hidden costs that break your complexity claim',
      level: 'core',
      setup:
        'The interviewer says your algorithm is O(n) on paper and asks why your solution times out on large input.',
      steps: [
        {
          id: 'dsa-hidden-costs-1',
          kind: 'open',
          interviewer:
            'Your BFS is O(V + E) on the whiteboard, but the real code times out on a million nodes. What standard-library operations do you check first for hidden linear costs?',
          modelAnswer:
            "I check the operations that look constant but are not. In Python, `list.pop(0)` and `list.insert(0, x)` shift every element, so using a list as a queue makes BFS quadratic. The fix is `collections.deque` with `popleft`. `x in some_list` is a linear scan, so membership checks belong on a set or dict. Slicing, `s[i:]`, copies, so a recursive function that slices its input is quadratic in disguise, and I pass indices instead. Repeated string concatenation in a loop can be quadratic as well, since CPython only sometimes optimises it, so I collect parts and use `''.join`.\n\nIn JavaScript, `array.shift()` is linear in most engines for big arrays, spreading into a new array on every iteration, `[...acc, x]` in a reduce, is quadratic, and `indexOf` and `includes` are linear. Using `Object` or `Map` for lookups fixes the membership case.\n\nThen constants: building tuples or objects per node, recursion depth limits, and keeping a visited set of strings instead of integers.\n\nI do not guess. I run a profiler, such as `cProfile` or the browser Performance panel, on a large input, and compare the growth when the input doubles. If time more than doubles, something is not linear.",
          keyPoints: [
            'list.pop(0) and insert(0) are O(n); use deque',
            'Membership in a list is linear; use a set or dict',
            'Slicing and repeated concatenation copy; pass indices, join once',
            'JS shift and array spreading in loops are linear per call',
            'Confirms with a profiler and a doubling test',
          ],
        },
        {
          id: 'dsa-hidden-costs-2',
          kind: 'code-bug',
          bridge: 'Good list. Here is the code that timed out.',
          interviewer: 'Which line turns this O(V + E) traversal into a quadratic one?',
          code: {
            lang: 'python',
            source:
              'def bfs(graph, start):\n    queue = [start]\n    seen = {start}\n    order = []\n    while queue:\n        node = queue.pop(0)\n        order.append(node)\n        for nxt in graph[node]:\n            if nxt not in seen:\n                seen.add(nxt)\n                queue.append(nxt)\n    return order',
          },
          bugLines: [6],
          explanation:
            'list.pop(0) shifts every remaining element, so each dequeue costs O(n). Use collections.deque and popleft, which is O(1).',
          fixedSource:
            'from collections import deque\n\n\ndef bfs(graph, start):\n    queue = deque([start])\n    seen = {start}\n    order = []\n    while queue:\n        node = queue.popleft()\n        order.append(node)\n        for nxt in graph[node]:\n            if nxt not in seen:\n                seen.add(nxt)\n                queue.append(nxt)\n    return order',
        },
        {
          id: 'dsa-hidden-costs-3',
          kind: 'mcq',
          bridge: 'Right. One more place this hides.',
          interviewer: 'A recursive binary search takes arr[mid + 1:] as its argument each call. What is the real cost of one search on an array of n elements?',
          options: [
            { text: 'O(log n), because the range halves each call.', why: 'The range halves, but each slice copies up to half the array, so the copying dominates.' },
            { text: 'O(n) in total, because the slices copy n/2 + n/4 + ... elements.', why: 'Correct. The geometric sum of copies is O(n), so you lose the point of binary search. Pass lo and hi indices instead.' },
            { text: 'O(n log n), because each of log n calls copies n elements.', why: 'The copies shrink each level, so the sum is about n, not n per level.' },
          ],
          answerIndex: 1,
        },
      ],
      takeaway: 'Check the cost of every library call inside a loop, and prove linear growth by doubling the input.',
    },
  ],
}
