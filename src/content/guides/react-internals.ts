import type { Guide } from '../guide-schema'

export const guide: Guide = {
  "slug": "react-internals",
  "intro": "This guide explains how React turns state into pixels and why the common bugs happen, then makes you cause and fix them. You will learn the trigger, render and commit cycle; how reconciliation and keys decide what is the same component; why state is a snapshot with batching and bail-outs; how hooks are slots matched by call order; why closures go stale and what a dependency array really says; how to avoid effect races; what drives re-render cost; what concurrent rendering, Suspense and server components change; where each kind of state should live; how to type and validate data in TypeScript; and how hydration mismatches and error boundaries behave in production. Every concept section ends in code with its real output from a Vitest and jsdom lab project on React 19.3.1, and three labs have you profile and fix a dashboard, debug four broken components, and fix a leaking effect. It does not cover React Native, the internals of the scheduler's lane model, building a framework on server components, CSS and accessibility patterns, or testing strategy beyond the lab harness; the sources point to where to go next.",
  "readingMinutes": 85,
  "sections": [
    {
      "id": "mental-model",
      "title": "The mental model: elements, render, commit",
      "blocks": [
        {
          "type": "p",
          "text": "React is a function from state to a description of a screen. Components are functions that take props and return **elements**: plain JavaScript objects that say \"a `span` with this text\" or \"a `Price` with `value: 5`\". An element is not a DOM node and costs almost nothing to create. React takes the elements your components return, works out what changed since last time, and makes the browser match. Most confusing React bugs are misunderstandings of when your functions run, what they close over, or how React decides that two elements are the same thing."
        },
        {
          "type": "p",
          "text": "Every screen update has three steps, which react.dev calls trigger, render and commit. **Trigger**: the first mount (`createRoot(...).render(...)`) or a state setter. **Render**: React calls your component functions, from the component whose state changed down through everything it returns, to get a new tree of elements. **Commit**: React compares that tree with the previous one, applies the smallest set of DOM changes, runs layout effects, lets the browser paint, then runs passive effects (`useEffect`). Render is pure computation and may be repeated, paused or discarded; commit is the only phase that touches the DOM."
        },
        {
          "type": "p",
          "text": "The word that trips people up is \"re-render\". It means your function was called again, not that the DOM was rebuilt. If the function returns the same elements, React commits nothing for that subtree. That is why the first rule of React performance is to measure before reaching for `memo`: function calls are usually cheap and unnecessary DOM writes are rare."
        },
        {
          "type": "terms",
          "items": [
            {
              "term": "Element",
              "meaning": "A plain object describing what to show: a type (a string like div or a component function), props and a key. Components return elements."
            },
            {
              "term": "Fiber",
              "meaning": "React's internal record for one component instance or DOM node: its type, key, props, hook state and links to its parent, first child and next sibling. The tree of fibers is what persists between renders."
            },
            {
              "term": "Render phase",
              "meaning": "React calls components to compute the next tree. It must be pure, and in concurrent React it can be interrupted or discarded."
            },
            {
              "term": "Commit phase",
              "meaning": "React applies the computed changes to the DOM, runs layout effects, then schedules passive effects. It cannot be interrupted."
            },
            {
              "term": "Reconciliation",
              "meaning": "The diffing step that decides, for each position in the tree, whether to reuse an existing fiber (keep its state and DOM node) or create a new one."
            }
          ]
        },
        {
          "type": "p",
          "text": "The mental model also fixes what React is not doing. It does not watch which components read which state: when state changes, React re-renders that component and, by default, everything below it. Skipping that work is opt-in (`memo`, or the React Compiler). Each fiber also holds the hook state for its component instance and is found by type, position and key; hooks, keys and state preservation all follow from that."
        },
        {
          "type": "p",
          "text": "The labs use Vitest with jsdom to run components without a browser. A test runner is a good lab bench for this topic: render counts and DOM mutations become numbers you can assert on. Start with a throwaway project outside any repo."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "A throwaway workbench. Everything in this guide runs inside it; delete the folder when you are done.",
          "source": "mkdir -p /tmp/rx && cd /tmp/rx\nnpm create vite@latest lab -- --template react-ts --no-interactive\ncd lab && npm install\nnpm install -D vitest jsdom @testing-library/react @testing-library/dom\nnpm install zod @tanstack/react-query react-error-boundary\nnpm install -D --legacy-peer-deps eslint eslint-plugin-react-hooks\nmkdir labs\ncat > labs/say.ts <<'EOF'\nexport const say = (line: string) => process.stdout.write(line + '\\n')\nEOF"
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "vite.config.ts: run Vitest in jsdom and look for tests under labs/. The say() helper prints clean lines so test output reads like a log.",
          "source": "import react from '@vitejs/plugin-react'\nimport { defineConfig } from 'vitest/config'\n\nexport default defineConfig({\n  plugins: [react()],\n  test: { environment: 'jsdom', include: ['labs/**/*.test.tsx'] },\n})"
        },
        {
          "type": "p",
          "text": "Versions when this guide was written: react and react-dom 19.3.1, vite 8.4.4, vitest 4.1.12, jsdom 29.1.1, @testing-library/react 16.3.3, @tanstack/react-query 5.108.9, zod 4.6.7, react-error-boundary 6.1.7, eslint 10.17.0 with eslint-plugin-react-hooks 7.1.1, Node 20.20.2. The ESLint examples use plain `.jsx` because typescript-eslint did not yet support the scaffold's TypeScript 7.0."
        },
        {
          "type": "p",
          "text": "First, elements are plain data. This Node script builds an element for `Price`; nothing has been called yet."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "labs/00-element.mjs. The element holds the function in `type`; calling Price yourself returns another element describing a span. React does the calling during render.",
          "source": "import { createElement } from 'react'\n\nfunction Price({ value }) { return createElement('span', null, value) }\n\nconst element = createElement(Price, { value: 5 })\nconsole.log('typeof element.type :', typeof element.type, '(the function itself, not yet called)')\nconsole.log('element.props       :', JSON.stringify(element.props))\nconsole.log('element.key         :', element.key)\nconsole.log('keys on the element :', Object.keys(element).join(', '))\nconsole.log('what Price returns  :', JSON.stringify(Price({ value: 5 }).props), 'with type', JSON.stringify(Price({ value: 5 }).type))"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output. Nothing here touched a DOM.",
          "source": "typeof element.type : function (the function itself, not yet called)\nelement.props       : {\"value\":5}\nelement.key         : null\nkeys on the element : $$typeof, type, key, props, _owner, _store\nwhat Price returns  : {\"children\":5} with type \"span\""
        },
        {
          "type": "p",
          "text": "Now render versus commit on a real component: the `Cart` and `Price` example from the practice chains. A `MutationObserver` records what the DOM actually does."
        },
        {
          "type": "code",
          "lang": "tsx",
          "caption": "labs/01-render-commit.test.tsx. Price has no state and its props never change, yet it renders on every click. The observer records DOM mutations, which are a separate thing.",
          "source": "import { useState } from 'react'\nimport { render, fireEvent, screen } from '@testing-library/react'\nimport { it } from 'vitest'\nimport { say } from './say'\n\nlet priceRenders = 0\n\nfunction Price({ value }: { value: number }) {\n  priceRenders++\n  return <span data-testid=\"price\">{value}</span>\n}\n\nfunction Cart() {\n  const [clicks, setClicks] = useState(0)\n  return (\n    <div>\n      <button onClick={() => setClicks(clicks + 1)}>{clicks}</button>\n      <Price value={5} />\n    </div>\n  )\n}\n\nit('render is not commit', () => {\n  const { container } = render(<Cart />)\n  const log: string[] = []\n  new MutationObserver((records) => {\n    for (const r of records) log.push(`${r.type} on ${r.target.nodeName}`)\n  }).observe(container, { subtree: true, childList: true, characterData: true, attributes: true })\n\n  say(`after mount:  Price rendered ${priceRenders}x`)\n  fireEvent.click(screen.getByRole('button'))\n  fireEvent.click(screen.getByRole('button'))\n  return Promise.resolve().then(() => {\n    say(`after 2 clicks: Price rendered ${priceRenders}x`)\n    say(`DOM mutations: ${JSON.stringify(log)}`)\n  })\n})"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Run it. The --reporter=dot flag keeps Vitest quiet so only the say() lines stand out.",
          "source": "npx vitest run labs/01 --reporter=dot"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output from the lab project. Price rendered three times (mount plus two clicks) but the only DOM mutations are text changes inside the button.",
          "source": "after mount:  Price rendered 1x\nafter 2 clicks: Price rendered 3x\nDOM mutations: [\"characterData on #text\",\"characterData on #text\"]"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: counting what a click costs",
          "text": "Mount renders Price once. Two clicks each re-render Cart and, with no `memo`, Price: 1 + 2 = 3 renders, matching the output. The observer saw two `characterData` records on the button's text and none in Price's span: React diffed the span, found identical text and wrote nothing. Three renders, two DOM writes, none in Price. Wrapping Price in `memo` to save DOM work would have saved none."
        }
      ]
    },
    {
      "id": "reconciliation-keys",
      "title": "Reconciliation and keys: how React decides what is the same thing",
      "blocks": [
        {
          "type": "p",
          "text": "After a render, React holds two trees: the current fibers and the elements you just returned. Reconciliation matches them, with a rule simple enough to run in linear time. At each position compare the **type**. A different type (a `section` where a `div` was, or a different component function) means discard the old subtree, state included, and build the new one. The same type means keep the fiber, its state and its DOM node, and update the props."
        },
        {
          "type": "p",
          "text": "For lists, position alone would be a poor identity, so React uses the **key**. Among siblings, the key is part of the identity: same type and same key means \"this is the same item\", wherever it moved to. Without keys React falls back to the index, which is fine for a list that only ever appends and wrong for anything that is reordered, filtered or has items deleted from the front. The reason is that state lives on the fiber, and the fiber is matched by key. With index keys, deleting the first row leaves row 0's fiber in place and hands it the data that used to be in row 1, so any state kept in that fiber (an uncontrolled input's text, a local `useState`, focus) now belongs to the wrong data."
        },
        {
          "type": "p",
          "text": "Three consequences matter day to day. State is preserved or reset by identity, so changing a `key` is the supported way to reset a component, cleaner than an effect that clears fields. A key must be stable across renders: `Math.random()` is unique but changes every render, so the whole list remounts each time. And never define a component inside another component's body: each parent render creates a new function, React sees a new type, and the inner component's state is destroyed every time (react.dev, \"Preserving and Resetting State\")."
        },
        {
          "type": "p",
          "text": "The experiment below renders three rows, types into each row's uncontrolled input, deletes the first row, and prints what the remaining rows show. The only thing that changes between runs is the key function. `mount effects` counts how many times a row component mounted in total, which exposes needless remounts."
        },
        {
          "type": "code",
          "lang": "tsx",
          "caption": "labs/02-keys.test.tsx. The scenario() helper runs the same steps with three key strategies.",
          "source": "import { useEffect, useState } from 'react'\nimport { render, fireEvent, screen } from '@testing-library/react'\nimport { it } from 'vitest'\nimport { say } from './say'\n\ntype Row = { id: string; label: string }\nconst rows: Row[] = [\n  { id: 'a', label: 'Design' },\n  { id: 'b', label: 'Build' },\n  { id: 'c', label: 'Ship' },\n]\nlet mounts = 0\n\nfunction Line({ row }: { row: Row }) {\n  useEffect(() => { mounts++ }, [])\n  return <li><b>{row.label}</b> <input aria-label={row.label} /></li>\n}\n\nfunction List({ keyOf }: { keyOf: (r: Row, i: number) => string | number }) {\n  const [items, setItems] = useState(rows)\n  return (\n    <div>\n      <button onClick={() => setItems(items.slice(1))}>delete first</button>\n      <ul>{items.map((r, i) => <Line key={keyOf(r, i)} row={r} />)}</ul>\n    </div>\n  )\n}\n\nfunction scenario(name: string, keyOf: (r: Row, i: number) => string | number) {\n  it(name, () => {\n    mounts = 0\n    const { unmount } = render(<List keyOf={keyOf} />)\n    const typed = ['Design', 'Build', 'Ship']\n    for (const l of typed) fireEvent.change(screen.getByLabelText(l), { target: { value: `typed-in-${l}` } })\n    fireEvent.click(screen.getByText('delete first'))\n    const after = [...document.querySelectorAll('li')].map(\n      (li) => `${li.querySelector('b')!.textContent}=\"${li.querySelector('input')!.value}\"`,\n    )\n    say(`${name.padEnd(12)} rows after delete: ${after.join('  ')}  (mount effects: ${mounts})`)\n    unmount()\n  })\n}\n\nscenario('index key', (_r, i) => i)\nscenario('id key', (r) => r.id)\nscenario('random key', () => String(Math.random()))"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output from the lab project. With index keys the Build row shows text typed into Design. With random keys nothing is lost to the wrong row, but everything is lost and 2 extra mounts happen.",
          "source": "index key    rows after delete: Build=\"typed-in-Design\"  Ship=\"typed-in-Build\"  (mount effects: 3)\nid key       rows after delete: Build=\"typed-in-Build\"  Ship=\"typed-in-Ship\"  (mount effects: 3)\nrandom key   rows after delete: Build=\"\"  Ship=\"\"  (mount effects: 5)"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: reading the three lines",
          "text": "Index key: after deleting Design, the fiber at index 0 (holding \"typed-in-Design\") is reused for Build, so Build shows Design's text and Ship shows Build's; no remount happened, so mount effects stays 3. Id key: React removes the fiber for id `a` and keeps `b` and `c` with their inputs. Random key: both remaining rows mount fresh (3 + 2 = 5 mounts) and their text is empty. Both failures have one cause: an identity that does not follow the data."
        },
        {
          "type": "code",
          "lang": "tsx",
          "caption": "Two idioms from the chains. Key by data id for lists; key by the entity id to reset a form when the selection changes.",
          "source": "{lines.map((line) => (\n  <LineItemRow key={line.id} line={line} onRemove={() => remove(line.id)} />\n))}\n\n// resets every piece of state inside ProfileForm when the user changes\n<ProfileForm key={user.id} user={user} />"
        },
        {
          "type": "code",
          "lang": "tsx",
          "caption": "The nested definition trap. Counter is a new function on every Page render, so its state is lost whenever Page re-renders. Move it to module scope.",
          "source": "function Page() {\n  const [theme, setTheme] = useState('dark')\n\n  function Counter() {\n    const [n, setN] = useState(0)\n    return <button onClick={() => setN(n + 1)}>{n}</button>\n  }\n\n  return (\n    <>\n      <button onClick={() => setTheme('light')}>theme</button>\n      <Counter />\n    </>\n  )\n}"
        },
        {
          "type": "callout",
          "tone": "practice",
          "title": "In practice: what the React docs say about identity",
          "text": "\"Preserving and Resetting State\" on react.dev states that React keeps state for as long as the same component is rendered at the same position in the tree, and that keys are \"part of the position\". It also lists the nested-definition mistake explicitly and says to declare component functions at the top level. \"You Might Not Need an Effect\" recommends passing an identity prop as `key` to reset state instead of writing an effect that calls setState."
        }
      ]
    },
    {
      "id": "state-updates",
      "title": "State updates: snapshots, batching, updaters and bail-outs",
      "blocks": [
        {
          "type": "p",
          "text": "Inside one render, `count` is a constant. A render is a snapshot: the props, state and handlers it creates all refer to the values from that render, and they stay that way even after the state changes. Calling `setCount(count + 1)` does not change `count` in the code that is running; it schedules a new render where `count` has a new value. This is the single most useful fact for understanding both stale closures (next section) and the common surprise that calling a setter three times adds only one."
        },
        {
          "type": "p",
          "text": "React **batches** updates: several setters called in one event handler produce one re-render at the end, not one per call. That has been true for all updates since React 18's automatic batching, including ones inside promises and timeouts. Within that single render, each state variable's queued updates are applied in order. A plain value replaces; a function (an **updater**) receives the latest queued value. That is why `setN(n + 1)` twice yields `n + 1` while `setN(x => x + 1)` twice yields `n + 2`."
        },
        {
          "type": "p",
          "text": "The last rule is the bail-out. When you set state, React compares the new value with the current one using `Object.is`. If they are equal, React does not re-render and does not commit. For numbers and strings that is exactly what you want. For objects and arrays it is a trap: pushing onto the array that is already in state and passing that same array back is an identical reference, so React sees no change and the screen stays put. State must be replaced, never mutated. The same applies to reducers: a reducer that mutates and returns the old object bails out for the same reason."
        },
        {
          "type": "code",
          "lang": "tsx",
          "caption": "labs/03-state-updates.test.tsx. Three experiments: batching four setters, plain values versus an updater, and a mutating handler versus a copying one.",
          "source": "import { useState } from 'react'\nimport { cleanup, render, fireEvent, screen } from '@testing-library/react'\nimport { afterEach, it } from 'vitest'\nimport { say } from './say'\n\nlet renders = 0\nafterEach(cleanup)\n\nfunction Batch() {\n  renders++\n  const [a, setA] = useState(0)\n  const [b, setB] = useState(0)\n  return (\n    <button onClick={() => { setA(a + 1); setB(b + 1); setA(a + 1); setA(a + 1) }}>\n      a={a} b={b}\n    </button>\n  )\n}\n\nfunction Updater() {\n  const [n, setN] = useState(0)\n  return <button onClick={() => { setN(n + 1); setN(n + 1); setN((x) => x + 1) }}>n={n}</button>\n}\n\nfunction Todos({ mutate }: { mutate: boolean }) {\n  const [items, setItems] = useState<string[]>([])\n  renders++\n  const add = () => {\n    if (mutate) {\n      items.push('x')\n      setItems(items)\n    } else {\n      setItems((p) => [...p, 'x'])\n    }\n  }\n  return (\n    <div>\n      <button onClick={add}>add</button>\n      <span data-testid=\"len\">{items.length}</span>\n    </div>\n  )\n}\n\nit('batching and updaters', () => {\n  renders = 0\n  render(<Batch />)\n  fireEvent.click(screen.getByRole('button'))\n  say(`4 setState calls in one handler -> ${renders - 1} extra render(s); text: ${screen.getByRole('button').textContent}`)\n  render(<Updater />)\n  const b = screen.getByText('n=0')\n  fireEvent.click(b)\n  say(`setN(n+1), setN(n+1), setN(x=>x+1) from n=0 -> ${screen.getByText(/^n=/).textContent}`)\n})\n\nit('mutation bails out', () => {\n  for (const mutate of [true, false]) {\n    renders = 0\n    const { unmount } = render(<Todos mutate={mutate} />)\n    fireEvent.click(screen.getByText('add'))\n    say(`mutate=${String(mutate).padEnd(5)} renders=${renders} screen length=${screen.getByTestId('len').textContent}`)\n    unmount()\n  }\n})"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output from the lab project.",
          "source": "4 setState calls in one handler -> 1 extra render(s); text: a=1 b=1\nsetN(n+1), setN(n+1), setN(x=>x+1) from n=0 -> n=2\nmutate=true  renders=1 screen length=0\nmutate=false renders=2 screen length=1"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: why n ends at 2, not 3",
          "text": "Start from n = 0. The handler queues 1 (`n + 1`), queues 1 again (`n` is still 0 in this snapshot), then runs the updater on the queued 1 and gets 2. Three updaters would have given 3. In the batching case, four setter calls produced one extra render, and `a` ended at 1, not 3, because all three `setA(a + 1)` calls used the same snapshot."
        },
        {
          "type": "code",
          "lang": "tsx",
          "caption": "The fix pattern for lists. Copy, do not mutate, and use the updater form when the next value depends on the previous one.",
          "source": "const add = (text: string) => setItems((prev) => [...prev, text])\nconst remove = (id: string) => setItems((prev) => prev.filter((i) => i.id !== id))\nconst rename = (id: string, name: string) =>\n  setItems((prev) => prev.map((i) => (i.id === id ? { ...i, name } : i)))"
        }
      ]
    },
    {
      "id": "hooks-internals",
      "title": "How hooks work: slots, call order, refs, reducers and custom hooks",
      "blocks": [
        {
          "type": "p",
          "text": "A hook call like `useState(0)` carries no name. React cannot tell which state you mean except by **when** in the render you asked. Each component instance's fiber keeps an ordered list of hook slots. On the first render every hook call appends a slot. On later renders React walks that list from the start, handing slot 0 to the first hook call, slot 1 to the second, and so on. The whole mechanism depends on one invariant: every render calls the same hooks in the same order."
        },
        {
          "type": "p",
          "text": "That explains the rules of hooks. Call hooks at the top level of a component or a custom hook, never inside conditions, loops, nested functions, `try/catch`, or after an early return. The React docs list these cases and recommend `eslint-plugin-react-hooks` to enforce them. The reason is not stylistic: a conditional call shifts every later hook by one slot. You can see the failure in 15 lines of plain JavaScript by building a toy runtime where hook state is an array and a cursor."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "labs/04-mini-hooks.mjs. A toy useState: an array of slots and a cursor reset at the start of each render. Checkout calls its first hook conditionally.",
          "source": "// A toy runtime: hook state is an ordered array of slots, matched only by call order.\nlet slots = []\nlet cursor = 0\n\nfunction useState(initial) {\n  const i = cursor++\n  if (!(i in slots)) slots[i] = initial\n  const set = (v) => { slots[i] = v }\n  return [slots[i], set]\n}\n\nfunction renderComponent(component, props) {\n  cursor = 0\n  return component(props)\n}\n\nfunction Checkout({ hasPromo }) {\n  let code = 'none'\n  if (hasPromo) [code] = useState('SAVE10')\n  const [qty, setQty] = useState(1)\n  return { code, qty, setQty }\n}\n\nconst r1 = renderComponent(Checkout, { hasPromo: true })\nr1.setQty(5)\nconsole.log('render 1 hasPromo=true :', r1.code, r1.qty, '| slots', JSON.stringify(slots))\n\nconst r2 = renderComponent(Checkout, { hasPromo: false })\nconsole.log('render 2 hasPromo=false:', r2.code, r2.qty, '| slots', JSON.stringify(slots))"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Run it with plain Node.",
          "source": "node labs/04-mini-hooks.mjs"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output. In render 2 the promo hook is skipped, so the quantity hook reads slot 0 and gets the promo code string.",
          "source": "render 1 hasPromo=true : SAVE10 1 | slots [\"SAVE10\",5]\nrender 2 hasPromo=false: none SAVE10 | slots [\"SAVE10\",5]"
        },
        {
          "type": "p",
          "text": "Real React detects some of this and throws or warns. The next test renders `Panel` with a `null` user, then with a user. The early return skips the second `useState` on the first render, so the second render has more hooks than the first."
        },
        {
          "type": "code",
          "lang": "tsx",
          "caption": "labs/05-hook-order.test.tsx. The early return sits between two hooks.",
          "source": "import { useState } from 'react'\nimport { render } from '@testing-library/react'\nimport { it, vi } from 'vitest'\nimport { say } from './say'\n\nfunction Panel({ user }: { user: { name: string } | null }) {\n  const [open] = useState(false)\n  if (!user) return null\n  const [tab] = useState('overview')\n  return <p>{String(open)} {tab}</p>\n}\n\nit('changing the hook count between renders', () => {\n  const errors: string[] = []\n  vi.spyOn(console, 'error').mockImplementation((...a) => errors.push(String(a[0]).split('\\n')[0]))\n  const { rerender } = render(<Panel user={null} />)\n  try {\n    rerender(<Panel user={{ name: 'ada' }} />)\n  } catch (e) {\n    say('thrown: ' + (e as Error).message)\n  }\n  say('console.error: ' + JSON.stringify(errors.slice(0, 2)))\n})"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output from the lab project. React throws the first message and logs the second (console.error is mocked so we can read it).",
          "source": "thrown: Rendered more hooks than during the previous render.\nconsole.error: [\"React has detected a change in the order of Hooks called by %s. This will lead to bugs and errors if not fixed. For more information, read the Rules of Hooks: https://react.dev/link/rules-of-hooks\"]"
        },
        {
          "type": "p",
          "text": "The linter catches the same bug before it runs. A file with a stale-closure effect and the conditional hook, checked with the two rules from `eslint-plugin-react-hooks`:"
        },
        {
          "type": "code",
          "lang": "tsx",
          "caption": "lint/bad.jsx (plain JSX so the default parser works) and the flat config used to check it.",
          "source": "import { useEffect, useState } from 'react'\n\nexport function Ticker({ step }) {\n  const [count, setCount] = useState(0)\n  useEffect(() => {\n    const id = setInterval(() => setCount(count + step), 1000)\n    return () => clearInterval(id)\n  }, [])\n  return <span>{count}</span>\n}\n\nexport function Panel({ user }) {\n  const [open, setOpen] = useState(false)\n  if (!user) return null\n  const [tab, setTab] = useState('overview')\n  return <button onClick={() => setOpen(!open)}>{tab}</button>\n}"
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "eslint.config.js. rules-of-hooks is an error; exhaustive-deps is set to warn here and is worth promoting to an error in CI.",
          "source": "import reactHooks from 'eslint-plugin-react-hooks'\n\nexport default [\n  {\n    files: ['**/*.jsx'],\n    languageOptions: { ecmaVersion: 2022, sourceType: 'module', parserOptions: { ecmaFeatures: { jsx: true } } },\n    plugins: { 'react-hooks': reactHooks },\n    rules: { 'react-hooks/rules-of-hooks': 'error', 'react-hooks/exhaustive-deps': 'warn' },\n  },\n]"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Run it.",
          "source": "npx eslint lint/bad.jsx"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output from the lab project. The first message is the stale-closure problem from the next section; the second is the conditional hook.",
          "source": "/private/tmp/claude-501/-Users-madhur-orca-projects-Engineering/f23b7b72-6275-4d92-b1aa-a4bae1e78cbf/scratchpad/rx/lab/lint/bad.jsx\n   8:6   warning  React Hook useEffect has missing dependencies: 'count' and 'step'. Either include them or remove the dependency array. You can also do a functional update 'setCount(c => ...)' if you only need 'count' in the 'setCount' call  react-hooks/exhaustive-deps\n  15:25  error    React Hook \"useState\" is called conditionally. React Hooks must be called in the exact same order in every component render. Did you accidentally call a React Hook after an early return?                                       react-hooks/rules-of-hooks\n✖ 2 problems (1 error, 1 warning)"
        },
        {
          "type": "p",
          "text": "Three more hooks finish the set. **`useReducer`** suits related fields with named transitions; the reducer is a pure function, so it is easy to unit-test, and `dispatch` is stable. **`useRef`** is a mutable box that survives renders without triggering one: use it for DOM nodes, timer ids and the latest callback, never for anything the screen shows. **Custom hooks** are functions that call hooks and inherit the top-level rule; they package an effect and its state behind one interface."
        },
        {
          "type": "code",
          "lang": "tsx",
          "caption": "labs/11-reducer-ref.test.tsx. A reducer that mutates and returns the same object, a pure one, and a ref whose changes are invisible until something else re-renders.",
          "source": "import { useReducer, useRef, useState } from 'react'\nimport { fireEvent, render, screen } from '@testing-library/react'\nimport { it } from 'vitest'\nimport { say } from './say'\n\ntype State = { filters: string[] }\ntype Action = { type: 'add'; filter: string } | { type: 'reset' }\n\nfunction mutating(state: State, action: Action): State {\n  if (action.type === 'add') { state.filters.push(action.filter); return state }\n  return { filters: [] }\n}\nfunction pure(state: State, action: Action): State {\n  if (action.type === 'add') return { ...state, filters: [...state.filters, action.filter] }\n  return { filters: [] }\n}\n\nfunction Filters({ reducer }: { reducer: (s: State, a: Action) => State }) {\n  const [state, dispatch] = useReducer(reducer, { filters: [] })\n  return <button onClick={() => dispatch({ type: 'add', filter: 'env=prod' })}>{state.filters.length} filters</button>\n}\n\nfunction RefCounter() {\n  const clicks = useRef(0)\n  const [, force] = useState(0)\n  return (\n    <>\n      <button onClick={() => { clicks.current++ }}>ref++</button>\n      <button onClick={() => force((n) => n + 1)}>repaint</button>\n      <output>{clicks.current}</output>\n    </>\n  )\n}\n\nit('a reducer that mutates never repaints', () => {\n  for (const [name, reducer] of [['mutating', mutating], ['pure', pure]] as const) {\n    const { unmount } = render(<Filters reducer={reducer} />)\n    fireEvent.click(screen.getByRole('button'))\n    say(`${name.padEnd(8)} reducer after one dispatch: \"${screen.getByRole('button').textContent}\"`)\n    unmount()\n  }\n})\n\nit('ref changes are invisible to React', () => {\n  render(<RefCounter />)\n  fireEvent.click(screen.getByText('ref++'))\n  fireEvent.click(screen.getByText('ref++'))\n  say(`after 2 ref increments the screen shows ${screen.getByRole('status').textContent}`)\n  fireEvent.click(screen.getByText('repaint'))\n  say(`after an unrelated state update it shows ${screen.getByRole('status').textContent}`)\n})"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output from the lab project. The mutating reducer bails out; the ref only shows its value after an unrelated state update forces a render, which is also a bug (the screen was stale in between).",
          "source": "mutating reducer after one dispatch: \"0 filters\"\npure     reducer after one dispatch: \"1 filters\"\nafter 2 ref increments the screen shows 0\nafter an unrelated state update it shows 2"
        },
        {
          "type": "code",
          "lang": "tsx",
          "caption": "A custom hook from the chains. Cleanup clears the pending timer so only the last value inside the window is applied, and both value and delay are dependencies because the effect reads both.",
          "source": "function useDebouncedValue<T>(value: T, delay = 300): T {\n  const [debounced, setDebounced] = useState(value)\n  useEffect(() => {\n    const id = setTimeout(() => setDebounced(value), delay)\n    return () => clearTimeout(id)\n  }, [value, delay])\n  return debounced\n}"
        }
      ]
    },
    {
      "id": "closures-effects",
      "title": "Closures, effects and dependency arrays",
      "blocks": [
        {
          "type": "p",
          "text": "Because every render is a snapshot, every function created in that render (event handlers, effect callbacks, timers) closes over that render's values. Most of the time this is what you want: a click handler sees the state from the render the user clicked on. It becomes a bug when a long-lived callback outlives its render. An effect with an empty dependency array runs once, after the first render, and the interval inside it keeps calling the function from render 1 forever. That function's `count` is the constant 0, so `setCount(count + 1)` always sets 1."
        },
        {
          "type": "p",
          "text": "The dependency array is not a performance knob. It is a declaration of which render values the effect reads, so React knows when the effect is out of date and must be torn down and set up again. `react-hooks/exhaustive-deps` is telling you the truth about your code. Silencing it does not remove the stale read; it hides it. You have three honest fixes. If the effect only needs the previous state to compute the next, use the **updater** form, which removes the dependency altogether. If the effect really depends on a value, list it and accept that the effect is cleaned up and re-created when it changes. If you need a long-lived subscription that always calls the latest version of a callback without re-subscribing, use an **Effect Event** (`useEffectEvent`, documented on react.dev and available in the React version used here) or, in older code, keep the latest function in a ref."
        },
        {
          "type": "code",
          "lang": "tsx",
          "caption": "labs/06-stale-closure.test.tsx. Same component, three dependency strategies, driven by fake timers one second at a time.",
          "source": "import { useEffect, useState } from 'react'\nimport { act, render } from '@testing-library/react'\nimport { afterEach, beforeEach, it, vi } from 'vitest'\nimport { say } from './say'\n\ntype Variant = 'stale' | 'updater' | 'deps'\n\nfunction Ticker({ variant }: { variant: Variant }) {\n  const [count, setCount] = useState(0)\n  const deps = [] as number[]\n  if (variant === 'deps') deps.push(count)\n\n  useEffect(() => {\n    const tick = () => {\n      if (variant === 'updater') setCount((c) => c + 1)\n      else setCount(count + 1)\n    }\n    const id = setInterval(tick, 1000)\n    return () => clearInterval(id)\n    // eslint-disable-next-line react-hooks/exhaustive-deps\n  }, deps)\n\n  return <span>{count}</span>\n}\n\nbeforeEach(() => vi.useFakeTimers())\nafterEach(() => vi.useRealTimers())\n\nfor (const variant of ['stale', 'updater', 'deps'] as const) {\n  it(variant, () => {\n    const { container, unmount } = render(<Ticker variant={variant} />)\n    for (let s = 0; s < 5; s++) act(() => { vi.advanceTimersByTime(1000) })\n    say(`${variant.padEnd(8)} after 5 s the screen shows: ${container.textContent}`)\n    unmount()\n  })\n}"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output from the lab project. Stale closure shows 1 after five seconds. The updater and the dependency-list versions both show 5.",
          "source": "stale    after 5 s the screen shows: 1\nupdater  after 5 s the screen shows: 5\ndeps     after 5 s the screen shows: 5"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: why the stale version shows 1",
          "text": "Render 1 has `count = 0` and creates a callback that calls `setCount(0 + 1)`. With `[]` the effect never re-runs, so the interval keeps that callback. Tick 1 sets count to 1; ticks 2 to 5 call `setCount(1)` again, the same value, so React bails out. The `deps` variant works by recreating the interval on each change (5 timers over the run); the updater keeps one timer and is the better default."
        },
        {
          "type": "p",
          "text": "Effects also need the right job. An effect synchronizes your component with something outside React: a socket, a browser API, a timer, a non-React widget. It is not for computing data from props and state, and not for reacting to a click. Storing a filtered list in state and updating it from an effect is derived state: the first render commits stale data and the effect triggers a second render. Compute it during render, with `useMemo` only if measured. The experiment counts commits with `Profiler`."
        },
        {
          "type": "code",
          "lang": "tsx",
          "caption": "labs/07-effects.test.tsx. Part 1 counts commits per keystroke for the effect-driven filter versus the derived one. Part 2 logs what Strict Mode does to an effect.",
          "source": "import { Profiler, StrictMode, useEffect, useMemo, useState } from 'react'\nimport { act, fireEvent, render, screen } from '@testing-library/react'\nimport { it } from 'vitest'\nimport { say } from './say'\n\nconst items = Array.from({ length: 10 }, (_, i) => ({ name: `item-${i}` }))\n\nfunction EffectFilter({ onCommit }: { onCommit: () => void }) {\n  const [query, setQuery] = useState('')\n  const [visible, setVisible] = useState(items)\n  useEffect(() => { setVisible(items.filter((i) => i.name.includes(query))) }, [query])\n  return (\n    <Profiler id=\"f\" onRender={onCommit}>\n      <input aria-label=\"q\" value={query} onChange={(e) => setQuery(e.target.value)} />\n      <p>{visible.length}</p>\n    </Profiler>\n  )\n}\n\nfunction DerivedFilter({ onCommit }: { onCommit: () => void }) {\n  const [query, setQuery] = useState('')\n  const visible = useMemo(() => items.filter((i) => i.name.includes(query)), [query])\n  return (\n    <Profiler id=\"f\" onRender={onCommit}>\n      <input aria-label=\"q\" value={query} onChange={(e) => setQuery(e.target.value)} />\n      <p>{visible.length}</p>\n    </Profiler>\n  )\n}\n\nit('derived state in an effect costs a second commit', () => {\n  for (const [name, Component] of [['effect + state', EffectFilter], ['derived in render', DerivedFilter]] as const) {\n    let commits = 0\n    const { unmount } = render(<Component onCommit={() => { commits++ }} />)\n    commits = 0\n    fireEvent.change(screen.getByLabelText('q'), { target: { value: 'item-3' } })\n    say(`${name.padEnd(18)} one keystroke -> ${commits} commit(s), shows ${screen.getByText(/^\\d+$/).textContent}`)\n    unmount()\n  }\n})\n\nit('Strict Mode runs setup, cleanup, setup', () => {\n  const events: string[] = []\n  function Room({ id }: { id: string }) {\n    useEffect(() => {\n      events.push(`connect ${id}`)\n      return () => { events.push(`disconnect ${id}`) }\n    }, [id])\n    return null\n  }\n  const { rerender, unmount } = render(<StrictMode><Room id=\"a\" /></StrictMode>)\n  say('mount:     ' + events.splice(0).join(', '))\n  rerender(<StrictMode><Room id=\"b\" /></StrictMode>)\n  say('id a -> b: ' + events.splice(0).join(', '))\n  act(() => unmount())\n  say('unmount:   ' + events.splice(0).join(', '))\n})"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output from the lab project. The effect version commits twice for one keystroke. Under Strict Mode a new mount runs setup, cleanup, setup; a dependency change and an unmount run cleanup normally.",
          "source": "effect + state     one keystroke -> 2 commit(s), shows 1\nderived in render  one keystroke -> 1 commit(s), shows 1\nmount:     connect a, disconnect a, connect a\nid a -> b: disconnect a, connect b\nunmount:   disconnect b"
        },
        {
          "type": "p",
          "text": "The Strict Mode lines are why cleanup must be the exact inverse of setup. In development React mounts, unmounts and remounts once to prove that setup, cleanup, setup leaves one subscription, not two. It does not happen in production. For work that must run once per page load, react.dev suggests a module-level flag, not fighting Strict Mode."
        }
      ]
    },
    {
      "id": "data-races",
      "title": "Fetching in effects: races, cancellation and why a query library exists",
      "blocks": [
        {
          "type": "p",
          "text": "Fetching data from an effect looks innocent and has one nasty failure. Each keystroke in a search box changes `query`, the effect runs again, and a new request goes out. Responses come back in any order. If the request for \"a\" is slow and the request for \"ab\" is fast, \"ab\" arrives first and renders, then the stale \"a\" response arrives and overwrites it. The box says \"ab\" and the table shows results for \"a\". Nothing in React prevents this; the effect from render 1 is still allowed to call `setState` when its promise resolves."
        },
        {
          "type": "p",
          "text": "The fix is to make the effect cancel its predecessor. The cleanup function runs before the next effect (and on unmount), so it is the right place to say \"the result I am waiting for is no longer wanted\". There are two techniques. An **ignore flag** set in cleanup and checked before `setState` is simple and is the pattern shown in the react.dev docs, but the request still runs to completion. An **`AbortController`** passed to `fetch` as `signal` and aborted in cleanup also stops the network work, and the aborted promise rejects with an `AbortError` that you must ignore. Debouncing the input reduces how many requests you send, which helps the server, but it does not fix ordering: two requests can still overlap on a slow network. Use both when you need both."
        },
        {
          "type": "p",
          "text": "The test below makes ordering deterministic. A fake `search` returns a promise that the test resolves by hand, in the wrong order: the reply for \"ab\" first, then the slow reply for \"a\". Three guard modes run the same scenario."
        },
        {
          "type": "code",
          "lang": "tsx",
          "caption": "labs/08-race.test.tsx. makeSearch() lets the test resolve requests in any order. The guard prop switches between no protection, an ignore flag and abort.",
          "source": "import { useEffect, useState } from 'react'\nimport { act, fireEvent, render, screen } from '@testing-library/react'\nimport { it } from 'vitest'\nimport { say } from './say'\n\ntype Search = (q: string, signal: AbortSignal) => Promise<string>\ntype Guard = 'none' | 'ignore' | 'abort'\n\nfunction Results({ query, search, guard }: { query: string; search: Search; guard: Guard }) {\n  const [result, setResult] = useState('(nothing yet)')\n  useEffect(() => {\n    let ignore = false\n    const controller = new AbortController()\n    search(query, controller.signal)\n      .then((r) => { if (guard !== 'ignore' || !ignore) setResult(r) })\n      .catch((e: Error) => { if (e.name !== 'AbortError') throw e })\n    return () => {\n      ignore = true\n      if (guard === 'abort') controller.abort()\n    }\n  }, [query, search, guard])\n  return <p data-testid=\"out\">{result}</p>\n}\n\nfunction Box({ search, guard }: { search: Search; guard: Guard }) {\n  const [q, setQ] = useState('a')\n  return (\n    <>\n      <input aria-label=\"q\" value={q} onChange={(e) => setQ(e.target.value)} />\n      <Results query={q} search={search} guard={guard} />\n    </>\n  )\n}\n\nfunction makeSearch() {\n  const pending = new Map<string, (v: string) => void>()\n  const search: Search = (q, signal) =>\n    new Promise((resolve, reject) => {\n      pending.set(q, () => resolve(`results for \"${q}\"`))\n      signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })))\n    })\n  return { search, finish: (q: string) => pending.get(q)!('') }\n}\n\nfor (const guard of ['none', 'ignore', 'abort'] as const) {\n  it(`guard=${guard}`, async () => {\n    const { search, finish } = makeSearch()\n    const { unmount } = render(<Box search={search} guard={guard} />)\n    fireEvent.change(screen.getByLabelText('q'), { target: { value: 'ab' } })\n    await act(async () => { finish('ab') })\n    await act(async () => { finish('a') })\n    say(`guard=${guard.padEnd(6)} typed \"ab\"; the \"ab\" reply arrived first, then the slow \"a\" reply -> screen: ${screen.getByTestId('out').textContent}`)\n    unmount()\n  })\n}"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output from the lab project. Without a guard the stale reply wins.",
          "source": "guard=none   typed \"ab\"; the \"ab\" reply arrived first, then the slow \"a\" reply -> screen: results for \"a\"\nguard=ignore typed \"ab\"; the \"ab\" reply arrived first, then the slow \"a\" reply -> screen: results for \"ab\"\nguard=abort  typed \"ab\"; the \"ab\" reply arrived first, then the slow \"a\" reply -> screen: results for \"ab\""
        },
        {
          "type": "p",
          "text": "Libraries such as TanStack Query and SWR key each result by the query key, so a response for an old key lands in its own cache entry and cannot overwrite the current one; they also deduplicate in-flight requests, cache and retry. The hand-written effect is still worth knowing because it is what those libraries do for you."
        },
        {
          "type": "code",
          "lang": "tsx",
          "caption": "The AbortController version of the effect from the chains. The catch ignores AbortError so a cancelled request does not set an error.",
          "source": "useEffect(() => {\n  const controller = new AbortController()\n  fetch('/api/search?q=' + encodeURIComponent(query), { signal: controller.signal })\n    .then((r) => r.json())\n    .then(setResults)\n    .catch((e) => { if (e.name !== 'AbortError') setError(e) })\n  return () => controller.abort()\n}, [query])"
        }
      ]
    },
    {
      "id": "rerender-cost",
      "title": "Re-render cost: memo, context, colocation and windowing",
      "blocks": [
        {
          "type": "p",
          "text": "When a dashboard feels slow, the instinct is to add `memo` and `useCallback` everywhere. Resist it. Measure first (React DevTools Profiler on a production-like build, one interaction at a time, with \"record why each component rendered\" on), then shrink the problem so fewer components re-render, then make the remaining renders cheaper, and only then add memoization at specific boundaries. In tests the `Profiler` component gives the same numbers in code."
        },
        {
          "type": "p",
          "text": "**Colocate state**: if one small component needs a value that changes every second, the state belongs there, because a re-render starts at the owner of the state and goes down. **Pass children as props**: elements created by a parent that did not re-render keep their identity, so React skips them. **Use `memo` on expensive components with stable props**: `memo` compares each prop with `Object.is`, so an object, array or function created inline on every parent render defeats it. The experiment renders a `memo(Chart)` under a parent that re-renders six times."
        },
        {
          "type": "code",
          "lang": "tsx",
          "caption": "labs/09-memo-context.test.tsx, part 1 and 2. Same parent, three ways to produce the style prop; then a context provider whose value is an object literal or a useMemo.",
          "source": "import { createContext, memo, useContext, useMemo, useState, type ReactNode } from 'react'\nimport { act, render } from '@testing-library/react'\nimport { it } from 'vitest'\nimport { say } from './say'\n\nconst renders = { chart: 0, consumer: 0 }\n\nconst Chart = memo(function Chart({ style }: { style: { height: number } }) {\n  renders.chart++\n  return <div style={style} />\n})\n\nconst STABLE_STYLE = { height: 300 }\nlet bump: () => void = () => {}\n\nfunction Parent({ mode }: { mode: 'inline' | 'module-const' | 'useMemo' }) {\n  const [n, setN] = useState(0)\n  bump = () => setN((x) => x + 1)\n  const memoized = useMemo(() => ({ height: 300 }), [])\n  let style = STABLE_STYLE\n  if (mode === 'inline') style = { height: 300 }\n  if (mode === 'useMemo') style = memoized\n  return <><p>{n}</p><Chart style={style} /></>\n}\n\nit('memo and prop identity', () => {\n  for (const mode of ['inline', 'module-const', 'useMemo'] as const) {\n    renders.chart = 0\n    const { unmount } = render(<Parent mode={mode} />)\n    for (let i = 0; i < 5; i++) act(() => bump())\n    say(`style=${mode.padEnd(13)} Parent rendered 6x, memo(Chart) rendered ${renders.chart}x`)\n    unmount()\n  }\n})\n\nconst Ctx = createContext({ metrics: [] as number[], theme: 'dark' })\n\nfunction Provider({ stable, children }: { tick: number; stable: boolean; children: ReactNode }) {\n  const metrics = useMemo(() => [1, 2, 3], [])\n  const theme = 'dark'\n  const memoValue = useMemo(() => ({ metrics, theme }), [metrics])\n  let value = { metrics, theme }\n  if (stable) value = memoValue\n  return <Ctx.Provider value={value}>{children}</Ctx.Provider>\n}\n\nfunction Consumer() {\n  renders.consumer++\n  const { theme } = useContext(Ctx)\n  return <i>{theme}</i>\n}\n\nit('context value identity', () => {\n  const consumer = <Consumer />\n  for (const stable of [false, true]) {\n    renders.consumer = 0\n    const { rerender, unmount } = render(<Provider tick={0} stable={stable}>{consumer}</Provider>)\n    for (let t = 1; t <= 5; t++) rerender(<Provider tick={t} stable={stable}>{consumer}</Provider>)\n    let label = 'object literal'\n    if (stable) label = 'useMemo'\n    say(`value ${label.padEnd(14)} -> provider rendered 6x, consumer rendered ${renders.consumer}x`)\n    unmount()\n  }\n})"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output from the lab project. An inline object breaks memo completely; a module constant or useMemo makes the chart render once. The same story holds for a context value.",
          "source": "style=inline        Parent rendered 6x, memo(Chart) rendered 6x\nstyle=module-const  Parent rendered 6x, memo(Chart) rendered 1x\nstyle=useMemo       Parent rendered 6x, memo(Chart) rendered 1x\nvalue object literal -> provider rendered 6x, consumer rendered 6x\nvalue useMemo      -> provider rendered 6x, consumer rendered 1x"
        },
        {
          "type": "p",
          "text": "**Context** has a trap of its own: every consumer re-renders when the provider's `value` changes identity, and `memo` does not block that. A provider that builds `{ metrics, theme }` inline creates a new value on every render. Memoize the value and split contexts by update frequency; for frequently changing data that needs selectors, use a store instead."
        },
        {
          "type": "p",
          "text": "`useMemo` and `useCallback` are for specific jobs: a value passed to a `memo` component or used as another hook's dependency, a measured expensive computation, and context values. They cost code and a dependency array that can be wrong, and React treats them as a hint, so correctness must not depend on the cache. The react.dev docs describe React Compiler as stable and automating much of this; they advise leaving existing memoization in place and using `useMemo`/`useCallback` in new code where you need precise control, such as an effect dependency."
        },
        {
          "type": "p",
          "text": "Sometimes the problem is data size. A table with 50,000 rows creates 50,000 components and DOM nodes on mount. First ask whether anyone reads 50,000 rows: server-side pagination, filtering and sorting often win and shrink the payload too. If one scrolling list is required, use **windowing**: render the viewport plus an overscan buffer and fake the full height with a spacer."
        },
        {
          "type": "code",
          "lang": "tsx",
          "caption": "labs/12-windowing.test.tsx. The window formula, then a comparison of mounting every row versus 33 rows. Use a library (TanStack Virtual, react-window) in real code; this is only the idea.",
          "source": "import { render } from '@testing-library/react'\nimport { it } from 'vitest'\nimport { say } from './say'\n\nconst ROW_HEIGHT = 36\n\nfunction windowRange(scrollTop: number, viewportHeight: number, total: number, overscan: number) {\n  const start = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - overscan)\n  const visibleCount = Math.ceil(viewportHeight / ROW_HEIGHT)\n  const end = Math.min(total, start + visibleCount + overscan * 2)\n  return { start, end }\n}\n\nfunction Rows({ from, to }: { from: number; to: number }) {\n  const out = []\n  for (let i = from; i < to; i++) out.push(<div key={i} style={{ height: ROW_HEIGHT }}>row {i}</div>)\n  return <div>{out}</div>\n}\n\nit('window arithmetic', () => {\n  const total = 50_000\n  say(`spacer height = ${total} * ${ROW_HEIGHT} = ${total * ROW_HEIGHT}px`)\n  for (const scrollTop of [0, 36_000, 1_799_000]) {\n    const { start, end } = windowRange(scrollTop, 600, total, 8)\n    say(`scrollTop=${String(scrollTop).padStart(7)} -> rows ${start}..${end - 1} (${end - start} rendered)`)\n  }\n})\n\nit('cost of mounting everything versus the window', () => {\n  for (const [label, from, to] of [['all 50,000 rows', 0, 50_000], ['window of 33 rows', 1000, 1033]] as const) {\n    const t0 = performance.now()\n    const { container, unmount } = render(<Rows from={from} to={to} />)\n    const ms = performance.now() - t0\n    say(`${label.padEnd(18)} DOM nodes=${container.querySelectorAll('div').length - 1}  mount=${ms.toFixed(0)}ms (machine-dependent)`)\n    unmount()\n  }\n}, 30_000)"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output from the lab project. Timings depend on the machine and on whether other jobs are running; the node counts and ranges do not.",
          "source": "spacer height = 50000 * 36 = 1800000px\nscrollTop=      0 -> rows 0..32 (33 rendered)\nscrollTop=  36000 -> rows 992..1024 (33 rendered)\nscrollTop=1799000 -> rows 49964..49996 (33 rendered)\nall 50,000 rows    DOM nodes=50000  mount=3233ms (machine-dependent)\nwindow of 33 rows  DOM nodes=33  mount=13ms (machine-dependent)"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: the window for scrollTop = 36,000",
          "text": "Row height 36 px, viewport 600 px, overscan 8. First visible row: floor(36,000 / 36) = 1,000. Start: 1,000 - 8 = 992. Visible count: ceil(600 / 36) = 17. End: 992 + 17 + 8 x 2 = 1,025 (exclusive), so rows 992 to 1,024, which is 33 rows. Spacer height: 50,000 x 36 = 1,800,000 px. All 50,000 rows made 50,000 nodes; the window made 33. The cost: find-in-page cannot see unrendered rows, and accessibility needs `aria-rowcount` and `aria-rowindex`."
        }
      ]
    },
    {
      "id": "concurrent-rsc",
      "title": "Concurrent rendering, Suspense and server components",
      "blocks": [
        {
          "type": "p",
          "text": "In older React a render ran to completion and blocked the main thread. **Concurrent rendering** makes the render phase interruptible: React can pause, and discard or restart work when something more urgent arrives. Typing into an input is urgent; re-rendering a big table in response is not. `startTransition` (or `useTransition`, which adds `isPending`) marks an update as a **transition**, rendered in the background and restarted if urgent work arrives. `useDeferredValue` is the sibling for a value you do not control: a lagging copy that catches up in the background."
        },
        {
          "type": "p",
          "text": "Two limits. Transitions do not make slow code fast, only non-blocking, and a transition cannot control a text input, which must stay a synchronous update. For `useDeferredValue` to help, the slow child must be wrapped in `memo`, because during the urgent render the deferred value is still the old one and `memo` lets the child skip. There is no fixed delay: the background render starts as soon as the urgent one finishes."
        },
        {
          "type": "p",
          "text": "The experiment gives each of 20 rows 5 ms of simulated render work (about 100 ms per list render). One run updates input and list with plain `setState`; the other updates the input urgently and the list in `startTransition`. The `Profiler` logs each commit with its render work. React is used directly because real timers are needed."
        },
        {
          "type": "code",
          "lang": "tsx",
          "caption": "labs/13-transition.test.tsx. burn() stands in for expensive render work. type(v, urgent) updates the input state, then the list state either directly or in a transition.",
          "source": "import { Profiler, act, memo, startTransition, useState } from 'react'\nimport { createRoot } from 'react-dom/client'\nimport { it } from 'vitest'\nimport { say } from './say'\n\nconst sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))\nconst t0 = performance.now()\nconst stamp = () => String(Math.round(performance.now() - t0)).padStart(5) + 'ms'\nconst log: string[] = []\n\nfunction burn(ms: number) {\n  const end = performance.now() + ms\n  while (performance.now() < end) { /* stand-in for expensive render work */ }\n}\n\nconst Row = memo(function Row({ q, i }: { q: string; i: number }) {\n  burn(5)\n  return <li>{q}-{i}</li>\n})\n\nlet type: (v: string, urgent: boolean) => void = () => {}\n\nfunction App() {\n  const [input, setInput] = useState('')\n  const [filter, setFilter] = useState('')\n  type = (v, urgent) => {\n    setInput(v)\n    if (urgent) setFilter(v)\n    else startTransition(() => setFilter(v))\n  }\n  return (\n    <Profiler\n      id=\"app\"\n      onRender={(_id, _phase, work) => log.push(`${stamp()}  commit: input=\"${input}\" list=\"${filter}\"  render work ${work.toFixed(0)}ms`)}\n    >\n      <output>{input}</output>\n      <ul>{Array.from({ length: 20 }, (_, i) => <Row key={i} q={filter} i={i} />)}</ul>\n    </Profiler>\n  )\n}\n\nasync function run(urgent: boolean) {\n  const root = createRoot(document.createElement('div'))\n  await act(async () => { root.render(<App />) })\n  log.length = 0\n  const env = globalThis as unknown as Record<string, boolean>\n  env.IS_REACT_ACT_ENVIRONMENT = false\n  type('a', urgent)\n  await sleep(300)\n  type('ab', urgent)\n  await sleep(300)\n  env.IS_REACT_ACT_ENVIRONMENT = true\n  say('--- urgent=' + urgent + ' ---')\n  log.forEach(say)\n  root.unmount()\n}\n\nit('urgent', () => run(true), 10_000)\nit('transition', () => run(false), 10_000)"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output from the lab project (timestamps are milliseconds since the module loaded, machine-dependent; the first lines of the file are shown).",
          "source": "--- plain setState ---\n  250ms  commit: input=\"a\" list=\"a\"  render work 104ms\n  547ms  commit: input=\"ab\" list=\"ab\"  render work 102ms\n--- startTransition for the list ---\n  854ms  commit: input=\"a\" list=\"\"  render work 0ms\n  965ms  commit: input=\"a\" list=\"a\"  render work 103ms\n 1155ms  commit: input=\"ab\" list=\"a\"  render work 0ms\n 1262ms  commit: input=\"ab\" list=\"ab\"  render work 102ms"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: reading the commits",
          "text": "Plain setState: one commit per keystroke, with the full 104 ms list render inside it, so the input text cannot appear until the list is done. Transition: the first commit shows `input=\"a\"` with the old list and 0 ms of render work (the `memo` rows were skipped); the second, 103 ms, updates the list. Total work is the same but the input updated first. No interrupted render was observed here, because the second keystroke arrived after the first transition committed; interruption is described in the react.dev `useTransition` docs and visible in a browser Performance trace, not reproduced in this harness."
        },
        {
          "type": "p",
          "text": "**Suspense** lets a component declare it is not ready (data or lazy code) and shows the nearest fallback. With a transition, React can keep the old UI on screen instead of flashing a spinner. Do not throw promises yourself; use a Suspense-aware library or framework, or `use` with a promise created outside render."
        },
        {
          "type": "p",
          "text": "**Server Components** render only on the server and ship no JavaScript for themselves. They can be `async` and `await` a database directly, which removes the client waterfall of render, effect, fetch, render. They cannot use state, effects or browser APIs; interactive parts are Client Components marked `'use client'`, receiving serializable props. **Server Functions** (`'use server'`) are functions the client can call; passed to a form `action` they are Server Actions. Both need a framework or bundler that implements them (Next.js is the common one); a plain Vite SPA keeps using a query library."
        },
        {
          "type": "code",
          "lang": "tsx",
          "caption": "Not run here (needs a framework such as Next.js). A Server Component reads the database directly; the action authenticates, validates and scopes its query before writing.",
          "source": "// app/alerts/page.tsx  (server component)\nexport default async function Page() {\n  const alerts = await db.alert.findMany({ where: { open: true } })\n  return <AlertList alerts={alerts} ack={acknowledge} />\n}\n\n// actions.ts\n'use server'\nexport async function acknowledge(formData: FormData) {\n  const session = await requireSession()\n  const id = z.string().uuid().parse(formData.get('id'))\n  await db.alert.update({ where: { id, orgId: session.orgId }, data: { acknowledged: true } })\n  revalidatePath('/alerts')\n}"
        },
        {
          "type": "p",
          "text": "The security point people miss: a Server Function is a public HTTP endpoint in practice. The react.dev page shows the server checking input types instead of trusting the client. Authenticate and authorize inside the function, validate arguments with a schema, and scope queries to the caller (`orgId` above). Avoid sequential `await`s that recreate waterfalls; use `Promise.all`."
        }
      ]
    },
    {
      "id": "state-placement",
      "title": "Where state lives: local, lifted, URL, server cache, global store",
      "blocks": [
        {
          "type": "p",
          "text": "Most state-management pain comes from putting state in the wrong place. Ask who owns the data and who reads it. **Local state** is the default; if siblings need it, **lift it**; for rarely changing data read widely (theme, user), use **context**. The biggest split is **server state**: a table of alerts is a cache of data the backend owns, and needs fetching, deduplication, refetching, invalidation and loading and error states. A query library does that job; copying responses into a global store re-implements it badly. State that should survive reload or be shareable goes in the **URL**. Only widely shared, fast-changing client state justifies Zustand or Redux Toolkit."
        },
        {
          "type": "table",
          "head": [
            "State",
            "Where it lives",
            "Why"
          ],
          "rows": [
            [
              "Mobile drawer open, draft text in a box",
              "useState in the component",
              "No one else reads it; the server never sees it"
            ],
            [
              "Selected row shared by a list and a detail panel",
              "Lifted to the common parent",
              "Two siblings need one source of truth"
            ],
            [
              "Theme, current user",
              "Context",
              "Read widely, changes rarely, so re-render cost is small"
            ],
            [
              "Alerts, metrics tables, user profile from the API",
              "Query cache (TanStack Query or SWR)",
              "Backend owns it; needs staleness, refetch, invalidation"
            ],
            [
              "Filters, sort, page, selected tab",
              "URL search params",
              "Survives reload, shareable, back button works"
            ],
            [
              "Live editor selection used by many panels, updated per frame",
              "Zustand or Redux Toolkit store with selectors",
              "Fast-changing shared client state needs selector subscriptions"
            ]
          ],
          "caption": "A placement table. Start at the top and move down only when the row above stops working."
        },
        {
          "type": "p",
          "text": "The query key is how a query library identifies a cache entry: a serializable array such as `['alerts', page]`. Entries with the same key share a cache and deduplicate requests, so include every variable the fetch depends on (page, filters). **Optimistic updates** make a toggle feel instant: write the expected result into the cache before the server answers, and roll back if it fails. The pattern from the TanStack Query docs has three steps. In `onMutate`, cancel in-flight refetches for the key (so a slow response cannot overwrite your optimistic value), snapshot the current cache, write the optimistic value and return the snapshot. In `onError`, restore the snapshot. In `onSettled`, invalidate the query so the cache converges on what the server says."
        },
        {
          "type": "code",
          "lang": "tsx",
          "caption": "labs/16-optimistic.test.tsx. A fake API with a 60 ms mutation that can be made to fail. The component is the pattern above.",
          "source": "import { QueryClient, QueryClientProvider, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'\nimport { act, fireEvent, render, screen, waitFor } from '@testing-library/react'\nimport { it } from 'vitest'\nimport { say } from './say'\n\ntype Alert = { id: string; acknowledged: boolean }\nfunction acknowledge(a: Alert, id: string): Alert {\n  if (a.id !== id) return a\n  return { ...a, acknowledged: true }\n}\n\nlet server: Alert[] = [{ id: 'a1', acknowledged: false }]\nlet failNext = false\nconst sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))\n\nconst api = {\n  list: async () => { await sleep(10); return structuredClone(server) },\n  ack: async (id: string) => {\n    await sleep(60)\n    if (failNext) { failNext = false; throw new Error('HTTP 500') }\n    server = server.map((a) => acknowledge(a, id))\n  },\n}\n\nfunction Alerts() {\n  const queryClient = useQueryClient()\n  const { data } = useQuery({ queryKey: ['alerts'], queryFn: api.list })\n  const ack = useMutation({\n    mutationFn: api.ack,\n    onMutate: async (id: string) => {\n      await queryClient.cancelQueries({ queryKey: ['alerts'] })\n      const previous = queryClient.getQueryData<Alert[]>(['alerts'])\n      queryClient.setQueryData<Alert[]>(['alerts'], (old) => (old || []).map((a) => acknowledge(a, id)))\n      return { previous }\n    },\n    onError: (_e, _id, ctx) => {\n      if (ctx) queryClient.setQueryData(['alerts'], ctx.previous)\n    },\n    onSettled: () => queryClient.invalidateQueries({ queryKey: ['alerts'] }),\n  })\n  return (\n    <>\n      <button onClick={() => ack.mutate('a1')}>ack</button>\n      <output>{data && String(data[0].acknowledged)}</output>\n    </>\n  )\n}\n\nit('optimistic update and rollback', async () => {\n  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })\n  render(<QueryClientProvider client={client}><Alerts /></QueryClientProvider>)\n  await waitFor(() => screen.getByText('false'))\n  const shown = () => screen.getByRole('status').textContent\n\n  fireEvent.click(screen.getByText('ack'))\n  await waitFor(() => screen.getByText('true'))\n  say(`success path: UI flips to ${shown()} immediately; server still says ${server[0].acknowledged}`)\n  await act(async () => { await sleep(150) })\n  say(`success path: after the request settles server says ${server[0].acknowledged}, UI ${shown()}`)\n\n  server = [{ id: 'a1', acknowledged: false }]\n  await act(async () => { await client.invalidateQueries({ queryKey: ['alerts'] }) })\n  failNext = true\n  fireEvent.click(screen.getByText('ack'))\n  await waitFor(() => screen.getByText('true'))\n  say(`failure path: UI flips to ${shown()} immediately`)\n  await act(async () => { await sleep(150) })\n  say(`failure path: request returned 500, UI rolled back to ${shown()}`)\n}, 10_000)"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output from the lab project. The UI flips immediately while the server still has the old value, and the failure path rolls back.",
          "source": "success path: UI flips to true immediately; server still says false\nsuccess path: after the request settles server says true, UI true\nfailure path: UI flips to true immediately\nfailure path: request returned 500, UI rolled back to false"
        },
        {
          "type": "p",
          "text": "Optimistic updates fit low-risk, high-success actions like acknowledging an alert; they are wrong for payments or server-computed results, need idempotent endpoints, and need care when two mutations overlap on one item."
        }
      ]
    },
    {
      "id": "typescript-boundaries",
      "title": "Types in React code: unions, narrowing and validated boundaries",
      "blocks": [
        {
          "type": "p",
          "text": "TypeScript is erased at runtime, so it checks the code you wrote, not the data that arrives. Two practices carry most of the weight in React code. The first is to model state as a **discriminated union**. A component with `isLoading`, `isError` and a nullable `data` allows impossible combinations (loading and error at once) and forces you to remember which fields go together. A union with a literal `status` tag gives each state exactly the fields it can have. Checking `status === 'success'` narrows the type so `data` is available and non-null without assertions, and a `default` branch that assigns the value to `never` turns a forgotten case into a compile error."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "ts/narrowing.ts. A union with a new status the switch does not handle, an unsafe property access, a weak type guard, and unknown used without narrowing.",
          "source": "type AsyncState<T> =\n  | { status: 'loading' }\n  | { status: 'error'; error: Error }\n  | { status: 'stale'; data: T }\n  | { status: 'success'; data: T }\n\nexport function describe(s: AsyncState<{ name: string }>): string {\n  switch (s.status) {\n    case 'loading': return 'Loading'\n    case 'error': return s.error.message\n    case 'success': return s.data.name\n    default: {\n      const _exhaustive: never = s\n      return _exhaustive\n    }\n  }\n}\n\nexport function early(s: AsyncState<{ name: string }>): string {\n  return s.data.name\n}\n\ninterface User { id: number; name: string }\nexport function isUser(x: unknown): x is User {\n  return typeof x === 'object'\n}\nexport function loose(x: unknown): string {\n  return x.name\n}"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Type-check it. The tsconfig is strict with noEmit.",
          "source": "cd ts && npx tsc -p ."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output from the lab project (TypeScript 7.0.2). Line 13: the stale status is not handled, so the never assignment fails. Line 20: data does not exist on every member of the union. Line 28: unknown cannot be used until narrowed. The weak guard on line 25 compiles, which is the point of the next paragraph.",
          "source": "narrowing.ts(13,13): error TS2322: Type '{ status: \"stale\"; data: { name: string; }; }' is not assignable to type 'never'.\nnarrowing.ts(20,12): error TS2339: Property 'data' does not exist on type 'AsyncState<{ name: string; }>'.\n  Property 'data' does not exist on type '{ status: \"loading\"; }'.\nnarrowing.ts(28,10): error TS18046: 'x' is of type 'unknown'."
        },
        {
          "type": "p",
          "text": "A **type guard** (`x is User`) is a promise the compiler trusts without checking. A guard that returns `typeof x === 'object'` accepts `null` (typeof null is object) and arrays, and says nothing about `id` or `name`, so the code after it crashes at runtime with a clean type. A guard must verify everything it claims, or better, delegate to a schema. Prefer `unknown` over `any` for values you have not checked: `any` switches the checker off and spreads, `unknown` forces you to narrow first. To get the resolved type of an async function, wrap the return type: `Awaited<ReturnType<typeof fetchUser>>` gives `User`, where `ReturnType` alone gives `Promise<User>`."
        },
        {
          "type": "p",
          "text": "The second practice is to validate at the network boundary. `(await res.json()) as Metrics` is an assertion, not a check: if the backend renames a field, returns null, or a deploy is half rolled out, the type says one thing and the runtime does another, and the failure shows up far from its cause. Define a schema (Zod is the common choice), derive the TypeScript type from it with `z.infer` so the two cannot drift, and parse the response, handling failure explicitly. The script below parses a payload where `cpu` is a string and one series point has no value."
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "ts/boundary.ts. The assertion lies; safeParse reports each bad field with its path.",
          "source": "import { z } from 'zod'\n\nconst MetricsSchema = z.object({\n  cpu: z.number(),\n  series: z.array(z.object({ ts: z.number(), value: z.number() })),\n})\ntype Metrics = z.infer<typeof MetricsSchema>\n\nconst wire: unknown = JSON.parse('{\"cpu\":\"41%\",\"series\":[{\"ts\":1,\"value\":2},{\"ts\":2}]}')\n\nconst asserted = wire as Metrics\nconsole.log('as Metrics   ->', typeof asserted.cpu, '(the type says number)')\n\nconst parsed = MetricsSchema.safeParse(wire)\nif (!parsed.success) {\n  for (const issue of parsed.error.issues) console.log('safeParse    ->', issue.path.join('.'), '|', issue.message)\n}"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Run it with tsx (npx downloads it on first use).",
          "source": "npx tsx ts/boundary.ts"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output from the lab project (zod 4.6.7). The first line is the cast believing a string is a number. Error wording differs between Zod major versions.",
          "source": "as Metrics   -> string (the type says number)\nsafeParse    -> cpu | Invalid input: expected number, received string\nsafeParse    -> series.1.value | Invalid input: expected number, received undefined"
        },
        {
          "type": "code",
          "lang": "typescript",
          "caption": "A typed fetch helper. Every call site gets a validated type; failure surfaces at the boundary with a clear error.",
          "source": "export async function getJson<S extends z.ZodType>(url: string, schema: S): Promise<z.infer<S>> {\n  const res = await fetch(url)\n  if (!res.ok) throw new Error('HTTP ' + res.status)\n  return schema.parse(await res.json())\n}"
        }
      ]
    },
    {
      "id": "hydration-boundaries",
      "title": "Hydration mismatches and error boundaries",
      "blocks": [
        {
          "type": "p",
          "text": "With server-side rendering the server sends HTML and React **hydrates** it: it renders on the client and attaches handlers to the existing DOM. That only works if the first client render matches the server HTML. Anything that differs between environments breaks it: `Date.now()`, `Math.random()`, time zone and locale formatting, reading `window` or `localStorage` during render, invalid HTML nesting the browser repairs, and extensions that rewrite the page. The react.dev `hydrateRoot` page says React recovers from some mismatches but you must fix them like other bugs: at best slower, at worst handlers attached to the wrong elements."
        },
        {
          "type": "p",
          "text": "Recovery is the costly part: React discards the server HTML for the affected boundary and renders it on the client, so you paid for SSR and got the slow path. Fix it by rendering the same thing first and diverging after mount: a fixed locale and time zone, or a placeholder an effect replaces; `useSyncExternalStore` with a server snapshot for browser values; `useId` for ids; CSS media queries instead of JavaScript for layout. `suppressHydrationWarning` is an escape hatch for one element, one level deep, and does not patch the text."
        },
        {
          "type": "p",
          "text": "The test simulates two machines in one process by changing `process.env.TZ`: the server renders in UTC, the client hydrates as Asia/Kolkata (UTC+5:30). `onRecoverableError` is the documented hook that reports what React recovered from."
        },
        {
          "type": "code",
          "lang": "tsx",
          "caption": "labs/14-hydration.test.tsx. Naive reads the local time zone during render. Fixed renders UTC first and sets the local string in an effect. Field shows useId.",
          "source": "import { act, useEffect, useId, useState } from 'react'\nimport { hydrateRoot } from 'react-dom/client'\nimport { renderToString } from 'react-dom/server'\nimport { it, vi } from 'vitest'\nimport { say } from './say'\n\nconst ENDS_AT = Date.UTC(2026, 11, 24, 18, 0, 0)\n\nfunction Naive() {\n  return <p>Sale ends {new Date(ENDS_AT).toLocaleString('en-GB')}</p>\n}\n\nfunction Fixed() {\n  const [local, setLocal] = useState<string | null>(null)\n  useEffect(() => setLocal(new Date(ENDS_AT).toLocaleString('en-GB')), [])\n  return <p>Sale ends {local || new Date(ENDS_AT).toLocaleString('en-GB', { timeZone: 'UTC' }) + ' UTC'}</p>\n}\n\nfunction Field() {\n  const id = useId()\n  return <><label htmlFor={id}>Email</label><input id={id} /></>\n}\n\nasync function hydrate(label: string, Component: () => React.JSX.Element) {\n  process.env.TZ = 'UTC'\n  const html = renderToString(<Component />)\n  const container = document.createElement('div')\n  container.innerHTML = html\n  process.env.TZ = 'Asia/Kolkata'\n  const recoverable: string[] = []\n  const errors = vi.spyOn(console, 'error').mockImplementation(() => {})\n  await act(async () => {\n    hydrateRoot(container, <Component />, { onRecoverableError: (e) => recoverable.push((e as Error).message.split('\\n')[0]) })\n  })\n  errors.mockRestore()\n  say(`${label}`)\n  say(`  server html : ${html}`)\n  say(`  after client: ${container.innerHTML}`)\n  say(`  recoverable errors: ${JSON.stringify(recoverable)}`)\n}\n\nit('hydration', async () => {\n  await hydrate('Naive (locale time zone during render)', Naive)\n  await hydrate('Fixed (UTC first, local after mount)', Fixed)\n  const a = renderToString(<Field />)\n  const b = renderToString(<Field />)\n  say(`useId on two separate server renders: ${a.match(/id=\"([^\"]+)\"/)![1]} and ${b.match(/id=\"([^\"]+)\"/)![1]}`)\n}, 20_000)"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output from the lab project. React logged a recoverable hydration error for Naive and regenerated the tree on the client. Fixed hydrated cleanly, then updated after mount.",
          "source": "Naive (locale time zone during render)\n  server html : <p>Sale ends <!-- -->24/12/2026, 18:00:00</p>\n  after client: <p>Sale ends 24/12/2026, 23:30:00</p>\n  recoverable errors: [\"Hydration failed because the server rendered text didn't match the client. As a result this tree will be regenerated on the client. This can happen if a SSR-ed Client Component used:\"]\nFixed (UTC first, local after mount)\n  server html : <p>Sale ends <!-- -->24/12/2026, 18:00:00 UTC</p>\n  after client: <p>Sale ends <!-- -->24/12/2026, 23:30:00</p>\n  recoverable errors: []\nuseId on two separate server renders: _R_0_ and _R_0_"
        },
        {
          "type": "p",
          "text": "Break it on purpose: swap the time zone for `Math.random()` and compare the plain version with one that uses `suppressHydrationWarning`. The warning disappears, but React does not patch the text, so the client and the DOM now disagree."
        },
        {
          "type": "code",
          "lang": "tsx",
          "caption": "labs/lab4/break.test.tsx. The second component adds suppressHydrationWarning to its paragraph.",
          "source": "import { act } from 'react'\nimport { hydrateRoot } from 'react-dom/client'\nimport { renderToString } from 'react-dom/server'\nimport { it, vi } from 'vitest'\nimport { say } from '../say'\n\nfunction Random() {\n  return <p>Order #{Math.floor(Math.random() * 1000)}</p>\n}\n\nfunction RandomSuppressed() {\n  return <p suppressHydrationWarning>Order #{Math.floor(Math.random() * 1000)}</p>\n}\n\nasync function hydrate(label: string, Component: () => React.JSX.Element) {\n  const container = document.createElement('div')\n  container.innerHTML = renderToString(<Component />)\n  const server = container.innerHTML\n  const recoverable: string[] = []\n  vi.spyOn(console, 'error').mockImplementation(() => {})\n  await act(async () => {\n    hydrateRoot(container, <Component />, { onRecoverableError: (e) => recoverable.push((e as Error).message.split('\\n')[0]) })\n  })\n  say(label)\n  say(`  server html : ${server}`)\n  say(`  after client: ${container.innerHTML}`)\n  say(`  recoverable errors reported: ${recoverable.length}`)\n}\n\nit('Math.random during render', async () => {\n  await hydrate('Random', Random)\n  await hydrate('RandomSuppressed (suppressHydrationWarning)', RandomSuppressed)\n})"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output from the lab project; the numbers change every run. The first block regenerates the tree on the client and reports one recoverable error. The second reports none and keeps the server number.",
          "source": "Random\n  server html : <p>Order #<!-- -->671</p>\n  after client: <p>Order #235</p>\n  recoverable errors reported: 1\nRandomSuppressed (suppressHydrationWarning)\n  server html : <p>Order #<!-- -->980</p>\n  after client: <p>Order #<!-- -->980</p>\n  recoverable errors reported: 0"
        },
        {
          "type": "p",
          "text": "The other half of production hardening is the error boundary. An error thrown while rendering, with no boundary above it, unmounts the whole tree: the white screen. A boundary catches errors thrown while rendering, in lifecycle methods and in constructors of everything below it, and renders a fallback. Boundaries are still class components, so most teams use `react-error-boundary`. Put one at the route level and one around each independent widget, with a reset path such as `resetKeys`. The docs list what boundaries do not catch: event handlers, asynchronous code such as promise rejections and timers (except errors thrown inside a `startTransition` function), server-side rendering, and the boundary itself."
        },
        {
          "type": "code",
          "lang": "tsx",
          "caption": "labs/15-error-boundary.test.tsx. One boundary around a chart that throws during render, one around a widget whose handlers throw synchronously and asynchronously.",
          "source": "import { ErrorBoundary } from 'react-error-boundary'\nimport { act, fireEvent, render, screen } from '@testing-library/react'\nimport { it, vi } from 'vitest'\nimport { say } from './say'\n\nfunction Chart({ explode }: { explode: boolean }) {\n  if (explode) throw new Error('chart data was null')\n  return <p>chart ok</p>\n}\n\nfunction Widget() {\n  return (\n    <>\n      <button onClick={() => { throw new Error('thrown in a click handler') }}>sync</button>\n      <button onClick={() => { void Promise.reject(new Error('rejected promise')) }}>async</button>\n    </>\n  )\n}\n\nit('what a boundary catches', async () => {\n  vi.spyOn(console, 'error').mockImplementation(() => {})\n  const windowErrors: string[] = []\n  const onWindowError = (e: ErrorEvent) => { windowErrors.push(e.message); e.preventDefault() }\n  window.addEventListener('error', onWindowError)\n  const caught: string[] = []\n  const onUnhandled = (reason: unknown) => { caught.push('unhandledRejection: ' + (reason as Error).message) }\n  process.on('unhandledRejection', onUnhandled)\n\n  const seen: string[] = []\n  const { rerender } = render(\n    <>\n      <ErrorBoundary fallback={<p>chart failed</p>} onError={(e) => seen.push(e.message)}>\n        <Chart explode={false} />\n      </ErrorBoundary>\n      <p>neighbour still here</p>\n    </>,\n  )\n  rerender(\n    <>\n      <ErrorBoundary fallback={<p>chart failed</p>} onError={(e) => seen.push(e.message)}>\n        <Chart explode />\n      </ErrorBoundary>\n      <p>neighbour still here</p>\n    </>,\n  )\n  say(`render error  -> page text: ${JSON.stringify(document.body.textContent)}; boundary saw: ${JSON.stringify(seen)}`)\n\n  seen.length = 0\n  render(<ErrorBoundary fallback={<p>widget failed</p>} onError={(e) => seen.push(e.message)}><Widget /></ErrorBoundary>)\n  fireEvent.click(screen.getByText('sync'))\n  fireEvent.click(screen.getByText('async'))\n  await act(async () => { await new Promise((r) => setTimeout(r, 20)) })\n  say(`handler errors -> boundary saw: ${JSON.stringify(seen)}; window 'error' events: ${JSON.stringify(windowErrors)}`)\n  say(`                  unhandled: ${JSON.stringify(caught)}; fallback shown: ${document.body.textContent!.includes('widget failed')}`)\n  process.off('unhandledRejection', onUnhandled)\n  window.removeEventListener('error', onWindowError)\n})"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output from the lab project. The render error is contained and the neighbour survives. The handler errors bypass the boundary entirely: they reach window and the unhandled rejection path.",
          "source": "render error  -> page text: \"chart failedneighbour still here\"; boundary saw: [\"chart data was null\"]\nhandler errors -> boundary saw: []; window 'error' events: [\"thrown in a click handler\"]\n                  unhandled: [\"unhandledRejection: rejected promise\"]; fallback shown: false"
        },
        {
          "type": "code",
          "lang": "tsx",
          "caption": "Wiring from the chains. fallback renders after an error; resetKeys clears the error when accountId changes, so switching accounts retries instead of staying stuck.",
          "source": "<ErrorBoundary fallback={<ChartFailed />} onError={reportToSentry} resetKeys={[accountId]}>\n  <RevenueChart accountId={accountId} />\n</ErrorBoundary>"
        }
      ]
    },
    {
      "id": "lab-1-profile-rerenders",
      "title": "Lab 1: Profile and fix re-render bugs in a live dashboard",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 1 setup: about 30 minutes",
          "text": "Prerequisites: the workbench. Everything runs in Vitest, so no browser is needed except for optional step 9. A dashboard receives a value every tick; five components sit under one provider and each tick re-renders more than it should. You will count renders, apply two fixes, compare them, then break one on purpose."
        },
        {
          "type": "p",
          "text": "The goal is a table of render counts per component before and after two fixes (memoization and colocation), which is what a performance write-up should contain."
        },
        {
          "type": "list",
          "items": [
            "Save the baseline below as `labs/dash/baseline.tsx`. It exports `push` (to feed ticks) and `counts` (renders per component).",
            "Save the harness as `labs/10-dashboard.test.tsx`. It wraps each variant in a `Profiler`, sends 10 ticks and prints commits, per-component renders and render time. Comment out the other variants for now.",
            "Run `npx vitest run labs/10 --reporter=dot`. Expected: every component rendered 10 times, even `Header`, which never changes.",
            "Find the three causes in `baseline.tsx`: state owned by `Dashboard`; a context value that is a new object each tick; and `style={{ height: 300 }}` passed to a `memo` component.",
            "Apply the memoization path, `labs/dash/memo.tsx`: two contexts, `memo` on `Header`, `Sidebar` and `Table`, a module-level style constant. Enable the `memoed` variant and rerun.",
            "Apply the colocation path, `labs/dash/colocate.tsx`: the ticking state moves into `Gauge`, so `Dashboard` never re-renders. It keeps the inline style and adds no `memo`. Enable `colocated` and rerun.",
            "Compare the two lines. Both leave `Gauge` as the only renderer; colocation needed no `memo` and no context split.",
            "Break it on purpose: copy `memo.tsx` to `inline-style.tsx`, change `<Chart style={CHART_STYLE} />` back to `<Chart style={{ height: 300 }} />`, add the `inlineStyle` variant, rerun and read the `Chart` count.",
            "Optional, not run here: render `<Dashboard />` in a Vite app, call `push` from a `setInterval`, record five seconds in the React DevTools Profiler with \"Record why each component rendered\", and compare with these numbers."
          ],
          "ordered": true
        },
        {
          "type": "code",
          "lang": "tsx",
          "caption": "labs/dash/baseline.tsx. Three bugs in one file: state owned too high, a context value that is a new object every render, and an inline object passed to a memo component.",
          "source": "import { createContext, memo, useContext, useState } from 'react'\n\nexport const counts: Record<string, number> = {}\nconst hit = (name: string) => { counts[name] = (counts[name] || 0) + 1 }\n\nconst AppContext = createContext({ value: 0, theme: 'dark' })\nconst ROWS = Array.from({ length: 300 }, (_, i) => ({ id: i, name: `service-${i}` }))\n\nfunction Header() { hit('Header'); return <h1>Ops</h1> }\nfunction Sidebar() { const { theme } = useContext(AppContext); hit('Sidebar'); return <nav>{theme}</nav> }\nfunction Gauge() { const { value } = useContext(AppContext); hit('Gauge'); return <b>{value}</b> }\nconst Chart = memo(function Chart({ style }: { style: { height: number } }) { hit('Chart'); return <div style={style} /> })\nfunction Table({ rows }: { rows: typeof ROWS }) {\n  hit('Table')\n  return <table><tbody>{rows.map((r) => <tr key={r.id}><td>{r.name}</td></tr>)}</tbody></table>\n}\n\nexport let push: (n: number) => void = () => {}\n\nexport function Dashboard() {\n  const [value, setValue] = useState(0)\n  push = setValue\n  return (\n    <AppContext.Provider value={{ value, theme: 'dark' }}>\n      <Header />\n      <Sidebar />\n      <Gauge />\n      <Chart style={{ height: 300 }} />\n      <Table rows={ROWS} />\n    </AppContext.Provider>\n  )\n}"
        },
        {
          "type": "code",
          "lang": "tsx",
          "caption": "labs/10-dashboard.test.tsx. Profiler gives commits and actual render time; the counts object (exported by each variant) gives per-component renders.",
          "source": "import { Profiler } from 'react'\nimport { act, render } from '@testing-library/react'\nimport { expect, it } from 'vitest'\nimport { say } from './say'\nimport * as baseline from './dash/baseline'\nimport * as memoed from './dash/memo'\nimport * as colocated from './dash/colocate'\nimport * as inlineStyle from './dash/inline-style'\n\nconst variants = { baseline, memoed, colocated, inlineStyle }\n\nfor (const [name, mod] of Object.entries(variants)) {\n  it(name, () => {\n    let commits = 0\n    let ms = 0\n    const { unmount } = render(\n      <Profiler id=\"app\" onRender={(_id, _phase, actual) => { commits++; ms += actual }}>\n        <mod.Dashboard />\n      </Profiler>,\n    )\n    for (const k of Object.keys(mod.counts)) mod.counts[k] = 0\n    commits = 0\n    ms = 0\n    for (let i = 1; i <= 10; i++) act(() => mod.push(i))\n    const row = Object.entries(mod.counts).map(([k, v]) => `${k}=${v}`).join(' ')\n    say(`${name.padEnd(11)} 10 ticks -> commits=${commits}  ${row}  render time=${ms.toFixed(0)}ms (machine-dependent)`)\n    expect(commits).toBe(10)\n    unmount()\n  })\n}"
        },
        {
          "type": "code",
          "lang": "tsx",
          "caption": "labs/dash/memo.tsx, the parts that change from baseline.tsx. Two contexts, memo on the static components, a module-level style constant; Gauge reads only the value context.",
          "source": "const ThemeContext = createContext('dark')\nconst ValueContext = createContext(0)\nconst CHART_STYLE = { height: 300 }\n\nconst Header = memo(function Header() { /* unchanged body */ })\nconst Sidebar = memo(function Sidebar() { const theme = useContext(ThemeContext) /* ... */ })\nconst Table = memo(function Table({ rows }: { rows: typeof ROWS }) { /* unchanged body */ })\n\n// in Dashboard\n<ThemeContext.Provider value=\"dark\">\n  <ValueContext.Provider value={value}>\n    <Header /><Sidebar /><Gauge />\n    <Chart style={CHART_STYLE} />\n    <Table rows={ROWS} />\n  </ValueContext.Provider>\n</ThemeContext.Provider>"
        },
        {
          "type": "code",
          "lang": "tsx",
          "caption": "labs/dash/colocate.tsx, the parts that change from baseline.tsx. Gauge owns the state and registers push; Dashboard has no state and the provider value is a module constant.",
          "source": "function Gauge() {\n  const [value, setValue] = useState(0)\n  push = setValue\n  hit('Gauge')\n  return <b>{value}</b>\n}\n\nconst THEME = { theme: 'dark' }\n\nexport function Dashboard() {\n  return (\n    <AppContext.Provider value={THEME}>\n      <Header /><Sidebar /><Gauge />\n      <Chart style={{ height: 300 }} />\n      <Table rows={ROWS} />\n    </AppContext.Provider>\n  )\n}"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Run the full harness with all four variants.",
          "source": "npx vitest run labs/10 --reporter=dot"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output from the lab project. Render time is the sum of Profiler actualDuration over the ten commits; it is machine-dependent, but the ratio is the signal.",
          "source": "baseline    10 ticks -> commits=10  Header=10 Sidebar=10 Gauge=10 Chart=10 Table=10  render time=76ms (machine-dependent)\nmemoed      10 ticks -> commits=10  Header=0 Sidebar=0 Gauge=10 Chart=0 Table=0  render time=2ms (machine-dependent)\ncolocated   10 ticks -> commits=10  Header=0 Sidebar=0 Gauge=10 Chart=0 Table=0  render time=1ms (machine-dependent)\ninlineStyle 10 ticks -> commits=10  Header=0 Sidebar=0 Gauge=10 Chart=10 Table=0  render time=2ms (machine-dependent)"
        },
        {
          "type": "p",
          "text": "Read it as a write-up. Symptom: ten ticks render each of five components 10 times, 76 ms in this run. Cause: state at the top, an unstable context value and an unstable prop on a memo component. Change A (memo and context split): only `Gauge` renders, 2 ms. Change B (colocation): only `Gauge` renders, 1 ms, in less code. The last row shows what one inline object does to Change A: `Chart` is back to 10."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: why the commit count never changes",
          "text": "All four rows report commits=10 because each tick commits once; what changes is the work inside each commit. In the baseline one commit renders five components, one mapping 300 rows. After colocation it renders only `Gauge`. Commit count is not the signal; per-component counts and render time are."
        },
        {
          "type": "p",
          "text": "The `inlineStyle` row is why `memo` is fragile: the component is wrapped, the context is split, and one inline object undid the protection for `Chart`. This is how memo boundaries rot over months. Defences are review habits, a render-count test for the hot path, or the React Compiler. Colocating state has no such failure mode, so try it first."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Cleanup. The labs share one folder, so only remove dash files if you want to start over.",
          "source": "rm -rf labs/dash labs/10-dashboard.test.tsx"
        }
      ]
    },
    {
      "id": "lab-2-debug-hooks",
      "title": "Lab 2: Debug this - four broken components, four failing tests",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 2 setup: about 25 minutes",
          "text": "Prerequisites: the workbench. You will receive one file of four broken components and one test file that describes how each should behave. All four tests fail. Fix the components until all four pass, then compare with the reference fix. No browser needed."
        },
        {
          "type": "p",
          "text": "The goal is to go from a failing test to a root cause for four bugs that come straight from the practice chains: a stale closure, a mutated state array, a conditional hook, and an index key. For each one you should be able to say which rule of the model it violates."
        },
        {
          "type": "list",
          "items": [
            "Create `labs/lab2/broken.tsx` and `labs/lab2/lab2.test.tsx` from the code below. The test imports the file named by `IMPL` and defaults to `broken`.",
            "Run `npx vitest run labs/lab2`. Expected: 4 failed. Read each failure message before touching code.",
            "Debug this: `Ticker` shows 1 where 3 is expected. Which render does the `count` read inside the interval belong to? Remove the need for it.",
            "Debug this: `Todos` shows no items after two clicks. Compare the reference React sees before and after the push; fix with an updater that returns a new array.",
            "Debug this: `Panel` throws \"Rendered more hooks than during the previous render\". Find the early return and move it below every hook.",
            "Debug this: text typed into row B is lost after deleting row A. Look at the `key` and use the id.",
            "Save your fixes as `labs/lab2/fixed.tsx` and run `IMPL=fixed npx vitest run labs/lab2`. Expected: 4 passed."
          ],
          "ordered": true
        },
        {
          "type": "code",
          "lang": "tsx",
          "caption": "labs/lab2/broken.tsx. Four components, each with one bug. Do not read the fixed version until you have tried.",
          "source": "import { useEffect, useState } from 'react'\n\nexport function Ticker() {\n  const [count, setCount] = useState(0)\n  useEffect(() => {\n    const id = setInterval(() => setCount(count + 1), 1000)\n    return () => clearInterval(id)\n  }, [])\n  return <output>{count}</output>\n}\n\nexport function Todos() {\n  const [items, setItems] = useState<string[]>([])\n  const add = () => {\n    items.push('todo')\n    setItems(items)\n  }\n  return (\n    <div>\n      <button onClick={add}>add</button>\n      <ul>{items.map((t, i) => <li key={i}>{t}</li>)}</ul>\n    </div>\n  )\n}\n\nexport function Panel({ user }: { user: string | null }) {\n  const [open, setOpen] = useState(false)\n  if (!user) return null\n  const [tab] = useState('overview')\n  return <button onClick={() => setOpen(!open)}>{user}:{tab}:{String(open)}</button>\n}\n\nexport function Rows({ initial }: { initial: { id: string; label: string }[] }) {\n  const [rows, setRows] = useState(initial)\n  return (\n    <div>\n      <button onClick={() => setRows(rows.slice(1))}>delete first</button>\n      {rows.map((row, i) => (\n        <label key={i}>{row.label}<input aria-label={row.label} /></label>\n      ))}\n    </div>\n  )\n}"
        },
        {
          "type": "code",
          "lang": "tsx",
          "caption": "labs/lab2/lab2.test.tsx. Fake timers advance one second per act() so effects can re-run between ticks. The dynamic import lets the same tests run against either file.",
          "source": "import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'\nimport { afterEach, beforeEach, expect, it, vi } from 'vitest'\n\nconst impl = await import(`./${process.env.IMPL || 'broken'}`)\n\nbeforeEach(() => {\n  vi.useFakeTimers()\n  vi.spyOn(console, 'error').mockImplementation(() => {})\n})\nafterEach(() => {\n  cleanup()\n  vi.useRealTimers()\n})\n\nit('Ticker counts one per second', () => {\n  const { container } = render(<impl.Ticker />)\n  for (let s = 0; s < 3; s++) act(() => { vi.advanceTimersByTime(1000) })\n  expect(container.textContent).toBe('3')\n})\n\nit('Todos shows two items after two clicks', () => {\n  render(<impl.Todos />)\n  fireEvent.click(screen.getByText('add'))\n  fireEvent.click(screen.getByText('add'))\n  expect(screen.getAllByRole('listitem')).toHaveLength(2)\n})\n\nit('Panel survives user going from null to a value', () => {\n  const { rerender } = render(<impl.Panel user={null} />)\n  rerender(<impl.Panel user=\"ada\" />)\n  expect(screen.getByRole('button').textContent).toBe('ada:overview:false')\n})\n\nit('Rows keeps typed text with its row after a delete', () => {\n  render(<impl.Rows initial={[{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }]} />)\n  fireEvent.change(screen.getByLabelText('B'), { target: { value: 'typed in B' } })\n  fireEvent.click(screen.getByText('delete first'))\n  expect((screen.getByLabelText('B') as HTMLInputElement).value).toBe('typed in B')\n})"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Run against the broken implementation.",
          "source": "npx vitest run labs/lab2"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output from the lab project (filtered to the result lines). Each failure names its symptom.",
          "source": "   × Ticker counts one per second 71ms\n   × Todos shows two items after two clicks 325ms\n   × Panel survives user going from null to a value 28ms\n   × Rows keeps typed text with its row after a delete 27ms\n      Tests  4 failed (4)\n⎯⎯⎯⎯⎯⎯⎯ Failed Tests 4 ⎯⎯⎯⎯⎯⎯⎯\nAssertionError: expected '1' to be '3' // Object.is equality\nTestingLibraryElementError: Unable to find an accessible element with the role \"listitem\"\nError: Rendered more hooks than during the previous render.\nAssertionError: expected '' to be 'typed in B' // Object.is equality"
        },
        {
          "type": "p",
          "text": "Root causes, in test order. **Ticker**: the interval callback was created in render 1 where `count` is 0, and `[]` means it is never replaced; fix with `setCount((c) => c + 1)`. **Todos**: `items.push` mutated in place and `setItems(items)` passed the same reference, so `Object.is` bailed out; fix with an updater that copies. **Panel**: the early return sat between two `useState` calls; move it below both. **Rows**: `key={i}` binds each input fiber to a position. The test types into B (position 1) then deletes A; the empty fiber at position 0 is reused for B and the fiber holding the text is removed. Fix: `key={row.id}`."
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output with the fixes applied (IMPL=fixed).",
          "source": "      Tests  4 passed (4)"
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Cleanup.",
          "source": "rm -rf labs/lab2"
        }
      ]
    },
    {
      "id": "lab-3-effect-cleanup",
      "title": "Lab 3: Effects that clean up, and callbacks that do not force a resubscribe",
      "blocks": [
        {
          "type": "callout",
          "tone": "practice",
          "title": "Lab 3 setup: about 20 minutes",
          "text": "Prerequisites: the workbench and a React version that exports `useEffectEvent` (the lab used 19.3.1). The lab subscribes a component to an event feed and exposes two problems: a subscription that leaks under Strict Mode, and an effect that resubscribes every time the parent passes a new callback. Not run in a browser; the Feed class counts listeners so no UI is needed."
        },
        {
          "type": "p",
          "text": "The goal is to see a leaked listener appear under Strict Mode and disappear when cleanup is added, then to see the cost of putting an unstable callback in the dependency list and how an Effect Event avoids it. You will read listener counts and subscribe counts, not guess them."
        },
        {
          "type": "list",
          "items": [
            "Create `labs/lab3/feed.tsx`: `Feed` counts how often `subscribe` is called, and `Inbox` subscribes in one of four ways chosen by `mode`.",
            "Create `labs/lab3/lab3.test.tsx`. Test 1 mounts `Inbox` in `StrictMode`, emits one message, prints the listener count and text, then unmounts and prints the count again.",
            "Run `npx vitest run labs/lab3 --reporter=dot`. In `leaky` mode the effect returns no cleanup. Read the counts after mount and after unmount.",
            "Debug this: the leaky mode shows the message twice and keeps listeners after unmount. Strict Mode runs setup, cleanup, setup, and with no cleanup the first subscription is never removed. Compare `cleanup` mode, which returns the unsubscribe function.",
            "Read test 2: the parent re-renders five times with a new `label`, recreating `onMessage`. In `rerun-on-callback` mode the callback is a dependency; in `effect-event` mode it is wrapped in `useEffectEvent`. Compare subscribe counts and the delivered text.",
            "Break it on purpose: in `effect-event` mode add `onMessageEvent` to the dependency array and run `npx eslint` on the file. The lint rule should reject it because Effect Events are not valid dependencies (not run)."
          ],
          "ordered": true
        },
        {
          "type": "code",
          "lang": "tsx",
          "caption": "labs/lab3/feed.tsx. The eslint-disable comment is there only because the lab changes the dependency array by mode; do not copy it into real code.",
          "source": "import { useEffect, useEffectEvent, useState } from 'react'\n\nexport class Feed {\n  listeners = new Set<(m: string) => void>()\n  subscribes = 0\n  subscribe(fn: (m: string) => void) {\n    this.subscribes++\n    this.listeners.add(fn)\n    return () => { this.listeners.delete(fn) }\n  }\n  emit(m: string) { this.listeners.forEach((fn) => fn(m)) }\n}\n\nexport type Mode = 'leaky' | 'cleanup' | 'rerun-on-callback' | 'effect-event'\n\nexport function Inbox({ feed, mode, label }: { feed: Feed; mode: Mode; label: string }) {\n  const [received, setReceived] = useState<string[]>([])\n  const onMessage = (m: string) => setReceived((r) => [...r, `${label}:${m}`])\n  const onMessageEvent = useEffectEvent(onMessage)\n\n  const deps: unknown[] = [feed]\n  if (mode === 'rerun-on-callback') deps.push(onMessage)\n\n  useEffect(() => {\n    if (mode === 'effect-event') return feed.subscribe(onMessageEvent)\n    if (mode === 'leaky') { feed.subscribe((m) => onMessage(m)); return }\n    return feed.subscribe(onMessage)\n    // eslint-disable-next-line react-hooks/exhaustive-deps\n  }, deps)\n\n  return <output>{received.join(',')}</output>\n}"
        },
        {
          "type": "code",
          "lang": "tsx",
          "caption": "labs/lab3/lab3.test.tsx. The first test needs StrictMode to expose the leak; the second shows resubscribe cost without it.",
          "source": "import { StrictMode } from 'react'\nimport { act, render } from '@testing-library/react'\nimport { it } from 'vitest'\nimport { say } from '../say'\nimport { Feed, Inbox, type Mode } from './feed'\n\nit('listeners and delivery under Strict Mode', () => {\n  for (const mode of ['leaky', 'cleanup'] as const) {\n    const feed = new Feed()\n    const { container, unmount } = render(<StrictMode><Inbox feed={feed} mode={mode} label=\"x\" /></StrictMode>)\n    const listeners = feed.listeners.size\n    act(() => feed.emit('hello'))\n    say(`${mode.padEnd(8)} listeners=${listeners}  one message shows as: ${container.textContent}`)\n    unmount()\n    say(`${''.padEnd(8)} listeners after unmount=${feed.listeners.size}`)\n  }\n})\n\nit('how often does the effect resubscribe', () => {\n  for (const mode of ['rerun-on-callback', 'effect-event'] as Mode[]) {\n    const feed = new Feed()\n    const { rerender, container } = render(<Inbox feed={feed} mode={mode} label=\"v0\" />)\n    for (let v = 1; v <= 4; v++) rerender(<Inbox feed={feed} mode={mode} label={`v${v}`} />)\n    act(() => feed.emit('ping'))\n    say(`${mode.padEnd(18)} subscribes after 5 renders=${feed.subscribes}  message shows as: ${container.textContent}`)\n  }\n})"
        },
        {
          "type": "code",
          "lang": "text",
          "caption": "Output from the lab project.",
          "source": "leaky    listeners=2  one message shows as: x:hello,x:hello\n         listeners after unmount=2\ncleanup  listeners=1  one message shows as: x:hello\n         listeners after unmount=0\nrerun-on-callback  subscribes after 5 renders=6  message shows as: v4:ping\neffect-event       subscribes after 5 renders=1  message shows as: v4:ping"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Worked example: reading the two experiments",
          "text": "Strict Mode mounts, cleans up and mounts again, so a correct effect nets 1 listener. The leaky effect subscribed twice with two wrapper functions and never removed the first: one message delivered twice (`x:hello,x:hello`) and 2 listeners left after unmount. Production has no second mount, so the leak only shows on remounts such as route changes, which is why it ships. For the second test, `rerun-on-callback` subscribed once on mount, 4 times for the parent re-renders (each created a new `onMessage`) and once more because the delivered message re-rendered `Inbox`: 1 + 4 + 1 = 6. The Effect Event version subscribed once and still delivered `v4:ping`, the latest label."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Cleanup.",
          "source": "rm -rf labs/lab3"
        }
      ]
    },
    {
      "id": "field-troubleshooting",
      "title": "Field troubleshooting: four failures you will meet",
      "blocks": [
        {
          "type": "p",
          "text": "These scenarios compress the guide into the order you would actually work an incident. Commands here target your own project and were not run against one; the behaviours they point to are the ones reproduced in the labs above."
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 1: typed text appears in the wrong row after a delete",
          "text": "Symptom: after a delete, remaining rows show each other's input text. A grep hit on `key={i}` is the cause: row fibers are matched by position, so state stays put while data shifts (the index-key run in section 2). Fix: key by a stable data id. Prevention: lint against index keys on dynamic lists and keep a test like `labs/02-keys.test.tsx` for lists with per-row state."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Scenario 1 commands (run in your project). The grep finds suspect keys; the second confirms whether a random key is also present; the third reproduces the delete in a test.",
          "source": "grep -rnE 'key=\\{(i|idx|index)\\}' src --include=*.tsx\ngrep -rnE 'key=\\{(Math\\.random|crypto\\.randomUUID)' src --include=*.tsx\nnpx vitest run labs/02 --reporter=dot"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 2: a button click does nothing, then works after another action",
          "text": "Symptom: adding an item shows nothing until an unrelated update. The grep hits `.push(`, `.splice(` or `.sort(` on state or props, or a reducer case returns the same `state`. Cause: in-place mutation, same reference, `Object.is` bails out. Fix: copy with spread, `map`, `filter` or `toSorted`, and use updaters. Prevention: a test that asserts the screen after the action."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Scenario 2 commands.",
          "source": "grep -rnE '\\.(push|splice|sort|reverse|pop|shift)\\(' src --include=*.tsx --include=*.ts | grep -v node_modules\ngrep -rn 'return state$' src --include=*.ts --include=*.tsx\nnpx vitest run labs/lab2 --reporter=dot"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 3: a timer, socket handler or listener acts on old values",
          "text": "Symptom: a live counter is stuck at 1 or a handler uses the previous filter. `npx eslint` reports `exhaustive-deps` warnings, or an `eslint-disable` sits next to an effect. Cause: a long-lived callback closed over an old render (the stale ticker showed 1 after 5 seconds). Fix: an updater, the dependency with cleanup, or `useEffectEvent`. Prevention: make `exhaustive-deps` an error in CI and require a written reason for any disable."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Scenario 3 commands.",
          "source": "npx eslint src --rule '{\"react-hooks/exhaustive-deps\": \"error\"}'\ngrep -rn 'react-hooks/exhaustive-deps' src | grep disable\nnpx vitest run labs/06 --reporter=dot"
        },
        {
          "type": "callout",
          "tone": "example",
          "title": "Scenario 4: hydration errors spike after a release",
          "text": "Symptom: error tracking shows \"Hydration failed because the server rendered text didn't match the client\" and mobile INP worsens. The dev console diff names the text, and the grep finds `Date`, `Math.random`, `toLocale`, `window` or `localStorage` read during render. Cause: the first client render differs from the server HTML, so React regenerates the boundary. Fix: render deterministically first and diverge after mount. Prevention: track hydration error rate per release."
        },
        {
          "type": "code",
          "lang": "bash",
          "caption": "Scenario 4 commands (the curl is against your own local server).",
          "source": "grep -rnE 'Date\\.now|new Date\\(|Math\\.random|toLocale|typeof window|localStorage' src --include=*.tsx\ncurl -s http://localhost:3000/ | head -c 600\nnpx vitest run labs/14 --reporter=dot"
        }
      ]
    }
  ],
  "sources": [
    {
      "title": "React docs: Render and Commit",
      "url": "https://react.dev/learn/render-and-commit",
      "note": "Opened and read. Trigger, render and commit; commit applies only the minimal DOM changes; Strict Mode calls components twice in development."
    },
    {
      "title": "React docs: You Might Not Need an Effect",
      "url": "https://react.dev/learn/you-might-not-need-an-effect",
      "note": "Opened and read. Derived state in render, key resets, event handlers versus effects, the ignore-flag fetch pattern, useSyncExternalStore, remount resilience."
    },
    {
      "title": "React docs: Preserving and Resetting State",
      "url": "https://react.dev/learn/preserving-and-resetting-state",
      "note": "Opened and read. State follows position and type; keys; the nested component definition pitfall."
    },
    {
      "title": "React docs: Rules of Hooks",
      "url": "https://react.dev/reference/rules/rules-of-hooks",
      "note": "Opened and read. The exact list of places hooks may and may not be called, and the eslint-plugin-react-hooks recommendation."
    },
    {
      "title": "React docs: useEffectEvent",
      "url": "https://react.dev/reference/react/useEffectEvent",
      "note": "Opened and read. Effect Events see the latest values, are excluded from dependencies, and have restrictions on where they are called. The page did not state the introduction version."
    },
    {
      "title": "React docs: useTransition",
      "url": "https://react.dev/reference/react/useTransition",
      "note": "Opened and read. Transitions are interruptible, cannot control text inputs, and async updates after await need their own startTransition."
    },
    {
      "title": "React docs: useDeferredValue",
      "url": "https://react.dev/reference/react/useDeferredValue",
      "note": "Opened and read. A lagging copy, a restartable background render, no fixed delay, and memo is needed on the slow child."
    },
    {
      "title": "React docs: React Compiler introduction",
      "url": "https://react.dev/learn/react-compiler/introduction",
      "note": "Opened and read. Described as stable; guidance on keeping existing manual memoization and using useMemo or useCallback where precise control is needed."
    },
    {
      "title": "React docs: hydrateRoot",
      "url": "https://react.dev/reference/react-dom/client/hydrateRoot",
      "note": "Opened and read. Mismatch causes, recovery, onRecoverableError, and the scope of suppressHydrationWarning."
    },
    {
      "title": "React docs: Component (error boundaries)",
      "url": "https://react.dev/reference/react/Component",
      "note": "Opened and read. getDerivedStateFromError, componentDidCatch, and the list of errors boundaries do not catch."
    },
    {
      "title": "React docs: Server Components",
      "url": "https://react.dev/reference/rsc/server-components",
      "note": "Opened and read. Async server components, the use client boundary, and the note that bundler APIs do not follow semver across 19.x minors."
    },
    {
      "title": "React docs: Server Functions",
      "url": "https://react.dev/reference/rsc/server-functions",
      "note": "Opened and read. use server, calling from client components and form actions; the page validates input types on the server."
    },
    {
      "title": "React Fiber Architecture (acdlite)",
      "url": "https://github.com/acdlite/react-fiber-architecture",
      "note": "Opened and read. A fiber as a unit of work with type, key, child, sibling, return and props; current and work-in-progress fibers."
    },
    {
      "title": "TanStack Query: Optimistic Updates",
      "url": "https://tanstack.com/query/latest/docs/framework/react/guides/optimistic-updates",
      "note": "Opened and read. The UI-variables approach and the cache approach with cancelQueries, snapshot, rollback and invalidate."
    }
  ]
}
