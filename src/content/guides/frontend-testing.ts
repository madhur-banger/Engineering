import type { Guide } from '../guide-schema'

const r = String.raw
const PR_NUMBER = '${{ github.event.number }}'
const GH_SHA = '${{ github.sha }}'

export const guide: Guide = {
  slug: 'frontend-testing',
  intro:
    "This guide teaches how to test and ship a React single-page app so that a deploy stops being an act of faith. It starts from the one idea behind every testing decision, confidence per second, and then works through the layers: static checks, unit tests with Vitest, component tests with Testing Library, network mocking with MSW, end-to-end tests with Playwright, visual regression, accessibility scans, and contract checks between frontend and backend. The second half covers delivery: why hashed assets and index.html need opposite cache headers, how a CDN deploy order prevents blank pages, how per-pull-request previews run Playwright against the real build, and how source maps and release names make production errors readable. Everything is demonstrated on a small throwaway app (Vite 8, React 19, Vitest 4, Playwright 1.66, MSW 2.15) in a temp directory, with real output pasted where it was captured and clear labels where it was not. It does not cover React Native, mobile device farms, load testing, or the internals of any browser engine; the sources list says where to go next.",
  readingMinutes: 85,
  sections: [
    {
      id: 'confidence-per-second',
      title: 'Why we test, and the one trade-off that decides everything',
      blocks: [
        { type: 'p', text: "A test suite is a purchase. You pay in authoring time, run time and maintenance, and you buy confidence that the next deploy will not break users. Every decision in frontend testing is a version of one question: which test gives the most confidence per second of runtime and per hour of maintenance. The answer changes by layer, and most teams get into trouble by buying a lot of the wrong layer, usually either hundreds of slow browser tests or hundreds of tests that only prove a function returns what the function returns." },
        { type: 'p', text: "The layers differ along two axes. The closer a test sits to real user interaction, the more of the stack it exercises, so a pass tells you more. The same closeness costs you: a browser test needs a built app, a browser, data and sometimes a backend, takes seconds instead of milliseconds, and has more places to be nondeterministic. A unit test is the opposite: instant and precise about where a failure is, but silent about whether two modules agree with each other. Neither is better. They answer different questions." },
        { type: 'p', text: "The classic test pyramid says write many unit tests, fewer integration tests, fewest end-to-end tests. For UI-heavy code I lean toward the testing trophy popularised by Kent C. Dodds: static analysis at the base (TypeScript, ESLint), a modest number of unit tests for genuinely tricky logic, a large layer of integration-style component tests, and a thin cap of end-to-end tests. The reason is practical. A component test rendered in jsdom with the network mocked runs in tens to hundreds of milliseconds, exercises real user behaviour (click, type, read the screen), and fails for reasons a developer can read. That is the best confidence per second available for UI code, so it is the workhorse." },
        {
          type: 'terms',
          items: [
            { term: 'Static check', meaning: 'Analysis that never runs your code: the TypeScript compiler, ESLint. Nearly free, catches typos, wrong props and null mistakes on every save.' },
            { term: 'Unit test', meaning: 'Runs one function or module in isolation, usually pure logic such as price maths or date formatting. Milliseconds, precise failures, blind to wiring mistakes.' },
            { term: 'Component test', meaning: 'Renders a component (or a small tree) in a simulated DOM such as jsdom, interacts like a user, asserts on what is visible. Network is mocked at its boundary.' },
            { term: 'End-to-end (E2E) test', meaning: 'Drives a real browser against a built app and, usually, a real or realistic backend. The only layer that proves the deployed pieces are wired together.' },
            { term: 'Flaky test', meaning: 'A test that both passes and fails on the same commit. The cost is not the retry; it is that people stop trusting red.' },
            { term: 'Test double', meaning: 'Anything standing in for a real dependency: a stub returns canned data, a spy records calls, a mock asserts on them, a fake is a working lightweight substitute.' },
            { term: 'Web-first assertion', meaning: 'An assertion that retries until it passes or times out (Playwright expect(locator).toHaveText), as opposed to reading a value once and comparing.' },
          ],
        },
        { type: 'table', caption: 'Rough cost and confidence by layer for a React SPA. Timings are typical orders of magnitude, not benchmarks; measure your own suite.', head: ['Layer', 'Typical run time per test', 'Proves', 'Blind to', 'Main failure mode'], rows: [
          ['Static (tsc, ESLint)', 'whole project in seconds', 'Types line up, no obvious bugs', 'Runtime behaviour', 'Over-broad any and suppressions'],
          ['Unit (Vitest)', 'about 1 ms', 'A pure function is correct', 'Wiring between modules', 'Tests that mirror the implementation'],
          ['Component (Testing Library + MSW)', 'tens to hundreds of ms', 'A screen behaves for a user', 'Real browser layout, real backend', 'Coupling to internals, missing awaits'],
          ['E2E (Playwright)', 'seconds', 'The whole stack is wired', 'Everything not on a covered journey', 'Flakiness from timing and shared data'],
          ['Visual regression', 'seconds', 'Pixels did not move', 'Behaviour', 'False positives from fonts and animation'],
        ] },
        { type: 'p', text: "The lab app used for the rest of this guide is deliberately small: a counter, an orders list that fetches `/api/orders` with a retry button, a money formatter, and a debounce helper. It is a Vite + React + TypeScript project in a temp directory, separate from any real repo. Its Vitest config is the one piece you will reuse everywhere: a jsdom environment, a setup file, and `restoreMocks` so a spy from one test cannot leak into the next." },
        { type: 'code', lang: 'bash', caption: 'Create the throwaway project. typescript is pinned to 5 because openapi-typescript 7.13 declares a peer range of ^5.x; with a newer major npm refuses the install. Playwright downloads its own Chromium.', source: r`mkdir -p /tmp/shoplab && cd /tmp/shoplab
npm init -y
npm pkg set type=module
npm i react react-dom openapi-fetch
npm i -D vite @vitejs/plugin-react vitest jsdom typescript@5 @types/react @types/react-dom \
  @testing-library/react @testing-library/dom @testing-library/user-event @testing-library/jest-dom \
  msw @playwright/test @axe-core/playwright @vitest/coverage-v8 openapi-typescript
npx playwright install chromium` },
        { type: 'code', lang: 'typescript', caption: 'vite.config.ts test block. environment: jsdom gives component tests a DOM (the default is node). restoreMocks puts spied functions back before each test. The include glob keeps Vitest away from the Playwright specs in e2e/.', source: r`import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    restoreMocks: true,
    include: ['src/**/*.test.{ts,tsx}'],
  },
})` },
        { type: 'code', lang: 'tsx', caption: 'src/Orders.tsx, the component most tests in this guide target. It has three visible states (loading, error with a Retry button, loaded) and a cancelled flag that stops a late response updating an unmounted component. Copy it with the other lab files; the guide refers to it by name.', source: r`import { useEffect, useState } from 'react'

type Order = { id: number; status: string }
type State = { kind: 'loading' } | { kind: 'error' } | { kind: 'ok'; orders: Order[] }

export function Orders() {
  const [state, setState] = useState<State>({ kind: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    setState({ kind: 'loading' })
    fetch('/api/orders')
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status))
        return r.json() as Promise<Order[]>
      })
      .then((orders) => !cancelled && setState({ kind: 'ok', orders }))
      .catch(() => !cancelled && setState({ kind: 'error' }))
    return () => {
      cancelled = true
    }
  }, [attempt])

  if (state.kind === 'loading') return <p>Loading orders</p>
  if (state.kind === 'error')
    return (
      <div role="alert">
        Something went wrong.
        <button onClick={() => setAttempt((a) => a + 1)}>Retry</button>
      </div>
    )
  return (
    <section aria-label="Orders">
      <h2>{state.orders.length} orders</h2>
      <ul>
        {state.orders.map((o) => (
          <li key={o.id}>
            Order {o.id}: {o.status}
          </li>
        ))}
      </ul>
    </section>
  )
}` },
        { type: 'code', lang: 'tsx', caption: 'src/Counter.tsx, src/debounce.ts and src/money.ts, the other three lab sources. The Add to cart button updates its badge 300 ms after the click on purpose, so later labs have a timing race to catch. money.ts builds its string with concatenation so the code stays simple to read.', source: r`// src/Counter.tsx
import { useState } from 'react'

export function Counter() {
  const [count, setCount] = useState(0)
  const [cart, setCart] = useState(0)
  return (
    <section>
      <p>Count: {count}</p>
      <button onClick={() => setCount((c) => c + 1)}>Increment</button>
      <button onClick={() => setTimeout(() => setCart((c) => c + 1), 300)}>Add to cart</button>
      <span data-testid="cart-count">{cart}</span>
    </section>
  )
}

// src/debounce.ts
export function debounce<A extends unknown[]>(fn: (...args: A) => void, ms: number) {
  let timer: ReturnType<typeof setTimeout> | undefined
  return (...args: A) => {
    clearTimeout(timer)
    timer = setTimeout(() => fn(...args), ms)
  }
}

// src/money.ts
export function formatCents(cents: number): string {
  if (!Number.isInteger(cents)) throw new RangeError('cents must be an integer')
  const sign = cents < 0 ? '-' : ''
  const abs = Math.abs(cents)
  return sign + '$' + Math.floor(abs / 100) + '.' + String(abs % 100).padStart(2, '0')
}` },
        { type: 'code', lang: 'typescript', caption: 'The fake API as a Vite plugin in vite.config.ts, used by dev, preview and every E2E test. The projects store keeps names in memory and answers 409 on a duplicate, like a uniqueness constraint; login sets a cookie that /api/me checks. This is test scaffolding, not a pattern for real servers.', source: r`const projects = new Set<string>()
const orders = [
  { id: 1, status: 'open' },
  { id: 2, status: 'shipped' },
]
const readBody = (req: import('node:http').IncomingMessage) =>
  new Promise<string>((resolve) => {
    let body = ''
    req.on('data', (c) => (body += c))
    req.on('end', () => resolve(body))
  })

const api = (middlewares: { use: (path: string, fn: (req: any, res: any) => void) => void }) => {
  middlewares.use('/api/orders', (_req, res) => {
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify(orders))
  })
  middlewares.use('/api/login', (_req, res) => {
    res.setHeader('set-cookie', 'sid=abc123; Path=/; HttpOnly')
    res.end('{}')
  })
  middlewares.use('/api/me', (req, res) => {
    const ok = /sid=abc123/.test(req.headers.cookie || '')
    res.statusCode = ok ? 200 : 401
    res.end(JSON.stringify(ok ? { user: 'ada' } : {}))
  })
  middlewares.use('/api/projects', async (req, res) => {
    const { name } = JSON.parse(await readBody(req))
    res.setHeader('content-type', 'application/json')
    if (projects.has(name)) {
      res.statusCode = 409
      return res.end(JSON.stringify({ error: 'duplicate' }))
    }
    projects.add(name)
    res.statusCode = 201
    res.end(JSON.stringify({ name }))
  })
}
// register in the plugins array: { name: 'fake-api', configureServer: (s) => api(s.middlewares), configurePreviewServer: (s) => api(s.middlewares) }` },
        { type: 'code', lang: 'text', caption: 'Real output from the lab project (Vitest 4.1.12, Vite 8.4.4, jsdom 29.1.1) after the unit, component and MSW tests below were written. Durations are machine-dependent; the shape is not.', source: r`$ npx tsc --noEmit && echo TSC-OK
TSC-OK
$ npx vitest run --reporter=verbose
 ✓ src/money.test.ts > formatCents > formats 0 as $0.00 3ms
 ✓ src/money.test.ts > formatCents > formats 5 as $0.05 0ms
 ✓ src/money.test.ts > formatCents > formats 123456 as $1234.56 0ms
 ✓ src/money.test.ts > formatCents > formats -250 as -$2.50 1ms
 ✓ src/money.test.ts > formatCents > rejects fractional cents 1ms
 ✓ src/Counter.test.tsx > increments when the button is clicked 286ms
 ✓ src/Orders.test.tsx > lists orders from the API 300ms
 ✓ src/Orders.test.tsx > shows an alert on a 500, then recovers on Retry 73ms
 Test Files  3 passed (3)
      Tests  8 passed (8)
   Duration  3.58s` },
        { type: 'callout', tone: 'practice', title: 'In practice: Playwright and Testing Library say the same thing', text: "Both projects document the same principle. The Testing Library guiding principles say the more your tests resemble the way your software is used, the more confidence they can give you. Playwright's best-practices page tells you to test user-visible behaviour, avoid depending on implementation details such as CSS classes, and keep tests isolated. When two independent test tools converge on the same advice, treat it as the default and deviate only with a reason." },
      ],
    },
    {
      id: 'unit-tests',
      title: 'Unit tests with Vitest: pure logic, fake time, and the coverage trap',
      blocks: [
        { type: 'p', text: "Unit tests earn their place on logic with edges: money, dates, parsing, permission rules, reducers. The test is a table of inputs and expected outputs, it runs in about a millisecond, and when it fails the name of the case tells you what broke. Vitest reuses your Vite config, so TypeScript, path aliases and JSX work without extra setup, and its API (describe, it, expect, vi) is deliberately close to Jest's, which keeps old knowledge useful. Use `it.each` for tables, because adding a case is then one line and the failure message names the input." },
        { type: 'p', text: "The mistake to avoid is testing the implementation: asserting that a helper was called with certain arguments when the output already proves it. A unit test that mirrors the code line for line fails on every refactor and catches nothing, which is the worst combination. Assert on outputs and observable effects." },
        { type: 'code', lang: 'typescript', caption: 'src/money.test.ts. The table covers zero, a leading-zero cents value, a large amount and a negative, and the last test pins the error path. Money is stored as integer cents so the function can reject fractions instead of rounding silently.', source: r`import { describe, expect, it } from 'vitest'
import { formatCents } from './money'

describe('formatCents', () => {
  it.each([
    [0, '$0.00'],
    [5, '$0.05'],
    [123456, '$1234.56'],
    [-250, '-$2.50'],
  ])('formats %i as %s', (cents, expected) => {
    expect(formatCents(cents)).toBe(expected)
  })

  it('rejects fractional cents', () => {
    expect(() => formatCents(1.5)).toThrow(RangeError)
  })
})` },
        { type: 'code', lang: 'typescript', caption: 'src/debounce.test.ts. vi.useFakeTimers replaces setTimeout with a controllable clock, so a 300 ms debounce is verified instantly. The afterEach restores real timers so the fake clock cannot leak into other tests.', source: r`import { afterEach, expect, test, vi } from 'vitest'
import { debounce } from './debounce'

afterEach(() => vi.useRealTimers())

test('debounces rapid calls without waiting 300ms', () => {
  vi.useFakeTimers()
  const onSearch = vi.fn()
  const search = debounce(onSearch, 300)

  search('a')
  search('ab')
  vi.advanceTimersByTime(300)

  expect(onSearch).toHaveBeenCalledTimes(1)
  expect(onSearch).toHaveBeenCalledWith('ab')
})` },
        { type: 'p', text: "Coverage deserves a short, blunt section. Line coverage measures which lines executed, not which behaviours were checked. A test that renders a component and asserts nothing yields full coverage of that component. I use coverage for one thing only: finding critical files that no test touches. I do not set a percentage target, because a target rewards the cheapest way to move the number, which is assertion-free tests." },
        { type: 'code', lang: 'bash', caption: 'Coverage with the v8 provider. Only files with uncovered lines are listed by the text reporter in this configuration. App.tsx shows 0 because no test renders it; it is exactly the kind of gap coverage is good at finding.', source: r`npx vitest run --coverage --coverage.reporter=text \
  --coverage.include='src/**' --coverage.exclude='src/test/**' --coverage.exclude='src/main.tsx'` },
        { type: 'code', lang: 'text', caption: 'Real output (Vitest 4.1.12, @vitest/coverage-v8 4.1.12). Counter.tsx is 80 percent covered because the Add to cart handler is never clicked. Adding a test that renders App with no assertions would raise App.tsx to 100 percent and prove nothing.', source: r`File         | % Stmts | % Branch | % Funcs | % Lines | Uncovered Line #s
-------------|---------|----------|---------|---------|-------------------
All files    |   88.57 |      100 |   76.47 |   92.85 |
 App.tsx     |       0 |      100 |       0 |       0 | 5
 Counter.tsx |    62.5 |      100 |      50 |      80 | 10` },
        { type: 'callout', tone: 'example', title: 'Worked example: what to unit test in a checkout', text: "Take a cart with three line items: 1999 cents, 2500 cents and 499 cents, with a 10 percent discount applied to the subtotal and 8 percent tax on the discounted total. Subtotal is 1999 + 2500 + 499 = 4998. Discount is 4998 x 0.10 = 499.8 cents, which must be rounded by a stated rule; say round half up to 500. Discounted total is 4998 - 500 = 4498. Tax is 4498 x 0.08 = 359.84 cents, rounded to 360. Grand total is 4498 + 360 = 4858 cents, formatted $48.58. The rounding rule is the part worth a table-driven unit test, because it is invisible in a screenshot and wrong by a cent in production. The buttons, the layout and the navigation around it are not unit-test material." },
      ],
    },
    {
      id: 'component-tests',
      title: 'Component tests with Testing Library: behaviour, not implementation',
      blocks: [
        { type: 'p', text: "A component test renders real React in a simulated DOM, interacts with it the way a person would, and asserts on what a person would see. The simulated DOM is jsdom: a JavaScript implementation of the browser DOM that runs inside Node. It has no layout engine and no painting, so it cannot tell you a button is hidden behind a banner, but it is fast and it runs the real component code, hooks and all. That trade is why this layer is the workhorse." },
        { type: 'p', text: "The central rule is to find elements the way users and assistive technology do. Testing Library ranks its queries accordingly: `getByRole` with an accessible name first, then `getByLabelText`, `getByPlaceholderText`, `getByText`, and only then `getByTestId`, which is invisible to users. Role queries have a bonus: they fail when a control has no accessible name, so the test doubles as a cheap accessibility check. A test written this way does not care whether the counter is `useState` or `useReducer`, which is the whole point." },
        { type: 'p', text: "Query names encode three decisions. `getBy` throws if nothing matches and is for things that must be there. `queryBy` returns null and is the only one that works for asserting absence. `findBy` returns a promise that retries until the element appears, which is the right tool for anything that arrives asynchronously. Pair them with `userEvent.setup()` rather than `fireEvent`: user-event simulates the sequence a browser fires (pointer down, focus, pointer up, click), so it catches bugs that a bare click event skips. In user-event v14 every interaction returns a promise, and forgetting to await it is the most common self-inflicted wound." },
        { type: 'code', lang: 'tsx', caption: 'The behaviour-level test from the lab app. No state, no class names, no component internals: it finds a button by role and name and reads text off the screen.', source: r`import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test } from 'vitest'
import { Counter } from './Counter'

test('increments when the button is clicked', async () => {
  const user = userEvent.setup()
  render(<Counter />)

  await user.click(screen.getByRole('button', { name: /increment/i }))

  expect(screen.getByText('Count: 1')).toBeInTheDocument()
})` },
        { type: 'p', text: "To see what implementation coupling costs, the lab keeps two tests for a tiny Stepper component: one selects by CSS class, one by role and name. Then the component is refactored from `useState` to `useReducer`, with the class names changed. Nothing changed for a user. Here is what happened." },
        { type: 'code', lang: 'tsx', caption: 'Two tests for the same component. The first is coupled to class names; the second finds the button by role and name and the output by its text.', source: r`import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test } from 'vitest'
import { Stepper } from './Stepper'

test('coupled: reads the class names', async () => {
  const { container } = render(<Stepper />)
  await userEvent.click(container.querySelector('.btn-plus')!)
  expect(container.querySelector('.value')!.textContent).toBe('1')
})

test('behavioural: finds the control by role and name', async () => {
  const user = userEvent.setup()
  render(<Stepper />)
  await user.click(screen.getByRole('button', { name: /add one/i }))
  expect(screen.getByText('1')).toBeInTheDocument()
})` },
        { type: 'code', lang: 'text', caption: 'Real output. Before the refactor both pass. After switching to useReducer and renaming the classes (the visible button label stays Add one), only the coupled test fails, with an error about a null element rather than anything a user would notice.', source: r`$ npx vitest run src/exp        # before the refactor
 Test Files  1 passed (1)
      Tests  2 passed (2)
$ npx vitest run src/exp        # after the refactor
   × coupled: reads the class names 131ms
 FAIL  src/exp/Stepper.test.tsx > coupled: reads the class names
TypeError: Cannot read properties of null (reading 'textContent')
 Test Files  1 failed (1)
      Tests  1 failed | 1 passed (2)` },
        { type: 'p', text: "When a role query fails, read the error. Testing Library prints every accessible role it found with each element's name, which usually shows the typo or the missing label within a second. It also prints the DOM. This is the debugging tool you should reach for before adding a `console.log`." },
        { type: 'code', lang: 'text', caption: 'Real output (trimmed) for screen.getByRole("button", { name: /decrement/i }) against the lab Counter. The accessible-roles list shows the two buttons that do exist and their names.', source: r`TestingLibraryElementError: Unable to find an accessible element with the role "button" and name ` + "`/decrement/i`" + r`

Here are the accessible roles:

  paragraph:

  Name "":
  <p />

  --------------------------------------------------
  button:

  Name "Increment":
  <button />

  Name "Add to cart":
  <button />` },
        { type: 'callout', tone: 'practice', title: 'In practice: the library documents this priority order', text: "The Testing Library docs publish the query priority list (role, label, placeholder, text, display value, alt text, title, then test id) and say test ids are the last resort because users cannot see them. The same docs recommend the eslint-plugin-testing-library rules for catching misuse such as unawaited async utilities. If you adopt only one lint plugin for tests, that is the one." },
      ],
    },
    {
      id: 'async-act-waitfor',
      title: 'Async tests: act, findBy, waitFor and the missing await',
      blocks: [
        { type: 'p', text: "React batches state updates and applies them on its own schedule. `act` is the test-side contract that says: flush everything that results from this action before I look. Testing Library wraps `render`, `userEvent` calls (through its configuration), `findBy` and `waitFor` in `act` for you, so in correct tests you almost never write it by hand. The warning 'An update to X inside a test was not wrapped in act(...)' therefore means one thing: a state update landed at a moment nobody was waiting for, typically a fetch resolving while the test was sleeping or after it had finished." },
        { type: 'p', text: "One setup detail matters. React only emits that warning when the global `IS_REACT_ACT_ENVIRONMENT` is true. Testing Library sets it for you when it can register global `beforeAll` and `afterEach` hooks, which means when Vitest runs with `globals: true`. This lab uses explicit imports instead, so the setup file sets the flag and calls `cleanup` itself. If your suite is silent about act warnings, check that the flag is set, because a silent suite and a clean suite look the same." },
        { type: 'code', lang: 'typescript', caption: 'src/test/setup.ts for the lab: the act flag, MSW lifecycle with fail-on-unhandled, DOM cleanup and handler reset after each test. This is the file every other test relies on.', source: r`import '@testing-library/jest-dom/vitest'
import { afterAll, afterEach, beforeAll } from 'vitest'
import { cleanup } from '@testing-library/react'
import { server } from './server'

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
afterEach(() => {
  cleanup()
  server.resetHandlers()
})
afterAll(() => server.close())` },
        { type: 'p', text: "The wrong fixes for an act warning are all ways of hiding it: wrapping everything in manual `act`, adding a longer sleep, or silencing `console.error`. The right fix is to wait for the visible outcome with `findBy` so the test cannot end before the update happens. To keep the suite honest, fail any test that logs an unexpected `console.error`. The next test does both: the sleeping version triggers the warning and is failed by the gate, the waiting version is clean." },
        { type: 'code', lang: 'tsx', caption: 'src/exp/act.test.tsx. The spy collects console.error calls and afterEach asserts there were none. The first test sleeps for a fixed 100 ms; the second waits for the heading with findByRole.', source: r`import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { Orders } from '../Orders'

const errors: string[] = []
beforeEach(() => {
  errors.length = 0
  vi.spyOn(console, 'error').mockImplementation((...args) => {
    errors.push(args.map(String).join(' '))
  })
})
afterEach(() => {
  expect(errors, 'unexpected console.error').toEqual([])
})

test('sleeping instead of waiting', async () => {
  render(<Orders />)
  await new Promise((r) => setTimeout(r, 100))
  expect(screen.getByRole('heading', { name: '2 orders' })).toBeInTheDocument()
})

test('waiting for the visible result', async () => {
  render(<Orders />)
  expect(await screen.findByRole('heading', { name: '2 orders' })).toBeInTheDocument()
})` },
        { type: 'code', lang: 'text', caption: 'Real output (trimmed). The sleeping test fails on the console.error gate with the act message; the findBy test passes. Without the gate, the sleeping test passes and prints the same message as noise.', source: r`   × sleeping instead of waiting 232ms
 FAIL  src/exp/act.test.tsx > sleeping instead of waiting
AssertionError: unexpected console.error: expected [ Array(1) ] to deeply equal []
+   "An update to %s inside a test was not wrapped in act(...).
+ When testing, code that causes React state updates should be wrapped into act(...):
+ ...
 Test Files  1 failed (1)` },
        { type: 'p', text: "The missing-await bug is the other half. In user-event v14, `user.click(...)` returns a promise. If you do not await it, the next line runs before the click has been dispatched. In the lab the symptom is deterministic, not intermittent: the assertion runs against the DOM before the update, and the failure message prints the DOM showing Count: 0. On a slower machine the same shape of bug can flip between pass and fail, which is how it ends up labelled flaky." },
        { type: 'code', lang: 'text', caption: 'Real output (trimmed) for a test that calls user.click without await and then asserts Count: 1. The DOM dump shows the click has not been applied yet.', source: r`TestingLibraryElementError: Unable to find an element with the text: Count: 1.
Ignored nodes: comments, script, style
<body>
  <div>
    <section>
      <p>
        Count: 0
      </p>
      <button>
        Increment
      </button>` },
        { type: 'p', text: "`waitFor` has its own trap. It runs its callback repeatedly until the callback stops throwing, or a timeout passes. A callback that does a read and an assertion is safe to repeat. A callback that clicks, submits or increments a counter will run more than once. The lab measured it: a callback that called a spy and then asserted the orders heading ran twice before the data arrived. Use `findBy` for one element, and keep `waitFor` for assertions that need several reads. Never put side effects inside it." },
        { type: 'code', lang: 'tsx', caption: 'The right shape. Wait for the control with findByRole, then act on it exactly once outside waitFor. The wrong shape wraps the click inside waitFor and can click repeatedly.', source: r`test('retries after a failure', async () => {
  server.use(http.get('*/api/orders', () => new HttpResponse(null, { status: 500 }), { once: true }))
  const user = userEvent.setup()
  render(<Orders />)

  await user.click(await screen.findByRole('button', { name: /retry/i }))

  expect(await screen.findByRole('heading', { name: '2 orders' })).toBeVisible()
})` },
        { type: 'callout', tone: 'example', title: 'Worked example: reading an act warning', text: "Symptom: CI prints 'An update to Orders inside a test was not wrapped in act(...)' for a test called shows the empty state. Read it in order. First, which component: Orders, so the update is its fetch result. Second, which test: the log line precedes the next test name, so the update landed after the test body ended, meaning the test never awaited the load. Third, the fix is to assert on the loaded state with await screen.findByText, which holds the test open until the update has happened. The lab sleeping test shows exactly this: 100 ms of sleep did not help, because the problem was never time, it was that nothing in the test was waiting on the result." },
      ],
    },
    {
      id: 'msw',
      title: 'Mocking the network at the right boundary with MSW',
      blocks: [
        { type: 'p', text: "Every component that fetches data forces a choice about where to fake the server. Mocking `window.fetch` or axios inside each test file is the common first answer, and it is the wrong boundary: the mock knows how the component asks (which client, which headers, which call shape), so changing the data layer breaks every mock even though users see nothing different. Mock Service Worker (MSW) fakes one level lower, at the HTTP layer. In Node tests, `setupServer` patches the request APIs; in the browser it uses a service worker. The app's real fetch, parsing, retry and error-handling code runs, and only the response is invented." },
        { type: 'p', text: "Three habits make MSW pay. First, define default handlers once, shaped like the real API, and start the server in the global setup with `onUnhandledRequest: 'error'`, so an unmocked call fails loudly instead of reaching the network by accident. Second, override per test with `server.use(...)` to simulate a 500, a network failure (`HttpResponse.error()`) or a slow response. Third, call `server.resetHandlers()` after each test so overrides do not leak." },
        { type: 'code', lang: 'typescript', caption: 'src/test/server.ts. MSW v2 handlers use the http namespace and HttpResponse. The leading wildcard in the URL matches whatever origin the code under test uses, because jsdom serves pages from localhost by default.', source: r`import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'

export const handlers = [
  http.get('*/api/orders', () =>
    HttpResponse.json([
      { id: 1, status: 'open' },
      { id: 2, status: 'shipped' },
    ]),
  ),
]

export const server = setupServer(...handlers)` },
        { type: 'code', lang: 'tsx', caption: 'Two component tests against the real Orders component. The second overrides the handler for one request only ({ once: true }), so the Retry click hits the default handler and succeeds.', source: r`import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { expect, test } from 'vitest'
import { Orders } from './Orders'
import { server } from './test/server'

test('lists orders from the API', async () => {
  render(<Orders />)
  expect(await screen.findByRole('heading', { name: '2 orders' })).toBeInTheDocument()
  expect(screen.getByText('Order 2: shipped')).toBeInTheDocument()
})

test('shows an alert on a 500, then recovers on Retry', async () => {
  server.use(http.get('*/api/orders', () => new HttpResponse(null, { status: 500 }), { once: true }))
  const user = userEvent.setup()
  render(<Orders />)

  expect(await screen.findByRole('alert')).toHaveTextContent(/something went wrong/i)
  await user.click(screen.getByRole('button', { name: /retry/i }))

  expect(await screen.findByRole('heading', { name: '2 orders' })).toBeInTheDocument()
})` },
        { type: 'p', text: "Two failure modes deserve a demonstration. The first is the unhandled request. With `onUnhandledRequest: 'error'`, a test that fetches a URL nobody mocked prints a message naming the method and path, and the fetch rejects. The second is the leak: `server.restoreHandlers()` sounds like a reset but only re-arms handlers that were consumed with `{ once: true }`. It does not remove handlers added by `server.use`. A test that overrides to a 500 then poisons every later test in the file." },
        { type: 'code', lang: 'text', caption: 'Real output. Top: the unhandled-request message from fetch("/api/unmocked") (MSW 2.15.0). Bottom: the same two tests with afterEach(() => server.restoreHandlers()) in the setup file instead of resetHandlers. The second test, which expects the default 200, receives the leaked 500.', source: r`[MSW] Error: intercepted a request without a matching request handler:

  • GET /api/unmocked

If you still wish to intercept this unhandled request, please create a request handler for it.
fetch rejected: InternalError: [MSW] Cannot bypass a request when using the "error" strategy for the "onUnhandledRequest" option.

   × the next test still expects the default handler 1006ms
TestingLibraryElementError: Unable to find role="heading" and name "2 orders"
 Tests  1 failed | 1 passed (2)` },
        { type: 'code', lang: 'tsx', caption: 'src/OrdersNetwork.test.tsx. HttpResponse.error() simulates a dropped connection, and delay() from msw holds the response so the loading state can be asserted before the data arrives. Both are overrides that resetHandlers removes afterwards.', source: r`import { render, screen } from '@testing-library/react'
import { http, HttpResponse, delay } from 'msw'
import { expect, test } from 'vitest'
import { Orders } from './Orders'
import { server } from './test/server'

test('a dropped connection shows the alert', async () => {
  server.use(http.get('*/api/orders', () => HttpResponse.error()))
  render(<Orders />)
  expect(await screen.findByRole('alert')).toHaveTextContent(/something went wrong/i)
})

test('a slow response shows the loading state first', async () => {
  server.use(
    http.get('*/api/orders', async () => {
      await delay(150)
      return HttpResponse.json([{ id: 7, status: 'open' }])
    }),
  )
  render(<Orders />)
  expect(screen.getByText('Loading orders')).toBeInTheDocument()
  expect(await screen.findByText('Order 7: open')).toBeInTheDocument()
})` },
        { type: 'code', lang: 'text', caption: 'Real output of npx vitest run src/OrdersNetwork.test.tsx --reporter=verbose (Vitest 4.1.12, MSW 2.15.0).', source: r` ✓ src/OrdersNetwork.test.tsx > a dropped connection shows the alert 126ms
 ✓ src/OrdersNetwork.test.tsx > a slow response shows the loading state first 168ms
      Tests  2 passed (2)` },
        { type: 'p', text: "The risk of heavy MSW use is drift. Handlers are hand-written, so they can stay green while the real API changes. Two mitigations work together: type the handlers from the API's generated types so a schema change breaks compilation (see the contracts section), and keep a few end-to-end tests against the real backend on critical paths. MSW is a cheap, deterministic stand-in for the server; it is not evidence that the server agrees with it." },
        { type: 'callout', tone: 'practice', title: 'In practice: one description of the API, three places', text: "The MSW docs describe reusing the same handlers in Node tests, in the browser during development, and in Storybook, so the team keeps a single description of the API's behaviour. The practical payoff is that a bug found in the browser can be reproduced as a failing handler-backed test with the same data. The docs also recommend failing on unhandled requests, which is the setting the lab uses." },
      ],
    },
    {
      id: 'lab-1-component-msw',
      title: 'Lab 1: Component tests, MSW, and three ways to break them',
      blocks: [
        { type: 'callout', tone: 'practice', title: 'Lab 1 at a glance', text: "Time: 25 to 35 minutes. Prerequisites: Node 20 or newer and npm, and the throwaway project from the first section with the files named below. Run end to end on Vitest 4.1.12, React 19.3.1, Testing Library React 16.3.3, user-event 14.6.15 and MSW 2.15.0; the outputs pasted below are from that run." },
        { type: 'p', text: "Goal: build the component suite for the lab app from nothing, then break it three ways (an unawaited click, a leaked handler, a refactor that kills a coupled test) and read the failures. You will observe that behaviour-level tests stay green through a refactor, that MSW fails loudly on unmocked calls, and that the failure output usually names the cause." },
        { type: 'list', ordered: true, items: [
          'Create src/Counter.tsx, src/Orders.tsx, src/test/server.ts and src/test/setup.ts as shown in the earlier sections, and set the test block in vite.config.ts.',
          'Add the Counter and Orders tests from the component and MSW sections, then run npx vitest run and confirm all pass.',
          'Run npx tsc --noEmit to confirm the types agree with the tests.',
          'Break it on purpose, part A: in the Counter test remove the await before user.click. Run the test and read the DOM dump.',
          'Break it on purpose, part B: in src/test/setup.ts change server.resetHandlers() to server.restoreHandlers(), then add a test that overrides to a 500 followed by one that expects the default. Run and read the failure. Restore resetHandlers.',
          'Break it on purpose, part C: write the Stepper component with useState and the coupled and behavioural tests, confirm both pass, rewrite the component with useReducer and different class names, and rerun.',
        ] },
        { type: 'code', lang: 'bash', caption: 'Step 2 and 3. Expect eight tests across three files and a clean type check.', source: r`npx vitest run
npx tsc --noEmit && echo TSC-OK` },
        { type: 'code', lang: 'text', caption: 'Real output from the run. Test count and file count are stable; durations vary by machine.', source: r` Test Files  3 passed (3)
      Tests  8 passed (8)
TSC-OK` },
        { type: 'p', text: "Part A is the cheapest lesson in the lab. Remove the `await` and the test fails with the DOM printed showing `Count: 0`. The cause is visible in the output: the assertion ran against the page before the click took effect. The fix is one word. The lesson is that the failure points at the assertion line while the bug is on the line above it, so when an assertion about a result fails and the DOM shows the old state, look for a missing await on the action before it." },
        { type: 'p', text: "Part B reproduces the leaked override. With `restoreHandlers` in the setup file, the 500 override from the first test stays active, so the second test's findByRole for the heading times out after about one second and prints `Unable to find role=\"heading\" and name \"2 orders\"`. Debug this from symptom to cause: a test that passes alone and fails after another one is sharing state, and the only shared thing here is the MSW server. Change the call back to `resetHandlers` and both pass." },
        { type: 'p', text: "Part C shows what coupling costs. Both Stepper tests pass against the useState version. After the reducer refactor, only the class-name test fails, with a null-element TypeError that tells you nothing about user impact. That is the signal that the test was asserting on structure. Rewrite it in the behavioural form and delete the coupled one." },
        { type: 'code', lang: 'bash', caption: 'Cleanup. Remove the experiment files; the rest of the project is reused by the next labs.', source: r`rm src/exp/Stepper.tsx src/exp/Stepper.test.tsx src/exp/act.test.tsx src/exp/leak.test.tsx src/exp/misc.test.tsx
rmdir src/exp` },
      ],
    },
    {
      id: 'playwright-e2e',
      title: 'End-to-end tests with Playwright: a small layer that earns its cost',
      blocks: [
        { type: 'p', text: "An end-to-end test drives a real browser against a built app. It is the only layer that proves the pieces are wired together: the bundle loads, the router works on refresh, cookies are sent, the API answers in the shape the UI expects. It is also the slowest and the most nondeterministic, so the discipline is to keep it small. I would cover journeys where a failure costs money or trust (sign in, the main create-and-edit flow, checkout, a smoke test that the deployed app loads) and push everything finer-grained, such as validation messages and edge cases, down into component tests where it is faster and cheaper." },
        { type: 'p', text: "Playwright removes most of the manual waiting that made older browser tests brittle. Before an action such as `click`, it waits for the element to be attached, visible, stable, enabled and able to receive events; the docs call these actionability checks, and the usual name is auto-waiting. Its assertions are web-first: `expect(locator).toHaveText(...)` retries until it matches or the timeout passes. Together they mean you rarely write a sleep. The mistake that survives is reading a value once, with `textContent()` or `isVisible()`, and comparing it, which gives up the retry." },
        { type: 'p', text: "Locators follow the same philosophy as Testing Library: `getByRole`, `getByLabel`, `getByText`, with `getByTestId` as the escape hatch. Locators are strict by default, meaning an action on a locator that matches more than one element throws instead of picking one, which is good because it exposes ambiguity. Page objects and fixtures are fine for repeated flows, but keep them thin: actions only, no hidden assertions, or the test stops saying what it checks." },
        { type: 'code', lang: 'typescript', caption: 'playwright.config.ts for the lab. fullyParallel runs tests inside a file in parallel too, which requires independence. retries only on CI so local failures are loud. trace on-first-retry records the debugging artifact only when a test fails once already. The setup project logs in once and the chromium project loads the saved state.', source: r`import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  retries: process.env.CI ? 2 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: process.env.BASE_URL || 'http://localhost:4173',
    trace: 'on-first-retry',
  },
  projects: [
    { name: 'setup', testMatch: /auth\.setup\.ts/ },
    {
      name: 'chromium',
      testIgnore: /auth\.setup\.ts/,
      dependencies: ['setup'],
      use: { storageState: '.auth/user.json' },
    },
  ],
  webServer: process.env.BASE_URL
    ? undefined
    : { command: 'npm run build && npm run preview', url: 'http://localhost:4173', reuseExistingServer: !process.env.CI },
})` },
        { type: 'code', lang: 'typescript', caption: 'e2e/shop.spec.ts. The second test uses page.route to fail the first request to /api/orders, then lets the retry through. This tests the error path end to end without a broken backend.', source: r`import { expect, test } from '@playwright/test'

test('counter increments and orders load', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Increment' }).click()
  await expect(page.getByText('Count: 1')).toBeVisible()
  await expect(page.getByRole('heading', { name: '2 orders' })).toBeVisible()
})

test('orders page survives an API failure and retries', async ({ page }) => {
  let calls = 0
  await page.route('**/api/orders', (route) => {
    calls += 1
    return calls === 1 ? route.fulfill({ status: 500 }) : route.continue()
  })
  await page.goto('/')
  await expect(page.getByRole('alert')).toContainText('Something went wrong')
  await page.getByRole('button', { name: 'Retry' }).click()
  await expect(page.getByRole('heading', { name: '2 orders' })).toBeVisible()
})` },
        { type: 'code', lang: 'text', caption: 'Real output (Playwright 1.66.1, Chromium, macOS). Two tests in parallel on two workers, including a production build and preview server start, in about ten seconds. The timings include the build and are machine-dependent.', source: r`Running 2 tests using 2 workers

  ✓  1 e2e/shop.spec.ts:10:1 › orders page survives an API failure and retries (1.4s)
  ✓  2 e2e/shop.spec.ts:3:1 › counter increments and orders load (1.4s)

  2 passed (10.6s)` },
      ],
    },
    {
      id: 'flaky-isolation',
      title: 'Flaky tests, traces and isolation',
      blocks: [
        { type: 'p', text: "A flaky test is one that both passes and fails on the same commit. The damage is social before it is technical: once a suite is red one run in ten and passes on re-run, engineers stop reading failures, and the one real regression hides among them. Restoring trust has three steps. Make flakes measurable, classify the cause, and keep a policy with a deadline." },
        { type: 'p', text: "Measure first. With CI retries on, a test that fails then passes is reported as flaky rather than failed, so you get a ranked list instead of folklore. The causes are few. Timing: the test asserts before the UI settles, usually from a sleep or a one-shot read. Shared state: tests depend on order or on data another test created or destroyed. External dependencies: a third-party script or a shared staging API. Environment: starved CI runners and animations. A retry count of one or two absorbs infrastructure noise; five hides real race conditions in the product." },
        { type: 'p', text: "The lab reproduces the most common timing failure. The Add to cart button updates a counter 300 ms after the click. The first test reads the badge once with `textContent()`, the second uses a web-first assertion. With `CI=1` Playwright retries twice and records a trace on the first retry." },
        { type: 'code', lang: 'typescript', caption: 'e2e/cart.spec.ts. Identical interaction, different assertion. The one-shot read happens immediately after the click, before the 300 ms timer fires.', source: r`import { expect, test } from '@playwright/test'

test('one-shot read races the UI', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Add to cart' }).click()
  expect(await page.getByTestId('cart-count').textContent()).toBe('1')
})

test('web-first assertion retries', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Add to cart' }).click()
  await expect(page.getByTestId('cart-count')).toHaveText('1')
})` },
        { type: 'code', lang: 'text', caption: 'Real output of CI=1 npx playwright test e2e/cart.spec.ts (trimmed). The one-shot test fails on all three attempts, so it is a deterministic bug here, not flaky; on a slower or faster machine the same race can go either way. The web-first test passes first time. Playwright prints the command to open the trace of the first retry.', source: r`  ✘  2 e2e/cart.spec.ts:3:1 › one-shot read races the UI (633ms)
  ✓  1 e2e/cart.spec.ts:9:1 › web-first assertion retries (803ms)
  ✘  3 e2e/cart.spec.ts:3:1 › one-shot read races the UI (retry #1) (251ms)
  ✘  4 e2e/cart.spec.ts:3:1 › one-shot read races the UI (retry #2) (202ms)

    Expected: "1"
    Received: "0"

    > 6 |   expect(await page.getByTestId('cart-count').textContent()).toBe('1')

    attachment #2: trace (application/zip) ───────────────────────────
    test-results/cart-one-shot-read-races-the-UI-retry1/trace.zip
    Usage:

        npx playwright show-trace test-results/cart-one-shot-read-races-the-UI-retry1/trace.zip` },
        { type: 'p', text: "The trace is the artifact that makes CI failures debuggable. It is a zip with a time-travel record of every action: before and after DOM snapshots, network requests, console output and the source line. Upload it as a CI artifact, open it with `npx playwright show-trace`, and you can usually see why a step failed without reproducing locally. Recording it only on first retry, as the config does, gives the evidence without paying the cost on every passing run." },
        { type: 'p', text: "Shared state is the second great source of flakes, and it only shows up under parallelism or on a second run. The rule is that every test creates what it needs and does not depend on what another test left. In Playwright each test already gets a fresh browser context, so cookies and storage are isolated. The data side is yours: generate unique values per test, such as a random suffix on a name, and create records through the API instead of the UI. The lab's fake API rejects duplicate project names with a 409, like a real uniqueness constraint." },
        { type: 'code', lang: 'typescript', caption: 'e2e/projects.spec.ts. The first test uses a hard-coded name; the second suffixes a UUID. Run against a server that stays up between runs, so the data persists the way a shared staging database does.', source: r`import { randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'

test('hard-coded name', async ({ request }) => {
  const res = await request.post('/api/projects', { data: { name: 'Demo project' } })
  expect(res.status()).toBe(201)
})

test('unique name', async ({ request }) => {
  const res = await request.post('/api/projects', { data: { name: 'Demo ' + randomUUID() } })
  expect(res.status()).toBe(201)
})` },
        { type: 'code', lang: 'text', caption: 'Real output of two consecutive runs against one running vite preview server (BASE_URL set). Run 1 passes both. On run 2 the hard-coded name already exists, so the same test now fails with 409. The unique-name test passes both times. This is what a test that depends on a clean database looks like the day the database is no longer clean.', source: r`== run 1
  ✓  1 e2e/projects.spec.ts:4:1 › hard-coded name (81ms)
  ✓  2 e2e/projects.spec.ts:9:1 › unique name (82ms)
== run 2
  ✓  2 e2e/projects.spec.ts:9:1 › unique name (64ms)
  ✘  1 e2e/projects.spec.ts:4:1 › hard-coded name (66ms)
    Expected: 201
    Received: 409` },
        { type: 'p', text: "Authentication is where suites waste the most time. Logging in through the UI before every test multiplies the flake surface of the login page across the whole suite. Sharing one browser context breaks isolation. The pattern that keeps both is a setup project that logs in once and saves cookies and storage with `storageState`, and a test project that loads that file into each fresh context. The lab's fake `/api/login` sets a cookie, the setup project saves it, and the test shows an authenticated and an anonymous context side by side." },
        { type: 'code', lang: 'typescript', caption: 'e2e/auth.setup.ts and e2e/me.spec.ts. The setup logs in once through the request context and writes .auth/user.json. test.use with an empty storageState gives the anonymous test a clean context.', source: r`// e2e/auth.setup.ts
import { test as setup } from '@playwright/test'

setup('log in once', async ({ request }) => {
  await request.post('/api/login')
  await request.storageState({ path: '.auth/user.json' })
})

// e2e/me.spec.ts
import { expect, test } from '@playwright/test'

test('signed-in context sees the account', async ({ request }) => {
  const res = await request.get('/api/me')
  expect(res.status()).toBe(200)
})

test.describe('anonymous', () => {
  test.use({ storageState: { cookies: [], origins: [] } })
  test('has no session', async ({ request }) => {
    expect((await request.get('/api/me')).status()).toBe(401)
  })
})` },
        { type: 'code', lang: 'text', caption: 'Real output. The setup project runs first (it is a dependency), then both tests pass. The saved file contains a live session cookie, so .auth/ belongs in .gitignore.', source: r`Running 3 tests using 2 workers

  ✓  1 [setup] › e2e/auth.setup.ts:3:1 › log in once (115ms)
  ✓  2 [chromium] › e2e/me.spec.ts:3:1 › signed-in context sees the account (129ms)
  ✓  3 [chromium] › e2e/me.spec.ts:10:3 › anonymous › has no session (180ms)

  3 passed (2.7s)` },
        { type: 'callout', tone: 'practice', title: 'In practice: what the Playwright docs recommend', text: "The Playwright documentation recommends testing user-visible behaviour, using web-first assertions, isolating tests so each can run alone, and capturing a trace on first retry in CI. Its authentication guide describes the setup-project and storageState pattern used above, and warns that the saved file holds sensitive cookies and should be kept out of version control. For flakiness, the docs list retries as a way to detect flaky tests, not as a cure." },
        { type: 'callout', tone: 'example', title: 'Worked example: sizing parallel workers and wall-clock time', text: "Suppose a suite has 48 E2E tests averaging 6 seconds each, plus a 40 second build. Serial wall-clock time is 48 x 6 = 288 seconds, plus 40 for the build, 328 seconds, or about 5.5 minutes. With 4 workers and well-isolated tests, the test phase is 288 / 4 = 72 seconds, so the total is 112 seconds. With 8 workers on a 4-core runner, the tests contend for CPU, each takes longer, and timing flakes increase, so the practical choice is workers about equal to cores. If CI wall-clock time still exceeds the budget of ten minutes, shard across machines rather than adding workers on one." },
      ],
    },
    {
      id: 'visual-a11y',
      title: 'Visual regression and accessibility checks',
      blocks: [
        { type: 'p', text: "Functional tests assert on what you thought to assert. A CSS change that breaks the spacing of three pages passes every one of them. Visual regression closes that gap by comparing screenshots against a committed baseline. It is worth the upkeep where appearance is the product, such as marketing sites, design systems and component libraries, and I would use it sparingly on a form-heavy admin app, where the review cost outweighs the catches." },
        { type: 'p', text: "The mechanics in Playwright are `expect(page).toHaveScreenshot('home.png')`. The first run has no baseline, so it fails and writes one; the next run compares. The comparison is where teams get hurt, in two ways. False positives come from nondeterminism: animations, timestamps, ads, font loading and the operating system's text rasterisation. Baseline filenames include the platform (the lab's is `home-chromium-darwin.png`), which is Playwright telling you that a baseline from a Mac will not match a Linux CI machine. Generate and update baselines in the same pinned container image CI uses. The reverse failure is a tolerance so loose that real changes pass." },
        { type: 'p', text: "The lab shows the loose-tolerance trap with real numbers. The home page is sparse, mostly white. A `maxDiffPixelRatio` of 0.01 allows 1 percent of pixels to differ. The default viewport is 1280 x 720, which is 921,600 pixels, so 1 percent is 9,216 pixels. Adding 24 px of padding to the main element moved all the content, and the test still passed, because only 4,195 pixels changed, about 0.46 percent. Setting the ratio to 0 failed it with the diff count. Tolerance should be as small as your environment allows, and mask or freeze what is dynamic instead." },
        { type: 'code', lang: 'typescript', caption: 'e2e/visual.spec.ts, screenshot part. animations: disabled freezes CSS animations; mask would paint over dynamic regions (for example mask: [page.getByTestId("clock")]) before comparing. The tolerance is zero because the lab pins one environment.', source: r`import { expect, test } from '@playwright/test'

test('home page looks the same', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: '2 orders' })).toBeVisible()
  await expect(page).toHaveScreenshot('home.png', { animations: 'disabled', maxDiffPixelRatio: 0 })
})` },
        { type: 'code', lang: 'text', caption: 'Real output (trimmed) after adding style={{ padding: 24 }} to the main element in App.tsx and rebuilding, with maxDiffPixelRatio set to 0. With 0.01 the same change passed. The Call log shows Playwright waiting for fonts and retaking the screenshot until it is stable.', source: r`  ✘  2 [chromium] › e2e/visual.spec.ts:4:1 › home page looks the same (678ms)
    Error: expect(page).toHaveScreenshot(expected) failed

      4195 pixels (ratio 0.01 of all image pixels) are different.

      Snapshot: home.png

    Call log:
      - Expect "toHaveScreenshot(home.png)" with timeout 5000ms
        - verifying given screenshot expectation
      - taking page screenshot
        - disabled all CSS animations
      - waiting for fonts to load...
      - fonts loaded
      - 4195 pixels (ratio 0.01 of all image pixels) are different.` },
        { type: 'p', text: "Accessibility checks follow the same logic: automate what a machine can judge, and be honest about the rest. `@axe-core/playwright` runs the axe rule engine against a live page. It finds missing accessible names, low colour contrast, missing alt text, invalid ARIA, duplicate ids and missing document language. It cannot tell whether alt text is meaningful, whether focus order makes sense, whether a custom widget works from the keyboard, or what a screen reader announces. Automated tools are commonly cited as covering only a portion of WCAG issues, so a green run is a floor, not a certificate. Pair it with a few keyboard-only tests on critical flows, such as Tab and Enter through a dialog, and a manual screen reader pass before launch." },
        { type: 'code', lang: 'typescript', caption: 'e2e/visual.spec.ts, axe part. withTags limits the scan to WCAG 2 level A and AA rules. Mapping violations to their ids keeps failure output short.', source: r`import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

test('bad page has no AA violations', async ({ page }) => {
  await page.goto('/bad.html')
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()
  expect(results.violations.map((v) => v.id)).toEqual([])
})

test('home page has no AA violations', async ({ page }) => {
  await page.goto('/')
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()
  expect(results.violations).toEqual([])
})` },
        { type: 'code', lang: 'text', caption: 'public/bad.html, the deliberately broken page (served at /bad.html), followed by real output. The home page passes. The bad page reports four rule ids, one per defect: an unnamed button, grey-on-white text, no lang attribute on html, and an image without alt.', source: r`<!doctype html>
<html><head><meta charset="utf-8" /><title>Bad page</title></head>
<body><main><img src="logo.png"><button></button>
<p style="color:#bbb;background:#fff">Low contrast</p></main></body></html>

  ✓  home page has no AA violations (770ms)
  ✘  bad page has no AA violations (711ms)
    + Array [
    +   "button-name",
    +   "color-contrast",
    +   "html-has-lang",
    +   "image-alt",
    + ]` },
        { type: 'code', lang: 'typescript', caption: 'e2e/keyboard.spec.ts. A keyboard-only check axe cannot make: the first Tab lands on the Increment button and Enter activates it. Add one of these to each critical flow.', source: r`import { expect, test } from '@playwright/test'

test('keyboard users can reach and press Increment', async ({ page }) => {
  await page.goto('/')
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'Increment' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByText('Count: 1')).toBeVisible()
})` },
        { type: 'code', lang: 'text', caption: 'Real output (Playwright 1.66.1).', source: r`  ✓  1 [setup] › e2e/auth.setup.ts:3:1 › log in once (56ms)
  ✓  2 [chromium] › e2e/keyboard.spec.ts:3:1 › keyboard users can reach and press Increment (663ms)
  2 passed (2.4s)` },
        { type: 'p', text: "To introduce this without a wall of red on day one, run it in report mode first, record the existing violations as a baseline, and fail CI only on new serious or critical ones. Then burn the baseline down by priority. Role-based queries in the component layer catch part of the same class cheaply, since `getByRole` with a name fails when the accessible name is missing." },
      ],
    },
    {
      id: 'contracts',
      title: 'Keeping frontend and backend in sync: schema as the shared contract',
      blocks: [
        { type: 'p', text: "A classic outage: a backend engineer renames a response field, the backend tests pass, the frontend tests pass, and the production dashboard goes blank. Both suites were green because each tested against its own assumption of the contract. The fix is to turn the contract into a shared, machine-checked artifact. A FastAPI backend already generates an OpenAPI document from its Pydantic models, so treat that document as the source of truth rather than writing it twice." },
        { type: 'p', text: "The pipeline has four moves. The backend exports `openapi.json` in CI. The frontend generates TypeScript types (and optionally a typed client) from it with openapi-typescript and openapi-fetch. A rename then becomes a compile error at the exact call sites, which is the cheapest place to learn about it. CI regenerates the types and fails if the committed output differs, so the schema and the types cannot drift. And a breaking-change detector such as oasdiff runs on the backend pull request, so removing or renaming a field is flagged before merge." },
        { type: 'p', text: "Generated types prove shape on the frontend side only. They do not prove the server honours its own schema. For that, run schema-based API tests such as Schemathesis against the backend. When several independent consumers depend on one API, consumer-driven contracts (Pact) go further: each consumer records the requests it makes and the responses it relies on, publishes that contract, and the provider verifies it, so the provider knows exactly which fields anybody uses. In a single repo where frontend and backend deploy together, generated types plus type-checking are usually enough." },
        { type: 'code', lang: 'bash', caption: 'The FastAPI export and the generation step. The export imports the app object and prints its schema without starting a server. The lab uses a hand-written openapi.json, because FastAPI was not installed; the export command is therefore not run here.', source: r`python -c "import json; from app.main import app; print(json.dumps(app.openapi()))" > openapi.json
npx openapi-typescript openapi.json -o src/api/schema.ts` },
        { type: 'code', lang: 'typescript', caption: 'src/api/client.ts, using the generated paths and components types with openapi-fetch. The filter on o.status is checked against the schema.', source: r`import createClient from 'openapi-fetch'
import type { components, paths } from './schema'

export type Order = components['schemas']['Order']
export const api = createClient<paths>({ baseUrl: '' })

export async function openOrderIds(): Promise<number[]> {
  const { data } = await api.GET('/api/orders')
  return (data || []).filter((o) => o.status === 'open').map((o) => o.id)
}` },
        { type: 'code', lang: 'text', caption: 'Real output (openapi-typescript 7.13.0, TypeScript 5.9.3). First the clean build, then after renaming status to state in openapi.json and regenerating: tsc fails at the line that reads o.status. The drift check at the bottom shows why a swallowed exit code matters.', source: r`$ npx openapi-typescript openapi.json -o src/api/schema.ts && npx tsc --noEmit && echo TSC-OK
TSC-OK
$ sed -i '' 's/"status"/"state"/g' openapi.json     # the backend rename
$ npx openapi-typescript openapi.json -o src/api/schema.ts; npx tsc --noEmit || echo "tsc failed"
src/api/client.ts(9,39): error TS2339: Property 'status' does not exist on type '{ id: number; state: string; }'.
tsc failed

$ sed -i '' 's/"state"/"status"/g' openapi.json     # the schema the committed types should match
$ npx openapi-typescript openapi.json -o /tmp/fresh.ts
$ diff src/api/schema.ts /tmp/fresh.ts || echo "drift detected"
29c29
<             state: string;
---
>             status: string;
drift detected
$ (diff -q src/api/schema.ts /tmp/fresh.ts || true) && echo "step passed anyway"
Files src/api/schema.ts and /tmp/fresh.ts differ
step passed anyway` },
        { type: 'p', text: "The last two commands are the bug in many drift checks. `diff` exits non-zero when files differ, which is the signal. Appending `|| true` swallows it and the step can never fail. In CI, use `git diff --exit-code src/api/schema.ts` after regenerating, with no suffix." },
        { type: 'code', lang: 'yaml', caption: 'CI step order for the drift check. The failure signal is the non-zero exit of git diff; the last step makes type errors in call sites fail the build.', source: r`- run: python scripts/export_openapi.py > openapi.json
- run: npx openapi-typescript openapi.json -o src/api/schema.ts
- run: git diff --exit-code src/api/schema.ts
- run: npx tsc --noEmit` },
        { type: 'callout', tone: 'practice', title: 'In practice: tools that exist for this gap', text: "openapi-typescript and openapi-fetch are documented by the openapi-ts project as a types-only, zero-runtime-cost approach, and openapi-typescript's docs say to regenerate on schema change. The oasdiff project documents a CLI that reports breaking changes between two OpenAPI files and is built to run in CI. Pact documents the consumer-driven flow: consumers publish a pact file, a broker stores it, providers verify it. Pick the lightest tool that covers your number of consumers." },
      ],
    },
    {
      id: 'cdn-delivery',
      title: 'Shipping the build: hashed assets, index.html and CDN caching',
      blocks: [
        { type: 'p', text: "A Vite build produces two kinds of file, and they need opposite caching. Assets such as `assets/index-B01J4Szg.js` have a content hash in the name, so a given URL never changes meaning: a new build with different code gets a different filename. Those can be cached for a year, in the browser and at the CDN. The entry file, `index.html`, is the only file that references the current hashed names, and its URL never changes, so it must never be cached for long. If browsers keep an old index.html, they load the old bundle no matter what you deploy." },
        { type: 'p', text: "The headers that express this are `Cache-Control: public, max-age=31536000, immutable` on hashed files and `Cache-Control: no-cache` on index.html. Despite the name, `no-cache` allows storing the response but forces revalidation before reuse, so the browser asks on every load and gets a cheap 304 when nothing changed. `immutable` tells browsers that honour it not to revalidate the file even on reload during its freshness lifetime." },
        { type: 'p', text: "Deploy order matters. Upload the new hashed assets first and index.html last; otherwise a user can receive an index.html that names files not yet on the origin. Then invalidate only `/index.html` at the CDN. Invalidation is a cleanup tool; versioned filenames are the real cache busting, which is why you do not need `/*`. On S3 plus CloudFront, keep the bucket private behind origin access control, and map 403 and 404 to `/index.html` with status 200 so client-side routes survive a refresh." },
        { type: 'code', lang: 'bash', caption: 'Two upload passes with different cache headers, then a narrow invalidation. These are the AWS CLI commands the pattern uses; they were not run here, since the lab uses no cloud account. The local server below reproduces the same header policy.', source: r`aws s3 sync dist/ "s3://$BUCKET" --exclude index.html \
  --cache-control "public,max-age=31536000,immutable"
aws s3 cp dist/index.html "s3://$BUCKET/index.html" \
  --cache-control "no-cache"
aws cloudfront create-invalidation --distribution-id "$DIST_ID" --paths "/index.html"` },
        { type: 'p', text: "The lab version swaps S3 for a thirty-line Node server that applies the same rule: a hashed filename gets the immutable header, everything else gets `no-cache`, and unknown paths fall back to index.html as a single-page app host would. It lets you see the headers with `curl -I` and, more usefully, see a failure." },
        { type: 'code', lang: 'typescript', caption: 'static-server.mjs. The HASHED pattern matches Vite 8 filenames (a dash, eight hash characters, then .js or .css). The catch block is the SPA fallback: any missing path returns index.html with status 200.', source: r`import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join } from 'node:path'

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }
const HASHED = /-[A-Za-z0-9_-]{8}\.(js|css)$/

createServer(async (req, res) => {
  let path = new URL(req.url, 'http://localhost').pathname
  if (path === '/') path = '/index.html'
  try {
    const body = await readFile(join('dist', path))
    const cache = HASHED.test(path) ? 'public,max-age=31536000,immutable' : 'no-cache'
    res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'text/plain', 'cache-control': cache })
    res.end(body)
  } catch {
    const body = await readFile('dist/index.html')
    res.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'no-cache' })
    res.end(body)
  }
}).listen(4180)` },
        { type: 'code', lang: 'bash', caption: 'Build, serve and inspect headers. The last request asks for a chunk that does not exist, the situation of a user whose old tab references a file a later deploy removed.', source: r`npm run build
node static-server.mjs &
curl -sI localhost:4180/ | grep -iE "HTTP|cache-control|content-type"
curl -sI localhost:4180/assets/index-B01J4Szg.js | grep -iE "HTTP|cache-control"
curl -sI localhost:4180/orders/42 | grep -iE "HTTP|cache-control|content-type"
curl -s localhost:4180/assets/old-AAAAAAAA.js | head -c 60` },
        { type: 'code', lang: 'text', caption: 'Real output. index.html is no-cache, the hashed bundle is immutable for a year, and a client-side route gets index.html. The missing chunk does not return 404: it returns the HTML document with status 200.', source: r`--- index.html
HTTP/1.1 200 OK
content-type: text/html
cache-control: no-cache
--- /assets/index-B01J4Szg.js
HTTP/1.1 200 OK
cache-control: public,max-age=31536000,immutable
--- /orders/42
HTTP/1.1 200 OK
content-type: text/html
cache-control: no-cache
--- missing chunk
<!doctype html>
<html lang="en"><head><meta charset="utf-8"` },
        { type: 'p', text: "That last result is the mechanism behind the blank page after a deploy. A user with an old tab open clicks a link; the app dynamically imports a chunk by its old hashed name; a deploy that deleted old files means the CDN falls back to index.html with status 200; the browser receives HTML where it expected JavaScript and the import fails, usually with a module MIME-type error. Two mitigations work together. Keep the previous release's assets in the bucket for a retention window, so old tabs can still fetch what they reference, which means not running `aws s3 sync --delete` on every release. And make the app recover: Vite fires a `vite:preloadError` event on window when a dynamic import fails to load, and a handler that reloads the page gets stale tabs onto the new build." },
        { type: 'code', lang: 'typescript', caption: 'src/main.tsx addition. Calling preventDefault stops Vite from rethrowing the error, then a reload fetches the new index.html. Guard against reload loops in a real app, for example with a sessionStorage flag.', source: r`window.addEventListener('vite:preloadError', (event) => {
  event.preventDefault()
  window.location.reload()
})` },
        { type: 'callout', tone: 'example', title: 'Worked example: why the one-year header on index.html bites', text: "A deploy script runs one command: sync the whole dist folder with max-age=31536000 and immutable, then invalidate /index.html. The CloudFront edge copy is cleared, so a fresh visitor gets the new page. A returning visitor whose browser cached index.html yesterday has a response marked fresh for 31,536,000 seconds, which is 365 days. The browser never asks, so it keeps running the old bundle, and your invalidation never reaches it because invalidation clears CDN caches, not browsers. The fix is two upload passes: the immutable header for everything except index.html, and no-cache for index.html." },
        { type: 'callout', tone: 'practice', title: 'In practice: what Vite and the CDN docs say', text: "The Vite documentation on building for production describes content-hashed filenames as the mechanism for long-term caching and documents the vite:preloadError event for failed dynamic imports. The AWS CloudFront documentation describes invalidation paths and custom error responses that map 403 and 404 to an index page with status 200 for single-page apps. MDN documents immutable as a Cache-Control directive and notes that not all browsers need it, since modern ones often avoid revalidating on reload for fresh content anyway." },
      ],
    },
    {
      id: 'ci-previews',
      title: 'CI and per-pull-request previews: testing the artifact you ship',
      blocks: [
        { type: 'p', text: "The CI pipeline is where the layers become a policy. Order the jobs by cost: type-check and lint first (seconds), unit and component tests next (tens of seconds), then build, then Playwright against the built output. Run the cheap jobs in parallel and make the expensive one depend on them, so a type error does not burn a browser run. Target a pull-request feedback time under about ten minutes; past that, people batch changes and the suite stops being a feedback loop." },
        { type: 'p', text: "A preview deployment gives each pull request its own URL. Running Playwright against it tests the real production build served through the real hosting setup: cache headers, SPA fallback, base paths and environment configuration. Bugs that exist only in the built, hosted artifact never appear against a dev server. On a managed platform such as Vercel, Netlify or Amplify, previews come built in. On AWS you can put each PR under its own prefix in one bucket (for example previews/pr-123), which is cheapest but needs a rewrite function for SPA routing and asset base paths; a separate stack per PR isolates better at higher cost and slower setup." },
        { type: 'p', text: "Security is the main risk of previews. Authenticate to AWS with GitHub OIDC and a role scoped to the preview prefix, so no long-lived keys sit in the repository secrets. Pull requests from forks must not receive that role or any secrets. Previews usually point at a shared staging API, so tests must create unique data, and the API's CORS allowlist must accept preview origins. Use a concurrency group with cancel-in-progress so only the newest commit runs, upload the Playwright report as an artifact, and delete the prefix when the pull request closes." },
        { type: 'code', lang: 'yaml', caption: 'Workflow skeleton, not run here (it needs a repository, an AWS role and a deploy script). id-token: write lets the job request an OIDC token; the closed event type drives cleanup; the concurrency group cancels superseded runs for the same PR.', source: r`name: preview
on:
  pull_request:
    types: [opened, synchronize, reopened, closed]

permissions:
  id-token: write
  contents: read
  pull-requests: write

concurrency:
  group: preview-` + PR_NUMBER + r`
  cancel-in-progress: true

jobs:
  checks:
    if: github.event.action != 'closed'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: npm ci
      - run: npx tsc --noEmit
      - run: npx vitest run

  deploy-and-test:
    if: github.event.action != 'closed'
    needs: checks
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: npm ci && npm run build
      - run: ./scripts/deploy-preview.sh "` + PR_NUMBER + r`"
      - run: npx playwright install --with-deps chromium
      - run: npx playwright test
        env:
          BASE_URL: https://pr-` + PR_NUMBER + r`.preview.example.com
          CI: '1'
      - uses: actions/upload-artifact@v4
        if: always()
        with:
          name: playwright-report
          path: playwright-report/

  cleanup:
    if: github.event.action == 'closed'
    runs-on: ubuntu-latest
    steps:
      - run: ./scripts/delete-preview.sh "` + PR_NUMBER + r`"` },
        { type: 'callout', tone: 'practice', title: 'In practice: GitHub documents OIDC to cloud providers', text: "GitHub's security-hardening documentation describes OpenID Connect so workflows can obtain short-lived cloud credentials instead of storing long-lived secrets, and requires the id-token write permission for it. GitHub's documentation for pull requests from forks says secrets are not passed to workflows triggered by forks by default, which is the behaviour you rely on. Check both pages against your own runner and event types before copying a workflow." },
      ],
    },
    {
      id: 'production-monitoring',
      title: 'Production visibility: source maps, releases and real user monitoring',
      blocks: [
        { type: 'p', text: "Tests tell you what you thought of. Production tells you the rest, and in a browser it is hard to see: the error happens on a device you do not own, in a bundle minified to a single line. A stack trace pointing at line 1, column 48213 of a minified file is useless. Two pieces make production errors actionable: capturing the error with context, and making the trace readable." },
        { type: 'p', text: "Capture is an error-tracking SDK such as Sentry's browser SDK, initialised early, with an environment name and a **release** identifier injected at build time, typically the git SHA. The release ties every event to one specific build. Readability comes from source maps: the CI build produces them, uploads them to the tracking service, and the service uses the release name to pick the right map for each event. If the release the SDK reports at runtime differs from the release the maps were uploaded under, the frames stay minified. A constant such as `latest` is the classic mistake, because it cannot distinguish one build from another." },
        { type: 'code', lang: 'typescript', caption: 'vite.config.ts and the SDK init, not run here (they need a Sentry account and token). The same value, the git SHA, names the release in both places. filesToDeleteAfterUpload removes the .map files from dist so they are not served publicly. The auth token comes from CI secrets, never from code.', source: r`// vite.config.ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { sentryVitePlugin } from '@sentry/vite-plugin'

export default defineConfig({
  build: { sourcemap: true },
  plugins: [
    react(),
    sentryVitePlugin({
      org: 'my-org',
      project: 'web',
      authToken: process.env.SENTRY_AUTH_TOKEN,
      release: { name: process.env.GITHUB_SHA },
      sourcemaps: { filesToDeleteAfterUpload: ['./dist/**/*.map'] },
    }),
  ],
})

// src/main.tsx
import * as Sentry from '@sentry/react'

Sentry.init({
  dsn: import.meta.env.VITE_SENTRY_DSN,
  release: import.meta.env.VITE_RELEASE,
  environment: import.meta.env.MODE,
  tracesSampleRate: 0.1,
})` },
        { type: 'p', text: "Real user monitoring (RUM) answers a different question: what do real users on real devices and networks experience. Lab tools such as Lighthouse run on one machine; RUM collects Core Web Vitals from visitors. The three to know are Largest Contentful Paint (LCP, loading), Cumulative Layout Shift (CLS, visual stability) and Interaction to Next Paint (INP, responsiveness). INP replaced First Input Delay as a Core Web Vital in March 2024 and measures the latency of interactions across the whole page visit rather than only the first one. Segment by route, device class and release so a regression correlates with a deploy, and sample to control cost." },
        { type: 'table', caption: 'Core Web Vitals "good" thresholds as published on web.dev, measured at the 75th percentile of page loads. Check web.dev before relying on these numbers; they are version-sensitive.', head: ['Metric', 'Measures', 'Good', 'Poor'], rows: [
          ['LCP', 'Loading: when the largest content element renders', 'at most 2.5 s', 'over 4 s'],
          ['INP', 'Responsiveness across all interactions', 'at most 200 ms', 'over 500 ms'],
          ['CLS', 'Visual stability: unexpected layout shift', 'at most 0.1', 'over 0.25'],
        ] },
        { type: 'callout', tone: 'example', title: 'Worked example: why the unreadable stack trace was a release mismatch', text: "Symptom: errors arrive with minified frames though CI uploads source maps on every build. First check, the release name on one event: it says latest. Second, the release the upload step used: the git SHA a1b2c3d. They do not match, so the service has maps for a1b2c3d and events for latest, and no way to pair them. The fix is to inject the SHA at build time with a VITE_RELEASE variable and use it in both the plugin and the SDK init. After the next deploy, new events carry a1b2c3d and resolve to source lines." },
      ],
    },
    {
      id: 'lab-2-playwright-flakes',
      title: 'Lab 2: Playwright end to end, a flaky read, a trace and a data collision',
      blocks: [
        { type: 'callout', tone: 'practice', title: 'Lab 2 at a glance', text: "Time: 25 to 40 minutes. Prerequisites: the throwaway project with the lab app, Playwright 1.66 with Chromium installed (npx playwright install chromium), and the vite.config.ts that includes the fake API plugin for /api/orders, /api/login, /api/me and /api/projects. Run end to end on macOS with Chromium; the outputs pasted in the earlier sections come from this lab." },
        { type: 'p', text: "Goal: run a small E2E suite against a production build, watch a one-shot read lose a race against the UI, open the trace of the failure, and reproduce a test-data collision that only appears on the second run. You will observe the retry reporting, the trace artifact path, and a 409 from a hard-coded name." },
        { type: 'list', ordered: true, items: [
          'Write playwright.config.ts and e2e/shop.spec.ts as shown in the Playwright section, then run npx playwright test and confirm two passing tests (the config builds and previews the app on port 4173).',
          'Add e2e/cart.spec.ts with the one-shot textContent test and the web-first test. Run CI=1 npx playwright test e2e/cart.spec.ts so retries and traces are on.',
          'Find the trace path in the output and open it with npx playwright show-trace. Step to the click action and compare the DOM before and after.',
          'Change the one-shot test to the web-first assertion and rerun to see it pass first time.',
          'Break it on purpose: start the preview server yourself (npm run build, then npx vite preview --port 4173) and leave it running. Add e2e/projects.spec.ts, set BASE_URL=http://localhost:4173, and run it twice.',
          'Fix the collision by suffixing a UUID, and add the setup project with storageState from the authentication example. Run e2e/me.spec.ts.',
        ] },
        { type: 'code', lang: 'bash', caption: 'Steps 1 to 3, and the two runs for the break-it step. BASE_URL tells the config not to start its own server, so the in-memory project list survives between runs.', source: r`npx playwright test
CI=1 npx playwright test e2e/cart.spec.ts
npx playwright show-trace test-results/cart-one-shot-read-races-the-UI-retry1/trace.zip

npm run build && (npx vite preview --port 4173 &)
BASE_URL=http://localhost:4173 npx playwright test e2e/projects.spec.ts
BASE_URL=http://localhost:4173 npx playwright test e2e/projects.spec.ts` },
        { type: 'p', text: "What you should see, from the real run. The first command passes both tests. The CI run of the cart spec fails the one-shot test three times with `Expected: \"1\"` and `Received: \"0\"`, passes the web-first test, and prints the trace path. In the trace viewer, the action list shows the click, and the snapshot after it shows the badge still at 0, because the 300 ms timer has not fired. The two project runs: the first passes both tests; the second fails the hard-coded test with `Expected: 201`, `Received: 409`." },
        { type: 'p', text: "Debug this from the symptom. A test passes on the first run and fails on the second with a 409. Command one: read the response body (the fake API returns `{ \"error\": \"duplicate\" }`). Command two: run the test alone with `-g \"hard-coded\"`; it still fails, which rules out ordering between tests and points at persisted state. Command three: restart the preview server and rerun; it passes, which confirms the server holds the state. The cause is a fixed name against a store that keeps data. The fix is a unique name per run, and in a real system also cleanup of what the test created." },
        { type: 'code', lang: 'bash', caption: 'Cleanup. Stop the preview server you started, and remove Playwright output and the saved session, which holds a cookie.', source: r`pkill -f "vite preview"
rm -r test-results playwright-report .auth` },
      ],
    },
    {
      id: 'lab-3-visual-a11y',
      title: 'Lab 3: Visual regression and accessibility scans on purpose',
      blocks: [
        { type: 'callout', tone: 'practice', title: 'Lab 3 at a glance', text: "Time: 20 to 30 minutes. Prerequisites: Lab 2's project and a running production build, plus @axe-core/playwright 4.13. Run end to end on macOS and Chromium. Baselines made on macOS will not match a Linux CI machine; this lab stays on one machine." },
        { type: 'p', text: "Goal: create a screenshot baseline, make a small CSS change and see whether the test notices at two different tolerances, then run axe on the clean home page and on a deliberately broken page. You will observe the baseline file name with the platform in it, the pixel count of a layout shift, and the four axe rule ids." },
        { type: 'list', ordered: true, items: [
          'Create e2e/visual.spec.ts with the screenshot test (maxDiffPixelRatio 0.01) and the two axe tests, and create public/bad.html as shown earlier.',
          'Run npx playwright test e2e/visual.spec.ts. The screenshot test fails once with "A snapshot doesn\'t exist ... writing actual". Look at e2e/visual.spec.ts-snapshots/ for the new baseline name.',
          'Run it again. The screenshot and home-page axe tests pass; the bad-page test fails with the rule ids.',
          'Break it on purpose: in src/App.tsx change the main element to style={{ padding: 24 }}, run npm run build, and rerun the screenshot test. It passes; the next step explains why.',
          'Set maxDiffPixelRatio to 0, rerun, and read the pixel count in the failure. Then revert App.tsx, rebuild, and confirm green.',
          'Fix the bad page one defect at a time (alt text, button name, lang, contrast) and rerun axe until the array is empty.',
        ] },
        { type: 'code', lang: 'bash', caption: 'The whole lab as commands. The sed lines make and revert the layout change; the build step matters because Playwright tests the built output, and a stale dist is the most common reason a change appears to have no effect.', source: r`npx playwright test e2e/visual.spec.ts
ls e2e/visual.spec.ts-snapshots
npx playwright test e2e/visual.spec.ts

sed -i '' 's|<main>|<main style={{ padding: 24 }}>|' src/App.tsx
npm run build && npx playwright test e2e/visual.spec.ts -g "looks the same"
sed -i '' 's/maxDiffPixelRatio: 0.01/maxDiffPixelRatio: 0/' e2e/visual.spec.ts
npx playwright test e2e/visual.spec.ts -g "looks the same"` },
        { type: 'p', text: "What you should see, from the real run. The baseline is named `home-chromium-darwin.png`. After the padding change with ratio 0.01 the test passes: 4,195 pixels differ, about 0.46 percent of 921,600, under the 1 percent allowance. With ratio 0 it fails and the Call log prints `4195 pixels (ratio 0.01 of all image pixels) are different`; the 0.01 there is the reported ratio rounded, not your setting. A stale dist hides the change: if the preview server still serves the old build, the test passes even at ratio 0 until the app is rebuilt." },
        { type: 'p', text: "Find the fault in the tolerance. The change visibly moved every element on the page by 24 pixels and the test stayed green. The cause is arithmetic, not a bug in Playwright: a sparse page has few non-white pixels, so a large visual change touches a small fraction of the canvas. The fix is a tolerance of zero or a few hundred pixels set with `maxDiffPixels`, scoped screenshots of the component instead of the full page, and masks for the dynamic parts." },
        { type: 'code', lang: 'bash', caption: 'Cleanup. Restore the app, rebuild, and remove the baselines and test output.', source: r`sed -i '' 's|<main style={{ padding: 24 }}>|<main>|' src/App.tsx
npm run build
rm -r e2e/visual.spec.ts-snapshots test-results` },
      ],
    },
    {
      id: 'lab-4-contract-and-cache',
      title: 'Lab 4: Schema drift and cache headers',
      blocks: [
        { type: 'callout', tone: 'practice', title: 'Lab 4 at a glance', text: "Time: 20 to 30 minutes. Prerequisites: the throwaway project with openapi-typescript 7.13 and openapi-fetch installed, TypeScript 5, Node 20 and curl. The contract half and the cache-header half were run end to end. The FastAPI export, the AWS commands and the Sentry upload in earlier sections were not run." },
        { type: 'p', text: "Goal: see a backend field rename become a frontend compile error, prove that a drift check with `|| true` can never fail, then serve the production build with the right cache headers and watch a missing chunk come back as HTML. You will observe a TS2339 error, a drift check that fails, the same check that cannot fail, and a header table." },
        { type: 'list', ordered: true, items: [
          'Create openapi.json with an Order schema (id, status), generate src/api/schema.ts with openapi-typescript, and add src/api/client.ts. Run npx tsc --noEmit and confirm it passes.',
          'Break it on purpose: rename status to state in openapi.json (the backend rename), regenerate, and run tsc. Read the error and note which line it points at.',
          'Generate the schema again from the restored file into a second path and run diff against the committed one. Note the exit code.',
          'Append || true to the diff and note the exit code. Explain why that check can never fail.',
          'Write static-server.mjs, run npm run build, start the server and request index.html, the hashed bundle, a client route and a missing chunk with curl.',
          'Edit the server so every file gets the immutable header, and consider what a returning visitor now sees after a deploy.',
        ] },
        { type: 'code', lang: 'bash', caption: 'Contract half. The sed command stands in for the backend engineer renaming a field; the last two lines are the drift check done right and done wrong.', source: r`npx openapi-typescript openapi.json -o src/api/schema.ts && npx tsc --noEmit && echo TSC-OK
sed -i '' 's/"status"/"state"/g' openapi.json
npx openapi-typescript openapi.json -o src/api/schema.ts; npx tsc --noEmit || echo "tsc failed"
sed -i '' 's/"state"/"status"/g' openapi.json
npx openapi-typescript openapi.json -o /tmp/fresh.ts
diff src/api/schema.ts /tmp/fresh.ts || echo "drift detected"
(diff -q src/api/schema.ts /tmp/fresh.ts || true) && echo "step passed anyway"` },
        { type: 'p', text: "What you should see, from the real run. `TSC-OK` first. After the rename, `src/api/client.ts(9,39): error TS2339: Property 'status' does not exist on type '{ id: number; state: string; }'` and `tsc failed`. The diff of committed against fresh output shows `state` versus `status` and prints `drift detected`; with `|| true` the same comparison prints `step passed anyway`. The fix for the rename is either to change the call site to `state` or, if the backend change was unintended, to revert it, and that decision is exactly what you want a pull request to force." },
        { type: 'p', text: "Cache half, run with `node static-server.mjs`. You should see `cache-control: no-cache` on index.html, `public,max-age=31536000,immutable` on the hashed bundle, and, for the missing chunk, the first bytes of an HTML document rather than a 404. Then do the experiment in step 6: serve everything with the immutable header and ask what the browser of a returning visitor will do after the next deploy. It will not ask the server again for index.html, so it keeps the old bundle for a year, which is the bug in the worked example in the delivery section." },
        { type: 'code', lang: 'bash', caption: 'Cleanup. Stop the static server and remove generated files.', source: r`pkill -f static-server.mjs
rm /tmp/fresh.ts` },
      ],
    },
    {
      id: 'field-troubleshooting',
      title: 'Field troubleshooting: four failures and how to walk them back',
      blocks: [
        { type: 'p', text: "These are the failures that recur on real teams. Each one is written as symptom, the first three commands, what each tells you, the root cause, the fix and the prevention. The commands are real; the scenarios are composites and the outputs are described rather than pasted, except where an earlier section already showed them." },
        { type: 'callout', tone: 'example', title: 'Scenario 1: screenshots pass on laptops and fail on every CI run', text: "Symptom: toHaveScreenshot fails in CI with small differences around text, never locally. Command one: open the HTML report or the diff image artifact and look where the pixels differ; text edges only means rasterisation, a block means layout. Command two: ls the snapshots folder and read the platform suffix; a file ending in darwin that CI is asked to match against linux is the smoking gun, since Playwright keys baselines by platform. Command three: run the suite inside the CI image locally (the Playwright container image at the same version as your package). If it fails the same way, the environment is the variable. Root cause: baselines generated on macOS compared with Chromium on Linux. Fix: generate and update baselines inside the CI container image and commit those. Prevention: a documented update script that always runs in the container, and a review step for changed images." },
        { type: 'callout', tone: 'example', title: 'Scenario 2: the E2E suite is red one pull request in ten', text: "Symptom: people hit re-run and stop reading failures. Command one: turn on retries in CI (retries: 2) and read the report for tests marked flaky, meaning they failed and then passed; that is your ranked list. Command two: for the worst offender, open the trace from its first retry with npx playwright show-trace and step to the failing action; a before-snapshot that shows a spinner or a stale value points at a timing bug. Command three: grep the spec for textContent, innerText, isVisible and waitForTimeout, because one-shot reads and sleeps are the usual cause. Root cause in the lab case: textContent read once, 300 ms before the UI updated. Fix: await expect(locator).toHaveText(...). Prevention: a lint rule or review checklist against sleeps and one-shot reads, a quarantine tag with an owner and deadline for what you cannot fix this week, and retries kept at one or two." },
        { type: 'callout', tone: 'example', title: 'Scenario 3: users see the old version for hours, others see a blank page', text: "Symptom: after a release some users run the old build, and some get a white screen when they navigate. Command one: curl -I the site root and read cache-control; anything other than no-cache or a very short max-age on index.html explains the stale tab. Command two: curl -I a hashed bundle and confirm it is immutable, which tells you the asset side is right. Command three: curl the exact chunk name from the browser console error; if it returns 200 with text/html instead of JavaScript, the chunk was deleted and the SPA fallback answered. Root cause: either index.html uploaded with the long header, or old assets removed by a sync with delete. Fix: re-upload index.html with no-cache, invalidate it, and keep previous assets for a retention window. Prevention: the two-pass upload in the deploy script, a vite:preloadError reload handler, and a post-deploy check that curls index.html and asserts its headers." },
        { type: 'callout', tone: 'example', title: 'Scenario 4: a backend rename blanks the dashboard and every test is green', text: "Symptom: production shows an empty table after a backend release; both repositories passed CI. Command one: fetch the live endpoint and read the field names against what the UI reads. Command two: diff the committed openapi.json against the one the new backend exports; a changed property name is the cause. Command three: grep the frontend for the old field name to see how many call sites depend on it. Root cause: the frontend consumed the field through hand-written types and MSW handlers that still returned the old name, so everything stayed green. Fix: ship a compatibility alias or roll back, then adopt generated types so the next rename fails tsc. Prevention: regenerate-and-diff in CI with no true suffix, a breaking-change check on backend pull requests, and a few end-to-end tests against the real API." },
      ],
    },
    // SECTIONS-END
  ],
  sources: [
    { title: 'Testing Library: guiding principles', url: 'https://testing-library.com/docs/guiding-principles/', note: 'Source of the principle that tests should resemble how software is used.' },
    { title: 'Vitest: guide', url: 'https://vitest.dev/guide/', note: 'Config, environments, fake timers and coverage options.' },
    { title: 'Playwright: best practices', url: 'https://playwright.dev/docs/best-practices', note: 'Locator, isolation and CI guidance.' },
    { title: 'MSW: documentation', url: 'https://mswjs.io/docs/', note: 'Handlers, setupServer and lifecycle API.' },
    { title: 'web.dev: Interaction to Next Paint', url: 'https://web.dev/articles/inp', note: 'INP definition and thresholds.' },
  ],
}
