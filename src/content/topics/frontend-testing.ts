import type { Topic } from '../schema'

export const topic: Topic = {
  slug: 'frontend-testing',
  number: 24,
  title: 'Frontend testing & delivery',
  tier: 'Tier 5 · Frontend depth',
  emoji: '🧪',
  blurb: 'Testing Library, Playwright, MSW, CDN deploys.',
  chains: [
    // ───────────────────────── A. Strategy ─────────────────────────
    {
      id: 'ft-strategy',
      title: 'Test strategy: speed versus confidence',
      level: 'warmup',
      setup:
        "You're interviewing for a platform role at a SaaS company. They own a React SPA backed by a FastAPI service and want to know how you decide what to test, and where.",
      steps: [
        {
          id: 'ft-strategy-1',
          kind: 'open',
          interviewer:
            'We have a React app with a few hundred components, a FastAPI backend, and almost no tests. You have two weeks to make deploys safe. What kinds of tests do you write, in what proportion, and why?',
          modelAnswer: `I would not copy the classic pyramid blindly. For a UI-heavy app I lean toward the testing trophy: a thin layer of static checks (TypeScript, ESLint), a small number of pure unit tests, a big middle of component and integration tests with Testing Library, and a handful of Playwright end-to-end tests on the money paths.

The reasoning is the trade-off between speed and confidence. Unit tests run in milliseconds but only prove an isolated function works. E2E tests prove the whole stack works but take seconds each, need infrastructure, and are the main source of flakiness. Component tests rendered in jsdom with the network mocked sit in the sweet spot: they exercise real user behaviour, run in a few hundred milliseconds, and fail for understandable reasons.

So in two weeks: type-check in CI first because it is nearly free, then unit tests for genuinely tricky logic like pricing or date maths, then component tests for the top flows, then three to five E2E tests: sign in, the core create flow, checkout.

I would measure it by escaped-defect rate, CI time on a pull request (under about ten minutes), and flake rate. I would not chase a coverage number; I would use it only to find untested critical files.`,
          keyPoints: [
            'Explains the pyramid versus trophy trade-off, not just names them',
            'Static checks are the cheapest layer',
            'Component tests with mocked network give the best confidence per second',
            'Keeps E2E small and focused on critical journeys',
            'Measures with escaped defects, CI time and flake rate rather than raw coverage',
          ],
        },
        {
          id: 'ft-strategy-2',
          kind: 'mcq',
          bridge: 'Fair, you ranked by confidence per second. Let me check you can state the trade-off precisely.',
          interviewer: 'Which statement about the speed versus confidence trade-off across test types is the most accurate?',
          options: [
            {
              text: 'The closer a test is to real user interaction, the more confidence it gives, but the slower and more flake-prone it usually is.',
              why: 'Correct. Realism and cost rise together: a browser E2E exercises the real stack, but pays in runtime, environment setup and nondeterminism.',
            },
            {
              text: 'Unit tests give the most confidence because they isolate failures precisely.',
              why: 'Isolation makes failures easy to diagnose, but it also means integration mistakes between modules go undetected, so confidence about the product is lower.',
            },
            {
              text: 'E2E tests are slow only because Playwright is slow, so faster tooling removes the trade-off.',
              why: 'Even with fast tooling, E2E needs a built app, a backend, data and real browsers. The cost is structural rather than a tool defect.',
            },
            {
              text: '100 percent line coverage guarantees the UI behaves correctly.',
              why: 'Coverage shows lines executed, not behaviour asserted. A test can execute every line and assert nothing useful.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'ft-strategy-3',
          kind: 'oneword',
          bridge: 'Right. One vocabulary check before we get to tooling.',
          interviewer:
            'The model popularised by Kent C. Dodds, which weights integration tests most heavily and puts static analysis at the base, is called the testing what?',
          accepted: ['trophy', 'testing trophy', 'the trophy'],
          explanation:
            'The testing trophy: static analysis at the base, then unit, then a large integration layer, then a small E2E cap. It argues integration tests give the best confidence for the maintenance cost.',
        },
        {
          id: 'ft-strategy-4',
          kind: 'code-fill',
          bridge: 'Good. Now wire the middle layer. Here is the Vitest config for component tests.',
          interviewer: 'Complete the Vitest config so component tests get a DOM and mocks never leak between tests.',
          lang: 'typescript',
          template: `import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  test: {
    environment: '___',
    setupFiles: ['./src/test/setup.ts'],
    restoreMocks: ___,
  },
})`,
          blanks: [['jsdom', 'happy-dom'], ['true']],
          explanation:
            'Component tests need a DOM, which Vitest gets from jsdom or happy-dom (the default environment is node). restoreMocks: true restores spied functions to their originals before each test, so one test cannot leak a mock into the next.',
        },
      ],
      takeaway:
        'Pick layers by confidence per second: static checks everywhere, component tests with a mocked network as the workhorse, and a few E2E tests on critical journeys.',
    },

    // ───────────────────────── B. Testing Library ─────────────────────────
    {
      id: 'ft-rtl',
      title: 'Testing Library: behavior, not implementation',
      level: 'warmup',
      setup:
        "A teammate's PR refactors a component to use a reducer instead of useState. Twenty tests fail, though nothing changed for users. The interviewer wants to know why.",
      steps: [
        {
          id: 'ft-rtl-1',
          kind: 'open',
          interviewer:
            'After a refactor with no user-visible change, twenty component tests fail. What does that tell you about how they were written, and how do you write component tests that survive refactors?',
          modelAnswer: `It tells me the tests were coupled to implementation: they were reading component state, calling instance methods, shallow-rendering and asserting on child component props, or selecting by CSS class. Those details are not part of the contract with the user, so any refactor breaks them.

The Testing Library principle is that the more your tests resemble how software is used, the more confidence they give. So I render the component, find elements the way a user or assistive technology would, interact with them, and assert on what is visible. That means preferring **getByRole** with an accessible name, then getByLabelText, then getByText, and falling back to test ids only when there is no accessible handle. A side benefit is that a failing getByRole often reveals a real accessibility bug.

For interactions I use user-event rather than fireEvent, because it simulates the full sequence of events a browser fires. For anything asynchronous I use findBy queries or waitFor, never fixed sleeps. I also keep the network at the boundary, mocked with MSW, so the component's real data flow runs.

I would measure success by whether a pure refactor leaves the suite green.`,
          keyPoints: [
            'Diagnoses implementation coupling (state, class names, shallow rendering)',
            'Queries by role and accessible name first, test id last',
            'Uses user-event rather than fireEvent',
            'Waits with findBy or waitFor, not sleeps',
            'A pure refactor should leave tests green',
          ],
          code: {
            lang: 'tsx',
            caption: 'Behaviour-level test: no state, no class names.',
            source: `import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Counter } from './Counter'

test('increments when the button is clicked', async () => {
  const user = userEvent.setup()
  render(<Counter />)

  await user.click(screen.getByRole('button', { name: /increment/i }))

  expect(screen.getByText('Count: 1')).toBeInTheDocument()
})`,
          },
        },
        {
          id: 'ft-rtl-2',
          kind: 'code-bug',
          bridge: 'Yes, that is the mindset. Here is a test someone wrote in that style, and it is flaky anyway. Find the line.',
          interviewer: 'This test passes locally and fails about one run in five on CI. Click the line that causes it.',
          code: {
            lang: 'tsx',
            source: `import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { LoginForm } from './LoginForm'

test('shows an error for a bad password', async () => {
  render(<LoginForm onSubmit={async () => { throw new Error('bad') }} />)
  await userEvent.type(screen.getByLabelText(/password/i), 'nope')
  userEvent.click(screen.getByRole('button', { name: /sign in/i }))
  expect(await screen.findByRole('alert')).toHaveTextContent(/invalid/i)
})`,
          },
          bugLines: [8],
          explanation:
            'In user-event v14 every interaction returns a promise. Without await, the click is still being dispatched while the assertion starts, so the test races the interaction. Await it.',
          fixedSource: `await userEvent.click(screen.getByRole('button', { name: /sign in/i }))`,
        },
        {
          id: 'ft-rtl-3',
          kind: 'mcq',
          bridge: 'Good catch. Next, how you choose the element in the first place.',
          interviewer: 'You need to click a "Save draft" button that renders as a button element. Which query is the best first choice?',
          options: [
            {
              text: "screen.getByTestId('save-draft')",
              why: 'Test ids are invisible to users and screen readers. They are the escape hatch when nothing accessible exists, not the first choice.',
            },
            {
              text: "screen.getByRole('button', { name: /save draft/i })",
              why: 'Correct. It matches how users and assistive technology find the control, and it fails if the button loses its accessible name.',
            },
            {
              text: "container.querySelector('.btn-primary')",
              why: 'A class name is a styling detail. Restyling the button breaks the test even though behaviour is unchanged.',
            },
            {
              text: "screen.getByText('Save draft')",
              why: 'Works but is weaker: it would also match a heading or paragraph with the same text and does not confirm the element is a button.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'ft-rtl-4',
          kind: 'code-fill',
          bridge: 'Last piece: the async query variants.',
          interviewer: 'A confirmation dialog opens after a click and must disappear after Cancel. Fill in the right query variants.',
          lang: 'tsx',
          template: `await user.click(screen.getByRole('button', { name: /delete/i }))
expect(await screen.___('dialog')).toBeInTheDocument()

await user.click(screen.getByRole('button', { name: /cancel/i }))
expect(screen.___('dialog')).not.toBeInTheDocument()`,
          blanks: [['findByRole'], ['queryByRole']],
          explanation:
            'findBy returns a promise that retries until the element appears, which is right for something that arrives asynchronously. queryBy returns null instead of throwing when nothing matches, which is the only variant that works for asserting absence.',
        },
      ],
      takeaway:
        'Query like a user (role and accessible name), interact with user-event and await it, and assert on visible output so refactors do not break tests.',
    },

    // ───────────────────────── C. Flakiness ─────────────────────────
    {
      id: 'ft-flaky',
      title: 'Killing flaky E2E tests',
      level: 'core',
      setup:
        'The E2E suite fails about one run in ten on CI and engineers have started hitting re-run. The interviewer asks how you restore trust in it.',
      steps: [
        {
          id: 'ft-flaky-1',
          kind: 'open',
          interviewer:
            'Your Playwright suite is red on roughly one pull request in ten, usually passes on re-run, and people now ignore it. How do you triage and fix this?',
          modelAnswer: `First I would make the flakiness measurable. A flaky test is one that both passes and fails on the same commit, so I turn on CI retries but have the reporter flag anything that passed on retry. That gives a ranked list of offenders rather than folklore. I would also keep traces and videos only on first retry, so each failure has evidence.

Then I classify causes, because there are only a few. **Timing**: the test asserts before the UI has settled, usually via fixed sleeps or one-shot reads like textContent. The fix is web-first assertions that retry, such as expect(locator).toHaveText, plus relying on Playwright's auto-waiting. **Shared state**: tests depending on order or shared data, fixed by unique data per test and isolated contexts. **External dependencies**: third-party scripts or a shared staging API, fixed by mocking or routing at the network layer. **Environment**: CPU starved runners and animations.

Policy matters too. A test that is flaky and not fixed within a deadline gets quarantined, tagged and tracked, not deleted silently. Retries stay at one or two, since retries hide problems if nobody reads the report.

I would measure flake rate per test, pull request failure rate unrelated to the diff, and median time to green.`,
          keyPoints: [
            'Measures flake via pass-on-retry reporting before fixing',
            'Collects traces on first retry for evidence',
            'Names the main causes: timing, shared state, external dependencies, environment',
            'Replaces sleeps with auto-waiting and retrying assertions',
            'Quarantine policy with a deadline, retries kept low',
          ],
          code: {
            lang: 'typescript',
            caption: 'Config that surfaces flakes instead of hiding them.',
            source: `import { defineConfig } from '@playwright/test'

export default defineConfig({
  retries: process.env.CI ? 2 : 0,
  reporter: [['html', { open: 'never' }], ['github']],
  use: {
    trace: 'on-first-retry',
    video: 'on-first-retry',
  },
})`,
          },
        },
        {
          id: 'ft-flaky-2',
          kind: 'code-bug',
          bridge: 'That is the process. Now the most common root cause in practice. Here is a typical offender.',
          interviewer: 'This test is a classic source of intermittent failures. Which line is the root problem?',
          code: {
            lang: 'typescript',
            source: `import { test, expect } from '@playwright/test'

test('adds item to cart', async ({ page }) => {
  await page.goto('/products/42')
  await page.getByRole('button', { name: 'Add to cart' }).click()
  expect(await page.getByTestId('cart-count').textContent()).toBe('1')
})`,
          },
          bugLines: [6],
          explanation:
            'textContent() reads the value once, immediately, so if the cart badge updates after the click handler resolves a network call, the read happens too early. A web-first assertion retries until it matches or times out.',
          fixedSource: `await expect(page.getByTestId('cart-count')).toHaveText('1')`,
        },
        {
          id: 'ft-flaky-3',
          kind: 'mcq',
          bridge: 'Correct. Now policy: the team asks whether to just set retries to five.',
          interviewer: 'What is the healthiest stance on test retries in CI?',
          options: [
            {
              text: 'Set retries high enough that the suite is always green, so nobody is blocked.',
              why: 'This hides real flakiness and real race conditions in the product. Failures become invisible until they stack up.',
            },
            {
              text: 'Never retry, because any retry is cheating.',
              why: 'Too strict. A small retry count absorbs infrastructure noise, and the useful signal is which tests needed it.',
            },
            {
              text: 'Allow one or two retries, but report tests that passed on retry as flaky and fix or quarantine them against a deadline.',
              why: 'Correct. Retries keep the pipeline usable while the flaky report keeps the debt visible and owned.',
            },
            {
              text: 'Retry only the failing assertion rather than the test.',
              why: 'Retrying individual assertions is what web-first assertions already do inside a test. Test-level retries are a separate, coarser mechanism.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'ft-flaky-4',
          kind: 'oneword',
          bridge: 'Agreed. And the feature that removes most of the manual waiting.',
          interviewer:
            'Playwright checks that an element is visible, stable and enabled before performing a click. What is this built-in behaviour called? Two words or one hyphenated word is fine.',
          accepted: ['auto-waiting', 'auto waiting', 'autowaiting', 'auto-wait', 'autowait', 'actionability', 'actionability checks'],
          explanation:
            'Auto-waiting (actionability checks): before each action Playwright waits for the element to be attached, visible, stable, enabled and able to receive events, so you rarely need manual waits.',
        },
      ],
      takeaway:
        'Measure flakes first, replace sleeps and one-shot reads with auto-waiting and retrying assertions, and keep retries low so they inform rather than hide.',
    },

    // ───────────────────────── D. MSW ─────────────────────────
    {
      id: 'ft-msw',
      title: 'Mocking the network with MSW',
      level: 'core',
      setup:
        'The interviewer sees that your component tests mock fetch with jest.fn() in every file and asks whether there is a better boundary to mock.',
      steps: [
        {
          id: 'ft-msw-1',
          kind: 'open',
          interviewer:
            "Our tests mock window.fetch or axios per test file, and every refactor of the data layer breaks them. Why would you reach for MSW instead, and how does it fit into the suite?",
          modelAnswer: `Mocking fetch or axios directly couples the test to how the component asks for data. Change the client library, add a header, switch to a query hook, and every mock breaks even though the user-facing behaviour is the same. MSW, Mock Service Worker, intercepts at the network layer instead. In Node tests it patches the request APIs through setupServer, and in the browser it uses a service worker. Either way the app's real fetch, retry and error-handling code runs, and only the HTTP response is fake.

I would define default handlers once per domain, shaped like the real API, and start the server in a setup file with onUnhandledRequest set to error. That setting makes any unmocked call fail loudly, rather than hit the network by accident. Individual tests override with server.use to simulate a 500 or a slow response, and afterEach calls resetHandlers so overrides don't leak.

The same handlers can be reused in Storybook and in the dev server, so there is one description of the API's behaviour.

The risk is drift: handlers can stay green while the real API changes. I would type the handlers from the generated OpenAPI types so schema changes break compilation, and keep a few real-backend E2E tests.`,
          keyPoints: [
            'Mocks at the network boundary so the real data layer runs',
            'setupServer in Node, service worker in the browser',
            'onUnhandledRequest error to catch accidental real calls',
            'server.use for per-test overrides, resetHandlers after each test',
            'Names handler drift and mitigates with generated types and E2E',
          ],
          code: {
            lang: 'typescript',
            caption: 'MSW v2 handlers, typed from the response shape.',
            source: `import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'

export const handlers = [
  http.get('http://localhost:8000/api/orders', () =>
    HttpResponse.json([{ id: 1, status: 'open' }]),
  ),
]

export const server = setupServer(...handlers)`,
          },
        },
        {
          id: 'ft-msw-2',
          kind: 'code-fill',
          bridge: 'Good. Now the lifecycle. Fill in the pieces of the test setup file.',
          interviewer: 'Complete the MSW lifecycle setup so handler overrides never leak between tests.',
          lang: 'typescript',
          template: `import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'

export const server = setupServer(
  ___.get('http://localhost:8000/api/orders', () => HttpResponse.json([{ id: 1 }])),
)

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
afterEach(() => server.___())
afterAll(() => server.close())`,
          blanks: [['http'], ['resetHandlers']],
          explanation:
            'MSW v2 declares REST handlers through the http namespace. resetHandlers removes any handlers added at runtime with server.use, returning the server to the initial handlers.',
        },
        {
          id: 'ft-msw-3',
          kind: 'code-bug',
          bridge: 'Right. Here is a setup where tests start affecting each other. Spot the line.',
          interviewer: 'The error-banner test below passes alone, but later tests in the same file get a 500 for /api/orders. Which line is wrong?',
          code: {
            lang: 'typescript',
            source: `beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
afterEach(() => server.restoreHandlers())
afterAll(() => server.close())

test('shows a banner when orders fail', async () => {
  server.use(http.get('http://localhost:8000/api/orders', () => new HttpResponse(null, { status: 500 })))
  render(<Orders />)
  expect(await screen.findByText(/something went wrong/i)).toBeVisible()
})`,
          },
          bugLines: [2],
          explanation:
            'restoreHandlers only re-arms one-time handlers that have been consumed. It does not remove handlers added with server.use. resetHandlers is the call that drops runtime overrides.',
          fixedSource: `afterEach(() => server.resetHandlers())`,
        },
        {
          id: 'ft-msw-4',
          kind: 'mcq',
          bridge: 'Yes. Last question here is about the risk of the whole approach.',
          interviewer: 'What is the biggest risk of heavy MSW use, and what is the best mitigation?',
          options: [
            {
              text: 'MSW is too slow for CI; replace it with a real staging backend.',
              why: 'MSW adds little overhead. A shared staging backend would add latency, nondeterminism and shared state, which is worse.',
            },
            {
              text: 'Handlers can drift from the real API and keep tests green; type them from the OpenAPI schema and keep some real-backend E2E tests.',
              why: 'Correct. The mocked contract can silently diverge, so tie handlers to the generated schema types and verify end to end on critical paths.',
            },
            {
              text: 'MSW cannot simulate errors or slow responses.',
              why: 'It can: return an error status, use HttpResponse.error() for network failures, or delay the response.',
            },
            {
              text: 'MSW requires changing application code to inject a mock client.',
              why: 'The opposite is true. Interception happens below the app, so no injection seam is needed.',
            },
          ],
          answerIndex: 1,
        },
      ],
      takeaway:
        'Mock at the network boundary with MSW so the real data layer runs, fail on unhandled requests, reset overrides each test, and keep handlers tied to the real schema.',
    },

    // ───────────────────────── E. Playwright suite design ─────────────────────────
    {
      id: 'ft-playwright',
      title: 'Designing the Playwright E2E layer',
      level: 'core',
      setup:
        'The team wants end-to-end coverage but the last attempt produced two hundred slow, brittle browser tests. The interviewer asks how you would do it differently.',
      steps: [
        {
          id: 'ft-playwright-1',
          kind: 'open',
          interviewer:
            'Design the E2E layer for this app: what do you cover, how do you write the tests so they are maintainable, and what does a failure give a developer to debug with?',
          modelAnswer: `I would keep E2E deliberately small, maybe a dozen tests, covering journeys where a failure costs money or trust: sign in, the main create-and-edit flow, checkout, and a smoke test that the deployed app loads. Everything finer-grained, like validation messages and edge cases, belongs in component tests where it is faster and cheaper.

For maintainability, I locate elements with role-based locators such as getByRole and getByLabel, which survive markup changes and double as accessibility checks. I wrap repeated flows in page objects or fixtures, but keep them thin: no hidden assertions, just actions. Authentication happens once in a setup project and is reused with storageState, so tests don't click through the login form every time. Each test creates its own data through the API rather than the UI, which is faster and keeps tests independent so they can run fully parallel.

For debugging, CI keeps a **trace** on first retry: a time-travel record with DOM snapshots, network calls and console logs for every step. That usually answers why it failed without reproducing locally.

I would watch suite duration, flake rate, and whether bugs found in production map to journeys we cover.`,
          keyPoints: [
            'Small number of E2E tests on critical journeys only',
            'Role-based locators and thin fixtures or page objects',
            'Authenticate once with storageState and seed data via API',
            'Tests independent so they can run in parallel',
            'Trace on first retry as the debugging artifact',
          ],
          code: {
            lang: 'typescript',
            caption: 'A critical-journey test using role locators.',
            source: `import { test, expect } from '@playwright/test'

test('user can check out with a saved card', async ({ page }) => {
  await page.goto('/cart')
  await page.getByRole('button', { name: 'Checkout' }).click()
  await page.getByLabel('Saved card').selectOption({ label: 'Visa ending 4242' })
  await page.getByRole('button', { name: 'Pay now' }).click()
  await expect(page.getByRole('heading', { name: 'Order confirmed' })).toBeVisible()
})`,
          },
        },
        {
          id: 'ft-playwright-2',
          kind: 'code-fill',
          bridge: 'Sensible. Let me see the config that backs that up.',
          interviewer: 'Fill in the Playwright config: run tests in parallel and collect a trace only when a test is retried.',
          lang: 'typescript',
          template: `import { defineConfig } from '@playwright/test'

export default defineConfig({
  fullyParallel: ___,
  retries: process.env.CI ? 2 : 0,
  use: {
    baseURL: process.env.BASE_URL ?? 'http://localhost:5173',
    trace: '___',
  },
})`,
          blanks: [['true'], ['on-first-retry']],
          explanation:
            'fullyParallel: true runs tests within a file in parallel as well as across files, which only works if tests are independent. trace: on-first-retry records a trace only on retries, giving debugging evidence without the cost of tracing every run.',
        },
        {
          id: 'ft-playwright-3',
          kind: 'mcq',
          bridge: 'Good. A scoping question now.',
          interviewer: 'Which scenario is the best candidate for an E2E test rather than a component test?',
          options: [
            {
              text: 'A required field shows an inline error when left empty.',
              why: 'Pure UI behaviour in one component. A component test checks it in milliseconds without a browser or a backend.',
            },
            {
              text: 'A date formatter returns the right string for a leap day.',
              why: 'Pure function logic. A unit test is the right, fastest tool.',
            },
            {
              text: 'A user signs up, verifies, and completes a purchase through the real deployed stack.',
              why: 'Correct. It crosses frontend, backend, auth and payments, and only a full-stack run proves the pieces are wired together.',
            },
            {
              text: 'A tooltip hides when the Escape key is pressed.',
              why: 'Local interaction behaviour that a component test with user-event covers cheaply.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'ft-playwright-4',
          kind: 'oneword',
          bridge: 'Agreed. And the debugging artifact you mentioned.',
          interviewer:
            "What is the name of Playwright's recorded artifact, replayable in a viewer with DOM snapshots, network and console per step, that you attach to failed CI runs?",
          accepted: ['trace', 'traces', 'trace viewer', 'playwright trace'],
          explanation:
            'The trace (opened with the Trace Viewer, for example via npx playwright show-trace) is a time-travel record of every action with before and after DOM snapshots, network requests and console output.',
        },
      ],
      takeaway:
        'Keep E2E small and journey-focused, use role locators and reused auth state, seed data through the API, and rely on traces for CI debugging.',
    },

    // ───────────────────────── F. Isolation ─────────────────────────
    {
      id: 'ft-isolation',
      title: 'Test isolation and parallelism',
      level: 'deep',
      setup:
        'Your suite passes when run file by file but fails when run in parallel on CI. The interviewer probes how you isolate tests from each other.',
      steps: [
        {
          id: 'ft-isolation-1',
          kind: 'open',
          interviewer:
            'Tests pass serially and fail when parallelised, or pass in one order and fail in another. What is going on, and what are your strategies to isolate tests properly?',
          modelAnswer: `It means tests share mutable state that they don't own. The state can live in several places: a database row or account that two tests both modify, browser storage and cookies left over from a previous test, module-level variables or singletons in the app code, timers and the system clock, or MSW handler overrides that were never reset.

My strategy is that every test must create what it needs and leave nothing it depends on behind. In Playwright, each test gets a fresh browser context by default, so cookies and storage are already isolated; I authenticate once in a setup project, save the result with storageState, and reuse it. For data, I generate unique values per test, such as a random suffix on names and emails, and create records through the API rather than through the UI. If tests must mutate a shared account, I give each parallel worker its own, using the worker index.

In unit and component tests I restore mocks after every test, reset the network handlers, and use fake timers explicitly rather than depending on real time.

To find offenders, I run the suite with a random order and with higher worker counts, and treat an order dependence as a bug in the test.`,
          keyPoints: [
            'Names the shared state: data, storage, module singletons, timers, mock handlers',
            'Fresh browser context per test; storageState for reused auth',
            'Unique data per test, created through the API',
            'Per-worker accounts when mutation of shared entities is unavoidable',
            'Reset mocks and handlers; randomise order to find offenders',
          ],
        },
        {
          id: 'ft-isolation-2',
          kind: 'code-bug',
          bridge: 'Exactly. Here is a test that collides under parallelism. Find the line.',
          interviewer: 'Two workers run this test at the same time, or it runs twice against the same database, and one fails. Which line is the problem?',
          code: {
            lang: 'typescript',
            source: `import { test, expect } from '@playwright/test'

test('creates a project', async ({ page }) => {
  const name = 'Demo project'
  await page.goto('/projects/new')
  await page.getByLabel('Name').fill(name)
  await page.getByRole('button', { name: 'Create' }).click()
  await expect(page.getByRole('heading', { name })).toBeVisible()
})`,
          },
          bugLines: [4],
          explanation:
            'A hard-coded name collides when two tests or two runs create the same entity: uniqueness constraints fail, or getByRole matches several headings in strict mode. Generate a unique value per run.',
          fixedSource: `import { randomUUID } from 'node:crypto'
// ...
const name = 'Demo project ' + randomUUID()`,
        },
        {
          id: 'ft-isolation-3',
          kind: 'mcq',
          bridge: 'Good. Now the authentication side, which is where most suites waste time.',
          interviewer: 'Every E2E test needs a signed-in user. What is the best approach?',
          options: [
            {
              text: 'Log in through the UI at the start of every test.',
              why: 'Isolated, but slow and it multiplies the flake surface of the login page across the whole suite.',
            },
            {
              text: 'Share a single browser context and page between all tests so login happens once.',
              why: 'Faster, but state leaks between tests and parallelism breaks. Isolation is the thing you gave up.',
            },
            {
              text: 'Log in once in a setup project, save cookies and storage with storageState, and give each test a fresh context loaded from that file.',
              why: 'Correct. You pay for login once while every test still gets its own isolated context.',
            },
            {
              text: 'Disable authentication in the test build of the app.',
              why: 'This tests a configuration that production never runs, so auth regressions go undetected.',
            },
          ],
          answerIndex: 2,
        },
        {
          id: 'ft-isolation-4',
          kind: 'code-fill',
          bridge: 'Right. One more isolation source: time. Make this debounce test deterministic.',
          interviewer: 'Fill in the Vitest fake-timer calls so the test runs instantly instead of waiting 300ms.',
          lang: 'typescript',
          template: `import { vi, test, expect } from 'vitest'
import { debounce } from './debounce'

test('debounces rapid calls', () => {
  vi.___()
  const onSearch = vi.fn()
  const search = debounce(onSearch, 300)

  search('a')
  search('ab')
  vi.___(300)

  expect(onSearch).toHaveBeenCalledTimes(1)
  expect(onSearch).toHaveBeenCalledWith('ab')
  vi.useRealTimers()
})`,
          blanks: [['useFakeTimers'], ['advanceTimersByTime', 'advanceTimersByTimeAsync']],
          explanation:
            'vi.useFakeTimers replaces the timer functions with controllable ones, and vi.advanceTimersByTime moves the fake clock forward, firing due timers synchronously. Restoring real timers afterwards stops the fake clock leaking into other tests.',
        },
      ],
      takeaway:
        'Each test owns its data and context: fresh contexts, unique records via API, reused auth state, reset mocks, and fake time when time matters.',
    },

    // ───────────────────────── G. Visual regression ─────────────────────────
    {
      id: 'ft-visual',
      title: 'Visual regression testing',
      level: 'deep',
      setup:
        'A design-heavy client site shipped a CSS change that quietly broke the layout of three pages. Functional tests were green. The interviewer asks about visual regression.',
      steps: [
        {
          id: 'ft-visual-1',
          kind: 'open',
          interviewer:
            'Functional tests missed a CSS regression that broke three pages. When is visual regression testing worth it, how do you set it up without drowning in false positives, and what are the alternatives?',
          modelAnswer: `Visual regression catches what assertions cannot express: spacing, overlap, clipped text, a wrong colour token. It is most worth it where visual fidelity is the product, such as marketing sites, design systems and component libraries. For a form-heavy admin app, I would use it sparingly.

The mechanics are screenshot comparison against a committed baseline. In Playwright that's expect(page).toHaveScreenshot, with a pixel-ratio threshold. False positives come from nondeterminism, so I remove it: disable animations, freeze or mask dynamic content like timestamps and ads, wait for fonts and images, and fix the viewport. Critically, baselines must be generated in the same environment that CI uses, normally a pinned Docker image, because font rendering differs between macOS and Linux.

Two scale options: component-level snapshots in Storybook with a hosted service like Chromatic, which also provides a review workflow, or page-level Playwright screenshots on a few key pages. Component-level is cheaper to stabilise because the surface is small.

The workflow matters more than the tool: a changed screenshot must be reviewed and approved in the PR like a code change, or people just bulk-update baselines. I would track the false-positive rate and diff review time.`,
          keyPoints: [
            'Worth it where visual fidelity matters (design systems, marketing sites)',
            'Screenshot diff against a baseline with a tolerance',
            'Removes nondeterminism: animations, dynamic content, fonts, viewport',
            'Generates baselines in the same environment as CI',
            'Review and approval workflow, plus component-level option',
          ],
        },
        {
          id: 'ft-visual-2',
          kind: 'mcq',
          bridge: 'Good. You mentioned the environment. Let me test that.',
          interviewer: 'Baselines committed from a developer laptop fail on every CI run with tiny pixel differences around text. What is the most likely cause and fix?',
          options: [
            {
              text: 'Font and anti-aliasing rendering differ between operating systems; generate baselines inside the same pinned container image CI uses.',
              why: 'Correct. Text rasterisation differs across OS and library versions, so baselines must come from the CI environment.',
            },
            {
              text: 'Playwright screenshots are inherently random; switch to a higher threshold of 50 percent.',
              why: 'Screenshots are deterministic given the same environment. A huge threshold would hide real regressions.',
            },
            {
              text: 'The baseline files are too large; compress them.',
              why: 'File size does not change pixel comparison results.',
            },
            {
              text: 'CI is running too many workers; reduce parallelism to one.',
              why: 'Parallelism can cause timing issues but does not explain consistent subtle differences around text.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'ft-visual-3',
          kind: 'code-fill',
          bridge: 'Yes. Now stabilise the assertion itself.',
          interviewer: 'Fill in the Playwright screenshot assertion so a live clock element is ignored and small anti-aliasing noise is tolerated.',
          lang: 'typescript',
          template: `await expect(page).___('home.png', {
  maxDiffPixelRatio: 0.01,
  ___: [page.getByTestId('live-clock')],
})`,
          blanks: [['toHaveScreenshot'], ['mask']],
          explanation:
            'toHaveScreenshot compares against a stored baseline. The mask option paints over the listed locators before comparing, so dynamic regions cannot cause diffs. maxDiffPixelRatio allows a small fraction of differing pixels.',
        },
      ],
      takeaway:
        'Use visual regression where appearance is the product, eliminate nondeterminism, generate baselines in the CI environment, and review diffs like code.',
    },

    // ───────────────────────── H. Contract testing ─────────────────────────
    {
      id: 'ft-contract',
      title: 'Keeping frontend and backend in sync',
      level: 'core',
      setup:
        'A backend engineer renamed a response field in the FastAPI service, tests on both sides passed, and the production dashboard went blank. The interviewer asks how you prevent that.',
      steps: [
        {
          id: 'ft-contract-1',
          kind: 'open',
          interviewer:
            'A backend rename of one field broke the production UI even though both repos were green. How do you make that class of bug fail in CI instead?',
          modelAnswer: `Both sides were green because each tested against its own assumption of the contract. The fix is to make the contract a shared, machine-checked artifact. FastAPI already generates an OpenAPI schema from its Pydantic models, so I would treat that as the source of truth.

The pipeline: the backend exports openapi.json in CI, and the frontend generates TypeScript types or a typed client from it, using something like openapi-typescript with openapi-fetch. Now renaming a field makes the frontend fail type-checking at compile time, at the exact call sites affected. I would also have CI regenerate the client and fail if the committed output differs, so the schema and the types cannot drift, and run a breaking-change detector like oasdiff on the backend PR so removing or renaming a field is flagged before merge.

Generated types only prove shape, not behaviour or that the server really matches the schema. For that, I would add schema validation on the API tests, such as Schemathesis, so the server is tested against its own documentation.

Pact-style consumer-driven contracts are the next step when several independent consumers exist. I would measure breaking changes caught before merge versus in production.`,
          keyPoints: [
            'OpenAPI from FastAPI as the single source of truth',
            'Generated TypeScript types or client makes breaking changes compile errors',
            'CI regenerates and fails on drift',
            'Breaking-change diff on the backend PR',
            'Notes that generated types do not prove the server honours the schema',
          ],
          code: {
            lang: 'bash',
            caption: 'Export the schema without starting the server, then generate types.',
            source: `python -c "import json; from app.main import app; print(json.dumps(app.openapi()))" > openapi.json
npx openapi-typescript openapi.json -o src/api/schema.d.ts`,
          },
        },
        {
          id: 'ft-contract-2',
          kind: 'mcq',
          bridge: 'That covers generated clients. When would you go further and use Pact?',
          interviewer: 'When is consumer-driven contract testing with Pact a better fit than a generated client from the provider schema?',
          options: [
            {
              text: 'Always, because OpenAPI schemas are unreliable.',
              why: 'Schemas are reliable enough for most single-consumer cases; Pact adds process overhead that is not always justified.',
            },
            {
              text: 'When several independent consumers or teams depend on the API, and the provider needs to know exactly which fields and behaviours each one actually uses.',
              why: 'Correct. Consumers publish their expectations, and the provider verifies them, so it can safely change anything nobody relies on.',
            },
            {
              text: 'When the frontend and backend live in the same monorepo and deploy together.',
              why: 'In that setup a generated client plus type-checking in one pipeline is simpler and usually enough.',
            },
            {
              text: 'When you want to test UI rendering.',
              why: 'Contract tests check the interface between services, not rendering.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'ft-contract-3',
          kind: 'code-bug',
          bridge: 'Right. Back to the drift check. Here is the CI step. It never fails. Why?',
          interviewer: 'Someone changed the schema without regenerating types and CI stayed green. Which line is wrong?',
          code: {
            lang: 'yaml',
            source: `- run: python scripts/export_openapi.py > openapi.json
- run: npx openapi-typescript openapi.json -o src/api/schema.d.ts
- run: git diff --exit-code src/api/schema.d.ts || true
- run: npx tsc --noEmit`,
          },
          bugLines: [3],
          explanation:
            'git diff --exit-code exits non-zero when the regenerated file differs from the committed one, which is the signal. Appending || true swallows that failure, so the check can never fail.',
          fixedSource: `- run: git diff --exit-code src/api/schema.d.ts`,
        },
        {
          id: 'ft-contract-4',
          kind: 'oneword',
          bridge: 'Good. Last vocabulary check on Pact.',
          interviewer:
            'In Pact, what is the file the consumer test generates, recording the requests it makes and the responses it expects, which is then published for the provider to verify?',
          accepted: ['pact', 'pact file', 'contract', 'the pact', 'pacts'],
          explanation:
            'The consumer tests generate a pact (a JSON contract). It is published to a broker, and the provider verifies it by replaying the recorded requests against its real implementation.',
        },
      ],
      takeaway:
        'Make the API schema the shared source of truth: generate the client, fail CI on drift and breaking diffs, and use Pact when many consumers need their own expectations enforced.',
    },

    // ───────────────────────── I. CDN delivery ─────────────────────────
    {
      id: 'ft-cdn-cache',
      title: 'Static hosting on S3 and CloudFront',
      level: 'core',
      setup:
        'You are deploying a Vite-built React SPA. The interviewer wants to hear about caching strategy, because users keep seeing stale versions after a release.',
      steps: [
        {
          id: 'ft-cdn-cache-1',
          kind: 'open',
          interviewer:
            "We host a single-page app on S3 behind CloudFront. After each release some users see the old version for hours, and others get blank pages. How should caching and deployment be set up?",
          modelAnswer: `The principle is to treat the build output as two kinds of files. Hashed assets, like app.3f9a1c.js, have content in the filename, so a given URL never changes. They can be cached for a year with Cache-Control public, max-age=31536000, immutable, at the browser and at CloudFront. The entry file, index.html, references those hashed names, so it must never be cached for long. I upload it with no-cache, which makes browsers revalidate on each load, or a very short max-age.

Deploy order matters: upload the new hashed assets first, then index.html last. Then I invalidate only /index.html in CloudFront, which is cheap and fast, instead of invalidating everything. Invalidation is a cleanup tool; versioned filenames are the real cache busting.

For the SPA, the bucket stays private behind an origin access control, and CloudFront maps 403 and 404 to /index.html with status 200 so client-side routes work on refresh.

One subtle failure is blank pages: a user with an old tab requests a hashed chunk that a later deploy deleted. I keep old assets for a retention window and avoid syncing with --delete on every release.

I'd verify with curl -I headers and watch error-tracking for chunk load failures.`,
          keyPoints: [
            'Hashed filenames cached long and immutable',
            'index.html served no-cache or very short TTL',
            'Upload assets first and index.html last; invalidate only index.html',
            'Private bucket with origin access control, SPA fallback to index.html',
            'Retain old assets so stale tabs do not hit missing chunks',
          ],
          code: {
            lang: 'bash',
            caption: 'Two upload passes with different cache headers.',
            source: `aws s3 sync dist/ "s3://$BUCKET" --exclude index.html \\
  --cache-control "public,max-age=31536000,immutable"
aws s3 cp dist/index.html "s3://$BUCKET/index.html" \\
  --cache-control "no-cache"
aws cloudfront create-invalidation --distribution-id "$DIST_ID" --paths "/index.html"`,
          },
        },
        {
          id: 'ft-cdn-cache-2',
          kind: 'code-bug',
          bridge: 'That is the target. Here is a deploy script someone wrote. Users still see stale pages for a year. Why?',
          interviewer: 'Which line makes some browsers keep the old app for up to a year, even though CloudFront is invalidated?',
          code: {
            lang: 'bash',
            source: `#!/usr/bin/env bash
set -euo pipefail
aws s3 sync dist/ "s3://$BUCKET" --cache-control "public,max-age=31536000,immutable"
aws cloudfront create-invalidation --distribution-id "$DIST_ID" --paths "/index.html"`,
          },
          bugLines: [3],
          explanation:
            'The sync applies the one-year immutable header to every file including index.html. Invalidation clears the CloudFront edge, but browsers that cached index.html honour max-age and never ask again. index.html needs no-cache.',
          fixedSource: `aws s3 sync dist/ "s3://$BUCKET" --exclude index.html --cache-control "public,max-age=31536000,immutable"
aws s3 cp dist/index.html "s3://$BUCKET/index.html" --cache-control "no-cache"`,
        },
        {
          id: 'ft-cdn-cache-3',
          kind: 'mcq',
          bridge: 'Good. Now the blank page you may recall from my opening question.',
          interviewer:
            'Minutes after a deploy, a user with an old tab open navigates and gets a failed dynamic import of a chunk. What is the best mitigation?',
          options: [
            {
              text: 'Invalidate all of /* on every deploy.',
              why: 'Does not help: the old chunk is gone from the origin, so invalidation only guarantees the request reaches a 404.',
            },
            {
              text: 'Keep previous releases assets in the bucket for a retention window, and have the app reload on chunk load errors.',
              why: 'Correct. Old tabs can still fetch the chunks they reference, and a reload recovers any tab that outlives the window. Vite fires a vite:preloadError event on failed dynamic imports that you can hook for this.',
            },
            {
              text: 'Remove hashes from filenames so URLs are stable.',
              why: 'This breaks cache busting: users would keep stale JS under the same URL.',
            },
            {
              text: 'Set a long max-age on index.html so users do not see new versions mid-session.',
              why: 'It delays new releases for everyone and still does not fix tabs already open with old HTML.',
            },
          ],
          answerIndex: 1,
        },
        {
          id: 'ft-cdn-cache-4',
          kind: 'oneword',
          bridge: 'Agreed. One header term to close.',
          interviewer:
            'Which Cache-Control directive tells browsers that a hashed file will never change during its freshness lifetime, so they should not even revalidate it on reload?',
          accepted: ['immutable'],
          explanation:
            'immutable signals the response body will not change while fresh, so browsers that honour it (Firefox and Safari matter most here) skip conditional revalidation on reload. It pairs with content-hashed filenames.',
        },
      ],
      takeaway:
        'Cache hashed assets forever, never cache index.html, upload assets before the entry file, invalidate only the entry, and retain old chunks for stale tabs.',
    },

    // ───────────────────────── J. Preview deployments ─────────────────────────
    {
      id: 'ft-preview',
      title: 'Preview environments and E2E in CI',
      level: 'deep',
      setup:
        'The team wants every pull request to get its own URL, with the Playwright suite running against it before merge. The interviewer asks how you build that pipeline.',
      steps: [
        {
          id: 'ft-preview-1',
          kind: 'open',
          interviewer:
            'Design a pipeline in GitHub Actions where each PR gets a preview deployment of the frontend, Playwright runs against it, and the preview is cleaned up afterward. What are the key decisions and risks?',
          modelAnswer: `On pull request events the workflow builds the app, deploys it to a per-PR location, waits until it responds, runs Playwright with BASE_URL pointing at it, and posts the URL to the PR. A closed event triggers teardown.

For hosting, either a managed platform like Vercel, Netlify or Amplify, which does previews natively, or on AWS I put each PR under its own prefix or its own CloudFront path in the same bucket, such as previews/pr-123. The prefix approach is cheapest but needs a rewrite function for SPA routing and asset base paths. A separate stack per PR gives stronger isolation at higher cost and slower setup.

Security is the main risk. I authenticate to AWS with OIDC and a role scoped to the preview prefix, no long-lived keys. Pull requests from forks must not get that role or secrets. The backend is the other question: previews usually point at a shared staging API, so tests must create unique data, and the API's CORS allowlist must accept the preview origins.

I'd add concurrency groups with cancel-in-progress so only the newest commit runs, upload the Playwright report as an artifact, and have the cleanup job delete the prefix on close. I'd measure time from push to a green preview and cost per PR.`,
          keyPoints: [
            'Build, deploy to a per-PR location, wait for ready, run E2E with BASE_URL',
            'Hosting choices and their trade-offs (managed platform versus prefix versus stack per PR)',
            'OIDC with a narrowly scoped role; no secrets for fork PRs',
            'Backend dependency: shared staging, unique test data, CORS for preview origins',
            'Concurrency cancel, report artifact and teardown on PR close',
          ],
          code: {
            lang: 'yaml',
            caption: 'Skeleton: deploy a preview, then test against it.',
            source: `name: preview
on:
  pull_request:
    types: [opened, synchronize, reopened, closed]

permissions:
  id-token: write
  contents: read
  pull-requests: write

concurrency:
  group: preview-\${{ github.event.number }}
  cancel-in-progress: true

jobs:
  deploy-and-test:
    if: github.event.action != 'closed'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: npm ci && npm run build
      - run: ./scripts/deploy-preview.sh "\${{ github.event.number }}"
      - run: npx playwright install --with-deps chromium
      - run: npx playwright test
        env:
          BASE_URL: https://pr-\${{ github.event.number }}.preview.example.com`,
          },
        },
        {
          id: 'ft-preview-2',
          kind: 'code-fill',
          bridge: 'Good. Two details in that workflow are easy to get wrong. Fill them in.',
          interviewer: 'Complete the permission that lets GitHub mint an OIDC token for AWS, and the condition that runs cleanup only when the PR is closed.',
          lang: 'yaml',
          template: `permissions:
  id-token: ___
  contents: read

jobs:
  cleanup:
    if: github.event.action == '___'
    runs-on: ubuntu-latest
    steps:
      - run: ./scripts/delete-preview.sh`,
          blanks: [['write'], ['closed']],
          explanation:
            'OIDC needs id-token: write so the job can request a token that AWS exchanges for short-lived credentials through an assumed role. The pull_request event has an action named closed, fired on both merge and close without merge.',
        },
        {
          id: 'ft-preview-3',
          kind: 'mcq',
          bridge: 'Right. Finally, why bother running tests against the deployed preview at all.',
          interviewer: 'What is the main extra value of running Playwright against the deployed preview rather than a local dev server started inside CI?',
          options: [
            {
              text: 'It is always faster than a local server.',
              why: 'Not true. A deploy adds time. The value is fidelity, not speed.',
            },
            {
              text: 'It exercises the real production build served through the real hosting setup: cache headers, SPA routing fallback, base paths and environment configuration.',
              why: 'Correct. Many bugs only appear in the built, hosted artifact and never in a dev server.',
            },
            {
              text: 'It removes the need for a backend.',
              why: 'The preview still needs an API, either real or mocked at the network layer.',
            },
            {
              text: 'It makes component tests unnecessary.',
              why: 'Preview E2E is slow and coarse. Component tests remain the cheap, precise layer.',
            },
          ],
          answerIndex: 1,
        },
      ],
      takeaway:
        'Per-PR previews let E2E test the real built artifact; keep them cheap, scoped by OIDC roles, cancelled on new commits, and torn down on close.',
    },

    // ───────────────────────── K. Monitoring ─────────────────────────
    {
      id: 'ft-rum-sentry',
      title: 'Production monitoring: Sentry, source maps, RUM',
      level: 'deep',
      setup:
        'The app is live and users report errors you cannot reproduce. The interviewer asks how you get visibility into the browser in production.',
      steps: [
        {
          id: 'ft-rum-sentry-1',
          kind: 'open',
          interviewer:
            'Users hit errors in production that we cannot reproduce, and the stack traces we do get point at line 1, column 48213 of a minified file. How do you set up error tracking and real user monitoring properly?',
          modelAnswer: `There are two pieces: getting errors with context, and making them readable. For errors I use Sentry's browser SDK, initialised early, with the environment and a release identifier, such as the git SHA, injected at build time. The release ties every event to a specific build.

To make traces readable, the CI pipeline builds with source maps and uploads them to Sentry, through the Vite or webpack plugin or sentry-cli, authenticated with an auth token stored as a CI secret. The upload must use the same release name the runtime reports, and it must happen on every build. I would not serve the .map files publicly from the CDN, since that exposes source code, so I delete them after upload.

Beyond exceptions, real user monitoring tells me what actual users experience: Core Web Vitals such as LCP, CLS and INP, collected from real devices and networks, which lab tests cannot reproduce. I would segment by route, device class and release so a regression correlates to a deploy.

Operational care: sample traces, scrub personal data before it leaves the browser, tag errors with user-safe IDs, and alert on new issues and regression after a release rather than on raw error counts. I'd measure time to detect and the share of errors with a usable stack.`,
          keyPoints: [
            'SDK initialised with environment and a release tied to the git SHA',
            'Source maps uploaded in CI with the same release name; token as a secret',
            'Maps not served publicly; deleted after upload',
            'RUM with Core Web Vitals segmented by route, device and release',
            'Sampling, PII scrubbing and release-aware alerting',
          ],
          code: {
            lang: 'typescript',
            caption: 'Vite config that builds maps, uploads them, then removes them.',
            source: `import { defineConfig } from 'vite'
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
})`,
          },
        },
        {
          id: 'ft-rum-sentry-2',
          kind: 'mcq',
          bridge: 'Good. Now a debugging scenario.',
          interviewer: 'Source maps are uploaded in CI, but Sentry still shows minified frames for new errors. Which cause should you check first?',
          options: [
            {
              text: 'The release the SDK reports at runtime does not match the release the maps were uploaded under, or the maps came from a different build than what was deployed.',
              why: 'Correct. Matching depends on build identity, so a mismatch leaves Sentry unable to find the right map.',
            },
            {
              text: 'Sentry cannot de-minify React code.',
              why: 'It can, given the right maps. React is not special.',
            },
            {
              text: 'The CDN gzip setting corrupts stack traces.',
              why: 'Compression is transparent and does not alter stack traces.',
            },
            {
              text: 'The browser must be Chrome for source maps to work.',
              why: 'Resolution happens server-side in Sentry from the uploaded maps, whichever browser produced the event.',
            },
          ],
          answerIndex: 0,
        },
        {
          id: 'ft-rum-sentry-3',
          kind: 'code-bug',
          bridge: 'Often the cause. Here is an init call that has that very problem.',
          interviewer: 'Errors from this init cannot be matched to uploaded source maps across deploys. Which line?',
          code: {
            lang: 'typescript',
            source: `import * as Sentry from '@sentry/react'

Sentry.init({
  dsn: import.meta.env.VITE_SENTRY_DSN,
  release: 'latest',
  environment: import.meta.env.MODE,
  tracesSampleRate: 0.1,
})`,
          },
          bugLines: [5],
          explanation:
            'A constant release name such as latest cannot identify a specific build, so artifacts from different deploys collide or mismatch and regressions cannot be attributed. Inject a unique value, such as the git SHA, at build time and use it for both the upload and the SDK.',
          fixedSource: `release: import.meta.env.VITE_RELEASE,`,
        },
        {
          id: 'ft-rum-sentry-4',
          kind: 'oneword',
          bridge: 'Yes. And one RUM metric to close.',
          interviewer:
            'Which Core Web Vital, abbreviated to three letters, replaced First Input Delay and measures the latency of interactions across the whole page visit?',
          accepted: ['INP', 'interaction to next paint'],
          explanation:
            'Interaction to Next Paint (INP) replaced FID as a Core Web Vital. Unlike FID, it considers all interactions during a visit, not only the first input delay.',
        },
      ],
      takeaway:
        'Tie every error to a unique release, upload source maps in CI and keep them private, and use RUM to see real-user performance per route and release.',
    },
    {
      id: 'ft-act',
      title: 'act warnings and waitFor misuse',
      level: 'core',
      setup: 'CI logs for the component suite are full of "not wrapped in act(...)" warnings, and a few tests click a retry button more than once.',
      steps: [
        {
          id: 'ft-act-1',
          kind: 'open',
          interviewer:
            "Our test output is flooded with 'An update to Orders inside a test was not wrapped in act(...)'. What is that telling you, and what are the wrong and right ways to make it go away?",
          modelAnswer:
            "act is how React Testing Library tells React 'flush everything that results from this interaction before I assert'. The library already wraps render, user-event calls, and findBy and waitFor in act for me. So the warning means a state update landed at a moment nobody was waiting for: usually a fetch resolved after my last assertion, or after the test ended, and the component updated anyway.\n\nThe wrong fixes are the tempting ones: wrapping everything in manual `act`, adding a sleep, or silencing `console.error`. They hide a test that does not wait for what the user would see.\n\nThe right fix is to wait for the visible outcome. If the component loads orders, I assert with `await screen.findByText(...)` for the loaded state, so the test does not finish until the update has happened. If the update is pure noise, like a spinner state I do not care about, I still wait for the final state rather than leave a pending promise. With fake timers, `advanceTimersByTime` goes inside `act`, or I use the async variant. And I mock the network with MSW so every request resolves deterministically.\n\nI also keep the suite warning-free by failing tests on unexpected `console.error`, because a warning that everyone ignores stops being a signal.",
          keyPoints: [
            'act flushes updates; RTL wraps render, user-event, findBy and waitFor already',
            'Warning means an update happened when nothing was awaiting it',
            'Wrong fixes: manual act everywhere, sleeps, silencing console.error',
            'Right fix: await the visible final state with findBy',
            'Fake timers need act around advancing; fail tests on console.error',
          ],
        },
        {
          id: 'ft-act-2',
          kind: 'code-bug',
          bridge: 'Good. Here is a test that is flaky for a related reason: it clicks Retry twice on slow runs.',
          interviewer: 'Which line misuses waitFor?',
          code: {
            lang: 'tsx',
            source:
              "test('retries after a failure', async () => {\n  render(<Orders />)\n  await waitFor(() => userEvent.click(screen.getByRole('button', { name: /retry/i })))\n  expect(await screen.findByText(/1 order/i)).toBeVisible()\n})",
          },
          bugLines: [3],
          explanation:
            'waitFor re-runs its callback until it stops throwing, so a side effect inside it can fire several times, and the click is not awaited properly. Use a query to wait for the button, then act on it once.',
          fixedSource:
            "test('retries after a failure', async () => {\n  const user = userEvent.setup()\n  render(<Orders />)\n  await user.click(await screen.findByRole('button', { name: /retry/i }))\n  expect(await screen.findByText(/1 order/i)).toBeVisible()\n})",
        },
        {
          id: 'ft-act-3',
          kind: 'mcq',
          bridge: 'Right. And what goes inside a waitFor callback, then?',
          interviewer: 'Which use of waitFor is correct?',
          options: [
            { text: 'await waitFor(() => expect(screen.getByText("Saved")).toBeVisible())', why: 'Correct. It only reads and asserts, so retrying it is harmless. For a single element, findByText is shorter.' },
            { text: 'await waitFor(() => { setup(); doSideEffect() })', why: 'The callback runs repeatedly until it passes, so setup and side effects run many times.' },
            { text: 'await waitFor(() => new Promise((r) => setTimeout(r, 2000)))', why: 'This is a sleep wearing a disguise. It slows the suite and still does not wait for a real condition.' },
          ],
          answerIndex: 0,
        },
      ],
      takeaway: 'Wait for what the user would see, keep waitFor callbacks free of side effects, and treat act warnings as a missing await.',
    },

    {
      id: 'ft-a11y',
      title: 'Automated accessibility checks in CI',
      level: 'core',
      setup: 'A design-heavy client site needs a WCAG AA commitment, and the agency wants regressions caught before review.',
      steps: [
        {
          id: 'ft-a11y-1',
          kind: 'open',
          interviewer:
            'The client contract says WCAG 2.1 AA. What do you automate in the test suite, what can automation not tell you, and how do you introduce it without a wall of red on day one?',
          modelAnswer:
            "I automate with axe-core at two layers. In component tests I use `jest-axe` or `vitest-axe` on rendered components, and in Playwright I run `@axe-core/playwright` on the key pages in their real states: open modals, error states, expanded menus. That catches missing labels, bad contrast, duplicate ids, invalid ARIA and landmark problems cheaply on every pull request.\n\nAutomation covers only part of WCAG. Commonly cited estimates are around a third to a half of issues, so I never claim compliance from a green axe run. It cannot judge whether alt text is meaningful, whether focus order makes sense, whether a custom widget works with a keyboard, or whether a screen reader announces a change. So I add a few keyboard-only Playwright tests for critical flows, using Tab and Enter, assert focus lands where it should after a dialog opens, and schedule a manual screen reader pass before launch.\n\nTo introduce it, I run it in report mode first, record the existing violations as a baseline, and fail CI only on new serious or critical ones. Then I burn the baseline down by priority. Role-based queries in Testing Library catch a lot too, since `getByRole` fails when an accessible name is missing.",
          keyPoints: [
            'axe in component tests and Playwright on real page states',
            'Automation finds only a portion of issues; never claim compliance from it',
            'Add keyboard and focus tests and a manual screen reader pass',
            'Baseline existing violations; fail CI on new serious or critical ones',
            'Role-based queries double as accessibility checks',
          ],
          code: {
            lang: 'typescript',
            source:
              "import { test, expect } from '@playwright/test'\nimport AxeBuilder from '@axe-core/playwright'\n\ntest('pricing page has no AA violations', async ({ page }) => {\n  await page.goto('/pricing')\n  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()\n  expect(results.violations).toEqual([])\n})",
          },
        },
        {
          id: 'ft-a11y-2',
          kind: 'mcq',
          bridge: 'Good. Let me check you know the limits.',
          interviewer: 'Axe reports zero violations on the page. Which statement is the most accurate?',
          options: [
            { text: 'The page meets WCAG AA.', why: 'Axe tests only rules that can be checked mechanically. Many AA criteria need human judgement.' },
            { text: 'No automatically detectable violations were found; focus order, alt text quality and keyboard behaviour still need other checks.', why: 'Correct. A green run is a floor, not a certificate.' },
            { text: 'The page works with every screen reader.', why: 'Axe does not run a screen reader, and announcements differ across NVDA, JAWS and VoiceOver.' },
          ],
          answerIndex: 1,
        },
        {
          id: 'ft-a11y-3',
          kind: 'code-fill',
          bridge: 'Right. Finish the scan so it targets AA and runs the check.',
          interviewer: 'Complete the axe call.',
          lang: 'typescript',
          template:
            "const results = await new AxeBuilder({ page }).___(['wcag2a', 'wcag2aa']).___()\nexpect(results.violations).toEqual([])",
          blanks: [['withTags'], ['analyze']],
          explanation:
            'withTags restricts the run to rules tagged with those WCAG levels, and analyze runs the scan and resolves to a results object whose violations array should be empty.',
        },
      ],
      takeaway: 'Automate the mechanical checks, add keyboard tests, be honest about what axe cannot see, and baseline then burn down.',
    },
  ],
}
