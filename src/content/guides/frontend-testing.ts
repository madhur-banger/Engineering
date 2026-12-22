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
        { type: 'h' as never, text: '' } as never,
      ],
    },
  ],
  sources: [],
}
