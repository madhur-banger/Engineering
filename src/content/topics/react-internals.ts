import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'react-internals',
  number: 22,
  title: 'React internals & state',
  tier: 'Tier 5 · Frontend depth',
  emoji: '⚛️',
  blurb: 'Reconciliation, hooks, effects, TypeScript depth.',
  chains: [
    {
      id: 'rx-render-commit',
      title: 'What triggers a render, and what touches the DOM',
      level: 'warmup',
      setup:
        "You're interviewing for a senior frontend role. The interviewer opens with a claim they often hear from juniors.",
      steps: [
        {
          id: 'rx-render-commit-1',
          kind: 'open',
          interviewer:
            "A teammate says 'React re-renders the whole DOM whenever state changes.' Correct them. What actually triggers a render, what does rendering do, and what gets written to the DOM?",
          modelAnswer:
            "That conflates two things. A render is React calling my component functions to produce a new tree of elements, which is just JavaScript objects. React diffs that new tree against the previous one as part of rendering, and the commit is the later phase where it applies only the minimal DOM mutations that diff produced.\n\nA render is triggered by a state update from `useState` or `useReducer`, by a context value changing for a consumer, or by the parent rendering. That last one is the default: when a parent renders, all its children render too, unless I wrap them in `React.memo` and their props are shallow-equal.\n\nSo rendering is cheap-ish pure computation, and the DOM only changes where the output differs. A child can re-run its function and cause zero DOM writes. That is why I don't reach for memoization on reflex. I profile first, because the real cost is usually expensive render work or huge lists, not DOM churn.\n\nOne more detail: setting state to a value that is `Object.is` equal to the current one bails out, so it doesn't commit anything.",
          keyPoints: [
            'Separates render (calling components) from commit (DOM mutation)',
            'Lists triggers: state update, context change, parent render',
            'Children re-render with the parent by default unless memoized',
            'Only the diff is written to the DOM',
            'Same-value state update bails out',
          ],
          code: {
            lang: 'tsx',
            caption: 'Price runs on every click, but its DOM output never changes.',
            source:
              "function Price({ value }: { value: number }) {\n  console.log('Price rendered')\n  return <span>{value}</span>\n}\n\nexport function Cart() {\n  const [clicks, setClicks] = useState(0)\n  return (\n    <div>\n      <button onClick={() => setClicks(clicks + 1)}>{clicks}</button>\n      <Price value={5} />\n    </div>\n  )\n}",
          },
        },
        {
          id: 'rx-render-commit-2',
          kind: 'mcq',
          bridge: "Good, that's the right split. Let me check you apply it to the snippet you just saw.",
          interviewer:
            'In that Cart component, Price is not wrapped in memo. The user clicks the button once. What happens to Price?',
          options: [
            {
              text: 'Price is skipped because its props did not change.',
              why: 'Skipping on equal props only happens with React.memo (or similar). Without it, a parent render renders every child.',
            },
            {
              text: 'Price function runs again, but React finds identical output and does not touch its span in the DOM.',
              why: 'Correct. The render phase runs the function. Reconciliation sees the same element type and text, so the commit makes no DOM change for it.',
            },
            {
              text: 'Price is unmounted and a new span is inserted.',
              why: 'Unmounting needs a change of element type or key at that position. Neither changed here, so the instance and DOM node are reused.',
            },
            {
              text: 'Only the button re-renders, since only it reads clicks.',
              why: 'React does not track which children read which state. The whole subtree below the component that owns the state is re-rendered by default.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'rx-render-commit-3',
          kind: 'code-bug',
          bridge: 'Right. Now a bug I see in code reviews that comes straight from this model.',
          interviewer: 'Adding a todo does nothing visible. Click the line that is the root cause.',
          code: {
            lang: 'tsx',
            source:
              "function Todos() {\n  const [items, setItems] = useState<string[]>([])\n  const add = (text: string) => {\n    items.push(text); setItems(items)\n  }\n  return (\n    <div>\n      <button onClick={() => add('new')}>Add</button>\n      <ul>{items.map((t, i) => <li key={i}>{t}</li>)}</ul>\n    </div>\n  )\n}",
          },
          bugLines: [4],
          explanation:
            "push mutates the existing array and then setItems receives the same reference. React compares with Object.is, sees no change and bails out, so nothing re-renders. State must be replaced with a new value, for example setItems([...items, text]) or setItems((prev) => [...prev, text]).",
          fixedSource:
            "function Todos() {\n  const [items, setItems] = useState<string[]>([])\n  const add = (text: string) => {\n    setItems((prev) => [...prev, text])\n  }\n  return (\n    <div>\n      <button onClick={() => add('new')}>Add</button>\n      <ul>{items.map((t, i) => <li key={i}>{t}</li>)}</ul>\n    </div>\n  )\n}",
        },
        {
          id: 'rx-render-commit-4',
          kind: 'oneword',
          bridge: 'Exactly, new reference or no update. Last vocabulary check.',
          interviewer:
            "React's work happens in two phases: render, and the phase in which changes are actually applied to the DOM. What is that second phase called?",
          accepted: ['commit', 'commit phase', 'the commit phase'],
          explanation:
            'The commit phase applies DOM mutations, then runs layout effects synchronously and schedules passive effects (useEffect). The render phase before it is pure and may be paused, restarted or thrown away in concurrent React.',
        },
      ],
      takeaway:
        'Render is calling your functions; commit is writing the diff to the DOM. Re-rendering is not the same as DOM churn, and state must be replaced, never mutated.',
    },

    {
      id: 'rx-keys',
      title: 'Keys and reconciliation identity',
      level: 'core',
      setup:
        "The interviewer shares a bug report from an invoice editor: delete a line item and the typed text jumps to the wrong row.",
      steps: [
        {
          id: 'rx-keys-1',
          kind: 'open',
          interviewer:
            'Each invoice row has its own uncontrolled input. When a user deletes the first row, the remaining rows show the wrong text. Explain how keys work in reconciliation and why this happens.',
          modelAnswer:
            "During reconciliation React compares the new element list with the old one position by position, and it uses `key` to decide which old instance corresponds to which new element. Same type and same key at a position means reuse the instance, with its state and DOM node, and just update props. A different key means unmount the old one and mount a new one.\n\nIf I use the array index as the key, then after deleting row 0, the old row 1 is now at index 0, so React reuses the instance and DOM input that belonged to the deleted row. Its internal state, uncontrolled input value and focus stay with the slot, not with the data. That is the jumping text.\n\nThe fix is a stable, unique identity from the data, like a database id. Not `Math.random()` either: that gives a new key every render, so every row is remounted each time, losing focus and state, and it is slow.\n\nIndex keys are fine only for static lists that never reorder, insert or delete, and have no per-row state. I'd also use this deliberately: changing a key is the cleanest way to reset a component's state.",
          keyPoints: [
            'Key plus type decide reuse versus remount',
            'Index keys bind state to a position, not to the data',
            'Use a stable unique id from the data',
            'Random keys remount everything on every render',
            'Changing a key intentionally resets state',
          ],
          code: {
            lang: 'tsx',
            source:
              "{lines.map((line) => (\n  <LineItemRow key={line.id} line={line} onRemove={() => remove(line.id)} />\n))}",
          },
        },
        {
          id: 'rx-keys-2',
          kind: 'code-bug',
          bridge: "Good. Here's the buggy version from that report. Find it.",
          interviewer: 'Which line causes the wrong-row behavior?',
          code: {
            lang: 'tsx',
            source:
              "function Rows({ rows, onRemove }: Props) {\n  return (\n    <ul>\n      {rows.map((row, i) => <Row key={i} row={row} onRemove={onRemove} />)}\n    </ul>\n  )\n}",
          },
          bugLines: [4],
          explanation:
            'key={i} ties each Row instance to its position. When a row is removed, later rows shift up and inherit the removed row\'s instance and local state. Use key={row.id}.',
          fixedSource:
            "function Rows({ rows, onRemove }: Props) {\n  return (\n    <ul>\n      {rows.map((row) => <Row key={row.id} row={row} onRemove={onRemove} />)}\n    </ul>\n  )\n}",
        },
        {
          id: 'rx-keys-3',
          kind: 'mcq',
          bridge: 'Fair. A colleague proposes a quick fix: key={Math.random()} so keys are always unique.',
          interviewer: 'What is the actual effect of that proposal?',
          options: [
            {
              text: 'It works and is the safest option because every key is guaranteed unique.',
              why: 'Uniqueness is not the goal. Keys must be stable across renders, otherwise React cannot match old to new.',
            },
            {
              text: 'Every row unmounts and remounts on each render, losing input state and focus, and doing needless DOM work.',
              why: 'Correct. A new key each render means no old instance matches, so React destroys and recreates every row.',
            },
            {
              text: 'React warns and ignores the key, falling back to index matching.',
              why: 'React does not detect or ignore random keys. It honors them literally.',
            },
            {
              text: 'Only newly added rows are remounted; existing rows keep state.',
              why: 'The key is regenerated on every render for all rows, not just new ones, so nothing is retained.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'rx-keys-4',
          kind: 'code-fill',
          bridge: 'Right. Now the intentional use: a profile form must reset all its local state when the selected user changes.',
          interviewer: 'Fill in the prop that makes React discard the old form instance.',
          lang: 'tsx',
          template: "<ProfileForm ___={user.id} user={user} />",
          blanks: [['key']],
          explanation:
            'When the key changes, React unmounts the old ProfileForm and mounts a fresh one, resetting all its state. This is usually cleaner than an effect that watches user.id and manually resets fields.',
        },
      ],
      takeaway:
        'Keys are identity. Use stable ids from the data, never indexes for dynamic lists or random values, and use a changing key when you want a clean reset.',
    },

    {
      id: 'rx-hook-rules',
      title: 'Rules of hooks and why they exist',
      level: 'warmup',
      setup: 'A quick fundamentals round. The interviewer wants the mechanism, not the lint rule.',
      steps: [
        {
          id: 'rx-hook-rules-1',
          kind: 'open',
          interviewer:
            'Why can hooks not be called inside conditions or loops? Explain what React is doing underneath, not just the rule.',
          modelAnswer:
            "Hooks have no names or identifiers. When I write `useState(0)`, React doesn't know which state I mean except by the order of the call within the render. Per component instance, React keeps an ordered list of hook slots on the fiber. On the first render it appends a slot per call, and on later renders it walks that list in the same order, handing back slot one to the first hook call, slot two to the second, and so on.\n\nIf a hook call is conditional, the sequence shifts between renders. The second `useState` would suddenly read the first one's slot, so state gets attached to the wrong variable, or React throws that it rendered fewer hooks than expected.\n\nThat gives the two rules: call hooks only at the top level of a component or custom hook, never in conditions, loops, nested functions or after an early return, and only from React functions, since they need the current render context.\n\nThe practical consequence is I put early returns after all hooks, and for conditional behavior I put the condition inside the hook, or split into a child component that calls the hook. I keep `eslint-plugin-react-hooks` on as an error.",
          keyPoints: [
            'Hook state is matched by call order, stored as a list on the fiber',
            'Conditional calls shift the order and corrupt slot matching',
            'Top level only, and only in components or custom hooks',
            'Early returns must come after hooks',
            'Lint rule enforces it',
          ],
        },
        {
          id: 'rx-hook-rules-2',
          kind: 'code-bug',
          bridge: 'Good. Spot it in practice.',
          interviewer: 'This component crashes intermittently with a hooks-count error. Which line is the problem?',
          code: {
            lang: 'tsx',
            source:
              "function Panel({ user }: { user: User | null }) {\n  const [open, setOpen] = useState(false)\n  if (!user) return null\n  const [tab, setTab] = useState('overview')\n  return <Tabs user={user} open={open} tab={tab} onTab={setTab} onToggle={() => setOpen(!open)} />\n}",
          },
          bugLines: [3],
          explanation:
            'The early return skips the second useState whenever user is null. Render 1 with a null user calls one hook; a later render with a user calls two, so the order and count differ. Move the early return below all hook calls.',
          fixedSource:
            "function Panel({ user }: { user: User | null }) {\n  const [open, setOpen] = useState(false)\n  const [tab, setTab] = useState('overview')\n  if (!user) return null\n  return <Tabs user={user} open={open} tab={tab} onTab={setTab} onToggle={() => setOpen(!open)} />\n}",
        },
        {
          id: 'rx-hook-rules-3',
          kind: 'oneword',
          bridge: 'Yes. Name the invariant.',
          interviewer: 'React maps each hook call to its stored state by what property of the calls, which must stay identical between renders?',
          accepted: ['order', 'call order', 'the order', 'position', 'index', 'sequence'],
          explanation:
            'Hooks are matched by the order in which they are called during render. Names, variable names and arguments are irrelevant to the matching.',
        },
        {
          id: 'rx-hook-rules-4',
          kind: 'mcq',
          bridge: 'Fine. Last check on where hooks may live.',
          interviewer: 'Which of these is a valid place to call useState?',
          options: [
            {
              text: 'Inside an onClick handler, to create state on demand.',
              why: 'Event handlers run outside render, so there is no render context or slot list. This is invalid.',
            },
            {
              text: 'Inside a for loop, once per item in a list prop.',
              why: 'The number of calls would change with the list length, breaking the order invariant.',
            },
            {
              text: "Inside a custom function named useCart that is itself only called at the top level of components.",
              why: 'Correct. Custom hooks are just functions that call hooks, and they inherit the top-level rule from their callers.',
            },
            {
              text: 'Inside a plain utility function called from a ternary in JSX.',
              why: 'A conditional call changes the hook count between renders, and a plain function is not a hook-aware context.',
            },
          ],
          answerIndex: 2,
        },
      ],
      takeaway:
        'Hooks are an ordered list of slots per component instance. Keep calls unconditional and above any early return, and the model stays sound.',
    },

    {
      id: 'rx-stale-closure',
      title: 'Stale closures and dependency arrays',
      level: 'core',
      setup:
        'A live-metrics widget on the dashboard shows a counter that is stuck at 1. The interviewer asks you to debug it.',
      steps: [
        {
          id: 'rx-stale-closure-1',
          kind: 'open',
          interviewer:
            'An effect sets up a setInterval that reads a state variable, and it uses an empty dependency array. The value it logs never changes. Explain what is happening and the options to fix it.',
          modelAnswer:
            "Each render creates new function closures that capture that render's props and state as constants. An effect with `[]` runs once, after the first render, so the callback inside the interval closes over the first render's `count`, which is 0 forever. Later renders create newer closures, but the interval is still holding the old one. That is a stale closure.\n\nThe dependency array is not an optimization knob, it is a statement of what the effect reads. The lint rule `react-hooks/exhaustive-deps` is telling me the truth, so I don't suppress it.\n\nThere are a few honest fixes. If I only need to update state from its previous value, use the functional updater `setCount(c => c + 1)`, which needs no dependency. If the effect truly depends on a value, add it to the deps and accept that the interval is torn down and recreated when it changes, with cleanup. If I want a long-lived subscription that always sees the latest callback, I keep the latest function in a ref and read `ref.current` inside, or use an event-handler pattern.\n\nMy default is the updater form, because it removes the dependency rather than hiding it.",
          keyPoints: [
            'Closures capture the values of the render that created them',
            'Empty deps freezes the first render values',
            'Deps list what the effect reads; do not suppress the lint rule',
            'Functional updater removes the dependency',
            'Alternatives: add the dep with cleanup, or a ref for latest value',
          ],
        },
        {
          id: 'rx-stale-closure-2',
          kind: 'code-bug',
          bridge: "Exactly. Here's the widget. Point at the line that reads the stale value.",
          interviewer: 'Which line has the stale read?',
          code: {
            lang: 'tsx',
            source:
              "function Ticker() {\n  const [count, setCount] = useState(0)\n  useEffect(() => {\n    const id = setInterval(() => setCount(count + 1), 1000)\n    return () => clearInterval(id)\n  }, [])\n  return <span>{count}</span>\n}",
          },
          bugLines: [4],
          explanation:
            'The interval callback captured count from the first render (0), so it always sets 1. Using the functional form setCount((c) => c + 1) removes the need to read count at all.',
          fixedSource:
            "function Ticker() {\n  const [count, setCount] = useState(0)\n  useEffect(() => {\n    const id = setInterval(() => setCount((c) => c + 1), 1000)\n    return () => clearInterval(id)\n  }, [])\n  return <span>{count}</span>\n}",
        },
        {
          id: 'rx-stale-closure-3',
          kind: 'code-fill',
          bridge: 'Right. Write the fix.',
          interviewer: 'Fill in the functional updater so the effect no longer depends on count.',
          lang: 'tsx',
          template: 'setCount((___) => ___ + 1)',
          blanks: [['c', 'prev', 'n', 'count', 'current', 'curr'], ['c', 'prev', 'n', 'count', 'current', 'curr']],
          explanation:
            'React passes the latest queued state to the updater, so the callback never reads a captured value. Use the same identifier in both blanks.',
        },
        {
          id: 'rx-stale-closure-4',
          kind: 'mcq',
          bridge: "Good. A teammate's reaction to the lint warning is different, though.",
          interviewer:
            "The linter warns that an effect is missing a dependency on a callback prop. A teammate adds an eslint-disable comment 'to avoid re-subscribing'. What is the best response?",
          options: [
            {
              text: 'Accept it; the comment is the intended escape hatch for this exact case.',
              why: 'Suppression leaves the stale closure in place. The warning exists because the effect will read an old callback.',
            },
            {
              text: 'Remove the callback from the props entirely.',
              why: 'That changes the component API to dodge a lint rule without addressing why the effect needs the latest callback.',
            },
            {
              text: 'Keep the latest callback in a ref updated each render, and call ref.current from a stable effect, or restructure so the effect does not depend on it.',
              why: 'Correct. This keeps the subscription stable and still calls the freshest callback, without lying about dependencies.',
            },
            {
              text: 'Wrap the effect body in setTimeout so it runs later with fresh values.',
              why: 'A timeout does not change which render the closure came from. It would still capture the stale value.',
            },
          ],
          answerIndex: 2,
        },
      ],
      takeaway:
        'Closures capture render-time values. Treat the dependency array as honest documentation of what an effect reads, and remove dependencies with updaters or refs rather than suppressing the linter.',
    },

    {
      id: 'rx-effects-derived',
      title: 'What effects are for, and derived state',
      level: 'core',
      setup:
        "You're reviewing a PR for the dashboard's filter bar, and the interviewer wants your review comments.",
      steps: [
        {
          id: 'rx-effects-derived-1',
          kind: 'open',
          interviewer:
            "The PR keeps a 'visible' list in state and syncs it from the full list and a search query inside an effect. What is wrong, and what is useEffect actually for?",
          modelAnswer:
            "Effects are for synchronizing with something outside React: a WebSocket, a browser API, a timer, a non-React widget, analytics. They are not for computing data from props or state.\n\nStoring `visible` in state and updating it from an effect is derived state. It costs an extra render pass, since the first render commits with stale data and then the effect triggers a second one, and it creates a window where the UI is inconsistent. It also invites bugs when the two copies drift.\n\nI'd compute it during render: `const visible = items.filter(...)`. If the filtering is genuinely expensive, wrap it in `useMemo`, but only after measuring. If it's the result of a user event, do the work in the event handler instead. If I need to reset state when a prop changes, I'd rather use a `key` than an effect.\n\nMy test question for any effect is: what external system is this synchronizing with? If I can't name one, it probably shouldn't be an effect. Fewer effects means fewer dependency bugs and fewer extra renders.",
          keyPoints: [
            'Effects synchronize with external systems',
            'Derived state in an effect causes an extra render and inconsistency',
            'Compute during render; useMemo only if measured',
            'User-caused work belongs in event handlers',
            'Prefer key over effects for resets',
          ],
          code: {
            lang: 'tsx',
            source:
              "const [query, setQuery] = useState('')\nconst visible = useMemo(\n  () => items.filter((i) => i.name.toLowerCase().includes(query.toLowerCase())),\n  [items, query],\n)",
          },
        },
        {
          id: 'rx-effects-derived-2',
          kind: 'code-bug',
          bridge: "Right. Here's the PR code. Which line is the root issue?",
          interviewer: 'Click the line that introduces the redundant state sync.',
          code: {
            lang: 'tsx',
            source:
              "function Metrics({ items }: { items: Item[] }) {\n  const [query, setQuery] = useState('')\n  const [visible, setVisible] = useState<Item[]>([])\n  useEffect(() => { setVisible(items.filter((i) => i.name.includes(query))) }, [items, query])\n  return (\n    <>\n      <input value={query} onChange={(e) => setQuery(e.target.value)} />\n      <Table rows={visible} />\n    </>\n  )\n}",
          },
          bugLines: [4],
          explanation:
            'The effect copies derived data into state, forcing a second render per change and a frame where visible is stale. Delete the state and effect and write const visible = items.filter(...) during render.',
          fixedSource:
            "function Metrics({ items }: { items: Item[] }) {\n  const [query, setQuery] = useState('')\n  const visible = items.filter((i) => i.name.includes(query))\n  return (\n    <>\n      <input value={query} onChange={(e) => setQuery(e.target.value)} />\n      <Table rows={visible} />\n    </>\n  )\n}",
        },
        {
          id: 'rx-effects-derived-3',
          kind: 'mcq',
          bridge: 'Good. So when is an effect the right tool?',
          interviewer: 'Which of these is a legitimate use of useEffect?',
          options: [
            {
              text: 'Computing the cart total from the items array.',
              why: 'This is derived data. Compute it during render.',
            },
            {
              text: 'Sending a POST when the user clicks Submit.',
              why: 'This is caused by a user event, so it belongs in the click handler, not an effect watching state.',
            },
            {
              text: 'Opening a WebSocket for the current room and closing it when the room changes or the component unmounts.',
              why: 'Correct. This synchronizes with an external system and needs setup plus cleanup tied to the room value.',
            },
            {
              text: 'Resetting a form draft whenever the selected record prop changes.',
              why: 'This is better done by giving the form a key of the record id, which resets state without an extra render.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'rx-effects-derived-4',
          kind: 'open',
          bridge: 'Good. In development you notice the socket connects, disconnects and connects again.',
          interviewer: 'Why does that happen, and what does it tell you about your effect?',
          modelAnswer:
            "That's Strict Mode in development: React deliberately mounts, unmounts and remounts a component once, running the effect, its cleanup, and the effect again. It's not a bug in React and it doesn't happen in production builds.\n\nThe point is to surface effects with missing or wrong cleanup. If my effect is a proper synchronization, then setup, cleanup, setup should leave the same end state as setup once. A connection that opens, closes and reopens is exactly right.\n\nIf I see a duplicate subscription, a double analytics event, or a leaked listener, it means my cleanup doesn't undo my setup. So I make cleanup symmetric: `socket.close()`, `removeEventListener`, `clearTimeout`, abort the fetch. Cleanup also runs before the effect re-runs when dependencies change, not just on unmount.\n\nFor things that must run exactly once per page load, like analytics, an effect is the wrong place. I'd fire those from an event or keep a module-level guard, rather than fighting Strict Mode.",
          keyPoints: [
            'Strict Mode double-invokes mount effects in development only',
            'Setup then cleanup then setup must equal one setup',
            'Cleanup must undo setup symmetrically',
            'Cleanup also runs before re-running on dependency change',
            'Once-only side effects do not belong in effects',
          ],
          code: {
            lang: 'tsx',
            source:
              "useEffect(() => {\n  const socket = new WebSocket(url + '/rooms/' + roomId)\n  socket.onmessage = (e) => onMessage(JSON.parse(e.data))\n  return () => socket.close()\n}, [roomId, onMessage])",
          },
        },
      ],
      takeaway:
        'Effects are for syncing with the outside world. Derive during render, handle user actions in handlers, and make cleanup the exact inverse of setup.',
    },

    {
      id: 'rx-fetch-race',
      title: 'Search-as-you-type, races and cancellation',
      level: 'core',
      setup:
        "Your dashboard has a search box over a metrics table. QA reports that fast typists sometimes see results for an old query.",
      steps: [
        {
          id: 'rx-fetch-race-1',
          kind: 'open',
          interviewer:
            'Search results sometimes show data for an earlier query than what is in the box. Explain the cause and how you would fix it at three levels: the effect, the request rate and a library.',
          modelAnswer:
            "It's a race condition. Each keystroke starts a request, but responses can come back in any order. If the request for 'ab' is slow and 'abc' is fast, 'abc' lands first and then the stale 'ab' response overwrites it.\n\nAt the effect level, I make the effect cancel its predecessor. The robust way is an `AbortController`: create it in the effect, pass `signal` to fetch, and call `abort()` in the cleanup. That cancels the in-flight request and the aborted promise rejects with an `AbortError` I ignore. A simpler version is an `ignore` flag set in cleanup that guards `setState`, though that doesn't stop the network work.\n\nFor request rate I'd debounce the query by roughly 250 ms, which reduces load but doesn't fix ordering on its own, so I use both.\n\nAt the library level, TanStack Query or SWR keys the cache by the query, so a stale response can't overwrite a newer key, and they pass a signal for cancellation. For a real product I'd use that and keep previous data visible while the next loads.\n\nI'd verify by throttling the network in DevTools and typing quickly.",
          keyPoints: [
            'Names the out-of-order response race',
            'AbortController in cleanup (or ignore flag) fixes ordering',
            'Debounce reduces load but does not fix the race alone',
            'Query libraries key results by query and handle cancellation',
            'Verifies with network throttling',
          ],
          code: {
            lang: 'tsx',
            source:
              "useEffect(() => {\n  const controller = new AbortController()\n  fetch('/api/search?q=' + encodeURIComponent(query), { signal: controller.signal })\n    .then((r) => r.json())\n    .then(setResults)\n    .catch((e) => { if (e.name !== 'AbortError') setError(e) })\n  return () => controller.abort()\n}, [query])",
          },
        },
        {
          id: 'rx-fetch-race-2',
          kind: 'code-bug',
          bridge: "Good. Here's the version QA is testing. Find the problem.",
          interviewer: 'Which line makes stale responses possible?',
          code: {
            lang: 'tsx',
            source:
              "function Search({ query }: { query: string }) {\n  const [results, setResults] = useState<Row[]>([])\n  useEffect(() => {\n    fetch('/api/search?q=' + encodeURIComponent(query)).then((r) => r.json()).then(setResults)\n  }, [query])\n  return <Table rows={results} />\n}",
          },
          bugLines: [4],
          explanation:
            'The effect starts a request but registers no cleanup, so an older, slower response can still call setResults after a newer one. Abort in the cleanup or guard with an ignore flag.',
          fixedSource:
            "function Search({ query }: { query: string }) {\n  const [results, setResults] = useState<Row[]>([])\n  useEffect(() => {\n    let ignore = false\n    fetch('/api/search?q=' + encodeURIComponent(query)).then((r) => r.json()).then((rows) => { if (!ignore) setResults(rows) })\n    return () => { ignore = true }\n  }, [query])\n  return <Table rows={results} />\n}",
        },
        {
          id: 'rx-fetch-race-3',
          kind: 'code-fill',
          bridge: 'Right. Now do it properly with cancellation.',
          interviewer: 'Fill in the blanks for AbortController-based cancellation.',
          lang: 'tsx',
          template:
            "useEffect(() => {\n  const controller = new ___()\n  fetch(url, { ___: controller.signal }).then(handle)\n  return () => controller.___()\n}, [url])",
          blanks: [['AbortController'], ['signal'], ['abort']],
          explanation:
            'AbortController produces a signal for fetch, and abort() in cleanup cancels the in-flight request when the dependency changes or the component unmounts. The rejected promise has name AbortError and should be ignored.',
        },
        {
          id: 'rx-fetch-race-4',
          kind: 'mcq',
          bridge: "A teammate says debouncing makes all of that unnecessary. What do you say?",
          interviewer: 'Which statement about debouncing the search input is correct?',
          options: [
            {
              text: 'Debouncing guarantees responses arrive in request order, so cancellation is redundant.',
              why: 'Debouncing spaces requests out but does not control response ordering. Two requests can still overlap on a slow network.',
            },
            {
              text: 'Debouncing cuts the number of requests but a slow earlier response can still overwrite a later one, so you still need cancellation or an ignore guard.',
              why: 'Correct. They solve different problems: load versus correctness of ordering.',
            },
            {
              text: 'Debouncing replaces the need for dependency arrays.',
              why: 'Unrelated. The effect still depends on the debounced value and needs a correct dependency list.',
            },
            {
              text: 'Debouncing only works with controlled inputs, so uncontrolled inputs are immune to the race.',
              why: 'The race is in the data fetching, not the input type. Any source of changing queries can trigger it.',
            },
          ],
          answerIndex: 1,
        },
      ],
      takeaway:
        'Concurrent requests need cancellation or an ignore guard to be correct; debounce is only a load optimization. A query library gives you both for free.',
    },

    {
      id: 'rx-memo-perf',
      title: 'Unnecessary re-renders, memo and context pitfalls',
      level: 'core',
      setup:
        'The dashboard feels janky when a live-metrics feed updates every second. The interviewer asks how you would approach it.',
      steps: [
        {
          id: 'rx-memo-perf-1',
          kind: 'open',
          interviewer:
            'The whole dashboard re-renders each time a metric ticks in, and it drops frames. Walk me through how you diagnose and reduce this.',
          modelAnswer:
            "I start by measuring, not memoizing. In the React DevTools Profiler I record a few ticks and look at which components commit, how long each took, and the 'why did this render' reason. That tells me whether the problem is the number of renders or the cost of a few expensive ones.\n\nThen I fix in order of leverage. First, move state down: if only the metric panel needs the ticking value, state should live there, not in a top-level parent that drags the whole tree. Second, pass children as props so stable subtrees aren't re-created. Third, `React.memo` on genuinely expensive components, with stable props. Memo does a shallow compare, so inline objects, arrays and functions defeat it unless I stabilize them with `useMemo` or `useCallback`.\n\nFourth, context: any change to a provider's value re-renders all consumers, and memo doesn't block it. So I split contexts by update frequency, or move fast-changing data out of context into something with selectors.\n\nIf the feed is very fast, I'd also batch updates, for example one render per animation frame. I'd confirm with before and after Profiler commit times.",
          keyPoints: [
            'Profile first and read the render reasons',
            'Colocate state to shrink the re-rendered subtree',
            'React.memo needs stable props; shallow comparison',
            'Context value changes re-render all consumers',
            'Batch fast feeds and compare before and after',
          ],
        },
        {
          id: 'rx-memo-perf-2',
          kind: 'mcq',
          bridge: 'Good. Let me check the memo mechanics on a specific case.',
          interviewer:
            'ExpensiveChart is wrapped in React.memo, but the parent passes style={{ height: 300 }} and the chart still re-renders every tick. Why?',
          options: [
            {
              text: 'React.memo only works on class components.',
              why: 'memo works on function components. That is its main use.',
            },
            {
              text: 'The inline object is a new reference each parent render, so the shallow props comparison fails.',
              why: 'Correct. memo compares props with Object.is per prop. A fresh object literal is never equal to the previous one, even with identical contents.',
            },
            {
              text: 'Height values are always treated as changing props.',
              why: 'Primitive numbers are compared by value. The issue is the wrapping object, not the number.',
            },
            {
              text: 'memo is disabled in development builds.',
              why: 'memo behaves the same in development; only extra warnings and Strict Mode double rendering differ.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'rx-memo-perf-3',
          kind: 'code-bug',
          bridge: 'Right. Now the context version of the same problem.',
          interviewer: 'Every consumer re-renders whenever MetricsProvider re-renders, even when metrics did not change. Which line is the culprit?',
          code: {
            lang: 'tsx',
            source:
              "const MetricsContext = createContext<MetricsValue | null>(null)\n\nexport function MetricsProvider({ children }: { children: React.ReactNode }) {\n  const [metrics, setMetrics] = useState<Metric[]>([])\n  const [theme, setTheme] = useState('dark')\n  return <MetricsContext.Provider value={{ metrics, setMetrics, theme, setTheme }}>{children}</MetricsContext.Provider>\n}",
          },
          bugLines: [6],
          explanation:
            'The value object literal is recreated on every provider render, so its identity changes and every consumer re-renders. Memoize the value with useMemo, and better, split frequently changing data (metrics) from rarely changing data (theme) into separate contexts.',
          fixedSource:
            "const MetricsContext = createContext<MetricsValue | null>(null)\n\nexport function MetricsProvider({ children }: { children: React.ReactNode }) {\n  const [metrics, setMetrics] = useState<Metric[]>([])\n  const [theme, setTheme] = useState('dark')\n  const value = useMemo(() => ({ metrics, setMetrics, theme, setTheme }), [metrics, theme])\n  return <MetricsContext.Provider value={value}>{children}</MetricsContext.Provider>\n}",
        },
        {
          id: 'rx-memo-perf-4',
          kind: 'open',
          bridge: "Good. Last angle: your teammate wraps every function in useCallback and every value in useMemo 'for performance'.",
          interviewer: 'Is that a good practice? When are useMemo and useCallback actually worth it?',
          modelAnswer:
            "Not as a blanket rule. Both hooks have a cost: extra code, a dependency array that can be wrong, and memory and comparison work on every render. For cheap computations they're often slower than just recomputing.\n\nThey earn their place in three cases. One, the value is passed to a `React.memo` component or used as a dependency of another hook, where identity matters. Two, the computation is demonstrably expensive, like filtering and sorting thousands of rows, and I've measured it. Three, a context provider value, to keep consumers from re-rendering needlessly.\n\n`useCallback` on a function that is passed to a plain DOM element or a non-memoized child buys nothing, because the child re-renders anyway.\n\nAlso, they're a hint, not a semantic guarantee: React may discard the cache in the future. So correctness must never depend on them.\n\nMy approach is to write clean code first, profile, and then memoize at the specific bottleneck. If the team uses the React Compiler, much of this manual memoization becomes automatic, which is another reason not to sprinkle it by reflex.",
          keyPoints: [
            'Memoization has its own cost and a wrong deps risk',
            'Worth it for memo children, hook deps, expensive work, context values',
            'useCallback is pointless for non-memoized consumers',
            'Not a correctness guarantee',
            'Profile first; the compiler may automate this',
          ],
          code: {
            lang: 'tsx',
            source:
              "const sorted = useMemo(() => [...rows].sort(byLatency), [rows])\nconst onSelect = useCallback((id: string) => setSelected(id), [])\nreturn <MemoTable rows={sorted} onSelect={onSelect} />",
          },
        },
      ],
      takeaway:
        'Measure first. Colocate state, stabilize props only where a memo boundary needs it, and split contexts by update frequency.',
    },

    {
      id: 'rx-virtualization',
      title: 'Virtualizing 50,000 rows and profiling it',
      level: 'deep',
      setup:
        "The practical project: a dashboard with a 50,000 row table that stutters on scroll and when typing in the filter box.",
      steps: [
        {
          id: 'rx-virtualization-1',
          kind: 'open',
          interviewer:
            'You have to show a 50,000 row table on the dashboard and it freezes the tab. How do you fix it, and what do you give up?',
          modelAnswer:
            "First I'd question the requirement: nobody reads 50,000 rows. Server-side pagination, filtering and sorting is often the better answer, since it also cuts payload size. If the product really needs one scrollable list, I use list virtualization, also called windowing.\n\nThe idea is to render only the rows in the viewport plus a small overscan buffer, and fake the full scroll height with a tall spacer element and absolute or transformed positioning. Instead of 50,000 components and DOM nodes, I have maybe 30. Memory, layout and commit time stay roughly constant regardless of dataset size. I'd use `@tanstack/react-virtual` or `react-window` rather than hand-rolling, mainly for variable heights, dynamic measurement and scroll restoration.\n\nWhat I give up: browser find-in-page can't see unrendered rows, accessibility needs care with `aria-rowcount` and `aria-rowindex`, variable row heights make scroll position estimates harder, and scroll jumps can happen with unmeasured rows. Row components should be cheap and memoized, with stable keys.\n\nI'd measure with the Profiler and a trace for scripting and layout time before and after.",
          keyPoints: [
            'Questions whether 50k rows needs to be in one list; pagination is an option',
            'Windowing renders viewport plus overscan with a spacer for height',
            'Prefers a library over hand-rolling',
            'Trade-offs: find-in-page, accessibility, variable heights',
            'Measures before and after',
          ],
          code: {
            lang: 'tsx',
            source:
              "const parentRef = useRef<HTMLDivElement>(null)\nconst virtualizer = useVirtualizer({\n  count: rows.length,\n  getScrollElement: () => parentRef.current,\n  estimateSize: () => 36,\n  overscan: 8,\n})",
          },
        },
        {
          id: 'rx-virtualization-2',
          kind: 'code-fill',
          bridge: 'Good. Show me you understand the arithmetic under the library.',
          interviewer: 'Complete the fixed-height windowing math.',
          lang: 'typescript',
          template:
            "const start = Math.max(0, Math.floor(scrollTop / ___) - overscan)\nconst visibleCount = Math.ceil(viewportHeight / rowHeight)\nconst end = Math.min(rows.length, start + visibleCount + ___ * 2)",
          blanks: [['rowHeight'], ['overscan']],
          explanation:
            'The first visible index is scrollTop divided by the row height. The window extends by overscan rows on each side, which is why overscan is counted twice in the end calculation. The container gets a total height of rows.length * rowHeight so the scrollbar is correct.',
        },
        {
          id: 'rx-virtualization-3',
          kind: 'mcq',
          bridge: 'Fine. The list is virtualized now, but typing in the filter box is still laggy on a fast machine.',
          interviewer: 'The Profiler shows each keystroke re-rendering the table component with heavy row computations. What is the best first fix?',
          options: [
            {
              text: 'Wrap every row in useEffect to batch updates.',
              why: 'Effects run after render and do not reduce render work. They would add complexity and extra renders.',
            },
            {
              text: 'Keep the input value in local state, and pass a deferred or debounced value (for example useDeferredValue) to a memoized table so typing stays responsive.',
              why: 'Correct. The input stays urgent and the expensive table re-renders at lower priority, interruptible by new keystrokes.',
            },
            {
              text: 'Move the query into a global Redux store.',
              why: 'Global state does not cut render cost. It may even broaden the set of components that re-render.',
            },
            {
              text: 'Disable virtualization while typing.',
              why: 'That would render far more rows, making keystroke latency worse.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'rx-virtualization-4',
          kind: 'open',
          bridge: 'Good. Your lead then asks for a write-up of the performance work.',
          interviewer: 'How do you use the React DevTools Profiler, and what do you write down in the write-up?',
          modelAnswer:
            "I profile a production-like build, because development builds are slower and Strict Mode double-renders skew the numbers. I use a build with profiling enabled, record one specific interaction like typing three characters or scrolling, and stop.\n\nIn the Profiler I look at the commit list for tall bars, then the flamegraph to see which components rendered and their self time. I turn on 'record why each component rendered' to see whether it was props, state, hooks or the parent. The ranked chart sorts by cost so I attack the expensive ones first.\n\nFor the write-up I record, per change: the symptom with a number, such as commit time for one keystroke, the cause, the change, and the new number. For example: 'filter input re-rendered 50k-row table in the parent; moved query state into the search box and deferred value to the table; keystroke commit dropped from X to Y.' I'd avoid claiming numbers I didn't measure.\n\nI also note what I tried that didn't help, since it saves the next person time, and a regression guard, like a render-count test or a note to re-profile after dependency upgrades.",
          keyPoints: [
            'Profiles a production-like build with a single interaction',
            'Reads commits, flamegraph and why-did-this-render',
            'Documents symptom, cause, change and measured result',
            'Records dead ends',
            'Adds a regression guard',
          ],
        },
      ],
      takeaway:
        'Cut the problem size first (pagination or windowing), then cut render work with colocated state and deferral. Back every claim with a Profiler measurement.',
    },

    {
      id: 'rx-state-placement',
      title: 'Where state lives: local, lifted, global, server',
      level: 'core',
      setup:
        'The interviewer is evaluating your architecture sense for a data-heavy dashboard with filters, tables and live metrics.',
      steps: [
        {
          id: 'rx-state-placement-1',
          kind: 'open',
          interviewer:
            "A new dashboard has filters, paginated tables from the API, a sidebar toggle and a theme. How do you decide where each piece of state lives, and when would you actually adopt Redux or Zustand?",
          modelAnswer:
            "I start with the question of who owns the data and who needs it. Local state with `useState` is the default: a sidebar toggle, an input draft. If two siblings need it, I lift it to the nearest common parent. If it needs to be shared across distant parts of the tree and changes rarely, like theme or current user, context is fine.\n\nThe biggest distinction is server state versus client state. Paginated tables are a cache of data owned by the backend: they need fetching, caching, deduplication, refetching, invalidation and loading and error states. I use TanStack Query or SWR for that and don't copy responses into a store. That typically deletes most of what people used Redux for.\n\nFilters that should survive reload or be shareable belong in the URL, via search params.\n\nI'd adopt Zustand or Redux Toolkit only for real client-side state that is shared widely, updates frequently and needs selectors to avoid re-renders, or complex workflows with devtools and time-travel debugging value. Zustand if I want little ceremony, Redux Toolkit on a large team that benefits from convention.\n\nI'd resist adding a global store before there's concrete pain.",
          keyPoints: [
            'Default to local, lift when shared, context for rare changes',
            'Separates server state from client state',
            'Uses TanStack Query or SWR for server state',
            'URL holds shareable state like filters',
            'Global stores only for widely shared, frequently changing client state',
          ],
        },
        {
          id: 'rx-state-placement-2',
          kind: 'mcq',
          bridge: 'Good. Classify a few for me.',
          interviewer: 'Which of these is server state, and therefore a candidate for TanStack Query rather than useState?',
          options: [
            {
              text: 'Whether the mobile nav drawer is open.',
              why: 'This is purely UI state that no server owns. Local state is right.',
            },
            {
              text: 'The current text in an unsaved search box.',
              why: 'This is a client-side draft. The server has never seen it.',
            },
            {
              text: 'The list of alerts fetched from /api/alerts, which can change on the backend at any time.',
              why: 'Correct. The backend owns it, your copy can become stale, and it needs caching, refetching and invalidation.',
            },
            {
              text: 'The currently selected tab index.',
              why: 'This is ephemeral UI state, best in local state or the URL.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'rx-state-placement-3',
          kind: 'oneword',
          bridge: 'Right. In TanStack Query, what identifies a cached result?',
          interviewer: 'What do you call the array that uniquely identifies a cache entry in TanStack Query, for example ["alerts", page]?',
          accepted: ['query key', 'queryKey', 'key', 'the query key'],
          explanation:
            'The query key is a serializable array. Entries with the same key share a cache, deduplicate requests and are invalidated together. Include every variable the fetch depends on, such as page or filters.',
        },
        {
          id: 'rx-state-placement-4',
          kind: 'open',
          bridge: 'Good. Now the dashboard needs a snappy toggle for acknowledging an alert.',
          interviewer: 'How would you implement an optimistic update for acknowledging an alert, including rollback if the request fails?',
          modelAnswer:
            "With TanStack Query I use a mutation with `onMutate`, `onError` and `onSettled`. In `onMutate` I first cancel any in-flight refetch for that key, so a slow response doesn't overwrite my optimistic value. Then I snapshot the current cache with `getQueryData`, write the optimistic version with `setQueryData`, and return the snapshot as context.\n\nIn `onError` I restore from the snapshot, so the UI rolls back, and show a toast. In `onSettled`, success or failure, I call `invalidateQueries` so the cache converges on what the server actually says.\n\nThe trade-offs: optimistic updates are great for low-risk, high-success-rate actions like acknowledging or toggling, but wrong for things with real consequences or server-computed results, like payments, where I'd rather show a pending state. I also need idempotent endpoints, since users will click repeatedly, and I need to handle two overlapping mutations on the same item, so rollback shouldn't clobber a newer state.\n\nI'd test the failure path explicitly by making the endpoint return 500.",
          keyPoints: [
            'Cancel in-flight queries first',
            'Snapshot, write optimistic value, return context',
            'Roll back on error from the snapshot',
            'Invalidate on settle to converge with the server',
            'Use only for low-risk actions; consider overlapping mutations',
          ],
          code: {
            lang: 'tsx',
            source:
              "const ack = useMutation({\n  mutationFn: (id: string) => api.acknowledge(id),\n  onMutate: async (id) => {\n    await queryClient.cancelQueries({ queryKey: ['alerts'] })\n    const previous = queryClient.getQueryData<Alert[]>(['alerts'])\n    queryClient.setQueryData<Alert[]>(['alerts'], (old) =>\n      old?.map((a) => (a.id === id ? { ...a, acknowledged: true } : a)),\n    )\n    return { previous }\n  },\n  onError: (_err, _id, ctx) => queryClient.setQueryData(['alerts'], ctx?.previous),\n  onSettled: () => queryClient.invalidateQueries({ queryKey: ['alerts'] }),\n})",
          },
        },
      ],
      takeaway:
        'Classify state before choosing a tool: server state goes to a query cache, shareable state to the URL, and only widely shared client state earns a global store.',
    },

    {
      id: 'rx-reducer-ref-hooks',
      title: 'useReducer, useRef and custom hooks',
      level: 'core',
      setup: 'The interviewer moves to the remaining hooks, asking for judgment on when each fits.',
      steps: [
        {
          id: 'rx-reducer-ref-hooks-1',
          kind: 'open',
          interviewer:
            'When would you choose useReducer over useState, and what is useRef for? Give me a case for each from a dashboard.',
          modelAnswer:
            "`useReducer` fits when state has several related fields that change together, or when the next state depends on a named transition. A table's state like page, sort, filters and selection, with actions such as `sort`, `nextPage` and `clearFilters`, is a good case. The reducer is a pure function, so it's trivially unit-testable, transitions are explicit, and I can use a discriminated union for actions. It also gives a stable `dispatch` identity, which is handy for passing down without `useCallback`.\n\n`useState` stays my default for independent, simple values.\n\n`useRef` gives me a mutable box that persists across renders and doesn't trigger a render when changed. I use it for DOM nodes, for instance focusing the search input, and for values that are not part of the rendered output: a timer id, the latest callback, or a previous value. The rule is that I don't read or write `ref.current` during render for anything that affects output, since React can't see it. If the UI should change when it changes, it belongs in state.\n\nI choose by asking whether a change must update the screen. Yes means state, no means ref.",
          keyPoints: [
            'useReducer for related fields and named transitions; pure and testable',
            'useState as default for simple independent values',
            'useRef persists a mutable value without re-rendering',
            'Use refs for DOM nodes, timers, latest callback',
            'Do not read or write refs during render for UI output',
          ],
          code: {
            lang: 'typescript',
            source:
              "type Action =\n  | { type: 'sort'; column: string }\n  | { type: 'nextPage' }\n  | { type: 'clear' }\n\nfunction reducer(state: TableState, action: Action): TableState {\n  switch (action.type) {\n    case 'sort': return { ...state, sort: action.column, page: 0 }\n    case 'nextPage': return { ...state, page: state.page + 1 }\n    case 'clear': return initialTableState\n  }\n}",
          },
        },
        {
          id: 'rx-reducer-ref-hooks-2',
          kind: 'code-bug',
          bridge: 'Good. Here is a reducer someone wrote. The table does not update when adding a filter.',
          interviewer: 'Which line is the bug?',
          code: {
            lang: 'typescript',
            source:
              "function reducer(state: State, action: Action): State {\n  switch (action.type) {\n    case 'addFilter':\n      state.filters.push(action.filter); return state\n    case 'reset':\n      return { filters: [] }\n    default:\n      return state\n  }\n}",
          },
          bugLines: [4],
          explanation:
            'The reducer mutates the existing array and returns the same state object. React sees an identical reference and bails out, so no re-render happens. Return a new object: { ...state, filters: [...state.filters, action.filter] }. Reducers must be pure.',
          fixedSource:
            "function reducer(state: State, action: Action): State {\n  switch (action.type) {\n    case 'addFilter':\n      return { ...state, filters: [...state.filters, action.filter] }\n    case 'reset':\n      return { filters: [] }\n    default:\n      return state\n  }\n}",
        },
        {
          id: 'rx-reducer-ref-hooks-3',
          kind: 'mcq',
          bridge: 'Right. Now a ref scenario.',
          interviewer: 'You store a click counter in useRef and display ref.current in JSX. The user clicks and the number on screen does not update. Why?',
          options: [
            {
              text: 'Refs are read-only after the first render.',
              why: 'Refs are mutable. You can assign to ref.current at any time.',
            },
            {
              text: 'Changing ref.current does not trigger a re-render, so the JSX is not re-evaluated.',
              why: 'Correct. React does not observe ref mutations. State is required when a value must drive the UI.',
            },
            {
              text: 'You must wrap ref.current in useMemo for it to update.',
              why: 'useMemo has nothing to do with it and would only cache a stale value.',
            },
            {
              text: 'The ref is reset to its initial value every render.',
              why: 'The ref object is stable across renders and keeps its value. The issue is simply that nothing re-renders.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'rx-reducer-ref-hooks-4',
          kind: 'code-fill',
          bridge: 'Good. Finally, extract the debounce logic into a custom hook.',
          interviewer: 'Complete the cleanup and the dependency list.',
          lang: 'tsx',
          template:
            "function useDebouncedValue<T>(value: T, delay = 300): T {\n  const [debounced, setDebounced] = useState(value)\n  useEffect(() => {\n    const id = setTimeout(() => setDebounced(value), delay)\n    return () => ___(id)\n  }, [value, ___])\n  return debounced\n}",
          blanks: [['clearTimeout'], ['delay']],
          explanation:
            'Cleanup clears the pending timer so only the last value within the window is applied. The effect reads both value and delay, so both belong in the dependency array.',
        },
      ],
      takeaway:
        'Reducers for related state and named transitions, refs for values the UI does not render, and custom hooks to package effect logic behind a clean interface.',
    },

    {
      id: 'rx-concurrent-rsc',
      title: 'Concurrent rendering, Suspense and server components',
      level: 'deep',
      setup:
        'The interviewer asks about modern React and how it changes the way you build data-heavy screens.',
      steps: [
        {
          id: 'rx-concurrent-rsc-1',
          kind: 'open',
          interviewer:
            'What does concurrent rendering change, and how do transitions and Suspense fit into it? Give me a practical example.',
          modelAnswer:
            "Concurrent rendering means React can start rendering, pause, and abandon or restart that work if something more urgent arrives. Rendering becomes interruptible. In older React, once a render began, it ran to completion and blocked the main thread.\n\nThat enables prioritization. `startTransition` or `useTransition` marks a state update as non-urgent. For example, when the user types in a filter box, the input update is urgent and stays instant, while the expensive table re-render is a transition that React can interrupt if another keystroke arrives. `useTransition` also gives me an `isPending` flag for subtle loading feedback. `useDeferredValue` is the sibling for a value I don't own, which gives me a lagging copy.\n\nSuspense lets a component declare it isn't ready, for example while loading data or lazy code, and React shows the nearest fallback instead. Combined with transitions, React can keep the old UI on screen while the new one prepares, rather than flashing a spinner.\n\nA caveat: transitions don't make slow code fast, they make it non-blocking. I'd still profile and fix expensive renders, and I'd use a Suspense-aware data library rather than throwing promises myself.",
          keyPoints: [
            'Rendering becomes interruptible and prioritized',
            'Transitions mark updates as non-urgent; isPending for feedback',
            'useDeferredValue gives a lagging value',
            'Suspense shows fallbacks and pairs with transitions to keep old UI',
            'Transitions do not reduce the actual work',
          ],
          code: {
            lang: 'tsx',
            source:
              "const [query, setQuery] = useState('')\nconst [isPending, startTransition] = useTransition()\nconst [filter, setFilter] = useState('')\n\nfunction onChange(e: React.ChangeEvent<HTMLInputElement>) {\n  setQuery(e.target.value)\n  startTransition(() => setFilter(e.target.value))\n}",
          },
        },
        {
          id: 'rx-concurrent-rsc-2',
          kind: 'mcq',
          bridge: 'Good. Let me pin down the semantics.',
          interviewer: 'What does wrapping a state update in startTransition actually do?',
          options: [
            {
              text: 'It delays the update by a fixed timeout, like a debounce.',
              why: 'There is no fixed delay. Priority is relative, and the update runs as soon as the main thread is free.',
            },
            {
              text: 'It marks the update as low priority and interruptible, so urgent updates like typing can render first.',
              why: 'Correct. React may pause or discard the in-progress transition render if a more urgent update arrives.',
            },
            {
              text: 'It moves the render to a Web Worker.',
              why: 'Rendering stays on the main thread. React just schedules and slices the work.',
            },
            {
              text: 'It makes the component skip rendering unless props change.',
              why: 'That is React.memo. Transitions affect scheduling priority, not render skipping.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'rx-concurrent-rsc-3',
          kind: 'open',
          bridge: 'Good. Now the server side of modern React.',
          interviewer:
            'What are server components and server actions, how do they change data fetching, and what do you need to be careful about?',
          modelAnswer:
            "Server components render only on the server, and ship no JavaScript for themselves to the client. They can be async, so they can `await` a database or internal API directly, with secrets staying on the server. That removes the client-side fetch waterfall of render, effect, fetch, render again, and cuts bundle size. They can't use state, effects or browser APIs, so interactive parts are client components, marked with the `use client` directive, and the server tree passes serializable props into them.\n\nServer actions are functions marked `use server` that a client component can call, usually from a form, and they run on the server. They replace a hand-written endpoint plus fetch for mutations and integrate with revalidation.\n\nWhat I'd be careful about: a server action is a public HTTP endpoint in practice. I must authenticate and authorize inside it and validate its input, for example with Zod, never trusting arguments. I'd also watch for sequential awaits creating server-side waterfalls, so I use `Promise.all` or parallel components, and be deliberate about what crosses the client boundary, since props are serialized.\n\nThis needs a framework, like Next.js, that implements the bundler and routing support. For a pure SPA against my own backend, TanStack Query stays the right tool.",
          keyPoints: [
            'Server components run only on the server and add no client JS',
            'Async data access directly, removing client waterfalls',
            'Client components needed for state and effects; props must serialize',
            'Server actions are public endpoints; authorize and validate input',
            'Needs framework support; SPA keeps using a query library',
          ],
          code: {
            lang: 'tsx',
            source:
              "// app/alerts/page.tsx (server component)\nexport default async function Page() {\n  const alerts = await db.alert.findMany({ where: { open: true } })\n  return <AlertList alerts={alerts} ack={acknowledge} />\n}\n\n// actions.ts\n'use server'\nexport async function acknowledge(formData: FormData) {\n  const session = await requireSession()\n  const id = z.string().uuid().parse(formData.get('id'))\n  await db.alert.update({ where: { id, orgId: session.orgId }, data: { acknowledged: true } })\n  revalidatePath('/alerts')\n}",
          },
        },
        {
          id: 'rx-concurrent-rsc-4',
          kind: 'oneword',
          bridge: 'Good. One vocabulary check on the boundary.',
          interviewer: 'Which directive at the top of a file marks it, and the modules it imports, as client components?',
          accepted: ['use client', '"use client"', "'use client'"],
          explanation:
            "The 'use client' directive marks the boundary between the server and client module graphs. Everything imported from that file is bundled for the browser, so you put it as low in the tree as practical.",
        },
      ],
      takeaway:
        'Concurrent features make rendering interruptible and prioritized; server components move data access to the server. Treat server actions as public endpoints.',
    },

    {
      id: 'rx-ts-narrowing',
      title: 'Discriminated unions, narrowing and unknown',
      level: 'core',
      setup:
        'The TypeScript part of the interview. The interviewer starts from how you model loading and error states.',
      steps: [
        {
          id: 'rx-ts-narrowing-1',
          kind: 'open',
          interviewer:
            "A component has three booleans: isLoading, isError and a nullable data field. How would you model this in TypeScript instead, and how does the compiler help you after that?",
          modelAnswer:
            "Three booleans plus nullable data allow impossible states, like `isLoading` and `isError` both true, and force me to remember combinations. I'd use a discriminated union where a literal `status` field is the tag: `loading`, `error` with an `error`, and `success` with `data`. Now each state carries exactly the data valid for it.\n\nWhen I check `state.status === 'success'`, TypeScript narrows the type, so `state.data` is available and non-null with no assertions. In the other branches accessing `data` is a compile error.\n\nThe second benefit is exhaustiveness. In a `switch` over `status`, I add a `default` branch that assigns the value to a variable of type `never`. If someone adds a new status later, every switch that doesn't handle it fails to compile, which turns a missed case into a build error rather than a production blank screen.\n\nI use this for async state, reducer actions and API results. It's what libraries like TanStack Query expose too. The cost is a bit more verbosity up front, which is cheap compared to the bugs it prevents.",
          keyPoints: [
            'Booleans plus nullable data allow impossible states',
            'Discriminated union with a literal tag',
            'Narrowing exposes data only in the valid branch',
            'Exhaustiveness check with never',
            'Applies to async state, actions, API results',
          ],
          code: {
            lang: 'typescript',
            source:
              "type AsyncState<T> =\n  | { status: 'loading' }\n  | { status: 'error'; error: Error }\n  | { status: 'success'; data: T }\n\nfunction describe(s: AsyncState<User>): string {\n  switch (s.status) {\n    case 'loading': return 'Loading'\n    case 'error': return s.error.message\n    case 'success': return s.data.name\n    default: {\n      const _exhaustive: never = s\n      return _exhaustive\n    }\n  }\n}",
          },
        },
        {
          id: 'rx-ts-narrowing-2',
          kind: 'oneword',
          bridge: 'Good. Now the escape hatches.',
          interviewer: 'Which top type forces you to narrow a value before using it, unlike any, which turns off checking?',
          accepted: ['unknown'],
          explanation:
            'unknown accepts any value but you cannot access properties or call it until you narrow with typeof, instanceof, a type guard or a schema parse. any silently opts out of type checking and spreads through the code.',
        },
        {
          id: 'rx-ts-narrowing-3',
          kind: 'code-bug',
          bridge: 'Right. Now a custom type guard written in a hurry.',
          interviewer: 'The guard compiles, but at runtime null and arrays pass it and crash the code after it. Which line is the bug?',
          code: {
            lang: 'typescript',
            source:
              "interface User { id: number; name: string }\n\nfunction isUser(x: unknown): x is User {\n  return typeof x === 'object'\n}\n\nfunction greet(x: unknown) {\n  if (isUser(x)) return 'Hello ' + x.name.toUpperCase()\n  return 'Hello stranger'\n}",
          },
          bugLines: [4],
          explanation:
            "A type predicate is a promise the compiler trusts without checking. typeof x === 'object' is also true for null and arrays and says nothing about id and name. The guard must verify what it claims, e.g. x !== null && typeof x === 'object' && typeof (x as User).id === 'number' && typeof (x as User).name === 'string', or better, use a schema parse.",
          fixedSource:
            "interface User { id: number; name: string }\n\nfunction isUser(x: unknown): x is User {\n  return typeof x === 'object' && x !== null && typeof (x as User).id === 'number' && typeof (x as User).name === 'string'\n}\n\nfunction greet(x: unknown) {\n  if (isUser(x)) return 'Hello ' + x.name.toUpperCase()\n  return 'Hello stranger'\n}",
        },
        {
          id: 'rx-ts-narrowing-4',
          kind: 'mcq',
          bridge: 'Good. Last, utility types you use daily.',
          interviewer: 'You have async function fetchUser(): Promise<User>. Which type gives you User, the resolved value?',
          options: [
            {
              text: 'ReturnType<typeof fetchUser>',
              why: 'That gives Promise<User>, the promise itself, not the resolved value.',
            },
            {
              text: 'Awaited<ReturnType<typeof fetchUser>>',
              why: 'Correct. ReturnType extracts Promise<User>, and Awaited unwraps it to User.',
            },
            {
              text: 'Parameters<typeof fetchUser>',
              why: 'Parameters gives the tuple of argument types, not the return type.',
            },
            {
              text: 'Partial<typeof fetchUser>',
              why: 'Partial makes properties optional on an object type. It is not a way to read a function return type.',
            },
          ],
          answerIndex: 1,
        },
      ],
      takeaway:
        'Model states as discriminated unions, narrow instead of asserting, prefer unknown to any, and make type guards actually verify what they promise.',
    },

    {
      id: 'rx-zod-boundaries',
      title: 'Typing API responses safely with runtime validation',
      level: 'deep',
      setup:
        'The dashboard consumes JSON from your own backend, and the interviewer asks how far TypeScript types can be trusted.',
      steps: [
        {
          id: 'rx-zod-boundaries-1',
          kind: 'open',
          interviewer:
            'You write const data = (await res.json()) as Metrics. Is the data typed safely? How do you handle API responses properly in TypeScript?',
          modelAnswer:
            "No. `as Metrics` is an assertion, not a check. TypeScript types are erased at runtime, so the compiler just believes me. If the backend renames a field, returns null, or a deploy is partially rolled out, the type says one thing and the runtime does another, and the failure shows up later as `cannot read properties of undefined` far from the cause.\n\nThe network is a trust boundary, so I validate there. I define a Zod schema, and derive the TypeScript type from it with `z.infer`, so type and validation can't drift. Then I parse the response with `safeParse` or `parse`, and handle failure explicitly: report it to error tracking with the issue details and show a controlled error state.\n\nI wrap that in a small typed fetch helper that takes a schema, checks `res.ok`, parses JSON, validates, and returns `T`. Every call site then gets a validated type for free.\n\nTrade-offs: validation costs some CPU and bundle size, so for huge payloads I'd validate selectively or at the edge. And if I own both sides, an OpenAPI-generated client reduces drift at build time, but runtime validation still protects against deploy skew. I'd start with Zod at the boundaries that matter.",
          keyPoints: [
            'as is an assertion; types are erased at runtime',
            'Validate at the network boundary with a schema',
            'Derive the type from the schema with z.infer',
            'Handle parse failure explicitly and report it',
            'Typed fetch helper; mention generated clients and cost trade-offs',
          ],
          code: {
            lang: 'typescript',
            source:
              "import { z } from 'zod'\n\nconst MetricsSchema = z.object({\n  cpu: z.number(),\n  series: z.array(z.object({ ts: z.number(), value: z.number() })),\n})\nexport type Metrics = z.infer<typeof MetricsSchema>\n\nexport async function getJson<S extends z.ZodType>(url: string, schema: S): Promise<z.infer<S>> {\n  const res = await fetch(url)\n  if (!res.ok) throw new Error('HTTP ' + res.status)\n  return schema.parse(await res.json())\n}",
          },
        },
        {
          id: 'rx-zod-boundaries-2',
          kind: 'code-bug',
          bridge: 'Good. Review this helper from a teammate.',
          interviewer: 'Which line gives false confidence about the response shape?',
          code: {
            lang: 'typescript',
            source:
              "export async function getUser(id: string): Promise<User> {\n  const res = await fetch('/api/users/' + id)\n  if (!res.ok) throw new Error('HTTP ' + res.status)\n  return (await res.json()) as User\n}",
          },
          bugLines: [4],
          explanation:
            'The cast tells the compiler to trust the JSON without checking it. Parse with a schema, for example return UserSchema.parse(await res.json()), so a wrong shape fails at the boundary with a clear error.',
          fixedSource:
            "export async function getUser(id: string): Promise<User> {\n  const res = await fetch('/api/users/' + id)\n  if (!res.ok) throw new Error('HTTP ' + res.status)\n  return UserSchema.parse(await res.json())\n}",
        },
        {
          id: 'rx-zod-boundaries-3',
          kind: 'code-fill',
          bridge: 'Right. Write the schema-derived type and a non-throwing parse.',
          interviewer: 'Fill in the two Zod calls.',
          lang: 'typescript',
          template:
            "const UserSchema = z.object({ id: z.number(), name: z.string() })\ntype User = z.___<typeof UserSchema>\n\nconst result = UserSchema.___(json)\nif (!result.success) reportError(result.error)",
          blanks: [['infer'], ['safeParse']],
          explanation:
            'z.infer derives the static type from the schema so they cannot diverge. safeParse returns a result object with success true or false instead of throwing, which is convenient for explicit error handling.',
        },
        {
          id: 'rx-zod-boundaries-4',
          kind: 'mcq',
          bridge: "Good. A teammate asks why we need this if we already have strict TypeScript everywhere.",
          interviewer: 'What is the strongest reason runtime validation is still needed at the API boundary?',
          options: [
            {
              text: 'TypeScript strict mode is not able to check function parameters.',
              why: 'Strict mode checks parameters well. The limitation is about data from outside the program.',
            },
            {
              text: 'Types exist only at compile time, so they cannot verify data that arrives over the network at runtime.',
              why: 'Correct. The compiler cannot know what the server will actually send, and mismatches would otherwise surface as confusing failures later.',
            },
            {
              text: 'JSON.parse always returns strings.',
              why: 'JSON.parse returns whatever structure the JSON describes, typed as any, which is exactly why it needs checking.',
            },
            {
              text: 'Zod makes fetch requests faster.',
              why: 'Validation adds work after the response arrives. It does not speed up the request.',
            },
          ],
          answerIndex: 1,
        },
      ],
      takeaway:
        'Never assert API data into a type. Parse at the boundary with a schema, derive the type from it, and fail loudly where the bad data enters.',
    },
    {
      id: 'rx-hydration',
      title: 'Hydration mismatches in production',
      level: 'core',
      setup: 'Error tracking shows a spike of hydration errors on the SSR storefront after a release. Conversion on mobile dipped at the same time.',
      steps: [
        {
          id: 'rx-hydration-1',
          kind: 'open',
          interviewer:
            "Sentry is full of 'Hydration failed because the server rendered HTML didn't match the client'. What causes it, what does it cost us, and how do you hunt it down?",
          modelAnswer:
            "Hydration expects the first client render to produce the same tree as the HTML the server sent. Anything that differs between the two environments breaks that: `Date.now()`, `Math.random()`, time zone or locale formatting, reading `window` or `localStorage` during render, invalid HTML nesting like a `div` inside a `p` that the browser repairs before React sees it, and browser extensions or CDN HTML transforms that rewrite the DOM.\n\nThe cost is real. React 18 and later recovers by throwing away the server HTML for the nearest Suspense boundary, or the whole root, and client-rendering it. So I pay for SSR and still get the slow path, usually with a visible flash and worse INP, and the error noise hides real bugs.\n\nTo hunt it I reproduce in dev, where the message names the mismatching text or attribute (newer React versions print a diff), then look at the component for non-deterministic input. The fix is to render the same thing first, then update after mount: keep the value in state, set it in `useEffect`, or use `useSyncExternalStore` with a `getServerSnapshot`. For ids I use `useId`. I only use `suppressHydrationWarning` on a single text node like a timestamp, never as a blanket fix.\n\nAfterwards I watch the hydration error rate per release in error tracking.",
          keyPoints: [
            'First client render must equal the server HTML',
            'Common causes: time, random, locale, window reads, invalid nesting, extensions',
            'Mismatch forces client re-render of a boundary, losing the SSR benefit',
            'Fix by rendering deterministically then updating after mount',
            'suppressHydrationWarning is a narrow escape hatch',
          ],
        },
        {
          id: 'rx-hydration-2',
          kind: 'code-bug',
          bridge: 'Good. Here is the component the stack trace points at. Where does the mismatch come from?',
          interviewer: 'Which line makes server and client HTML differ?',
          code: {
            lang: 'tsx',
            source:
              "function SaleBanner({ endsAt }: { endsAt: number }) {\n  const label = new Date(endsAt).toLocaleString()\n  return <p>Sale ends {label}</p>\n}",
          },
          bugLines: [2],
          explanation:
            'toLocaleString uses the runtime locale and time zone. The server (often UTC, en-US) and the visitor differ, so the text differs. Format with a fixed locale and time zone, or render a placeholder first and set the local string in an effect after mount.',
          fixedSource:
            "function SaleBanner({ endsAt }: { endsAt: number }) {\n  const label = new Date(endsAt).toLocaleString('en-US', { timeZone: 'UTC' })\n  return <p>Sale ends {label} UTC</p>\n}",
        },
        {
          id: 'rx-hydration-3',
          kind: 'mcq',
          bridge: 'Right. Now a layout decision that tempts people into the same trap.',
          interviewer: 'A component needs to render differently on narrow screens. Which approach avoids a mismatch and extra work?',
          options: [
            { text: 'Check typeof window !== "undefined" in render and read window.innerWidth.', why: 'The server takes the false branch and the client the true one, so the first client render differs from the HTML. This is the classic cause.' },
            { text: 'Add suppressHydrationWarning on the root.', why: 'It only silences the warning on that element. The DOM can still be wrong, and it does not extend to children.' },
            { text: 'Use CSS media or container queries so both render the same markup, and only use JS for what CSS cannot express.', why: 'Correct. The markup is identical on server and client, and no JS runs for the layout switch.' },
          ],
          answerIndex: 2,
        },
        {
          id: 'rx-hydration-4',
          kind: 'oneword',
          bridge: 'Good. Last one, for the label and input pairs we generate.',
          interviewer: 'Which React hook generates ids that match between server and client, for linking a label to an input?',
          accepted: ['useid', 'use id'],
          explanation: 'useId produces an id that is stable across server and client renders. A counter or Math.random would differ between the two and cause a mismatch.',
        },
      ],
      takeaway: 'Make the first client render identical to the server HTML, then diverge after mount. Treat a rising hydration error rate as a release regression.',
    },

    {
      id: 'rx-error-boundaries',
      title: 'Error boundaries and what they miss',
      level: 'core',
      setup: 'One failing widget took down the entire dashboard with a white screen last week.',
      steps: [
        {
          id: 'rx-error-boundaries-1',
          kind: 'open',
          interviewer:
            'A chart component threw during render and the whole app went blank. How do you contain that, and which errors would your fix still not catch?',
          modelAnswer:
            "In React an error thrown during render, with no boundary above it, unmounts the whole tree. That is the white screen. An error boundary catches errors thrown while rendering, in lifecycle methods and in constructors of everything below it, and renders a fallback instead. Boundaries are still class components with `getDerivedStateFromError` and `componentDidCatch`, so I use the `react-error-boundary` package rather than writing one.\n\nPlacement is a product decision. One at the route level so a bad page keeps the shell and navigation, and one around each independent widget, like a chart, so one failure does not blank its neighbours. The fallback needs a retry that resets state, usually via `resetKeys` or changing a `key`.\n\nWhat boundaries do not catch: errors in event handlers, in async code such as promises and `setTimeout`, in server-side rendering, and in the boundary itself. For those I use try/catch and report, plus a global `window.onerror` and `unhandledrejection` handler. With TanStack Query I can set `throwOnError` so fetch errors surface to the boundary.\n\nEvery caught error goes to error tracking with the component stack. I check that the fallback actually renders by throwing in a test.",
          keyPoints: [
            'Uncaught render error unmounts the whole tree',
            'Boundaries catch render, lifecycle and constructor errors of descendants',
            'Place at route and widget level with a reset path',
            'Not caught: event handlers, async code, SSR, the boundary itself',
            'Report with component stack; global handlers for the rest',
          ],
        },
        {
          id: 'rx-error-boundaries-2',
          kind: 'mcq',
          bridge: 'Good. Let me check the edge you listed.',
          interviewer: 'Inside a widget under an error boundary, an onClick handler calls an async save function that rejects. What happens?',
          options: [
            { text: 'The boundary catches it and shows the fallback.', why: 'Boundaries only catch errors thrown during rendering and lifecycle, not in event handlers or promise rejections.' },
            { text: 'The boundary does not see it. It becomes an unhandled promise rejection unless the handler catches and reports it.', why: 'Correct. You need try/catch in the handler, then set error state or report. Rethrowing from state during render would route it to the boundary if you want that.' },
            { text: 'React retries the handler once, then shows the fallback.', why: 'React does not retry handlers or promise rejections.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'rx-error-boundaries-3',
          kind: 'code-fill',
          bridge: 'Right. Wire it up so a retry works after the user switches accounts.',
          interviewer: 'Complete the boundary with a fallback and a reset trigger.',
          lang: 'tsx',
          template:
            "<ErrorBoundary ___={<ChartFailed />} onError={reportToSentry} ___={[accountId]}>\n  <RevenueChart accountId={accountId} />\n</ErrorBoundary>",
          blanks: [['fallback'], ['resetKeys']],
          explanation:
            'fallback is what renders after an error, and resetKeys clears the error state when any listed value changes, so switching accounts retries the chart instead of staying stuck on the fallback.',
        },
      ],
      takeaway: 'Contain failures with boundaries at route and widget level, and handle event and async errors explicitly.',
    },
  ],
}
